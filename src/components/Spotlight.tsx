import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { calculate } from "../calculator";
import { SfSymbol } from "../icons/MacIcons";
import type { AppEntry } from "../types";
import { AppIcon } from "./Widgets";
import { findSpotlightApps, rankSpotlightText } from "./spotlightRanking";
import "./spotlight.css";

type Call = (cmd: string, args?: Record<string, unknown>) => Promise<boolean>;

type Choice = {
  id: string;
  label: string;
  detail: string;
  icon: string;
  app?: AppEntry;
} & (
  | { command: string; args?: Record<string, unknown> }
  | { copy: string }
);

const systemActions = [
  { id: "settings", label: "Windocker Settings", aliases: "dock preferences appearance", icon: "grid", command: "open_settings" },
  { id: "task-manager", label: "Open Task Manager", aliases: "taskmgr processes CPU performance", icon: "focus", command: "open_task_manager" },
  { id: "desktop", label: "Show Desktop", aliases: "minimize all windows", icon: "minimize", command: "show_desktop" },
];

export function Spotlight({ apps, onCall, onClose, failureHandledByParent }: {
  apps: AppEntry[];
  onCall: Call;
  onClose: () => void;
  // When the parent already displays command failures (DesktopPanel does),
  // Spotlight must not announce a second, generic alert for the same failure.
  failureHandledByParent?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const titleId = useId();
  const listId = useId();
  const trimmed = query.trim();

  const local = useMemo(() => {
    const actions = systemActions
      .map((action) => ({
        choice: { ...action, detail: "Action" },
        rank: trimmed ? Math.min(rankSpotlightText(action.label, trimmed), rankSpotlightText(action.aliases, trimmed) + 1) : 0,
      }))
      .filter(({ rank }) => Number.isFinite(rank))
      .sort((a, b) => a.rank - b.rank)
      .map(({ choice }) => choice);
    const matches = findSpotlightApps(apps, trimmed).map((app) => ({
      id: "app-" + app.id,
      label: app.name,
      detail: "App",
      icon: "external",
      app,
      command: "launch_app",
      args: { id: app.id },
    }));
    const result = calculate(trimmed);
    const calculation: Choice[] = result === null ? [] : [{
      id: "calculation",
      label: String(result),
      detail: "Copy result",
      icon: "copy",
      copy: String(result),
    }];
    return [...calculation, ...matches, ...actions];
  }, [apps, trimmed]);

  const web: Choice = {
    id: "web",
    label: "Search the web",
    detail: "Browser",
    icon: "search",
    command: "search",
    args: { query: trimmed },
  };
  const choices: Choice[] = trimmed ? [...local, web] : local;
  let active = choices.findIndex(({ id }) => id === selected);
  if (active === -1 && trimmed) active = 0;
  const activeOptionId = active < 0 ? undefined : listId + "-" + active;

  useEffect(() => {
    mounted.current = true;
    input.current?.focus({ preventScroll: true });
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (activeOptionId) list.current?.ownerDocument.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" });
  }, [activeOptionId]);

  const run = async (choice: Choice) => {
    if (busy.current) return;
    busy.current = true;
    setPending(choice.id);
    setStatus("");
    try {
      if ("copy" in choice) {
        await navigator.clipboard.writeText(choice.copy);
        if (mounted.current) {
          setError(null);
          setStatus("Result copied.");
          input.current?.focus({ preventScroll: true });
        }
      } else {
        const success = await onCall(choice.command, choice.args);
        if (!mounted.current) return;
        if (success) {
          onClose();
        } else if (!failureHandledByParent) {
          setError("The action could not be completed. Try again.");
        }
      }
    } catch (err) {
      if (mounted.current) setError(typeof err === "string" ? err : err instanceof Error ? err.message : "The action could not be completed.");
    } finally {
      busy.current = false;
      if (mounted.current) setPending(null);
    }
  };

  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || choices.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const next = active === -1 ? (delta === 1 ? 0 : choices.length - 1) : (active + delta + choices.length) % choices.length;
      setSelected(choices[next].id);
    }
    if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      void run(choices[active]);
    }
  };

  return (
    <section className="windocker-spotlight" aria-labelledby={titleId} role="dialog" aria-modal="true" onKeyDown={(event) => {
      if (event.key === "Escape" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        onClose();
      }
    }}>
      <header className="spotlight-header">
        <h1 id={titleId}>Windocker Spotlight</h1>
        <button className="spotlight-close" type="button" aria-label="Close Spotlight" onClick={onClose}>
          <SfSymbol name="close" size={16} />
        </button>
      </header>
      <div className="spotlight-field">
        <SfSymbol name="search" size={22} />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label="Search apps and actions"
          aria-controls={listId}
          aria-expanded={choices.length > 0}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          spellCheck={false}
          autoComplete="off"
          placeholder="Search apps, actions, or calculate"
          value={query}
          onKeyDown={onInputKey}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(null);
            setStatus("");
            if (!busy.current) setError(null);
          }}
        />
      </div>
      <div className="spotlight-results">
        <p className="spotlight-results-label">{trimmed ? "Results" : "Quick actions"}</p>
        {trimmed && local.length === 0 && <p className="spotlight-empty" role="status">No matching apps or actions.</p>}
        <div className="spotlight-list" role="listbox" aria-label="Spotlight results" id={listId} ref={list} aria-busy={pending !== null}>
          {choices.map((choice, index) => (
            <div
              key={choice.id}
              id={listId + "-" + index}
              className="spotlight-choice"
              role="option"
              aria-selected={active === index}
              aria-disabled={pending !== null || undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void run(choice)}
            >
              <span className="spotlight-choice-icon" aria-hidden="true">
                {choice.app ? <AppIcon app={choice.app} pack="windocker" squircleWrap={false} />
                  : "copy" in choice ? <span className="spotlight-equals">=</span>
                  : <SfSymbol name={choice.icon} size={17} />}
              </span>
              <span className="spotlight-choice-label">{choice.label}</span>
              <span className="spotlight-choice-detail">{pending === choice.id ? "Working…" : choice.detail}</span>
            </div>
          ))}
        </div>
      </div>
      <footer className="spotlight-footer">
        {error ? <span className="spotlight-error" role="alert">{error}</span>
          : status ? <span role="status">{status}</span>
          : <><span><kbd>↑</kbd> <kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Select</span><span><kbd>Esc</kbd> Close</span></>}
      </footer>
    </section>
  );
}
