import { footerGroups } from "@/data/navigation";
import { site } from "@/data/site";
import Brand from "../Brand";
import Icon from "./Icon";
import "@/styles/LandingFooter.css";
export default function LandingFooter() {
  return (
    <>
      {" "}
      <footer className="wd-foot">
        <span className="wd-foot__aura" aria-hidden="true"></span>
        <div className="wd-wrap wd-wrap--wide">
          <div className="wd-foot__top">
            <div className="wd-foot__brand">
              <Brand className="wd-foot__logo" />
              <p>{site.tagline} Built in native Rust, free for everyone.</p>
              <p className="wd-foot__meta wd-mono">
                Version {site.version} <i>·</i> {site.license} License <i>·</i> 64-bit Windows 10 &
                11
              </p>
            </div>

            <div className="wd-foot__nav">
              {footerGroups.map((group, idx) => (
                <nav key={idx} aria-label={group.title}>
                  <h2 className="wd-mono">{group.title}</h2>
                  <ul>
                    {group.links.map((link, idx) => (
                      <li key={idx}>
                        <a
                          href={link.href}
                          target={link.external ? "_blank" : undefined}
                          rel={link.external ? "noopener noreferrer" : undefined}
                        >
                          {link.label}
                          {link.external && <Icon name="arrow-up-right" size={11} />}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
          </div>

          <div className="wd-foot__bottom">
            <p>
              © 2026 {site.name}. Independent project; not affiliated with Apple, Microsoft or the
              listed AI providers.
            </p>
            <p className="wd-foot__end">
              <span>Made by the Windocker contributors.</span>
              <a href="#top" className="wd-foot__top-link">
                Back to top
                <span aria-hidden="true">↑</span>
              </a>
            </p>
          </div>
        </div>
      </footer>
    </>
  );
}
