import type { AiProvider } from "../../api";
import { providerOptions } from "./constants";

export function providerLabel(id: AiProvider | null) {
  return providerOptions.find((p) => p.id === id)?.label ?? "";
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}
