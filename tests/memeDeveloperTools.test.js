import test from "node:test";
import assert from "node:assert/strict";
import { createMemeBookmarklet } from "../src/ui/services/memeBookmarklet.js";
import { parseLocalCaptionSuggestions } from "../src/ui/services/localLlm.js";
import { createMemeSnippet } from "../src/ui/services/memeSnippets.js";
import { parseCustomTemplatePack } from "../src/ui/services/templatePack.js";
import { renderMemeSvg } from "../src/ui/services/svgExport.js";
import { stripPhotoMetadata } from "../src/ui/services/photoPrivacy.js";
import { embedShareQr } from "../src/ui/services/qrEmbed.js";

test("custom template packs normalize valid HTTPS entries and reject insecure URLs", () => {
  const [template] = parseCustomTemplatePack(JSON.stringify({
    templates: [{ title: "Reaction", url: "https://cdn.example.test/reaction.gif", tags: ["reaction"] }],
  }));
  assert.equal(template.provider, "custom");
  assert.equal(template.imageUrl, "https://cdn.example.test/reaction.gif");
  assert.deepEqual(template.tags, ["reaction"]);
  assert.throws(() => parseCustomTemplatePack(JSON.stringify([
    { title: "Unsafe", url: "http://cdn.example.test/reaction.gif" },
  ])), /public HTTPS/);
});

test("Markdown and HTML snippets escape captions and require HTTPS images", () => {
  const markdown = createMemeSnippet("markdown", {
    imageUrl: "https://cdn.example.test/meme.png",
    title: "Meme",
    caption: "Look [here] <script>",
  });
  assert.match(markdown, /Look \\\[here\\\] &lt;script&gt;/);

  const html = createMemeSnippet("html", {
    imageUrl: "https://cdn.example.test/meme.png",
    title: "Meme",
    caption: "<script>alert(1)</script>",
  });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.throws(() => createMemeSnippet("html", {
    imageUrl: "http://cdn.example.test/meme.png",
    title: "Meme",
  }), /public HTTPS/);
});

test("bookmarklets accept HTTPS apps and localhost development only", () => {
  assert.match(createMemeBookmarklet("https://memes.example.test/"), /^javascript:/);
  assert.throws(() => createMemeBookmarklet("http://memes.example.test/"), /must use HTTPS/);
});

test("SVG output keeps escaped text as vector markup", () => {
  const svg = renderMemeSvg("data:image/png;base64,AAAA", {
    width: 320,
    height: 240,
    textLayers: [{ text: "<hello>", fontFamily: "Impact", position: "top" }],
  });
  assert.match(svg, /<svg /);
  assert.match(svg, /&lt;hello&gt;/);
  assert.match(svg, /<image /);
});

test("local caption parsing strips list markers and removes duplicates", () => {
  assert.deepEqual(parseLocalCaptionSuggestions("1. One\n- Two\n* One\n\n3) Three"), [
    "One",
    "Two",
    "Three",
  ]);
});

test("photo privacy processing leaves non-JPEG media untouched", async () => {
  const png = new Blob(["png"], { type: "image/png" });
  assert.equal(await stripPhotoMetadata(png), png);
});

test("QR embedding rejects non-HTTPS share links before accessing browser APIs", async () => {
  const png = new Blob(["png"], { type: "image/png" });
  await assert.rejects(embedShareQr(png, "http://memes.example.test/share"), /must use HTTPS/);
});
