import appIcon from "@/assets/brand/windocker-app.png";
import DownloadCount from "@/components/DownloadCount";
import { signingCredit } from "@/data/policies";
import { download } from "@/data/showcase";
import { site } from "@/data/site";
import { figures } from "@/data/stats";
import Icon from "./Icon";
import "@/styles/Download.css";
export default function Download() {
  const specs = [figures.companions, figures.systems, figures.architecture, figures.admin];
  const commands = download.source.commands.map((line) => `$ ${line}`).join("\n");
  return (
    <>
      {" "}
      <section
        id="download"
        className="wd-section wd-night dl"
        data-showcase
        aria-labelledby="dl-title"
      >
        <div className="dl-bg" aria-hidden="true">
          <span className="dl-bg__a"></span>
          <span className="dl-bg__b"></span>
          <span className="dl-bg__grid"></span>
        </div>

        <div className="wd-wrap">
          <div className="dl-top">
            <div className="dl-lead">
              <div className="dl-lead__top" data-wd-reveal>
                <span className="dl-mark">
                  <span className="dl-mark__aura" aria-hidden="true"></span>
                  <img
                    src={appIcon.src}
                    alt="Windocker app icon"
                    width={56}
                    height={56}
                    className="dl-mark__img"
                  />
                </span>
                <p className="wd-eyebrow">Download · v{site.version}</p>
              </div>

              <h2 id="dl-title" className="wd-h2 dl-title" data-wd-reveal data-delay="60">
                Your new dock is <em>one install away.</em>
              </h2>

              <p className="wd-lead dl-copy" data-wd-reveal data-delay="120">
                A single per-user installer for 64-bit Windows 10 and 11. No admin rights, no setup
                wizard. The dock appears on your desktop and starts with Windows from now on.
              </p>

              <div className="dl-actions" data-wd-reveal data-delay="180">
                <a className="wd-btn wd-btn--mint wd-btn--lg" href={site.download}>
                  <span className="dl-actions__icon">
                    <Icon name="download" size={16} />
                  </span>
                  {download.cta}
                  <DownloadCount className="wd-btn__count" />
                </a>
                <a
                  className="wd-btn wd-btn--dark wd-btn--lg"
                  href={site.releases}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {download.releases}
                  <Icon name="arrow-up-right" size={15} />
                </a>
              </div>

              <ul
                className="dl-meta"
                aria-label="About this download"
                data-wd-reveal
                data-delay="220"
              >
                {download.meta.map((item, idx) => (
                  <li key={idx}>
                    <span className="dl-meta__check" aria-hidden="true">
                      <Icon name="check" size={9} stroke={2.6} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>

              <p className="dl-signing" data-wd-reveal data-delay="260">
                <span>{signingCredit}</span>
                <span className="dl-signing__links">
                  <a href="/windocker/code-signing-policy">Code signing policy</a>
                  <i aria-hidden="true">·</i>
                  <a href="/windocker/privacy">Privacy</a>
                </span>
              </p>
            </div>

            <aside className="dl-card" data-wd-reveal data-delay="140" aria-label="How to install">
              <div className="dl-card__head">
                <span className="dl-card__title">
                  <i aria-hidden="true"></i> Install
                </span>
                <span className="dl-card__hint wd-mono">Three short steps</span>
              </div>

              <ol className="dl-steps">
                {download.steps.map((step, index) => (
                  <li key={index}>
                    <span className="dl-steps__num wd-mono">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="dl-steps__body">
                      <b>{step.title}</b>
                      <p>{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <details className="dl-source">
                <summary>
                  <span>{download.source.summary}</span>
                  <span className="dl-source__icon" aria-hidden="true">
                    <Icon name="chevron-down" size={14} stroke={1.9} />
                  </span>
                </summary>
                <div className="dl-source__body">
                  <p>{download.source.note}</p>
                  <pre>
                    <code>{commands}</code>
                  </pre>
                </div>
              </details>
            </aside>
          </div>

          <ul
            className="dl-figures"
            aria-label="Windocker at a glance"
            data-wd-reveal
            data-delay="100"
          >
            {specs.map((spec, idx) => (
              <li key={idx}>
                <span className="dl-figures__val">
                  <b>{spec.value}</b>
                  {spec.unit && <small className="wd-mono">{spec.unit}</small>}
                </span>
                <span className="dl-figures__label wd-mono">{spec.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
