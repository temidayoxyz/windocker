import { customizeIntro } from "@/data/showcase";
import Dock from "./Dock";
import Icon from "./Icon";
import Wallpaper from "./Wallpaper";
import "@/styles/Studio.css";
export default function Studio() {
  const themes = [
    { key: "light", label: "Light", wall: "light" },
    { key: "dark", label: "Dark", wall: "dark" },
    { key: "frosted", label: "Frosted glass", wall: "frost" },
    { key: "liquidGlass", label: "Liquid Glass", wall: "dusk" },
  ] as const;

  const positions = [
    { key: "bottom", label: "Bottom", bar: "M4.2 9.8h7.6" },
    { key: "left", label: "Left", bar: "M5 6.2v5.8" },
    { key: "right", label: "Right", bar: "M11 6.2v5.8" },
  ] as const;
  return (
    <>
      {" "}
      <section id="customize" className="wd-section st" aria-labelledby="st-title">
        <div className="wd-wrap">
          <div className="wd-section-head wd-section-head--split">
            <div className="st-head">
              <p className="wd-eyebrow" data-wd-reveal>
                {customizeIntro.eyebrow}
              </p>
              <h2 id="st-title" className="wd-h2" data-wd-reveal data-delay="60">
                Make it <em>yours.</em>
              </h2>
            </div>
            <p className="wd-lead" data-wd-reveal data-delay="120">
              {customizeIntro.lead}
            </p>
          </div>

          <div className="st-workbench" data-wd-customize data-wd-reveal data-delay="80">
            <div className="st-preview">
              <div
                className="st-stage"
                data-cu-stage
                data-theme="liquidGlass"
                data-position="bottom"
              >
                {themes.map((theme, idx) => (
                  <div key={idx} className="st-wall" data-wall={theme.wall}>
                    <Wallpaper variant={theme.wall} uid={`cu-${theme.wall}`} />
                  </div>
                ))}
                <span className="st-shade" aria-hidden="true"></span>

                <div className="st-menubar" aria-hidden="true">
                  <b>Windocker</b>
                  <span className="st-menubar__right">
                    <span className="st-menubar__dot"></span>
                    <span data-clock>9:41</span>
                  </span>
                </div>

                <Dock set="studio" className="st-dock" data-cu-dock />
                <span className="st-frame" aria-hidden="true"></span>
              </div>

              <div className="st-preview__foot">
                <span className="st-preview__label wd-mono">
                  <i></i> Live preview
                </span>
                <span className="st-preview__summary" data-cu-summary>
                  Liquid Glass · Bottom · 48 px
                </span>
              </div>
            </div>

            <div className="st-panel">
              <div className="st-group">
                <div className="st-group__head">
                  <span className="st-group__num wd-mono">01</span>
                  <b>Appearance</b>
                  <small>Dock theme</small>
                </div>
                <div className="st-themes" role="group" aria-label="Theme">
                  {themes.map((theme, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={["st-theme", theme.key === "liquidGlass" && "is-on"]
                        .filter(Boolean)
                        .join(" ")}
                      data-theme-btn={theme.key}
                      aria-pressed={theme.key === "liquidGlass" ? "true" : "false"}
                    >
                      <span className="st-swatch" aria-hidden="true" />
                      <span className="st-theme__label">
                        {theme.label}
                        <span className="st-theme__check">
                          <Icon name="check" size={12} stroke={2.2} />
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="st-group">
                <div className="st-group__head">
                  <span className="st-group__num wd-mono">02</span>
                  <b>Screen position</b>
                  <small>Where the dock sits</small>
                </div>
                <div className="st-seg" role="group" aria-label="Dock screen position">
                  {positions.map((pos, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={["st-pos", pos.key === "bottom" && "is-on"]
                        .filter(Boolean)
                        .join(" ")}
                      data-pos-btn={pos.key}
                      aria-pressed={pos.key === "bottom" ? "true" : "false"}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                      >
                        <rect
                          x="1.8"
                          y="2.6"
                          width="12.4"
                          height="9.4"
                          rx="2"
                          stroke="currentColor"
                          strokeWidth="1.3"
                        />
                        <path
                          d={pos.bar}
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                        />
                      </svg>
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="st-group st-group--controls">
                <div className="st-slider">
                  <div className="st-slider__head">
                    <label htmlFor="st-size">Icon size</label>
                    <output className="st-slider__out wd-mono" htmlFor="st-size" data-size-out>
                      48 px
                    </output>
                  </div>
                  <input
                    id="st-size"
                    className="st-range"
                    type="range"
                    min="32"
                    max="96"
                    step="2"
                    defaultValue="48"
                    data-size
                  />
                  <div className="st-slider__scale wd-mono" aria-hidden="true">
                    <span>32</span>
                    <span>64</span>
                    <span>96</span>
                  </div>
                </div>

                <div className="st-toggle">
                  <span className="st-toggle__text">
                    <b>Magnification</b>
                    <small>Icons grow as the pointer passes over them.</small>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    className="st-switch is-on"
                    aria-checked="true"
                    aria-label="Magnification"
                    data-magnify-toggle
                  >
                    <i></i>
                  </button>
                </div>
              </div>

              <div className="st-foot">
                <p>Preview may scale to fit. Each control mirrors a real Windocker setting.</p>
                <button type="button" className="st-reset" data-cu-reset>
                  <Icon name="refresh" size={13} />
                  Reset
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
