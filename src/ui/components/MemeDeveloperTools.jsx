import { useEffect, useMemo, useState } from "react";
import { createExportPack } from "../services/exportPack.js";
import { loadCustomFont } from "../services/customFonts.js";
import { suggestCaptionsWithWebLlm } from "../services/localLlm.js";
import { createMemeBookmarklet } from "../services/memeBookmarklet.js";
import { createMemeSnippet } from "../services/memeSnippets.js";
import { loadCustomTemplates, readCustomTemplateFile, saveCustomTemplates } from "../services/templatePack.js";
import { createCaptionedMedia } from "../services/memeEditor.js";
import { createMemeSvg } from "../services/svgExport.js";
import { embedShareQr } from "../services/qrEmbed.js";

function getExtension(blob) {
  if (blob.type === "image/jpeg") return "jpg";
  if (blob.type === "image/webp") return "webp";
  if (blob.type === "image/gif") return "gif";
  if (blob.type.startsWith("video/")) return "webm";
  return "png";
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MemeDeveloperTools({
  apiLogs = [],
  batchSettings,
  fontSizePercent,
  getShareUrl,
  getSourceBlob,
  itemTitle = "Meme",
  onApplyCaption,
  canApplyCaption = true,
  onFontLoaded,
  onOutput,
  onUseUploadedFile,
  outputBlob,
  sourceName = "meme",
  sourceIsAnimated = false,
  shareUrl = "",
  sourceUrl = "",
  textLayers,
  transform,
}) {
  const [feedback, setFeedback] = useState("");
  const [snippetFormat, setSnippetFormat] = useState("markdown");
  const [snippetUrl, setSnippetUrl] = useState("");
  const [snippetText, setSnippetText] = useState("");
  const [bookmarklet, setBookmarklet] = useState("");
  const [templates, setTemplates] = useState([]);
  const [batchFiles, setBatchFiles] = useState([]);
  const [isBatchExporting, setIsBatchExporting] = useState(false);
  const [customFonts, setCustomFonts] = useState([]);
  const [llmProgress, setLlmProgress] = useState("");
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [captionSuggestions, setCaptionSuggestions] = useState([]);
  const [imageContext, setImageContext] = useState("");
  const [performance, setPerformance] = useState({ fps: null, memoryMb: null });
  const [templatesError, setTemplatesError] = useState("");
  const [performanceOpenState, setPerformanceOpenState] = useState(false);

  useEffect(() => {
    const result = loadCustomTemplates();
    setTemplates(result.templates);
    setTemplatesError(result.error);
  }, []);

  const bookmarkletUrl = useMemo(() => {
    try {
      return createMemeBookmarklet(`${globalThis.location.origin}${globalThis.location.pathname}`);
    } catch {
      return "";
    }
  }, []);

  const recentApiLatency = useMemo(() => {
    const durations = apiLogs
      .slice(0, 20)
      .map((entry) => Number(entry.durationMs))
      .filter((duration) => Number.isFinite(duration) && duration >= 0);
    return durations.length
      ? Math.round(durations.reduce((total, duration) => total + duration, 0) / durations.length)
      : null;
  }, [apiLogs]);

  useEffect(() => {
    if (!performanceOpenState) return undefined;
    let frames = 0;
    let startedAt = globalThis.performance.now();
    let frameId = 0;
    const sample = () => {
      frames += 1;
      const now = globalThis.performance.now();
      if (now - startedAt >= 1000) {
        const memory = globalThis.performance?.memory?.usedJSHeapSize;
        setPerformance({
          fps: Math.round((frames * 1000) / (now - startedAt)),
          memoryMb: Number.isFinite(memory) ? Math.round(memory / (1024 * 1024)) : null,
        });
        frames = 0;
        startedAt = now;
      }
      frameId = globalThis.requestAnimationFrame(sample);
    };
    frameId = globalThis.requestAnimationFrame(sample);
    return () => globalThis.cancelAnimationFrame(frameId);
  }, [performanceOpenState]);

  async function importTemplatePack(file) {
    setFeedback("");
    setTemplatesError("");
    try {
      const imported = await readCustomTemplateFile(file);
      const merged = new Map(templates.map((template) => [template.id, template]));
      imported.forEach((template) => merged.set(template.id, template));
      const saved = saveCustomTemplates([...merged.values()].slice(-100));
      setTemplates(saved);
      setFeedback(`Imported ${imported.length} template${imported.length === 1 ? "" : "s"} into this browser.`);
    } catch (cause) {
      setTemplatesError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function useCustomTemplate(template) {
    setFeedback("");
    try {
      const response = await fetch(template.imageUrl);
      if (!response.ok) throw new Error(`Template request returned HTTP ${response.status}.`);
      const blob = await response.blob();
      if (!["image/gif", "image/jpeg", "image/png", "image/webp"].includes(blob.type) ||
        blob.size > 20 * 1024 * 1024) {
        throw new Error("The template must be a GIF, JPEG, PNG, or WebP image no larger than 20 MB.");
      }
      const extension = blob.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
      const accepted = await onUseUploadedFile(new File([blob], `${template.title.replace(/[^\w.-]+/g, "-")}.${extension}`, {
        type: blob.type,
      }));
      if (!accepted) throw new Error("The editor rejected this template.");
      setFeedback(`Loaded “${template.title}” as the editor source.`);
    } catch (cause) {
      setFeedback(`Template could not be loaded. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  async function copySnippet() {
    setFeedback("");
    try {
      const snippet = createMemeSnippet(snippetFormat, {
        imageUrl: snippetUrl.trim() || sourceUrl,
        title: itemTitle,
        caption: textLayers.map((layer) => layer.text).filter(Boolean).join(" "),
        shareUrl,
      });
      setSnippetText(snippet);
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable. Select and copy the snippet below.");
      await navigator.clipboard.writeText(snippet);
      setFeedback(`${snippetFormat === "markdown" ? "Markdown" : "HTML"} snippet copied.`);
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function copyBookmarklet() {
    setFeedback("");
    try {
      if (!bookmarkletUrl) throw new Error("The bookmarklet is available only on an HTTPS app or localhost.");
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable. Copy the bookmark URL below manually.");
      await navigator.clipboard.writeText(bookmarkletUrl);
      setBookmarklet(bookmarkletUrl);
      setFeedback("Image-capture bookmarklet copied. It only opens an HTTPS image you click.");
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : String(cause));
      setBookmarklet(bookmarkletUrl);
    }
  }

  async function exportSvg() {
    setFeedback("");
    try {
      const source = await getSourceBlob();
      if (!source.type.startsWith("image/")) throw new Error("SVG export supports still-image sources only.");
      if (sourceIsAnimated) throw new Error("SVG export is limited to still images; use an image export for animated sources.");
      const image = new Image();
      const objectUrl = URL.createObjectURL(source);
      try {
        image.src = objectUrl;
        await image.decode();
        const svg = await createMemeSvg(source, {
          width: image.naturalWidth,
          height: image.naturalHeight,
          textLayers,
          fontSizePercent,
          brightness: transform.brightness,
          contrast: transform.contrast,
          flipX: transform.flipX,
        });
        downloadBlob(svg, "meme.svg");
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
      setFeedback("SVG downloaded with the source image embedded and text kept as vector layers.");
    } catch (cause) {
      setFeedback(`SVG could not be exported. ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  async function exportQrImage() {
    setFeedback("");
    try {
      if (!outputBlob) throw new Error("Create an image export first.");
      const marked = await embedShareQr(outputBlob, await getShareUrl());
      onOutput(marked);
      setFeedback(`${getExtension(marked).toUpperCase()} with share QR is ready to download.`);
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function exportBatch() {
    setFeedback("");
    if (!batchFiles.length) {
      setFeedback("Select at least one image for the batch queue.");
      return;
    }
    setIsBatchExporting(true);
    try {
      const entries = [];
      for (const [index, file] of batchFiles.entries()) {
        if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name} exceeds the 20 MB per-image limit.`);
        setFeedback(`Rendering ${index + 1} of ${batchFiles.length}: ${file.name}`);
        const blob = await createCaptionedMedia(file, batchSettings);
        entries.push({ name: `meme-${String(index + 1).padStart(2, "0")}.${getExtension(blob)}`, blob });
      }
      const archive = await createExportPack(entries);
      downloadBlob(archive, "memes-batch.zip");
      setFeedback(`Batch ZIP downloaded with ${entries.length} edited image${entries.length === 1 ? "" : "s"}.`);
    } catch (cause) {
      setFeedback(`Batch export failed. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setIsBatchExporting(false);
    }
  }

  async function suggestLocalCaptions() {
    setFeedback("");
    setIsSuggesting(true);
    setLlmProgress("");
    try {
      const description = [
        imageContext,
        itemTitle,
        textLayers.map((layer) => layer.text).filter(Boolean).join(" "),
        sourceName,
      ].filter(Boolean).join(". ");
      const suggestions = await suggestCaptionsWithWebLlm(
        description,
        (progress) => setLlmProgress(progress.text ?? progress.progressText ?? "Loading local model…"),
      );
      setCaptionSuggestions(suggestions);
      setFeedback("Suggestions generated on-device from the title and current captions; the text model does not inspect image pixels.");
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setIsSuggesting(false);
    }
  }

  async function uploadFont(file) {
    if (!file) return;
    setFeedback("");
    try {
      const font = await loadCustomFont(file);
      setCustomFonts((current) => [...current.filter((entry) => entry.family !== font.family), font]);
      onFontLoaded(font.family);
      setFeedback(`Loaded “${font.label}” for this editor session.`);
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <details className="meme-webhook-tools meme-developer-tools">
      <summary>Developer tools & export utilities</summary>
      <p>These tools run in your browser. External publishing, uploads, and webhook requests are not performed.</p>
      <label className="meme-editor-upload">
        <span>Import custom template index (JSON, up to 100 HTTPS image entries)</span>
        <input type="file" accept="application/json,.json" onChange={(event) => {
          void importTemplatePack(event.target.files?.[0]);
          event.target.value = "";
        }} />
      </label>
      {templatesError && <p className="meme-editor-error" role="alert">{templatesError}</p>}
      {templates.length > 0 && (
        <div className="meme-developer-template-list" aria-label="Custom templates stored in this browser">
          <strong>Browser-local template library</strong>
          {templates.map((template) => (
            <button type="button" key={template.id} onClick={() => void useCustomTemplate(template)}>
              Use {template.title}
            </button>
          ))}
        </div>
      )}
      <label className="meme-editor-field">
        <span>Public HTTPS image URL for Markdown or HTML</span>
        <input type="url" value={snippetUrl} onChange={(event) => setSnippetUrl(event.target.value)} placeholder="Uses the current source URL when available" />
      </label>
      <div className="meme-editor-project-tools">
        <label className="meme-editor-field">
          <span>Snippet format</span>
          <select value={snippetFormat} onChange={(event) => setSnippetFormat(event.target.value)}>
            <option value="markdown">Markdown</option>
            <option value="html">HTML</option>
          </select>
        </label>
        <button className="meme-editor-secondary" type="button" onClick={() => void copySnippet()}>Copy snippet</button>
      </div>
      {snippetText && <textarea readOnly aria-label="Generated meme snippet" value={snippetText} onFocus={(event) => event.target.select()} />}
      <button className="meme-editor-secondary" type="button" onClick={() => void copyBookmarklet()}>
        Copy webpage image-capture bookmarklet
      </button>
      {bookmarklet && (
        <label className="meme-editor-field">
          <span>Bookmark URL (paste into a bookmark address)</span>
          <textarea readOnly value={bookmarklet} onFocus={(event) => event.target.select()} />
        </label>
      )}
      <div className="meme-editor-project-tools">
        <button className="meme-editor-secondary" type="button" onClick={() => void exportSvg()}>Export text meme as SVG</button>
        <button className="meme-editor-secondary" type="button" onClick={() => void exportQrImage()} disabled={!outputBlob}>
          Add share QR to current image
        </button>
      </div>
      <p className="meme-editor-preview-note">SVG keeps text editable/vector-based over an embedded still-image background. QR-marked GIFs are converted to a still PNG.</p>
      <label className="meme-editor-upload">
        <span>Batch image export (up to 10 still images)</span>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple onChange={(event) => {
          setBatchFiles([...event.target.files].slice(0, 10));
          setFeedback(event.target.files.length > 10 ? "Only the first 10 selected images were queued." : "");
        }} />
      </label>
      {batchFiles.length > 0 && <p className="meme-editor-preview-note">{batchFiles.length} image{batchFiles.length === 1 ? "" : "s"} queued: {batchFiles.map((file) => file.name).join(", ")}</p>}
      <button className="meme-editor-secondary" type="button" onClick={() => void exportBatch()} disabled={isBatchExporting || !batchFiles.length}>
        {isBatchExporting ? "Rendering batch…" : "Render and download ZIP"}
      </button>
      <label className="meme-editor-upload">
        <span>Load custom .ttf or .woff2 font (session only, 5 MB max)</span>
        <input type="file" accept=".ttf,.woff2,font/ttf,font/woff2" onChange={(event) => {
          void uploadFont(event.target.files?.[0]);
          event.target.value = "";
        }} />
      </label>
      {customFonts.map((font) => <p className="meme-editor-preview-note" key={font.family}>{font.label} is ready to apply to the selected text layer.</p>)}
      <label className="meme-editor-field">
        <span>Optional image description for the text-only local model</span>
        <textarea value={imageContext} onChange={(event) => setImageContext(event.target.value)} maxLength={500} placeholder="Describe the visible scene; image pixels stay local and are not passed to WebLLM." />
      </label>
      <button className="meme-editor-secondary" type="button" onClick={() => void suggestLocalCaptions()} disabled={isSuggesting}>
        {isSuggesting ? "Loading local model…" : "Suggest captions with local WebLLM"}
      </button>
      {llmProgress && <p className="meme-editor-preview-note" role="status">{llmProgress}</p>}
      {captionSuggestions.length > 0 && (
        <div className="meme-developer-template-list" aria-label="Local caption suggestions">
          {captionSuggestions.map((caption) => (
            <button type="button" key={caption} disabled={!canApplyCaption} onClick={() => onApplyCaption(caption)}>{caption}</button>
          ))}
        </div>
      )}
      <details onToggle={(event) => {
        setPerformanceOpenState(event.currentTarget.open);
      }}>
        <summary>Performance drawer</summary>
        <p>Animation-frame estimate: {performance.fps ?? "measuring"} FPS</p>
        <p>JavaScript heap: {performance.memoryMb === null ? "not exposed by this browser" : `${performance.memoryMb} MB`}</p>
        <p>Average recent provider latency: {recentApiLatency === null ? "no API samples" : `${recentApiLatency} ms`}</p>
      </details>
      {feedback && <p className="meme-editor-copy-feedback" role="status">{feedback}</p>}
    </details>
  );
}
