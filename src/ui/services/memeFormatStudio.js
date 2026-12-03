import * as gifencModule from "gifenc";

const gifenc = gifencModule.GIFEncoder ? gifencModule : gifencModule.default;
const { GIFEncoder, applyPalette, quantize } = gifenc;

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;
const MAX_TEMPLATE_JSON_BYTES = 12 * 1024 * 1024;
const MAX_ANCHORS = 12;

export const MEME_FORMATS = [
  { id: "social", label: "Fake social post" },
  { id: "demotivational", label: "Demotivational poster" },
  { id: "tier", label: "Interactive tier list" },
  { id: "alignment", label: "Alignment chart" },
  { id: "two-choice", label: "Two-choice split · Drake-style" },
  { id: "brain", label: "Expanding brain panels" },
  { id: "news", label: "Breaking-news lower third" },
  { id: "rpg", label: "RPG dialogue box" },
  { id: "music", label: "Now-playing card" },
  { id: "sign", label: "Hazard or street sign" },
  { id: "blank", label: "Blank template studio" },
];

const FORMAT_DIMENSIONS = {
  social: [1200, 760],
  demotivational: [1000, 1200],
  tier: [1200, 900],
  alignment: [1200, 1200],
  "two-choice": [1000, 1200],
  brain: [900, 1400],
  news: [1200, 675],
  rpg: [1200, 675],
  music: [1000, 1000],
  sign: [1000, 1000],
  blank: [1200, 900],
};

const TIER_ROWS = [
  { id: "S", color: "#ff7d73" },
  { id: "A", color: "#ffb46f" },
  { id: "B", color: "#ffe083" },
  { id: "C", color: "#a8dd8e" },
  { id: "D", color: "#8cc9eb" },
  { id: "F", color: "#b1a1e8" },
];

const ALIGNMENT_ROWS = ["Lawful", "Neutral", "Chaotic"];
const ALIGNMENT_COLUMNS = ["Good", "Neutral", "Evil"];

function boundedText(value, fallback = "", maxLength = 1000) {
  return String(value ?? fallback).trim().slice(0, maxLength);
}

function clamp(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(minimum, number)) : fallback;
}

export function normalizeBlankTemplateAnchors(anchors) {
  if (!Array.isArray(anchors) || anchors.length > MAX_ANCHORS) {
    throw new Error(`A blank template supports up to ${MAX_ANCHORS} text anchors.`);
  }
  return anchors.map((anchor, index) => {
    if (!anchor || typeof anchor !== "object" || Array.isArray(anchor)) {
      throw new Error(`Text anchor ${index + 1} must be an object.`);
    }
    return {
      id: boundedText(anchor.id, "", 80) || `anchor-${index + 1}`,
      label: boundedText(anchor.label, `Text ${index + 1}`, 60) || `Text ${index + 1}`,
      text: boundedText(anchor.text, "", 500),
      x: clamp(anchor.x, 0, 1, 0.5),
      y: clamp(anchor.y, 0, 1, 0.5),
      width: clamp(anchor.width, 0.05, 1, 0.6),
      height: clamp(anchor.height, 0.03, 1, 0.14),
    };
  });
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return globalThis.btoa(binary);
}

export async function createBlankTemplateFile(imageBlob, anchors, title = "Blank template") {
  if (!(imageBlob instanceof Blob) ||
    !["image/png", "image/jpeg", "image/webp"].includes(imageBlob.type) ||
    !imageBlob.size || imageBlob.size > MAX_IMAGE_BYTES) {
    throw new Error("Blank templates require a PNG, JPEG, or WebP image up to 8 MB.");
  }
  const definition = {
    format: "miimes-blank-template",
    version: 1,
    title: boundedText(title, "Blank template", 120) || "Blank template",
    image: `data:${imageBlob.type};base64,${bytesToBase64(new Uint8Array(await imageBlob.arrayBuffer()))}`,
    anchors: normalizeBlankTemplateAnchors(anchors),
  };
  const file = new Blob([JSON.stringify(definition, null, 2)], { type: "application/json" });
  if (file.size > MAX_TEMPLATE_JSON_BYTES) throw new Error("The blank-template JSON exceeds 12 MB.");
  return file;
}

