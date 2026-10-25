import { create } from "zustand";

/** Band centre frequencies (Hz); must match EQ_FREQUENCIES in src-tauri/src/audio.rs. */
export const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_MAX_DB = 12;

export const EQ_PRESETS = {
  flat: { label: "Flat", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  bassBoost: { label: "Bass Boost", gains: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0] },
  trebleBoost: { label: "Treble Boost", gains: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6] },
  vocal: { label: "Vocal", gains: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1] },
  rock: { label: "Rock", gains: [5, 4, 2, -1, -2, -1, 2, 3, 4, 4] },
  electronic: { label: "Electronic", gains: [5, 4, 1, 0, -2, 1, 0, 2, 4, 5] },
  acoustic: { label: "Acoustic", gains: [3, 3, 2, 1, 1, 1, 2, 3, 2, 1] },
} as const;

export type EqPresetKey = keyof typeof EQ_PRESETS;
export type EqPreset = EqPresetKey | "custom";

const STORAGE_KEY = "spotidrome.equalizer";

interface StoredEq {
  enabled: boolean;
  gains: number[];
  preset: EqPreset;
}

const DEFAULTS: StoredEq = { enabled: false, gains: [...EQ_PRESETS.flat.gains], preset: "flat" };

function clampGain(g: unknown): number {
  const n = typeof g === "number" && Number.isFinite(g) ? g : 0;
  return Math.max(-EQ_MAX_DB, Math.min(EQ_MAX_DB, n));
}

function loadEq(): StoredEq {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS, gains: [...DEFAULTS.gains] };
    const parsed = JSON.parse(raw) as Partial<StoredEq>;
    const gains = EQ_BANDS.map((_, i) => clampGain(parsed.gains?.[i]));
    const preset =
      parsed.preset === "custom" || (parsed.preset && parsed.preset in EQ_PRESETS)
        ? parsed.preset
        : "custom";
    return { enabled: Boolean(parsed.enabled), gains, preset };
  } catch {
    return { ...DEFAULTS, gains: [...DEFAULTS.gains] };
  }
}

function persist(eq: StoredEq) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(eq));
  } catch {
    // Not fatal: the EQ just won't be remembered next launch.
  }
}

interface EqState extends StoredEq {
  isOpen: boolean;
  setEnabled: (enabled: boolean) => void;
  setGain: (band: number, gain: number) => void;
  applyPreset: (key: EqPresetKey) => void;
  toggleOpen: () => void;
  close: () => void;
}

export const useEqStore = create<EqState>((set, get) => {
  const save = (patch: Partial<StoredEq>) => {
    const { enabled, gains, preset } = { ...get(), ...patch };
    persist({ enabled, gains, preset });
    set(patch);
  };

  return {
    ...loadEq(),
    isOpen: false,

    setEnabled: (enabled) => save({ enabled }),
    setGain: (band, gain) => {
      const gains = [...get().gains];
      gains[band] = clampGain(gain);
      save({ gains, preset: "custom", enabled: true });
    },
    applyPreset: (key) => save({ gains: [...EQ_PRESETS[key].gains], preset: key, enabled: true }),
    toggleOpen: () => set((s) => ({ isOpen: !s.isOpen })),
    close: () => set({ isOpen: false }),
  };
});
