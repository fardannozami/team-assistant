import { memberRole, type EmployeeLead } from "@repo/shared";
import { appUrl } from "../auth/login-links.js";
import { getAiPolicy } from "../ai/policy.js";
import { resolveAiConfig } from "../ai/settings.js";
import { hermesConfigured } from "../naya/bridge.js";
import { getWhatsAppStatus, sendText } from "../whatsapp/service.js";
import { HttpError } from "../../lib/http-error.js";
import { isOperatorWorkspace } from "../../lib/operator.js";
import { listEmployees } from "./service.js";

// Onboarding over WhatsApp: a new member gets it once added (from the dashboard, the AI assistant or
// ADD EMPLOYEE), and an admin can send it to everyone by hand: each active member gets what their
// role can do here, one person every few seconds. The role is the member's own (Anggota tim), with
// PM & Sales counted as PM (memberRole), as the AI assistant does; other positions add what reaches
// them from Naya.

export type OnboardingGroup = "admin" | "pm" | "employee";

/** What runs in this workspace; a message only mentions what the person can really use. */
export interface OnboardingFeatures {
  /** The AI assistant answers free text (an AI key is set). */
  ai: boolean;
  /** Plain members get the AI assistant too (AI policy). */
  aiForEmployees: boolean;
  /** Naya, the AI team: its Kanban, Konten and the NAYA link. */
  naya: boolean;
  webUrl: string;
}

/** Between two people, on top of the bot's own pacing. */
export const ONBOARDING_GAP_MS = 5_000;

export function onboardingGroup(roleName: string | null, lead?: string | null): OnboardingGroup {
  const role = memberRole(roleName, lead);
  if (role === "Owner" || role === "Admin") return "admin";
  if (role === "PM") return "pm";
  return "employee";
}

const POSITION_LABEL: Record<EmployeeLead, string> = { design: "Lead Design", development: "Lead Development", developer: "Developer", designer: "Designer", pm_sales: "PM & Sales" };

/** What reaches a designer, developer or lead from Naya once the AI hands a card on. */
function positionLines(lead: string | null | undefined): string[] {
  const team = lead === "design" || lead === "designer" ? "desain" : lead === "development" || lead === "developer" ? "development" : null;
  if (!team) return [];
  const lines = [`• Kartu lanjutan ${team} dari tim AI bisa diberikan ke kamu: muncul di Tugas Saya dan kamu dikabari di sini`];
  if (lead === "design" || lead === "development") {
    lines.push(`• Sebagai ${POSITION_LABEL[lead]}, kamu bisa mengatur siapa anggota tim ${team} yang melanjutkan sebuah kartu di Naya`);
  }
  return lines;
}

const STANDUP = [
  "*Standup harian*",
  "• STANDUP – isi standup hari ini (kemarin, hari ini, kendala)",
  "• UBAH STANDUP – ubah standup yang sudah dikirim",
  "• BANTUAN – daftar perintah standup",
];

const NAYA_LINK = "• NAYA – link masuk dashboard Naya (berlaku 10 menit)";
/** How a DISKUSI starts and ends; `canSend`: KIRIM turns it into a task (Owner, Admin, PM). */
function nayaChat(canSend: boolean): string[] {
  return [
    "*Diskusi dengan Naya*",
    "• Mulai: ketik DISKUSI, atau langsung dengan topiknya, mis. _DISKUSI ide konten bulan ini_",
    "• Selama diskusi berjalan, semua pesanmu dijawab Naya",
    ...(canSend ? ["• Mau dijadikan tugas? Ketik KIRIM: Naya merangkum obrolannya dan mengirimnya ke Kanban"] : []),
    "• Selesai: ketik STOP",
    "• Diskusi tutup sendiri setelah 30 menit tanpa pesan; ketik LANJUT untuk membukanya lagi (paling lama 24 jam)",
  ];
}
const NAYA_TUGAS = "• TUGAS <judul> – bahas tugas langsung dengan Naya, lalu ketik KIRIM untuk mengirimnya ke Kanban atau BATAL untuk membatalkan";

function section(title: string, lines: string[]): string[] {
  return lines.length ? ["", title, ...lines] : [];
}

