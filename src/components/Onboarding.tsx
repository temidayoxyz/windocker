import { useLayoutEffect, useRef, useState } from "react";
import brandMark from "../../src-tauri/icons/64x64.png";
import { SfSymbol } from "../icons/MacIcons";
import type { Config, ConfigPatch } from "../types";
import "./onboarding.css";

const taskbarOptions: ReadonlyArray<{ mode: Config["taskbarMode"]; label: string; description: string }> = [
  { mode: "untouched", label: "Keep Windows taskbar", description: "Use Windocker alongside it." },
  { mode: "autohide", label: "Auto-hide taskbar", description: "Move to its screen edge to show it." },
  { mode: "hidden", label: "Replace taskbar while running", description: "Quitting Windocker restores it." },
];

interface OnboardingProps {
  shortcut: string | null;
  onComplete: (patch: ConfigPatch) => Promise<boolean>;
}

export function Onboarding({ shortcut, onComplete }: OnboardingProps) {
  const [step, setStep] = useState(1);
  const [taskbarMode, setTaskbarMode] = useState<Config["taskbarMode"]>("untouched");
  const [launchAtStartup, setLaunchAtStartup] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const defaultTaskbarOption = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  useLayoutEffect(() => {
    // Apply the draft after WebView2 has attached every member of the radio group.
    if (defaultTaskbarOption.current) defaultTaskbarOption.current.checked = true;
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const complete = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setError(false);
    try {
      setError(!(await onComplete({ firstLaunchComplete: true, taskbarMode, launchAtStartup })));
    } catch {
      setError(true);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  return (
    <section className="windocker-onboarding" aria-labelledby="onboarding-title">
      <header className="onboarding-header">
        <span className="onboarding-brand">
          <img className="onboarding-brand-mark" src={brandMark} alt="" width={32} height={32} />
          Windocker
        </span>
        <span className="onboarding-progress">
          <span className="onboarding-progress-track" aria-hidden="true"><i data-complete="true" /><i data-complete={step === 2} /></span>
          Step {step} of 2
        </span>
      </header>

      <div className="onboarding-layout">
        <div className="onboarding-illustration" aria-hidden="true">
          <div className="onboarding-desktop">
            <span className="onboarding-desktop-header"><i /><i /><i /></span>
            <span className="onboarding-desktop-window"><SfSymbol name={step === 1 ? "grid" : "search"} size={29} /></span>
            <span className="onboarding-desktop-dock">
              <span><SfSymbol name="grid" size={12} /></span>
              <span><SfSymbol name="folder" size={12} /></span>
              <span><SfSymbol name="terminal" size={12} /></span>
              <span><SfSymbol name="search" size={12} /></span>
            </span>
          </div>
        </div>

        <form className="onboarding-form" autoComplete="off" onSubmit={(event) => {
          event.preventDefault();
          if (step === 1) {
            const mode = new FormData(event.currentTarget).get("windocker-taskbar");
            const option = taskbarOptions.find((choice) => choice.mode === mode);
            if (option) {
              setTaskbarMode(option.mode);
              setStep(2);
            }
          } else void complete();
        }}>
          <h2 ref={heading} id="onboarding-title" tabIndex={-1}>
            {step === 1 ? "Set up your dock" : "Make it easy to find"}
          </h2>
          <p className="onboarding-description">
            {step === 1 ? "Choose how Windocker works with the Windows taskbar." : "You can change these preferences anytime in Settings."}
          </p>

          {step === 1 ? (
            <fieldset className="onboarding-options">
              <legend>Taskbar behavior</legend>
              {taskbarOptions.map(({ mode, label, description }) => (
                <label className="onboarding-option" key={mode}>
                  <input type="radio" name="windocker-taskbar" value={mode} required
                    ref={taskbarMode === mode ? defaultTaskbarOption : undefined}
                    defaultChecked={taskbarMode === mode} />
                  <span><strong>{label}</strong><small>{description}</small></span>
                </label>
              ))}
            </fieldset>
          ) : (
            <div className="onboarding-details">
              <label className="onboarding-option">
                <input type="checkbox" checked={launchAtStartup} disabled={saving} onChange={(event) => setLaunchAtStartup(event.target.checked)} />
                <span><strong>Launch when I sign in</strong><small>Open Windocker automatically with Windows.</small></span>
              </label>
              <ul className="onboarding-tips">
                <li><SfSymbol name="grid" size={14} /><span><strong>System tray</strong> — Open Windocker settings or quit the dock.</span></li>
                <li><SfSymbol name="search" size={14} /><span><strong>Spotlight</strong> — {shortcut ? <>Press <kbd>{shortcut}</kbd> to find apps and run commands.</> : "Open Spotlight from the Windocker tray menu."}</span></li>
              </ul>
            </div>
          )}

          {error && <p className="onboarding-error" role="alert">Windocker couldn’t start with these settings. Your choices are still here. Try again.</p>}

          <div className="onboarding-footer">
            {step === 2 && <button className="onboarding-back" type="button" disabled={saving} onClick={() => { setError(false); setStep(1); }}>Back</button>}
            <button className="onboarding-continue" type="submit" disabled={saving}>
              {step === 1 ? "Continue" : saving ? "Starting Windocker…" : error ? "Try again" : "Start using Windocker"}
              {!saving && <SfSymbol name="chevron" size={13} />}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
