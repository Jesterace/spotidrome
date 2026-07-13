interface RangeSliderProps {
  min?: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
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
  disabled,
  className = "",
  ariaLabel,
}: RangeSliderProps) {
  const range = max - min;
  const percent = range > 0 ? Math.min(100, Math.max(0, ((value - min) / range) * 100)) : 0;

  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={ariaLabel}
      className={className}
      style={{
        background: `linear-gradient(to right, var(--color-spotify-green) ${percent}%, var(--color-track) ${percent}%)`,
      }}
    />
  );
}