export async function readBlankTemplateFile(file) {
  if (!(file instanceof Blob) || file.size > MAX_TEMPLATE_JSON_BYTES) {
    throw new Error("Choose a blank-template JSON file up to 12 MB.");
  }
  let definition;
  try {
    definition = JSON.parse(await file.text());
  } catch (cause) {
    throw new Error(`The blank-template JSON is invalid. ${cause instanceof Error ? cause.message : ""}`);
  }
  if (definition?.format !== "miimes-blank-template" || definition.version !== 1) {
    throw new Error("This is not a supported MiiMes blank-template file.");
  }
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
    String(definition.image ?? ""),
  );
  if (!match) throw new Error("The template must contain an embedded PNG, JPEG, or WebP image.");
  let imageBytes;
  try {
    const binary = globalThis.atob(match[2]);
    if (binary.length > MAX_IMAGE_BYTES) throw new Error("The embedded image exceeds 8 MB.");
    imageBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch (cause) {
    throw new Error(`The embedded template image is invalid. ${cause instanceof Error ? cause.message : ""}`);
  }
  const anchors = normalizeBlankTemplateAnchors(definition.anchors ?? []);
  return {
    title: boundedText(definition.title, "Blank template", 120),
    imageBlob: new Blob([imageBytes], { type: match[1] }),
    anchors,
  };
}

function createCanvas(width, height) {
  const canvas = globalThis.document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not create a meme-format canvas.");
  return { canvas, context };
}

