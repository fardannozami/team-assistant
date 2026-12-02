/** Toast bus shared between views and the shell. */
export interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

let nextToastId = 0;
const toastListeners = new Set<(toast: Toast) => void>();

export function addToastListener(listener: (toast: Toast) => void): () => void {
  toastListeners.add(listener);
  return () => toastListeners.delete(listener);
}

export function showToast(
  message: string,
  type: Toast["type"] = "info"
): number {
  const id = (nextToastId += 1);
  const toast: Toast = { id, message, type };
  for (const listener of toastListeners) listener(toast);
  return id;
}
