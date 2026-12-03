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
  { id: "political-compass", label: "Political compass" },
  { id: "periodic-word", label: "Periodic table word" },
  { id: "monster-card", label: "Pokémon-style monster stat & battle card" },
  { id: "tabletop-card", label: "D&D-inspired spell & item card" },
  { id: "dating-profile", label: "Tinder-style dating profile" },
  { id: "retro-error", label: "Windows 95 / XP error dialog" },
  { id: "game-review", label: "Steam-style game review card" },
  { id: "contribution-graph", label: "Contribution graph painter" },
  { id: "wiki-history", label: "Wikipedia edit history mockup" },
  { id: "code-error", label: "VS Code syntax error screen" },
  { id: "notification", label: "Mobile lockscreen notification" },
  { id: "audio-wrapped", label: "Spotify Wrapped parody card" },
  { id: "speedrun-split", label: "Speedrun split comparison" },
  { id: "property-card", label: "Monopoly-inspired property card" },
  { id: "split-flap", label: "Airport split-flap board" },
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
  "political-compass": [1200, 900],
  "periodic-word": [1200, 850],
  "monster-card": [1200, 800],
  "tabletop-card": [900, 1200],
  "dating-profile": [900, 1200],
  "retro-error": [900, 600],
  "game-review": [1200, 760],
  "contribution-graph": [1200, 430],
  "wiki-history": [1200, 760],
  "code-error": [1200, 800],
  notification: [900, 1200],
  "audio-wrapped": [1000, 1200],
  "speedrun-split": [1200, 800],
  "property-card": [850, 1150],
  "split-flap": [1400, 760],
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
const ELEMENT_SYMBOLS = `H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og`.split(" ");

function boundedText(value, fallback = "", maxLength = 1000) {
  return String(value ?? fallback).trim().slice(0, maxLength);
}

function clamp(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(minimum, number)) : fallback;
}