async function decodeImage(blob) {
  if (!(blob instanceof Blob) || !blob.type.startsWith("image/")) return null;
  if (blob.size > MAX_IMAGE_BYTES * 3) throw new Error("An image used by this format exceeds 24 MB.");
  if (typeof globalThis.createImageBitmap === "function") {
    const image = await globalThis.createImageBitmap(blob);
    if (image.width * image.height > MAX_IMAGE_PIXELS) {
      image.close?.();
      throw new Error("An image used by this format exceeds the 40-megapixel processing limit.");
    }
    return image;
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new globalThis.Image();
    image.src = url;
    await image.decode();
    if (image.naturalWidth * image.naturalHeight > MAX_IMAGE_PIXELS) {
      throw new Error("An image used by this format exceeds the 40-megapixel processing limit.");
    }
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function disposeImage(image) {
  image?.close?.();
}

function drawCover(context, image, x, y, width, height) {
  if (!image) return;
  const sourceWidth = image.width || image.naturalWidth;
  const sourceHeight = image.height || image.naturalHeight;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function drawContain(context, image, x, y, width, height) {
  if (!image) return;
  const sourceWidth = image.width || image.naturalWidth;
  const sourceHeight = image.height || image.naturalHeight;
  const scale = Math.min(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
}

function roundedRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function wrapText(context, value, maxWidth, maxLines = 8) {
  const result = [];
  for (const paragraph of boundedText(value, "", 2000).split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && context.measureText(candidate).width > maxWidth) {
        result.push(line);
        line = word;
      } else {
        line = candidate;
      }
      if (result.length >= maxLines) break;
    }
    if (line && result.length < maxLines) result.push(line);
    if (result.length >= maxLines) break;
  }
  return result;
}

function drawWrappedText(context, value, x, y, width, {
  fontSize = 42,
  color = "#171718",
  fontFamily = "Arial, sans-serif",
  fontStyle = "normal",
  weight = 600,
  align = "left",
  maxLines = 8,
  lineHeight = 1.25,
} = {}) {
  context.save();
  context.fillStyle = color;
  context.font = `${fontStyle} ${weight} ${fontSize}px ${fontFamily}`;
  context.textAlign = align;
  context.textBaseline = "top";
  const lines = wrapText(context, value, width, maxLines);
  const startX = align === "center" ? x + width / 2 : align === "right" ? x + width : x;
  lines.forEach((line, index) => context.fillText(line, startX, y + index * fontSize * lineHeight, width));
  context.restore();
  return lines.length * fontSize * lineHeight;
}

function drawAvatar(context, image, initial, x, y, size, background = "#6b5cff") {
  context.save();
  context.beginPath();
  context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  context.clip();
  context.fillStyle = background;
  context.fillRect(x, y, size, size);
  if (image) drawCover(context, image, x, y, size, size);
  else {
    context.fillStyle = "#fff";
    context.font = `700 ${size * 0.48}px Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(boundedText(initial, "M", 2).toLocaleUpperCase(), x + size / 2, y + size / 2);
  }
  context.restore();
}

function drawSocialPost(context, options, avatar) {
  const palette = {
    x: { accent: "#111827", label: "Post" },
    reddit: { accent: "#ff4500", label: "r/" },
    discord: { accent: "#5865f2", label: "Discord message" },
    slack: { accent: "#611f69", label: "Slack DM" },
  }[options.platform] ?? { accent: "#111827", label: "Post" };
  context.fillStyle = "#f3f5f8";
  context.fillRect(0, 0, 1200, 760);
  roundedRect(context, 70, 55, 1060, 650, 22);
  context.fillStyle = "#fff";
  context.fill();
  drawAvatar(context, avatar, options.avatarInitial, 115, 105, 88, palette.accent);
  drawWrappedText(context, options.username || "Your display name", 230, 108, 700, {
    fontSize: 36, weight: 700,
  });
  drawWrappedText(context, `${options.handle || "@yourhandle"} · ${options.timestamp || "now"}`, 230, 156, 850, {
    fontSize: 24, color: "#707780", weight: 400,
  });
  context.fillStyle = palette.accent;
  context.font = "700 24px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText(palette.label, 1060, 112);
  if (options.platform === "reddit") {
    const [postTitle, ...bodyLines] = boundedText(options.message, "Write your post here…", 700).split(/\r?\n/);
    drawWrappedText(context, postTitle, 115, 235, 970, { fontSize: 37, weight: 700, maxLines: 2 });
    drawWrappedText(context, bodyLines.join(" ") || "Original post text goes here.", 115, 320, 970, {
      fontSize: 28, weight: 400, maxLines: 3, lineHeight: 1.3,
    });
    context.fillStyle = "#737a84";
    context.font = "600 21px Arial, sans-serif";
    context.textAlign = "left";
    context.fillText("COMMENTS", 115, 430);
    const comments = boundedText(options.replyText, "", 700).split(/\r?\n/).filter(Boolean).slice(0, 3);
    comments.forEach((comment, index) => {
      const y = 465 + index * 54;
      context.fillStyle = "#b8bec7";
      context.fillRect(125, y, 4, 42);
      drawWrappedText(context, comment, 145, y + 2, 925, {
        fontSize: 22, color: "#353b44", weight: 400, maxLines: 2,
      });
    });
  } else if (options.platform === "discord" || options.platform === "slack") {
    const messages = [options.message, ...boundedText(options.replyText, "", 700).split(/\r?\n/)]
      .map((message) => boundedText(message, "", 700))
      .filter(Boolean)
      .slice(0, 5);
    messages.forEach((message, index) => {
      const y = 235 + index * 77;
      drawAvatar(context, avatar, options.avatarInitial, 118, y, 48, palette.accent);
      drawWrappedText(context, options.username || "Your display name", 185, y + 1, 770, {
        fontSize: 21, weight: 700, maxLines: 1,
      });
      context.fillStyle = "#7a7f88";
      context.font = "18px Arial, sans-serif";
      context.textAlign = "right";
      context.fillText(options.timestamp || "now", 1075, y + 16);
      drawWrappedText(context, message, 185, y + 28, 870, {
        fontSize: 22, weight: 400, maxLines: 2,
      });
    });
  } else {
    drawWrappedText(context, options.message || "Write your post here…", 115, 245, 970, {
      fontSize: 42, weight: 400, maxLines: 8, lineHeight: 1.35,
    });
  }
  context.strokeStyle = "#e7e9ed";
  context.beginPath();
  context.moveTo(115, 620);
  context.lineTo(1085, 620);
  context.stroke();
  context.fillStyle = "#737a84";
  context.font = "24px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText("♡  Like       ◯  Reply       ↗  Share", 130, 658);
}

function drawDemotivational(context, options, source) {
  context.fillStyle = "#050505";
  context.fillRect(0, 0, 1000, 1200);
  context.fillStyle = "#e9e9e9";
  context.fillRect(70, 62, 860, 850);
  context.fillStyle = "#111";
  context.fillRect(94, 86, 812, 802);
  if (source) drawContain(context, source, 110, 102, 780, 770);
  else {
    context.fillStyle = "#262626";
    context.fillRect(110, 102, 780, 770);
    drawWrappedText(context, "Add an image in the editor", 190, 440, 620, {
      fontSize: 44, color: "#d8d8d8", align: "center",
    });
  }
  drawWrappedText(context, options.title || "MOTIVATION", 90, 930, 820, {
    fontSize: 60, color: "#df1d1d", fontFamily: "Georgia, serif", weight: 700, align: "center", maxLines: 2,
  });
  drawWrappedText(context, options.subtitle || "A subtitle for the moment.", 105, 1018, 790, {
    fontSize: 32, color: "#f0f0f0", fontFamily: "Georgia, serif", fontStyle: "italic", weight: 400, align: "center", maxLines: 3,
  });
}

function drawTierList(context, entries) {
  context.fillStyle = "#17181d";
  context.fillRect(0, 0, 1200, 900);
  context.fillStyle = "#fff";
  context.font = "700 45px Arial, sans-serif";
  context.textAlign = "center";
  context.fillText("TIER LIST", 600, 58);
  TIER_ROWS.forEach((tier, index) => {
    const y = 95 + index * 124;
    context.fillStyle = tier.color;
    context.fillRect(40, y, 1120, 112);
    context.fillStyle = "#1c1c20";
    context.font = "700 52px Arial, sans-serif";
    context.fillText(tier.id, 100, y + 71);
    context.fillStyle = "#fff";
    context.font = "600 30px Arial, sans-serif";
    const items = entries.filter((entry) => entry.tier === tier.id).slice(0, 10);
    items.forEach((entry, itemIndex) => {
      const row = Math.floor(itemIndex / 5);
      const column = itemIndex % 5;
      context.fillText(entry.text.slice(0, 18), 205 + column * 185, y + 44 + row * 38, 175);
    });
  });
}

function drawAlignmentChart(context, items) {
  context.fillStyle = "#f5f2ec";
  context.fillRect(0, 0, 1200, 1200);
  context.fillStyle = "#222";
  context.font = "700 38px Arial, sans-serif";
  context.textAlign = "center";
  ALIGNMENT_COLUMNS.forEach((label, index) => context.fillText(label, 365 + index * 270, 98));
  ALIGNMENT_ROWS.forEach((row, rowIndex) => {
    const y = 150 + rowIndex * 330;
    context.fillStyle = "#30333b";
    context.font = "700 26px Arial, sans-serif";
    context.textAlign = "right";
    context.fillText(row, 175, y + 168);
    ALIGNMENT_COLUMNS.forEach((_column, columnIndex) => {
      const x = 205 + columnIndex * 270;
      const item = items[rowIndex * 3 + columnIndex] ?? "";
      context.fillStyle = ["#d9efdf", "#e7e7e7", "#f0dddd"][columnIndex];
      context.fillRect(x, y, 255, 305);
      context.strokeStyle = "#353942";
      context.lineWidth = 3;
      context.strokeRect(x, y, 255, 305);
      drawWrappedText(context, item || "＋", x + 20, y + 118, 215, {
        fontSize: 35, align: "center", weight: item ? 600 : 400, maxLines: 5,
      });
    });
  });
}

function drawTwoChoice(context, options) {
  context.fillStyle = "#f5f5f5";
  context.fillRect(0, 0, 1000, 1200);
  const panels = [
    { y: 30, color: "#ececec", icon: "🙅", text: options.firstChoice, tilt: -1 },
    { y: 615, color: "#fff3c9", icon: "✅", text: options.secondChoice, tilt: 1 },
  ];
  panels.forEach((panel) => {
    context.fillStyle = panel.color;
    context.fillRect(30, panel.y, 940, 555);
    context.fillStyle = "#282828";
    context.font = "700 220px Arial, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(panel.icon, 290, panel.y + 280);
    context.save();
    context.translate(680, panel.y + 280);
    context.rotate(panel.tilt * 0.04);
    drawWrappedText(context, panel.text || "Add a phrase", -210, -95, 430, {
      fontSize: 42, align: "center", weight: 700, maxLines: 4,
    });
    context.restore();
  });
}

function drawBrainPanels(context, rows) {
  context.fillStyle = "#0e1020";
  context.fillRect(0, 0, 900, 1400);
  const rowHeight = 1320 / rows.length;
  rows.forEach((row, index) => {
    const y = 40 + index * rowHeight;
    const gradient = context.createLinearGradient(0, y, 900, y + rowHeight);
    gradient.addColorStop(0, `hsl(${205 + index * 34} 72% 20%)`);
    gradient.addColorStop(1, `hsl(${275 + index * 19} 78% 38%)`);
    context.fillStyle = gradient;
    context.fillRect(35, y, 830, rowHeight - 12);
    context.font = `${Math.min(92, rowHeight * 0.66)}px Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("🧠", 155, y + rowHeight / 2);
    drawWrappedText(context, row || `Progression ${index + 1}`, 280, y + rowHeight * 0.26, 535, {
      fontSize: Math.min(37, rowHeight * 0.26), color: "#fff", maxLines: 2, weight: 700,
    });
  });
}

function drawNewsLowerThird(context, options, source) {
  context.fillStyle = "#182434";
  context.fillRect(0, 0, 1200, 675);
  if (source) drawCover(context, source, 0, 0, 1200, 520);
  else {
    const gradient = context.createLinearGradient(0, 0, 1200, 520);
    gradient.addColorStop(0, "#253e5c");
    gradient.addColorStop(1, "#101820");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 1200, 520);
  }
  context.fillStyle = "#cf2429";
  context.fillRect(45, 445, 220, 64);
  context.fillStyle = "#fff";
  context.font = "700 32px Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(options.newsLabel || "BREAKING", 155, 477);
  context.fillStyle = "#092c54";
  context.fillRect(45, 500, 1110, 105);
  drawWrappedText(context, options.headline || "Your headline goes here", 75, 520, 1050, {
    fontSize: 38, color: "#fff", weight: 700, maxLines: 2,
  });
  context.fillStyle = "#d8e2eb";
  context.fillRect(45, 605, 1110, 54);
  if (options.renderTicker === false) return;
  context.fillStyle = "#14283d";
  context.font = "600 24px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(options.ticker || "Add ticker copy · Local meme generator ·", 65, 640, 1070);
}

