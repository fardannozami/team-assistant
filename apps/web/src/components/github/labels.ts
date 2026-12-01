export const TYPE_LABEL: Record<string, string> = {
  commit: "commit",
  pr_opened: "membuat PR",
  pr_reopened: "membuka ulang PR",
  pr_ready: "PR siap direview",
  pr_updated: "memperbarui PR",
  pr_merged: "merge PR",
  pr_closed: "menutup PR",
  pr_reviewed: "mereview PR",
  pr_commented: "komentar di PR",
  issue_opened: "membuat issue",
  issue_closed: "menutup issue",
  issue_reopened: "membuka ulang issue",
  issue_commented: "komentar di issue",
};
export const SUMMARY_LABEL: [string, string][] = [
  ["commit", "commit di-push"],
  ["pr_opened", "PR dibuat"],
  ["pr_reviewed", "PR direview"],
  ["pr_merged", "PR di-merge"],
  ["pr_commented", "komentar PR"],
  ["issue_opened", "issue dibuat"],
  ["issue_closed", "issue ditutup"],
  ["issue_commented", "komentar issue"],
];
export const REDIRECT_MESSAGES: Record<string, string> = {
  connected: "GitHub terhubung. Pilih repositori yang ingin dipantau.",
  requested: "Permintaan pemasangan dikirim ke pemilik organisasi GitHub.",
  invalid_state: "Tautan pemasangan kedaluwarsa. Coba hubungkan lagi.",
  invalid_request: "Pemasangan tidak lengkap. Pastikan GitHub App meminta otorisasi pengguna saat instalasi.",
  not_yours: "Akun GitHub Anda tidak punya akses ke instalasi tersebut.",
  already_linked: "Instalasi GitHub ini sudah terhubung ke workspace lain.",
  github_error: "GitHub sedang bermasalah. Coba lagi sebentar.",
};

export function summaryLines(counts: Record<string, number>) {
  return SUMMARY_LABEL.filter(([key]) => counts[key]).map(([key, label]) => `${counts[key]} ${label}`);
}

export function when(iso: string) {
  return new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
