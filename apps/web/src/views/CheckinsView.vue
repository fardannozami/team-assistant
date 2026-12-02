<template>
  <header class="mb-7">
    <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Check-in</h2>
    <p class="text-text-muted text-sm mt-1">
      Check-out di akhir minggu dan ice breaking di awal minggu, dikirim lewat WhatsApp seperti standup. Hasilnya ada di Laporan.
    </p>
  </header>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in" role="alert">{{ error }}</div>
  <div v-if="loading" class="flex items-center gap-3 text-sm text-text-muted">
    <span class="h-5 w-5 animate-spin rounded-full border-2 border-accent/20 border-t-accent" aria-hidden="true"></span>
    Memuat…
  </div>

  <div class="space-y-6">
    <CheckinFormCard v-for="(form, index) in forms" :key="form.kind" v-model:form="forms[index]!" :busy="busy" @save="save" @send="sendNow" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { ApiError, checkinsApi, showToast } from "../api";
import CheckinFormCard from "../components/checkins/CheckinFormCard.vue";
import { META, toForm, type Form } from "../components/checkins/form";

const forms = ref<Form[]>([]);
const loading = ref(false);
const error = ref("");
const busy = ref<string | null>(null);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    forms.value = (await checkinsApi.configs()).map(toForm);
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Gagal memuat check-in.";
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function save(f: Form) {
  if (!f.weekdays.length) return showToast("Pilih minimal satu hari.", "error");
  if (f.questions.some((q) => !q.text.trim())) return showToast("Ada pertanyaan yang masih kosong.", "error");
  busy.value = f.kind;
  try {
    const saved = await checkinsApi.save(f.kind, {
      isActive: f.isActive,
      timeOfDay: f.timeOfDay,
      timezone: f.timezone.trim() || "Asia/Jakarta",
      reminderMinutes: typeof f.reminder === "number" && f.reminder > 0 ? f.reminder : null,
      closeTime: f.closeTime || null,
      weekdays: f.weekdays.slice().sort((a, b) => a - b),
      questions: f.questions.map((q) => ({ ...q, text: q.text.trim() })),
    });
    forms.value = forms.value.map((x) => (x.kind === f.kind ? toForm(saved) : x));
    showToast(`${META[f.kind].title} disimpan.`, "success");
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : "Gagal menyimpan.", "error");
  } finally {
    busy.value = null;
  }
}

async function sendNow(f: Form) {
  busy.value = `${f.kind}:send`;
  try {
    const r = await checkinsApi.trigger(f.kind);
    if (r.whatsappConnected === false) showToast("WhatsApp belum terhubung.", "error");
    else if (r.excluded) showToast(`Hari ini dikecualikan${r.reason ? ` (${r.reason})` : ""}, tidak dikirim.`, "error");
    else showToast(`Dikirim ke ${r.sent} orang${r.skipped ? `, ${r.skipped} sudah selesai` : ""}${r.failed ? `, ${r.failed} gagal` : ""}.`, r.failed ? "error" : "success");
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : "Gagal mengirim.", "error");
  } finally {
    busy.value = null;
  }
}
</script>
