import assert from "node:assert/strict";
import test from "node:test";
import {
  applyPixelEffectsToData,
  drawCaption,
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
