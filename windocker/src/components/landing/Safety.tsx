import appIcon from "@/assets/brand/windocker-app.png";
import { safetyFacts, safetyIntro, taskbarIcons } from "@/data/showcase";
import Dock from "./Dock";
import Icon from "./Icon";
import Wallpaper from "./Wallpaper";
import "@/styles/Safety.css";
export default function Safety() {
  const steps = [
    {
      n: "01",
      title: "The taskbar steps aside",
      body: "While Windocker runs, the native Windows taskbar hides and the glass dock and menu bar take its place.",
    },
    {
      n: "02",
      title: "Switch it back",
      body: "Flip the switch off and the Windows taskbar returns — same place, same pinned apps, nothing to set up again.",
    },
    {
      n: "03",
      title: "Everything else stays put",
      body: "Wallpaper, files, shortcuts, and open windows are never moved. Only the bars at the edges of the screen change.",
    },
  ];
  return (
    <>
      {" "}
      <section
        id="safety"
        className="wd-section wd-night sf"
        data-wd-safety
        data-state="off"
        aria-labelledby="sf-title"
      >
        <div className="sf-bg" aria-hidden="true">
          <span className="sf-bg__a"></span>
          <span className="sf-bg__b"></span>
          <span className="sf-bg__grid"></span>
        </div>

        <div className="wd-wrap">
          <div className="wd-section-head wd-section-head--split">
            <div className="sf-head">
              <p className="wd-eyebrow" data-wd-reveal>
                {safetyIntro.eyebrow}
              </p>
              <h2 id="sf-title" className="wd-h2 sf-title" data-wd-reveal data-delay="60">
                Your taskbar is never <em>gone.</em> Just tucked away.
              </h2>
            </div>
            <p className="wd-lead" data-wd-reveal data-delay="120">
              {safetyIntro.lead}
            </p>
          </div>

          <div className="sf-workbench" data-wd-reveal data-delay="80">
            <div
              className="sf-desk"
              data-sf-desk
              data-state="off"
              role="img"
              aria-label="Desktop preview: switching Windocker on swaps the Windows taskbar for the glass dock and menu bar, and switching it off brings the taskbar straight back."
            >
              <Wallpaper variant="dusk" uid="safety" />
              <span className="sf-grain wd-grain" aria-hidden="true"></span>
              <span className="sf-shade" aria-hidden="true"></span>

              <div className="sf-menubar" aria-hidden="true">
                <span className="sf-menubar__brand">
                  <img src={appIcon.src} alt="" width="16" height="16" />
                  <b>Windocker</b>
                  <span className="sf-menubar__menus">
                    <i>File</i>
                    <i>Edit</i>
                    <i>View</i>
                    <i>Window</i>
                  </span>
                </span>
                <span className="sf-menubar__right">
                  <span className="sf-menubar__status">
                    <i></i> Dock active
                  </span>
                  <Icon name="wifi" size={13} />
                  <Icon name="battery" size={15} />
                  <span className="sf-clock wd-mono" data-clock>
                    9:41
                  </span>
                </span>
              </div>

              <Dock className="sf-dock" tips magnify />

              <div className="sf-taskbar" aria-hidden="true">
                <span className="sf-taskbar__apps">
                  <span className="sf-start">
                    <Icon name="windows" size={17} />
                  </span>
                  {taskbarIcons.map((icon, idx) => (
                    <img
                      key={idx}
                      src={icon.src}
                      alt=""
                      width="24"
                      height="24"
                      loading="lazy"
                      decoding="async"
                    />
                  ))}
                </span>
                <span className="sf-taskbar__tray">
                  <Icon name="wifi" size={13} />
                  <Icon name="volume" size={13} />
                  <Icon name="battery" size={15} />
                  <span className="sf-clock wd-mono" data-clock>
                    9:41
                  </span>
                </span>
              </div>

              <span className="sf-frame" aria-hidden="true"></span>
            </div>

            <aside className="sf-panel" aria-label="Reversible taskbar switch">
              <div className="sf-panel__top">
                <span className="sf-panel__kicker wd-mono">Reversible by design</span>
                <span className="sf-chip">
                  <i aria-hidden="true"></i>
                  Windocker <b data-sf-mode>Off</b>
                </span>
              </div>

              <div className="sf-switchrow">
                <span className="sf-switchrow__text">
                  <b id="sf-switch-label">Run Windocker</b>
                  <small>Swap the taskbar for the glass dock and menu bar.</small>
                </span>
                <button
                  type="button"
                  role="switch"
                  className="sf-switch"
                  aria-checked="false"
                  aria-labelledby="sf-switch-label"
                  data-sf-switch
                >
                  <i></i>
                </button>
              </div>

              <p className="sf-status" aria-live="polite">
                <span className="sf-status__dot" aria-hidden="true"></span>
                <span data-sf-status>
                  Windocker is off — the Windows taskbar is back, untouched.
                </span>
              </p>

              <ol className="sf-steps">
                {steps.map((step, idx) => (
                  <li key={idx}>
                    <span className="sf-steps__num wd-mono">{step.n}</span>
                    <span className="sf-steps__body">
                      <b>{step.title}</b>
                      <span>{step.body}</span>
                    </span>
                  </li>
                ))}
              </ol>

              <p className="sf-note">
                <span className="sf-note__icon" aria-hidden="true">
                  <Icon name="shield" size={15} />
                </span>
                <span>
                  No Windows system files are patched, and no registry shell keys are changed.
                </span>
              </p>
            </aside>
          </div>

          <ul className="sf-facts" aria-label="Safety facts">
            {safetyFacts.map((fact, index) => (
              <li key={index} data-wd-reveal data-delay={index * 70}>
                <span className="sf-facts__num wd-mono">{String(index + 1).padStart(2, "0")}</span>
                <b>{fact.title}</b>
                <p>{fact.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
