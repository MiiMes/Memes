import test from "node:test";
import assert from "node:assert/strict";
import { buildMemeWebhookPayload } from "../src/ui/services/memeWebhook.js";

test("Discord and Slack payloads include a public media URL and caption", () => {
  const data = {
    mediaUrl: "https://cdn.example.test/meme.gif",
    title: "Meme title",
    caption: "Top caption\nBottom caption",
    shareUrl: "https://miimes.example.test/#/editor?share=token",
  };
  const discord = buildMemeWebhookPayload("discord", data);
  const slack = buildMemeWebhookPayload("slack", data);

  assert.equal(discord.content, data.caption);
  assert.equal(discord.embeds[0].image.url, data.mediaUrl);
  assert.equal(discord.embeds[0].url, data.shareUrl);
  assert.equal(slack.blocks[1].image_url, data.mediaUrl);
  assert.equal(slack.blocks[0].text.text, data.caption);
  assert.equal(slack.blocks[2].elements[0].text, `<${data.shareUrl}|Edit this meme>`);
});

test("webhook payloads reject insecure or unsupported targets", () => {
  assert.throws(() => buildMemeWebhookPayload("discord", {
    mediaUrl: "http://cdn.example.test/meme.gif",
    title: "Meme",
  }), /public HTTPS/);
  assert.throws(() => buildMemeWebhookPayload("matrix", {
    mediaUrl: "https://cdn.example.test/meme.gif",
    title: "Meme",
  }), /Choose Discord or Slack/);
});
