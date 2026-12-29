"use client";
import { useState } from "react";
import Icon from "./landing/Icon";
const samples = ["Glass Harbor", "First Light", "Indigo Coast"];
export default function Notch() {
  const [track, setTrack] = useState(0);
  const [playing, setPlaying] = useState(false);
  return (
    <details className="notch-demo">
      <summary>
        <span className="cover" style={{ backgroundPosition: track * 50 + "% center" }} />
        {samples[track]}
        <span className="meter" data-playing={playing} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      </summary>
      <small>Island preview · Silent demo</small>
      <div role="group" aria-label="Simulated media controls">
        <button
          aria-label="Previous sample"
          onClick={() => setTrack((track + samples.length - 1) % samples.length)}
        >
          <Icon name="prev-track" />
        </button>
        <button
          aria-label={playing ? "Pause preview" : "Play preview"}
          onClick={() => setPlaying(!playing)}
        >
          <Icon name={playing ? "pause" : "play"} size={24} />
        </button>
        <button aria-label="Next sample" onClick={() => setTrack((track + 1) % samples.length)}>
          <Icon name="next-track" />
        </button>
      </div>
    </details>
  );
}
