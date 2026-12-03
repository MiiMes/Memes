import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  copyAnimatedGifToClipboard,
  copyImageToClipboard,
  copyPngToClipboard,
} from "../services/clipboard.js";
import { createExportPack } from "../services/exportPack.js";
import { deleteMemeDraft, readMemeDrafts, saveMemeDraft } from "../services/favorites.js";
import { MEME_FONTS } from "../constants/memeFonts.js";
import { MemeDeveloperTools } from "./MemeDeveloperTools.jsx";
import { MemeFormatStudio } from "./MemeFormatStudio.jsx";
import { MemeCollaboration } from "./MemeCollaboration.jsx";
import {
  createCaptionedMedia,
  createVideoComicStrip,
  drawEditedSource,
  drawMemeOverlays,
  drawTransformedSource,
  getGifFramePreviews,
  getMemeLayerBounds,
  getMemeLayerPointerTarget,
  getVideoOutputDimensions,
  inspectMedia,
  preloadMemeImageLayers,
  supportsMP4Export,
  supportsWebMExport,
} from "../services/memeEditor.js";
import { createMemeProject, readMemeProject } from "../services/memeProject.js";
import {
  createEncryptedMemeShareUrl,
  createMemeShareUrl,
} from "../services/memeShare.js";
import { buildMemeWebhookPayload } from "../services/memeWebhook.js";
import {
  deleteMemeMacro,
  matchesMacroShortcut,
  readMemeMacros,
  saveMemeMacro,
} from "../services/memeMacros.js";
import { removeImageBackground } from "../services/onDeviceAi.js";
import { getRandomCaption } from "../services/searchAssist.js";
import { translateUi } from "../services/uiLocalization.js";
import { stripPhotoMetadata } from "../services/photoPrivacy.js";

const EXPORT_PRESETS = {
  original: null,
  square: { width: 512, height: 512, label: "Square · 1:1" },
  landscape: { width: 640, height: 480, label: "Landscape · 4:3" },
  portrait: { width: 480, height: 600, label: "Portrait · 4:5" },
  story: { width: 540, height: 960, label: "Story · 9:16" },
  communitySquare: { width: 1080, height: 1080, label: "Reddit / Discord · 1:1" },
  xLandscape: { width: 1200, height: 675, label: "Twitter / X · 16:9" },
  socialStory: { width: 675, height: 1200, label: "Instagram / TikTok · 9:16" },
};
const DEFAULT_IMAGE_EFFECTS = {
  pixelate: false,
  contrastBoost: false,
  chromaticAberration: false,
  noise: false,
  chromaKey: false,
  chromaKeyColor: "#00ff00",
  chromaKeyTolerance: 90,
};
const DEFAULT_GIF_OPTIONS = {
  frameOrder: [],
  loopCount: 0,
  pingPong: false,
  glitchTransitions: false,
  glitchEvery: 8,
};
const MAX_STICKER_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_STICKER_IMAGE_TOTAL_BYTES = 6 * 1024 * 1024;
const MAX_STICKER_IMAGE_LAYERS = 12;
const EXPORT_PROFILES = {
  discord: {
    label: "Discord",
    outputPreset: "communitySquare",
    imageOutputFormat: "image/webp",
    imageOutputQuality: 0.82,
    videoOutputFormat: "webm",
  },
  x: {
    label: "Twitter / X",
    outputPreset: "xLandscape",
    imageOutputFormat: "image/jpeg",
    imageOutputQuality: 0.86,
    videoOutputFormat: "mp4",
  },
  reddit: {
    label: "Reddit",
    outputPreset: "communitySquare",
    imageOutputFormat: "image/png",
    imageOutputQuality: 0.9,
    videoOutputFormat: "mp4",
  },
  tiktok: {
    label: "TikTok",
    outputPreset: "socialStory",
    imageOutputFormat: "image/jpeg",
    imageOutputQuality: 0.86,
    videoOutputFormat: "mp4",
  },
};
const GUIDED_TOUR_STEPS = [
  { title: "Canvas workspace", text: "Drag captions and stickers on the preview. Hold Space and drag to pan; use the wheel with Ctrl/Cmd to zoom." },
  { title: "Layers and groups", text: "Select layers in the hierarchy, group them, and adjust ordering or numeric coordinates." },
  { title: "Timeline and effects", text: "Open media tools for frame timing, animation, chroma key, and export effects." },
  { title: "Profiles and history", text: "Use platform export profiles, undo/redo, and snapshot bookmarks to protect experiments." },
  { title: "Shortcuts and macros", text: "Ctrl/Cmd+K opens commands. Record steps and bind a safe custom key chord." },
];

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error ?? new Error("The sticker image could not be read."));
    reader.readAsDataURL(file);
  });
}

function decodeImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new globalThis.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The sticker image could not be decoded."));
    image.src = dataUrl;
  });
}

function createGeneratedFavoriteId() {
  const uniqueId = globalThis.crypto?.randomUUID?.() ??
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `edited-${uniqueId}`;
}

function getMediaDimensions(media) {
  return {
    width: media?.videoWidth || media?.naturalWidth || 0,
    height: media?.videoHeight || media?.naturalHeight || 0,
  };
}

function getOutputExtension(blob) {
  if (blob?.type === "image/gif") return "gif";
  if (blob?.type === "image/jpeg") return "jpg";
  if (blob?.type === "image/webp") return "webp";
  if (blob?.type === "video/mp4") return "mp4";
  if (blob?.type.startsWith("video/")) return "webm";
  return "png";
}

function seekVideoElement(video, timeSeconds) {
  if (Math.abs(video.currentTime - timeSeconds) < 0.001) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("The video could not seek to a frame for face tracking."));
    };
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = timeSeconds;
  });
}

