import appIcon from "@/assets/brand/windocker-app.png";
import { author, organization, site } from "@/data/site";
import { getBuildDownloadCount } from "@/lib/downloads";
import DownloadCount from "@/components/DownloadCount";
import Download from "@/components/landing/Download";
import Icon from "@/components/landing/Icon";
export const metadata = {
  title: "About Windocker — Open-Source macOS Dock for Windows",
  alternates: { canonical: "https://temidayoxyz.github.io/windocker/about/" },
};
export default async function Page() {
  const hasDownloadSeed = (await getBuildDownloadCount()) !== null;

  const description = `Windocker is a free, open-source macOS-style dock for Windows, published by ${organization.name}.`;
  const canonical = new URL("./about", site.url).href;

  const makerLinks = [
    { label: "GitHub", href: author.github },
    { label: "Windocker repository", href: site.repository },
  ];

  const facts: { label: string; value: string; href?: string }[] = [
    { label: "License", value: site.license },
    { label: "Written in", value: "Rust" },
    { label: "Runs on", value: "Windows 10 and 11" },
    { label: "Current version", value: "Latest release", href: `${site.releases}/latest` },
  ];

  const schema = [
    {
      "@type": "AboutPage",
      "@id": `${canonical}#page`,
      name: "About Windocker",
      url: canonical,
      description,
      isPartOf: { "@id": new URL("./#website", site.url).href },
      about: { "@id": new URL("./#app", site.url).href },
      author: { "@id": author.id },
      publisher: { "@id": organization.id },
    },
    {
      "@type": "SoftwareSourceCode",
      "@id": `${site.repository}#code`,
      name: "Windocker source code",
      codeRepository: site.repository,
      programmingLanguage: "Rust",
      license: `${site.repository}/blob/main/LICENSE`,
      author: { "@id": author.id },
      publisher: { "@id": organization.id },
      targetProduct: { "@id": new URL("./#app", site.url).href },
    },
  ];
  const breadcrumbs = [
    { name: "Home", href: "/windocker/" },
    { name: "About", href: "/windocker/about" },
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

      <main id="main" className="about pt-24 pb-10" data-about>
        <div className="prose">
          <header className="intro" data-r>
            <img width="84" src={appIcon.src} alt="Windocker app icon" className="about-icon" />
            <p className="intro-eyebrow">About</p>
            <h1 className="intro-title">Open source. Built in the open.</h1>
            <p className="intro-lead">
              Windocker is a free dock for Windows that feels like the one on a Mac.
            </p>
          </header>

          <section className="about-grid" aria-label="Who makes Windocker">
            <article className="about-card about-maker" data-r>
              <p className="about-label">The project</p>
              <div className="about-person">
                <img
                  src={`${author.github}.png?size=160`}
                  alt={author.name}
                  width="80"
                  height="80"
                  loading="lazy"
                  decoding="async"
                  className="about-avatar"
                />
                <div>
                  <h2>{author.name}</h2>
                  <p className="about-meta">{author.role}</p>
                </div>
              </div>
              <p>
                Windocker is developed in the open: the native dock in Rust, the Settings app, the
                website and the release pipeline all live in one repository on GitHub.
              </p>
              <ul className="about-links">
                {makerLinks.map((link, idx) => (
                  <li key={idx}>
                    <a href={link.href} target="_blank" rel="noopener noreferrer me">
                      {link.label}
                      <Icon name="arrow-up-right" size={12} />
                    </a>
                  </li>
                ))}
              </ul>
            </article>

            <article className="about-card" data-r>
              <p className="about-label">Published by</p>
              <h2>{organization.name}</h2>
              <p>
                {organization.description} Its source code, releases and issue tracker are hosted on
                GitHub.
              </p>
              <ul className="about-links">
                <li>
                  <a href={organization.url} target="_blank" rel="noopener noreferrer">
                    Repository
                    <Icon name="arrow-up-right" size={12} />
                  </a>
                </li>
                <li>
                  <a href={organization.releases} target="_blank" rel="noopener noreferrer">
                    Releases
                    <Icon name="arrow-up-right" size={12} />
                  </a>
                </li>
                <li>
                  <a href={organization.github} target="_blank" rel="noopener noreferrer">
                    GitHub
                    <Icon name="arrow-up-right" size={12} />
                  </a>
                </li>
              </ul>
            </article>
          </section>

          <section className="about-card about-open" aria-labelledby="open-source" data-r>
            <div>
              <p className="about-label">Open source</p>
              <h2 id="open-source">Read it, build it, change it.</h2>
              <p>
                All of Windocker is on GitHub under the {site.license} license. You can build the
                installer from source, read exactly what it sends over the network, and send a fix.
                Community pull requests already ship in releases.
              </p>
              <div className="about-actions">
                <a className="wd-btn wd-btn--primary" href={site.repository}>
                  View the source
                  <Icon name="github" size={18} />
                </a>
                <a className="about-secondary" href="/windocker/changelog">
                  Read the changelog
                  <Icon name="arrow-right" size={14} />
                </a>
              </div>
            </div>
            <dl className="about-facts">
              {facts.map((fact, idx) => (
                <div key={idx}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.href ? <a href={fact.href}>{fact.value}</a> : fact.value}</dd>
                </div>
              ))}
              <div data-download-container hidden={!hasDownloadSeed}>
                <dt>Downloads</dt>
                <dd>
                  <DownloadCount variant="inline" format="full" />
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </main>
    </div>
  );
}
