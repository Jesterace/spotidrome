import { X } from "lucide-react";
import { useToastStore } from "../store/toastStore";

/** Small messages above the player bar, e.g. "Couldn't save to Your Library". */
export default function Toasts() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-28 left-1/2 z-[70] flex w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2"
      role="status"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-3 rounded-md border px-4 py-3 text-sm shadow-2xl ${
            t.kind === "error"
              ? "border-red-400/40 bg-panel-hover text-red-400"
              : "border-border bg-panel-hover text-text-primary"
          }`}
        >
          <p className="min-w-0 flex-1">{t.message}</p>
          <button
            type="button"
            onClick={() => dismiss(t.id)}
            className="shrink-0 rounded-full p-0.5 text-text-subtle hover:text-text-primary"
            aria-label="Dismiss message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
