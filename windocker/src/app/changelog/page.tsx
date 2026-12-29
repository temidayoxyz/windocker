import { site } from "@/data/site";
import { getReleases } from "@/lib/changelog";
import Icon from "@/components/landing/Icon";
export const metadata = {
  title: "Changelog — Windocker macOS Dock for Windows Releases",
  alternates: { canonical: "https://temidayoxyz.github.io/windocker/changelog/" },
};
export default async function Page() {
  const releases = await getReleases();
  const latest = releases[0];
  const dated = releases.filter((release) => release.date);
  const first = dated.at(-1)?.date;
  const changeCount = releases.reduce((total, release) => total + release.changes.length, 0);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });

  const description = `Every Windocker release for Windows 10 and 11, from v${releases.at(-1)?.version} to v${latest?.version}: new dock features, fixes and AI usage providers.`;
  const canonical = new URL("./changelog", site.url).href;

  const schema = [
    {
      "@type": "CollectionPage",
      "@id": `${canonical}#page`,
      name: "Windocker changelog",
      url: canonical,
      description,
      isPartOf: { "@id": new URL("./#website", site.url).href },
      about: { "@id": new URL("./#app", site.url).href },
      ...(latest?.date && { dateModified: latest.date }),
      mainEntity: {
        "@type": "ItemList",
        itemListElement: releases.map((release, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: `Windocker ${release.version}`,
          url: `${canonical}#v${release.version}`,
        })),
      },
    },
  ];
  const breadcrumbs = [
    { name: "Home", href: "/windocker/" },
    { name: "Changelog", href: "/windocker/changelog" },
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

      <main id="main" className="changelog pt-24 pb-10" data-changelog>
        <div className="prose">
          <header className="intro" data-r>
            <p className="intro-eyebrow">Changelog</p>
            <h1 className="intro-title">Every release, in the open.</h1>
            <p className="intro-lead">
              Windocker ships small and often. Each version below is built from public source and
              published on GitHub.
            </p>
          </header>

          <dl className="cl-stats" data-r>
            <div>
              <dt>Latest</dt>
              <dd>v{latest?.version}</dd>
            </div>
            <div>
              <dt>Releases</dt>
              <dd data-count={releases.length}>{releases.length}</dd>
            </div>
            <div>
              <dt>Changes</dt>
              <dd data-count={changeCount}>{changeCount}</dd>
            </div>
            {first && (
              <div>
                <dt>Since</dt>
                <dd>{formatDate(first)}</dd>
              </div>
            )}
          </dl>

          {releases.length === 0 && (
            <p className="cl-empty" data-r>
              No published releases yet. Each GitHub release appears here automatically.
            </p>
          )}

          <ol className="cl-list" aria-label="Releases">
            <span className="cl-rail" aria-hidden="true">
              <span className="cl-rail-fill" data-rail></span>
            </span>
            {releases.map((release, index) => (
              <li key={index} className="cl-release" id={`v${release.version}`} data-release>
                <div className="cl-when" data-r>
                  <span className="cl-dot" aria-hidden="true" />
                  <a className="cl-version" href={`#v${release.version}`}>
                    v{release.version}
                  </a>
                  {release.date && <time dateTime={release.date}>{formatDate(release.date)}</time>}
                  {index === 0 && <span className="cl-badge">Latest</span>}
                </div>
                <div className="cl-card" data-r>
                  <h2 className="sr-only">Windocker {release.version}</h2>
                  <ul>
                    {release.changes.map((change, idx) => (
                      <li key={idx} dangerouslySetInnerHTML={{ __html: change }} />
                    ))}
                  </ul>
                  <a
                    className="cl-link"
                    href={release.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Release notes and installer
                    <Icon name="arrow-up-right" size={14} />
                  </a>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </main>
    </div>
  );
}