export function MemeEditor({
  item,
  locale = "en_US",
  initialSettings = null,
  initialCaption = null,
  initialFile = null,
  initialDraft = null,
  onClose,
  isFavorite,
  onToggleFavorite,
  favoritesError = "",
  favoriteFonts = [],
  favoriteFontsError = "",
  onToggleFavoriteFont,
  onHistory,
  onPanicCover,
  onToggleDualWorkspace,
  dualWorkspaceOpen = false,
  apiLogs = [],
}) {
  const [textLayers, setTextLayers] = useState([
    { id: "top", label: "Top text", text: "", position: "top" },
    { id: "bottom", label: "Bottom text", text: "", position: "bottom" },
  ]);
  const [selectedTextId, setSelectedTextId] = useState("top");
  const [fontSizePercent, setFontSizePercent] = useState(8);
  const [gifColorCount, setGifColorCount] = useState(256);
  const [gifDithering, setGifDithering] = useState(false);
  const [timeline, setTimeline] = useState({
    startMs: 0,
    endMs: 0,
    speed: 1,
    reverse: false,
  });
  const [gifOptions, setGifOptions] = useState(
    initialSettings?.gifOptions ?? initialDraft?.gifOptions ?? DEFAULT_GIF_OPTIONS,
  );
  const [gifFramePreviews, setGifFramePreviews] = useState([]);
  const [selectedGifFramePosition, setSelectedGifFramePosition] = useState(0);
  const [stitchBlob, setStitchBlob] = useState(null);
  const [stitchPreviewUrl, setStitchPreviewUrl] = useState("");
  const [stitchOrientation, setStitchOrientation] = useState("vertical");
  const [soundEffectBlob, setSoundEffectBlob] = useState(null);
  const [soundEffectLoop, setSoundEffectLoop] = useState(true);
  const [includeSourceAudio, setIncludeSourceAudio] = useState(
    Boolean(initialSettings?.includeSourceAudio ?? initialDraft?.includeSourceAudio),
  );
  const [mediaToolFeedback, setMediaToolFeedback] = useState("");
  const [isPickingChromaColor, setIsPickingChromaColor] = useState(false);
  const [mediaInfo, setMediaInfo] = useState(null);
  const [previewTimeMs, setPreviewTimeMs] = useState(0);
  const [mediaInfoError, setMediaInfoError] = useState("");
  const [outputPreset, setOutputPreset] = useState("original");
  const [videoOutputFormat, setVideoOutputFormat] = useState("gif");
  const [imageOutputFormat, setImageOutputFormat] = useState(
    initialSettings?.imageOutputFormat ?? initialDraft?.imageOutputFormat ?? "auto",
  );
  const [imageOutputQuality, setImageOutputQuality] = useState(
    initialSettings?.imageOutputQuality ?? initialDraft?.imageOutputQuality ?? 0.9,
  );
  const [strokes, setStrokes] = useState([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawingColor, setDrawingColor] = useState("#ff765f");
  const [drawingWidthPercent, setDrawingWidthPercent] = useState(0.006);
  const [transform, setTransform] = useState({
    zoom: 1,
    brightness: 100,
    contrast: 100,
    flipX: false,
  });
  const [imageEffects, setImageEffects] = useState(DEFAULT_IMAGE_EFFECTS);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportingPack, setIsExportingPack] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [exportError, setExportError] = useState("");
  const [copyFeedback, setCopyFeedback] = useState(null);
  const [outputUrl, setOutputUrl] = useState("");
  const [outputBlob, setOutputBlob] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(true);
  const [generatedFavoriteItem, setGeneratedFavoriteItem] = useState(null);
  const [isSavingFavorite, setIsSavingFavorite] = useState(false);
  const [favoriteActionError, setFavoriteActionError] = useState("");
  const [uploadedBlob, setUploadedBlob] = useState(null);
  const [uploadedUrl, setUploadedUrl] = useState("");
  const [outputActionFeedback, setOutputActionFeedback] = useState("");
  const [drafts, setDrafts] = useState([]);
  const [draftsLoaded, setDraftsLoaded] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftFeedback, setDraftFeedback] = useState("");
  const [projectFeedback, setProjectFeedback] = useState("");
  const [shareLink, setShareLink] = useState("");
  const [shareLinkFeedback, setShareLinkFeedback] = useState("");
  const [encryptedSharePassword, setEncryptedSharePassword] = useState("");
  const [qrImageUrl, setQrImageUrl] = useState("");
  const [qrFeedback, setQrFeedback] = useState("");
  const [webhookPlatform, setWebhookPlatform] = useState("discord");
  const [webhookMediaUrl, setWebhookMediaUrl] = useState("");
  const [webhookPayload, setWebhookPayload] = useState("");
  const [webhookFeedback, setWebhookFeedback] = useState("");
  const [fontFeedback, setFontFeedback] = useState("");
  const [customFonts, setCustomFonts] = useState([]);
  const [snapGuides, setSnapGuides] = useState({ vertical: null, horizontal: null });
  const [historyEntries, setHistoryEntries] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [remoteCursor, setRemoteCursor] = useState(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState(["top"]);
  const [draggedLayerId, setDraggedLayerId] = useState("");
  const [viewport, setViewport] = useState({ scale: 1, x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(false);
  const [showRulers, setShowRulers] = useState(false);
  const [gridSizePx, setGridSizePx] = useState(32);
  const [dockLayout, setDockLayout] = useState("right");
  const [snapshotBookmarks, setSnapshotBookmarks] = useState([]);
  const [macros, setMacros] = useState([]);
  const [macroName, setMacroName] = useState("");
  const [macroShortcut, setMacroShortcut] = useState("Ctrl+Alt+1");
  const [macroSteps, setMacroSteps] = useState([]);
  const [isRecordingMacro, setIsRecordingMacro] = useState(false);
  const [runningMacroId, setRunningMacroId] = useState("");
  const [macroFeedback, setMacroFeedback] = useState("");
  const [profileFeedback, setProfileFeedback] = useState("");
  const [tourStep, setTourStep] = useState(-1);
  const [bulkText, setBulkText] = useState("");
  const [paletteColors, setPaletteColors] = useState([]);
  const [paletteFeedback, setPaletteFeedback] = useState("");
  const projectFileRef = useRef(null);
  const uploadSequenceRef = useRef(0);
  const autoDraftIdRef = useRef(initialDraft?.id ?? null);
  const autoSaveSequenceRef = useRef(0);
  const draftTitleRef = useRef(initialDraft?.title || item?.title || "");
  const draftSourceUrlRef = useRef(initialDraft?.sourceUrl || item?.imageUrl || "");
  const draftRestoreAttemptedRef = useRef(Boolean(initialDraft || initialSettings || initialFile || initialCaption));
  const [variantCaptions, setVariantCaptions] = useState("");
  const [variantItems, setVariantItems] = useState([]);
  const [isGeneratingVariants, setIsGeneratingVariants] = useState(false);
  const [variantError, setVariantError] = useState("");
  const [copilotPrompt, setCopilotPrompt] = useState("");
  const [copilotFeedback, setCopilotFeedback] = useState("");
  const [faceFeedback, setFaceFeedback] = useState("");
  const [isDetectingFaces, setIsDetectingFaces] = useState(false);
  const [isRemovingBackground, setIsRemovingBackground] = useState(false);
  const [backgroundFeedback, setBackgroundFeedback] = useState("");
  const [overlayFeedback, setOverlayFeedback] = useState("");
  const [overlayImageVersion, setOverlayImageVersion] = useState(0);
  const previewRef = useRef(null);
  const previewImageRef = useRef(null);
  const stitchPreviewMediaRef = useRef(null);
  const captionCanvasRef = useRef(null);
  const collaborationCursorSenderRef = useRef(null);
  const pointerActionRef = useRef(null);
  const copyShortcutRef = useRef(null);
  const historyRestoreRef = useRef(false);
  const historyEntriesRef = useRef([]);
  const historyIndexRef = useRef(-1);
  const macroRecordingRef = useRef(false);
  const macroStepsRef = useRef([]);
  const macroStepSignatureRef = useRef("");
  const macrosRef = useRef(macros);
  const macroRunnerRef = useRef(null);
  const runningMacroRef = useRef(false);
  const editorCommandRef = useRef(null);
  const quickPresetRef = useRef(null);
  const spacePanRef = useRef(false);
  const viewportActionRef = useRef(null);
  const registerCollaborationCursorSender = useCallback((sender) => {
    collaborationCursorSenderRef.current = sender;
  }, []);
  const historyActionsRef = useRef(null);
  macrosRef.current = macros;
  const sourceUrl = uploadedUrl || item?.imageUrl || "";
  const selectedText = textLayers.find((layer) => layer.id === selectedTextId);
  const outputDimensions = EXPORT_PRESETS[outputPreset];
  const displayOutputDimensions = outputDimensions ?? (mediaInfo?.isVideo
    ? getVideoOutputDimensions(mediaInfo.width, mediaInfo.height)
    : null);
  const activeGifFrameOrder = gifOptions.frameOrder.length
    ? gifOptions.frameOrder
    : gifFramePreviews.map((_frame, index) => index);
  const gifSequenceDurationMs = activeGifFrameOrder.reduce(
    (total, index) => total + (gifFramePreviews[index]?.delayMs ?? 100),
    0,
  );
  const selectedDurationMs = mediaInfo?.isGif || mediaInfo?.isVideo
    ? Math.max(20, Math.min(timeline.endMs || (mediaInfo.isGif ? gifSequenceDurationMs : mediaInfo.durationMs), mediaInfo.isGif ? gifSequenceDurationMs : mediaInfo.durationMs) - timeline.startMs)
    : 0;
  const gifPreviewSourceTime = timeline.startMs + previewTimeMs;
  let gifPreviewElapsedMs = 0;
  const selectedGifFrame = mediaInfo?.isGif
    ? activeGifFrameOrder.find((index) => {
        const duration = gifFramePreviews[index]?.delayMs ?? 100;
        const isCurrent = gifPreviewSourceTime < gifPreviewElapsedMs + duration;
        gifPreviewElapsedMs += duration;
        return isCurrent;
      }) ?? activeGifFrameOrder.at(-1)
    : null;
  const selectedGifPreview = gifFramePreviews[selectedGifFrame];
  const resolvedImageOutputFormat = imageOutputFormat === "auto"
    ? mediaInfo?.isGif ? "image/gif" : "image/png"
    : imageOutputFormat === "image/gif" && !mediaInfo?.isGif
      ? "image/png"
      : imageOutputFormat;
  const selectedOutputFormat = mediaInfo?.isVideo
    ? videoOutputFormat
    : resolvedImageOutputFormat;
  const selectedExportLabel = mediaInfo?.isVideo
    ? videoOutputFormat === "gif" ? "GIF" : videoOutputFormat.toUpperCase()
    : resolvedImageOutputFormat.split("/")[1]?.toUpperCase() ?? "image";
  const formatTime = (milliseconds) => `${(milliseconds / 1000).toFixed(1)}s`;

  function createDraftRecord(sourceBlob, id) {
    return {
      id,
      title: draftTitleRef.current || uploadedBlob?.name || item?.title || "Untitled meme",
      sourceUrl: draftSourceUrlRef.current,
      sourceBlob,
      textLayers,
      strokes,
      fontSizePercent,
      transform,
      effects: imageEffects,
      imageOutputFormat: resolvedImageOutputFormat,
      imageOutputQuality,
      timeline,
      gifOptions: { ...gifOptions, frameOrder: activeGifFrameOrder },
      outputPreset,
      gifColorCount,
      gifDithering,
      videoOutputFormat,
      stitchBlob,
      soundEffectBlob,
      stitchOrientation,
      soundEffectLoop,
      includeSourceAudio,
      updatedAt: Date.now(),
    };
  }

  function createHistorySnapshot() {
    return {
      textLayers,
      selectedTextId,
      strokes,
      fontSizePercent,
      transform,
      effects: imageEffects,
      timeline,
      gifOptions,
      stitchBlob,
      soundEffectBlob,
      stitchOrientation,
      soundEffectLoop,
      includeSourceAudio,
      outputPreset,
      gifColorCount,
      gifDithering,
      imageOutputFormat,
      imageOutputQuality,
      videoOutputFormat,
      createdAt: Date.now(),
    };
  }

  function createMacroStep() {
    return {
      textLayers,
      strokes,
      fontSizePercent,
      transform,
      effects: imageEffects,
      timeline,
      gifOptions,
      outputPreset,
      gifColorCount,
      gifDithering,
      imageOutputFormat,
      imageOutputQuality,
      videoOutputFormat,
    };
  }

  function appendRecordedMacroStep() {
    if (!macroRecordingRef.current) return;
    const step = createMacroStep();
    const serialized = JSON.stringify(step);
    if (serialized === macroStepSignatureRef.current) return;
    if (serialized.length > 250_000) {
      setMacroFeedback("This edit is too large to record as one macro step.");
      return;
    }
    if (macroStepsRef.current.length >= 20) {
      setMacroFeedback("Macro recording reached the 20-step limit.");
      return;
    }
    macroStepSignatureRef.current = serialized;
    macroStepsRef.current = [...macroStepsRef.current, step];
    setMacroSteps(macroStepsRef.current);
    setMacroFeedback(`Recorded step ${macroStepsRef.current.length}.`);
  }

  function startMacroRecording() {
    macroRecordingRef.current = true;
    macroStepSignatureRef.current = "";
    macroStepsRef.current = [];
    setMacroSteps([]);
    setMacroFeedback("Recording. Make edits; each settled editor state becomes a step.");
    setIsRecordingMacro(true);
  }

  function saveRecordedMacro() {
    try {
      appendRecordedMacroStep();
      if (!macroStepsRef.current.length) throw new Error("Make at least one edit while recording.");
      macroRecordingRef.current = false;
      const saved = saveMemeMacro({
        id: createGeneratedFavoriteId(),
        name: macroName,
        shortcut: macroShortcut,
        steps: macroStepsRef.current,
      });
      setMacros(saved);
      setMacroName("");
      setMacroSteps([]);
      macroStepsRef.current = [];
      setIsRecordingMacro(false);
      setMacroFeedback("Macro saved in this browser.");
    } catch (cause) {
      macroRecordingRef.current = true;
      setIsRecordingMacro(true);
      setMacroFeedback(`Macro could not be saved. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function applyMacroStep(step) {
    setTextLayers(step.textLayers.map((layer) => ({ ...layer })));
    setSelectedTextId(step.textLayers[0]?.id ?? "top");
    setSelectedLayerIds(step.textLayers[0]?.id ? [step.textLayers[0].id] : []);
    setStrokes(step.strokes);
    setFontSizePercent(step.fontSizePercent);
    setTransform(step.transform);
    setImageEffects(step.effects);
    setTimeline(step.timeline);
    setGifOptions(step.gifOptions);
    setOutputPreset(step.outputPreset);
    setGifColorCount(step.gifColorCount);
    setGifDithering(step.gifDithering);
    setImageOutputFormat(step.imageOutputFormat);
    setImageOutputQuality(step.imageOutputQuality);
    setVideoOutputFormat(step.videoOutputFormat);
    invalidateOutput();
  }

  async function runMacro(macro) {
    if (runningMacroRef.current) return;
    runningMacroRef.current = true;
    setRunningMacroId(macro.id);
    setMacroFeedback(`Running ${macro.name}…`);
    try {
      for (const step of macro.steps) {
        applyMacroStep(step);
        await new Promise((resolve) => globalThis.setTimeout(resolve, 250));
      }
      setMacroFeedback(`${macro.name} completed.`);
    } catch (cause) {
      setMacroFeedback(`Macro failed. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      runningMacroRef.current = false;
      setRunningMacroId("");
    }
  }

  macroRunnerRef.current = (macroId) => {
    const macro = macrosRef.current.find((entry) => entry.id === macroId);
    if (macro) void runMacro(macro);
  };

  function addSnapshotBookmark() {
    const bookmark = {
      id: createGeneratedFavoriteId(),
      name: `Checkpoint ${new Date().toLocaleTimeString()}`,
      snapshot: createHistorySnapshot(),
    };
    setSnapshotBookmarks((current) => [...current, bookmark].slice(-8));
  }

  function restoreSnapshotBookmark(bookmark) {
    const next = [
      ...historyEntriesRef.current.slice(0, historyIndexRef.current + 1),
      bookmark.snapshot,
    ].slice(-30);
    historyEntriesRef.current = next;
    historyIndexRef.current = next.length - 1;
    setHistoryEntries(next);
    setHistoryIndex(historyIndexRef.current);
    restoreHistoryEntry(historyIndexRef.current);
  }

  function resetEditorHistory() {
    historyRestoreRef.current = true;
    historyEntriesRef.current = [];
    historyIndexRef.current = -1;
    setHistoryEntries([]);
    setHistoryIndex(-1);
  }

  function restoreHistoryEntry(index) {
    const snapshot = historyEntriesRef.current[index];
    if (!snapshot) return;
    historyRestoreRef.current = true;
    historyIndexRef.current = index;
    setHistoryIndex(index);
    setTextLayers(snapshot.textLayers);
    setSelectedTextId(snapshot.selectedTextId);
    setStrokes(snapshot.strokes);
    setFontSizePercent(snapshot.fontSizePercent);
    setTransform(snapshot.transform);
    setImageEffects(snapshot.effects);
    setTimeline(snapshot.timeline);
    setGifOptions(snapshot.gifOptions);
    setStitchBlob(snapshot.stitchBlob);
    setSoundEffectBlob(snapshot.soundEffectBlob);
    setStitchOrientation(snapshot.stitchOrientation);
    setSoundEffectLoop(snapshot.soundEffectLoop);
    setIncludeSourceAudio(snapshot.includeSourceAudio);
    setOutputPreset(snapshot.outputPreset);
    setGifColorCount(snapshot.gifColorCount);
    setGifDithering(snapshot.gifDithering);
    setImageOutputFormat(snapshot.imageOutputFormat);
    setImageOutputQuality(snapshot.imageOutputQuality);
    setVideoOutputFormat(snapshot.videoOutputFormat);
    invalidateOutput();
  }

  function undoEditorState() {
    if (historyIndexRef.current > 0) restoreHistoryEntry(historyIndexRef.current - 1);
  }

  function redoEditorState() {
    if (historyIndexRef.current < historyEntriesRef.current.length - 1) {
      restoreHistoryEntry(historyIndexRef.current + 1);
    }
  }

  useEffect(() => {
    const timeout = globalThis.setTimeout(() => {
      const snapshot = createHistorySnapshot();
      if (!historyRestoreRef.current) appendRecordedMacroStep();
      if (historyRestoreRef.current) {
        historyRestoreRef.current = false;
        if (!historyEntriesRef.current.length) {
          historyEntriesRef.current = [snapshot];
          historyIndexRef.current = 0;
          setHistoryEntries([snapshot]);
          setHistoryIndex(0);
        }
        return;
      }
      const current = historyEntriesRef.current[historyIndexRef.current];
      if (current &&
        current.textLayers === snapshot.textLayers &&
        current.selectedTextId === snapshot.selectedTextId &&
        current.strokes === snapshot.strokes &&
        current.fontSizePercent === snapshot.fontSizePercent &&
        current.transform === snapshot.transform &&
        current.effects === snapshot.effects &&
        current.timeline === snapshot.timeline &&
        current.gifOptions === snapshot.gifOptions &&
        current.stitchBlob === snapshot.stitchBlob &&
        current.soundEffectBlob === snapshot.soundEffectBlob &&
        current.stitchOrientation === snapshot.stitchOrientation &&
        current.soundEffectLoop === snapshot.soundEffectLoop &&
        current.includeSourceAudio === snapshot.includeSourceAudio &&
        current.outputPreset === snapshot.outputPreset &&
        current.gifColorCount === snapshot.gifColorCount &&
        current.gifDithering === snapshot.gifDithering &&
        current.imageOutputFormat === snapshot.imageOutputFormat &&
        current.imageOutputQuality === snapshot.imageOutputQuality &&
        current.videoOutputFormat === snapshot.videoOutputFormat) return;
      const next = [
        ...historyEntriesRef.current.slice(0, historyIndexRef.current + 1),
        snapshot,
      ].slice(-30);
      historyEntriesRef.current = next;
      historyIndexRef.current = next.length - 1;
      setHistoryEntries(next);
      setHistoryIndex(next.length - 1);
    }, 250);
    return () => globalThis.clearTimeout(timeout);
  }, [
    textLayers,
    selectedTextId,
    strokes,
    fontSizePercent,
    transform,
    imageEffects,
    timeline,
    gifOptions,
    stitchBlob,
    soundEffectBlob,
    stitchOrientation,
    soundEffectLoop,
    includeSourceAudio,
    outputPreset,
    gifColorCount,
    gifDithering,
    imageOutputFormat,
    imageOutputQuality,
    videoOutputFormat,
    sourceUrl,
  ]);

  useEffect(() => {
    try {
      setMacros(readMemeMacros());
    } catch (cause) {
      setMacroFeedback(`Saved macros could not be loaded. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }, []);

  useEffect(() => {
    function onTourRequested() {
      setTourStep(0);
    }
    globalThis.addEventListener("memes:guided-tour", onTourRequested);
    return () => globalThis.removeEventListener("memes:guided-tour", onTourRequested);
  }, []);

  useEffect(() => {
    const onCommand = (event) => editorCommandRef.current?.(event.detail?.action);
    globalThis.addEventListener("memes:command", onCommand);
    return () => globalThis.removeEventListener("memes:command", onCommand);
  }, []);

  useEffect(() => {
    let active = true;
    readMemeDrafts().then((savedDrafts) => {
      if (active) {
        setDraftsLoaded(true);
        setDrafts((current) => {
          const currentIds = new Set(current.map((draft) => draft.id));
          return [
            ...current,
            ...savedDrafts.filter((draft) => !currentIds.has(draft.id)),
          ].sort((left, right) => right.updatedAt - left.updatedAt);
        });
      }
    }).catch((cause) => {
      if (active) {
        setDraftsLoaded(true);
        setDraftFeedback(`Drafts could not be loaded. ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!draftsLoaded || draftRestoreAttemptedRef.current) return;
    draftRestoreAttemptedRef.current = true;
    if (initialDraft || initialSettings || initialFile || initialCaption) return;
    const matchingDraft = item?.imageUrl
      ? drafts.find((draft) => draft.sourceUrl === item.imageUrl)
      : drafts[0];
    if (matchingDraft) loadDraft(matchingDraft);
  }, [drafts, draftsLoaded, initialCaption, initialDraft, initialFile, initialSettings, item?.imageUrl]);

  useEffect(() => {
    if (!initialSettings) return;
    resetEditorHistory();
    setTextLayers(initialSettings.textLayers);
    setSelectedTextId(initialSettings.textLayers[0]?.id ?? "top");
    setStrokes(initialSettings.strokes);
    setFontSizePercent(initialSettings.fontSizePercent);
    setTransform(initialSettings.transform);
    setImageEffects({ ...DEFAULT_IMAGE_EFFECTS, ...initialSettings.effects });
    setTimeline(initialSettings.timeline);
    setGifOptions({ ...DEFAULT_GIF_OPTIONS, ...initialSettings.gifOptions });
    setIncludeSourceAudio(Boolean(initialSettings.includeSourceAudio));
    setOutputPreset(initialSettings.outputPreset);
    setGifColorCount(initialSettings.gifColorCount);
    setGifDithering(initialSettings.gifDithering);
    setImageOutputFormat(initialSettings.imageOutputFormat ?? "auto");
    setImageOutputQuality(initialSettings.imageOutputQuality ?? 0.9);
    setVideoOutputFormat(initialSettings.videoOutputFormat);
    invalidateOutput();
  }, [initialSettings]);

  useEffect(() => {
    if (!initialCaption || initialSettings || initialDraft) return;
    const layers = [
      { id: "top", label: "Top text", text: initialCaption.top, position: "top" },
      { id: "bottom", label: "Bottom text", text: initialCaption.bottom, position: "bottom" },
    ];
    resetEditorHistory();
    setTextLayers(layers);
    setSelectedTextId("top");
    setSelectedLayerIds(["top"]);
    invalidateOutput();
  }, [initialCaption, initialSettings, initialDraft]);

  useEffect(() => {
    setSelectedLayerIds((current) => {
      const valid = current.filter((id) => textLayers.some((layer) => layer.id === id));
      if (valid.includes(selectedTextId)) return valid.length === current.length ? current : valid;
      return textLayers.some((layer) => layer.id === selectedTextId) ? [selectedTextId] : valid;
    });
  }, [selectedTextId, textLayers]);

  useEffect(() => {
    if (!uploadedBlob && !sourceUrl) return undefined;
    let active = true;
    setMediaInfo(null);
    setMediaInfoError("");
    setGifFramePreviews([]);
    inspectMedia(uploadedBlob || sourceUrl).then(async (info) => {
      if (!active) return;
      setMediaInfo(info);
      setTimeline((current) => {
        const durationMs = info.isVideo
          ? Math.min(info.durationMs, 10_000)
          : info.durationMs;
        const endMs = current.endMs
          ? Math.min(current.endMs, durationMs)
          : durationMs;
        return {
          ...current,
          startMs: Math.min(current.startMs, Math.max(0, endMs - 20)),
          endMs,
        };
      });
      if (info.isGif) {
        const previews = info.framePreviews ?? await getGifFramePreviews(uploadedBlob || sourceUrl);
        if (!active) return;
        setGifFramePreviews(previews);
        setGifOptions((current) => ({
          ...current,
          frameOrder: current.frameOrder.length
            ? current.frameOrder.filter((index) => index < previews.length)
            : previews.map((_frame, index) => index),
        }));
      } else {
        setGifOptions((current) => ({ ...current, frameOrder: [] }));
      }
    }).catch((cause) => {
      if (active) {
        setMediaInfoError(cause instanceof Error ? cause.message : String(cause));
      }
    });
    return () => {
      active = false;
    };
  }, [sourceUrl, uploadedBlob]);

  useEffect(() => {
    setWebhookMediaUrl(sourceUrl.startsWith("https:") ? sourceUrl : "");
    setWebhookPayload("");
    setWebhookFeedback("");
  }, [sourceUrl]);

  useEffect(() => {
    if (!stitchBlob) {
      setStitchPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(stitchBlob);
    setStitchPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [stitchBlob]);

  useEffect(() => {
    if (!mediaInfo || (!uploadedBlob && !sourceUrl)) return undefined;
    const sequence = ++autoSaveSequenceRef.current;
    const timeout = globalThis.setTimeout(async () => {
      try {
        let sourceBlob = uploadedBlob;
        if (!sourceBlob) {
          const response = await fetch(sourceUrl);
          if (!response.ok) throw new Error(`Image request returned HTTP ${response.status}.`);
          sourceBlob = await response.blob();
        }
        if (sequence !== autoSaveSequenceRef.current) return;
        const id = autoDraftIdRef.current ?? createGeneratedFavoriteId().replace("edited-", "draft-");
        autoDraftIdRef.current = id;
        const draft = createDraftRecord(sourceBlob, id);
        await saveMemeDraft(draft);
        if (sequence !== autoSaveSequenceRef.current) return;
        setDrafts((current) => [
          draft,
          ...current.filter((entry) => entry.id !== id),
        ].sort((left, right) => right.updatedAt - left.updatedAt));
        setDraftFeedback("Changes automatically saved in this browser.");
      } catch (cause) {
        if (sequence === autoSaveSequenceRef.current) {
          setDraftFeedback(`Automatic save failed. ${cause instanceof Error ? cause.message : String(cause)}`);
        }
      }
    }, 1000);
    return () => {
      globalThis.clearTimeout(timeout);
      if (autoSaveSequenceRef.current === sequence) autoSaveSequenceRef.current += 1;
    };
  }, [
    fontSizePercent,
    imageEffects,
    imageOutputFormat,
    imageOutputQuality,
    gifColorCount,
    gifDithering,
    mediaInfo,
    outputPreset,
    sourceUrl,
    strokes,
    textLayers,
    timeline,
    transform,
    gifOptions,
    stitchBlob,
    soundEffectBlob,
    stitchOrientation,
    soundEffectLoop,
    includeSourceAudio,
    uploadedBlob,
    videoOutputFormat,
  ]);

  useEffect(() => {
    setPreviewTimeMs((current) => Math.min(current, selectedDurationMs));
  }, [selectedDurationMs]);

  useEffect(() => {
    if (!mediaInfo?.isGif || outputUrl || !isPreviewPlaying || !selectedDurationMs) return undefined;
    const timer = globalThis.setInterval(() => {
      setPreviewTimeMs((current) => (current + 40 * timeline.speed) % selectedDurationMs);
    }, 40);
    return () => globalThis.clearInterval(timer);
  }, [isPreviewPlaying, mediaInfo?.isGif, outputUrl, selectedDurationMs, timeline.speed]);

  useEffect(() => {
    function handleEditorShortcut(event) {
      if (event.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        spacePanRef.current = true;
        return;
      }
      if (event.key >= "1" && event.key <= "9" && !event.ctrlKey && !event.metaKey &&
        !event.altKey && !event.shiftKey) {
        quickPresetRef.current?.(Number(event.key));
        return;
      }
      const macro = macrosRef.current.find(({ shortcut }) => matchesMacroShortcut(shortcut, event));
      if (macro) {
        event.preventDefault();
        macroRunnerRef.current?.(macro.id);
        return;
      }
      if ((!event.metaKey && !event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "z" || (key === "y" && event.ctrlKey)) {
        event.preventDefault();
        if (key === "z" && event.shiftKey) historyActionsRef.current?.redo();
        else if (key === "z") historyActionsRef.current?.undo();
        else historyActionsRef.current?.redo();
        return;
      }
      if (key !== "c" || event.shiftKey || !copyShortcutRef.current) return;
      event.preventDefault();
      void copyShortcutRef.current();
    }

    function clearSpacePan() {
      spacePanRef.current = false;
    }

    globalThis.addEventListener("keydown", handleEditorShortcut);
    globalThis.addEventListener("keyup", clearSpacePan);
    globalThis.addEventListener("blur", clearSpacePan);
    return () => {
      globalThis.removeEventListener("keydown", handleEditorShortcut);
      globalThis.removeEventListener("keyup", clearSpacePan);
      globalThis.removeEventListener("blur", clearSpacePan);
    };
  }, []);

  useEffect(() => {
    if (!outputUrl) return undefined;
    return () => URL.revokeObjectURL(outputUrl);
  }, [outputUrl]);

  useEffect(() => {
    if (!uploadedUrl) return undefined;
    return () => URL.revokeObjectURL(uploadedUrl);
  }, [uploadedUrl]);

  const overlayImagesKey = textLayers
    .filter((layer) => layer.kind === "image")
    .map((layer) => `${layer.id}:${layer.imageDataUrl?.length ?? 0}:${layer.imageDataUrl?.slice(0, 24) ?? ""}`)
    .join("|");

  useEffect(() => {
    let active = true;
    preloadMemeImageLayers(textLayers).then(() => {
      if (active) setOverlayImageVersion((current) => current + 1);
    }).catch((cause) => {
      if (active) {
        setOverlayFeedback(`A sticker preview could not be loaded. ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    });
    return () => {
      active = false;
    };
  }, [overlayImagesKey]);

  useEffect(() => {
    if (!initialFile) return;
    setExportError("");
    if (
      initialFile.name?.toLocaleLowerCase().endsWith(".meme") ||
      initialFile.type === "application/vnd.memes.project+json"
    ) {
      void importProject(initialFile);
    } else {
      useUploadedFile(initialFile);
    }
  }, [initialFile]);

  useEffect(() => {
    if (initialDraft) loadDraft(initialDraft);
  }, [initialDraft]);

  useEffect(() => () => {
    variantItems.forEach((variant) => URL.revokeObjectURL(variant.url));
  }, [variantItems]);

  useEffect(() => {
    if (outputUrl) return undefined;

    let animationFrameId = 0;
    function renderCaptionPreview() {
      const preview = previewRef.current;
      const media = previewImageRef.current;
      const canvas = captionCanvasRef.current;
      const { width, height } = getMediaDimensions(media);
      if (!preview || !width || !height || !canvas) return;

      const pixelRatio = globalThis.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(media.offsetWidth * pixelRatio));
      canvas.height = Math.max(1, Math.round(media.offsetHeight * pixelRatio));
      canvas.style.left = `${media.offsetLeft}px`;
      canvas.style.top = `${media.offsetTop}px`;
      canvas.style.width = `${media.offsetWidth}px`;
      canvas.style.height = `${media.offsetHeight}px`;

      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      context.clearRect(0, 0, width, height);
      try {
        drawEditedSource(context, media, stitchPreviewMediaRef.current, width, height, {
          transform,
          effects: imageEffects,
          stitchOrientation,
        });
      } catch (cause) {
        setMediaInfoError(`The preview could not apply a pixel effect. ${cause instanceof Error ? cause.message : String(cause)}`);
        drawEditedSource(context, media, stitchPreviewMediaRef.current, width, height, {
          transform,
          stitchOrientation,
          effects: {
            ...imageEffects,
            pixelate: false,
            chromaticAberration: false,
            noise: false,
            chromaKey: false,
          },
        });
      }
      if (showGrid) {
        context.save();
        context.strokeStyle = "rgba(255,255,255,0.2)";
        context.lineWidth = Math.max(1, width / canvas.width);
        context.beginPath();
        for (let x = gridSizePx; x < width; x += gridSizePx) {
          context.moveTo(x, 0);
          context.lineTo(x, height);
        }
        for (let y = gridSizePx; y < height; y += gridSizePx) {
          context.moveTo(0, y);
          context.lineTo(width, y);
        }
        context.stroke();
        context.restore();
      }
      drawMemeOverlays(
        context,
        textLayers,
        strokes,
        width,
        height,
        fontSizePercent,
        mediaInfo?.isVideo
          ? Math.max(0, media.currentTime * 1000 - timeline.startMs)
          : previewTimeMs,
        { selectedLayerId: selectedTextId, snapGuides },
      );
      if (mediaInfo?.isVideo && !media.paused && !animationFrameId) {
        animationFrameId = globalThis.requestAnimationFrame(() => {
          animationFrameId = 0;
          renderCaptionPreview();
        });
      }
    }

    const media = previewImageRef.current;
    const secondary = stitchPreviewMediaRef.current;
    media?.addEventListener("load", renderCaptionPreview);
    media?.addEventListener("loadeddata", renderCaptionPreview);
    media?.addEventListener("timeupdate", renderCaptionPreview);
    media?.addEventListener("play", renderCaptionPreview);
    media?.addEventListener("pause", renderCaptionPreview);
    secondary?.addEventListener("load", renderCaptionPreview);
    secondary?.addEventListener("loadeddata", renderCaptionPreview);
    renderCaptionPreview();

    const observer = typeof globalThis.ResizeObserver === "function"
      ? new globalThis.ResizeObserver(renderCaptionPreview)
      : null;
    if (previewRef.current) observer?.observe(previewRef.current);
    if (media) observer?.observe(media);
    if (!observer) globalThis.addEventListener("resize", renderCaptionPreview);

    return () => {
      media?.removeEventListener("load", renderCaptionPreview);
      media?.removeEventListener("loadeddata", renderCaptionPreview);
      media?.removeEventListener("timeupdate", renderCaptionPreview);
      media?.removeEventListener("play", renderCaptionPreview);
      media?.removeEventListener("pause", renderCaptionPreview);
      secondary?.removeEventListener("load", renderCaptionPreview);
      secondary?.removeEventListener("loadeddata", renderCaptionPreview);
      if (animationFrameId) globalThis.cancelAnimationFrame(animationFrameId);
      observer?.disconnect();
      if (!observer) globalThis.removeEventListener("resize", renderCaptionPreview);
    };
  }, [
    fontSizePercent,
    imageEffects,
    stitchBlob,
    stitchOrientation,
    stitchPreviewUrl,
    gifOptions,
    gifFramePreviews,
    mediaInfo?.isVideo,
    outputUrl,
    overlayImageVersion,
    previewTimeMs,
    selectedTextId,
    snapGuides,
    sourceUrl,
    showGrid,
    gridSizePx,
    strokes,
    textLayers,
    timeline.startMs,
    timeline.endMs,
    transform,
    selectedGifPreview?.dataUrl,
  ]);

  function invalidateOutput() {
    setOutputUrl("");
    setOutputBlob(null);
    setShareLink("");
    setQrImageUrl("");
    setQrFeedback("");
    setWebhookPayload("");
    setWebhookFeedback("");
    setVariantItems([]);
    setVariantError("");
    setGeneratedFavoriteItem(null);
    setExportError("");
    setCopyFeedback(null);
    setFavoriteActionError("");
    setOutputActionFeedback("");
  }

  function applyCollaboratorSettings(settings) {
    setTextLayers(settings.textLayers);
    setSelectedTextId(settings.textLayers[0]?.id ?? "top");
    setStrokes(settings.strokes);
    setFontSizePercent(settings.fontSizePercent);
    setTransform(settings.transform);
    setImageEffects({ ...DEFAULT_IMAGE_EFFECTS, ...settings.effects });
    setTimeline(settings.timeline);
    setGifOptions({ ...DEFAULT_GIF_OPTIONS, ...settings.gifOptions });
    setIncludeSourceAudio(Boolean(settings.includeSourceAudio));
    setOutputPreset(settings.outputPreset);
    setGifColorCount(settings.gifColorCount);
    setGifDithering(settings.gifDithering);
    setImageOutputFormat(settings.imageOutputFormat ?? "auto");
    setImageOutputQuality(settings.imageOutputQuality ?? 0.9);
    setVideoOutputFormat(settings.videoOutputFormat);
    invalidateOutput();
  }

  async function removeBackground() {
    if (!mediaInfo || mediaInfo.isVideo || mediaInfo.isGif) {
      setBackgroundFeedback("Background removal currently supports still images only.");
      return;
    }
    setIsRemovingBackground(true);
    setBackgroundFeedback("Loading the quantized on-device model; first use downloads it from Hugging Face…");
    try {
      const sourceBlob = await getSourceBlob();
      const cutout = await removeImageBackground(sourceBlob, (progress) => {
        if (progress.status === "progress" && Number.isFinite(progress.progress)) {
          setBackgroundFeedback(`Preparing the local model… ${Math.round(progress.progress)}%`);
        }
      });
      if (cutout.size > 20 * 1024 * 1024) {
        throw new Error("The generated transparent PNG is too large to load into the editor.");
      }
      useUploadedFile(new File([cutout], "background-removed.png", { type: "image/png" }));
      setBackgroundFeedback("Transparent PNG cutout created locally and loaded into the editor.");
    } catch (cause) {
      setBackgroundFeedback(`Background removal failed. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsRemovingBackground(false);
    }
  }

  function updateTextLayer(id, updates) {
    setTextLayers((current) => current.map((layer) =>
      layer.id === id ? { ...layer, ...updates } : layer,
    ));
    invalidateOutput();
  }

  function applyQuickPreset(number) {
    if (number <= 3 && selectedText?.kind !== "image") {
      const availableFonts = favoriteFonts.length
        ? [...new Set([...favoriteFonts, ...MEME_FONTS.map(({ value }) => value)])]
        : MEME_FONTS.map(({ value }) => value);
      updateTextLayer(selectedText.id, { fontFamily: availableFonts[(number - 1) % availableFonts.length] });
      setOverlayFeedback(`Applied font preset ${number}.`);
      return;
    }
    if (number === 4 && selectedText?.kind !== "image") {
      updateTextLayer(selectedText.id, { captionStyle: "black-pill", paddingPercent: 0.12 });
      setOverlayFeedback("Applied the padded caption quick preset.");
      return;
    }
    const filterPresets = {
      5: ["pixelate", true],
      6: ["contrastBoost", true],
      7: ["chromaticAberration", true],
      8: ["noise", true],
    };
    const preset = filterPresets[number];
    if (preset) {
      setImageEffects((current) => ({ ...current, [preset[0]]: preset[1] }));
      invalidateOutput();
      setMediaToolFeedback(`Applied ${preset[0]} quick preset.`);
    } else if (number === 9) {
      setImageEffects((current) => ({
        ...current,
        pixelate: false,
        contrastBoost: false,
        chromaticAberration: false,
        noise: false,
      }));
      invalidateOutput();
      setMediaToolFeedback("Cleared quick filter presets.");
    }
  }

  quickPresetRef.current = applyQuickPreset;

  function applyExportProfile(profileId) {
    const profile = EXPORT_PROFILES[profileId];
    if (!profile) return;
    let videoFormat = profile.videoOutputFormat;
    if (videoFormat === "mp4" && !supportsMP4Export()) {
      videoFormat = supportsWebMExport() ? "webm" : "gif";
    } else if (videoFormat === "webm" && !supportsWebMExport()) {
      videoFormat = supportsMP4Export() ? "mp4" : "gif";
    }
    setOutputPreset(profile.outputPreset);
    setImageOutputFormat(profile.imageOutputFormat);
    setImageOutputQuality(profile.imageOutputQuality);
    setVideoOutputFormat(videoFormat);
    invalidateOutput();
    setProfileFeedback(`${profile.label} profile applied${videoFormat === profile.videoOutputFormat ? "" : `; browser codec support selected ${videoFormat.toUpperCase()} instead`}. GIF/WebP animation settings remain unchanged.`);
  }

  function handleEditorCommand(action) {
    switch (action) {
      case "editor:tour": setTourStep(0); break;
      case "editor:bookmark": addSnapshotBookmark(); break;
      case "editor:grid": setShowGrid((visible) => !visible); break;
      case "editor:rulers": setShowRulers((visible) => !visible); break;
      case "editor:reset-view": setViewport({ scale: 1, x: 0, y: 0 }); break;
      case "editor:add-text": addTextLayer(); break;
      case "editor:add-watermark": addWatermark(); break;
      case "editor:contrast": setImageEffects((current) => ({ ...current, contrastBoost: !current.contrastBoost })); invalidateOutput(); break;
      case "editor:pixelate": setImageEffects((current) => ({ ...current, pixelate: !current.pixelate })); invalidateOutput(); break;
      case "editor:profile-discord": applyExportProfile("discord"); break;
      case "editor:profile-x": applyExportProfile("x"); break;
      case "editor:profile-reddit": applyExportProfile("reddit"); break;
      case "editor:profile-tiktok": applyExportProfile("tiktok"); break;
      case "editor:undo": undoEditorState(); break;
      case "editor:redo": redoEditorState(); break;
      default: break;
    }
  }

  editorCommandRef.current = handleEditorCommand;

  function toggleLayerSelection(layer, event) {
    setSelectedTextId(layer.id);
    const groupIds = layer.groupId
      ? textLayers.filter((entry) => entry.groupId === layer.groupId).map((entry) => entry.id)
      : [layer.id];
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      setSelectedLayerIds((current) => groupIds.every((id) => current.includes(id))
        ? current.filter((id) => !groupIds.includes(id))
        : [...new Set([...current, ...groupIds])]);
    } else {
      setSelectedLayerIds(groupIds);
    }
  }

  function groupSelectedLayers() {
    if (selectedLayerIds.length < 2) return;
    const groupId = createGeneratedFavoriteId();
    setTextLayers((current) => current.map((layer) =>
      selectedLayerIds.includes(layer.id) ? { ...layer, groupId } : layer,
    ));
  }

  function ungroupSelectedLayers() {
    setTextLayers((current) => current.map((layer) =>
      selectedLayerIds.includes(layer.id) ? { ...layer, groupId: undefined } : layer,
    ));
  }

  function moveLayerOrder(fromId, toId) {
    if (!fromId || fromId === toId) return;
    setTextLayers((current) => {
      const fromIndex = current.findIndex(({ id }) => id === fromId);
      const toIndex = current.findIndex(({ id }) => id === toId);
      if (fromIndex < 0 || toIndex < 0) return current;
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    invalidateOutput();
  }

  function updateTransform(key, value) {
    setTransform((current) => ({ ...current, [key]: value }));
    invalidateOutput();
  }

  function updateImageEffect(effect, enabled) {
    setImageEffects((current) => ({ ...current, [effect]: enabled }));
    setMediaInfoError("");
    invalidateOutput();
  }

  function updateGifFrameOrder(nextOrder) {
    const safeOrder = nextOrder.length ? nextOrder : activeGifFrameOrder;
    const previousDuration = activeGifFrameOrder.reduce(
      (total, index) => total + (gifFramePreviews[index]?.delayMs ?? 100),
      0,
    );
    setGifOptions((current) => ({ ...current, frameOrder: safeOrder }));
    const nextDuration = safeOrder.reduce(
      (total, index) => total + (gifFramePreviews[index]?.delayMs ?? 100),
      0,
    );
    setTimeline((current) => ({
      ...current,
      startMs: Math.min(current.startMs, Math.max(0, nextDuration - 20)),
      endMs: current.endMs === previousDuration
        ? nextDuration
        : Math.min(current.endMs || nextDuration, nextDuration),
    }));
    setPreviewTimeMs(0);
    invalidateOutput();
  }

  function moveGifFrame(position, offset) {
    const next = [...activeGifFrameOrder];
    const destination = position + offset;
    if (destination < 0 || destination >= next.length) return;
    [next[position], next[destination]] = [next[destination], next[position]];
    setSelectedGifFramePosition(destination);
    updateGifFrameOrder(next);
  }

  function duplicateGifFrame(position) {
    const next = [...activeGifFrameOrder];
    next.splice(position + 1, 0, next[position]);
    setSelectedGifFramePosition(position + 1);
    updateGifFrameOrder(next);
  }

  function deleteGifFrame(position) {
    if (activeGifFrameOrder.length <= 1) {
      setMediaToolFeedback("A GIF must keep at least one frame.");
      return;
    }
    const next = activeGifFrameOrder.filter((_index, itemPosition) => itemPosition !== position);
    setSelectedGifFramePosition(Math.min(position, next.length - 1));
    updateGifFrameOrder(next);
    setMediaToolFeedback("");
  }

  function chooseAuxiliaryFile(file, kind) {
    if (!file) return;
    const maxBytes = kind === "sound" ? 5 * 1024 * 1024 : 20 * 1024 * 1024;
    const supported = kind === "sound"
      ? file.type.startsWith("audio/")
      : file.type.startsWith("image/") || file.type.startsWith("video/");
    if (!supported || file.size > maxBytes) {
      setMediaToolFeedback(kind === "sound"
        ? "Choose an audio file up to 5 MB."
        : "Choose an image or video file up to 20 MB for comparison.");
      return;
    }
    if (kind === "stitch") setStitchBlob(file);
    else setSoundEffectBlob(file);
    setMediaToolFeedback("");
    invalidateOutput();
  }

  async function exportComicStrip() {
    setMediaToolFeedback("Building a local comic strip…");
    try {
      const blob = await createVideoComicStrip(uploadedBlob || sourceUrl, {
        startMs: timeline.startMs,
        endMs: timeline.endMs,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "meme-comic-strip.png";
      link.click();
      globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMediaToolFeedback("Comic strip PNG downloaded.");
    } catch (cause) {
      setMediaToolFeedback(`Comic strip could not be created. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function toggleDeepFry() {
    const effects = ["pixelate", "contrastBoost", "chromaticAberration", "noise"];
    const allEnabled = effects.every((effect) => imageEffects[effect]);
    setImageEffects((current) => ({
      ...current,
      ...Object.fromEntries(effects.map((effect) => [effect, !allEnabled])),
    }));
    setMediaInfoError("");
    invalidateOutput();
  }

  function updateCaptionStyle(id, captionStyle) {
    const modernStyle = captionStyle === "black-pill" || captionStyle === "white-pill";
    updateTextLayer(id, {
      captionStyle,
      fontFamily: modernStyle ? "Arial, sans-serif" : MEME_FONTS[0].value,
      fontWeight: 900,
      uppercase: !modernStyle,
      outline: !modernStyle,
      shadow: modernStyle,
      ...(captionStyle === "white-pill"
        ? { color: "#111111" }
        : { color: "#ffffff" }),
    });
  }

  function addPositionKeyframe() {
    if (!selectedText) return;
    const timeMs = Math.max(0, Math.min(selectedDurationMs, previewTimeMs));
    const currentKeyframes = selectedText.keyframes ?? [];
    if (currentKeyframes.length >= 60 && !currentKeyframes.some((entry) => entry.timeMs === timeMs)) {
      setFaceFeedback("This layer already has the maximum of 60 position keyframes.");
      return;
    }
    const keyframe = {
      timeMs,
      x: selectedText.x ?? 0.5,
      y: selectedText.y ?? (selectedText.position === "top" ? 0.08 : 0.92),
    };
    setTextLayers((current) => current.map((layer) => layer.id === selectedText.id
      ? {
          ...layer,
          position: "custom",
          keyframes: [
            ...(layer.keyframes ?? []).filter((entry) => entry.timeMs !== timeMs),
            keyframe,
          ].sort((left, right) => left.timeMs - right.timeMs),
        }
      : layer));
    invalidateOutput();
  }

  function toggleVideoPreview() {
    const video = previewImageRef.current;
    if (!mediaInfo?.isVideo || !video) return;
    if (video.paused) {
      video.play().catch((cause) => {
        setMediaInfoError(`Video preview could not play. ${cause instanceof Error ? cause.message : String(cause)}`);
      });
      if (stitchPreviewMediaRef.current instanceof globalThis.HTMLVideoElement) {
        stitchPreviewMediaRef.current.play().catch((cause) => {
          setMediaToolFeedback(`Comparison video preview could not play. ${cause instanceof Error ? cause.message : String(cause)}`);
        });
      }
    } else {
      video.pause();
      if (stitchPreviewMediaRef.current instanceof globalThis.HTMLVideoElement) {
        stitchPreviewMediaRef.current.pause();
      }
    }
  }

  function addTextLayer(text = "NEW TEXT", kind = "text") {
    const id = createGeneratedFavoriteId();
    const layer = {
      id,
      label: kind === "sticker" ? text : `Text ${textLayers.length - 1}`,
      text,
      kind,
      position: "custom",
      x: 0.5,
      y: 0.5,
      ...(kind === "sticker" ? { fontSizePercent: 20 } : {}),
      fontFamily: kind === "sticker" ? "sans-serif" : 'Impact, "Arial Black", sans-serif',
      fontWeight: kind === "sticker" ? 400 : 900,
      uppercase: kind !== "sticker",
      outline: kind !== "sticker",
      color: "#ffffff",
      strokeColor: "#000000",
    };
    setTextLayers((current) => [...current, layer]);
    setSelectedTextId(id);
    setIsDrawing(false);
    invalidateOutput();
  }

  function addWatermark() {
    const existing = textLayers.find((layer) => layer.isWatermark);
    if (existing) {
      setSelectedTextId(existing.id);
      return;
    }
    const id = createGeneratedFavoriteId();
    setTextLayers((current) => [...current, {
      id,
      label: "Watermark",
      text: "@yourhandle",
      kind: "text",
      isWatermark: true,
      position: "custom",
      x: 0.96,
      y: 0.95,
      align: "right",
      fontFamily: "Arial, sans-serif",
      fontWeight: 700,
      fontSizePercent: 4,
      color: "#ffffff",
      opacity: 0.72,
      uppercase: false,
      outline: false,
      shadow: true,
      shadowColor: "#000000",
      shadowBlur: 4,
      shadowOpacity: 0.8,
      shadowAngle: 55,
      shadowDistance: 2,
    }]);
    setSelectedTextId(id);
    invalidateOutput();
  }

  async function extractPalette() {
    setPaletteFeedback("Scanning the template colors…");
    let objectUrl;
    try {
      const sourceBlob = await getSourceBlob();
      objectUrl = URL.createObjectURL(sourceBlob);
      const image = new globalThis.Image();
      image.src = objectUrl;
      if (typeof image.decode === "function") await image.decode();
      else await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error("The template image could not be decoded."));
      });
      const canvas = document.createElement("canvas");
      canvas.width = 48;
      canvas.height = 48;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("This browser could not sample the template colors.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const counts = new Map();
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index + 3] < 180) continue;
        const channels = [pixels[index], pixels[index + 1], pixels[index + 2]]
          .map((channel) => Math.min(255, Math.round(channel / 32) * 32));
        const color = `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
        counts.set(color, (counts.get(color) ?? 0) + 1);
      }
      const colors = [...counts.entries()]
        .sort((left, right) => right[1] - left[1])
        .slice(0, 6)
        .map(([color]) => color);
      if (!colors.length) throw new Error("No opaque template colors could be sampled.");
      setPaletteColors(colors);
      setPaletteFeedback("Choose a swatch to apply it to the selected text layer.");
    } catch (cause) {
      setPaletteFeedback(`Color palette extraction failed. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  }

  async function addImageLayer(file) {
    if (!file) return;
    setOverlayFeedback("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setOverlayFeedback("Choose a PNG, JPEG, or WebP image for a sticker layer.");
      return;
    }
    if (file.size > MAX_STICKER_IMAGE_BYTES) {
      setOverlayFeedback("Sticker images must be 3 MB or smaller.");
      return;
    }
    const imageLayers = textLayers.filter((layer) => layer.kind === "image");
    const currentBytes = imageLayers.reduce(
      (total, layer) => total + Math.ceil((layer.imageDataUrl?.length ?? 0) * 0.75),
      0,
    );
    if (imageLayers.length >= MAX_STICKER_IMAGE_LAYERS) {
      setOverlayFeedback(`You can add up to ${MAX_STICKER_IMAGE_LAYERS} image stickers.`);
      return;
    }
    if (currentBytes + file.size > MAX_STICKER_IMAGE_TOTAL_BYTES) {
      setOverlayFeedback("Image sticker layers are limited to 6 MB combined.");
      return;
    }
    try {
      const imageDataUrl = await readFileAsDataUrl(file);
      if (typeof imageDataUrl !== "string") {
        throw new Error("The sticker image could not be encoded.");
      }
      const image = await decodeImage(imageDataUrl);
      if (!image.naturalWidth || !image.naturalHeight ||
        image.naturalWidth * image.naturalHeight > 16_000_000) {
        throw new Error("The sticker image dimensions are too large to edit safely.");
      }
      const id = createGeneratedFavoriteId();
      const layer = {
        id,
        label: file.name || `Image sticker ${imageLayers.length + 1}`,
        kind: "image",
        text: "",
        imageDataUrl,
        position: "custom",
        x: 0.5,
        y: 0.5,
        widthPercent: 0.25,
        rotation: 0,
      };
      setTextLayers((current) => [...current, layer]);
      setSelectedTextId(id);
      setOverlayFeedback(`Added ${layer.label}. Drag it on the canvas to position it.`);
      setIsDrawing(false);
      invalidateOutput();
    } catch (cause) {
      setOverlayFeedback(`Sticker image could not be added. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function imagePoint(event) {
    const image = previewImageRef.current;
    if (!image) return null;
    const bounds = image.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  }

  function startPreviewPointer(event) {
    if (outputUrl) return;
    if (event.button === 1 || spacePanRef.current) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      pointerActionRef.current = {
        kind: "pan",
        startX: event.clientX,
        startY: event.clientY,
        startViewport: viewport,
      };
      return;
    }
    const point = imagePoint(event);
    if (!point) return;
    if (isPickingChromaColor) {
      try {
        const media = previewImageRef.current;
        const { width, height } = getMediaDimensions(media);
        const sampler = document.createElement("canvas");
        sampler.width = 1;
        sampler.height = 1;
        const context = sampler.getContext("2d", { willReadFrequently: true });
        if (!context || !media || !width || !height) {
          throw new Error("The current preview frame is not ready to sample.");
        }
        context.drawImage(
          media,
          Math.min(width - 1, Math.floor(point.x * width)),
          Math.min(height - 1, Math.floor(point.y * height)),
          1,
          1,
          0,
          0,
          1,
          1,
        );
        const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
        const color = `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
        setImageEffects((current) => ({ ...current, chromaKeyColor: color }));
        setMediaToolFeedback(`Sampled ${color} from the preview.`);
      } catch (cause) {
        setMediaToolFeedback(`The preview color could not be sampled. ${cause instanceof Error ? cause.message : String(cause)}`);
      }
      setIsPickingChromaColor(false);
      invalidateOutput();
      return;
    }
    if (event.target === previewImageRef.current && mediaInfo?.isVideo) return;
    setSnapGuides({ vertical: null, horizontal: null });
    event.currentTarget.setPointerCapture(event.pointerId);
    if (isDrawing) {
      const stroke = {
        id: createGeneratedFavoriteId(),
        color: drawingColor,
        widthPercent: drawingWidthPercent,
        points: [point],
      };
      pointerActionRef.current = { kind: "draw", id: stroke.id };
      setStrokes((current) => [...current, stroke]);
      invalidateOutput();
      return;
    }

    const { width, height } = getMediaDimensions(previewImageRef.current);
    const context = captionCanvasRef.current?.getContext("2d");
    if (!width || !height || !context) return;
    const pixelPoint = { x: point.x * width, y: point.y * height };
    const selectedBounds = selectedText
      ? getMemeLayerBounds(context, selectedText, width, height, fontSizePercent)
      : null;
    let activeLayer = selectedText;
    let target = getMemeLayerPointerTarget(pixelPoint, selectedBounds);
    if (!target) {
      for (const layer of [...textLayers].reverse()) {
        if (layer.kind !== "image" && !layer.text.trim()) continue;
        const bounds = getMemeLayerBounds(context, layer, width, height, fontSizePercent);
        target = getMemeLayerPointerTarget(pixelPoint, bounds);
        if (target) {
          activeLayer = layer;
          break;
        }
      }
    }
    if (!target || !activeLayer) return;
    const groupIds = selectedLayerIds.includes(activeLayer.id)
      ? selectedLayerIds
      : activeLayer.groupId
        ? textLayers.filter((entry) => entry.groupId === activeLayer.groupId).map((entry) => entry.id)
        : [activeLayer.id];
    setSelectedTextId(activeLayer.id);
    setSelectedLayerIds(groupIds);
    const bounds = getMemeLayerBounds(context, activeLayer, width, height, fontSizePercent);
    const layerCenter = {
      x: bounds.centerX / width,
      y: bounds.centerY / height,
    };
    if (target === "rotate") {
      pointerActionRef.current = {
        kind: "rotate",
        id: activeLayer.id,
        center: layerCenter,
        startAngle: Math.atan2(point.y - layerCenter.y, point.x - layerCenter.x),
        rotation: activeLayer.rotation ?? 0,
      };
    } else if (target === "resize") {
      if (groupIds.length > 1) {
        const layers = textLayers.filter(({ id }) => groupIds.includes(id)).map((layer) => {
          const layerBounds = getMemeLayerBounds(context, layer, width, height, fontSizePercent);
          return {
            id: layer.id,
            x: layerBounds.centerX / width,
            y: layerBounds.centerY / height,
            image: layer.kind === "image",
            size: layer.kind === "image"
              ? layer.widthPercent ?? 0.25
              : layer.fontSizePercent ?? fontSizePercent,
          };
        });
        const center = {
          x: layers.reduce((sum, layer) => sum + layer.x, 0) / layers.length,
          y: layers.reduce((sum, layer) => sum + layer.y, 0) / layers.length,
        };
        pointerActionRef.current = {
          kind: "resize-group",
          center,
          startDistance: Math.hypot(point.x - center.x, point.y - center.y),
          layers,
        };
      } else {
        pointerActionRef.current = {
          kind: "resize",
          id: activeLayer.id,
          center: layerCenter,
          startDistance: Math.hypot(point.x - layerCenter.x, point.y - layerCenter.y),
          size: activeLayer.kind === "image"
            ? activeLayer.widthPercent ?? 0.25
            : activeLayer.fontSizePercent ?? fontSizePercent,
          image: activeLayer.kind === "image",
        };
      }
    } else {
      if (groupIds.length > 1) {
        pointerActionRef.current = {
          kind: "move-group",
          startPoint: point,
          layers: textLayers.filter(({ id }) => groupIds.includes(id)).map((layer) => {
            const layerBounds = getMemeLayerBounds(context, layer, width, height, fontSizePercent);
            return { id: layer.id, x: layerBounds.centerX / width, y: layerBounds.centerY / height };
          }),
        };
      } else {
        pointerActionRef.current = {
          kind: "move",
          id: activeLayer.id,
          offsetX: point.x - layerCenter.x,
          offsetY: point.y - layerCenter.y,
        };
      }
    }
  }

  function movePreviewPointer(event) {
    const action = pointerActionRef.current;
    if (action?.kind === "pan") {
      setViewport({
        ...action.startViewport,
        x: action.startViewport.x + event.clientX - action.startX,
        y: action.startViewport.y + event.clientY - action.startY,
      });
      return;
    }
    const point = imagePoint(event);
    if (!action || !point) return;
    if (action.kind === "draw") {
      setStrokes((current) => current.map((stroke) =>
        stroke.id === action.id
          ? { ...stroke, points: [...stroke.points, point] }
          : stroke,
      ));
      return;
    }
    if (action.kind === "move") {
      const rawX = Math.max(0, Math.min(1, point.x - action.offsetX));
      const rawY = Math.max(0, Math.min(1, point.y - action.offsetY));
      const { width, height } = getMediaDimensions(previewImageRef.current);
      const xStep = showGrid ? gridSizePx / Math.max(1, width) : 0;
      const yStep = showGrid ? gridSizePx / Math.max(1, height) : 0;
      const snapX = xStep ? Math.round(rawX / xStep) * xStep : [0.08, 0.5, 0.92].find((target) => Math.abs(rawX - target) < 0.018);
      const snapY = yStep ? Math.round(rawY / yStep) * yStep : [0.08, 0.5, 0.92].find((target) => Math.abs(rawY - target) < 0.018);
      const snappedX = snapX != null && Math.abs(rawX - snapX) < 0.018 ? snapX : null;
      const snappedY = snapY != null && Math.abs(rawY - snapY) < 0.018 ? snapY : null;
      const x = snappedX ?? rawX;
      const y = snappedY ?? rawY;
      setSnapGuides({ vertical: snappedX ?? null, horizontal: snappedY ?? null });
      setTextLayers((current) => current.map((layer) =>
        layer.id === action.id ? { ...layer, position: "custom", x, y } : layer,
      ));
      invalidateOutput();
      return;
    }
    if (action.kind === "move-group") {
      const deltaX = point.x - action.startPoint.x;
      const deltaY = point.y - action.startPoint.y;
      setTextLayers((current) => current.map((layer) => {
        const start = action.layers.find((entry) => entry.id === layer.id);
        if (!start) return layer;
        return {
          ...layer,
          position: "custom",
          x: Math.max(0, Math.min(1, start.x + deltaX)),
          y: Math.max(0, Math.min(1, start.y + deltaY)),
        };
      }));
      invalidateOutput();
      return;
    }
    if (action.kind === "resize-group") {
      const distance = Math.hypot(point.x - action.center.x, point.y - action.center.y);
      const factor = Math.max(0.25, distance / Math.max(0.01, action.startDistance));
      setTextLayers((current) => current.map((layer) => {
        const original = action.layers.find((entry) => entry.id === layer.id);
        if (!original) return layer;
        const size = original.size * factor;
        return original.image
          ? { ...layer, widthPercent: Math.max(0.05, Math.min(0.8, size)) }
          : { ...layer, fontSizePercent: Math.max(5, Math.min(24, size)) };
      }));
      invalidateOutput();
      return;
    }
    setSnapGuides({ vertical: null, horizontal: null });
    setTextLayers((current) => current.map((layer) => {
      if (layer.id !== action.id) return layer;
      if (action.kind === "rotate") {
        const angle = Math.atan2(point.y - action.center.y, point.x - action.center.x);
        let delta = angle - action.startAngle;
        if (delta > Math.PI) delta -= Math.PI * 2;
        if (delta < -Math.PI) delta += Math.PI * 2;
        const rotation = action.rotation + (delta * 180) / Math.PI;
        return { ...layer, rotation: ((rotation + 180) % 360 + 360) % 360 - 180 };
      }
      if (action.kind === "resize") {
        const distance = Math.hypot(point.x - action.center.x, point.y - action.center.y);
        const size = action.size * Math.max(0.25, distance / Math.max(0.01, action.startDistance));
        return action.image
          ? { ...layer, widthPercent: Math.max(0.05, Math.min(0.8, size)) }
          : { ...layer, fontSizePercent: Math.max(5, Math.min(24, size)) };
      }
      return layer;
    }));
    invalidateOutput();
  }

  function endPreviewPointer() {
    pointerActionRef.current = null;
    setSnapGuides({ vertical: null, horizontal: null });
  }

  async function useUploadedFile(file) {
    if (!file) return false;
    const sequence = ++uploadSequenceRef.current;
    const supportedTypes = new Set([
      "image/gif", "image/jpeg", "image/png", "image/webp",
      "video/mp4", "video/webm", "video/ogg", "video/quicktime",
    ]);
    if (!supportedTypes.has(file.type)) {
      setExportError("Choose a GIF, JPEG, PNG, WebP, MP4, WebM, Ogg, or QuickTime video.");
      return false;
    }
    if (file.size > 20 * 1024 * 1024) {
      setExportError("This media file is too large to edit in the browser (20 MB maximum).");
      return false;
    }

    let safeFile = file;
    try {
      safeFile = await stripPhotoMetadata(file);
    } catch (cause) {
      if (sequence === uploadSequenceRef.current) {
        setExportError(`Photo privacy processing failed. ${cause instanceof Error ? cause.message : String(cause)}`);
      }
      return false;
    }
    if (sequence !== uploadSequenceRef.current) return false;

    autoDraftIdRef.current = null;
    resetEditorHistory();
    draftSourceUrlRef.current = "";
    draftTitleRef.current = safeFile.name || item?.title || "Untitled meme";
    setUploadedBlob(safeFile);
    setUploadedUrl(URL.createObjectURL(safeFile));
    setTimeline({ startMs: 0, endMs: 0, speed: 1, reverse: false });
    setGifOptions(DEFAULT_GIF_OPTIONS);
    setGifFramePreviews([]);
    setSelectedGifFramePosition(0);
    setStitchBlob(null);
    setSoundEffectBlob(null);
    setIncludeSourceAudio(false);
    setVideoOutputFormat("gif");
    setImageOutputFormat("auto");
    setVariantItems([]);
    setOutputUrl("");
    setOutputBlob(null);
    setGeneratedFavoriteItem(null);
    setExportError("");
    setCopyFeedback(null);
    setShareLink("");
    setShareLinkFeedback("");
    setFavoriteActionError("");
    setOutputActionFeedback("");
    return true;
  }

  async function saveDraft() {
    if (!sourceUrl && !uploadedBlob) return;
    setIsSavingDraft(true);
    setDraftFeedback("");
    try {
      let sourceBlob = uploadedBlob;
      if (!sourceBlob) {
        const response = await fetch(sourceUrl);
        if (!response.ok) throw new Error(`Image request returned HTTP ${response.status}.`);
        sourceBlob = await response.blob();
      }
      const id = autoDraftIdRef.current ?? createGeneratedFavoriteId().replace("edited-", "draft-");
      const draft = createDraftRecord(sourceBlob, id);
      await saveMemeDraft(draft);
      autoDraftIdRef.current = id;
      setDrafts((current) => [draft, ...current.filter((entry) => entry.id !== id)]);
      setDraftFeedback("Draft saved in this browser.");
    } catch (cause) {
      setDraftFeedback(`Draft could not be saved. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsSavingDraft(false);
    }
  }

  async function getSourceBlob() {
    if (uploadedBlob) return uploadedBlob;
    const response = await fetch(sourceUrl);
    if (!response.ok) throw new Error(`Image request returned HTTP ${response.status}.`);
    return response.blob();
  }

  function getAnimationExportOptions() {
    return {
      frameOrder: activeGifFrameOrder,
      loopCount: gifOptions.loopCount,
      pingPong: gifOptions.pingPong,
      glitchTransitions: gifOptions.glitchTransitions,
      glitchEvery: gifOptions.glitchEvery,
      stitchSourceBlob: stitchBlob,
      stitchOrientation,
      soundEffectBlob,
      soundEffectLoop,
      includeSourceAudio,
    };
  }

  async function exportProject() {
    try {
      const blob = await createPortableProjectBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "meme-project.meme";
      link.click();
      globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setProjectFeedback("Portable project downloaded.");
    } catch (cause) {
      setProjectFeedback(`Project could not be exported. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  async function createPortableProjectBlob() {
    const sourceBlob = await getSourceBlob();
    return createMemeProject(sourceBlob, {
      textLayers,
      strokes,
      fontSizePercent,
      transform,
      effects: imageEffects,
      timeline,
      gifOptions: { ...gifOptions, frameOrder: activeGifFrameOrder },
      stitchSourceBlob: stitchBlob,
      soundEffectBlob,
      stitchOrientation,
      soundEffectLoop,
      includeSourceAudio,
      outputPreset,
      gifColorCount,
      gifDithering,
      imageOutputFormat: resolvedImageOutputFormat,
      imageOutputQuality,
      videoOutputFormat,
    });
  }

  async function createDraftTransferFile() {
    const blob = await createPortableProjectBlob();
    return new File([blob], "meme-project.meme", { type: blob.type });
  }

  function receiveCollaboratorFile(file) {
    if (file.name.toLowerCase().endsWith(".meme")) {
      void importProject(file);
      return;
    }
    useUploadedFile(file);
  }

  async function importProject(file) {
    if (!file) return;
    try {
      const project = await readMemeProject(file);
      const { settings } = project;
      autoDraftIdRef.current = null;
      resetEditorHistory();
      draftSourceUrlRef.current = "";
      draftTitleRef.current = project.sourceName || file.name || "Untitled meme";
      setUploadedBlob(project.sourceBlob);
      setUploadedUrl(URL.createObjectURL(project.sourceBlob));
      setTextLayers(settings.textLayers);
      setSelectedTextId(settings.textLayers[0]?.id ?? "top");
      setStrokes(settings.strokes);
      setFontSizePercent(Number(settings.fontSizePercent) || 8);
      setTransform(settings.transform ?? { zoom: 1, brightness: 100, contrast: 100, flipX: false });
      setImageEffects({ ...DEFAULT_IMAGE_EFFECTS, ...settings.effects });
      setTimeline(settings.timeline ?? { startMs: 0, endMs: 0, speed: 1, reverse: false });
      setGifOptions({ ...DEFAULT_GIF_OPTIONS, ...settings.gifOptions });
      setOutputPreset(EXPORT_PRESETS[settings.outputPreset] ? settings.outputPreset : "original");
      setGifColorCount([128, 192, 256].includes(Number(settings.gifColorCount))
        ? Number(settings.gifColorCount)
        : 256);
      setGifDithering(Boolean(settings.gifDithering));
      setImageOutputFormat(settings.imageOutputFormat ?? "auto");
      setImageOutputQuality(settings.imageOutputQuality ?? 0.9);
      setVideoOutputFormat(["webm", "mp4"].includes(settings.videoOutputFormat)
        ? settings.videoOutputFormat
        : "gif");
      setStitchBlob(project.stitchSourceBlob);
      setSoundEffectBlob(project.soundEffectBlob);
      setStitchOrientation(settings.stitchOrientation ?? "vertical");
      setSoundEffectLoop(settings.soundEffectLoop !== false);
      setIncludeSourceAudio(Boolean(settings.includeSourceAudio));
      invalidateOutput();
      setShareLink("");
      setShareLinkFeedback("");
      setProjectFeedback(`Loaded project from ${file.name}.`);
    } catch (cause) {
      setProjectFeedback(`Project could not be imported. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  async function generateCaptionIdeas() {
    const media = previewImageRef.current;
    if (!media) {
      setCopilotFeedback("Load an image or video before asking for visual caption ideas.");
      return;
    }
    const languageModel = globalThis.LanguageModel ?? globalThis.ai?.languageModel;
    if (typeof languageModel?.create !== "function") {
      setCopilotFeedback("This browser does not expose its built-in on-device AI. Your text stays local; you can enter caption variants below.");
      return;
    }

    setCopilotFeedback("Generating caption ideas on this device…");
    let session;
    try {
      const modelOptions = {
        expectedInputs: [
          { type: "text", languages: ["en"] },
          { type: "image" },
        ],
        expectedOutputs: [{ type: "text", languages: ["en"] }],
      };
      const availability = await languageModel.availability?.(modelOptions);
      if (availability === "unavailable") {
        throw new Error("The browser's on-device model does not support image input here.");
      }
      session = await languageModel.create(modelOptions);
      const ideaText = await session.prompt([{
        role: "user",
        content: [
          {
            type: "text",
            value: `Look at this image or video frame and suggest four short, distinct meme captions. Use this optional idea or mood as extra context: "${copilotPrompt.trim() || selectedText?.text || item?.title || "a funny reaction"}". Return only one caption per line, without numbering.`,
          },
          { type: "image", value: media },
        ],
      }]);
      const suggestions = String(ideaText)
        .split(/\n+/)
        .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim())
        .filter(Boolean)
        .slice(0, 4);
      if (!suggestions.length) throw new Error("The on-device model returned no caption ideas.");
      setVariantCaptions(suggestions.join("\n"));
      setCopilotFeedback("Captions generated from the preview on-device. Media was not uploaded; review before generating variants.");
    } catch (cause) {
      setCopilotFeedback(`On-device caption ideas failed. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      session?.destroy?.();
    }
  }

  async function generateVariants() {
    const captions = [...new Set(variantCaptions.split("\n").map((line) => line.trim()).filter(Boolean))].slice(0, 4);
    if (captions.length < 2) {
      setVariantError("Enter at least two captions, one per line.");
      return;
    }
    if (!selectedText || selectedText.kind === "image") {
      setVariantError("Choose a text layer to vary.");
      return;
    }
    setIsGeneratingVariants(true);
    setVariantError("");
    const generated = [];
    try {
      const sourceBlob = await getSourceBlob();
      for (const caption of captions) {
        const layers = textLayers.map((layer) =>
          layer.id === selectedText.id ? { ...layer, text: caption } : layer,
        );
        const blob = await createCaptionedMedia(sourceBlob, {
          textLayers: layers,
          strokes,
          fontSizePercent,
          transform,
          effects: imageEffects,
          trimStartMs: timeline.startMs,
          trimEndMs: timeline.endMs,
          speed: timeline.speed,
          reverse: timeline.reverse,
          ...(outputDimensions
            ? { outputWidth: outputDimensions.width, outputHeight: outputDimensions.height }
            : {}),
          colorCount: gifColorCount,
          dither: gifDithering,
          outputFormat: selectedOutputFormat,
          imageOutputQuality,
          ...getAnimationExportOptions(),
        });
        generated.push({ caption, blob, url: URL.createObjectURL(blob) });
      }
      setVariantItems(generated);
    } catch (cause) {
      generated.forEach((variant) => URL.revokeObjectURL(variant.url));
      setVariantError(`Variants could not be generated. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsGeneratingVariants(false);
    }
  }

  function useVariant(variant) {
    setOutputUrl(URL.createObjectURL(variant.blob));
    setOutputBlob(variant.blob);
    setGeneratedFavoriteItem(variant.blob.type === "image/gif" ? {
      id: createGeneratedFavoriteId(),
      title: `Edited ${item?.title || "GIF"}`,
      captionText: variant.caption,
      imageUrl: item?.imageUrl || "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
      provider: "meme-editor",
      kind: "gif",
    } : null);
    setIsPreviewOpen(true);
    setOutputActionFeedback(`Selected variant: “${variant.caption}”.`);
  }

  async function suggestFaceSafePlacement() {
    const FaceDetectorApi = globalThis.FaceDetector;
    const image = previewImageRef.current;
    if (typeof FaceDetectorApi !== "function") {
      setFaceFeedback("Face detection is not available in this browser. Drag the selected layer to position it manually.");
      return;
    }
    const { width, height } = getMediaDimensions(image);
    if (!width || !selectedText) {
      setFaceFeedback("Load media and select a text or sticker layer first.");
      return;
    }
    setIsDetectingFaces(true);
    setFaceFeedback("");
    const video = mediaInfo?.isVideo ? image : null;
    const wasPlaying = video ? !video.paused : false;
    const originalTime = video?.currentTime ?? 0;
    try {
      const detector = new FaceDetectorApi({ fastMode: true, maxDetectedFaces: 10 });
      if (video) video.pause();
      const sampleCount = video
        ? Math.min(11, Math.max(2, Math.ceil(selectedDurationMs / 1000) + 1))
        : 1;
      const trackedPositions = [];
      const candidates = [
        { x: 0.5, y: 0.12 },
        { x: 0.5, y: 0.88 },
        { x: 0.5, y: 0.5 },
      ];

      for (let index = 0; index < sampleCount; index += 1) {
        const timeMs = sampleCount === 1
          ? 0
          : Math.min(
              Math.max(0, selectedDurationMs - 1),
              Math.round((selectedDurationMs * index) / (sampleCount - 1)),
            );
        if (video) {
          await seekVideoElement(video, (timeline.startMs + timeMs) / 1000);
        }
        const faces = await detector.detect(image);
        if (!faces.length) continue;

        const placement = candidates.map((candidate) => {
          const textBox = {
            left: candidate.x - 0.42,
            right: candidate.x + 0.42,
            top: candidate.y - 0.08,
            bottom: candidate.y + 0.08,
          };
          const overlap = faces.reduce((score, face) => {
            const box = face.boundingBox;
            const faceBox = {
              left: box.x / width,
              right: (box.x + box.width) / width,
              top: box.y / height,
              bottom: (box.y + box.height) / height,
            };
            const overlapWidth = Math.max(
              0,
              Math.min(textBox.right, faceBox.right) - Math.max(textBox.left, faceBox.left),
            );
            const overlapHeight = Math.max(
              0,
              Math.min(textBox.bottom, faceBox.bottom) - Math.max(textBox.top, faceBox.top),
            );
            return score + overlapWidth * overlapHeight;
          }, 0);
          return { ...candidate, overlap };
        }).sort((left, right) => left.overlap - right.overlap)[0];
        trackedPositions.push({ timeMs, x: placement.x, y: placement.y });
      }

      if (!trackedPositions.length) {
        setFaceFeedback("No faces found. Drag the layer manually or try another frame.");
        return;
      }

      updateTextLayer(selectedText.id, {
        x: trackedPositions[0].x,
        y: trackedPositions[0].y,
        position: "custom",
        ...(video ? { keyframes: trackedPositions } : {}),
      });
      setFaceFeedback(video
        ? `Tracked a face-safe caption position across ${trackedPositions.length} sampled video frames on this device.`
        : "Suggested a low-overlap position using face detection on this device.");
    } catch (cause) {
      setFaceFeedback(`Face detection failed. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      if (video) {
        try {
          await seekVideoElement(video, originalTime);
          if (wasPlaying) await video.play();
        } catch (cause) {
          setFaceFeedback(`Face tracking finished, but video preview could not be restored. ${cause instanceof Error ? cause.message : String(cause)}`);
        }
      }
      setIsDetectingFaces(false);
    }
  }

  function loadDraft(draft) {
    autoDraftIdRef.current = draft.id;
    resetEditorHistory();
    draftTitleRef.current = draft.title;
    draftSourceUrlRef.current = draft.sourceUrl || "";
    setUploadedBlob(draft.sourceBlob);
    setUploadedUrl(URL.createObjectURL(draft.sourceBlob));
    setTextLayers(draft.textLayers);
    setSelectedTextId(draft.textLayers[0]?.id ?? "top");
    setStrokes(draft.strokes);
    setFontSizePercent(draft.fontSizePercent);
    setTransform(draft.transform);
    setImageEffects({ ...DEFAULT_IMAGE_EFFECTS, ...draft.effects });
    setTimeline(draft.timeline ?? { startMs: 0, endMs: 0, speed: 1, reverse: false });
    setGifOptions({ ...DEFAULT_GIF_OPTIONS, ...draft.gifOptions });
    setStitchBlob(draft.stitchBlob ?? null);
    setSoundEffectBlob(draft.soundEffectBlob ?? null);
    setStitchOrientation(draft.stitchOrientation ?? "vertical");
    setSoundEffectLoop(draft.soundEffectLoop ?? true);
    setIncludeSourceAudio(Boolean(draft.includeSourceAudio));
    setOutputPreset(draft.outputPreset ?? "original");
    setGifColorCount(draft.gifColorCount);
    setGifDithering(draft.gifDithering);
    setImageOutputFormat(draft.imageOutputFormat ?? "auto");
    setImageOutputQuality(draft.imageOutputQuality ?? 0.9);
    setVideoOutputFormat(["webm", "mp4"].includes(draft.videoOutputFormat)
      ? draft.videoOutputFormat
      : "gif");
    setOutputUrl("");
    setOutputBlob(null);
    setVariantItems([]);
    setGeneratedFavoriteItem(null);
    setDraftFeedback(`Loaded “${draft.title}”.`);
  }

  async function removeDraft(draft) {
    try {
      await deleteMemeDraft(draft.id);
      if (autoDraftIdRef.current === draft.id) autoDraftIdRef.current = null;
      setDrafts((current) => current.filter((entry) => entry.id !== draft.id));
      setDraftFeedback("Draft removed.");
    } catch (cause) {
      setDraftFeedback(`Draft could not be removed. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  async function createMeme(event) {
    event.preventDefault();
    setIsExporting(true);
    setIsPreviewOpen(true);
    setExportError("");
    setOutputUrl("");
    setOutputBlob(null);
    setGeneratedFavoriteItem(null);
    setCopyFeedback(null);
    setFavoriteActionError("");
    setOutputActionFeedback("");
    try {
      const blob = await createCaptionedMedia(uploadedBlob || sourceUrl, {
        textLayers,
        strokes,
        fontSizePercent,
        transform,
        effects: imageEffects,
        trimStartMs: timeline.startMs,
        trimEndMs: timeline.endMs,
        speed: timeline.speed,
        reverse: timeline.reverse,
        ...(outputDimensions
          ? { outputWidth: outputDimensions.width, outputHeight: outputDimensions.height }
          : {}),
        colorCount: gifColorCount,
        dither: gifDithering,
        outputFormat: selectedOutputFormat,
        imageOutputQuality,
        ...getAnimationExportOptions(),
      });
      setOutputUrl(URL.createObjectURL(blob));
      setOutputBlob(blob);
      setGeneratedFavoriteItem(blob.type === "image/gif" ? {
        id: createGeneratedFavoriteId(),
        title: `Edited ${item?.title || "GIF"}`,
        captionText: textLayers.map((layer) => layer.text.trim()).filter(Boolean).join(" "),
        imageUrl: item?.imageUrl || "data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=",
        provider: "meme-editor",
        kind: "gif",
      } : null);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setExportError(message);
      setIsPreviewOpen(false);
    } finally {
      setIsExporting(false);
    }
  }

  async function exportPlatformPack() {
    setIsExportingPack(true);
    setOutputActionFeedback("Rendering platform exports…");
    const entries = [];
    try {
      const sourceBlob = await getSourceBlob();
      const commonSettings = {
        textLayers,
        strokes,
        fontSizePercent,
        transform,
        effects: imageEffects,
        trimStartMs: timeline.startMs,
        trimEndMs: timeline.endMs,
        speed: timeline.speed,
        reverse: timeline.reverse,
        colorCount: gifColorCount,
        dither: gifDithering,
        outputFormat: selectedOutputFormat,
        imageOutputQuality,
        gifOptions: { ...gifOptions, frameOrder: activeGifFrameOrder },
        ...getAnimationExportOptions(),
      };
      const presets = [
        ["square", 512, 512],
        ["landscape", 640, 480],
        ["story", 540, 960],
      ];
      const outputDetails = [];
      for (const [index, [name, width, height]] of presets.entries()) {
        setOutputActionFeedback(`Rendering ${name} export (${index + 1} of ${presets.length})…`);
        const blob = await createCaptionedMedia(sourceBlob, {
          ...commonSettings,
          outputWidth: width,
          outputHeight: height,
        });
        const extension = getOutputExtension(blob);
        const filename = `meme-${name}.${extension}`;
        entries.push({ name: filename, blob });
        outputDetails.push({ filename, width, height, type: blob.type, bytes: blob.size });
      }

      const projectBlob = await createMemeProject(sourceBlob, {
        ...commonSettings,
        timeline,
        outputPreset,
        gifColorCount,
        gifDithering,
        imageOutputFormat: resolvedImageOutputFormat,
        imageOutputQuality,
        videoOutputFormat,
      });
      entries.push({ name: "meme-project.meme", blob: projectBlob });
      entries.push({
        name: "export-manifest.json",
        blob: new Blob([JSON.stringify({
          format: "memes-platform-export",
          generatedAt: new Date().toISOString(),
          outputs: outputDetails,
        }, null, 2)], { type: "application/json" }),
      });
      const pack = await createExportPack(entries);
      const url = URL.createObjectURL(pack);
      const link = document.createElement("a");
      link.href = url;
      link.download = "memes-platform-pack.zip";
      link.click();
      globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setOutputActionFeedback("Platform pack downloaded with square, landscape, story, and editable project files.");
    } catch (cause) {
      setOutputActionFeedback(`Platform pack could not be created. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsExportingPack(false);
    }
  }

  async function copyMeme() {
    if (!outputBlob || !outputBlob.type.startsWith("image/")) return;
    setIsCopying(true);
    setCopyFeedback(null);
    try {
      if (outputBlob.type === "image/gif") await copyAnimatedGifToClipboard(outputBlob);
      else await copyImageToClipboard(outputBlob);
      setCopyFeedback({
        tone: "success",
        message: outputBlob.type === "image/gif"
          ? "Animated GIF copied. Paste it into your target app to check support."
          : "Image copied. Paste it into your target app to check support.",
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setCopyFeedback({ tone: "error", message });
    } finally {
      setIsCopying(false);
    }
  }

  async function copyCurrentMeme() {
    if (outputBlob?.type.startsWith("image/")) {
      await copyMeme();
      return;
    }
    const media = previewImageRef.current;
    const { width: sourceWidth, height: sourceHeight } = getMediaDimensions(media);
    if (!mediaInfo || !media || !sourceWidth || !sourceHeight) {
      setCopyFeedback({
        tone: "error",
        message: "Wait for the current meme preview to finish loading before copying.",
      });
      return;
    }
    setIsCopying(true);
    setCopyFeedback(null);
    try {
      const dimensions = outputDimensions ?? (mediaInfo.isVideo
        ? getVideoOutputDimensions(sourceWidth, sourceHeight)
        : { width: sourceWidth, height: sourceHeight });
      const canvas = globalThis.document.createElement("canvas");
      canvas.width = dimensions.width;
      canvas.height = dimensions.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser could not render the meme for clipboard copy.");
      drawTransformedSource(context, media, canvas.width, canvas.height, transform, imageEffects);
      drawMemeOverlays(
        context,
        textLayers,
        strokes,
        canvas.width,
        canvas.height,
        fontSizePercent,
        mediaInfo.isVideo
          ? Math.max(0, media.currentTime * 1000 - timeline.startMs)
          : previewTimeMs,
      );
      const pngBlob = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("The current meme could not be rendered as an image."));
        }, "image/png");
      });
      await copyPngToClipboard(pngBlob);
      setCopyFeedback({
        tone: "success",
        message: "Rendered meme copied. Paste it into your target app.",
      });
    } catch (cause) {
      setCopyFeedback({
        tone: "error",
        message: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      setIsCopying(false);
    }
  }

  copyShortcutRef.current = copyCurrentMeme;
  historyActionsRef.current = {
    undo: undoEditorState,
    redo: redoEditorState,
  };

  function downloadMeme() {
    if (!outputBlob) return;
    const extension = getOutputExtension(outputBlob);
    const url = URL.createObjectURL(outputBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `meme.${extension}`;
    link.click();
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setOutputActionFeedback("Download started.");
  }

  async function saveMemeToFolder() {
    if (!outputBlob || typeof globalThis.showSaveFilePicker !== "function") return;
    const extension = getOutputExtension(outputBlob);
    let writable;
    try {
      const handle = await globalThis.showSaveFilePicker({
        suggestedName: `meme.${extension}`,
        types: [{
          description: "Edited meme",
          accept: { [outputBlob.type]: [`.${extension}`] },
        }],
      });
      writable = await handle.createWritable();
      await writable.write(outputBlob);
      await writable.close();
      setOutputActionFeedback("Meme saved to the selected location.");
    } catch (cause) {
      if (writable) {
        try {
          await writable.abort();
        } catch (abortCause) {
          setOutputActionFeedback(
            `Saving failed and the temporary file could not be closed. ${
              abortCause instanceof Error ? abortCause.message : String(abortCause)
            }`,
          );
          return;
        }
      }
      if (cause instanceof Error && cause.name === "AbortError") return;
      setOutputActionFeedback(`Could not save to the selected location. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  async function shareMeme() {
    if (!outputBlob) return;
    const extension = getOutputExtension(outputBlob);
    const file = new File([outputBlob], `meme.${extension}`, { type: outputBlob.type });
    const shareData = { files: [file], title: "My meme" };
    if (typeof navigator.share !== "function" ||
      (typeof navigator.canShare === "function" && !navigator.canShare(shareData))) {
      downloadMeme();
      setOutputActionFeedback("File sharing is not supported here; the download has started instead.");
      return;
    }

    try {
      await navigator.share(shareData);
      onHistory?.({
        action: "shared",
        item: item ?? {
          title: uploadedBlob?.name || "Shared meme",
          provider: "local-media",
          kind: "gif",
          imageUrl: sourceUrl,
        },
      });
      setOutputActionFeedback("Meme shared.");
    } catch (cause) {
      if (cause instanceof Error && cause.name === "AbortError") return;
      const message = cause instanceof Error ? cause.message : String(cause);
      setOutputActionFeedback(`Could not share the meme. ${message}`);
    }
  }

  function getShareData() {
    if (stitchBlob || soundEffectBlob) {
      throw new Error("Comparison and sound uploads are local-only. Export a portable project to include them.");
    }
    return {
      sourceUrl,
      title: item?.title || uploadedBlob?.name || "Shared meme",
      provider: item?.provider || "local-media",
      settings: {
        textLayers,
        strokes,
        fontSizePercent,
        transform,
        effects: imageEffects,
        timeline,
        gifOptions,
        outputPreset,
        gifColorCount,
        gifDithering,
        imageOutputFormat: resolvedImageOutputFormat,
        imageOutputQuality,
        videoOutputFormat,
        includeSourceAudio,
      },
    };
  }

  async function copyEditLink() {
    setShareLinkFeedback("");
    try {
      const url = createMemeShareUrl(getShareData());
      setShareLink(url);
      onHistory?.({
        action: "share-link",
        item: item ?? {
          title: uploadedBlob?.name || "Shared meme",
          provider: "local-media",
          kind: "gif",
          imageUrl: sourceUrl,
        },
      });
      if (typeof navigator.clipboard?.writeText !== "function") {
        throw new Error("Clipboard access is unavailable. Copy the link from the field below.");
      }
      await navigator.clipboard.writeText(url);
      setShareLinkFeedback("Edit link copied. Anyone with the link can open this edit.");
    } catch (cause) {
      setShareLinkFeedback(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function copyEncryptedEditLink() {
    setShareLinkFeedback("");
    try {
      const url = await createEncryptedMemeShareUrl(getShareData(), encryptedSharePassword);
      setShareLink(url);
      setQrImageUrl("");
      setEncryptedSharePassword("");
      if (typeof navigator.clipboard?.writeText !== "function") {
        throw new Error("Clipboard access is unavailable. Copy the encrypted link from the field below.");
      }
      await navigator.clipboard.writeText(url);
      setShareLinkFeedback("Encrypted link copied. Send the passphrase to the recipient separately.");
    } catch (cause) {
      setShareLinkFeedback(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function copyWebhookPayload() {
    setWebhookFeedback("");
    try {
      const caption = textLayers
        .filter((layer) => layer.kind !== "image")
        .map((layer) => layer.text.trim())
        .filter(Boolean)
        .join("\n");
      const payload = buildMemeWebhookPayload(webhookPlatform, {
        mediaUrl: webhookMediaUrl,
        title: item?.title || uploadedBlob?.name || "Meme",
        caption,
        shareUrl: shareLink,
      });
      const serialized = JSON.stringify(payload, null, 2);
      setWebhookPayload(serialized);
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable. Copy the payload from the field below.");
      }
      await navigator.clipboard.writeText(serialized);
      setWebhookFeedback(`${webhookPlatform === "discord" ? "Discord" : "Slack"} JSON payload copied. No webhook request was sent.`);
    } catch (cause) {
      setWebhookFeedback(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function generateQrHandoff() {
    setQrFeedback("");
    try {
      const url = shareLink || createMemeShareUrl(getShareData());
      if (url.length > 2600) {
        throw new Error("This link is too large for a reliable QR code. Simplify the edit or use the copyable link.");
      }

      const dataUrl = await QRCode.toDataURL(url, {
        errorCorrectionLevel: "L",
        margin: 1,
        width: 240,
      });
      setShareLink(url);
      setQrImageUrl(dataUrl);
      setQrFeedback("Scan this code on your phone to open the edit link.");
    } catch (cause) {
      setQrImageUrl("");
      setQrFeedback(cause instanceof Error ? cause.message : String(cause));
    }
  }

  function toggleSelectedFontFavorite() {
    const font = selectedText?.fontFamily ?? MEME_FONTS[0].value;
    if (!onToggleFavoriteFont) return;
    const succeeded = onToggleFavoriteFont(font);
    setFontFeedback(succeeded
      ? favoriteFonts.includes(font)
        ? "Font removed from favorites."
        : "Font saved to favorites on this device."
      : "Favorite font could not be saved.");
  }

  async function toggleGeneratedFavorite() {
    if (!generatedFavoriteItem || !outputBlob || !onToggleFavorite) return;
    setIsSavingFavorite(true);
    setFavoriteActionError("");
    try {
      const saved = await onToggleFavorite(generatedFavoriteItem, outputBlob);
      if (!saved) setFavoriteActionError("Could not update this favorite. Check the favorites error message.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setFavoriteActionError(message);
    } finally {
      setIsSavingFavorite(false);
    }
  }

  if (!item && !uploadedBlob) {
    return (
      <section className="meme-editor-empty">
        <p>Open the editor from a GIF card or upload an image, GIF, or short video.</p>
        <label className="meme-editor-upload">
          <span>Upload image, GIF, or video</span>
          <input
            type="file"
            accept="image/gif,image/jpeg,image/png,image/webp,video/mp4,video/webm,video/ogg,video/quicktime"
            onChange={(event) => {
              useUploadedFile(event.target.files[0]);
              event.target.value = "";
            }}
          />
        </label>
        <div className="meme-editor-project-tools">
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={exportProject}
            disabled={!sourceUrl && !uploadedBlob}
          >
            Export portable project
          </button>
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={() => projectFileRef.current?.click()}
          >
            Import project
          </button>
          <input
            ref={projectFileRef}
            type="file"
            accept=".meme,application/json,application/vnd.memes.project+json"
            onChange={(event) => {
              void importProject(event.target.files[0]);
              event.target.value = "";
            }}
            hidden
          />
        </div>
        {projectFeedback && <p className="meme-editor-copy-feedback" role="status">{projectFeedback}</p>}
        {drafts.length > 0 && (
          <div className="meme-editor-drafts">
            <strong>Saved drafts</strong>
            {drafts.map((draft) => (
              <div className="meme-editor-draft" key={draft.id}>
                <span>{draft.title}</span>
                <button type="button" onClick={() => loadDraft(draft)}>Load</button>
                <button type="button" onClick={() => removeDraft(draft)} aria-label={`Delete ${draft.title}`}>×</button>
              </div>
            ))}
          </div>
        )}
        {draftFeedback && <p className="meme-editor-copy-feedback" role="status">{draftFeedback}</p>}
        <button className="meme-editor-secondary" type="button" onClick={onClose}>
          Back to GIFs
        </button>
      </section>
    );
  }

  return (
    <section className={`meme-editor dock-${dockLayout}`} aria-label="Meme editor">
      <div className="meme-editor-workspace">
        <button className="meme-editor-back" type="button" onClick={onClose}>← Back</button>
        <div className="meme-editor-workspace-tools" role="toolbar" aria-label="Canvas workspace tools">
          <button type="button" onClick={() => setViewport({ scale: 1, x: 0, y: 0 })}>Reset view</button>
          <button type="button" onClick={() => setViewport((current) => ({ ...current, scale: Math.max(0.5, current.scale - 0.1) }))}>− Zoom</button>
          <span>{Math.round(viewport.scale * 100)}%</span>
          <button type="button" onClick={() => setViewport((current) => ({ ...current, scale: Math.min(2.5, current.scale + 0.1) }))}>+ Zoom</button>
          <label><input type="checkbox" checked={showGrid} onChange={(event) => setShowGrid(event.target.checked)} /> Grid</label>
          <label><input type="checkbox" checked={showRulers} onChange={(event) => setShowRulers(event.target.checked)} /> Rulers</label>
          {showGrid && (
            <label>Grid px <input type="number" min="8" max="256" step="8" value={gridSizePx} onChange={(event) => setGridSizePx(Math.max(8, Math.min(256, Number(event.target.value) || 32)))} /></label>
          )}
          <label>Dock <select value={dockLayout} onChange={(event) => setDockLayout(event.target.value)}>
            <option value="right">Properties right</option>
            <option value="left">Layers left</option>
            <option value="bottom">Properties bottom</option>
          </select></label>
          {onToggleDualWorkspace && <button type="button" onClick={onToggleDualWorkspace}>{dualWorkspaceOpen ? "Hide search" : "Search + canvas"}</button>}
          {onPanicCover && <button type="button" onClick={onPanicCover} aria-label="Toggle privacy cover (Ctrl+Shift+H)">Privacy cover</button>}
        </div>
        {showRulers && (
          <div className="meme-editor-ruler" aria-label="Canvas ruler from 0 to 100 percent">
            {[0, 25, 50, 75, 100].map((mark) => <span key={mark}>{mark}%</span>)}
          </div>
        )}
        <div
          className="meme-editor-preview"
          ref={previewRef}
          style={{
            ...(outputDimensions ? {
              aspectRatio: `${outputDimensions.width} / ${outputDimensions.height}`,
              maxWidth: `min(100%, ${72 * outputDimensions.width / outputDimensions.height}vh)`,
              maxHeight: "72vh",
              minHeight: 0,
              justifySelf: "center",
            } : {}),
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
            transformOrigin: "center center",
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files[0];
            if (file?.type.startsWith("image/")) void addImageLayer(file);
            else useUploadedFile(file);
          }}
          onPointerDown={startPreviewPointer}
          onPointerMove={(event) => {
            movePreviewPointer(event);
            if (pointerActionRef.current?.kind !== "pan") {
              collaborationCursorSenderRef.current?.(imagePoint(event));
            }
          }}
          onPointerLeave={() => collaborationCursorSenderRef.current?.(null)}
          onPointerUp={endPreviewPointer}
          onPointerCancel={endPreviewPointer}
          onWheel={(event) => {
            if (!event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            setViewport((current) => ({
              ...current,
              scale: Math.max(0.5, Math.min(2.5, current.scale * (event.deltaY < 0 ? 1.1 : 0.9))),
            }));
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files);
            const items = Array.from(event.clipboardData.items);
            const imageFile = files.find((entry) => entry.type.startsWith("image/")) ??
              items.find((entry) => entry.type.startsWith("image/"))?.getAsFile();
            const videoFile = files.find((entry) => entry.type.startsWith("video/")) ??
              items.find((entry) => entry.type.startsWith("video/"))?.getAsFile();
            if (imageFile) {
              event.preventDefault();
              void addImageLayer(imageFile);
            } else if (videoFile) {
              event.preventDefault();
              useUploadedFile(videoFile);
            }
          }}
          tabIndex={0}
          aria-label="Meme preview. Drag layers to reposition, use their handles to rotate or resize, or drop an image to add a sticker."
        >
          {outputBlob?.type.startsWith("video/") && outputUrl ? (
            <video
              className="meme-editor-generated-video"
              src={outputUrl}
              aria-label={`Generated ${getOutputExtension(outputBlob).toUpperCase()} preview`}
              autoPlay
              loop
              muted
              playsInline
              controls
            />
          ) : mediaInfo?.isVideo && !outputUrl ? (
            <video
              ref={previewImageRef}
              src={sourceUrl}
              aria-label={item?.title || "Video meme preview"}
              autoPlay
              loop
              muted
              playsInline
              onTimeUpdate={(event) => {
                const currentTimeMs = event.currentTarget.currentTime * 1000;
                const secondary = stitchPreviewMediaRef.current;
                if (secondary instanceof globalThis.HTMLVideoElement &&
                  Math.abs(secondary.currentTime - event.currentTarget.currentTime) > 0.25) {
                  secondary.currentTime = event.currentTarget.currentTime;
                }
                if (
                  currentTimeMs < timeline.startMs ||
                  (currentTimeMs >= timeline.endMs && timeline.endMs > timeline.startMs)
                ) {
                  event.currentTarget.currentTime = timeline.startMs / 1000;
                  return;
                }
                setPreviewTimeMs(Math.max(0, currentTimeMs - timeline.startMs));
              }}
              onPlay={() => {
                setIsPreviewPlaying(true);
                const secondary = stitchPreviewMediaRef.current;
                if (secondary instanceof globalThis.HTMLVideoElement) {
                  secondary.play().catch((cause) => {
                    setMediaToolFeedback(`Comparison video preview could not play. ${cause instanceof Error ? cause.message : String(cause)}`);
                  });
                }
              }}
              onPause={() => {
                setIsPreviewPlaying(false);
                const secondary = stitchPreviewMediaRef.current;
                if (secondary instanceof globalThis.HTMLVideoElement) secondary.pause();
              }}
              onClick={toggleVideoPreview}
              onLoadedMetadata={(event) => {
                event.currentTarget.playbackRate = timeline.speed;
              }}
              style={{
                opacity: 0,
                ...(outputDimensions
                  ? { width: "100%", height: "100%", maxHeight: "none", objectFit: "cover" }
                  : {}),
              }}
            />
          ) : (
            <img
              ref={previewImageRef}
              src={outputUrl || (selectedGifPreview?.dataUrl ?? sourceUrl)}
              alt={item?.title || "Meme preview"}
              style={{
                ...(outputUrl ? {} : { opacity: 0 }),
                ...(mediaInfo?.isGif && !outputUrl
                  ? { width: `${mediaInfo.width}px`, height: `${mediaInfo.height}px`, objectFit: "contain" }
                  : {}),
                ...(outputDimensions
                  ? { width: "100%", height: "100%", maxHeight: "none", objectFit: "cover" }
                  : {}),
              }}
            />
          )}
          {stitchPreviewUrl && (stitchBlob?.type.startsWith("video/")
            ? (
              <video
                ref={stitchPreviewMediaRef}
                className="meme-editor-source-secondary"
                src={stitchPreviewUrl}
                muted
                loop
                playsInline
                aria-hidden="true"
                onLoadedMetadata={(event) => {
                  event.currentTarget.playbackRate = timeline.speed;
                  if (previewImageRef.current instanceof globalThis.HTMLVideoElement) {
                    event.currentTarget.currentTime = previewImageRef.current.currentTime;
                  }
                }}
              />
            )
            : (
              <img
                ref={stitchPreviewMediaRef}
                className="meme-editor-source-secondary"
                src={stitchPreviewUrl}
                alt=""
                aria-hidden="true"
              />
            ))}
          {!outputUrl && (
            <canvas
              ref={captionCanvasRef}
              className="meme-editor-caption-canvas"
              aria-hidden="true"
            />
          )}
          {remoteCursor && (
            <div
              className="meme-collaboration-cursor"
              style={{ left: `${remoteCursor.x * 100}%`, top: `${remoteCursor.y * 100}%` }}
              aria-hidden="true"
            >
              <span>{remoteCursor.name}</span>
            </div>
          )}
        </div>
        <p className="meme-editor-preview-note">
          {outputUrl
            ? "Previewing your generated meme."
            : outputDimensions
              ? "Preview is cropped to the selected export aspect ratio."
              : mediaInfo?.isVideo
                ? "Video preview plays locally. Trim to 10 seconds or less before creating a GIF."
                : "Caption preview updates as you type."}
        </p>
        {mediaInfo?.isGif && gifFramePreviews.length > 0 && (
          <section className="meme-editor-frame-inspector" aria-label="GIF frame inspector">
            <header>
              <strong>Frames · drag with arrows to reorder</strong>
              <button
                className="meme-editor-secondary"
                type="button"
                onClick={() => setIsPreviewPlaying((playing) => !playing)}
              >
                {isPreviewPlaying ? "Pause animation" : "Play animation"}
              </button>
            </header>
            <div className="meme-editor-frame-strip">
              {activeGifFrameOrder.map((frameIndex, position) => {
                const frame = gifFramePreviews[frameIndex];
                if (!frame) return null;
                const timeMs = activeGifFrameOrder.slice(0, position).reduce(
                  (total, index) => total + (gifFramePreviews[index]?.delayMs ?? 100),
                  0,
                );
                return (
                  <article
                    className={position === selectedGifFramePosition ? "selected" : ""}
                    key={`${position}-${frameIndex}`}
                  >
                    <button
                      className="meme-editor-frame-preview"
                      type="button"
                      onClick={() => {
                        setSelectedGifFramePosition(position);
                        setPreviewTimeMs(Math.max(0, timeMs - timeline.startMs));
                        setIsPreviewPlaying(false);
                      }}
                      aria-label={`Select frame ${position + 1}`}
                    >
                      <img src={frame.dataUrl} alt="" />
                      <span>{position + 1} · {(frame.delayMs / 1000).toFixed(2)}s</span>
                    </button>
                    <div className="meme-editor-frame-actions">
                      <button type="button" onClick={() => moveGifFrame(position, -1)} aria-label="Move frame earlier">←</button>
                      <button type="button" onClick={() => moveGifFrame(position, 1)} aria-label="Move frame later">→</button>
                      <button type="button" onClick={() => duplicateGifFrame(position)} aria-label="Duplicate frame">＋</button>
                      <button type="button" onClick={() => deleteGifFrame(position)} aria-label="Delete frame">×</button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>
      <form className="meme-editor-controls" onSubmit={createMeme}>
        <div>
          <p className="eyebrow dark-eyebrow">MAKE IT YOURS</p>
          <h2>{item?.title || "Edit meme"}</h2>
        </div>
        <details className="meme-editor-workflow-tools" open>
          <summary>Power-user workspace</summary>
          <div className="meme-editor-workflow-grid">
            <label className="meme-editor-field">
              <span>Export profile</span>
              <select defaultValue="" onChange={(event) => {
                if (event.target.value) applyExportProfile(event.target.value);
                event.target.value = "";
              }}>
                <option value="">Choose profile…</option>
                {Object.entries(EXPORT_PROFILES).map(([id, profile]) => (
                  <option key={id} value={id}>{profile.label}</option>
                ))}
              </select>
            </label>
            <button type="button" className="meme-editor-secondary" onClick={addSnapshotBookmark}>
              Save in-memory checkpoint ({snapshotBookmarks.length}/8)
            </button>
            {profileFeedback && <p role="status">{profileFeedback}</p>}
            <div className="meme-editor-bookmarks">
              {snapshotBookmarks.map((bookmark) => (
                <div key={bookmark.id}>
                  <button type="button" onClick={() => restoreSnapshotBookmark(bookmark)}>{bookmark.name}</button>
                  <button type="button" aria-label={`Remove ${bookmark.name}`} onClick={() => setSnapshotBookmarks((current) => current.filter(({ id }) => id !== bookmark.id))}>×</button>
                </div>
              ))}
            </div>
            <label className="meme-editor-field">
              <span>Macro name</span>
              <input value={macroName} maxLength={60} onChange={(event) => setMacroName(event.target.value)} placeholder="My editing workflow" />
            </label>
            <label className="meme-editor-field">
              <span>Shortcut (Ctrl/Cmd + Alt/Shift + key)</span>
              <input value={macroShortcut} maxLength={32} onChange={(event) => setMacroShortcut(event.target.value)} disabled={isRecordingMacro} />
            </label>
            <div className="meme-editor-workflow-actions">
              {!isRecordingMacro ? (
                <button type="button" className="meme-editor-secondary" onClick={startMacroRecording} disabled={Boolean(runningMacroId)}>Record macro</button>
              ) : (
                <>
                  <button type="button" className="meme-editor-secondary" onClick={saveRecordedMacro}>Stop & save ({macroSteps.length} steps)</button>
                  <button type="button" className="meme-editor-secondary" onClick={() => {
                    macroRecordingRef.current = false;
                    macroStepsRef.current = [];
                    setMacroSteps([]);
                    setIsRecordingMacro(false);
                    setMacroFeedback("Recording discarded.");
                  }}>Discard</button>
                </>
              )}
            </div>
            <div className="meme-editor-macro-list">
              {macros.map((macro) => (
                <div key={macro.id}>
                  <span>{macro.name} <kbd>{macro.shortcut}</kbd></span>
                  <button type="button" disabled={Boolean(runningMacroId)} onClick={() => void runMacro(macro)}>
                    {runningMacroId === macro.id ? "Running…" : "Run"}
                  </button>
                  <button type="button" aria-label={`Delete ${macro.name}`} onClick={() => {
                    try {
                      setMacros(deleteMemeMacro(macro.id));
                      setMacroFeedback(`${macro.name} deleted.`);
                    } catch (cause) {
                      setMacroFeedback(`Macro could not be deleted. ${cause instanceof Error ? cause.message : String(cause)}`);
                    }
                  }}>×</button>
                </div>
              ))}
            </div>
            {macroFeedback && <p className="meme-editor-copy-feedback" role="status">{macroFeedback}</p>}
            <button type="button" className="meme-editor-secondary" onClick={() => setTourStep(0)}>Start guided tour</button>
            <small>Hotkeys: 1–4 font presets; 5–9 quick filters. Hold Space and drag to pan; Ctrl/Cmd+wheel zooms.</small>
          </div>
        </details>
        <label className="meme-editor-upload">
          <span>Upload or replace image, GIF, or video (up to 20 MB)</span>
          <input
            type="file"
            accept="image/gif,image/jpeg,image/png,image/webp,video/mp4,video/webm,video/ogg,video/quicktime"
            onChange={(event) => {
              useUploadedFile(event.target.files[0]);
              event.target.value = "";
            }}
          />
        </label>
        <button
          className="meme-editor-secondary"
          type="button"
          onClick={removeBackground}
          disabled={!mediaInfo || mediaInfo.isGif || mediaInfo.isVideo || isRemovingBackground}
        >
          {isRemovingBackground ? "Removing background…" : "Remove background"}
        </button>
        <p className="meme-editor-preview-note">
          Still images only. The quantized portrait-matting model downloads on first use; inference stays in this browser.
        </p>
        {backgroundFeedback && (
          <p className="meme-editor-copy-feedback" role="status">{backgroundFeedback}</p>
        )}
        <div className="meme-editor-project-tools">
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={exportProject}
            disabled={!sourceUrl && !uploadedBlob}
          >
            Export portable project
          </button>
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={() => projectFileRef.current?.click()}
          >
            Import project
          </button>
          <input
            ref={projectFileRef}
            type="file"
            accept=".meme,application/json,application/vnd.memes.project+json"
            onChange={(event) => {
              void importProject(event.target.files[0]);
              event.target.value = "";
            }}
            hidden
          />
        </div>
        {projectFeedback && <p className="meme-editor-copy-feedback" role="status">{projectFeedback}</p>}
        <button
          className="meme-editor-secondary"
          type="button"
          onClick={copyEditLink}
          disabled={isExporting}
        >
          Copy Share Link
        </button>
        {shareLinkFeedback && <p className="meme-editor-copy-feedback" role="status">{shareLinkFeedback}</p>}
        {shareLink && (
          <label className="meme-editor-field">
            <span>Shareable edit URL</span>
            <input
              type="url"
              readOnly
              value={shareLink}
              onFocus={(event) => event.target.select()}
            />
          </label>
        )}
        <label className="meme-editor-field">
          <span>Passphrase for an encrypted share link</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            value={encryptedSharePassword}
            onChange={(event) => setEncryptedSharePassword(event.target.value)}
            placeholder="At least 12 non-space characters"
          />
        </label>
        <button
          className="meme-editor-secondary"
          type="button"
          onClick={copyEncryptedEditLink}
          disabled={isExporting || encryptedSharePassword.trim().length < 12}
        >
          Copy password-protected link
        </button>
        <p className="meme-editor-preview-note">
          Encryption runs in this browser. Send the passphrase to your recipient separately; it is not included in the link.
        </p>
        <button className="meme-editor-secondary" type="button" onClick={generateQrHandoff}>
          Generate mobile QR handoff
        </button>
        {qrFeedback && <p className="meme-editor-copy-feedback" role="status">{qrFeedback}</p>}
        {qrImageUrl && (
          <figure className="meme-editor-qr">
            <img src={qrImageUrl} alt="QR code for the current meme edit share link" />
            <figcaption>Scan to open this edit on a phone. Local media files are not included.</figcaption>
          </figure>
        )}
        <details className="meme-webhook-tools">
          <summary>Discord / Slack webhook payload</summary>
          <p>Creates copyable JSON only. Upload the finished media to a public HTTPS URL first; this app never sends the webhook.</p>
          <label className="meme-editor-field">
            <span>Payload format</span>
            <select value={webhookPlatform} onChange={(event) => setWebhookPlatform(event.target.value)}>
              <option value="discord">Discord</option>
              <option value="slack">Slack</option>
            </select>
          </label>
          <label className="meme-editor-field">
            <span>Public HTTPS media URL</span>
            <input
              type="url"
              inputMode="url"
              value={webhookMediaUrl}
              onChange={(event) => setWebhookMediaUrl(event.target.value)}
              placeholder="https://example.com/finished-meme.gif"
            />
          </label>
          <button type="button" onClick={copyWebhookPayload}>Copy webhook JSON</button>
          {webhookFeedback && <p role="status">{webhookFeedback}</p>}
          {webhookPayload && (
            <label className="meme-editor-field">
              <span>Copy-paste payload</span>
              <textarea
                readOnly
                rows={7}
                value={webhookPayload}
                onFocus={(event) => event.target.select()}
              />
            </label>
          )}
        </details>
        <MemeDeveloperTools
          apiLogs={apiLogs}
          batchSettings={{
            textLayers,
            strokes,
            fontSizePercent,
            transform,
            effects: imageEffects,
            outputFormat: resolvedImageOutputFormat,
            imageOutputQuality,
            colorCount: gifColorCount,
            dither: gifDithering,
            loopCount: gifOptions.loopCount,
            ...(outputDimensions
              ? { outputWidth: outputDimensions.width, outputHeight: outputDimensions.height }
              : {}),
          }}
          fontSizePercent={fontSizePercent}
          getShareUrl={() => {
            const url = shareLink || createMemeShareUrl(getShareData());
            setShareLink(url);
            return url;
          }}
          getSourceBlob={getSourceBlob}
          itemTitle={item?.title || uploadedBlob?.name || "Meme"}
          onApplyCaption={(caption) => {
            if (selectedText && selectedText.kind !== "image") {
              updateTextLayer(selectedText.id, { text: caption });
            }
          }}
          canApplyCaption={Boolean(selectedText && selectedText.kind !== "image")}
          onFontLoaded={(fontFamily) => {
            const label = fontFamily.replace(/^MiiMes /, "").replace(/ [\da-z]+$/, "");
            setCustomFonts((current) => [...current.filter((entry) => entry.family !== fontFamily), {
              family: fontFamily,
              label,
            }]);
            if (selectedText) updateTextLayer(selectedText.id, { fontFamily });
          }}
          onOutput={(blob) => {
            setOutputUrl(URL.createObjectURL(blob));
            setOutputBlob(blob);
            setGeneratedFavoriteItem(null);
            setIsPreviewOpen(true);
          }}
          onUseUploadedFile={useUploadedFile}
          outputBlob={outputBlob}
          sourceName={item?.title || uploadedBlob?.name || "meme"}
          sourceIsAnimated={Boolean(mediaInfo?.isGif)}
          shareUrl={shareLink}
          sourceUrl={sourceUrl}
          textLayers={textLayers}
          transform={transform}
        />
        <MemeFormatStudio
          hasSourceImage={Boolean(mediaInfo && !mediaInfo.isVideo)}
          getSourceBlob={getSourceBlob}
          onOutput={(blob, label) => {
            setOutputUrl(URL.createObjectURL(blob));
            setOutputBlob(blob);
            setGeneratedFavoriteItem(null);
            setOutputActionFeedback(`${label} is ready to preview and download.`);
            setIsPreviewOpen(true);
          }}
        />
        <MemeCollaboration
          settings={{
            textLayers,
            strokes,
            fontSizePercent,
            transform,
            effects: imageEffects,
            timeline,
            gifOptions,
            outputPreset,
            gifColorCount,
            gifDithering,
            imageOutputFormat: resolvedImageOutputFormat,
            imageOutputQuality,
            videoOutputFormat,
            includeSourceAudio,
          }}
          onReceiveSettings={applyCollaboratorSettings}
          onRemoteCursor={setRemoteCursor}
          registerCursorSender={registerCollaborationCursorSender}
          createDraftFile={createDraftTransferFile}
          onReceiveFile={receiveCollaboratorFile}
        />
        {mediaInfoError && <p className="meme-editor-error" role="status">{mediaInfoError}</p>}
        {(mediaInfo?.isGif || mediaInfo?.isVideo) && (
          <div className="meme-editor-timeline">
            <strong>
              {mediaInfo.isVideo
                ? `Video timeline · ${formatTime(mediaInfo.durationMs)}`
                : `GIF timeline · ${mediaInfo.frameCount} frames · ${formatTime(mediaInfo.durationMs)}`}
              {mediaInfo.isVideo && mediaInfo.durationMs > 10_000 ? " · export up to 10 seconds" : ""}
            </strong>
            <label className="meme-editor-field">
              <span>Trim start <strong>{formatTime(timeline.startMs)}</strong></span>
              <input
                type="range"
                min="0"
                max={Math.max(0, (mediaInfo.isGif ? gifSequenceDurationMs : mediaInfo.durationMs) - 20)}
                step="10"
                value={timeline.startMs}
                onChange={(event) => {
                  setTimeline((current) => ({ ...current, startMs: Number(event.target.value) }));
                  invalidateOutput();
                }}
              />
            </label>
            <label className="meme-editor-field">
              <span>Trim end <strong>{formatTime(timeline.endMs)}</strong></span>
              <input
                type="range"
                min={timeline.startMs + 20}
                max={mediaInfo.isGif ? gifSequenceDurationMs : mediaInfo.durationMs}
                step="10"
                value={timeline.endMs || (mediaInfo.isGif ? gifSequenceDurationMs : mediaInfo.durationMs)}
                onChange={(event) => {
                  setTimeline((current) => ({ ...current, endMs: Number(event.target.value) }));
                  invalidateOutput();
                }}
              />
            </label>
            {(mediaInfo.isGif || mediaInfo.isVideo) && (
              <label className="meme-editor-field">
                <span>
                  {mediaInfo.isVideo ? "Video playhead" : "Preview layer timing"}
                  {" "}<strong>{formatTime(previewTimeMs)}</strong>
                </span>
                <input
                  type="range"
                  min="0"
                  max={selectedDurationMs}
                  step="10"
                  value={previewTimeMs}
                  onChange={(event) => {
                    const timeMs = Number(event.target.value);
                    setPreviewTimeMs(timeMs);
                    if (mediaInfo.isVideo && previewImageRef.current) {
                      previewImageRef.current.currentTime = (timeline.startMs + timeMs) / 1000;
                    }
                  }}
                />
              </label>
            )}
            {mediaInfo.isVideo && (
              <button
                className="meme-editor-secondary"
                type="button"
                onClick={toggleVideoPreview}
              >
                {isPreviewPlaying ? "Pause video preview" : "Play video preview"}
              </button>
            )}
            <div className="meme-editor-timeline-options">
              <label className="meme-editor-field">
                <span>Playback speed</span>
                <select
                  value={timeline.speed}
                  onChange={(event) => {
                    const speed = Number(event.target.value);
                    setTimeline((current) => ({ ...current, speed }));
                    if (mediaInfo.isVideo && previewImageRef.current) {
                      previewImageRef.current.playbackRate = speed;
                    }
                    if (stitchPreviewMediaRef.current instanceof globalThis.HTMLVideoElement) {
                      stitchPreviewMediaRef.current.playbackRate = speed;
                    }
                    invalidateOutput();
                  }}
                >
                  <option value="0.25">0.25× slow motion</option>
                  <option value="0.5">0.5× slower</option>
                  <option value="0.75">0.75×</option>
                  <option value="1">Normal</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2× faster</option>
                  <option value="3">3×</option>
                  <option value="4">4× hyper-speed</option>
                </select>
              </label>
              <label className="meme-editor-draw-toggle">
                <input
                  type="checkbox"
                  checked={timeline.reverse}
                  onChange={(event) => {
                    setTimeline((current) => ({ ...current, reverse: event.target.checked }));
                    invalidateOutput();
                  }}
                />
                Reverse playback
              </label>
              {(mediaInfo.isGif || videoOutputFormat === "gif") && (
                <label className="meme-editor-draw-toggle">
                  <input
                    type="checkbox"
                    checked={gifOptions.pingPong}
                    onChange={(event) => {
                      setGifOptions((current) => ({ ...current, pingPong: event.target.checked }));
                      invalidateOutput();
                    }}
                  />
                  Play forward, then backward
                </label>
              )}
            </div>
            {mediaInfo.isVideo && <button className="meme-editor-secondary" type="button" onClick={exportComicStrip}>Create video-to-comic strip PNG</button>}
            {(mediaInfo.isGif || videoOutputFormat === "gif") && (
              <>
                <label className="meme-editor-draw-toggle">
                  <input
                    type="checkbox"
                    checked={gifOptions.loopCount === 0}
                    onChange={(event) => {
                      setGifOptions((current) => ({ ...current, loopCount: event.target.checked ? 0 : 1 }));
                      invalidateOutput();
                    }}
                  />
                  Loop forever
                </label>
                {gifOptions.loopCount !== 0 && (
                  <label className="meme-editor-field">
                    <span>Number of plays</span>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={gifOptions.loopCount}
                      onChange={(event) => {
                        setGifOptions((current) => ({
                          ...current,
                          loopCount: Math.max(1, Math.min(100, Number(event.target.value) || 1)),
                        }));
                        invalidateOutput();
                      }}
                    />
                  </label>
                )}
                <label className="meme-editor-draw-toggle">
                  <input
                    type="checkbox"
                    checked={gifOptions.glitchTransitions}
                    onChange={(event) => {
                      setGifOptions((current) => ({ ...current, glitchTransitions: event.target.checked }));
                      invalidateOutput();
                    }}
                  />
                  Add digital glitch bursts between frames
                </label>
                {gifOptions.glitchTransitions && (
                  <label className="meme-editor-field">
                    <span>Glitch burst frequency</span>
                    <select
                      value={gifOptions.glitchEvery}
                      onChange={(event) => {
                        setGifOptions((current) => ({ ...current, glitchEvery: Number(event.target.value) }));
                        invalidateOutput();
                      }}
                    >
                      <option value="4">Every 4 frames</option>
                      <option value="8">Every 8 frames</option>
                      <option value="12">Every 12 frames</option>
                      <option value="20">Every 20 frames</option>
                    </select>
                  </label>
                )}
              </>
            )}
          </div>
        )}
        {mediaInfo && !mediaInfo.isGif && (
          <details className="meme-editor-media-tools">
            <summary>Comparison & sound tools</summary>
            {mediaInfo.isVideo || !mediaInfo.isGif ? (
              <>
                <label className="meme-editor-upload">
                  <span>{stitchBlob ? `Comparison media: ${stitchBlob.name}` : "Choose a second image or video to stitch"}</span>
                  <input
                    type="file"
                    accept={mediaInfo.isVideo ? "video/*" : "image/*"}
                    onChange={(event) => {
                      chooseAuxiliaryFile(event.target.files[0], "stitch");
                      event.target.value = "";
                    }}
                  />
                </label>
                {stitchBlob && (
                  <>
                    <button
                      className="meme-editor-secondary"
                      type="button"
                      onClick={() => {
                        setIsPickingChromaColor(true);
                        setMediaToolFeedback("Click the color to remove in the preview.");
                      }}
                    >
                      Pick color from preview
                    </button>
                    <label className="meme-editor-field">
                      <span>Comparison layout</span>
                      <select value={stitchOrientation} onChange={(event) => {
                        setStitchOrientation(event.target.value);
                        invalidateOutput();
                      }}>
                        <option value="vertical">Side-by-side</option>
                        <option value="horizontal">Top and bottom</option>
                      </select>
                    </label>
                    <button className="meme-editor-secondary" type="button" onClick={() => {
                      setStitchBlob(null);
                      invalidateOutput();
                    }}>Remove comparison media</button>
                  </>
                )}
              </>
            ) : null}
            {mediaInfo.isVideo && (
              <>
                <label className="meme-editor-draw-toggle">
                  <input type="checkbox" checked={includeSourceAudio} onChange={(event) => {
                    setIncludeSourceAudio(event.target.checked);
                    invalidateOutput();
                  }} />
                  Include the source video's audio track
                </label>
                <label className="meme-editor-upload">
                  <span>{soundEffectBlob ? `Sound effect: ${soundEffectBlob.name}` : "Attach a sound effect (up to 5 MB)"}</span>
                  <input type="file" accept="audio/*" onChange={(event) => {
                    chooseAuxiliaryFile(event.target.files[0], "sound");
                    event.target.value = "";
                  }} />
                </label>
                {soundEffectBlob && (
                  <>
                    <label className="meme-editor-draw-toggle">
                      <input type="checkbox" checked={soundEffectLoop} onChange={(event) => {
                        setSoundEffectLoop(event.target.checked);
                        invalidateOutput();
                      }} />
                      Loop sound effect to match video duration
                    </label>
                    <button className="meme-editor-secondary" type="button" onClick={() => {
                      setSoundEffectBlob(null);
                      invalidateOutput();
                    }}>Remove sound effect</button>
                  </>
                )}
                <small>Source audio and added effects are mixed locally into WebM/MP4 exports. GIF exports stay silent.</small>
              </>
            )}
            {mediaToolFeedback && <p className="meme-editor-copy-feedback" role="status">{mediaToolFeedback}</p>}
          </details>
        )}
        <div className="meme-editor-layer-list" role="group" aria-label="Layer hierarchy">
          <div className="meme-editor-layer-actions">
            <button type="button" disabled={selectedLayerIds.length < 2} onClick={groupSelectedLayers}>Group selected</button>
            <button type="button" disabled={!textLayers.some((layer) => selectedLayerIds.includes(layer.id) && layer.groupId)} onClick={ungroupSelectedLayers}>Ungroup</button>
          </div>
          {textLayers.map((layer) => (
            <div
              className="meme-editor-layer-item"
              key={layer.id}
              draggable
              onDragStart={() => { setDraggedLayerId(layer.id); }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                moveLayerOrder(draggedLayerId, layer.id);
                setDraggedLayerId("");
              }}
            >
              <button
                className={selectedLayerIds.includes(layer.id) ? "selected" : ""}
                type="button"
                onClick={(event) => toggleLayerSelection(layer, event)}
                aria-pressed={selectedLayerIds.includes(layer.id)}
              >
                {layer.groupId ? "▸ " : ""}{layer.label}
              </button>
              <button type="button" aria-label={`Move ${layer.label} up`} onClick={() => {
                const index = textLayers.findIndex(({ id }) => id === layer.id);
                if (index < textLayers.length - 1) moveLayerOrder(layer.id, textLayers[index + 1].id);
              }}>↑</button>
              <button type="button" aria-label={`Move ${layer.label} down`} onClick={() => {
                const index = textLayers.findIndex(({ id }) => id === layer.id);
                if (index > 0) moveLayerOrder(layer.id, textLayers[index - 1].id);
              }}>↓</button>
              {layer.id !== "top" && layer.id !== "bottom" && (
                <button
                  type="button"
                  aria-label={`Remove ${layer.label}`}
                  onClick={() => {
                    setTextLayers((current) => current.filter((entry) => entry.id !== layer.id));
                    if (selectedTextId === layer.id) setSelectedTextId("top");
                    invalidateOutput();
                  }}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          <button type="button" onClick={() => addTextLayer()}>
            + Add text
          </button>
          <button type="button" onClick={addWatermark}>
            + Add watermark
          </button>
          {selectedLayerIds.length > 1 && (
            <div className="meme-editor-bulk-edit">
              <label className="meme-editor-field">
                <span>Set text on {selectedLayerIds.length} layers</span>
                <input value={bulkText} maxLength={100} onChange={(event) => setBulkText(event.target.value)} />
              </label>
              <button type="button" onClick={() => {
                setTextLayers((current) => current.map((layer) =>
                  selectedLayerIds.includes(layer.id) && layer.kind !== "image"
                    ? { ...layer, text: bulkText }
                    : layer,
                ));
                invalidateOutput();
              }}>Apply text to selected</button>
            </div>
          )}
          <div className="meme-editor-history-tools">
            <button type="button" onClick={undoEditorState} disabled={historyIndex <= 0}>
              Undo
            </button>
            <button
              type="button"
              onClick={redoEditorState}
              disabled={historyIndex < 0 || historyIndex >= historyEntries.length - 1}
            >
              Redo
            </button>
            <button
              type="button"
              onClick={() => setHistoryDrawerOpen((open) => !open)}
              aria-expanded={historyDrawerOpen}
            >
              {historyDrawerOpen ? "Hide history" : `History (${historyEntries.length})`}
            </button>
          </div>
        </div>
        {historyDrawerOpen && (
          <div className="meme-editor-history-drawer" role="group" aria-label="Undo history timeline">
            <strong>Recent edit states</strong>
            {historyEntries.map((entry, index) => (
              <button
                type="button"
                key={`${entry.createdAt}-${index}`}
                className={index === historyIndex ? "selected" : ""}
                aria-current={index === historyIndex ? "step" : undefined}
                onClick={() => restoreHistoryEntry(index)}
              >
                Edit {index + 1} · {new Date(entry.createdAt).toLocaleTimeString()}
              </button>
            ))}
          </div>
        )}
        {selectedText && (
          <>
            <fieldset className="meme-editor-numeric-inspector">
              <legend>Precision inspector · canvas pixels</legend>
              {(() => {
                const { width, height } = getMediaDimensions(previewImageRef.current);
                const context = captionCanvasRef.current?.getContext("2d");
                const bounds = context && width && height
                  ? getMemeLayerBounds(context, selectedText, width, height, fontSizePercent)
                  : null;
                return (
                  <>
                    <label>X <input type="number" min="0" max={width || 10000} value={Math.round(bounds?.centerX ?? 0)} onChange={(event) => updateTextLayer(selectedText.id, { position: "custom", x: Math.max(0, Math.min(1, Number(event.target.value) / (width || 1))) })} /></label>
                    <label>Y <input type="number" min="0" max={height || 10000} value={Math.round(bounds?.centerY ?? 0)} onChange={(event) => updateTextLayer(selectedText.id, { position: "custom", y: Math.max(0, Math.min(1, Number(event.target.value) / (height || 1))) })} /></label>
                  </>
                );
              })()}
              <label>Angle
                <input type="number" min="-180" max="180" value={Math.round(selectedText.rotation ?? 0)} onChange={(event) => updateTextLayer(selectedText.id, { rotation: Math.max(-180, Math.min(180, Number(event.target.value) || 0)) })} />
                <input type="range" min="-180" max="180" value={Math.round(selectedText.rotation ?? 0)} aria-label="Layer angle slider" onChange={(event) => updateTextLayer(selectedText.id, { rotation: Number(event.target.value) })} />
              </label>
              <label>Opacity
                <input type="number" min="0" max="100" value={Math.round((selectedText.opacity ?? 1) * 100)} onChange={(event) => updateTextLayer(selectedText.id, { opacity: Math.max(0, Math.min(1, Number(event.target.value) / 100)) })} />
                <input type="range" min="0" max="100" value={Math.round((selectedText.opacity ?? 1) * 100)} aria-label="Layer opacity slider" onChange={(event) => updateTextLayer(selectedText.id, { opacity: Number(event.target.value) / 100 })} />
              </label>
            </fieldset>
            {selectedText.kind !== "image" && (
              <label className="meme-editor-field">
                <span>{selectedText.isWatermark ? "Watermark text" : selectedText.label}</span>
                <textarea
                  value={selectedText.text}
                  onChange={(event) => updateTextLayer(selectedText.id, { text: event.target.value })}
                  maxLength={100}
                  placeholder="Type your caption"
                  disabled={isExporting}
                  dir="auto"
                />
              </label>
            )}
            {selectedText.kind !== "image" && (
              <div className="meme-emoji-inserter" role="group" aria-label={translateUi(locale, "editor.emoji")}>
                {["💀", "😭", "🙏", "🗿", "😂", "✨", "¯\\_(ツ)_/¯", "(╯°□°）╯︵ ┻━┻"].map((symbol) => (
                  <button
                    key={symbol}
                    type="button"
                    aria-label={`Insert ${symbol}`}
                    onClick={() => updateTextLayer(selectedText.id, {
                      text: `${selectedText.text}${selectedText.text ? " " : ""}${symbol}`,
                    })}
                    disabled={isExporting}
                  >
                    {symbol}
                  </button>
                ))}
                <button
                  type="button"
                  title={translateUi(locale, "editor.randomCaption")}
                  onClick={() => {
                    const caption = getRandomCaption();
                    setTextLayers((current) => current.map((layer) => ({
                      ...layer,
                      text: layer.id === "top" ? caption.top : layer.id === "bottom" ? caption.bottom : layer.text,
                    })));
                    invalidateOutput();
                  }}
                  disabled={isExporting}
                >
                  {translateUi(locale, "editor.randomCaption")}
                </button>
              </div>
            )}
            {selectedText.kind !== "image" && <label className="meme-editor-field">
              <span>Font</span>
              <select
                value={selectedText.fontFamily ?? MEME_FONTS[0].value}
                onChange={(event) => updateTextLayer(selectedText.id, { fontFamily: event.target.value })}
                disabled={isExporting}
              >
                {favoriteFonts.length > 0 && (
                  <optgroup label="Favorite fonts">
                    {MEME_FONTS.filter(({ value }) => favoriteFonts.includes(value)).map(({ value, label }) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Fonts">
                  {MEME_FONTS.filter(({ value }) => !favoriteFonts.includes(value)).map(({ value, label }) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </optgroup>
                {customFonts.length > 0 && (
                  <optgroup label="Session fonts">
                    {customFonts.map(({ family, label }) => (
                      <option key={family} value={family}>{label}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>}
            {selectedText.kind !== "image" && <button
              className="meme-editor-secondary"
              type="button"
              onClick={toggleSelectedFontFavorite}
              disabled={!onToggleFavoriteFont}
            >
              {favoriteFonts.includes(selectedText.fontFamily ?? MEME_FONTS[0].value)
                ? "★ Remove favorite font"
                : "☆ Save favorite font"}
            </button>}
            {selectedText.kind !== "image" && favoriteFontsError && (
              <p className="meme-editor-error" role="status">{favoriteFontsError}</p>
            )}
            {selectedText.kind !== "image" && fontFeedback && (
              <p className="meme-editor-copy-feedback" role="status">{fontFeedback}</p>
            )}
            {selectedText.kind === "text" && (
              <label className="meme-editor-field">
                <span>Caption style</span>
                <select
                  value={selectedText.captionStyle ?? "classic"}
                  onChange={(event) => updateCaptionStyle(selectedText.id, event.target.value)}
                  disabled={isExporting}
                >
                  <option value="classic">Classic outline</option>
                  <option value="black-pill">White text · black pill</option>
                  <option value="white-pill">Dark text · white pill</option>
                </select>
              </label>
            )}
            {selectedText.kind !== "image" && <div className="meme-editor-style-row">
              <label className="meme-editor-field">
                <span>Text color</span>
                <input
                  type="color"
                  value={selectedText.color ?? "#ffffff"}
                  onChange={(event) => updateTextLayer(selectedText.id, { color: event.target.value })}
                  disabled={isExporting}
                />
              </label>
              <label className="meme-editor-field">
                <span>Outline</span>
                <input
                  type="color"
                  value={selectedText.strokeColor ?? "#000000"}
                  onChange={(event) => updateTextLayer(selectedText.id, { strokeColor: event.target.value })}
                  disabled={isExporting}
                />
              </label>
            </div>}
            {selectedText.kind === "text" && (
              <div className="meme-editor-palette-tools">
                <button className="meme-editor-secondary" type="button" onClick={extractPalette}>
                  Extract template palette
                </button>
                {paletteFeedback && <small role="status">{paletteFeedback}</small>}
                {paletteColors.length > 0 && (
                  <div className="meme-editor-palette" aria-label="Template color palette">
                    {paletteColors.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Use text color ${color}`}
                        title={color}
                        style={{ backgroundColor: color }}
                        onClick={() => updateTextLayer(selectedText.id, { color })}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
            {selectedText.kind !== "image" && <label className="meme-editor-field">
              <span>Alignment</span>
              <select
                value={selectedText.align ?? "center"}
                onChange={(event) => {
                  const align = event.target.value;
                  updateTextLayer(selectedText.id, {
                    align,
                    ...(!selectedText.boxEnabled
                      ? { x: align === "left" ? 0.08 : align === "right" ? 0.92 : 0.5 }
                      : {}),
                  });
                }}
                disabled={isExporting}
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>}
            <label className="meme-editor-field">
              <span>Layer blend mode</span>
              <select
                value={selectedText.blendMode ?? "source-over"}
                onChange={(event) => updateTextLayer(selectedText.id, { blendMode: event.target.value })}
              >
                <option value="source-over">Normal</option>
                <option value="multiply">Multiply</option>
                <option value="screen">Screen</option>
                <option value="overlay">Overlay</option>
                <option value="difference">Difference</option>
              </select>
            </label>
            <label className="meme-editor-field">
              <span>Layer opacity · {Math.round((selectedText.opacity ?? 1) * 100)}%</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={selectedText.opacity ?? 1}
                onChange={(event) => updateTextLayer(selectedText.id, { opacity: Number(event.target.value) })}
              />
            </label>
            <div className="meme-editor-style-row">
              <label className="meme-editor-field">
                <span>Horizontal skew</span>
                <input
                  type="range"
                  min="-0.5"
                  max="0.5"
                  step="0.02"
                  value={selectedText.skewX ?? 0}
                  onChange={(event) => updateTextLayer(selectedText.id, { skewX: Number(event.target.value) })}
                />
              </label>
              <label className="meme-editor-field">
                <span>Vertical skew</span>
                <input
                  type="range"
                  min="-0.5"
                  max="0.5"
                  step="0.02"
                  value={selectedText.skewY ?? 0}
                  onChange={(event) => updateTextLayer(selectedText.id, { skewY: Number(event.target.value) })}
                />
              </label>
            </div>
            {selectedText.kind === "text" && (
              <>
                <label className="meme-editor-field">
                  <span>Text path</span>
                  <select
                    value={selectedText.textPath ?? "straight"}
                    onChange={(event) => updateTextLayer(selectedText.id, { textPath: event.target.value })}
                  >
                    <option value="straight">Straight</option>
                    <option value="arc">Arc</option>
                    <option value="circle">Circle</option>
                  </select>
                </label>
                {selectedText.textPath === "arc" && (
                  <label className="meme-editor-field">
                    <span>Arc span · {selectedText.curveAngle ?? 110}°</span>
                    <input
                      type="range"
                      min="25"
                      max="180"
                      step="5"
                      value={selectedText.curveAngle ?? 110}
                      onChange={(event) => updateTextLayer(selectedText.id, { curveAngle: Number(event.target.value) })}
                    />
                  </label>
                )}
                <label className="meme-editor-draw-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedText.boxEnabled)}
                    onChange={(event) => updateTextLayer(selectedText.id, { boxEnabled: event.target.checked })}
                  />
                  Use padded text box
                </label>
                {selectedText.boxEnabled && (
                  <>
                    <div className="meme-editor-style-row">
                      <label className="meme-editor-field">
                        <span>Box width · {Math.round((selectedText.boxWidthPercent ?? 0.8) * 100)}%</span>
                        <input
                          type="range"
                          min="20"
                          max="96"
                          value={Math.round((selectedText.boxWidthPercent ?? 0.8) * 100)}
                          onChange={(event) => updateTextLayer(selectedText.id, {
                            boxWidthPercent: Number(event.target.value) / 100,
                          })}
                        />
                      </label>
                      <label className="meme-editor-field">
                        <span>Box height · {Math.round((selectedText.boxHeightPercent ?? 0.3) * 100)}%</span>
                        <input
                          type="range"
                          min="8"
                          max="80"
                          value={Math.round((selectedText.boxHeightPercent ?? 0.3) * 100)}
                          onChange={(event) => updateTextLayer(selectedText.id, {
                            boxHeightPercent: Number(event.target.value) / 100,
                          })}
                        />
                      </label>
                    </div>
                    <label className="meme-editor-field">
                      <span>Inner padding · {Math.round((selectedText.paddingPercent ?? 0.06) * 100)}%</span>
                      <input
                        type="range"
                        min="0"
                        max="30"
                        value={Math.round((selectedText.paddingPercent ?? 0.06) * 100)}
                        onChange={(event) => updateTextLayer(selectedText.id, {
                          paddingPercent: Number(event.target.value) / 100,
                        })}
                      />
                    </label>
                    <label className="meme-editor-field">
                      <span>Vertical alignment</span>
                      <select
                        value={selectedText.verticalAlign ?? "middle"}
                        onChange={(event) => updateTextLayer(selectedText.id, { verticalAlign: event.target.value })}
                      >
                        <option value="top">Top</option>
                        <option value="middle">Middle</option>
                        <option value="bottom">Bottom</option>
                      </select>
                    </label>
                    <div className="meme-editor-style-row">
                      <label className="meme-editor-field">
                        <span>Box color</span>
                        <input
                          type="color"
                          value={selectedText.boxColor ?? "#000000"}
                          onChange={(event) => updateTextLayer(selectedText.id, { boxColor: event.target.value })}
                        />
                      </label>
                      <label className="meme-editor-field">
                        <span>Box opacity</span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={selectedText.boxOpacity ?? 0.15}
                          onChange={(event) => updateTextLayer(selectedText.id, { boxOpacity: Number(event.target.value) })}
                        />
                      </label>
                    </div>
                  </>
                )}
                <label className="meme-editor-draw-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedText.gradient)}
                    onChange={(event) => updateTextLayer(selectedText.id, { gradient: event.target.checked })}
                  />
                  Gradient text fill
                </label>
                {selectedText.gradient && (
                  <div className="meme-editor-style-row">
                    <label className="meme-editor-field">
                      <span>Gradient end color</span>
                      <input
                        type="color"
                        value={selectedText.gradientColor ?? "#ff765f"}
                        onChange={(event) => updateTextLayer(selectedText.id, { gradientColor: event.target.value })}
                      />
                    </label>
                    <label className="meme-editor-field">
                      <span>Gradient type</span>
                      <select
                        value={selectedText.gradientType ?? "linear"}
                        onChange={(event) => updateTextLayer(selectedText.id, { gradientType: event.target.value })}
                      >
                        <option value="linear">Linear</option>
                        <option value="radial">Radial</option>
                      </select>
                    </label>
                  </div>
                )}
                <label className="meme-editor-draw-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedText.glow)}
                    onChange={(event) => updateTextLayer(selectedText.id, { glow: event.target.checked })}
                  />
                  Neon text glow
                </label>
                {selectedText.glow && (
                  <div className="meme-editor-style-row">
                    <label className="meme-editor-field">
                      <span>Glow color</span>
                      <input
                        type="color"
                        value={selectedText.glowColor ?? "#ff765f"}
                        onChange={(event) => updateTextLayer(selectedText.id, { glowColor: event.target.value })}
                      />
                    </label>
                    <label className="meme-editor-field">
                      <span>Glow blur · {selectedText.glowBlur ?? 12}px</span>
                      <input
                        type="range"
                        min="0"
                        max="60"
                        value={selectedText.glowBlur ?? 12}
                        onChange={(event) => updateTextLayer(selectedText.id, { glowBlur: Number(event.target.value) })}
                      />
                    </label>
                  </div>
                )}
              </>
            )}
            {selectedText.kind === "text" && (
              <>
                <label className="meme-editor-field">
                  <span>Kinetic typography entry</span>
                  <select
                    value={selectedText.animation ?? "none"}
                    onChange={(event) => updateTextLayer(selectedText.id, { animation: event.target.value })}
                    disabled={isExporting}
                  >
                    <option value="none">No animation</option>
                    <option value="bounce">Bounce in</option>
                    <option value="shake">Shake in</option>
                    <option value="typewriter">Typewriter</option>
                  </select>
                </label>
                {selectedText.animation && selectedText.animation !== "none" && (
                  <label className="meme-editor-field">
                    <span>Entry duration · {((selectedText.animationDurationMs ?? 900) / 1000).toFixed(1)}s</span>
                    <input
                      type="range"
                      min="200"
                      max="5000"
                      step="100"
                      value={selectedText.animationDurationMs ?? 900}
                      onChange={(event) => updateTextLayer(selectedText.id, {
                        animationDurationMs: Number(event.target.value),
                      })}
                      disabled={isExporting}
                    />
                  </label>
                )}
                <label className="meme-editor-field meme-font-size">
                  <span>Line spacing <strong>{(selectedText.lineSpacing ?? 1.08).toFixed(2)}×</strong></span>
                  <input
                    type="range"
                    min="0.8"
                    max="2"
                    step="0.05"
                    value={selectedText.lineSpacing ?? 1.08}
                    onChange={(event) => updateTextLayer(selectedText.id, {
                      lineSpacing: Number(event.target.value),
                    })}
                    disabled={isExporting}
                  />
                </label>
              </>
            )}
            <label className="meme-editor-field meme-font-size">
              <span>Rotation <strong>{selectedText.rotation ?? 0}°</strong></span>
              <input
                type="range"
                min="-180"
                max="180"
                step="5"
                value={selectedText.rotation ?? 0}
                onChange={(event) => updateTextLayer(selectedText.id, { rotation: Number(event.target.value) })}
                disabled={isExporting}
              />
            </label>
            {(mediaInfo?.isGif || mediaInfo?.isVideo) && (
              <div className="meme-editor-layer-timing">
                <strong>Layer timing and motion</strong>
                <div>
                  <label className="meme-editor-field">
                    <span>Show from (seconds)</span>
                    <input
                      type="number"
                      min="0"
                      max={(selectedDurationMs / 1000).toFixed(1)}
                      step="0.1"
                      value={((selectedText.startMs ?? 0) / 1000).toFixed(1)}
                      onChange={(event) => updateTextLayer(selectedText.id, {
                        startMs: Math.min(
                          Math.max(0, Number(event.target.value) * 1000),
                          selectedText.endMs ?? selectedDurationMs,
                        ),
                      })}
                    />
                  </label>
                  <label className="meme-editor-field">
                    <span>Hide after (seconds)</span>
                    <input
                      type="number"
                      min="0"
                      max={(selectedDurationMs / 1000).toFixed(1)}
                      step="0.1"
                      value={((selectedText.endMs ?? selectedDurationMs) / 1000).toFixed(1)}
                      onChange={(event) => updateTextLayer(selectedText.id, {
                        endMs: Math.max(
                          selectedText.startMs ?? 0,
                          Math.min(selectedDurationMs, Number(event.target.value) * 1000),
                        ),
                      })}
                    />
                  </label>
                </div>
                {selectedText.kind === "text" && (
                  <div className="meme-editor-subtitle-sync">
                    <strong>Subtitle timing sync · drag either handle</strong>
                    <div className="meme-editor-subtitle-track" aria-hidden="true">
                      <span style={{
                        left: `${Math.min(100, (selectedText.startMs ?? 0) / selectedDurationMs * 100)}%`,
                        width: `${Math.max(0, Math.min(100, ((selectedText.endMs ?? selectedDurationMs) - (selectedText.startMs ?? 0)) / selectedDurationMs * 100))}%`,
                      }} />
                      <i style={{ left: `${Math.min(100, previewTimeMs / selectedDurationMs * 100)}%` }} />
                    </div>
                    <label className="meme-editor-field">
                      <span>Caption starts · {formatTime(selectedText.startMs ?? 0)}</span>
                      <input
                        type="range"
                        min="0"
                        max={selectedDurationMs}
                        step="50"
                        value={selectedText.startMs ?? 0}
                        onChange={(event) => updateTextLayer(selectedText.id, {
                          startMs: Math.min(Number(event.target.value), selectedText.endMs ?? selectedDurationMs),
                        })}
                      />
                    </label>
                    <label className="meme-editor-field">
                      <span>Caption ends · {formatTime(selectedText.endMs ?? selectedDurationMs)}</span>
                      <input
                        type="range"
                        min={selectedText.startMs ?? 0}
                        max={selectedDurationMs}
                        step="50"
                        value={selectedText.endMs ?? selectedDurationMs}
                        onChange={(event) => updateTextLayer(selectedText.id, {
                          endMs: Number(event.target.value),
                        })}
                      />
                    </label>
                  </div>
                )}
                <button
                  className="meme-editor-secondary"
                  type="button"
                  onClick={addPositionKeyframe}
                  disabled={isExporting}
                >
                  Add position keyframe at {formatTime(previewTimeMs)}
                </button>
                <small>
                  Position keyframes blend smoothly during export.
                  {selectedText.keyframes?.length
                    ? ` ${selectedText.keyframes.length} keyframe(s) on this layer.`
                    : ""}
                </small>
              </div>
            )}
          </>
        )}
        <label className="meme-editor-field meme-font-size">
          <span>
            {selectedText?.kind === "image" ? "Sticker size" : "Text size"}
            {" "}<strong>{selectedText?.kind === "image"
              ? `${Math.round((selectedText.widthPercent ?? 0.25) * 100)}%`
              : `${selectedText?.fontSizePercent ?? fontSizePercent}%`}</strong>
          </span>
          <input
            type="range"
            min="5"
            max={selectedText?.kind === "image" ? "80" : "24"}
            value={selectedText?.kind === "image"
              ? Math.round((selectedText.widthPercent ?? 0.25) * 100)
              : selectedText?.fontSizePercent ?? fontSizePercent}
            onChange={(event) => {
              const nextSize = Number(event.target.value);
              if (selectedText?.kind === "image") {
                updateTextLayer(selectedText.id, { widthPercent: nextSize / 100 });
              } else if (selectedText) {
                updateTextLayer(selectedText.id, { fontSizePercent: nextSize });
              } else {
                setFontSizePercent(nextSize);
                invalidateOutput();
              }
            }}
            disabled={isExporting}
          />
        </label>
        {selectedText && selectedText.kind === "text" && (
        <>
          <label className="meme-editor-draw-toggle">
            <input
              type="checkbox"
              checked={selectedText.fontWeight !== 500}
              onChange={(event) => updateTextLayer(
                selectedText.id,
                { fontWeight: event.target.checked ? 900 : 500 },
              )}
            />
            Bold text
          </label>
          <label className="meme-editor-draw-toggle">
            <input
              type="checkbox"
              checked={selectedText.outline !== false}
              onChange={(event) => updateTextLayer(
                selectedText.id,
                { outline: event.target.checked },
              )}
            />
            Text outline
          </label>
          {selectedText.outline !== false && (
            <label className="meme-editor-field">
              <span>Outline thickness <strong>{selectedText.strokeWidth ?? 10}px</strong></span>
              <input
                type="range"
                min="1"
                max="30"
                value={selectedText.strokeWidth ?? 10}
                onChange={(event) => updateTextLayer(
                  selectedText.id,
                  { strokeWidth: Number(event.target.value) },
                )}
                disabled={isExporting}
              />
            </label>
          )}
        </>
        )}
        {selectedText && (
          <>
            <label className="meme-editor-draw-toggle">
              <input
                type="checkbox"
                checked={Boolean(selectedText.shadow)}
                onChange={(event) => updateTextLayer(selectedText.id, { shadow: event.target.checked })}
              />
              Drop shadow
            </label>
            {selectedText.shadow && (
              <>
              <div className="meme-editor-style-row">
                <label className="meme-editor-field">
                  <span>Shadow color</span>
                  <input
                    type="color"
                    value={selectedText.shadowColor ?? "#000000"}
                    onChange={(event) => updateTextLayer(selectedText.id, { shadowColor: event.target.value })}
                    disabled={isExporting}
                  />
                </label>
                <label className="meme-editor-field">
                  <span>Shadow blur <strong>{selectedText.shadowBlur ?? 6}px</strong></span>
                  <input
                    type="range"
                    min="0"
                    max="40"
                    value={selectedText.shadowBlur ?? 6}
                    onChange={(event) => updateTextLayer(selectedText.id, { shadowBlur: Number(event.target.value) })}
                    disabled={isExporting}
                  />
                </label>
              </div>
              <div className="meme-editor-style-row">
                <label className="meme-editor-field">
                  <span>Shadow direction · {selectedText.shadowAngle ?? 56}°</span>
                  <input
                    type="range"
                    min="0"
                    max="360"
                    value={selectedText.shadowAngle ?? 56}
                    onChange={(event) => updateTextLayer(selectedText.id, { shadowAngle: Number(event.target.value) })}
                  />
                </label>
                <label className="meme-editor-field">
                  <span>Shadow opacity · {Math.round((selectedText.shadowOpacity ?? 1) * 100)}%</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={selectedText.shadowOpacity ?? 1}
                    onChange={(event) => updateTextLayer(selectedText.id, { shadowOpacity: Number(event.target.value) })}
                  />
                </label>
              </div>
              </>
            )}
          </>
        )}
        <div className="meme-editor-copilot">
          <strong>On-device Visual Meme Copilot</strong>
          <label className="meme-editor-field">
            <span>Idea or mood</span>
            <input
              value={copilotPrompt}
              onChange={(event) => setCopilotPrompt(event.target.value)}
              maxLength={180}
              placeholder="e.g. awkward meeting energy"
            />
          </label>
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={generateCaptionIdeas}
            disabled={isGeneratingVariants || isExporting}
          >
            Analyze preview and suggest captions
          </button>
          <small>Uses the browser’s built-in image-capable model when available. The visible media frame stays on this device; no API request is made.</small>
          {copilotFeedback && <p className="meme-editor-copy-feedback" role="status">{copilotFeedback}</p>}
        </div>
        <div className="meme-editor-variants">
          <strong>Batch variations</strong>
          <label className="meme-editor-field">
            <span>One caption per line (up to 4)</span>
            <textarea
              value={variantCaptions}
              onChange={(event) => {
                setVariantCaptions(event.target.value);
                setVariantItems([]);
              }}
              maxLength={500}
              placeholder={"When the meeting could have been an email\nMe pretending I understood the assignment"}
            />
          </label>
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={generateVariants}
            disabled={isGeneratingVariants || isExporting}
          >
            {isGeneratingVariants ? "Generating variations…" : "Generate variations"}
          </button>
          {variantError && <p className="meme-editor-error" role="alert">{variantError}</p>}
          {variantItems.length > 0 && (
            <div className="meme-editor-variant-grid">
              {variantItems.map((variant) => (
                <article key={variant.caption}>
                  <img src={variant.url} alt={variant.caption} />
                  <p>{variant.caption}</p>
                  <button
                    className="meme-editor-secondary"
                    type="button"
                    onClick={() => useVariant(variant)}
                  >
                    Use this version
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
        <div className="meme-editor-sticker-tools">
          <strong>Stickers</strong>
          {["😂", "🔥", "❤️", "✨", "💀", "👍"].map((sticker) => (
            <button
              key={sticker}
              type="button"
              aria-label={`Add ${sticker} sticker`}
              onClick={() => addTextLayer(sticker, "sticker")}
              disabled={isExporting}
            >
              {sticker}
            </button>
          ))}
          <label className="meme-editor-upload meme-editor-sticker-upload">
            <span>Add transparent PNG or other image sticker (3 MB max)</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => {
                void addImageLayer(event.target.files[0]);
                event.target.value = "";
              }}
            />
          </label>
        </div>
        <p className="meme-editor-preview-note">
          Drop or paste an image onto the canvas to add it as a sticker. Drag a selected layer to move it; use the top handle to rotate and the corner handle to resize.
        </p>
        {overlayFeedback && <p className="meme-editor-copy-feedback" role="status">{overlayFeedback}</p>}
        <div className="meme-editor-image-tools">
          <strong>Image</strong>
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={suggestFaceSafePlacement}
            disabled={isDetectingFaces || !selectedText}
          >
            {isDetectingFaces
              ? "Analyzing frames on this device…"
              : mediaInfo?.isVideo
                ? "Track face-safe position across clip"
                : "Suggest face-safe placement"}
          </button>
          {faceFeedback && <p className="meme-editor-copy-feedback" role="status">{faceFeedback}</p>}
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={() => updateTransform("flipX", !transform.flipX)}
            aria-pressed={transform.flipX}
          >
            {transform.flipX ? "Flip back" : "Flip horizontally"}
          </button>
          <label className="meme-editor-field">
            <span>Center crop / zoom <strong>{transform.zoom.toFixed(1)}×</strong></span>
            <input
              type="range"
              min="1"
              max="2"
              step="0.05"
              value={transform.zoom}
              onChange={(event) => updateTransform("zoom", Number(event.target.value))}
            />
          </label>
          <label className="meme-editor-field">
            <span>Brightness <strong>{transform.brightness}%</strong></span>
            <input
              type="range"
              min="50"
              max="150"
              value={transform.brightness}
              onChange={(event) => updateTransform("brightness", Number(event.target.value))}
            />
          </label>
          <label className="meme-editor-field">
            <span>Contrast <strong>{transform.contrast}%</strong></span>
            <input
              type="range"
              min="50"
              max="150"
              value={transform.contrast}
              onChange={(event) => updateTransform("contrast", Number(event.target.value))}
            />
          </label>
          <div className="meme-editor-effect-tools">
            <strong>Deep fry & glitch</strong>
            <button
              className="meme-editor-secondary"
              type="button"
              onClick={toggleDeepFry}
              aria-pressed={Object.values(imageEffects).every(Boolean)}
            >
              {Object.values(imageEffects).every(Boolean) ? "Undo deep fry" : "Deep fry all"}
            </button>
            {[
              ["pixelate", "Pixelation"],
              ["contrastBoost", "Contrast boost"],
              ["chromaticAberration", "Chromatic aberration"],
              ["noise", "Noise grain"],
            ].map(([effect, label]) => (
              <label className="meme-editor-draw-toggle" key={effect}>
                <input
                  type="checkbox"
                  checked={imageEffects[effect]}
                  onChange={(event) => updateImageEffect(effect, event.target.checked)}
                />
                {label}
              </label>
            ))}
            <label className="meme-editor-draw-toggle">
              <input
                type="checkbox"
                checked={imageEffects.chromaKey}
                onChange={(event) => updateImageEffect("chromaKey", event.target.checked)}
              />
              Remove a sampled color (chroma key)
            </label>
            {imageEffects.chromaKey && (
              <>
                <label className="meme-editor-field">
                  <span>Key color</span>
                  <input
                    type="color"
                    value={imageEffects.chromaKeyColor}
                    onChange={(event) => {
                      setImageEffects((current) => ({ ...current, chromaKeyColor: event.target.value }));
                      invalidateOutput();
                    }}
                  />
                </label>
                <label className="meme-editor-field">
                  <span>Color tolerance · {imageEffects.chromaKeyTolerance}</span>
                  <input
                    type="range"
                    min="0"
                    max="255"
                    value={imageEffects.chromaKeyTolerance}
                    onChange={(event) => {
                      setImageEffects((current) => ({
                        ...current,
                        chromaKeyTolerance: Number(event.target.value),
                      }));
                      invalidateOutput();
                    }}
                  />
                </label>
              </>
            )}
          </div>
        </div>
        <div className="meme-editor-gif-quality">
          <strong>GIF quality</strong>
          <label className="meme-editor-field">
            <span>Color palette</span>
            <select
              value={gifColorCount}
              onChange={(event) => {
                setGifColorCount(Number(event.target.value));
                invalidateOutput();
              }}
            >
              <option value="256">High quality · 256 colors</option>
              <option value="192">Balanced · 192 colors</option>
              <option value="128">Smaller file · 128 colors</option>
            </select>
          </label>
          <label className="meme-editor-draw-toggle">
            <input
              type="checkbox"
              checked={gifDithering}
              onChange={(event) => {
                setGifDithering(event.target.checked);
                invalidateOutput();
              }}
            />
            Reduce color banding (dithering)
          </label>
          <small>Dithering can add texture and increase file size. GIF output is limited to 256 colors per frame.</small>
        </div>
        <div className="meme-editor-export-preset">
          <strong>Export format</strong>
          {!mediaInfo?.isVideo && (
            <>
              <label className="meme-editor-field">
                <span>Image file format</span>
                <select
                  value={resolvedImageOutputFormat}
                  onChange={(event) => {
                    setImageOutputFormat(event.target.value);
                    invalidateOutput();
                  }}
                >
                  {mediaInfo?.isGif && <option value="image/gif">Animated GIF</option>}
                  <option value="image/png">PNG · crisp text</option>
                  <option value="image/webp">WebP · smaller file</option>
                  <option value="image/jpeg">JPEG · broad compatibility</option>
                </select>
              </label>
              {["image/webp", "image/jpeg"].includes(resolvedImageOutputFormat) && (
                <label className="meme-editor-field">
                  <span>Image quality · {Math.round(imageOutputQuality * 100)}%</span>
                  <input
                    type="range"
                    min="0.5"
                    max="1"
                    step="0.05"
                    value={imageOutputQuality}
                    onChange={(event) => {
                      setImageOutputQuality(Number(event.target.value));
                      invalidateOutput();
                    }}
                  />
                </label>
              )}
              {mediaInfo?.isGif && resolvedImageOutputFormat !== "image/gif" && (
                <small>PNG, WebP, and JPEG exports use the current GIF frame. Animated exports remain GIF.</small>
              )}
              <small>WebP, PNG, and JPEG are still-image exports; animated media remains GIF or video.</small>
            </>
          )}
          {mediaInfo?.isVideo && (
            <>
              <label className="meme-editor-field">
                <span>Video file format</span>
                <select
                  value={videoOutputFormat}
                  onChange={(event) => {
                    setVideoOutputFormat(event.target.value);
                    invalidateOutput();
                  }}
                >
                  <option value="gif">Animated GIF</option>
                  <option value="webm" disabled={!supportsWebMExport()}>
                    WebM video{supportsWebMExport() ? "" : " · not supported"}
                  </option>
                  <option value="mp4" disabled={!supportsMP4Export()}>
                    MP4 video{supportsMP4Export() ? "" : " · not supported"}
                  </option>
                </select>
              </label>
              <small>
                Video is recorded on-device without audio; MP4 and WebM depend on browser codecs.
                Neither video format supports reverse playback.
                {!supportsWebMExport() && !supportsMP4Export()
                  ? " This browser does not support canvas video recording."
                  : ""}
              </small>
            </>
          )}
          <label className="meme-editor-field">
            <span>Canvas size</span>
            <select
              value={outputPreset}
              onChange={(event) => {
                setOutputPreset(event.target.value);
                invalidateOutput();
              }}
            >
              {Object.entries(EXPORT_PRESETS).map(([key, preset]) => (
                <option key={key} value={key}>
                  {preset?.label ?? `Original · ${mediaInfo?.width ?? "source"}×${mediaInfo?.height ?? "source"}`}
                </option>
              ))}
            </select>
          </label>
          <small>Preset exports center-crop to fill the selected aspect ratio.</small>
        </div>
        <div className="meme-editor-drafts">
          <strong>Local drafts</strong>
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={saveDraft}
            disabled={isSavingDraft}
          >
            {isSavingDraft ? "Saving draft…" : "Save current draft"}
          </button>
          {drafts.map((draft) => (
            <div className="meme-editor-draft" key={draft.id}>
              <span>{draft.title}</span>
              <button type="button" onClick={() => loadDraft(draft)}>Load</button>
              <button type="button" onClick={() => removeDraft(draft)} aria-label={`Delete ${draft.title}`}>×</button>
            </div>
          ))}
          {draftFeedback && <p className="meme-editor-copy-feedback" role="status">{draftFeedback}</p>}
        </div>
        <div className="meme-editor-draw-tools">
          <label className="meme-editor-draw-toggle">
            <input
              type="checkbox"
              checked={isDrawing}
              onChange={(event) => setIsDrawing(event.target.checked)}
            />
            Draw on meme
          </label>
          <input
            type="color"
            aria-label="Drawing color"
            value={drawingColor}
            onChange={(event) => setDrawingColor(event.target.value)}
            disabled={!isDrawing}
          />
          <label className="meme-editor-draw-width">
            <span>Brush size</span>
            <input
              type="range"
              min="0.002"
              max="0.02"
              step="0.001"
              value={drawingWidthPercent}
              onChange={(event) => setDrawingWidthPercent(Number(event.target.value))}
              disabled={!isDrawing}
            />
          </label>
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={() => {
              setStrokes([]);
              invalidateOutput();
            }}
            disabled={!strokes.length}
          >
            Clear drawing
          </button>
        </div>
        {exportError && <p className="meme-editor-error" role="alert">{exportError}</p>}
        <div className="meme-editor-actions">
          <button className="meme-editor-primary" type="submit" disabled={isExporting || isExportingPack}>
            {isExporting
              ? `Creating ${selectedExportLabel}…`
              : `Create ${selectedExportLabel === "image" ? "meme" : selectedExportLabel}`}
          </button>
          <button
            className="meme-editor-secondary"
            type="button"
            onClick={exportPlatformPack}
            disabled={isExporting || isExportingPack}
          >
            {isExportingPack ? "Building platform pack…" : "Export platform pack"}
          </button>
          {outputBlob?.type.startsWith("image/") && (
            <button
              className="meme-editor-secondary"
              type="button"
              onClick={copyMeme}
              disabled={isCopying}
            >
              {isCopying
                ? "Copying image…"
                : outputBlob.type === "image/gif"
                  ? "Copy animated GIF"
                  : "Copy image"}
            </button>
          )}
        </div>
        {outputBlob && (
          <>
            <div className="meme-editor-output-actions">
              <button className="meme-editor-secondary" type="button" onClick={downloadMeme}>
                Download {getOutputExtension(outputBlob).toUpperCase()}
              </button>
              {typeof globalThis.showSaveFilePicker === "function" && (
                <button className="meme-editor-secondary" type="button" onClick={saveMemeToFolder}>
                  Save to folder…
                </button>
              )}
              <button className="meme-editor-secondary" type="button" onClick={shareMeme}>
                Share meme
              </button>
            </div>
            <p className="meme-editor-export-info" role="status">
              {displayOutputDimensions?.width ?? mediaInfo?.width ?? "?"} × {displayOutputDimensions?.height ?? mediaInfo?.height ?? "?"}
              {" · "}{(outputBlob.size / 1024).toFixed(1)} KB · {
                outputBlob.type === "image/gif"
                  ? "Animated GIF"
                  : outputBlob.type.startsWith("video/")
                    ? `${getOutputExtension(outputBlob).toUpperCase()} video`
                    : `${getOutputExtension(outputBlob).toUpperCase()} image`
              }
            </p>
            {outputBlob.type.startsWith("image/") && (
              <small>Tip: press Ctrl+C or Cmd+C to copy the rendered image.</small>
            )}
          </>
        )}
        {outputActionFeedback && <p className="meme-editor-copy-feedback" role="status">{outputActionFeedback}</p>}
        {copyFeedback && (
          <p
            className={`meme-editor-copy-feedback ${copyFeedback.tone}`}
            role={copyFeedback.tone === "error" ? "alert" : "status"}
          >
            {copyFeedback.message}
          </p>
        )}
      </form>
      {isPreviewOpen && (
        <div
          className="meme-editor-dialog-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setIsPreviewOpen(false);
          }}
        >
          <section
            className="meme-editor-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="meme-editor-dialog-title"
          >
            <div className="meme-editor-dialog-heading">
              <h2 id="meme-editor-dialog-title">
                {isExporting
                  ? `Creating your ${selectedExportLabel}…`
                  : "Your generated meme"}
              </h2>
              <button
                className="meme-editor-dialog-close"
                type="button"
                onClick={() => setIsPreviewOpen(false)}
                aria-label="Close GIF preview"
              >
                ×
              </button>
            </div>
            {isExporting ? (
              <div className="meme-editor-dialog-loading" role="status">
                <span className="loader" />
                <span>Generating your {selectedExportLabel} with the edited text…</span>
              </div>
            ) : outputUrl && (
              <>
                {outputBlob?.type.startsWith("video/") ? (
                  <video
                    className="meme-editor-dialog-image"
                    src={outputUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    controls
                    aria-label={item?.title || `Your edited ${getOutputExtension(outputBlob).toUpperCase()} video`}
                  />
                ) : (
                  <img
                    className="meme-editor-dialog-image"
                    src={outputUrl}
                    alt={item?.title || "Your edited meme"}
                  />
                )}
                <p className="meme-editor-dialog-note">
                  {outputBlob?.type === "image/gif"
                    ? "Right-click the GIF to copy it, or use the buttons to download or share."
                    : outputBlob?.type.startsWith("video/")
                      ? `${getOutputExtension(outputBlob).toUpperCase()} video has no audio. Download or share the edited clip.`
                      : "Copy, download, or share your edited image."}
                </p>
                {outputBlob?.type.startsWith("image/") && (
                  <button
                    className="meme-editor-primary meme-editor-dialog-copy"
                    type="button"
                    onClick={copyMeme}
                    disabled={isCopying}
                  >
                      {isCopying
                        ? "Copying image…"
                        : outputBlob.type === "image/gif"
                          ? "Click to Copy GIF"
                          : "Click to Copy Image"}
                  </button>
                )}
                <div className="meme-editor-dialog-actions">
                  <button className="meme-editor-secondary" type="button" onClick={downloadMeme}>
                    Download {getOutputExtension(outputBlob).toUpperCase()}
                  </button>
                  <button className="meme-editor-secondary" type="button" onClick={shareMeme}>
                    Share meme
                  </button>
                </div>
                {outputActionFeedback && <p className="meme-editor-copy-feedback" role="status">{outputActionFeedback}</p>}
                {outputBlob?.type === "image/gif" && generatedFavoriteItem && onToggleFavorite && (
                  <button
                    className="meme-editor-secondary meme-editor-dialog-favorite"
                    type="button"
                    onClick={toggleGeneratedFavorite}
                    disabled={isSavingFavorite}
                    aria-pressed={isFavorite?.(generatedFavoriteItem) ?? false}
                  >
                    {isSavingFavorite
                      ? "Saving favorite…"
                      : isFavorite?.(generatedFavoriteItem)
                        ? "♥ Remove from Favorites"
                        : "♡ Add to Favorites"}
                  </button>
                )}
                {(favoritesError || favoriteActionError) && (
                  <p className="meme-editor-error" role="alert">
                    {favoritesError || favoriteActionError}
                  </p>
                )}
                {copyFeedback && (
                  <p
                    className={`meme-editor-copy-feedback ${copyFeedback.tone}`}
                    role={copyFeedback.tone === "error" ? "alert" : "status"}
                  >
                    {copyFeedback.message}
                  </p>
                )}
              </>
            )}
          </section>
        </div>
      )}
      {tourStep >= 0 && (
        <div className="meme-editor-tour-backdrop" role="presentation">
          <section className="meme-editor-tour" role="dialog" aria-modal="true" aria-labelledby="meme-tour-title">
            <p className="eyebrow dark-eyebrow">GUIDED TOUR · {tourStep + 1} / {GUIDED_TOUR_STEPS.length}</p>
            <h2 id="meme-tour-title">{GUIDED_TOUR_STEPS[tourStep].title}</h2>
            <p>{GUIDED_TOUR_STEPS[tourStep].text}</p>
            <div>
              <button type="button" className="meme-editor-secondary" onClick={() => setTourStep(-1)}>Close</button>
              <button type="button" className="meme-editor-secondary" disabled={tourStep === 0} onClick={() => setTourStep((current) => current - 1)}>Back</button>
              <button type="button" onClick={() => setTourStep((current) => current + 1 >= GUIDED_TOUR_STEPS.length ? -1 : current + 1)}>
                {tourStep === GUIDED_TOUR_STEPS.length - 1 ? "Finish" : "Next"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