function drawRpgDialogue(context, options, source, avatar) {
  context.fillStyle = "#201e3c";
  context.fillRect(0, 0, 1200, 675);
  if (source) drawCover(context, source, 0, 0, 1200, 675);
  else {
    const gradient = context.createLinearGradient(0, 0, 1200, 675);
    gradient.addColorStop(0, "#38315e");
    gradient.addColorStop(1, "#15182e");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 1200, 675);
  }
  roundedRect(context, 52, 420, 1096, 215, 20);
  context.fillStyle = "#141528";
  context.fill();
  context.strokeStyle = "#e7d49a";
  context.lineWidth = 5;
  context.stroke();
  drawAvatar(context, avatar, options.avatarInitial, 83, 449, 112, "#7153b4");
  context.fillStyle = "#ffe68d";
  context.font = "700 34px Georgia, serif";
  context.textAlign = "left";
  context.fillText(options.characterName || "Mysterious Stranger", 225, 478);
  if (options.renderDialogue === false) return;
  drawWrappedText(context, options.dialogue || "A new quest begins…", 225, 520, 870, {
    fontSize: 31, color: "#fff", fontFamily: "Georgia, serif", weight: 400, maxLines: 3,
  });
}

function drawMusicCard(context, options, artwork) {
  const gradient = context.createLinearGradient(0, 0, 1000, 1000);
  gradient.addColorStop(0, "#7153bd");
  gradient.addColorStop(1, "#102e35");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1000, 1000);
  context.fillStyle = "#ffffff22";
  context.fillRect(0, 0, 1000, 1000);
  context.fillStyle = "#fff";
  context.font = "600 25px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(`NOW PLAYING · ${options.musicPlatform || "Spotify"}`, 80, 68);
  context.fillStyle = "#0c0c0d";
  context.fillRect(120, 115, 760, 550);
  if (artwork) drawCover(context, artwork, 120, 115, 760, 550);
  else {
    context.fillStyle = "#3e354f";
    context.fillRect(120, 115, 760, 550);
    context.fillStyle = "#fff";
    context.font = "160px Arial, sans-serif";
    context.textAlign = "center";
    context.fillText("♪", 500, 420);
  }
  drawWrappedText(context, options.track || "A suspiciously specific song", 120, 710, 760, {
    fontSize: 45, color: "#fff", weight: 700, maxLines: 2,
  });
  drawWrappedText(context, options.artist || "Definitely a real artist", 120, 820, 760, {
    fontSize: 30, color: "#e5e5e5", weight: 400, maxLines: 2,
  });
  context.fillStyle = "#ffffff88";
  context.fillRect(120, 920, 760, 8);
  context.fillStyle = "#fff";
  context.fillRect(120, 920, 310, 8);
}

