import QRCode from "qrcode";

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new globalThis.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The output image could not be decoded for QR embedding."));
    image.src = source;
  });
}

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob?.size) reject(new Error("The browser could not encode the QR-marked image."));
      else resolve(blob);
    }, type, quality);
  });
}

export async function embedShareQr(blob, shareUrl, sizePercent = 14) {
  if (!(blob instanceof Blob) || !blob.type.startsWith("image/") || blob.type === "image/svg+xml") {
    throw new Error("QR embedding requires a raster image export.");
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(shareUrl);
  } catch {
    throw new Error("Generate a share link before embedding its QR code.");
  }
  if (parsedUrl.protocol !== "https:") throw new Error("The QR link must use HTTPS.");
  const sourceUrl = URL.createObjectURL(blob);
  try {
    const qrUrl = await QRCode.toDataURL(parsedUrl.href, {
      errorCorrectionLevel: "M",
      margin: 0,
      width: 256,
    });
    const [image, qr] = await Promise.all([loadImage(sourceUrl), loadImage(qrUrl)]);
    const canvas = globalThis.document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot create a QR-marked image.");
    context.drawImage(image, 0, 0);
    const minDimension = Math.min(canvas.width, canvas.height);
    if (minDimension < 72) throw new Error("The image is too small for a readable share QR code.");
    const size = Math.max(48, Math.min(
      Math.round(minDimension * Math.max(8, Math.min(24, sizePercent)) / 100),
      Math.floor((minDimension - 12) / 1.18),
    ));
    const padding = Math.max(4, Math.round(size * 0.09));
    const x = canvas.width - size - padding * 2 - 12;
    const y = canvas.height - size - padding * 2 - 12;
    context.fillStyle = "#fff";
    context.fillRect(x, y, size + padding * 2, size + padding * 2);
    context.drawImage(qr, x + padding, y + padding, size, size);
    const outputType = blob.type === "image/gif" ? "image/png" : blob.type;
    return await canvasBlob(canvas, outputType, 0.94);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}
