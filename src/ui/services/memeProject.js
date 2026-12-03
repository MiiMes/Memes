const MAX_PROJECT_BYTES = 30 * 1024 * 1024;
const MAX_IMAGE_LAYER_BYTES = 3 * 1024 * 1024;
const MAX_IMAGE_LAYER_DATA = 8 * 1024 * 1024 + 1024;
const SUPPORTED_MEDIA_TYPES = new Set([
  "image/gif", "image/jpeg", "image/png", "image/webp",
  "video/mp4", "video/webm", "video/ogg", "video/quicktime",
]);

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error ?? new Error("The project image could not be read."));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl) {
  const match = /^data:(image\/(?:gif|jpeg|png|webp)|video\/(?:mp4|webm|ogg|quicktime)|audio\/(?:mpeg|ogg|wav|webm|mp4|aac|x-wav));base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(dataUrl);
  if (!match || !SUPPORTED_MEDIA_TYPES.has(match[1])) {
    throw new Error("The project does not contain supported media.");
  }
  const binary = atob(match[2].replace(/\s/g, ""));
  if (binary.length > MAX_PROJECT_BYTES) throw new Error("The project image is too large to import.");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: match[1] });
}

function boundedNumber(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function normalizeSettings(settings) {
  if (settings.textLayers.length > 40 || settings.strokes.length > 100) {
    throw new Error("The project contains too many editor layers.");
  }
  let totalImageData = 0;
  let imageLayerCount = 0;
  const textLayers = settings.textLayers.map((layer) => {
    if (!layer || typeof layer.id !== "string" || typeof layer.text !== "string") {
      throw new Error("The project contains an invalid text layer.");
    }
    let imageDataUrl;
    if (layer.kind === "image") {
      imageLayerCount += 1;
      imageDataUrl = layer.imageDataUrl;
      const match = typeof imageDataUrl === "string"
        ? /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(imageDataUrl)
        : null;
      const imageBytes = match ? Math.ceil(match[2].length * 0.75) : 0;
      totalImageData += imageDataUrl?.length ?? 0;
      if (!match || imageBytes > MAX_IMAGE_LAYER_BYTES ||
        totalImageData > MAX_IMAGE_LAYER_DATA || imageLayerCount > 12) {
        throw new Error("The project contains an invalid or oversized image sticker layer.");
      }
    }
    const keyframes = Array.isArray(layer.keyframes)
      ? layer.keyframes.slice(0, 60).map((keyframe) => ({
          timeMs: boundedNumber(keyframe?.timeMs, 0, 0, 3_600_000),
          x: boundedNumber(keyframe?.x, 0.5, 0, 1),
          y: boundedNumber(keyframe?.y, 0.5, 0, 1),
        }))
      : [];
    return {
      ...layer,
      id: layer.id.slice(0, 100),
      text: layer.text.slice(0, 500),
      ...(Number.isFinite(Number(layer.x)) ? { x: boundedNumber(layer.x, 0.5, 0, 1) } : {}),
      ...(Number.isFinite(Number(layer.y)) ? { y: boundedNumber(layer.y, 0.5, 0, 1) } : {}),
      rotation: boundedNumber(layer.rotation, 0, -180, 180),
      fontSizePercent: boundedNumber(layer.fontSizePercent, undefined, 0, 30),
      widthPercent: boundedNumber(layer.widthPercent, 0.25, 0.05, 0.8),
      lineSpacing: boundedNumber(layer.lineSpacing, 1.08, 0.8, 2.5),
      animation: ["bounce", "shake", "typewriter"].includes(layer.animation) ? layer.animation : "none",
      animationDurationMs: boundedNumber(layer.animationDurationMs, 900, 200, 5000),
      captionStyle: ["black-pill", "white-pill"].includes(layer.captionStyle)
        ? layer.captionStyle
        : "classic",
      shadowAngle: boundedNumber(layer.shadowAngle, 56, 0, 360),
      shadowDistance: boundedNumber(layer.shadowDistance, 4, 0, 80),
      shadowOpacity: boundedNumber(layer.shadowOpacity, 1, 0, 1),
      glow: Boolean(layer.glow),
      glowColor: /^#[0-9a-f]{6}$/i.test(layer.glowColor) ? layer.glowColor : "#ff765f",
      glowBlur: boundedNumber(layer.glowBlur, 12, 0, 60),
      glowOpacity: boundedNumber(layer.glowOpacity, 0.8, 0, 1),
      textPath: ["straight", "arc", "circle"].includes(layer.textPath) ? layer.textPath : "straight",
      curveAngle: boundedNumber(layer.curveAngle, 110, 25, 180),
      boxEnabled: Boolean(layer.boxEnabled),
      boxWidthPercent: boundedNumber(layer.boxWidthPercent, 0.8, 0.2, 0.96),
      boxHeightPercent: boundedNumber(layer.boxHeightPercent, 0.3, 0.08, 0.8),
      paddingPercent: boundedNumber(layer.paddingPercent, 0.06, 0, 0.3),
      verticalAlign: ["top", "middle", "bottom"].includes(layer.verticalAlign) ? layer.verticalAlign : "middle",
      boxColor: /^#[0-9a-f]{6}$/i.test(layer.boxColor) ? layer.boxColor : "#000000",
      boxOpacity: boundedNumber(layer.boxOpacity, 0.15, 0, 1),
      boxRadius: boundedNumber(layer.boxRadius, 0.18, 0, 0.5),
      gradient: Boolean(layer.gradient),
      gradientColor: /^#[0-9a-f]{6}$/i.test(layer.gradientColor) ? layer.gradientColor : "#ff765f",
      gradientType: layer.gradientType === "radial" ? "radial" : "linear",
      skewX: boundedNumber(layer.skewX, 0, -0.5, 0.5),
      skewY: boundedNumber(layer.skewY, 0, -0.5, 0.5),
      opacity: boundedNumber(layer.opacity, 1, 0, 1),
      blendMode: ["source-over", "multiply", "screen", "overlay", "difference"].includes(layer.blendMode)
        ? layer.blendMode
        : "source-over",
      isWatermark: Boolean(layer.isWatermark),
      ...(imageDataUrl ? { imageDataUrl } : {}),
      shadow: Boolean(layer.shadow),
      shadowColor: /^#[0-9a-f]{6}$/i.test(layer.shadowColor) ? layer.shadowColor : "#000000",
      shadowBlur: boundedNumber(layer.shadowBlur, 6, 0, 40),
      shadowOffsetX: boundedNumber(layer.shadowOffsetX, 2, -40, 40),
      shadowOffsetY: boundedNumber(layer.shadowOffsetY, 3, -40, 40),
      startMs: boundedNumber(layer.startMs, 0, 0, 3_600_000),
      endMs: boundedNumber(layer.endMs, 3_600_000, 0, 3_600_000),
      ...(keyframes.length ? { keyframes } : {}),
    };
  });
  const strokes = settings.strokes.map((stroke) => {
    if (
      !stroke ||
      typeof stroke.color !== "string" ||
      !Array.isArray(stroke.points) ||
      !stroke.points.length ||
      stroke.points.length > 5000
    ) {
      throw new Error("The project contains an invalid drawing layer.");
    }
    return {
      ...stroke,
      color: /^#[0-9a-f]{6}$/i.test(stroke.color) ? stroke.color : "#ff765f",
      widthPercent: boundedNumber(stroke.widthPercent, 0.006, 0.001, 0.05),
      points: stroke.points.map((point) => ({
        x: boundedNumber(point?.x, 0.5, 0, 1),
        y: boundedNumber(point?.y, 0.5, 0, 1),
      })),
    };
  });
  const transform = settings.transform && typeof settings.transform === "object"
    ? {
        zoom: boundedNumber(settings.transform.zoom, 1, 1, 2),
        brightness: boundedNumber(settings.transform.brightness, 100, 50, 150),
        contrast: boundedNumber(settings.transform.contrast, 100, 50, 150),
        flipX: Boolean(settings.transform.flipX),
      }
    : { zoom: 1, brightness: 100, contrast: 100, flipX: false };
  const timeline = settings.timeline && typeof settings.timeline === "object"
    ? {
        startMs: boundedNumber(settings.timeline.startMs, 0, 0, 3_600_000),
        endMs: boundedNumber(settings.timeline.endMs, 0, 0, 3_600_000),
        speed: boundedNumber(settings.timeline.speed, 1, 0.25, 4),
        reverse: Boolean(settings.timeline.reverse),
      }
    : { startMs: 0, endMs: 0, speed: 1, reverse: false };
  return {
    ...settings,
    textLayers,
    strokes,
    fontSizePercent: boundedNumber(settings.fontSizePercent, 8, 5, 24),
    transform,
    effects: {
      pixelate: Boolean(settings.effects?.pixelate),
      contrastBoost: Boolean(settings.effects?.contrastBoost),
      chromaticAberration: Boolean(settings.effects?.chromaticAberration),
      noise: Boolean(settings.effects?.noise),
      chromaKey: Boolean(settings.effects?.chromaKey),
      chromaKeyColor: /^#[0-9a-f]{6}$/i.test(settings.effects?.chromaKeyColor)
        ? settings.effects.chromaKeyColor
        : "#00ff00",
      chromaKeyTolerance: boundedNumber(settings.effects?.chromaKeyTolerance, 90, 0, 255),
    },
    timeline,
    gifOptions: {
      frameOrder: Array.isArray(settings.gifOptions?.frameOrder)
        ? settings.gifOptions.frameOrder.slice(0, 240)
          .filter((index) => Number.isInteger(index) && index >= 0 && index < 120)
        : [],
      loopCount: boundedNumber(settings.gifOptions?.loopCount, 0, 0, 100),
      pingPong: Boolean(settings.gifOptions?.pingPong),
      glitchTransitions: Boolean(settings.gifOptions?.glitchTransitions),
      glitchEvery: boundedNumber(settings.gifOptions?.glitchEvery, 8, 2, 30),
    },
    stitchOrientation: settings.stitchOrientation === "horizontal" ? "horizontal" : "vertical",
    soundEffectLoop: settings.soundEffectLoop !== false,
    includeSourceAudio: Boolean(settings.includeSourceAudio),
    gifColorCount: [128, 192, 256].includes(Number(settings.gifColorCount))
      ? Number(settings.gifColorCount)
      : 256,
    gifDithering: Boolean(settings.gifDithering),
    imageOutputFormat: ["auto", "image/png", "image/jpeg", "image/webp", "image/gif"].includes(settings.imageOutputFormat)
      ? settings.imageOutputFormat
      : "auto",
    imageOutputQuality: boundedNumber(settings.imageOutputQuality, 0.9, 0.5, 1),
    videoOutputFormat: ["webm", "mp4"].includes(settings.videoOutputFormat)
      ? settings.videoOutputFormat
      : "gif",
  };
}

export async function createMemeProject(sourceBlob, settings) {
  if (!(sourceBlob instanceof Blob) || !SUPPORTED_MEDIA_TYPES.has(sourceBlob.type)) {
    throw new Error("Choose supported image, GIF, or video media before exporting a project.");
  }
  if (sourceBlob.size > MAX_PROJECT_BYTES) throw new Error("The project image is too large to export.");
  const { stitchSourceBlob, soundEffectBlob, ...editorSettings } = settings;
  const payload = {
    format: "memes-project",
    version: 1,
    source: {
      type: sourceBlob.type,
      name: sourceBlob.name || "source",
      dataUrl: await blobToDataUrl(sourceBlob),
    },
    settings: normalizeSettings(editorSettings),
    ...(stitchSourceBlob instanceof Blob || soundEffectBlob instanceof Blob
      ? {
          assets: {
            ...(stitchSourceBlob instanceof Blob
              ? { stitchDataUrl: await blobToDataUrl(stitchSourceBlob) }
              : {}),
            ...(soundEffectBlob instanceof Blob
              ? { soundEffectDataUrl: await blobToDataUrl(soundEffectBlob) }
              : {}),
          },
        }
      : {}),
  };
  const project = new Blob([JSON.stringify(payload)], { type: "application/vnd.memes.project+json" });
  if (project.size > MAX_PROJECT_BYTES) {
    throw new Error("The project is too large to export. Reduce source or sticker image sizes.");
  }
  return project;
}

export async function readMemeProject(file) {
  if (!(file instanceof Blob) || file.size > MAX_PROJECT_BYTES) {
    throw new Error("Choose a valid project file under 30 MB.");
  }
  let project;
  try {
    project = JSON.parse(await file.text());
  } catch (cause) {
    throw new Error("The project file is not valid JSON.", { cause });
  }
  if (
    project?.format !== "memes-project" ||
    project.version !== 1 ||
    typeof project.source?.dataUrl !== "string" ||
    !Array.isArray(project.settings?.textLayers) ||
    !Array.isArray(project.settings?.strokes) ||
    project.settings.textLayers.some((layer) => !layer || typeof layer !== "object") ||
    project.settings.strokes.some((stroke) => !stroke || typeof stroke !== "object")
  ) {
    throw new Error("This is not a supported Memes project file.");
  }
  const sourceBlob = dataUrlToBlob(project.source.dataUrl);
  if (sourceBlob.type !== project.source.type) {
    throw new Error("The project image type does not match its data.");
  }
  return {
    sourceBlob,
    sourceName: typeof project.source.name === "string" ? project.source.name : "source",
    settings: normalizeSettings(project.settings),
    stitchSourceBlob: project.assets?.stitchDataUrl
      ? dataUrlToBlob(project.assets.stitchDataUrl)
      : null,
    soundEffectBlob: project.assets?.soundEffectDataUrl
      ? dataUrlToBlob(project.assets.soundEffectDataUrl)
      : null,
  };
}
