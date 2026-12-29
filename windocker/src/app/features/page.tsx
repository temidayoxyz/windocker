import { site } from "@/data/site";
import DownloadCount from "@/components/DownloadCount";
import Download from "@/components/landing/Download";
import Icon from "@/components/landing/Icon";
import { stats } from "@/data/stats";
export const metadata = {
  title: "Features — Windocker macOS Dock, Menu Bar & Search (Windows)",
  alternates: { canonical: "https://temidayoxyz.github.io/windocker/features/" },
};
export default async function Page() {
  const title = "Features — Windocker macOS Dock, Menu Bar & Search (Windows)";
  const description =
    "Explore every Windocker feature for Windows 11 & 10: native Rust dock, Genie minimize effect, top menu bar, Dynamic Island, Win+S search, and multi-monitor.";
  const canonical = new URL("./features", site.url).href;

  const sections = [
    {
      eyebrow: "Glass Dock",
      heading: "Translucent macOS Dock with Hover Magnification & Liquid Glass",
      summary:
        "Windocker replaces the Windows taskbar with a hardware-accelerated glass dock built on Windows DirectComposition and Direct2D.",
      bullets: [
        "Smooth cursor-driven magnification with customizable icon size (24–96 px), magnified scale, and Compact, Normal, or Spacious density.",
        "Adaptive visual themes including Liquid Glass, Frosted, Dark, and Light presets that follow your Windows theme automatically.",
        "Pin apps, group apps into expandable folders, keep up to three real Recent Apps (automatically filtering out one-shot installers and updaters), and drag files directly onto apps, Downloads, or the Recycle Bin.",
        "Position along the Bottom, Left, or Right edge with configurable screen edge margin and maximized-window distance.",
      ],
    },
    {
      eyebrow: "Window Management",
      heading: "Genie Minimize Effect & Live Window Previews",
      summary:
        "Minimizing and switching windows feels tactile and immediate, without sluggish overlays or visual flicker.",
      bullets: [
        "GPU-accelerated Genie minimize and restore animation folds windows smoothly into their Dock icon at configurable speeds.",
        "Optional live minimized-window thumbnails right beside the Recycle Bin, plus multi-window hover preview cards with quick close buttons.",
        "Native tracking for Win32 programs, Microsoft Store (UWP) apps, Progressive Web Apps, and multi-profile browser windows.",
        "Alt+Tab and Task Switcher integration keeps focus tracking responsive even when the Dock is auto-hidden.",
      ],
    },
    {
      eyebrow: "Top Menu Bar & Island",
      heading: "macOS Top Menu Bar, Dynamic Island & AI Usage Tracker",
      summary:
        "Add a sleek top menu bar to Windows 11 and 10 with system controls, a Dynamic Island media player, and real-time developer AI quotas.",
      bullets: [
        "Active application title, customizable system menu icon (Ring, Windows, macOS, or custom image), system tray indicators (Wi-Fi, Bluetooth, battery, volume, input language), and microphone/camera privacy dots.",
        "Center Dynamic Island in Notch or Bubble style with live album art, playback controls, and a real-time WASAPI music visualizer.",
        "Optional AI coding quota display for Claude Code (plus local Claude Desktop fallback), Codex, OpenCode Go, Gemini CLI (separate Pro & Flash windows), and Antigravity — only active when a supported client is open.",
        "Independent light/dark theme matching and automatic hiding in fullscreen apps.",
      ],
    },
    {
      eyebrow: "Quick Launcher",
      heading: "Spotlight-Style Search for Windows (Win+S)",
      summary:
        "Find apps, folders, and files instantly from anywhere on Windows without touching the mouse.",
      bullets: [
        "Press Win+S (or record your own global shortcut) to open a low-latency Spotlight-style search bar.",
        "Search installed Start Menu apps, UWP apps, custom folders, and user-defined keywords with instant keyboard navigation.",
        "Engineered for zero input lag during fast typing and deletion.",
      ],
    },
    {
      eyebrow: "Multi-Monitor & Gaming",
      heading: "Multi-Monitor Placement, Intelligent Auto-Hide & Gaming Mode",
      summary:
        "Designed for multi-display desks and full-screen gaming without costing frames per second.",
      bullets: [
        "Place the Dock on your primary screen, a specific display, automatically follow your active monitor, or mirror it across all displays.",
        "Three visibility modes: Always Visible, Automatic Auto-Hide, and Intelligent Auto-Hide (hides only when an open window overlaps the Dock).",
        "Automatic fullscreen detection hides both the Dock and Menu Bar during fullscreen games and videos.",
        "Per-display app filtering lets multi-monitor users show either all apps or only windows open on that screen.",
      ],
    },
    {
      eyebrow: "Widgets, Stacks & Safety",
      heading: "Folder Stacks, Weather, Clock, Mascots & Reversible Safety",
      summary:
        "Everyday macOS conveniences paired with a strictly non-destructive Windows integration.",
      bullets: [
        "Pin any folder to open it as a responsive stack with sorting and drag-and-drop support, plus optional Dock weather (Open-Meteo) and clock pills.",
        "Optional event-driven pixel-art mascots (Santa, Crab, Cat, Fox, Capybara, Mochi, Girl) perched on the Dock, where they walk, lift weights and put on their sunglasses.",
        "Zero system file modifications: a lightweight guardian process restores your native Windows taskbar immediately on exit or crash.",
        "100% MIT open source, zero telemetry, 8+ interface languages, and a  per-user installer requiring no administrator rights.",
      ],
    },
  ] as const;

  const breadcrumbs = [
    { name: "Home", href: "/windocker/" },
    { name: "Features", href: "/windocker/features" },
  ];

  const schema = [
    {
      "@type": "WebPage",
      "@id": `${canonical}#page`,
      name: title,
      url: canonical,
      description,
      isPartOf: { "@id": new URL("./#website", site.url).href },
      about: { "@id": new URL("./#app", site.url).href },
      inLanguage: "en",
      speakable: {
        "@type": "SpeakableSpecification",
        cssSelector: ["h1", ".intro-lead", ".feat-summary"],
      },
    },
  ];

  return (
    <div className="docs">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({ "@context": "https://schema.org", "@graph": schema }).replaceAll(
            "<",
            "\\u003c",
          ),
        }}
      />

      <main id="main" className="feat pt-24 pb-10" data-features>
        <div className="prose">
          <header className="intro" data-r>
            <p className="intro-eyebrow">Features</p>
            <h1 className="intro-title">A native macOS Dock and Menu Bar for Windows.</h1>
            <p className="intro-lead">
              Windocker brings hover magnification, the Genie minimize effect, a translucent top
              menu bar, Dynamic Island media controls, and Spotlight-style search to Windows 11 and
              10 — written in native Rust for minimal memory and zero idle CPU.
            </p>
          </header>

          <dl>
            {stats.map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd>
                  {s.value} {s.unit}
                </dd>
              </div>
            ))}
          </dl>

          <div className="feat-grid">
            {sections.map((section, idx) => (
              <article key={idx} className="feat-card" data-r>
                <p className="feat-eyebrow">{section.eyebrow}</p>
                <h2>{section.heading}</h2>
                <p className="feat-summary">{section.summary}</p>
                <ul className="feat-list">
                  {section.bullets.map((bullet, idx) => (
                    <li key={idx}>{bullet}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <section className="feat-cta" data-r>
            <div>
              <p className="feat-eyebrow">Ready in 30 seconds</p>
              <h2>Try Windocker on Windows 11 or 10.</h2>
              <p>
                Free, MIT open source, per-user installer, and 100% reversible. See how Windocker
                stacks up in our <a href="/windocker/compare">Windows dock comparison</a> or check
                every release in the <a href="/windocker/changelog">changelog</a>.
              </p>
            </div>
            <div className="feat-cta-actions">
              <a className="wd-btn wd-btn--primary" href={site.download}>
                Download for Windows
                <DownloadCount />
                <Icon name="arrow-right" size={18} />
              </a>
              <a
                className="feat-secondary"
                href={site.repository}
                target="_blank"
                rel="noopener noreferrer"
              >
                View source on GitHub
                <Icon name="arrow-up-right" size={14} />
              </a>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
