import assert from "node:assert/strict";
import test from "node:test";
import {
  applyPixelEffectsToData,
  drawCaption,
  drawMemeOverlays,
  applyDigitalGlitchToData,
  getGifRepeatCount,
  getMemeLayerBounds,
  getMemeLayerPointerTarget,
} from "../src/ui/services/memeEditor.js";

function createTextContext() {
  const linePositions = [];
  return {
    linePositions,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    measureText(text) {
      return { width: text.length * 12 };
    },
    strokeText(_text, _x, y) {
      linePositions.push(y);
    },
    fillText(_text, _x, y) {
      linePositions.push(y);
    },
  };
}

function createAdvancedTextContext() {
  const context = {
    fills: [],
    strokes: [],
    boxes: [],
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    measureText(text) {
      return { width: text.length * 12 };
    },
    strokeText(text) {
      this.strokes.push({ text, color: this.strokeStyle });
    },
    fill() {},
    fillText(text) {
      this.fills.push({ text, fill: this.fillStyle });
    },
    beginPath() {},
    roundRect(...args) {
      this.boxes.push(args);
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
  };
  return context;
}

test("caption line spacing changes the distance between rendered lines", () => {
  const defaultContext = createTextContext();
  const spacedContext = createTextContext();
  const caption = "firstlongword secondlongword";

  drawCaption(defaultContext, caption, "custom", 200, 100, 10, {
    x: 0.5,
    y: 0.5,
    uppercase: false,
    lineSpacing: 1,
  });
  drawCaption(spacedContext, caption, "custom", 200, 100, 10, {
    x: 0.5,
    y: 0.5,
    uppercase: false,
    lineSpacing: 2,
  });

  assert.equal(defaultContext.linePositions.length, 4);
  assert.equal(spacedContext.linePositions.length, 4);
  assert.equal(
    Math.abs(spacedContext.linePositions[2] - spacedContext.linePositions[0]),
    Math.abs(defaultContext.linePositions[2] - defaultContext.linePositions[0]) * 2,
  );
});

test("curved captions retain their configured outline color when glow is enabled", () => {
  const context = createAdvancedTextContext();
  drawCaption(context, "arc", "custom", 200, 120, 10, {
    x: 0.5,
    y: 0.5,
    uppercase: false,
    textPath: "arc",
    curveAngle: 100,
    glow: true,
    glowColor: "#ff0000",
    strokeColor: "#000000",
    outline: true,
  });

  assert.deepEqual(context.strokes.map(({ color }) => color), [
    "#ff0000", "#000000",
    "#ff0000", "#000000",
    "#ff0000", "#000000",
  ]);
  assert.deepEqual(context.fills.map(({ text }) => text), ["a", "r", "c"]);
});

test("padded text boxes use the configured bounds and gradient fill", () => {
  const context = createAdvancedTextContext();
  drawCaption(context, "boxed", "custom", 100, 100, 10, {
    x: 0.5,
    y: 0.5,
    uppercase: false,
    boxEnabled: true,
    boxWidthPercent: 0.8,
    boxHeightPercent: 0.4,
    gradient: true,
    gradientType: "linear",
  });

  assert.equal(context.boxes.length, 1);
  assert.equal(context.boxes[0][2], 80);
  assert.equal(context.boxes[0][3], 40);
  assert.equal(typeof context.fills[0].fill, "object");
});

test("curved caption selection bounds follow the rendered arc", () => {
  const bounds = getMemeLayerBounds(createAdvancedTextContext(), {
    id: "arc",
    kind: "text",
    text: "curved",
    position: "custom",
    x: 0.5,
    y: 0.5,
    textPath: "arc",
    curveAngle: 110,
  }, 200, 120, 10);

  assert.ok(bounds.centerY < 60);
  assert.ok(bounds.height > 12);
});

test("selected layer controls expose move, rotate, resize, and outside targets", () => {
  const bounds = { centerX: 100, centerY: 100, width: 100, height: 40, rotation: 0 };
  assert.equal(getMemeLayerPointerTarget({ x: 100, y: 100 }, bounds), "move");
  assert.equal(getMemeLayerPointerTarget({ x: 100, y: 56 }, bounds), "rotate");
  assert.equal(getMemeLayerPointerTarget({ x: 150, y: 120 }, bounds), "resize");
  assert.equal(getMemeLayerPointerTarget({ x: 250, y: 250 }, bounds), null);
});

test("chromatic aberration shifts color channels without changing alpha", () => {
  const source = new Uint8ClampedArray([
    10, 20, 30, 255,
    40, 50, 60, 128,
  ]);
  const result = applyPixelEffectsToData(source, 2, 1, { chromaticAberration: true });

  assert.deepEqual([...result], [
    10, 20, 60, 255,
    10, 50, 60, 128,
  ]);
  assert.deepEqual([...source], [10, 20, 30, 255, 40, 50, 60, 128]);
});

test("chroma key clears matching pixels while preserving other pixels", () => {
  const source = new Uint8ClampedArray([
    0, 255, 0, 255,
    0, 240, 0, 255,
  ]);
  const keyed = applyPixelEffectsToData(source, 2, 1, {
    chromaKey: true,
    chromaKeyColor: "#00ff00",
    chromaKeyTolerance: 0,
  });

  assert.deepEqual([...keyed], [0, 255, 0, 0, 0, 240, 0, 255]);
});

test("digital glitch bursts alter scheduled frames only", () => {
  const frame = new Uint8ClampedArray(10 * 20 * 4);
  for (let pixel = 0; pixel < 200; pixel += 1) {
    frame[pixel * 4] = pixel % 255;
    frame[pixel * 4 + 2] = (pixel * 3) % 255;
    frame[pixel * 4 + 3] = 255;
  }

  assert.deepEqual([...applyDigitalGlitchToData(frame, 10, 20, 2)], [...frame]);
  assert.notDeepEqual([...applyDigitalGlitchToData(frame, 10, 20, 7)], [...frame]);
});

test("typewriter text layers reveal characters over their entry duration", () => {
  const context = createAdvancedTextContext();
  drawMemeOverlays(context, [{
    id: "typewriter",
    kind: "text",
    text: "hello",
    position: "custom",
    x: 0.5,
    y: 0.5,
    uppercase: false,
    animation: "typewriter",
    animationDurationMs: 1000,
  }], [], 200, 120, 10, 400);

  assert.deepEqual(context.fills.map(({ text }) => text), ["he"]);
});

test("GIF play counts map to repeat metadata including single-play exports", () => {
  assert.equal(getGifRepeatCount(0), 0);
  assert.equal(getGifRepeatCount(1), -1);
  assert.equal(getGifRepeatCount(4), 3);
  assert.equal(getGifRepeatCount(500), 99);
});
