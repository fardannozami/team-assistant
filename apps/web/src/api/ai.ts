import { API_BASE, request } from "./client";

export type AiProvider = "gemini" | "groq" | "openai" | "openrouter" | "custom";

export interface AiSettings {
  configured: boolean;
  provider: AiProvider | null;
  baseUrl: string | null;
  model: string | null;
  apiKeyHint: string | null;
  updatedAt: string | null;
  sharedKeyAvailable: boolean;
  providers: Record<AiProvider, { baseUrl: string; model: string; models: { id: string; note: string }[] }>;
}

export interface SaveAiSettingsInput {
  provider: AiProvider;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
}

export interface AiPolicy {
  allowEmployees: boolean;
  employeeDailyLimit: number;
  workspaceDailyLimit: number;
}

export interface AiUsage {
  today: number;
  week: { name: string; messages: number; tokens: number; today: number }[];
}

export const aiApi = {
  policy: () => request<{ policy: AiPolicy; usage: AiUsage }>("/ai/policy"),

  savePolicy: (patch: Partial<AiPolicy>) =>
    request<{ policy: AiPolicy }>("/ai/policy", {
      method: "PUT",
      body: JSON.stringify(patch),
    }),

  settings: () => request<AiSettings>("/ai/settings"),

  save: (input: SaveAiSettingsInput) =>
    request<{ settings: AiSettings; warning: string | null }>("/ai/settings", {
      method: "PUT",
      body: JSON.stringify(input),
    }),

  remove: () =>
    request<AiSettings>("/ai/settings", {
      method: "DELETE",
    }),
};

export interface AgentToken {
  id: string;
  name: string;
  tokenHint: string;
  scopes: string[];
  lastUsedAt: string | null;
  createdAt: string;
}

// Tokens Hermes agents (Naya's AI team) use to read daily data over MCP.
export interface NayaAgent {
  profile: string;
  displayName: string;
  description: string | null;
  chatRoles: string[];
  isLead: boolean;
  hasKey: boolean;
  apiKeyHint: string | null;
}
export type AgentTokenScope = "mcp:read" | "ops:read" | "ops:restart";

// Naya (naya.digdaya.co): the Hermes agents people chat with, and the tokens agents use for MCP.
export const nayaApi = {
  agents: () => request<NayaAgent[]>("/naya/agents"),

  saveAgent: (profile: string, input: { displayName: string; description?: string | null; apiKey?: string; chatRoles: string[]; isLead: boolean }) =>
    request<NayaAgent>(`/naya/agents/${encodeURIComponent(profile)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),

  removeAgent: (profile: string) =>
    request<{ ok: true }>(`/naya/agents/${encodeURIComponent(profile)}`, {
      method: "DELETE",
    }),

  tokens: () => request<AgentToken[]>("/naya/tokens"),

  createToken: (name: string, scopes: AgentTokenScope[] = ["mcp:read"]) =>
    request<{ id: string; token: string }>("/naya/tokens", {
      method: "POST",
      body: JSON.stringify({ name, scopes }),
    }),

  revokeToken: (id: string) =>
    request<{ ok: true }>(`/naya/tokens/${id}`, {
      method: "DELETE",
    }),

  mcpUrl: `${API_BASE}/mcp`,
};