export function onboardingText(name: string, roleName: string | null, features: OnboardingFeatures, lead?: string | null): string {
  const group = onboardingGroup(roleName, lead);
  const role = memberRole(roleName, lead) ?? "Employee";
  const position = lead && lead in POSITION_LABEL && POSITION_LABEL[lead as EmployeeLead] !== role ? `, posisi *${POSITION_LABEL[lead as EmployeeLead]}*` : "";
  const { ai, naya } = features;
  const web = features.webUrl.replace(/\/$/, "");
  const head = [`Halo ${name} 👋`, `Kamu terdaftar sebagai *${role}*${position} di Team Assistant. Ini yang bisa kamu lakukan lewat WhatsApp ini:`];
  // Admins run the team; their own standup is left out of their onboarding.
  const standup = ["", ...STANDUP];
  const chat = (canSend: boolean) => (naya ? ["", ...nayaChat(canSend)] : []);

  if (group === "admin") {
    return [
      ...head,
      ...section("*Kelola tim*", [
        "• MENU – semua perintah admin: tambah karyawan, ganti nomor, jadwal & pengingat standup",
        "• START STANDUP – kirim prompt standup ke semua sekarang",
        "• REPORT TODAY / REPORT WEEKLY – laporan standup",
        ...(ai ? ["• Atau tulis biasa ke asisten AI, mis. \"siapa yang belum standup hari ini?\", \"liburkan standup tanggal 24\". Setiap perubahan dikonfirmasi dulu dengan YA/TIDAK."] : []),
      ]),
      ...section("*Tim AI Naya*", naya ? [
        ...(ai ? ["• Brainstorm dengan asisten AI di sini, lalu bilang \"jadikan tugas\" (masuk Kanban Naya) atau \"buatkan kontennya\" (masuk menu Konten: post, blog, reel)"] : []),
        NAYA_TUGAS,
        NAYA_LINK,
      ] : []),
      ...chat(true),
      "",
      `Panduan lengkap di dashboard web: ${web}/?page=guide`,
    ].join("\n");
  }

  if (group === "pm") {
    return [
      ...head,
      ...standup,
      ...section("*Tim AI Naya*", naya ? [
        ...(ai ? ["• Brainstorm dengan asisten AI di sini, lalu bilang \"jadikan tugas\" untuk mengirimnya ke Kanban Naya"] : []),
        NAYA_TUGAS,
        "• JOB – buka Job Analyzer (nilai lowongan freelance & draft proposal)",
        NAYA_LINK,
      ] : []),
      ...chat(true),
    ].join("\n");
  }

  return [
    ...head,
    ...standup,
    ...(ai && features.aiForEmployees ? ["• Atau tanya asisten AI soal standup-mu sendiri, jadwal, dan hari libur"] : []),
    ...section("*Tim AI Naya*", naya ? [...(positionLines(lead).length ? positionLines(lead) : ["• Tugas dari tim AI yang kamu pegang muncul di Tugas Saya"]), NAYA_LINK] : []),
    ...chat(false),
  ].join("\n");
}

async function featuresOf(workspaceId: string): Promise<OnboardingFeatures> {
  const ai = process.env.AI_ENABLED !== "false" && (await resolveAiConfig(workspaceId)) !== null;
  return {
    ai,
    aiForEmployees: ai && (await getAiPolicy(workspaceId)).allowEmployees,
    naya: appUrl("naya") !== null && hermesConfigured() && isOperatorWorkspace(workspaceId),
    webUrl: process.env.WEB_URL ?? "http://localhost:3000",
  };
}

/**
 * The onboarding for a member just added, sent in the background: a bot that is not connected, or a
 * failed send, never fails adding them. Whether it is on its way.
 */
export function onboardNewMember(workspaceId: string, member: { name: string; phone: string; roleName: string | null; lead?: string | null; isActive: boolean } | null | undefined): boolean {
  if (!member?.isActive || !getWhatsAppStatus(workspaceId).connected) return false;
  void featuresOf(workspaceId)
    .then((features) => sendText(workspaceId, `${member.phone}@s.whatsapp.net`, onboardingText(member.name, member.roleName, features, member.lead)))
    .catch((error) => console.error("Failed to send onboarding to", member.phone, error));
  return true;
}

/** Workspaces whose onboarding is still going out: a second click would send everything twice. */
const sending = new Set<string>();

/**
 * Starts sending the onboarding to every active member, one every ONBOARDING_GAP_MS, and returns
 * at once with how many get it per group. The sending goes on in the background.
 */
export async function sendOnboarding(workspaceId: string, gapMs = ONBOARDING_GAP_MS) {
  if (!getWhatsAppStatus(workspaceId).connected) throw new HttpError(409, "WhatsApp workspace ini belum terhubung.");
  if (sending.has(workspaceId)) throw new HttpError(409, "Onboarding masih dikirim. Tunggu sampai selesai.");
  const members = await listEmployees(workspaceId, { active: true });
  const features = await featuresOf(workspaceId);
  const groups: Record<OnboardingGroup, number> = { admin: 0, pm: 0, employee: 0 };
  for (const member of members) groups[onboardingGroup(member.roleName, member.lead)] += 1;

  sending.add(workspaceId);
  void (async () => {
    try {
      for (const [index, member] of members.entries()) {
        if (index > 0) await new Promise((resolve) => setTimeout(resolve, gapMs));
        await sendText(workspaceId, `${member.phone}@s.whatsapp.net`, onboardingText(member.name, member.roleName, features, member.lead)).catch((error) =>
          console.error("Failed to send onboarding to", member.phone, error),
        );
      }
    } finally {
      sending.delete(workspaceId);
    }
  })();
  return { queued: members.length, groups, seconds: Math.max(0, members.length - 1) * Math.round(gapMs / 1000) };
}
