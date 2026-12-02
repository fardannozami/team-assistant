import type { AgentTokenScope, AiProvider } from "../../api";

export const providerOptions: { id: AiProvider; label: string; help: string; keyUrl?: string }[] = [
  { id: "gemini", label: "Google Gemini", help: "Ada kuota gratis harian. Buat key di Google AI Studio.", keyUrl: "https://aistudio.google.com/apikey" },
  { id: "groq", label: "Groq", help: "Gratis tanpa kartu kredit, dengan batas permintaan per menit dan per hari. Sangat cepat.", keyUrl: "https://console.groq.com/keys" },
  { id: "openai", label: "OpenAI", help: "Berbayar sesuai pemakaian.", keyUrl: "https://platform.openai.com/api-keys" },
  { id: "openrouter", label: "OpenRouter", help: "Satu key untuk banyak model. Tulis model dengan format penyedia/model.", keyUrl: "https://openrouter.ai/keys" },
  { id: "custom", label: "Lainnya", help: "Penyedia lain yang kompatibel dengan API OpenAI (endpoint /chat/completions)." },
];

export const inputClass =
  "w-full px-4 py-3.5 rounded-xl border border-border bg-panel text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none";

export const CHAT_ROLE_OPTIONS = ["Owner", "Admin", "Manager", "PM", "Employee"];
export const SCOPE_OPTIONS: { scope: AgentTokenScope; label: string; ownerOnly: boolean }[] = [
  { scope: "mcp:read", label: "Baca data daily", ownerOnly: false },
  { scope: "ops:read", label: "Ops: status & log", ownerOnly: true },
  { scope: "ops:restart", label: "Ops: restart service", ownerOnly: true },
];
