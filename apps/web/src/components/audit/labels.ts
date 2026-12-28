/** Same ids as AUDIT_AREAS in @repo/shared, which the API filters on. */
export const AREAS: { id: string; label: string }[] = [
  { id: "auth", label: "Masuk" },
  { id: "user", label: "Pengguna" },
  { id: "employee", label: "Anggota" },
  { id: "team", label: "Tim" },
  { id: "schedule", label: "Jadwal" },
  { id: "standup", label: "Standup" },
  { id: "checkin", label: "Check-in" },
  { id: "calendar", label: "Hari libur" },
  { id: "project", label: "Project" },
  { id: "fee", label: "Fee" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "ai", label: "AI" },
  { id: "integration", label: "GitHub & Figma" },
  { id: "naya", label: "Naya" },
  { id: "ops", label: "Server" },
];

/** Same values as AUDIT_SOURCES in @repo/shared. */
export const SOURCES: { id: string; label: string }[] = [
  { id: "web", label: "Dashboard" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "ai", label: "AI" },
  { id: "mcp", label: "Agent (token API)" },
  { id: "system", label: "Sistem" },
];

export function sourceLabel(source: string | null): string | null {
  return SOURCES.find((s) => s.id === source)?.label ?? null;
}

/** Who did it: the dashboard account, else the member on WhatsApp, else the system. */
export function actorName(e: { actor: { name: string | null; email: string } | null; employee: { name: string } | null }): string {
  if (e.actor) return e.actor.name || e.actor.email;
  return e.employee?.name ?? "Sistem";
}

