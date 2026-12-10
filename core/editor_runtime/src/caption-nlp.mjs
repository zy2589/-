import { displayWords, normalizeWord } from "./alignment.mjs";
import { antigravityReviewReady, completeAntigravityReview } from "./ai-settings.mjs";

const PUNCTUATION = new Set(["", ",", "，", "。", ".", "?", "？", "!", "！", ";", "；", ":", "：", "、", "…"]);
const CLOSING_MARKS = /["”」』》〉）】〕〗)\]}'"]*$/u;
const TRAILING_MARKS = /[,，。！？、；：.!?;:…]+$/u;
const CORE_WORDS = 512;
const CONTEXT_WORDS = 12;

function splitPunctuation(display) {
  const value = String(display || "");
  const closers = value.match(CLOSING_MARKS)?.[0] || "";
  const beforeClosers = closers ? value.slice(0, -closers.length) : value;
  const punctuation = beforeClosers.match(TRAILING_MARKS)?.[0] || "";
  return {
    core: punctuation ? beforeClosers.slice(0, -punctuation.length) : beforeClosers,
    punctuation,
    closers,
  };
}

function parseResponse(text) {
  const source = String(text || "").trim().replace(/^```(?:json)?\s*/iu, "").replace(/\s*```$/u, "");
  const value = JSON.parse(source);
  return Array.isArray(value) ? value : value?.punctuation;
}

function pauseAfter(words, index) {
  const current = Number(words[index]?.end);
  const next = Number(words[index + 1]?.start);
  return Number.isFinite(current) && Number.isFinite(next) ? Math.max(0, Math.min(12, next - current)) : 0;
}

function renderedGroups(words, flat, punctuationByIndex) {
  const updated = words.map((word) => ({ ...word }));
  const grouped = words.map(() => []);
  for (let index = 0; index < flat.length; index += 1) {
    const token = flat[index];
    const punctuation = punctuationByIndex.has(index) ? punctuationByIndex.get(index) : token.punctuation;
    grouped[token.wordIndex].push(`${token.core}${punctuation}${token.closers}`);
  }
  for (let index = 0; index < updated.length; index += 1) {
    if (!grouped[index].length) continue;
    const original = String(words[index]?.display ?? words[index]?.text ?? "");
    const display = grouped[index].join(" ")
      .replace(/\s+([,，。！？、；：.!?;:…])/gu, "$1")
      .replace(/([([{“‘「『《〈])\s+/gu, "$1");
    const before = displayWords(original).map((token) => normalizeWord(token.display));
    const after = displayWords(display).map((token) => normalizeWord(token.display));
    if (before.length !== after.length || before.some((token, tokenIndex) => token !== after[tokenIndex])) continue;
    updated[index] = { ...updated[index], display, text: display };
  }
  return updated;
}

/** Add semantic punctuation without allowing the language model to rewrite words. */
export async function applyNlpPunctuation(words = [], language = "auto", { signal = null, onProgress = null } = {}) {
  if (!antigravityReviewReady()) return { words, applied: false, reason: "antigravity-not-configured" };
  const flat = [];
  for (let wordIndex = 0; wordIndex < words.length; wordIndex += 1) {
    const source = String(words[wordIndex]?.display ?? words[wordIndex]?.text ?? "");
    for (const token of displayWords(source)) {
      const parts = splitPunctuation(token.display);
      flat.push({ wordIndex, core: parts.core, punctuation: parts.punctuation, closers: parts.closers });
    }
  }
  if (!flat.length) return { words, applied: false, reason: "no-words" };

  const changes = new Map();
  const total = Math.ceil(flat.length / CORE_WORDS);
  const responseSchema = {
    type: "object",
    properties: {
      punctuation: {
        type: "array",
        items: {
          type: "object",
          properties: { i: { type: "integer" }, p: { type: "string" } },
          required: ["i", "p"],
        },
      },
    },
    required: ["punctuation"],
  };

  for (let batch = 0; batch < total; batch += 1) {
    if (signal?.aborted) throw new Error("cancelled");
    const start = batch * CORE_WORDS;
    const end = Math.min(flat.length, start + CORE_WORDS);
    const contextStart = Math.max(0, start - CONTEXT_WORDS);
    const contextEnd = Math.min(flat.length, end + CONTEXT_WORDS);
    const tokens = [];
    for (let index = contextStart; index < contextEnd; index += 1) {
      tokens.push({
        i: index,
        word: flat[index].core,
        existing: flat[index].punctuation,
        pauseAfterSeconds: Math.round(pauseAfter(words, flat[index].wordIndex) * 10) / 10,
      });
    }
    const user = JSON.stringify({
      language: String(language || "auto"),
      editableIndexes: [start, end - 1],
      tokens,
    });
    const response = await completeAntigravityReview({
      signal,
      responseSchema,
      system: [
        "You are a conservative transcript punctuation editor.",
        "Use the supplied language and nearby words to add natural sentence punctuation and clause commas for readable subtitles.",
        "The transcript may contain Haitian Creole, French, or another language. Preserve every word, spelling, capitalization, order, and quotation mark exactly.",
        "Return JSON only in the form {\"punctuation\":[{\"i\":0,\"p\":\".\"}]}. Include only editableIndexes; p must be one punctuation suffix or an empty string.",
        "Use punctuation appropriate to the language. Do not return explanations or any text fields.",
      ].join(" "),
      user,
    });
    const rows = parseResponse(response);
    if (!Array.isArray(rows)) throw new Error("AI 标点结果格式无效。");
    for (const row of rows) {
      const index = Number(row?.i);
      const punctuation = String(row?.p ?? "");
      if (!Number.isInteger(index) || index < start || index >= end || !PUNCTUATION.has(punctuation)) continue;
      changes.set(index, punctuation);
    }
    onProgress?.({ completed: batch + 1, total });
  }

  return { words: renderedGroups(words, flat, changes), applied: changes.size > 0, changedTokenCount: changes.size };
}
