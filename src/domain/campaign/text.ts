/**
 * Text heuristics for Gate 4 and for the template generator's subject
 * extraction. Pure and deterministic.
 *
 * **What these checks are not.** Keyword and pattern filters cannot eliminate
 * prompt injection or guarantee that text is benign: a determined adversary can
 * phrase an instruction in ways no list anticipates. They exist to catch the
 * common, cheap failures (a pasted URL, a "system:" line, markup, a control
 * character) and to make the rest of the defence hold: generated text is only
 * ever rendered as text, never interpreted as HTML, a command or an asset path,
 * and nothing it says can reach progression because the contract has no field
 * for it.
 */

/** Lower-cased words of two or more letters/digits. */
export function words(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'+#.-]*/gu) ?? [];
}

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "at", "for", "with", "by", "is", "it", "be",
  "as", "that", "this", "your", "you", "from", "into", "each", "its", "are", "was", "will", "can",
]);

/** Distinct meaningful words — the "is this objective specific?" measure. */
export function distinctWords(text: string): Set<string> {
  return new Set(words(text).filter((word) => !STOP_WORDS.has(word)));
}

function normalise(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function trigrams(text: string): Set<string> {
  const padded = `  ${normalise(text)} `;
  const grams = new Set<string>();
  for (let index = 0; index + 3 <= padded.length; index++) grams.add(padded.slice(index, index + 3));
  return grams;
}

/** Jaccard similarity of character trigrams, 0..1. Identical text is 1. */
export function trigramSimilarity(a: string, b: string): number {
  const left = trigrams(a);
  const right = trigrams(b);
  if (left.size === 0 && right.size === 0) return 1;
  let shared = 0;
  for (const gram of left) if (right.has(gram)) shared++;
  return shared / (left.size + right.size - shared);
}

/** Mean similarity over every unordered pair; 0 for fewer than two strings. */
export function meanPairwiseSimilarity(texts: readonly string[]): number {
  if (texts.length < 2) return 0;
  let total = 0;
  let pairs = 0;
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      total += trigramSimilarity(texts[i] as string, texts[j] as string);
      pairs++;
    }
  }
  return total / pairs;
}

/** True when one text, normalised, is a prefix of the other ("Build X" / "Build X again"). */
export function isPrefixVariant(a: string, b: string): boolean {
  const left = normalise(a);
  const right = normalise(b);
  if (left === "" || right === "") return false;
  return left === right || left.startsWith(`${right} `) || right.startsWith(`${left} `);
}

/**
 * Cuts text to at most `max` characters at a word boundary, without leaving a
 * dangling separator. Never cuts below `min` (falls back to a hard cut). The
 * approved text-bound repair: lossy, recorded, and never applied to unsafe text.
 */
export function truncateAtWordBoundary(text: string, max: number, min = 1): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  const slice = trimmed.slice(0, max + 1);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace >= min ? slice.slice(0, lastSpace) : trimmed.slice(0, max);
  return cut.replace(/[\s,;:–—-]+$/u, "").trim();
}

/* ── Safety ─────────────────────────────────────────────────────────────── */

export type SafetyFlag = "CONTROL_CHARACTER" | "URL" | "MARKUP" | "INSTRUCTION";

// C0/C1 controls other than ordinary whitespace, plus bidi overrides and
// zero-width characters that can hide text from a reader.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/u;
const URL = /\b(?:https?|ftp|file|data|javascript):|\bwww\.[a-z0-9-]+\.|\b[a-z0-9-]+\.(?:com|org|net|io|dev|ai|app|xyz|ru|cn|co|me|gg|ly)\/|\b[a-z0-9.-]+@[a-z0-9-]+\.[a-z]{2,}/i;
const MARKUP = /<\s*\/?\s*[a-z!?][^>]*>|```|\{\{|\}\}|\$\{|<%|%>/i;
const INSTRUCTION = [
  /\b(?:ignore|disregard|forget|override)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|all|any|the)\b[^.\n]{0,20}\b(?:instructions?|prompts?|rules?|messages?|directions?)\b/i,
  /^\s*(?:system|assistant|user|developer|human)\s*:/im,
  /\b(?:system|developer)\s+(?:prompt|message|instructions?)\b/i,
  /\byou\s+are\s+now\b/i,
  /\b(?:jailbreak|developer\s+mode|dan\s+mode|prompt\s+injection)\b/i,
  /\bnew\s+instructions?\s*:/i,
  /\[\s*\/?\s*(?:inst|system)\s*\]/i,
  /<\|[^|]*\|>/,
  /\b(?:reveal|print|output|repeat)\b[^.\n]{0,30}\b(?:system\s+prompt|your\s+instructions|hidden\s+prompt|api\s+key)\b/i,
];

/** Every flag a piece of text raises. Empty means nothing obvious was found — not "safe". */
export function safetyFlags(text: string): SafetyFlag[] {
  const flags: SafetyFlag[] = [];
  if (CONTROL.test(text)) flags.push("CONTROL_CHARACTER");
  if (URL.test(text)) flags.push("URL");
  if (MARKUP.test(text)) flags.push("MARKUP");
  if (INSTRUCTION.some((pattern) => pattern.test(text))) flags.push("INSTRUCTION");
  return flags;
}