const ACTION_LABEL: Record<string, string> = {
  "auth.login": "masuk",
  "auth.register": "mendaftar",
  "auth.invite_accepted": "menerima undangan",
  "user.update": "mengubah pengguna",
  "user.employee.link": "menghubungkan akun ke anggota",
  "user.invite": "mengundang pengguna",
  "user.invite.revoke": "membatalkan undangan",
  "employee.create": "menambah anggota",
  "employee.update": "mengubah anggota",
  "employee.activate": "mengaktifkan anggota",
  "employee.deactivate": "menonaktifkan anggota",
  "employee.update_phone": "mengganti nomor WhatsApp anggota",
  "employee.onboarding": "mengirim pesan onboarding",
  "employee.delete": "menghapus anggota",
  "team.create": "membuat tim",
  "team.update": "mengubah tim",
  "team.delete": "menghapus tim",
  "team.member.add": "memasukkan anggota ke tim",
  "team.member.remove": "mengeluarkan anggota dari tim",
  "schedule.create": "membuat jadwal",
  "schedule.update": "mengubah jadwal",
  "schedule.delete": "menghapus jadwal",
  "schedule.trigger": "menjalankan jadwal",
  "checkin.config": "mengubah pengaturan check-in",
  "checkin.trigger": "mengirim pertanyaan check-in",
  "checkin.remind": "mengirim pengingat check-in",
  "checkin.close": "menutup check-in",
  "standup.trigger": "mengirim pertanyaan standup",
  "standup.remind": "mengirim pengingat standup",
  "standup.summary": "mengirim ringkasan standup",
  "standup.close": "menutup standup",
  "standup.checkout": "mengirim pertanyaan checkout",
  "holiday.notify": "mengirim pengingat hari libur",
  "github.sync": "menyinkronkan repositori GitHub",
  "figma.sync": "menyinkronkan Figma",
  "calendar.settings.update": "mengubah pengaturan kalender",
  "calendar.exception.create": "menambah pengecualian kalender",
  "calendar.exception.delete": "menghapus pengecualian kalender",
  "holiday.update": "mengubah hari libur",
  "holiday.delete": "menghapus hari libur",
  "holiday.restore": "mengembalikan hari libur",
  "holiday.sync": "menyinkronkan hari libur",
  "project.create": "membuat project",
  "project.update": "mengubah project",
  "project.delete": "menghapus project",
  "project.repo": "membuat repo GitHub / mengundang developer",
  "fee.statement.send": "mengirim rekap fee",
  "fee.statement.finalize": "memfinalisasi fee",
  "fee.payout.undo": "membatalkan pembayaran fee",
  "fee.settings.update": "mengubah tanggal mulai fee",
  "fee.statement.download": "mengunduh rekap fee",
  "whatsapp.pair": "menautkan nomor WhatsApp bot",
  "whatsapp.start": "menyalakan WhatsApp bot",
  "whatsapp.stop": "mematikan WhatsApp bot",
  "whatsapp.send": "mengirim pesan lewat WhatsApp bot",
  "ai_settings.update": "mengubah pengaturan AI",
  "ai_settings.delete": "menghapus pengaturan AI",
  "ai_policy.update": "mengubah aturan AI",
  "github.install": "menghubungkan GitHub",
  "github.uninstall": "memutus GitHub",
  "github.uninstalled": "GitHub App dicopot dari GitHub",
  "github.repo.track": "melacak repositori",
  "github.repo.untrack": "berhenti melacak repositori",
  "github.member.map": "memetakan akun GitHub",
  "figma.connect": "menghubungkan Figma",
  "figma.disconnect": "memutus Figma",
  "figma.file.track": "melacak file Figma",
  "figma.file.untrack": "berhenti melacak file Figma",
  "figma.file.remove": "menghapus file Figma",
  "figma.account.map": "memetakan akun Figma",
  "naya.instruct": "memberi tugas ke agent",
  "naya.reject": "menolak hasil agent",
  "naya.retry": "meminta agent mengulang",
  "naya.team_comment": "mengomentari kartu",
  "naya.pic": "mengganti PIC",
  "naya.next": "meminta langkah berikutnya",
  "naya.continue": "melanjutkan kartu",
  "naya.chat": "mengobrol dengan agent",
  "naya.agent.save": "menyimpan agent",
  "naya.agent.delete": "menghapus agent",
  "naya.token.create": "membuat token API",
  "naya.token.revoke": "mencabut token API",
  "naya.brand.create": "membuat brand",
  "naya.brand.update": "mengubah brand",
  "naya.brand.delete": "menghapus brand",
  "naya.account.create": "membuat akun Naya",
  "naya.account.role": "mengubah peran Naya",
  "naya.video.create": "membuat konten",
  "naya.video.delete": "menghapus konten",
  "naya.video.settings.update": "mengubah pengaturan konten",
  "naya.video.done": "konten selesai dibuat",
  "naya.video.failed": "konten gagal dibuat",
  "naya.job.create": "menganalisis lowongan",
  "naya.job.import": "mengimpor lowongan",
  "naya.job.update": "mengubah analisis lowongan",
  "naya.job.retry": "mengulang analisis lowongan",
  "naya.job.delete": "menghapus analisis lowongan",
  "naya.job.settings.update": "mengubah pengaturan Job Analyzer",
  "naya.job.done": "analisis lowongan selesai",
  "naya.job.failed": "analisis lowongan gagal",
  "naya.idea.create": "mengecek ide di Cek Laku",
  "naya.idea.retry": "mengulang Cek Laku",
  "naya.idea.delete": "menghapus Cek Laku",
  "naya.idea.done": "Cek Laku selesai",
  "naya.idea.failed": "Cek Laku gagal",
  "ops.restart": "me-restart layanan server",
};

const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook" };
const POSTING: Record<string, string> = { start: "mulai memposting ke", published: "terposting di", failed: "gagal diposting ke" };

/** What happened, as a verb phrase after the actor's name; unknown actions show as they are. */
export function actionLabel(action: string): string {
  if (ACTION_LABEL[action]) return ACTION_LABEL[action];
  const posting = /^naya\.video\.(\w+)\.(start|published|failed)$/.exec(action);
  if (posting) return `konten ${POSTING[posting[2]!]} ${PLATFORM[posting[1]!] ?? posting[1]}`;
  const checklist = /^naya\.checklist\.(\w+)$/.exec(action);
  if (checklist) return `menandai checklist: ${checklist[1]}`;
  return action;
}

export function when(iso: string) {
  return new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** The metadata as label/value pairs; nested values are shown as JSON. */
export function details(metadata: unknown): [string, string][] {
  if (metadata === null || metadata === undefined) return [];
  if (typeof metadata !== "object" || Array.isArray(metadata)) return [["data", JSON.stringify(metadata)]];
  return Object.entries(metadata as Record<string, unknown>)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)]);
}
