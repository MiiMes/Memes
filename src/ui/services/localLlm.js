export const WEBLLM_MODEL_ID = "SmolLM2-360M-Instruct-q4f16_1-MLC";

let enginePromise;

export function parseLocalCaptionSuggestions(value) {
  return [...new Set(String(value ?? "")
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim())
    .filter(Boolean))]
    .slice(0, 4);
}

async function loadEngine(onProgress) {
  enginePromise ??= import("@mlc-ai/web-llm").then(({ CreateMLCEngine }) =>
    CreateMLCEngine(WEBLLM_MODEL_ID, {
      initProgressCallback: (progress) => onProgress?.(progress),
    }),
  );
  try {
    return await enginePromise;
  } catch (cause) {
    enginePromise = undefined;
    throw cause;
  }
}

export async function suggestCaptionsWithWebLlm(context, onProgress) {
  if (!globalThis.navigator?.gpu) {
    throw new Error("WebLLM requires WebGPU, which this browser does not expose.");
  }
  const engine = await loadEngine(onProgress);
  const response = await engine.chat.completions.create({
    messages: [{
      role: "user",
      content: `Suggest four short, distinct, witty meme captions based on this locally observed image description. Do not claim details absent from the description. Return one caption per line, without numbering. Description: ${String(context || "an unlabeled meme image").slice(0, 1200)}`,
    }],
    temperature: 0.8,
    max_tokens: 120,
  });
  const suggestions = parseLocalCaptionSuggestions(response.choices?.[0]?.message?.content);
  if (!suggestions.length) throw new Error("WebLLM returned no caption suggestions.");
  return suggestions;
}
