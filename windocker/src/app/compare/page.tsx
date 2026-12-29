import { buildFaqSchema, type FaqItem } from "@/data/faq";
import { site } from "@/data/site";
import DownloadCount from "@/components/DownloadCount";
import Download from "@/components/landing/Download";
import Icon from "@/components/landing/Icon";
export const metadata = {
  title: "Windocker vs MyDockFinder, Nexus & RocketDock — Windows Docks",
  alternates: { canonical: "https://temidayoxyz.github.io/windocker/compare/" },
};
export default async function Page() {
  const title = "Windocker vs MyDockFinder, Nexus & RocketDock — Windows Docks";
  const description =
    "Objective comparison of the best macOS docks for Windows 11 and 10: Windocker vs MyDockFinder, Winstep Nexus, and RocketDock across price, RAM, and open source.";
  const canonical = new URL("./compare", site.url).href;

  const rows = [
    {
      feature: "Price",
      windocker: "Free ($0)",
      mydockfinder: "Paid (~$5 on Steam)",
      nexus: "Free / Pro (~$25)",
      rocketdock: "Free",
      taskbar: "Built-in",
    },
    {
      feature: "Open source",
      windocker: "Yes (MIT on GitHub)",
      mydockfinder: "No (Closed source)",
      nexus: "No (Closed source)",
      rocketdock: "No (Discontinued)",
      taskbar: "No",
    },
    {
      feature: "Active Windows 11 support",
      windocker: "Yes (Win 10 1903+ & 11)",
      mydockfinder: "Yes",
      nexus: "Yes",
      rocketdock: "No (Last updated 2008)",
      taskbar: "Yes",
    },
    {
      feature: "Architecture",
      windocker: "Native Rust + Win32 + Direct2D",
      mydockfinder: "Closed C++ binary",
      nexus: "Legacy Win32 / GDI",
      rocketdock: "Legacy 32-bit Win32",
      taskbar: "Windows Explorer shell",
    },
    {
      feature: "Idle memory footprint",
      windocker: "Varies by configuration",
      mydockfinder: "Higher (varies by effects)",
      nexus: "~20–50+ MB RAM",
      rocketdock: "~15–30 MB RAM",
      taskbar: "Part of explorer.exe",
    },
    {
      feature: "Genie minimize animation",
      windocker: "Yes (GPU-accelerated)",
      mydockfinder: "Yes",
      nexus: "Limited / Pro tier",
      rocketdock: "No",
      taskbar: "No",
    },
    {
      feature: "macOS top menu bar",
      windocker: "Yes (Optional, built-in)",
      mydockfinder: "Yes",
      nexus: "No (Dock only)",
      rocketdock: "No",
      taskbar: "No",
    },
    {
      feature: "Dynamic Island & AI usage",
      windocker: "Yes (Media, visualizer & AI quotas)",
      mydockfinder: "Media only",
      nexus: "No",
      rocketdock: "No",
      taskbar: "No",
    },
    {
      feature: "Spotlight-style search",
      windocker: "Yes (Win+S launcher)",
      mydockfinder: "No",
      nexus: "No",
      rocketdock: "No",
      taskbar: "Windows Search",
    },
    {
      feature: "Multi-monitor support",
      windocker: "Yes (Primary, active, or mirror)",
      mydockfinder: "Yes",
      nexus: "Multi-dock (Pro)",
      rocketdock: "Limited",
      taskbar: "Yes",
    },
    {
      feature: "Admin rights required",
      windocker: "No ( per-user installer)",
      mydockfinder: "Steam client required",
      nexus: "Yes",
      rocketdock: "Yes",
      taskbar: "N/A",
    },
    {
      feature: "Taskbar safety & recovery",
      windocker: "Guardian auto-restores taskbar",
      mydockfinder: "Manual restart if crash",
      nexus: "Manual toggle",
      rocketdock: "Taskbar stays separate",
      taskbar: "Default",
    },
  ] as const;

  const compareFaqs: FaqItem[] = [
    {
      question: "What is the best free alternative to MyDockFinder on Windows 11?",
      answer:
        "Windocker is a free, MIT open-source alternative to MyDockFinder for Windows 11 and Windows 10. Unlike MyDockFinder, Windocker does not require a Steam purchase or closed-source binaries, while delivering a native Rust glass dock, Genie minimize animations, top menu bar, Dynamic Island media controls, and Spotlight-style search.",
    },
    {
      question: "Is RocketDock still safe or recommended for Windows 11?",
      answer:
        "RocketDock was officially discontinued in 2008 and runs as legacy 32-bit software without modern Windows 11 DPI scaling, DirectComposition glass, or security updates. Modern alternatives like Windocker offer native 64-bit Windows 11 support, active updates, and full reversibility.",
    },
    {
      question: "Which macOS dock for Windows uses the least RAM and CPU?",
      answer: "Windocker uses native Windows composition and can hide during fullscreen games.",
    },
  ];

  const breadcrumbs = [
    { name: "Home", href: "/windocker/" },
    { name: "Compare Docks", href: "/windocker/compare" },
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
        cssSelector: ["h1", ".intro-lead", ".cmp-verdict p"],
      },
    },
    buildFaqSchema(compareFaqs, canonical),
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

      <main id="main" className="cmp pt-24 pb-10" data-compare>
        <div className="prose">
          <header className="intro" data-r>
            <p className="intro-eyebrow">Comparison</p>
            <h1 className="intro-title">Windocker vs other macOS docks for Windows.</h1>
            <p className="intro-lead">
              Choosing a macOS dock for Windows 11 or Windows 10 comes down to resource usage,
              active maintenance, privacy, and whether you want open-source code you can inspect.
              Here is how Windocker compares side by side with MyDockFinder, Winstep Nexus, and
              RocketDock.
            </p>
          </header>

          <section className="cmp-table-wrap" aria-labelledby="comparison-table-heading" data-r>
            <h2 id="comparison-table-heading" className="sr-only">
              Feature comparison table
            </h2>
            <div className="cmp-scroll">
              <table className="cmp-table">
                <thead>
                  <tr>
                    <th scope="col">Criteria</th>
                    <th scope="col" className="is-windocker">
                      Windocker
                    </th>
                    <th scope="col">MyDockFinder</th>
                    <th scope="col">Winstep Nexus</th>
                    <th scope="col">RocketDock</th>
                    <th scope="col">Windows 11 Taskbar</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, idx) => (
                    <tr key={idx}>
                      <th scope="row">{row.feature}</th>
                      <td className="is-windocker">{row.windocker}</td>
                      <td>{row.mydockfinder}</td>
                      <td>{row.nexus}</td>
                      <td>{row.rocketdock}</td>
                      <td>{row.taskbar}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="cmp-grid" aria-label="Head-to-head comparisons">
            <article className="cmp-card" data-r>
              <p className="cmp-label">Free Open-Source Alternative</p>
              <h2>Windocker vs MyDockFinder</h2>
              <p>
                <strong>MyDockFinder</strong> is a popular closed-source macOS dock sold on Steam
                with rich visual effects and Launchpad customization. However, it costs money,
                requires Steam or a closed installer, and cannot be audited for security or
                background behavior.
              </p>
              <p>
                <strong>Windocker</strong> gives you the core macOS experience for free under the
                MIT license: translucent Liquid Glass dock, Genie minimize animations, top menu bar,
                Dynamic Island media controls, Spotlight-style search (<code>Win+S</code>), and
                developer AI usage tracking — built in public Rust with zero telemetry and a
                per-user installer.
              </p>
            </article>

            <article className="cmp-card" data-r>
              <p className="cmp-label">Modern Native Rust vs Legacy Suite</p>
              <h2>Windocker vs Winstep Nexus</h2>
              <p>
                <strong>Winstep Nexus</strong> has been around for decades and offers deep legacy
                theming, widgets, and docklets, with multi-monitor docks and advanced animations
                reserved for the paid Ultimate edition.
              </p>
              <p>
                <strong>Windocker</strong> focuses on clean, modern Windows 11 aesthetics without
                upsells. Every feature — including multi-monitor placement, Genie animations, folder
                stacks, and the optional top menu bar — is included free, running natively through
                Windows DirectComposition.
              </p>
            </article>

            <article className="cmp-card" data-r>
              <p className="cmp-label">Active Windows 11 Support vs 2008 Legacy</p>
              <h2>Windocker vs RocketDock</h2>
              <p>
                <strong>RocketDock</strong> defined Windows docks in the Windows XP and Vista era,
                but development ended in 2008. On modern Windows 11 systems it lacks 64-bit native
                rendering, per-monitor high-DPI crispness, UWP app handling, and active security
                maintenance.
              </p>
              <p>
                <strong>Windocker</strong> is actively maintained for Windows 10 (1903+) and Windows
                11, natively tracks modern Win32, Store (UWP), and browser profile windows, and
                ships frequent open-source releases in its{" "}
                <a href="/windocker/changelog">public changelog</a>.
              </p>
            </article>

            <article className="cmp-card cmp-verdict" data-r>
              <p className="cmp-label">Honest Recommendation</p>
              <h2>Which dock should you choose?</h2>
              <p>
                Choose <strong>Windocker</strong> if you want a fast, free, open-source macOS dock
                for Windows 11 or 10 with a native top menu bar, Genie effect, Spotlight-style
                search, and zero telemetry. If you specifically want a paid Steam app with full
                macOS Launchpad simulation, MyDockFinder is worth a look; if you prefer classic
                heavy widget suites, Winstep Nexus remains an option.
              </p>
              <div className="cmp-actions">
                <a className="wd-btn wd-btn--primary" href={site.download}>
                  Download Windocker (Free)
                  <DownloadCount />
                  <Icon name="arrow-right" size={18} />
                </a>
                <a className="cmp-secondary" href="/windocker/features">
                  Explore all features
                  <Icon name="arrow-right" size={14} />
                </a>
              </div>
            </article>
          </section>

          <section className="cmp-faq" aria-labelledby="compare-faq-heading" data-r>
            <h2 id="compare-faq-heading">Common comparison questions</h2>
            <div className="cmp-faq-grid">
              {compareFaqs.map((item, idx) => (
                <article key={idx} className="cmp-faq-card">
                  <h3>{item.question}</h3>
                  <p>{item.answer}</p>
                </article>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
