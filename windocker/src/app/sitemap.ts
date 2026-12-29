import { site } from "@/data/site";
export const dynamic = "force-static";
export default function sitemap() {
  return [
    "",
    "features/",
    "compare/",
    "privacy/",
    "code-signing-policy/",
    "download/",
    "changelog/",
    "about/",
    "make-windows-11-look-like-mac/",
  ].map((path) => ({ url: new URL(path, site.url).href }));
}
