import { request } from "./client";

export interface WhatsAppStatus {
  connected: boolean;
  registered: boolean;
  pairingCode: string | null;
  phone: string | null;
}

export const whatsappApi = {
  status: () => request<WhatsAppStatus>("/whatsapp/status"),

  start: () =>
    request<{ ok: boolean }>("/whatsapp/start", {
      method: "POST",
    }),

  stop: () =>
    request<{ ok: boolean }>("/whatsapp/stop", {
      method: "POST",
    }),

  pair: (phoneNumber: string) =>
    request<{ pairingCode: string }>("/whatsapp/pair", {
      method: "POST",
      body: JSON.stringify({ phoneNumber }),
    }),
};
