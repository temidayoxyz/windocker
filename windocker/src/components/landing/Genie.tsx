import Dock from "./Dock";
import Icon from "./Icon";
import Wallpaper from "./Wallpaper";
import "@/styles/Genie.css";
export default function Genie() {
  const notes = [
    {
      n: "01",
      title: "Folds, not fades",
      body: "The Genie effect draws a window down into its own dock icon, with nothing left behind on the desktop.",
    },
    {
      n: "02",
      title: "Live thumbnails",
      body: "Optionally keep real previews of minimized windows beside the divider so you always know what is folded away.",
    },
    {
      n: "03",
      title: "Restores the same way",
      body: "Choose a minimized window and it unfolds back out to its place on the desktop, ready to pick up where you left off.",
    },
  ];
  return (
    <>
      {" "}
      <section id="genie" className="wd-night gn" aria-labelledby="gn-title">
        <div className="gn-bg" aria-hidden="true">
          <span className="gn-bg__a"></span>
          <span className="gn-bg__b"></span>
          <span className="gn-bg__grid"></span>
        </div>

        <div className="wd-wrap">
          <div className="wd-section-head wd-section-head--split">
            <div className="gn-head">
              <p className="wd-eyebrow" data-wd-reveal>
                Motion
              </p>
              <h2 id="gn-title" className="wd-h2 gn-title" data-wd-reveal data-delay="60">
                Windows fold <em>into the dock.</em>
              </h2>
            </div>
            <p className="wd-lead" data-wd-reveal data-delay="120">
              Minimize a window and it slips, genie-style, into its icon in the dock. Pick a
              minimized window and it unfolds right back to where it was.
            </p>
          </div>

          <figure className="gn-figure" data-wd-reveal data-delay="80">
            <div className="gn-stage" data-wd-genie>
              <div
                className="gn-scene"
                data-genie-stage
                aria-label="Replay of a window folding into the Photos icon in the dock"
              >
                <Wallpaper variant="dark" uid="genie" />
                <span className="gn-grain wd-grain" aria-hidden="true"></span>

                <div className="gn-bar" aria-hidden="true">
                  <span className="gn-bar__brand">
                    <span className="gn-bar__mark"></span>
                    Windocker
                  </span>
                  <span className="gn-bar__right">
                    <Icon name="wifi" size={13} />
                    <Icon name="battery" size={15} />
                    <span className="gn-bar__clock wd-mono" data-clock>
                      9:41
                    </span>
                  </span>
                </div>

                <div className="gn-window" data-genie-window aria-hidden="true">
                  <div className="gn-window__bar">
                    <span className="gn-lights">
                      <i></i>
                      <i></i>
                      <i></i>
                    </span>
                    <span className="gn-window__name">Notes</span>
                    <span className="gn-window__tools">
                      <Icon name="search" size={11} />
                      <Icon name="sliders" size={11} />
                    </span>
                  </div>
                  <div className="gn-window__body">
                    <div className="gn-window__side">
                      <small>iCloud</small>
                      <i className="is-on"></i>
                      <i></i>
                      <i></i>
                      <i></i>
                    </div>
                    <div className="gn-window__main">
                      <span className="gn-window__kicker wd-mono">Today · 9:41</span>
                      <h3>Ship the dock.</h3>
                      <span className="gn-line" style={{ width: "92%" }}></span>
                      <span className="gn-line" style={{ width: "74%" }}></span>
                      <span className="gn-line" style={{ width: "84%" }}></span>
                      <div className="gn-window__chips">
                        <span>
                          <Icon name="check" size={10} stroke={2.4} /> Genie
                        </span>
                        <span>Native Rust</span>
                      </div>
                    </div>
                  </div>
                </div>

                <Dock target="Photos" className="gn-dock" />
                <span className="gn-badge wd-mono" aria-hidden="true">
                  Genie minimize
                </span>
              </div>

              <figcaption className="gn-control">
                <span className="gn-control__text">
                  <b>Live replay</b>
                  <span>
                    One window folding into the Photos icon, drawn right here in the browser.
                  </span>
                </span>
                <button
                  type="button"
                  className="wd-btn wd-btn--dark wd-btn--sm gn-replay"
                  data-genie-replay
                >
                  <span className="gn-replay__icon">
                    <Icon name="refresh" size={14} />
                  </span>
                  Replay
                </button>
              </figcaption>
            </div>
          </figure>

          <ul className="gn-notes">
            {notes.map((note, index) => (
              <li key={index} data-wd-reveal data-delay={index * 70}>
                <span className="gn-notes__num wd-mono">{note.n}</span>
                <b>{note.title}</b>
                <p>{note.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
