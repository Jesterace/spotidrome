import { useEffect, useRef, useState } from "react";

interface RangeSliderProps {
  min?: number;
  max: number;
  step?: number;
  value: number;
  /** Called continuously while the value changes (e.g. volume). */
  onChange?: (value: number) => void;
  /**
   * Called once when the user finishes a drag, click or key press (e.g.
   * seeking). While dragging, the slider follows the pointer instead of
   * `value`, so playback updates don't yank the thumb back.
   */
  onCommit?: (value: number) => void;
  disabled?: boolean;
  className?: string;
  ariaLabel: string;
}

export default function RangeSlider({
  min = 0,
  max,
  step = 0.01,
  value,
  onChange,
  onCommit,
  disabled,
  className = "",
  ariaLabel,
}: RangeSliderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const onCommitRef = useRef(onCommit);

  useEffect(() => {
    onCommitRef.current = onCommit;
  });

  // The native "change" event fires once the user lets go (or per key press),
  // unlike React's onChange, which fires on every movement.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    function handleCommit() {
      if (!onCommitRef.current || !el) return;
      onCommitRef.current(Number(el.value));
      setDragValue(null);
    }
    el.addEventListener("change", handleCommit);
    return () => el.removeEventListener("change", handleCommit);
  }, []);

  const shown = dragValue ?? value;
  const range = max - min;
  const percent = range > 0 ? Math.min(100, Math.max(0, ((shown - min) / range) * 100)) : 0;

  return (
    <input
      ref={inputRef}
      type="range"
      min={min}
      max={max}
      step={step}
      value={shown}
      disabled={disabled}
      onChange={(e) => {
        const next = Number(e.target.value);
        if (onCommit) setDragValue(next);
        onChange?.(next);
      }}
      onBlur={() => {
        // Safety net: if a drag ended without a "change" event, don't leave
        // the thumb stuck at the drag position.
        if (dragValue !== null) {
          onCommitRef.current?.(dragValue);
          setDragValue(null);
        }
      }}
      aria-label={ariaLabel}
      className={className}
      style={{
        background: `linear-gradient(to right, var(--color-spotify-green) ${percent}%, var(--color-track) ${percent}%)`,
      }}
    />
  );
}
