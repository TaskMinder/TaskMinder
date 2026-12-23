import { BLOCKED_WORDS } from "../config/blocked.words.js";
import { throwError } from "./common.functions.js";

const LETTERS_WRITTEN_AS: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s"
};

// "hure" also finds "huure", "nigger" needs both g (Niger is a country). normalize() leaves at most
// two equal letters in a row, so every part has a fixed maximum length and matching stays fast
function toPattern(entry: string): string {
  const letters = entry
    .replaceAll("*", "")
    .replace(/([a-z])\1|[a-z]/g, run => (run.length === 2 ? run : `${run}{1,2}`))
    .replaceAll(" ", String.raw`\P{L}{0,3}`);
  const start = entry.startsWith("*") ? "" : String.raw`(?<!\p{L})`;
  const end = entry.endsWith("*") ? "" : String.raw`(?!\p{L})`;
  return start + letters + end;
}

const BLOCKED_PATTERN = new RegExp(BLOCKED_WORDS.map(toPattern).join("|"), "u");
const MAX_WORDS = Math.max(...BLOCKED_WORDS.map(entry => entry.split(" ").length));
// word with rich text tags inside of it: "<b>fu</b>ck"
const WORD = /(?:<[^<>]*>|[^\s<])+/g;

// same letters for "Fück", "fuuuck" and "FUCK": no case, accents, invisible characters or long repetitions
function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .toLowerCase()
    .replaceAll("ß", "ss")
    .replace(/(\p{L})\1{2,}/gu, "$1$1");
}

// first blocked word in the text (normalized) or null. Catches common spellings, not every disguise:
// what gets through can still be reported
function findBlockedWord(text: string): string | null {
  const variants = [
    text,
    // rich text tags inside of a word: "<b>fu</b>ck"
    text.replace(/<[^<>]*>/g, ""),
    // "DuHure" in usernames
    text.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2"),
    text.replace(/[013457@$]/g, char => LETTERS_WRITTEN_AS[char])
  ];
  for (const variant of variants) {
    const match = BLOCKED_PATTERN.exec(normalize(variant));
    if (match) return match[0];
  }
  return null;
}

// for usernames: they are used to log in -> cannot be changed silently
export function assertNoBlockedWord(username: string): void {
  if (findBlockedWord(username) !== null) {
    throwError("Unprocessable Entity", 422, "Username contains a blocked word");
  }
}

// "***" in place of text, tags stay: "<b>Hure</b>" becomes "<b>***</b>"
function censorWord(word: string): string {
  const leadingTags = /^(?:<[^<>]*>)*/.exec(word)![0];
  return leadingTags + "***" + (word.slice(leadingTags.length).match(/<[^<>]*>/g) ?? []).join("");
}

// replaces every word containing a blocked word with "***". Entries of several words ("geh sterben") are found
// by checking groups of neighbouring words, shortest first, so "eine Hure" only censors "Hure"
export function censorBlockedWords(text: string): string {
  const words = text.match(WORD) ?? [];
  const censored = new Set<number>();
  for (let size = 1; size <= MAX_WORDS; size++) {
    for (let start = 0; start + size <= words.length; start++) {
      const group = Array.from({ length: size }, (_, k) => start + k);
      if (group.some(i => censored.has(i)) || findBlockedWord(words.slice(start, start + size).join(" ")) === null) continue;
      group.forEach(i => censored.add(i));
    }
  }
  let index = 0;
  return text.replace(WORD, word => (censored.has(index++) ? censorWord(word) : word));
}
