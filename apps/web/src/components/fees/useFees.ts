import { computed, onMounted, ref, watch } from "vue";
import { ApiError, feesApi, showToast, type FeeGroup, type FeeGroupTotal, type FeePayout, type FeePerson } from "../../api";
import { GROUP_LABEL, MONTHS, formatDate, money, periodRange, round2, sum, type Period } from "./feeFormat";

// State and actions of the Fee page; call once from the view's setup.
export function useFees() {
  const period = ref<Period>("last_month");
  const [defaultFrom, defaultTo] = periodRange("last_month")!;
  const dateFrom = ref(defaultFrom);
  const dateTo = ref(defaultTo);
  watch(period, (p) => {
    const range = periodRange(p);
    if (range) [dateFrom.value, dateTo.value] = range;
  });

  const people = ref<FeePerson[]>([]);
  const startDate = ref<string | null>(null);
  const startDraft = ref("");
  const loading = ref(false);
  const error = ref("");
  const busy = ref(false);
  const savingSettings = ref(false);
  const selectedId = ref<string | null>(null);
  const payouts = ref<FeePayout[]>([]);
  // Percents the owner typed, per person and group; the tier's when absent.
  const overrides = ref<Record<string, Partial<Record<FeeGroup, number>>>>({});

  const selected = computed(() => people.value.find((p) => p.employee.id === selectedId.value) ?? null);

  function message(err: unknown, fallback: string) {
    return err instanceof ApiError ? err.message : fallback;
  }

  let loadSeq = 0;
  async function load() {
    if (!dateFrom.value || !dateTo.value || dateFrom.value > dateTo.value) return;
    const seq = ++loadSeq;
    loading.value = true;
    error.value = "";
    try {
      const overview = await feesApi.overview(dateFrom.value, dateTo.value);
      if (seq !== loadSeq) return;
      people.value = overview.people;
      startDate.value = overview.startDate;
      startDraft.value = overview.startDate ?? "";
      if (!people.value.some((p) => p.employee.id === selectedId.value)) selectedId.value = people.value[0]?.employee.id ?? null;
    } catch (err) {
      if (seq === loadSeq) error.value = message(err, "Gagal memuat fee.");
    } finally {
      if (seq === loadSeq) loading.value = false;
    }
  }
  onMounted(load);
  watch([dateFrom, dateTo], load);

  async function loadPayouts() {
    payouts.value = [];
    if (!selectedId.value) return;
    const id = selectedId.value;
    try {
      const list = await feesApi.payouts(id);
      if (selectedId.value === id) payouts.value = list;
    } catch {
      // History is secondary; the statement still works without it.
    }
  }
  watch(selectedId, loadPayouts);

  function percentFor(p: FeePerson, g: FeeGroupTotal) {
    return overrides.value[p.employee.id]?.[g.group] ?? g.tierPercent;
  }
  function bonusFor(p: FeePerson, g: FeeGroupTotal) {
    return g.eligible ? round2((g.base * percentFor(p, g)) / 100) : 0;
  }
  function totalFor(p: FeePerson) {
    return sum(p.statement.groups.map((g) => bonusFor(p, g)));
  }
  function setPercent(group: FeeGroup, value: string) {
    if (!selectedId.value) return;
    const own = { ...(overrides.value[selectedId.value] ?? {}) };
    const n = Number(value);
    if (value === "" || !Number.isFinite(n)) delete own[group];
    else own[group] = Math.min(100, Math.max(0, n));
    overrides.value = { ...overrides.value, [selectedId.value]: own };
  }

  function input() {
    const p = selected.value!;
    // Only overrides that differ from the table are sent.
    const percents: Partial<Record<FeeGroup, number>> = {};
    for (const g of p.statement.groups) {
      const value = percentFor(p, g);
      if (g.eligible && value !== g.tierPercent) percents[g.group] = value;
    }
    return { from: dateFrom.value, to: dateTo.value, employeeId: p.employee.id, percents };
  }

  const periodText = computed(() => {
    const [fy, fm, fd] = dateFrom.value.split("-").map(Number);
    const [ty, tm, td] = dateTo.value.split("-").map(Number);
    const lastDay = new Date(ty!, tm!, 0).getDate();
    if (fy === ty && fm === tm && fd === 1 && td === lastDay) return `${MONTHS[fm! - 1]} ${fy}`;
    return `${formatDate(dateFrom.value)} – ${formatDate(dateTo.value)}`;
  });

  async function download() {
    if (!selected.value) return;
    busy.value = true;
    try {
      const blob = await feesApi.pdf(input());
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Fee ${periodText.value} - ${selected.value.employee.name}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      showToast(message(err, "Gagal membuat PDF."), "error");
    } finally {
      busy.value = false;
    }
  }

  async function sendWa() {
    const p = selected.value;
    if (!p || !confirm(`Kirim PDF fee ${periodText.value} ke ${p.employee.name} (${p.employee.phone}) lewat WhatsApp?`)) return;
    busy.value = true;
    try {
      await feesApi.send(input());
      showToast(`PDF fee terkirim ke ${p.employee.name}.`, "success");
    } catch (err) {
      showToast(message(err, "Gagal mengirim lewat WhatsApp."), "error");
    } finally {
      busy.value = false;
    }
  }

  async function finalize() {
    const p = selected.value;
    if (!p) return;
    const eligible = p.statement.groups.filter((g) => g.eligible);
    const lines = eligible.map((g) => `${GROUP_LABEL[g.group]}: ${percentFor(p, g)}% × ${money(g.base)} = ${money(bonusFor(p, g))}`);
    if (!confirm(`Finalisasi fee ${p.employee.name}?\n\n${lines.join("\n")}\n\nProject-nya ditandai sudah dibayar dan tidak dihitung lagi.`)) return;
    busy.value = true;
    try {
      await feesApi.finalize(input());
      showToast(`Fee ${p.employee.name} difinalisasi.`, "success");
      delete overrides.value[p.employee.id];
      await Promise.all([load(), loadPayouts()]);
    } catch (err) {
      showToast(message(err, "Gagal finalisasi."), "error");
    } finally {
      busy.value = false;
    }
  }

  async function undo(h: FeePayout) {
    if (!confirm(`Batalkan pembayaran ${GROUP_LABEL[h.group]} ${money(h.bonus)} untuk ${h.employeeName}? Project-nya akan dihitung lagi (carry over).`)) return;
    try {
      await feesApi.undoPayout(h.id);
      showToast("Pembayaran dibatalkan.", "success");
      await Promise.all([load(), loadPayouts()]);
    } catch (err) {
      showToast(message(err, "Gagal membatalkan."), "error");
    }
  }

  async function saveSettings() {
    savingSettings.value = true;
    try {
      await feesApi.saveSettings(startDraft.value || null);
      showToast("Pengaturan fee disimpan.", "success");
      await load();
    } catch (err) {
      showToast(message(err, "Gagal menyimpan pengaturan."), "error");
    } finally {
      savingSettings.value = false;
    }
  }

  return {
    period, dateFrom, dateTo, people, startDate, startDraft, loading, error, busy, savingSettings, selectedId, payouts, selected, periodText,
    percentFor, bonusFor, totalFor, setPercent, download, sendWa, finalize, undo, saveSettings,
  };
}
