import { create } from "zustand";

export type ToastKind = "error" | "info";

interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastState {
  toasts: Toast[];
  show: (message: string, kind?: ToastKind) => void;
  dismiss: (id: number) => void;
}

const DISPLAY_MS = 4000;
let nextId = 1;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  show: (message, kind = "info") => {
    const id = nextId++;
    // Keep at most 3 on screen; newest at the bottom.
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, kind, message }] }));
    setTimeout(() => get().dismiss(id), DISPLAY_MS);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** Shows a short error message built from whatever was thrown. */
export function showError(action: string, err: unknown) {
  const detail = err instanceof Error && err.message ? `: ${err.message}` : "";
  useToastStore.getState().show(`${action}${detail}`, "error");
}

export function showInfo(message: string) {
  useToastStore.getState().show(message, "info");
}
