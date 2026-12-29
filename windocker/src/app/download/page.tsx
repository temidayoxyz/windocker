import Safety from "@/components/landing/Safety";
import Demo from "@/components/Demo";
import { buildFaqSchema, smartScreenFaq, type FaqItem } from "@/data/faq";
import { download } from "@/data/showcase";
import { site } from "@/data/site";
import Download from "@/components/landing/Download";
export const metadata = {
  title: "Download Windocker: Free Mac Dock for Windows 11 & 10",
  alternates: { canonical: "https://temidayoxyz.github.io/windocker/download/" },
};
export default async function Page() {
  // Where "download a Mac dock for Windows" searches, directories and assistants land:
  // the same download as the home page, plus what you need before and after it.
  const title = "Download Windocker: Free Mac Dock for Windows 11 & 10";
  const description =
    "Download Windocker, the free open-source macOS dock and Mac-style taskbar for Windows 11 and 10.  no admin rights, silent install and verifiable builds.";
  const path = "/download";
  const canonical = new URL("." + path, site.url).href;
  const home = new URL("./", site.url).href;

  const requirements = [
    ["Windows", "64-bit Windows 11, or Windows 10 version 1903 or later"],
    ["Installer", "Windocker-Setup.exe,  for your user only"],
    ["Rights", "No administrator rights needed"],
    [
      "Settings window",
      "Uses Microsoft Edge WebView2: Windows 11 includes it, and the installer adds it if it is missing",
    ],
    ["Price", `Free and open source (${site.license}), with no account and no telemetry`],
  ] as const;

  const sections = [
    {
      id: "silent",
      title: "Silent install",
      body: "For scripts and new PCs, run the installer with /S. A silent install keeps an existing configuration or uses the normal defaults, and administrators can preconfigure it in %APPDATA%\\Windocker\\config.json.",
      code: "Windocker-Setup.exe /S",
    },
    {
      id: "verify",
      title: "Verify the installer",
      body: "Every release is built on GitHub Actions from the tagged commit and ships with a software bill of materials. GitHub's attestation proves which workflow and commit built the file you downloaded.",
      code: `gh attestation verify Windocker-Setup.exe --repo ${site.repository.replace("https://github.com/", "")}`,
    },
    {
      id: "updates",
      title: "Updates",
      body: "Windocker checks GitHub for new versions and updates itself, keeping your settings. You can turn the check off in Settings → System. Every version and its notes are in the changelog.",
    },
    {
      id: "uninstall",
      title: "Uninstall",
      body: "Open Windows Settings → Apps → Installed apps, find Windocker and choose Uninstall. The Windows taskbar comes back as it was, because Windocker never changes system files.",
    },
  ] as const;

  const faqs: FaqItem[] = [
    {
      question: "Is Windocker free to download?",
      answer:
        "Yes. Windocker is free and open source under the MIT license: no trial, no paid tier, no ads and no Steam purchase. The installer comes straight from its GitHub releases.",
    },
    smartScreenFaq,
    {
      question: "Where can I download an older version?",
      answer:
        "Every version, with its installer and release notes, stays on the GitHub releases page. The changelog on this site lists what changed in each one.",
    },
  ];

  const breadcrumbs = [
    { name: "Home", href: "/windocker/" },
    { name: "Download", href: path },
  ];

  const schema = [
    {
      "@type": "WebPage",
      "@id": `${canonical}#page`,
      name: title,
      url: canonical,
      description,
      isPartOf: { "@id": `${home}#website` },
      about: { "@id": `${home}#app` },
      mainEntity: { "@id": `${home}#app` },
      inLanguage: "en",
      potentialAction: {
        "@type": "DownloadAction",
        target: site.download,
        object: { "@id": `${home}#app` },
      },
    },
    {
      "@type": "HowTo",
      "@id": `${canonical}#install`,
      name: "How to install Windocker on Windows 11 or Windows 10",
      totalTime: "PT1M",
      supply: [{ "@type": "HowToSupply", name: "A 64-bit Windows 11 or Windows 10 (1903+) PC" }],
      tool: [{ "@type": "HowToTool", name: "Windocker-Setup.exe" }],
      step: download.steps.map((step, index) => ({
        "@type": "HowToStep",
        position: index + 1,
        name: step.title,
        text: step.body,
        url: `${canonical}#download`,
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

      <main id="main" className="dl pt-24" data-dl>
        <div className="prose">
          <header className="intro" data-r>
            <p className="intro-eyebrow">Download</p>
            <h1 className="intro-title">Download Windocker for Windows 11 and 10.</h1>
            <p className="intro-lead">
              The free macOS dock and Mac-style taskbar for Windows, with an optional top menu bar,
              Spotlight-style search and the Genie effect. One small installer, no administrator
              rights, and it is all reversible.
            </p>
          </header>
        </div>

        <Download />
        <Safety />
        <Demo />

        <div className="prose">
          <section className="dl-block" aria-labelledby="requirements-heading" data-r>
            <h2 id="requirements-heading">System requirements</h2>
            <dl className="dl-specs">
              {requirements.map(([term, value]) => (
                <div>
                  <dt>{term}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section
            className="dl-block dl-grid"
            aria-label="Installing, updating and removing Windocker"
          >
            {sections.map((item, idx) => (
              <div key={idx} className="dl-card" id={item.id} data-r>
                <h2>{item.title}</h2>
                <p>{item.body}</p>
                {"code" in item && (
                  <pre>
                    <code>{item.code}</code>
                  </pre>
                )}
              </div>
            ))}
          </section>

          <p className="dl-links" data-r>
            <a href={site.releases} target="_blank" rel="noopener noreferrer">
              All versions on GitHub
            </a>
            {" · "}
            <a href="/windocker/changelog">Changelog</a>
            {" · "}
            <a href="/windocker/make-windows-11-look-like-mac">Make Windows look like macOS</a>
            {" · "}
            <a href="/windocker/compare">Compare docks</a>
          </p>

          <section className="dl-block" aria-labelledby="download-faq-heading" data-r>
            <h2 id="download-faq-heading">Download questions</h2>
            <div className="dl-grid">
              {faqs.map((item, idx) => (
                <div key={idx} className="dl-card">
                  <h3>{item.question}</h3>
                  <p>{item.answer}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
