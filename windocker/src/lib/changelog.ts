import { site } from "@/data/site";

export interface Release {
  version: string;
  /** ISO date the GitHub release was published, when the API answered at build time. */
  date: string | null;
  url: string;
  /** Bullets from the release notes, rendered as HTML with inline code and links. */
  changes: string[];
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Release notes only use inline code and links, so those are the markup rendered. */
const renderInline = (text: string) =>
  escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noopener noreferrer">$1</a>');

/** GitHub writes bullets as "- " or "* ", sometimes indented under headings. */
function parseBullets(body: string): string[] {
  const items: string[] = [];
  for (const line of body.replace(/\r\n?/g, "\n").split("\n")) {
    const bullet = line.match(/^\s*[-*]\s+(\S.*)$/);
    if (bullet) items.push(bullet[1].trim());
  }
  return items.map(renderInline);
}

/**
 * Published releases from GitHub, newest first: the release notes are the
 * changelog now, so nothing has to be maintained twice. An offline or
 * rate-limited build renders an empty list instead of failing.
 */
export async function getReleases(): Promise<Release[]> {
  try {
    const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const api = site.repository.replace("https://github.com/", "https://api.github.com/repos/");
    const response = await fetch(`${api}/releases?per_page=100`, { headers, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return [];
    const releases = (await response.json()) as {
      tag_name: string;
      published_at: string | null;
      html_url: string;
      body: string | null;
      draft: boolean;
      prerelease: boolean;
    }[];
    return releases
      .filter((release) => !release.draft && !release.prerelease && release.published_at)
      .map((release) => ({
        version: release.tag_name.replace(/^v/, ""),
        date: release.published_at,
        url: release.html_url,
        changes: parseBullets(release.body ?? ""),
      }))
      .filter((release) => release.changes.length > 0);
  } catch {
    return [];
  }
}