export function wordToElementTiles(word) {
  const letters = boundedText(word, "", 24).toLocaleUpperCase().replace(/[^A-Z]/g, "");
  const elements = new Map(ELEMENT_SYMBOLS.map((symbol, index) => [
    symbol.toLocaleUpperCase(),
    { symbol, atomicNumber: index + 1, isElement: true },
  ]));
  const best = Array(letters.length + 1);
  best[letters.length] = { tiles: [], customCount: 0 };

  for (let index = letters.length - 1; index >= 0; index -= 1) {
    const candidates = [];
    for (const size of [2, 1]) {
      if (index + size > letters.length) continue;
      const element = elements.get(letters.slice(index, index + size));
      if (!element) continue;
      const next = best[index + size];
      candidates.push({
        tiles: [element, ...next.tiles],
        customCount: next.customCount,
      });
    }
    const next = best[index + 1];
    candidates.push({
      tiles: [{ symbol: letters[index], atomicNumber: null, isElement: false }, ...next.tiles],
      customCount: next.customCount + 1,
    });
    best[index] = candidates.reduce((selected, candidate) =>
      candidate.customCount < selected.customCount ||
      (candidate.customCount === selected.customCount && candidate.tiles.length < selected.tiles.length)
        ? candidate
        : selected,
    );
  }
  return best[0]?.tiles ?? [];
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

function drawPoliticalCompass(context, options) {
  const width = 1200;
  const height = 900;
  const plot = { x: 200, y: 145, width: 900, height: 650 };
  const centerX = plot.x + plot.width / 2;
  const centerY = plot.y + plot.height / 2;
  const economic = clamp(options.compassX, -10, 10, 0);
  const authority = clamp(options.compassY, -10, 10, 0);
  context.fillStyle = "#f4f3ef";
  context.fillRect(0, 0, width, height);
  drawWrappedText(context, options.compassTitle || "POLITICAL COMPASS", 100, 34, 1000, {
    fontSize: 44, align: "center", weight: 800, maxLines: 1,
  });
  context.fillStyle = "#f4dddd";
  context.fillRect(plot.x, plot.y, plot.width / 2, plot.height);
  context.fillStyle = "#dce8f4";
  context.fillRect(centerX, plot.y, plot.width / 2, plot.height);
  context.strokeStyle = "#59616b";
  context.lineWidth = 2;
  for (let index = 0; index <= 10; index += 1) {
    const x = plot.x + (plot.width / 10) * index;
    const y = plot.y + (plot.height / 10) * index;
    context.beginPath();
    context.moveTo(x, plot.y);
    context.lineTo(x, plot.y + plot.height);
    context.moveTo(plot.x, y);
    context.lineTo(plot.x + plot.width, y);
    context.stroke();
  }
  context.strokeStyle = "#252a30";
  context.lineWidth = 5;
  context.beginPath();
  context.moveTo(centerX, plot.y);
  context.lineTo(centerX, plot.y + plot.height);
  context.moveTo(plot.x, centerY);
  context.lineTo(plot.x + plot.width, centerY);
  context.stroke();
  context.fillStyle = "#333";
  context.font = "700 24px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText("ECONOMIC LEFT", plot.x, plot.y + plot.height + 42);
  context.textAlign = "right";
  context.fillText("ECONOMIC RIGHT", plot.x + plot.width, plot.y + plot.height + 42);
  context.textAlign = "center";
  context.fillText("AUTHORITARIAN", centerX, plot.y - 20);
  context.fillText("LIBERTARIAN", centerX, plot.y + plot.height + 78);
  const pointX = centerX + (economic / 10) * (plot.width / 2);
  const pointY = centerY - (authority / 10) * (plot.height / 2);
  context.beginPath();
  context.arc(pointX, pointY, 20, 0, Math.PI * 2);
  context.fillStyle = "#e65246";
  context.fill();
  context.lineWidth = 5;
  context.strokeStyle = "#fff";
  context.stroke();
  drawWrappedText(context, options.compassLabel || "Your position", pointX - 160, pointY + 28, 320, {
    fontSize: 23, align: "center", weight: 700, maxLines: 2,
  });
}

function drawPeriodicWord(context, word) {
  const tiles = wordToElementTiles(word);
  const columns = Math.min(6, Math.max(1, tiles.length));
  const cardWidth = 165;
  const cardHeight = 142;
  const gap = 20;
  const rows = Math.ceil(tiles.length / columns);
  const startX = (1200 - columns * cardWidth - (columns - 1) * gap) / 2;
  const startY = Math.max(190, (850 - rows * (cardHeight + gap)) / 2 + 65);
  context.fillStyle = "#edf2e8";
  context.fillRect(0, 0, 1200, 850);
  drawWrappedText(context, "PERIODIC WORD BUILDER", 80, 36, 1040, {
    fontSize: 42, align: "center", weight: 800, maxLines: 1,
  });
  drawWrappedText(context, boundedText(word, "MiiMes", 24), 100, 100, 1000, {
    fontSize: 32, align: "center", color: "#526052", maxLines: 1,
  });
  tiles.forEach((tile, index) => {
    const x = startX + (index % columns) * (cardWidth + gap);
    const y = startY + Math.floor(index / columns) * (cardHeight + gap);
    context.fillStyle = tile.isElement ? "#fffef8" : "#f8e6e1";
    roundedRect(context, x, y, cardWidth, cardHeight, 12);
    context.fill();
    context.strokeStyle = tile.isElement ? "#587568" : "#c77a6d";
    context.lineWidth = 4;
    context.stroke();
    context.fillStyle = "#4c5c53";
    context.font = "600 19px Arial, sans-serif";
    context.textAlign = "left";
    context.fillText(tile.isElement ? String(tile.atomicNumber) : "CUSTOM", x + 13, y + 26);
    context.fillStyle = "#202923";
    context.font = `800 ${tile.symbol.length > 1 ? 64 : 76}px Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(tile.symbol, x + cardWidth / 2, y + 82);
    context.fillStyle = "#66746a";
    context.font = "600 16px Arial, sans-serif";
    context.fillText(tile.isElement ? "ELEMENT" : "LETTER TILE", x + cardWidth / 2, y + 123);
  });
}

function drawMonsterCard(context, options, portrait) {
  context.fillStyle = "#d9e8f4";
  context.fillRect(0, 0, 1200, 800);
  context.fillStyle = "#f3ca69";
  roundedRect(context, 42, 34, 1116, 730, 26);
  context.fill();
  context.fillStyle = "#fff8de";
  roundedRect(context, 58, 50, 1084, 698, 20);
  context.fill();
  context.fillStyle = "#344d70";
  context.font = "800 24px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText("FAN-MADE MONSTER BATTLE MOCKUP", 90, 92);
  drawWrappedText(context, options.monsterName || "Meme-saur", 90, 118, 710, {
    fontSize: 54, weight: 800, maxLines: 1,
  });
  context.fillStyle = "#596b82";
  context.font = "700 27px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText(`Lv. ${boundedText(options.monsterLevel, "25", 3)}`, 1090, 157);
  context.fillStyle = "#24334a";
  roundedRect(context, 90, 194, 1020, 360, 12);
  context.fill();
  if (portrait) drawContain(context, portrait, 110, 208, 980, 332);
  else {
    context.fillStyle = "#8097ad";
    context.beginPath();
    context.arc(600, 370, 110, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#fff";
    context.font = "700 92px Arial, sans-serif";
    context.textAlign = "center";
    context.fillText("?", 600, 400);
  }
  context.fillStyle = "#dce5ec";
  roundedRect(context, 90, 570, 1020, 112, 14);
  context.fill();
  const stats = [
    ["HP", options.monsterHp || "120"],
    ["ATK", options.monsterAttack || "85"],
    ["DEF", options.monsterDefense || "72"],
    ["TYPE", options.monsterType || "Meme"],
  ];
  stats.forEach(([label, value], index) => {
    const x = 120 + index * 250;
    context.fillStyle = "#435a70";
    context.font = "700 20px Arial, sans-serif";
    context.textAlign = "left";
    context.fillText(label, x, 610);
    drawWrappedText(context, value, x, 624, 205, { fontSize: 29, weight: 800, maxLines: 1 });
  });
  context.fillStyle = "#1f2e43";
  roundedRect(context, 90, 698, 1020, 39, 8);
  context.fill();
  drawWrappedText(context, options.battleText || "A wild situation appeared!", 112, 704, 975, {
    fontSize: 21, color: "#fff", weight: 700, maxLines: 1,
  });
}

function drawTabletopCard(context, options) {
  context.fillStyle = "#d9d0b8";
  context.fillRect(0, 0, 900, 1200);
  context.fillStyle = "#f7f0dc";
  context.fillRect(34, 34, 832, 1132);
  context.strokeStyle = "#564832";
  context.lineWidth = 8;
  context.strokeRect(48, 48, 804, 1104);
  context.strokeStyle = "#ab8f58";
  context.lineWidth = 2;
  context.strokeRect(62, 62, 776, 1076);
  context.fillStyle = "#382d23";
  context.font = "700 22px Georgia, serif";
  context.textAlign = "left";
  context.fillText("TABLETOP FANTASY CARD · FAN-MADE MOCKUP", 92, 113);
  drawWrappedText(context, options.cardName || "Spell or Item Name", 92, 155, 716, {
    fontSize: 52, fontFamily: "Georgia, serif", weight: 700, maxLines: 2,
  });
  context.fillStyle = "#876336";
  context.fillRect(92, 275, 716, 5);
  const cardType = options.cardKind === "Item" ? "WONDROUS ITEM" : "SPELL";
  drawWrappedText(context, `${cardType} · ${options.cardRarity || "Common"} · Level ${options.cardLevel || "1"}`, 98, 302, 700, {
    fontSize: 23, color: "#5c4931", fontStyle: "italic", weight: 500, maxLines: 2,
  });
  drawWrappedText(context, options.cardRequirements || "Casting time / attunement: one action", 98, 380, 700, {
    fontSize: 25, fontFamily: "Georgia, serif", maxLines: 3,
  });
  context.strokeStyle = "#b09b74";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(98, 490);
  context.lineTo(802, 490);
  context.stroke();
  context.fillStyle = "#4d3d2c";
  context.font = "700 24px Georgia, serif";
  context.textAlign = "left";
  context.fillText("DESCRIPTION", 98, 538);
  drawWrappedText(context, options.cardDescription || "Describe the curious spell, artifact, or enchanted trinket.", 98, 566, 700, {
    fontSize: 26, fontFamily: "Georgia, serif", weight: 400, maxLines: 8, lineHeight: 1.4,
  });
  context.fillStyle = "#4d3d2c";
  context.font = "700 24px Georgia, serif";
  context.fillText("EFFECT", 98, 865);
  drawWrappedText(context, options.cardEffect || "Add a memorable effect or a dubious side effect.", 98, 895, 700, {
    fontSize: 25, fontFamily: "Georgia, serif", weight: 400, maxLines: 5, lineHeight: 1.35,
  });
  context.fillStyle = "#76654a";
  context.font = "italic 17px Georgia, serif";
  context.textAlign = "center";
  context.fillText("Original mockup layout · Not an official game card", 450, 1095);
}

function drawDatingProfile(context, options, portrait) {
  context.fillStyle = "#e9e9ef";
  context.fillRect(0, 0, 900, 1200);
  roundedRect(context, 46, 42, 808, 1116, 32);
  context.fillStyle = "#fff";
  context.fill();
  context.save();
  context.beginPath();
  roundedRect(context, 64, 60, 772, 790, 26);
  context.clip();
  if (portrait) drawCover(context, portrait, 64, 60, 772, 790);
  else {
    const gradient = context.createLinearGradient(64, 60, 836, 850);
    gradient.addColorStop(0, "#f2a58b");
    gradient.addColorStop(1, "#8058a8");
    context.fillStyle = gradient;
    context.fillRect(64, 60, 772, 790);
    drawWrappedText(context, options.profileName || "Your name", 100, 390, 700, {
      fontSize: 52, color: "#fff", align: "center", weight: 800, maxLines: 2,
    });
  }
  context.restore();
  const name = boundedText(options.profileName, "Your name", 50);
  const age = boundedText(options.profileAge, "27", 3);
  drawWrappedText(context, `${name}, ${age}`, 92, 875, 710, {
    fontSize: 52, weight: 800, maxLines: 1,
  });
  drawWrappedText(context, options.profileDistance || "Nearby · probably", 96, 945, 700, {
    fontSize: 23, color: "#6d6d75", weight: 500, maxLines: 1,
  });
  drawWrappedText(context, options.profileBio || "Seeking someone who also reads the whole menu.", 96, 990, 700, {
    fontSize: 26, weight: 400, maxLines: 4, lineHeight: 1.35,
  });
  context.fillStyle = "#f8f2f4";
  context.beginPath();
  context.arc(310, 1105, 43, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.arc(590, 1105, 43, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#df607c";
  context.font = "700 42px Arial, sans-serif";
  context.textAlign = "center";
  context.fillText("×", 310, 1120);
  context.fillStyle = "#dc4e70";
  context.fillText("♥", 590, 1120);
  context.fillStyle = "#8c5363";
  context.font = "600 15px Arial, sans-serif";
  context.fillText("SATIRE PROFILE MOCKUP", 450, 1150);
}

function drawRetroError(context, options) {
  const isXp = options.errorStyle === "xp";
  context.fillStyle = isXp ? "#2a63ae" : "#008080";
  context.fillRect(0, 0, 900, 600);
  const x = 112;
  const y = 112;
  const width = 676;
  const height = 378;
  context.fillStyle = isXp ? "#f5f5f5" : "#c0c0c0";
  context.fillRect(x, y, width, height);
  context.strokeStyle = "#fff";
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(x, y + height);
  context.lineTo(x, y);
  context.lineTo(x + width, y);
  context.stroke();
  context.strokeStyle = "#555";
  context.beginPath();
  context.moveTo(x + width, y);
  context.lineTo(x + width, y + height);
  context.lineTo(x, y + height);
  context.stroke();
  context.fillStyle = isXp ? "#2463bc" : "#000080";
  context.fillRect(x + 8, y + 8, width - 16, 44);
  context.fillStyle = "#fff";
  context.font = "700 22px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(options.errorTitle || "System message", x + 22, y + 37);
  context.fillStyle = "#bd2d2d";
  context.beginPath();
  context.arc(x + 86, y + 142, 38, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#fff";
  context.lineWidth = 8;
  context.beginPath();
  context.moveTo(x + 70, y + 126);
  context.lineTo(x + 102, y + 158);
  context.moveTo(x + 102, y + 126);
  context.lineTo(x + 70, y + 158);
  context.stroke();
  drawWrappedText(context, options.errorMessage || "Something went wrong. Please try again after a reboot.", x + 150, y + 92, 458, {
    fontSize: 27, weight: 500, maxLines: 5,
  });
  context.fillStyle = "#202020";
  context.font = "18px Arial, sans-serif";
  context.textAlign = "center";
  context.fillText(options.errorCode || "Error code: 0x0000MEME", x + width / 2, y + 278);
  const buttonWidth = 150;
  const buttonX = x + (width - buttonWidth) / 2;
  context.fillStyle = isXp ? "#e5e5e5" : "#c0c0c0";
  context.fillRect(buttonX, y + 310, buttonWidth, 42);
  context.strokeStyle = "#fff";
  context.lineWidth = 3;
  context.strokeRect(buttonX, y + 310, buttonWidth, 42);
  context.strokeStyle = "#555";
  context.strokeRect(buttonX + 3, y + 313, buttonWidth - 6, 36);
  context.fillStyle = "#111";
  context.font = "600 18px Arial, sans-serif";
  context.fillText(options.errorButton || "OK", x + width / 2, y + 337);
  context.fillStyle = "#ffffffa8";
  context.font = "14px Arial, sans-serif";
  context.fillText(isXp ? "XP-INSPIRED SATIRE MOCKUP" : "RETRO ERROR SATIRE MOCKUP", 450, 548);
}

function drawGameReview(context, options) {
  context.fillStyle = "#17202a";
  context.fillRect(0, 0, 1200, 760);
  context.fillStyle = "#d9e0e7";
  context.font = "700 21px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText("GAME REVIEW · MOCKUP", 64, 62);
  roundedRect(context, 54, 88, 1092, 620, 12);
  context.fillStyle = "#202c37";
  context.fill();
  drawWrappedText(context, options.gameTitle || "A game worth reviewing", 92, 122, 1020, {
    fontSize: 42, color: "#fff", weight: 700, maxLines: 1,
  });
  context.fillStyle = "#0e151d";
  roundedRect(context, 92, 200, 1016, 116, 8);
  context.fill();
  context.fillStyle = options.reviewRecommended === "no" ? "#d35b4f" : "#76ad54";
  context.fillRect(92, 200, 14, 116);
  context.fillStyle = "#fff";
  context.font = "700 22px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(options.reviewRecommended === "no" ? "NOT RECOMMENDED" : "RECOMMENDED", 128, 242);
  context.fillStyle = "#b3c1cd";
  context.font = "18px Arial, sans-serif";
  context.fillText(`${boundedText(options.reviewAuthor, "Player One", 60)}  ·  ${boundedText(options.reviewHours, "12", 8)} hours played`, 128, 280);
  drawWrappedText(context, options.reviewText || "A very considered opinion about this game goes here.", 128, 355, 930, {
    fontSize: 31, color: "#e5e9ec", weight: 400, maxLines: 7, lineHeight: 1.4,
  });
  context.fillStyle = "#8795a1";
  context.font = "16px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText("PARODY UI · NOT AFFILIATED WITH A STORE", 1100, 680);
}

function drawContributionGraph(context, cells) {
  const palette = ["#202a33", "#0e4429", "#006d32", "#26a641", "#39d353"];
  const contributions = Array.isArray(cells) ? cells : [];
  context.fillStyle = "#0d1117";
  context.fillRect(0, 0, 1200, 430);
  context.fillStyle = "#e6edf3";
  context.font = "700 26px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText("CONTRIBUTIONS · CUSTOM PIXEL ART", 72, 62);
  context.fillStyle = "#7d8590";
  context.font = "16px Arial, sans-serif";
  context.fillText("Each square is a day · 52 weeks", 72, 94);
  const cellSize = 14;
  const gap = 5;
  const startX = 155;
  const startY = 155;
  ["Mon", "Wed", "Fri"].forEach((label, index) => {
    context.fillStyle = "#8b949e";
    context.font = "15px Arial, sans-serif";
    context.textAlign = "right";
    context.fillText(label, 130, startY + index * 2 * (cellSize + gap) + 12);
  });
  for (let week = 0; week < 52; week += 1) {
    for (let day = 0; day < 7; day += 1) {
      const rawLevel = Number(contributions[week * 7 + day]);
      const level = Number.isFinite(rawLevel) ? Math.min(4, Math.max(0, Math.floor(rawLevel))) : 0;
      context.fillStyle = palette[level];
      roundedRect(context, startX + week * (cellSize + gap), startY + day * (cellSize + gap), cellSize, cellSize, 3);
      context.fill();
    }
  }
  context.fillStyle = "#8b949e";
  context.font = "15px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText("Less", 1010, 330);
  palette.forEach((color, index) => {
    context.fillStyle = color;
    context.fillRect(1020 + index * 24, 316, 17, 17);
  });
  context.fillStyle = "#8b949e";
  context.textAlign = "left";
  context.fillText("More", 1148, 330);
}

function drawWikiHistory(context, options) {
  context.fillStyle = "#fff";
  context.fillRect(0, 0, 1200, 760);
  context.fillStyle = "#315b87";
  context.fillRect(54, 42, 60, 60);
  context.fillStyle = "#fff";
  context.font = "700 40px Georgia, serif";
  context.textAlign = "center";
  context.fillText("W", 84, 84);
  drawWrappedText(context, "Revision history · illustrative mockup", 142, 50, 970, {
    fontSize: 34, color: "#263d53", weight: 700, maxLines: 1,
  });
  context.fillStyle = "#235b91";
  context.font = "700 30px Georgia, serif";
  context.textAlign = "left";
  context.fillText(options.wikiTitle || "The Very Important Page", 62, 154);
  context.fillStyle = "#eaf1f8";
  context.fillRect(62, 185, 1076, 48);
  context.fillStyle = "#33485c";
  context.font = "700 17px Arial, sans-serif";
  context.fillText("DATE / EDITOR / REVISION SUMMARY", 82, 216);
  const edits = boundedText(options.wikiEdits, "", 1200).split(/\r?\n/)
    .map((summary) => boundedText(summary, "", 120))
    .filter(Boolean)
    .slice(0, 8);
  const summaries = edits.length ? edits : [
    "Fixed a typo in the very important section",
    "Added a citation from a suspiciously confident source",
    "Reverted an edit made by my past self",
  ];
  summaries.forEach((summary, index) => {
    const y = 246 + index * 55;
    context.fillStyle = index % 2 ? "#fff" : "#f7f9fb";
    context.fillRect(62, y, 1076, 54);
    context.fillStyle = "#5b6874";
    context.font = "16px Arial, sans-serif";
    context.textAlign = "left";
    context.fillText(`${options.wikiDate || "Today"}  ·  ${options.wikiEditor || "Anonymous editor"}`, 82, y + 21);
    drawWrappedText(context, summary, 82, y + 27, 1010, {
      fontSize: 17, color: "#275d91", weight: 500, maxLines: 1,
    });
  });
  context.fillStyle = "#8b949e";
  context.font = "14px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText("SATIRE MOCKUP · NOT A REAL EDIT LOG", 1138, 720);
}

function drawCodeError(context, options) {
  context.fillStyle = "#1e1e1e";
  context.fillRect(0, 0, 1200, 800);
  context.fillStyle = "#333";
  context.fillRect(0, 0, 1200, 48);
  context.fillStyle = "#e2e2e2";
  context.font = "600 17px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(`CODE EDITOR MOCKUP · ${boundedText(options.codeLanguage, "JavaScript", 30)}`, 28, 30);
  context.fillStyle = "#252526";
  context.fillRect(0, 48, 1200, 704);
  const lines = boundedText(options.codeSnippet, "const answer = 42;\nconsole.log(answr);", 1100).split(/\r?\n/).slice(0, 22);
  const errorLine = Math.round(clamp(options.codeErrorLine, 1, lines.length, 2));
  const lineHeight = 29;
  lines.forEach((line, index) => {
    const y = 98 + index * lineHeight;
    if (index + 1 === errorLine) {
      context.fillStyle = "#3b2525";
      context.fillRect(62, y - 21, 1120, lineHeight);
    }
    context.fillStyle = index + 1 === errorLine ? "#f48771" : "#858585";
    context.font = "16px ui-monospace, monospace";
    context.textAlign = "right";
    context.fillText(String(index + 1), 46, y);
    context.fillStyle = "#d4d4d4";
    context.textAlign = "left";
    const displayLine = line.slice(0, 94);
    context.fillText(displayLine, 82, y);
    if (index + 1 === errorLine && displayLine) {
      const prefixWidth = context.measureText(displayLine.slice(0, Math.min(12, displayLine.length))).width;
      const underlineWidth = Math.max(26, Math.min(260, context.measureText(displayLine).width / 2));
      context.beginPath();
      context.moveTo(82 + prefixWidth, y + 5);
      for (let step = 0; step < underlineWidth; step += 8) {
        context.lineTo(82 + prefixWidth + step, y + (step % 16 ? 7 : 3));
      }
      context.strokeStyle = "#f14c4c";
      context.lineWidth = 2;
      context.stroke();
    }
  });
  context.fillStyle = "#181818";
  context.fillRect(0, 752, 1200, 48);
  context.fillStyle = "#f48771";
  context.font = "600 18px ui-monospace, monospace";
  context.textAlign = "left";
  context.fillText(`×  ${boundedText(options.codeError, "Unexpected token. Did you mean to spell that variable correctly?", 140)}`, 24, 782);
}

function drawNotification(context, options) {
  const isAndroid = options.notificationStyle === "android";
  const gradient = context.createLinearGradient(0, 0, 900, 1200);
  gradient.addColorStop(0, "#40506b");
  gradient.addColorStop(1, "#b2a1a0");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 900, 1200);
  context.fillStyle = "#ffffff99";
  context.font = "500 24px Arial, sans-serif";
  context.textAlign = "center";
  context.fillText("MON  ·  JUNE 12", 450, 230);
  drawWrappedText(context, options.lockscreenTime || "9:41", 100, 250, 700, {
    fontSize: 112, color: "#fff", weight: 300, align: "center", maxLines: 1,
  });
  roundedRect(context, 48, 605, 804, 264, isAndroid ? 30 : 20);
  context.fillStyle = "#f3f4f6e8";
  context.fill();
  context.fillStyle = "#6b7280";
  context.font = "700 17px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(`${boundedText(options.notificationApp, "MESSAGES", 32).toLocaleUpperCase()}  ·  ${options.notificationTime || "now"}`, 84, 652);
  context.fillStyle = "#31343a";
  context.font = "700 25px Arial, sans-serif";
  context.fillText(options.notificationSender || "A very important person", 84, 700);
  drawWrappedText(context, options.notificationText || "Your notification text goes here.", 84, 730, 720, {
    fontSize: 23, color: "#41444a", weight: 400, maxLines: 4, lineHeight: 1.3,
  });
  context.fillStyle = "#ffffffb8";
  context.font = "600 15px Arial, sans-serif";
  context.textAlign = "center";
  context.fillText(`${isAndroid ? "ANDROID" : "IOS"}-INSPIRED NOTIFICATION MOCKUP`, 450, 1120);
}

function drawAudioWrapped(context, options) {
  const gradient = context.createLinearGradient(0, 0, 1000, 1200);
  gradient.addColorStop(0, "#f8c645");
  gradient.addColorStop(0.52, "#f47848");
  gradient.addColorStop(1, "#d9508b");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1000, 1200);
  context.fillStyle = "#171717";
  context.font = "800 32px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(`${boundedText(options.wrappedYear, "2025", 4)} · YOUR YEAR IN AUDIO`, 72, 92);
  context.fillStyle = "#fff";
  context.font = "800 92px Arial, sans-serif";
  context.fillText("YOUR TOP", 72, 236);
  context.fillText("ARTIST", 72, 332);
  drawWrappedText(context, options.wrappedArtist || "The Artist You Pretend Not to Like", 74, 390, 850, {
    fontSize: 54, color: "#fff", weight: 800, maxLines: 2,
  });
  roundedRect(context, 72, 620, 856, 206, 24);
  context.fillStyle = "#241f25bb";
  context.fill();
  context.fillStyle = "#f8d257";
  context.font = "800 68px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(boundedText(options.wrappedMinutes, "42,069", 12), 112, 710);
  context.fillStyle = "#fff";
  context.font = "600 27px Arial, sans-serif";
  context.fillText("MINUTES LISTENED", 116, 765);
  context.fillStyle = "#fff";
  context.font = "600 25px Arial, sans-serif";
  context.fillText("YOUR TOP TRACK", 78, 900);
  drawWrappedText(context, options.wrappedTrack || "The Song You Played on Repeat", 78, 940, 840, {
    fontSize: 37, color: "#fff", weight: 700, maxLines: 2,
  });
  context.font = "700 23px Arial, sans-serif";
  context.fillText(boundedText(options.wrappedGenre, "Genre: Existential Pop", 80), 78, 1100);
  context.font = "14px Arial, sans-serif";
  context.fillText("PARODY STATS · NOT CONNECTED TO A MUSIC SERVICE", 78, 1154);
}

function parseRunTime(value) {
  const parts = boundedText(value, "", 20).split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  const seconds = Number(parts.at(-1));
  const minutes = Number(parts.at(-2));
  const hours = parts.length === 3 ? Number(parts[0]) : 0;
  if (![seconds, minutes, hours].every(Number.isFinite) || seconds >= 60 || minutes >= 60 && parts.length === 3) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

function formatRunTime(seconds) {
  const sign = seconds < 0 ? "-" : "+";
  const absolute = Math.abs(seconds);
  const hours = Math.floor(absolute / 3600);
  const minutes = Math.floor((absolute % 3600) / 60);
  const remainder = (absolute % 60).toFixed(2).padStart(5, "0");
  return `${sign}${hours ? `${String(hours).padStart(2, "0")}:` : ""}${String(minutes).padStart(2, "0")}:${remainder}`;
}

function drawSpeedrunSplit(context, options) {
  const width = 1200;
  context.fillStyle = "#10151d";
  context.fillRect(0, 0, width, 800);
  context.fillStyle = "#1e2937";
  context.fillRect(0, 0, width, 124);
  context.fillStyle = "#fff";
  context.font = "800 30px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(boundedText(options.speedrunGame, "Game Name", 50), 48, 54);
  context.fillStyle = "#aab8c7";
  context.font = "600 20px Arial, sans-serif";
  context.fillText(`${boundedText(options.speedrunCategory, "Any%", 40)}  ·  ${boundedText(options.speedrunRunner, "Runner", 40)}`, 48, 91);
  context.fillStyle = "#e6bd4b";
  context.font = "700 21px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText("LIVE SPLIT COMPARISON", 1152, 62);
  roundedRect(context, 58, 166, 1084, 506, 14);
  context.fillStyle = "#f2f3f4";
  context.fill();
  context.fillStyle = "#dce2e7";
  context.fillRect(58, 166, 1084, 72);
  context.fillStyle = "#3a4651";
  context.font = "700 23px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(options.speedrunSplit || "Current split", 94, 210);
  const personalBest = options.speedrunPb || "12:34.56";
  const current = options.speedrunCurrent || "12:39.10";
  const pbSeconds = parseRunTime(personalBest);
  const currentSeconds = parseRunTime(current);
  const delta = pbSeconds === null || currentSeconds === null ? null : currentSeconds - pbSeconds;
  const deltaLabel = delta === null ? boundedText(options.speedrunDelta, "—", 20) : formatRunTime(delta);
  const faster = delta !== null && delta <= 0;
  const rows = [
    ["PERSONAL BEST", personalBest, "#586c83"],
    ["CURRENT RUN", current, "#287d64"],
    ["DELTA", deltaLabel, faster ? "#27835e" : "#bd4b4b"],
  ];
  rows.forEach(([label, value, color], index) => {
    const y = 294 + index * 108;
    context.fillStyle = "#e1e5e9";
    context.fillRect(94, y, 1010, 82);
    context.fillStyle = color;
    context.fillRect(94, y, 14, 82);
    context.fillStyle = "#56616b";
    context.font = "700 18px Arial, sans-serif";
    context.fillText(label, 136, y + 31);
    context.fillStyle = color;
    context.font = "800 34px ui-monospace, monospace";
    context.textAlign = "right";
    context.fillText(value, 1070, y + 55);
    context.textAlign = "left";
  });
  context.fillStyle = "#74808a";
  context.font = "15px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText("FAN-MADE TIMER OVERLAY", 1100, 725);
}

function drawPropertyCard(context, options) {
  const colors = {
    brown: "#95633c",
    lightBlue: "#91cfe3",
    pink: "#bd78a7",
    orange: "#e98945",
    red: "#cf514a",
    yellow: "#e4c54b",
    green: "#4b9b66",
    darkBlue: "#456cae",
  };
  context.fillStyle = "#f4f1e8";
  context.fillRect(0, 0, 850, 1150);
  context.fillStyle = "#3e3426";
  context.fillRect(40, 40, 770, 1070);
  context.fillStyle = "#fffdf2";
  context.fillRect(54, 54, 742, 1042);
  context.fillStyle = colors[options.propertyGroup] ?? colors.red;
  context.fillRect(82, 84, 686, 250);
  context.strokeStyle = "#3e3426";
  context.lineWidth = 4;
  context.strokeRect(82, 84, 686, 250);
  drawWrappedText(context, boundedText(options.propertyName, "MEME STREET", 40).toLocaleUpperCase(), 112, 158, 626, {
    fontSize: 52, align: "center", weight: 800, maxLines: 2,
  });
  const rows = [
    ["RENT", options.propertyRent || "$20"],
    ["With 1 upgrade", options.propertyRentOne || "$100"],
    ["With 2 upgrades", options.propertyRentTwo || "$300"],
  ];
  rows.forEach(([label, value], index) => {
    const y = 400 + index * 78;
    context.fillStyle = "#29251f";
    context.font = "500 25px Georgia, serif";
    context.textAlign = "left";
    context.fillText(label, 118, y);
    context.textAlign = "right";
    context.font = "700 25px Georgia, serif";
    context.fillText(value, 730, y);
  });
  context.strokeStyle = "#8e877a";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(108, 660);
  context.lineTo(742, 660);
  context.stroke();
  drawWrappedText(context, `PRICE  ${options.propertyPrice || "$200"}`, 112, 698, 626, {
    fontSize: 28, align: "center", weight: 700, maxLines: 1,
  });
  drawWrappedText(context, `OWNER  ${options.propertyOwner || "Unclaimed"}`, 112, 770, 626, {
    fontSize: 25, align: "center", weight: 500, maxLines: 2,
  });
  drawWrappedText(context, "ORIGINAL BOARD-GAME PROPERTY MOCKUP", 110, 1015, 630, {
    fontSize: 17, align: "center", color: "#706859", weight: 700, maxLines: 1,
  });
}

function drawFlapField(context, value, x, y, width, maxCharacters) {
  const text = boundedText(value, "", maxCharacters).toLocaleUpperCase().padEnd(maxCharacters, " ");
  const gap = 3;
  const cellWidth = width / maxCharacters;
  for (let index = 0; index < maxCharacters; index += 1) {
    const cellX = x + index * cellWidth;
    context.fillStyle = "#11171a";
    context.fillRect(cellX, y, cellWidth - gap, 48);
    context.fillStyle = "#222a2e";
    context.fillRect(cellX, y + 23, cellWidth - gap, 2);
    context.fillStyle = "#e7b961";
    context.font = `700 ${Math.min(23, cellWidth * 0.62)}px ui-monospace, monospace`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text[index], cellX + (cellWidth - gap) / 2, y + 24);
  }
}

function drawSplitFlapBoard(context, options) {
  context.fillStyle = "#15191b";
  context.fillRect(0, 0, 1400, 760);
  context.fillStyle = "#cfab65";
  context.font = "800 32px Arial, sans-serif";
  context.textAlign = "left";
  context.fillText(`${boundedText(options.airportCode, "MMX", 6).toLocaleUpperCase()}  ·  DEPARTURES`, 58, 78);
  context.fillStyle = "#82765f";
  context.font = "16px Arial, sans-serif";
  context.textAlign = "right";
  context.fillText("ILLUSTRATIVE SPLIT-FLAP MOCKUP", 1340, 76);
  context.fillStyle = "#272d30";
  context.fillRect(48, 112, 1304, 590);
  const headers = [
    { label: "FLIGHT", x: 70, width: 200, characters: 8 },
    { label: "DESTINATION", x: 290, width: 510, characters: 18 },
    { label: "TIME", x: 820, width: 190, characters: 6 },
    { label: "STATUS", x: 1030, width: 300, characters: 11 },
  ];
  headers.forEach(({ label, x, width }) => {
    context.fillStyle = "#a6a296";
    context.font = "700 16px Arial, sans-serif";
    context.textAlign = "left";
    context.fillText(label, x, 150);
    context.fillStyle = "#080c0e";
    context.fillRect(x, 162, width, 5);
  });
  const departures = boundedText(options.departureRows, "", 1000).split(/\r?\n/)
    .filter(Boolean).slice(0, 7).map((row) => row.split("|").map((part) => part.trim()));
  const rows = departures.length ? departures : [
    ["MM 101", "SAN FRANCISCO", "09:45", "BOARDING"],
    ["MM 204", "NEW YORK", "10:20", "ON TIME"],
    ["MM 303", "SOMEWHERE", "11:05", "DELAYED"],
  ];
  rows.forEach((row, rowIndex) => {
    const y = 192 + rowIndex * 68;
    context.fillStyle = rowIndex % 2 ? "#202629" : "#1c2225";
    context.fillRect(60, y - 5, 1280, 60);
    headers.forEach((field, fieldIndex) => {
      drawFlapField(context, row[fieldIndex] ?? "", field.x, y, field.width, field.characters);
    });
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
      case "political-compass":
        drawPoliticalCompass(context, options);
        break;
      case "periodic-word":
        drawPeriodicWord(context, options.elementWord || "MiiMes");
        break;
      case "monster-card":
        drawMonsterCard(context, options, images.source);
        break;
      case "tabletop-card":
        drawTabletopCard(context, options);
        break;
      case "dating-profile":
        drawDatingProfile(context, options, images.source);
        break;
      case "retro-error":
        drawRetroError(context, options);
        break;
      case "game-review":
        drawGameReview(context, options);
        break;
      case "contribution-graph":
        drawContributionGraph(context, options.contributionCells);
        break;
      case "wiki-history":
        drawWikiHistory(context, options);
        break;
      case "code-error":
        drawCodeError(context, options);
        break;
      case "notification":
        drawNotification(context, options);
        break;
      case "audio-wrapped":
        drawAudioWrapped(context, options);
        break;
      case "speedrun-split":
        drawSpeedrunSplit(context, options);
        break;
      case "property-card":
        drawPropertyCard(context, options);
        break;
      case "split-flap":
        drawSplitFlapBoard(context, options);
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