function drawSign(context, options) {
  context.fillStyle = "#f2f0eb";
  context.fillRect(0, 0, 1000, 1000);
  const isStreet = options.signShape === "street";
  if (isStreet) {
    roundedRect(context, 95, 285, 810, 360, 28);
    context.fillStyle = "#176b43";
    context.fill();
    context.lineWidth = 18;
    context.strokeStyle = "#fff";
    context.stroke();
    drawWrappedText(context, options.signText || "YOUR TEXT", 155, 385, 690, {
      fontSize: 74, color: "#fff", weight: 800, align: "center", maxLines: 3,
    });
    return;
  }
  context.beginPath();
  context.moveTo(500, 72);
  context.lineTo(922, 825);
  context.lineTo(78, 825);
  context.closePath();
  context.fillStyle = "#f3c539";
  context.fill();
  context.strokeStyle = "#171717";
  context.lineWidth = 38;
  context.stroke();
  context.fillStyle = "#171717";
  context.font = "700 250px Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("!", 500, 390);
  drawWrappedText(context, options.signText || "CAUTION", 190, 615, 620, {
    fontSize: 54, color: "#171717", weight: 800, align: "center", maxLines: 3,
  });
}

function drawBlankTemplate(context, template, anchors) {
  if (!template) {
    context.fillStyle = "#e9e6e2";
    context.fillRect(0, 0, context.canvas.width, context.canvas.height);
    drawWrappedText(context, "Upload a blank template image", 100, context.canvas.height / 2 - 30, context.canvas.width - 200, {
      fontSize: 38, align: "center",
    });
    return;
  }
  drawCover(context, template, 0, 0, context.canvas.width, context.canvas.height);
  anchors.forEach((anchor) => {
    if (!anchor.text) return;
    const width = anchor.width * context.canvas.width;
    const height = anchor.height * context.canvas.height;
    const x = anchor.x * context.canvas.width - width / 2;
    const y = anchor.y * context.canvas.height - height / 2;
    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    const fontSize = Math.max(12, Math.min(96, height * 0.55));
    context.font = `900 ${fontSize}px Impact, "Arial Black", sans-serif`;
    context.lineJoin = "round";
    context.strokeStyle = "#000";
    context.lineWidth = Math.max(3, fontSize * 0.1);
    const lines = wrapText(context, anchor.text, width * 0.92, 4);
    lines.forEach((line, index) => {
      const lineY = y + height / 2 + (index - (lines.length - 1) / 2) * fontSize * 1.1;
      context.strokeText(line, x + width / 2, lineY, width * 0.92);
      context.fillStyle = "#fff";
      context.fillText(line, x + width / 2, lineY, width * 0.92);
    });
    context.restore();
  });
}

function createCanvasBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob?.size) reject(new Error("The meme format image could not be encoded."));
      else resolve(blob);
    }, "image/png");
  });
}

export async function renderMemeFormat(format, options = {}, assets = {}) {
  if (!Object.hasOwn(FORMAT_DIMENSIONS, format)) throw new Error("Choose a supported meme format.");
  const images = {};
  try {
    for (const [key, blob] of Object.entries(assets)) {
      if (blob instanceof Blob && blob.type.startsWith("image/")) images[key] = await decodeImage(blob);
    }
    let [width, height] = FORMAT_DIMENSIONS[format];
    if (format === "blank" && images.template) {
      const scale = Math.min(1, 1600 / Math.max(images.template.width, images.template.height));
      width = Math.max(1, Math.round(images.template.width * scale));
      height = Math.max(1, Math.round(images.template.height * scale));
    }
    const { canvas, context } = createCanvas(width, height);
    switch (format) {
      case "social":
        drawSocialPost(context, options, images.avatar);
        break;
      case "demotivational":
        drawDemotivational(context, options, images.source);
        break;
      case "tier":
        drawTierList(context, Array.isArray(options.tierEntries)
          ? options.tierEntries
            .filter((entry) => entry && typeof entry === "object" && TIER_ROWS.some(({ id }) => id === entry.tier))
            .map((entry) => ({ ...entry, text: boundedText(entry.text, "", 80) }))
          : []);
        break;
      case "alignment":
        drawAlignmentChart(context, Array.isArray(options.alignmentItems) ? options.alignmentItems : []);
        break;
      case "two-choice":
        drawTwoChoice(context, options);
        break;
      case "brain": {
        const rows = Array.isArray(options.brainRows)
          ? options.brainRows.map((row) => boundedText(row, "", 100)).slice(0, 6)
          : [];
        drawBrainPanels(context, rows.length >= 2 ? rows : ["Basic idea", "Better idea", "Galaxy-brain idea"]);
        break;
      }
      case "news":
        drawNewsLowerThird(context, options, images.source);
        break;
      case "rpg":
        drawRpgDialogue(context, options, images.source, images.avatar);
        break;
      case "music":
        drawMusicCard(context, options, images.artwork);
        break;
      case "sign":
        drawSign(context, options);
        break;
      case "blank":
        drawBlankTemplate(context, images.template, normalizeBlankTemplateAnchors(options.anchors ?? []));
        break;
      default:
        throw new Error("Choose a supported meme format.");
    }
    return await createCanvasBlob(canvas);
  } finally {
    Object.values(images).forEach(disposeImage);
  }
}

