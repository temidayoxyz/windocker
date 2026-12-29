import { buildFaqSchema, type FaqItem } from "@/data/faq";
import { author, organization, site } from "@/data/site";
import DownloadCount from "@/components/DownloadCount";
import Download from "@/components/landing/Download";
import Icon from "@/components/landing/Icon";
export const metadata = {
  title: "How to Make Windows 11 Look Like macOS (Free, Reversible)",
  alternates: {
    canonical: "https://temidayoxyz.github.io/windocker/make-windows-11-look-like-mac/",
  },
};
export default async function Page() {
  // The informational query behind this page ("how to make Windows 11 look like macOS")
  // is answered here once, first-hand, by the people who build the Dock it recommends.
  const title = "How to Make Windows 11 Look Like macOS (Free, Reversible)";
  const description =
    "Make Windows 11 or 10 look like macOS for free: a Mac dock and taskbar, menu bar, Spotlight, Launchpad, Genie effect and wallpapers. No system file patches.";
  const path = "/make-windows-11-look-like-mac";
  const canonical = new URL(path, site.url).href;
  const published = "2026-12-22";
  const modified = "2026-12-22";

  const quickAnswer =
    "You can make Windows 11 or Windows 10 look and work much like macOS in about ten minutes, for free, without patching system files: set Windows to dark or light mode, then install Windocker for the Dock, the top menu bar, Spotlight, Launchpad and the Genie effect. It is all reversible: quit Windocker and the Windows taskbar comes back.";

  const mapping = [
    {
      mac: "Dock with magnification",
      windows: "Taskbar with centered icons, no magnification",
      free: "Windocker's glass Dock, at the bottom, left or right",
    },
    {
      mac: "Menu bar",
      windows: "None",
      free: "Windocker's optional top menu bar: app title, status icons, clock",
    },
    {
      mac: "Spotlight",
      windows: "Windows Search",
      free: "Windocker's Spotlight-style search on Win+S",
    },
    {
      mac: "Launchpad",
      windows: "Start menu",
      free: "Windocker's Launchpad search style, which takes Start's place",
    },
    {
      mac: "Genie minimize",
      windows: "Standard minimize animation",
      free: "Windocker's Genie effect, with three speeds",
    },
    {
      mac: "Now Playing",
      windows: "Media controls in Quick Settings",
      free: "Windocker's island in the menu bar, with album art and controls",
    },
    {
      mac: "Finder icon and Mac-style icon tiles",
      windows: "Windows icons",
      free: "Windocker's icon styles and Finder icon for File Explorer",
    },
    { mac: "Quick Look", windows: "None", free: "Microsoft PowerToys Peek (Ctrl+Space)" },
    {
      mac: "Dark mode and accent color",
      windows: "Built in",
      free: "Windows Settings, no extra app",
    },
  ] as const;

  const steps = [
    {
      name: "Set the look Windows already has",
      text: "Open Windows Settings → Personalization → Colors. Choose Dark or Light mode, turn on Transparency effects and pick an accent color. Then check that Settings → Accessibility → Visual effects → Animation effects is on: the Genie effect uses Windows animations.",
    },
    {
      name: "Install Windocker, a free macOS dock for Windows",
      text: "Download Windocker-Setup.exe and open it. It installs for your user only, without administrator rights. Verify the download against the GitHub release before opening it. The Dock replaces the Windows taskbar and starts with Windows from then on.",
    },
    {
      name: "Shape the Dock like a Mac",
      text: "In Windocker Settings → Dock, choose an icon style (Light, Dark or Tinted tiles), set the File Explorer icon to macOS Finder, and pick the Dock's position and auto-hide. Pin the apps you use and drag to reorder them.",
    },
    {
      name: "Turn on the menu bar",
      text: "In Windocker Settings → Menu bar, turn on the top menu bar. It shows the active app, status icons and the clock. Settings → Island adds media controls with album art in its center.",
    },
    {
      name: "Choose Spotlight, Launchpad or both",
      text: "In Windocker Settings → Search, set Search style to Spotlight, Launchpad or Both. Win+S opens Spotlight. With Launchpad, the Windows key and the Dock's Start button open a grid of Start's pinned apps, and Ctrl+Esc still opens Start.",
    },
    {
      name: "Add the Genie effect",
      text: "In Windocker Settings → Windows, turn on the Genie effect and choose its speed. Windows then fold into their Dock icon when you minimize them.",
    },
    {
      name: "Pick a wallpaper",
      text: "In Windocker Settings → Appearance, choose a wallpaper from the gallery, or turn on Change wallpaper automatically to rotate them.",
    },
    {
      name: "Optional: add Quick Look",
      text: "Install Microsoft PowerToys and turn on Peek. Select a file and press Ctrl+Space to preview it, as Quick Look does with Space on a Mac.",
    },
  ] as const;

  const approaches = [
    {
      name: "Windows Settings only",
      verdict: "Safe, but only skin-deep",
      body: "Dark mode, transparency and a wallpaper get you a calmer desktop, but no Dock, menu bar or Genie effect.",
    },
    {
      name: "A dock app such as Windocker",
      verdict: "What we recommend",
      body: "Adds the parts that make a Mac feel like a Mac and leaves Windows untouched. Windocker is free, open source.",
    },
    {
      name: "Theme patchers",
      verdict: "Use with care",
      body: "Tools that patch Windows theme files can get the closest look, but they change system files and often break after a Windows feature update. Create a restore point first.",
    },
    {
      name: "Paid suites",
      verdict: "An option if you want more",
      body: "MyDockFinder, sold on Steam, simulates more of macOS. See how it and other docks compare with Windocker on price, memory and source code.",
    },
  ] as const;

  const faqs: FaqItem[] = [
    {
      question: "Can Windows 11 look exactly like macOS?",
      answer:
        "Not exactly: Windows keeps its own windows, menus and system apps. What you can get is the parts you touch all day: a Dock with magnification, a top menu bar, Spotlight-style search, Launchpad, the Genie effect and Mac-style icons. Windocker adds all of them for free.",
    },
    {
      question: "How do I get a Mac taskbar on Windows 11?",
      answer:
        "Install a dock that replaces the taskbar, such as Windocker. It hides the Windows taskbar while it runs and shows a macOS-style Dock in its place, with pinned and open apps, folder stacks and the Recycle Bin. Quitting Windocker brings the Windows taskbar back.",
    },
    {
      question: "Is it safe to make Windows look like a Mac?",
      answer:
        "Yes, if you avoid tools that patch system files. Windocker does not modify system files or the registry keys of the Windows shell; a small guardian process restores the Windows taskbar if the Dock quits or crashes, and uninstalling it leaves Windows as it was.",
    },
    {
      question: "Does this work on Windows 10?",
      answer:
        "Yes. Windocker runs on 64-bit Windows 10 version 1903 or later and on Windows 11, and the Windows Settings steps are the same apart from where a few options sit.",
    },
    {
      question: "Will a macOS dock slow down my PC or games?",
      answer:
        "The native dock can hide during fullscreen games and videos. Resource usage varies by configuration.",
    },
    {
      question: "How do I undo it?",
      answer:
        "Right-click an empty part of the Dock and choose Quit Windocker to get the Windows taskbar back right away, or uninstall it from Windows Settings → Apps → Installed apps. The Windows Settings changes are undone on the same pages where you made them.",
    },
  ];

  const breadcrumbs = [
    { name: "Home", href: "/windocker/" },
    { name: "Make Windows 11 look like macOS", href: path },
  ];

  const home = new URL("./", site.url).href;
  const schema = [
    {
      "@type": "TechArticle",
      "@id": `${canonical}#article`,
      headline: "How to make Windows 11 look like macOS",
      description,
      url: canonical,
      mainEntityOfPage: canonical,
      image: new URL(site.ogImage, site.url).href,
      datePublished: published,
      dateModified: modified,
      inLanguage: "en",
      author: { "@id": author.id },
      publisher: { "@id": organization.id },
      isPartOf: { "@id": `${home}#website` },
      about: [{ "@id": `${home}#app` }, { "@type": "Thing", name: "Windows 11 customization" }],
      proficiencyLevel: "Beginner",
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", ".guide-answer"] },
    },
    {
      "@type": "HowTo",
      "@id": `${canonical}#howto`,
      name: "How to make Windows 11 look like macOS",
      description: quickAnswer,
      totalTime: "PT10M",
      estimatedCost: { "@type": "MonetaryAmount", currency: "USD", value: "0" },
      supply: [{ "@type": "HowToSupply", name: "A 64-bit Windows 11 or Windows 10 (1903+) PC" }],
      tool: [{ "@type": "HowToTool", name: "Windocker (free, open source)" }],
      step: steps.map((step, index) => ({
        "@type": "HowToStep",
        position: index + 1,
        name: step.name,
        text: step.text,
        url: `${canonical}#step-${index + 1}`,
      })),
    },
    buildFaqSchema(faqs, canonical),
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

      <main id="main" className="guide pt-24 pb-10" data-guide>
        <div className="prose">
          <article>
            <header className="intro" data-r>
              <p className="intro-eyebrow">Guide</p>
              <h1 className="intro-title">How to make Windows 11 look like macOS.</h1>
              <p className="intro-lead guide-answer">{quickAnswer}</p>
              <p className="guide-byline">
                By <a href="/windocker/about">{author.shortName}</a>, maker of Windocker · Updated{" "}
                <time dateTime={modified}>December 22, 2026</time>
              </p>
            </header>

            <section className="guide-block" aria-labelledby="mapping-heading" data-r>
              <h2 id="mapping-heading">Every macOS feature, and how to get it on Windows</h2>
              <div className="guide-table-wrap">
                <table className="guide-table">
                  <thead>
                    <tr>
                      <th scope="col">On a Mac</th>
                      <th scope="col">Windows 11 out of the box</th>
                      <th scope="col">Free way to get it</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mapping.map((row, idx) => (
                      <tr key={idx}>
                        <th scope="row">{row.mac}</th>
                        <td>{row.windows}</td>
                        <td>{row.free}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="guide-block" aria-labelledby="steps-heading">
              <h2 id="steps-heading" data-r>
                Step by step, in about ten minutes
              </h2>
              <ol className="guide-steps">
                {steps.map((step, index) => (
                  <li key={index} id={`step-${index + 1}`} data-r>
                    <h3>{step.name}</h3>
                    <p>{step.text}</p>
                  </li>
                ))}
              </ol>
              <div className="guide-cta" data-r>
                <a className="wd-btn wd-btn--primary" href={site.download}>
                  Download Windocker (Free)
                  <DownloadCount />
                  <Icon name="arrow-right" size={18} />
                </a>
                <a className="guide-secondary" href="/windocker/download">
                  Requirements and install options
                  <Icon name="arrow-right" size={14} />
                </a>
              </div>
            </section>

            <section className="guide-block" aria-labelledby="approaches-heading">
              <h2 id="approaches-heading" data-r>
                Which way is right for you?
              </h2>
              <div className="guide-grid">
                {approaches.map((item, idx) => (
                  <div key={idx} className="guide-card" data-r>
                    <p className="guide-label">{item.verdict}</p>
                    <h3>{item.name}</h3>
                    <p>{item.body}</p>
                  </div>
                ))}
              </div>
              <p className="guide-note" data-r>
                Compare the docks side by side on{" "}
                <a href="/windocker/compare">
                  Windocker vs MyDockFinder, Winstep Nexus and RocketDock
                </a>
                , or see <a href="/windocker/features">everything Windocker does</a>. We do not
                recommend copying Apple's system fonts: their license only covers Apple devices.
              </p>
            </section>

            <section className="guide-block" aria-labelledby="guide-faq-heading" data-r>
              <h2 id="guide-faq-heading">Questions people ask</h2>
              <div className="guide-grid">
                {faqs.map((item, idx) => (
                  <div key={idx} className="guide-card">
                    <h3>{item.question}</h3>
                    <p>{item.answer}</p>
                  </div>
                ))}
              </div>
            </section>
          </article>
        </div>
      </main>
    </div>
  );
}
