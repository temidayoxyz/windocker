import type { AppEntry } from "../types";

const FOLDED_LETTERS: Record<string, string> = {
  "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "ð": "d", "þ": "th", "ł": "l", "đ": "d",
};

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[ßæœøðþłđ]/g, (letter) => FOLDED_LETTERS[letter] ?? letter)
    .normalize("NFKD").replace(/\p{Mark}/gu, "")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
}

function isSubsequence(needle: string, haystack: string): boolean {
  let index = 0;
  for (const char of haystack) {
    if (char === needle[index]) index += 1;
    if (index === needle.length) return true;
  }
  return needle.length === 0;
}

export function rankSpotlightText(text: string, query: string): number {
  const label = normalize(text);
  const term = normalize(query);
  if (!term) return Infinity;
  if (label === term) return 0;
  if (label.startsWith(term)) return 1;
  const words = label.split(" ");
  if (term.split(" ").every((word) => words.some((part) => part.startsWith(word)))) return 2;
  const compactLabel = label.replace(/ /g, "");
  const compactTerm = term.replace(/ /g, "");
  // Joined/spaced variants: "office365" <-> "office 365".
  if (compactLabel.startsWith(compactTerm)) return 1;
  // Acronyms: "vsc" for Visual Studio Code.
  const initials = words.map((word) => word[0] ?? "").join("");
  if (compactTerm.length > 1 && initials.startsWith(compactTerm)) return 2;
  if (label.includes(term)) return 3;
  // Letter-order matches such as "vscode" against "visual studio code".
  if (compactTerm.length > 2 && isSubsequence(compactTerm, compactLabel)) return 3;
  return Infinity;
}

const byName = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export function findSpotlightApps(apps: readonly AppEntry[], query: string, limit = 6) {
  if (!normalize(query)) return [];
  return apps
    .map((app) => {
      const executable = app.exe.split(/[/\\]/).pop()?.replace(/\.exe$/i, "") ?? "";
      const executableRank = rankSpotlightText(executable, query);
      return {
        app,
        // An exact executable name is as strong a match as an exact app name;
        // other executable matches stay one step behind name matches.
        rank: Math.min(
          rankSpotlightText(app.name, query),
          executableRank === 0 ? 0 : executableRank + 1,
        ),
      };
    })
    .filter(({ rank }) => Number.isFinite(rank))
    .sort((a, b) => a.rank - b.rank || byName.compare(a.app.name, b.app.name))
    .slice(0, limit)
    .map(({ app }) => app);
}