async function encodeAnimatedTemplate(baseBlob, frameCount, drawFrame) {
  const image = await decodeImage(baseBlob);
  if (!image) throw new Error("The animation background could not be decoded.");
  try {
    const width = image.width || image.naturalWidth;
    const height = image.height || image.naturalHeight;
    const { canvas, context } = createCanvas(width, height);
    const encoder = GIFEncoder();
    for (let index = 0; index < frameCount; index += 1) {
      context.clearRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      drawFrame(context, index / (frameCount - 1), index);
      const pixels = context.getImageData(0, 0, width, height).data;
      const palette = quantize(pixels, 256);
      encoder.writeFrame(applyPalette(pixels, palette), width, height, {
        palette,
        delay: index === frameCount - 1 ? 1200 : 90,
        dispose: 1,
        ...(index === 0 ? { repeat: 0 } : {}),
      });
    }
    encoder.finish();
    return new Blob([encoder.bytes()], { type: "image/gif" });
  } finally {
    disposeImage(image);
  }
}

export async function renderRpgTypewriterGif(backgroundBlob, dialogue) {
  const characters = Array.from(boundedText(dialogue, "A new quest begins…", 240));
  if (!characters.length) throw new Error("Add dialogue text before generating the RPG box.");
  const frameCount = Math.min(24, Math.max(8, characters.length));
  return encodeAnimatedTemplate(backgroundBlob, frameCount, (context, progress) => {
    const count = Math.ceil(characters.length * progress);
    drawWrappedText(context, characters.slice(0, count).join(""), 225, 520, 870, {
      fontSize: 31, color: "#fff", fontFamily: "Georgia, serif", weight: 400, maxLines: 3,
    });
  });
}

export async function renderNewsTickerGif(backgroundBlob, ticker) {
  const line = boundedText(ticker, "Breaking news · Local meme generator ·", 180);
  if (!line) throw new Error("Add ticker text before generating the scrolling banner.");
  const frameCount = 32;
  return encodeAnimatedTemplate(backgroundBlob, frameCount, (context, progress) => {
    const left = 65;
    const width = 1070;
    context.save();
    context.beginPath();
    context.rect(left, 605, width, 54);
    context.clip();
    context.fillStyle = "#14283d";
    context.font = "600 24px Arial, sans-serif";
    context.textAlign = "left";
    context.textBaseline = "middle";
    const textWidth = context.measureText(line).width;
    const cycle = textWidth + 32;
    const x = left + width - progress * cycle * ((frameCount - 1) / frameCount);
    const repeats = Math.ceil(width / cycle) + 2;
    for (let copy = -repeats; copy <= repeats; copy += 1) {
      context.fillText(line, x + copy * cycle, 632, textWidth);
    }
    context.restore();
  });
}

export function getMemeFormatDimensions(format) {
  if (!Object.hasOwn(FORMAT_DIMENSIONS, format)) return null;
  const dimensions = FORMAT_DIMENSIONS[format];
  return { width: dimensions[0], height: dimensions[1] };
}

export const MEME_FORMAT_TIER_ROWS = TIER_ROWS;
export const MEME_FORMAT_ALIGNMENT_ROWS = ALIGNMENT_ROWS;
export const MEME_FORMAT_ALIGNMENT_COLUMNS = ALIGNMENT_COLUMNS;
