import Dock from "./Dock";
import Icon from "./Icon";
import { anatomy, anatomyIntro } from "@/data/showcase";
import "@/styles/Anatomy.css";
export default function Anatomy() {
  const zoneKeys: Record<string, string> = {
    Start: "start",
    "Pinned apps": "pinned",
    "Recent apps": "recent",
    Downloads: "downloads",
    Minimized: "minimized",
    "Recycle Bin": "trash",
  };

  const zones = anatomy.map((group, index) => ({
    key: zoneKeys[group.label] ?? "start",
    label: group.label,
    detail: group.detail,
    index: String(index + 1).padStart(2, "0"),
  }));
  return (
    <>
      {" "}
      <section id="dock" className="wd-section an" aria-labelledby="an-title">
        <div className="wd-wrap">
          <div className="wd-section-head wd-section-head--split">
            <div className="an-head">
              <p className="wd-eyebrow" data-wd-reveal>
                {anatomyIntro.eyebrow}
              </p>
              <h2 id="an-title" className="wd-h2 an-title" data-wd-reveal data-delay="60">
                Everything in its <em>place.</em>
              </h2>
            </div>
            <p className="wd-lead" data-wd-reveal data-delay="120">
              {anatomyIntro.lead}
            </p>
          </div>

          <div className="an-stage" data-wd-anatomy data-wd-reveal data-delay="80">
            <div className="an-canvas">
              <span className="an-canvas__grid" aria-hidden="true"></span>
              <span className="an-canvas__aura" aria-hidden="true"></span>

              <div className="an-readout" aria-live="polite">
                <span className="an-readout__idx wd-mono" data-zone-index>
                  {zones[0].index}
                </span>
                <span className="an-readout__rule" aria-hidden="true"></span>
                <div className="an-readout__text">
                  <h3 className="an-readout__title" data-zone-title>
                    {zones[0].label}
                  </h3>
                  <p className="an-readout__detail" data-zone-detail>
                    {zones[0].detail}
                  </p>
                </div>
              </div>

              <span className="an-tag wd-mono" aria-hidden="true">
                <i></i> Live dock · hover to magnify
              </span>

              <div className="an-dockwrap">
                <Dock anatomy magnify tips className="an-dock" />
                <span className="an-floor" aria-hidden="true"></span>
              </div>
            </div>

            <ol className="an-index" aria-label="Parts of the dock">
              {zones.map((zone, index) => (
                <li key={index}>
                  <button
                    type="button"
                    className={["an-zone", index === 0 && "is-on"].filter(Boolean).join(" ")}
                    data-zone={zone.key}
                    data-index={zone.index}
                    data-label={zone.label}
                    data-detail={zone.detail}
                    aria-pressed={index === 0 ? "true" : "false"}
                  >
                    <span className="an-zone__num wd-mono">{zone.index}</span>
                    <span className="an-zone__name">{zone.label}</span>
                    <span className="an-zone__arrow" aria-hidden="true">
                      <Icon name="arrow-right" size={14} />
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </>
  );
}
