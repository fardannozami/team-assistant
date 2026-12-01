import type { CheckinConfig, CheckinKind, CheckinQuestion } from "../../api";

export const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
export const META: Record<CheckinKind, { title: string; description: string }> = {
  checkout: {
    title: "Check-out mingguan",
    description: "Menutup minggu: skor minggu ini, pencapaian, tantangan, dan rencana minggu depan.",
  },
  icebreaker: {
    title: "Ice breaking",
    description: "Membuka minggu: kata motivasi, lalu tanya mood (1–5) dan cerita singkat.",
  },
};
export const inputClass =
  "min-h-12 w-full rounded-xl border border-border bg-panel px-4 text-base placeholder-text-dim focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20";

export type Form = {
  kind: CheckinKind;
  saved: boolean;
  isActive: boolean;
  timeOfDay: string;
  timezone: string;
  reminder: number | "" | null;
  closeTime: string;
  weekdays: number[];
  questions: CheckinQuestion[];
};

export function toForm(c: CheckinConfig): Form {
  return {
    kind: c.kind,
    saved: c.id !== null,
    isActive: c.isActive,
    timeOfDay: c.timeOfDay,
    timezone: c.timezone,
    reminder: c.reminderMinutes,
    closeTime: c.closeTime ?? "",
    weekdays: c.weekdays.slice(),
    questions: c.questions.map((q) => ({ ...q })),
  };
}

export function toggleWeekday(days: number[], d: number) {
  const i = days.indexOf(d);
  if (i >= 0) days.splice(i, 1);
  else days.push(d);
}

export function move(list: CheckinQuestion[], i: number, delta: number) {
  const [q] = list.splice(i, 1);
  list.splice(i + delta, 0, q!);
}

export function addQuestion(list: CheckinQuestion[]) {
  list.push({ key: `q_${Date.now().toString(36)}`, text: "", type: "text" });
}

export function summary(f: Form) {
  const days = [...f.weekdays].sort((a, b) => a - b).map((d) => DAYS[d]).join(", ") || "—";
  const reminder = typeof f.reminder === "number" && f.reminder > 0 ? `, pengingat +${f.reminder} mnt` : "";
  const close = f.closeTime ? `, ditutup ${f.closeTime}` : "";
  return `${f.isActive ? "Aktif" : "Nonaktif"} · ${days} jam ${f.timeOfDay} (${f.timezone || "Asia/Jakarta"})${reminder}${close} · ${f.questions.length} pertanyaan`;
}
