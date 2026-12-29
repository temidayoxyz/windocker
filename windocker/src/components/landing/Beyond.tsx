import appIcon from "@/assets/brand/windocker-app.png";
import claude from "@/assets/usage/claude.svg";
import codex from "@/assets/usage/codex.svg";
import { usageFacts, usageProviders } from "@/data/usage";
import Icon from "./Icon";
import "@/styles/Beyond.css";
export default function Beyond() {
  const menuNotes = [
    {
      title: "Dynamic Island",
      body: "Album art, playback controls and a real-time audio visualizer, hanging from the menu bar.",
    },
    {
      title: "Widgets, weather & clock",
      body: "Glanceable status and a clock that stays in step with your PC, right where you expect it.",
    },
    {
      title: "Yields to fullscreen",
      body: "Steps aside automatically whenever a fullscreen game or video takes over.",
    },
  ];

  const spotlightNotes = [
    {
      title: "One shortcut",
      body: "Press Win + S to open a Spotlight-style search box from anywhere on the desktop.",
    },
    {
      title: "Apps, folders and files",
      body: "Launch what you need and jump to files without reaching for the Start menu.",
    },
    {
      title: "Replaces Windows Search",
      body: "While Spotlight is active, Win + S opens it instead of Windows Search.",
    },
  ];
  return (
    <>
      {" "}
      <section id="beyond" className="wd-section bd-sec" aria-labelledby="bd-title">
        <div className="wd-wrap">
          <div className="wd-section-head wd-section-head--split">
            <div className="bd-head">
              <p className="wd-eyebrow" data-wd-reveal>
                Beyond the dock
              </p>
              <h2 id="bd-title" className="wd-h2" data-wd-reveal data-delay="60">
                More than a shelf <em>of icons.</em>
              </h2>
            </div>
            <p className="wd-lead" data-wd-reveal data-delay="120">
              Optional extras turn the dock into a fuller desktop layer: a macOS-style menu bar,
              Spotlight-style search, and a quiet read on your AI plan usage.
            </p>
          </div>

          <span id="ai-usage" className="bd-anchor" aria-hidden="true"></span>
          <div className="bd" data-wd-tabs data-wd-reveal data-delay="80">
            <span className="bd-glow" aria-hidden="true"></span>
            <span className="bd-grain wd-grain" aria-hidden="true"></span>

            <div className="bd-top">
              <div className="bd-tabs" role="tablist" aria-label="Beyond the dock">
                <button
                  type="button"
                  role="tab"
                  id="bd-tab-menubar"
                  className="bd-tab"
                  aria-selected="true"
                  aria-controls="bd-panel-menubar"
                  tabIndex={0}
                >
                  <Icon name="monitor" size={15} />
                  Menu bar
                </button>
                <button
                  type="button"
                  role="tab"
                  id="bd-tab-spotlight"
                  className="bd-tab"
                  aria-selected="false"
                  aria-controls="bd-panel-spotlight"
                  tabIndex={-1}
                >
                  <Icon name="search" size={15} />
                  Spotlight
                  <span className="bd-tab__key wd-mono">Win S</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  id="bd-tab-usage"
                  className="bd-tab"
                  aria-selected="false"
                  aria-controls="bd-panel-usage"
                  tabIndex={-1}
                  data-tab-anchor="ai-usage"
                >
                  <Icon name="spark" size={13} />
                  AI usage
                </button>
              </div>
              <span className="bd-note wd-mono">Optional extras</span>
            </div>

            <div className="bd-panels">
              <div
                className="bd-panel bm"
                id="bd-panel-menubar"
                role="tabpanel"
                aria-labelledby="bd-tab-menubar"
                tabIndex={0}
              >
                <div className="bm-mock">
                  <div className="bm-bar">
                    <span className="bm-bar__left">
                      <img
                        src={appIcon.src}
                        alt=""
                        width="18"
                        height="18"
                        className="bm-bar__mark"
                      />
                      <b>Windocker</b>
                      <span className="bm-bar__menus" aria-hidden="true">
                        <i>File</i>
                        <i>Edit</i>
                        <i>View</i>
                        <i>Go</i>
                        <i>Window</i>
                      </span>
                    </span>
                    <span className="bm-bar__right">
                      <span className="bm-pill" aria-hidden="true">
                        <Icon name="grid" size={12} />
                        <Icon name="clock" size={12} />
                      </span>
                      <span className="bm-ai" aria-hidden="true">
                        <img src={claude.src} alt="" width="11" height="11" loading="lazy" />
                        <b>46</b>
                        <i></i>
                        <img src={codex.src} alt="" width="11" height="11" loading="lazy" />
                        <b>28</b>
                      </span>
                      <Icon name="wifi" size={14} />
                      <Icon name="battery" size={16} />
                      <span className="bm-clock wd-mono" data-clock>
                        9:41
                      </span>
                    </span>
                  </div>

                  <div className="bm-island" aria-hidden="true">
                    <span className="bm-island__art">
                      <i></i>
                    </span>
                    <span className="bm-island__meta">
                      <b>Daylight</b>
                      <small>Sea Glass · Windocker</small>
                    </span>
                    <span className="wd-eq bm-island__eq">
                      <i></i>
                      <i></i>
                      <i></i>
                      <i></i>
                    </span>
                    <span className="bm-island__controls">
                      <Icon name="prev-track" size={13} />
                      <span className="bm-island__play">
                        <Icon name="play" size={13} />
                      </span>
                      <Icon name="next-track" size={13} />
                    </span>
                    <span className="bm-island__track">
                      <i></i>
                    </span>
                  </div>

                  <span className="bm-caption wd-mono">
                    Dynamic Island · media, visualizer, live progress
                  </span>
                </div>

                <div className="bd-copy">
                  <h3 className="bd-copy__title">A menu bar that earns its place.</h3>
                  <ul className="bd-list">
                    {menuNotes.map((note, idx) => (
                      <li key={idx}>
                        <b>{note.title}</b>
                        <span>{note.body}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div
                className="bd-panel bs"
                id="bd-panel-spotlight"
                role="tabpanel"
                aria-labelledby="bd-tab-spotlight"
                tabIndex={0}
                hidden
              >
                <div className="bs-mock">
                  <div className="bs-palette">
                    <div className="bs-field">
                      <span className="bs-field__icon">
                        <Icon name="search" size={18} />
                      </span>
                      <span className="bs-field__query">
                        wind<span className="bs-caret"></span>
                      </span>
                      <span className="bs-field__key">
                        <span className="wd-key">Win</span>
                        <span className="wd-key">S</span>
                      </span>
                    </div>
                    <ul className="bs-results">
                      <li className="is-active">
                        <span className="bs-res-icon bs-res-icon--app">
                          <img src={appIcon.src} alt="" width="26" height="26" />
                        </span>
                        <span className="bs-res-text">
                          <b>Windocker</b>
                          <small>Application</small>
                        </span>
                        <span className="bs-res-enter wd-mono">Open ↵</span>
                      </li>
                      <li>
                        <span className="bs-res-icon">
                          <Icon name="folder" size={16} />
                        </span>
                        <span className="bs-res-text">
                          <b>Windocker</b>
                          <small>Folder</small>
                        </span>
                        <span className="bs-res-kind wd-mono">Folder</span>
                      </li>
                      <li>
                        <span className="bs-res-icon">
                          <Icon name="terminal" size={16} />
                        </span>
                        <span className="bs-res-text">
                          <b>Terminal</b>
                          <small>Application</small>
                        </span>
                        <span className="bs-res-kind wd-mono">App</span>
                      </li>
                      <li>
                        <span className="bs-res-icon">
                          <Icon name="search" size={16} />
                        </span>
                        <span className="bs-res-text">
                          <b>Search the web for “wind”</b>
                          <small>Web search</small>
                        </span>
                        <span className="bs-res-kind wd-mono">Web</span>
                      </li>
                    </ul>
                  </div>
                  <span className="bs-caption wd-mono">
                    Spotlight-style search · illustrative results
                  </span>
                </div>

                <div className="bd-copy">
                  <h3 className="bd-copy__title">Everything is a shortcut away.</h3>
                  <ul className="bd-list">
                    {spotlightNotes.map((note, idx) => (
                      <li key={idx}>
                        <b>{note.title}</b>
                        <span>{note.body}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div
                className="bd-panel bu"
                id="bd-panel-usage"
                role="tabpanel"
                aria-labelledby="bd-tab-usage"
                tabIndex={0}
                hidden
              >
                <div className="bu-board">
                  <div className="bu-board__head">
                    <span className="bu-board__title">
                      <i className="bu-live"></i> Plan usage
                    </span>
                    <span className="bu-board__hint wd-mono">Example values</span>
                  </div>
                  <ul className="bu-list">
                    {usageProviders.map((provider, idx) => (
                      <li
                        key={idx}
                        className="bu-row"
                        style={{ "--p": provider.color } as React.CSSProperties}
                      >
                        <span className="bu-logo">
                          <img
                            src={provider.logo.src}
                            alt=""
                            width="18"
                            height="18"
                            loading="lazy"
                          />
                        </span>
                        <span className="bu-id">
                          <b>{provider.name}</b>
                          <small>
                            {provider.primary.label} window · {provider.primary.resets}
                          </small>
                        </span>
                        <span className="bu-meter" aria-hidden="true">
                          <i style={{ width: provider.primary.used + "%" }}></i>
                        </span>
                        <span className="bu-val wd-mono">{provider.primary.used}%</span>
                        {provider.secondary && (
                          <span className="bu-sec wd-mono">
                            {provider.secondary.label} <b>{provider.secondary.used}%</b>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="bu-foot">
                    Quotas and reset times come straight from your own signed-in accounts. Windocker
                    stores no credentials.
                  </p>
                </div>

                <div className="bd-copy">
                  <h3 className="bd-copy__title">Know your limits before they hit.</h3>
                  <ul className="bd-list bd-list--dense">
                    {usageFacts.map((fact, idx) => (
                      <li key={idx}>
                        <b>{fact.title}</b>
                        <span>{fact.body}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
