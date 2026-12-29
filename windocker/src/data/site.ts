export const site = {
  name: "Windocker",
  tagline: "A glass dock for your Windows desktop.",
  description:
    "A native glass dock for Windows 10 and 11. Organize apps, search files and control music from the menu bar. Choose a desktop companion or keep it quiet.",
  // The deployment domain is not configured in this repository: set the
  // WINDOCKER_SITE_URL environment variable when building the site. Astro
  // falls back to its local dev URL so canonical links never invent a domain.
  url: import.meta.env.SITE ?? "http://localhost:4321",
  ogImage: "/og-image.png",
  ogImageWidth: 1200,
  ogImageHeight: 630,
  // No X/Twitter account is configured for Windocker; the meta tags are
  // omitted while this is empty.
  twitterHandle: "",
  locale: "en_US",
  repository: "https://github.com/temidayoxyz/windocker",
  releases: "https://github.com/temidayoxyz/windocker/releases",
  download: "https://github.com/temidayoxyz/windocker/releases/latest/download/Windocker-Setup.exe",
  issues: "https://github.com/temidayoxyz/windocker/issues",
  // App/previews version; public download links resolve GitHub's published release.
  version: import.meta.env.PUBLIC_APP_VERSION,
  license: "MIT",
  keywords: [
    "macOS dock for Windows",
    "Mac dock for Windows 11",
    "Mac taskbar for Windows",
    "Mac style taskbar for Windows 11",
    "make Windows 11 look like macOS",
    "Launchpad and Spotlight for Windows",
    "Windows 11 dock",
    "Windows 10 dock",
    "free macOS dock Windows",
    "open source Windows dock",
    "MyDockFinder free alternative",
    "Winstep Nexus alternative",
    "RocketDock alternative Windows 11",
    "Genie minimize effect Windows",
    "macOS menu bar for Windows",
    "Rust Windows desktop enhancement",
  ],
} as const;

// Windocker is an independent project: this describes its contributor
// identity, not a company. Upstream provenance lives in NOTICE and LICENSE.
export const author = {
  name: "Windocker contributors",
  shortName: "Windocker",
  role: "Contributors",
  id: "https://github.com/temidayoxyz#person",
  profile: "https://github.com/temidayoxyz",
  github: "https://github.com/temidayoxyz",
} as const;

export const organization = {
  name: "Windocker",
  id: "https://github.com/temidayoxyz/windocker#organization",
  url: "https://github.com/temidayoxyz/windocker",
  github: "https://github.com/temidayoxyz",
  releases: "https://github.com/temidayoxyz/windocker/releases",
  description: "An independent, open-source dock for Windows.",
} as const;
