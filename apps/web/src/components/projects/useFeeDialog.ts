import { computed, nextTick, ref } from "vue";
import { feesApi, showToast, type FeeGroup, type FeeGroupTotal, type FeePerson } from "../../api";
import { GROUP_LABEL } from "./constants";
import { message, money, round2 } from "./format";

type FeeDialogOptions = {
  range: () => { from: string; to: string };
  periodText: () => string;
  reload: () => Promise<void>;
};

export function useFeeDialog({ range, periodText, reload }: FeeDialogOptions) {
  const fee = ref<{ person: FeePerson; percents: Partial<Record<FeeGroup, number>>; pdf: Blob | null; pdfUrl: string; busy: boolean } | null>(null);
  const feeEl = ref<HTMLElement | null>(null);
  let feeOpener: HTMLElement | null = null;

  // Percents start at the tier table's.
  function openFee(person: FeePerson) {
    feeOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const percents: Partial<Record<FeeGroup, number>> = {};
    for (const g of person.statement.groups) if (g.eligible) percents[g.group] = g.tierPercent;
    fee.value = { person, percents, pdf: null, pdfUrl: "", busy: false };
    nextTick(() => feeEl.value?.querySelector<HTMLElement>("input")?.focus());
  }
  function clearPdf() {
    if (fee.value?.pdfUrl) URL.revokeObjectURL(fee.value.pdfUrl);
    if (fee.value) Object.assign(fee.value, { pdf: null, pdfUrl: "" });
  }
  function closeFee() {
    clearPdf();
    fee.value = null;
    feeOpener?.focus();
    feeOpener = null;
  }
  function backToPercents() {
    clearPdf();
    nextTick(() => feeEl.value?.querySelector<HTMLElement>("input")?.focus());
  }

  function feePercent(g: FeeGroupTotal) {
    // A cleared input (v-model.number leaves "") falls back to the table.
    const n = fee.value?.percents[g.group];
    return typeof n === "number" && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : g.tierPercent;
  }
  function feeBonus(g: FeeGroupTotal) {
    return g.eligible ? round2((g.base * feePercent(g)) / 100) : 0;
  }
  const feeTotal = computed(() => round2((fee.value?.person.statement.groups ?? []).reduce((s, g) => s + feeBonus(g), 0)));

  // Only percents that differ from the table are sent.
  function feeInput() {
    const f = fee.value!;
    const percents: Partial<Record<FeeGroup, number>> = {};
    for (const g of f.person.statement.groups) {
      if (g.eligible && feePercent(g) !== g.tierPercent) percents[g.group] = feePercent(g);
    }
    return { ...range(), employeeId: f.person.employee.id, percents };
  }

  async function previewFee() {
    const f = fee.value;
    if (!f) return;
    f.busy = true;
    try {
      const pdf = await feesApi.pdf(feeInput());
      if (fee.value !== f) return;
      f.pdf = pdf;
      f.pdfUrl = URL.createObjectURL(pdf);
    } catch (err) {
      showToast(message(err, "Gagal membuat PDF."), "error");
    } finally {
      f.busy = false;
    }
  }

  function downloadFee() {
    const f = fee.value;
    if (!f?.pdfUrl) return;
    const a = document.createElement("a");
    a.href = f.pdfUrl;
    a.download = `Fee ${periodText()} - ${f.person.employee.name}.pdf`;
    a.click();
  }

  async function sendFee() {
    const f = fee.value;
    if (!f || !confirm(`Kirim PDF fee ${periodText()} ke ${f.person.employee.name} (${f.person.employee.phone}) lewat WhatsApp?`)) return;
    f.busy = true;
    try {
      await feesApi.send(feeInput());
      showToast(`PDF fee terkirim ke ${f.person.employee.name}.`, "success");
    } catch (err) {
      showToast(message(err, "Gagal mengirim lewat WhatsApp."), "error");
    } finally {
      f.busy = false;
    }
  }

  // Marks the eligible groups paid: their projects stop counting toward later fees.
  async function finalizeFee() {
    const f = fee.value;
    if (!f) return;
    const lines = f.person.statement.groups
      .filter((g) => g.eligible)
      .map((g) => `${GROUP_LABEL[g.group]}: ${feePercent(g)}% × ${money(g.base, "USD")} = ${money(feeBonus(g), "USD")}`);
    if (!confirm(`Finalisasi fee ${f.person.employee.name}?\n\n${lines.join("\n")}\n\nProject-nya ditandai sudah dibayar dan tidak dihitung lagi.`)) return;
    f.busy = true;
    try {
      await feesApi.finalize(feeInput());
      showToast(`Fee ${f.person.employee.name} difinalisasi.`, "success");
      closeFee();
      await reload();
    } catch (err) {
      showToast(message(err, "Gagal finalisasi."), "error");
      f.busy = false;
    }
  }

  return { fee, feeEl, openFee, closeFee, backToPercents, feeBonus, feeTotal, previewFee, downloadFee, sendFee, finalizeFee };
}
