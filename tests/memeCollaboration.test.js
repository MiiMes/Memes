import test from "node:test";
import assert from "node:assert/strict";
import { isNewerCollaborationStamp } from "../src/ui/services/memeCollaboration.js";

test("collaboration settings stamps converge using a deterministic tie break", () => {
  const first = { clock: 4, actor: "alice" };
  const second = { clock: 4, actor: "bob" };

  assert.equal(isNewerCollaborationStamp(first, null), true);
  assert.equal(isNewerCollaborationStamp({ clock: 5, actor: "alice" }, second), true);
  assert.equal(isNewerCollaborationStamp(second, first), true);
  assert.equal(isNewerCollaborationStamp(first, second), false);
  assert.equal(isNewerCollaborationStamp({ clock: -1, actor: "alice" }, null), false);
  assert.equal(isNewerCollaborationStamp({ clock: Number.MAX_SAFE_INTEGER, actor: "peer" }, null), false);
});
