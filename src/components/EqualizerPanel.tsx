import { useState } from "react";
import { X } from "lucide-react";
import { usePlayerStore } from "../store/playerStore";
import {
  EQ_BANDS,
  EQ_MAX_DB,
  EQ_PRESETS,
  useEqStore,
  type EqPresetKey,
} from "../store/eqStore";
import RangeSlider from "./RangeSlider";

function bandLabel(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz);
}

function dbLabel(db: number): string {
  if (Math.abs(db) < 0.05) return "0 dB";
  return `${db > 0 ? "+" : ""}${db.toFixed(1)} dB`;
}

export default function EqualizerPanel() {
  const isOpen = useEqStore((s) => s.isOpen);
  const enabled = useEqStore((s) => s.enabled);
  const gains = useEqStore((s) => s.gains);
  const preset = useEqStore((s) => s.preset);
  const setEnabled = useEqStore((s) => s.setEnabled);
  const setGain = useEqStore((s) => s.setGain);
  const applyPreset = useEqStore((s) => s.applyPreset);
  const close = useEqStore((s) => s.close);
  const isNowPlayingOpen = usePlayerStore((s) => s.isNowPlayingOpen);

  // Live dB readout while a slider is being dragged; the sound itself only
  // changes on release, so mpv swaps its filter once per adjustment.
  const [dragging, setDragging] = useState<{ band: number; db: number } | null>(null);

  if (!isOpen || isNowPlayingOpen) return null;

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col gap-4 overflow-y-auto bg-panel p-4 shadow-2xl max-lg:absolute max-lg:right-0 max-lg:top-0 max-lg:z-20 max-lg:h-full">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-text-primary">Equalizer</h2>
        <button
          type="button"
          onClick={close}
          className="rounded-full p-1 text-text-subtle hover:text-text-primary"
          aria-label="Close equalizer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex items-center justify-between rounded-md bg-panel-raised px-3 py-2.5">
        <span className="text-sm font-medium text-text-primary">Equalizer on</span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Equalizer on"
          onClick={() => setEnabled(!enabled)}
          className={`relative h-6 w-11 rounded-full transition ${enabled ? "bg-spotify-green" : "bg-panel-hover"}`}
        >
          <span
            className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
              enabled ? "translate-x-[22px]" : "translate-x-0.5"
            }`}
          />
        </button>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-text-subtle">Preset</span>
        <select
          value={preset}
          onChange={(e) => {
            if (e.target.value !== "custom") applyPreset(e.target.value as EqPresetKey);
          }}
          className="rounded-md border border-border bg-panel-raised px-3 py-2 text-sm text-text-primary outline-none focus:border-spotify-green"
        >
          {(Object.keys(EQ_PRESETS) as EqPresetKey[]).map((key) => (
            <option key={key} value={key}>
              {EQ_PRESETS[key].label}
            </option>
          ))}
          {preset === "custom" && <option value="custom">Custom</option>}
        </select>
      </label>

      <div className={`flex flex-col gap-2 ${enabled ? "" : "opacity-50"}`}>
        {EQ_BANDS.map((hz, band) => {
          const db = dragging?.band === band ? dragging.db : gains[band];
          return (
            <div key={hz} className="flex items-center gap-3 text-xs">
              <span className="w-9 shrink-0 text-right text-text-subtle">{bandLabel(hz)}</span>
              <RangeSlider
                min={-EQ_MAX_DB}
                max={EQ_MAX_DB}
                step={0.5}
                value={gains[band]}
                onChange={(value) => setDragging({ band, db: value })}
                onCommit={(value) => {
                  setDragging(null);
                  setGain(band, value);
                }}
                className="flex-1"
                ariaLabel={`${bandLabel(hz)} Hz gain`}
              />
              <span className="w-14 shrink-0 text-text-faint">{dbLabel(db)}</span>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-text-faint">
        Boosting lowers the overall level by the same amount so loud songs don't distort. Moving a
        slider turns the equalizer on.
      </p>
    </aside>
  );
}
