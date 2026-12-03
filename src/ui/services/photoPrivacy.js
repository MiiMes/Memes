const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const MAX_PHOTO_PIXELS = 40_000_000;

function canvasToPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob?.size) reject(new Error("The photo could not be re-encoded without metadata."));
      else resolve(blob);
    }, "image/png");
  });
}

export async function stripPhotoMetadata(file) {
  if (!(file instanceof Blob) || file.type !== "image/jpeg") return file;
  if (file.size > MAX_PHOTO_BYTES) throw new Error("JPEG photos must be 20 MB or smaller.");
  if (typeof globalThis.createImageBitmap !== "function") {
    throw new Error("This browser cannot safely re-encode JPEG photos to strip metadata.");
  }
  const bitmap = await globalThis.createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > MAX_PHOTO_PIXELS) {
      throw new Error("This photo exceeds the 40-megapixel browser processing limit.");
    }
    const canvas = globalThis.OffscreenCanvas
      ? new globalThis.OffscreenCanvas(bitmap.width, bitmap.height)
      : globalThis.document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not create a private photo copy.");
    context.drawImage(bitmap, 0, 0);
    const cleanBlob = typeof canvas.convertToBlob === "function"
      ? await canvas.convertToBlob({ type: "image/png" })
      : await canvasToPng(canvas);
    return new File(
      [cleanBlob],
      file.name.replace(/\.jpe?g$/i, "") + ".png",
      { type: "image/png", lastModified: file.lastModified },
    );
  } finally {
    bitmap.close?.();
  }
}
