import { site } from "@/data/site";
import { homeFaqs } from "@/data/faq";
import Icon from "./Icon";
import "@/styles/Faq.css";
export default function Faq() {
  const more = [
    {
      kicker: "Compare",
      label: "Windocker vs MyDockFinder, Nexus & RocketDock",
      href: "/windocker/compare",
    },
    {
      kicker: "Features",
      label: "Every Dock, menu bar and search feature",
      href: "/windocker/features",
    },
    {
      kicker: "Guide",
      label: "Make Windows 11 look like a Mac",
      href: "/windocker/make-windows-11-look-like-mac",
    },
  ];
  return (
    <>
      {" "}
      <section id="faq" className="wd-section fq" aria-labelledby="fq-title">
        <span className="fq-glow" aria-hidden="true"></span>

        <div className="wd-wrap fq-grid">
          <div className="fq-intro">
            <p className="wd-eyebrow" data-wd-reveal>
              Questions &amp; answers
            </p>
            <h2 id="fq-title" className="wd-h2 fq-title" data-wd-reveal data-delay="60">
              Straight answers <em>before you install.</em>
            </h2>
            <p className="wd-lead fq-lead" data-wd-reveal data-delay="120">
              Everything Windows users ask about performance, compatibility, safety, and how
              Windocker compares to other macOS docks.
            </p>
          </div>

          <div className="fq-list" data-wd-reveal data-delay="100">
            {homeFaqs.map((item, index) => (
              <details key={index} className="fq-item" name="windocker-faq" open={index === 0}>
                <summary className="fq-q">
                  <span className="fq-num wd-mono" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3>{item.question}</h3>
                  <span className="fq-plus" aria-hidden="true">
                    <Icon name="plus" size={15} stroke={2} />
                  </span>
                </summary>
                <div className="fq-answer faq-answer">
                  <p>{item.answer}</p>
                  {item.link && (
                    <a className="wd-link fq-link" href={item.link.href}>
                      {item.link.label}
                      <Icon name="arrow-right" size={14} />
                    </a>
                  )}
                </div>
              </details>
            ))}
          </div>

          <div className="fq-more" data-wd-reveal data-delay="160">
            <span className="fq-more__kicker wd-mono">Go deeper</span>
            <ul>
              {more.map((item, idx) => (
                <li key={idx}>
                  <a href={item.href}>
                    <span className="fq-more__text">
                      <small className="wd-mono">{item.kicker}</small>
                      <b>{item.label}</b>
                    </span>
                    <span className="fq-more__arrow" aria-hidden="true">
                      <Icon name="arrow-right" size={15} />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="launch" id="download">
          <a className="primary" href={site.download}>
            Download for Windows ↓
          </a>
          <a className="ghost" href="/windocker/download/">
            Installation guide
          </a>
        </div>
      </section>
    </>
  );
}
