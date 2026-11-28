import type { AppEntry } from "../types";

function normalize(value: string) {
  return value.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
}

export function rankSpotlightText(text: string, query: string): number {
  const label = normalize(text);
  const term = normalize(query);
  if (!term) return Infinity;
  if (label === term) return 0;
  if (label.startsWith(term)) return 1;
  const words = label.split(" ");
  if (term.split(" ").every((word) => words.some((part) => part.startsWith(word)))) return 2;
  if (label.includes(term)) return 3;
  return Infinity;
}

const byName = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export function findSpotlightApps(apps: readonly AppEntry[], query: string, limit = 6) {
  if (!normalize(query)) return [];
  return apps
    .map((app) => {
      const executable = app.exe.split(/[/\\]/).pop()?.replace(/\.exe$/i, "") ?? "";
      return {
        app,
        rank: Math.min(rankSpotlightText(app.name, query), rankSpotlightText(executable, query) + 1),
      };
    })
    .filter(({ rank }) => Number.isFinite(rank))
    .sort((a, b) => a.rank - b.rank || byName.compare(a.app.name, b.app.name))
    .slice(0, limit)
    .map(({ app }) => app);
}
