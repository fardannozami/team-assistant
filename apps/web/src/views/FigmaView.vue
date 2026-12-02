<template>
  <header class="mb-7">
    <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Figma</h2>
    <p class="text-text-muted text-sm mt-1">
      Versi, komentar, dan perubahan dari file Figma pilihan. Ini catatan aktivitas desain, bukan nilai kinerja.
    </p>
  </header>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in" role="alert">{{ error }}</div>
  <div v-if="loading && !status" class="flex items-center gap-3 text-sm text-text-muted">
    <span class="h-5 w-5 animate-spin rounded-full border-2 border-accent/20 border-t-accent" aria-hidden="true"></span>
    Memuat…
  </div>

  <div v-if="status" class="space-y-6">
    <FigmaConnection v-model:token="token" :status="status" :busy="busy" @connect="connect" @sync="sync" @disconnect="disconnect" />
    <FigmaFiles v-if="status.connected" v-model:file-url="fileUrl" :files="status.files" :busy="busy" @add="addFile" @track="track" @remove="removeFile" />
    <FigmaAccounts v-if="status.connected" :accounts="accounts" :employees="employees" :busy="busy" @map="mapAccount" />
    <FigmaTimeline v-if="status.connected" :activity="activity" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
  ApiError,
  employeesApi,
  figmaApi,
  showToast,
  type Employee,
  type FigmaAccount,
  type FigmaActivity,
  type FigmaFile,
  type FigmaStatus,
} from "../api";
import FigmaAccounts from "../components/figma/FigmaAccounts.vue";
import FigmaConnection from "../components/figma/FigmaConnection.vue";
import FigmaFiles from "../components/figma/FigmaFiles.vue";
import FigmaTimeline from "../components/figma/FigmaTimeline.vue";

const status = ref<FigmaStatus | null>(null);
const accounts = ref<FigmaAccount[]>([]);
const activity = ref<FigmaActivity[]>([]);
const employees = ref<Employee[]>([]);
const token = ref("");
const fileUrl = ref("");
const loading = ref(false);
const error = ref("");
const busy = ref<string | null>(null);

function message(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    status.value = await figmaApi.status();
    if (status.value.connected) {
      const [acc, act, emp] = await Promise.all([figmaApi.accounts(), figmaApi.activity(30), employeesApi.list({ active: true })]);
      accounts.value = acc;
      activity.value = act;
      employees.value = emp;
    }
  } catch (err) {
    error.value = message(err, "Gagal memuat data Figma.");
  } finally {
    loading.value = false;
  }
}

onMounted(load);

async function connect() {
  busy.value = "connect";
  try {
    status.value = await figmaApi.connect(token.value.trim());
    token.value = "";
    showToast("Figma terhubung. Tambahkan file yang ingin dipantau.", "success");
    await load();
  } catch (err) {
    showToast(message(err, "Gagal menghubungkan Figma."), "error");
  } finally {
    busy.value = null;
  }
}

async function disconnect() {
  if (!confirm("Lepas Figma dari workspace? Token, daftar file, dan webhook dihapus. Aktivitas yang sudah tercatat tetap disimpan.")) return;
  try {
    await figmaApi.disconnect();
    await load();
  } catch (err) {
    showToast(message(err, "Gagal melepas Figma."), "error");
  }
}

async function sync() {
  busy.value = "sync";
  try {
    const result = await figmaApi.sync();
    if (result.errors?.length) showToast(`Sebagian file gagal disinkronkan: ${result.errors[0]}`, "error");
    else showToast(`${result.stored ?? 0} aktivitas baru dari ${result.files ?? 0} file.`, "success");
    await load();
  } catch (err) {
    showToast(message(err, "Gagal sinkronisasi."), "error");
  } finally {
    busy.value = null;
  }
}

async function addFile() {
  busy.value = "file";
  try {
    const { file, stored, webhookError } = await figmaApi.addFile(fileUrl.value.trim());
    fileUrl.value = "";
    showToast(`"${file.name}" dipantau, ${stored} aktivitas tercatat.`, "success");
    if (webhookError) showToast(`Webhook tidak bisa dipasang, file tetap disinkronkan tiap jam. ${webhookError}`, "info");
    await load();
  } catch (err) {
    showToast(message(err, "Gagal menambahkan file."), "error");
  } finally {
    busy.value = null;
  }
}

async function track(file: FigmaFile, isActive: boolean) {
  try {
    Object.assign(file, await figmaApi.track(file.id, isActive));
  } catch (err) {
    showToast(message(err, "Gagal menyimpan."), "error");
    await load();
  }
}

async function removeFile(file: FigmaFile) {
  if (!confirm(`Berhenti memantau "${file.name}"? Aktivitas yang sudah tercatat tetap disimpan.`)) return;
  try {
    await figmaApi.removeFile(file.id);
    await load();
  } catch (err) {
    showToast(message(err, "Gagal menghapus file."), "error");
  }
}

async function mapAccount(account: FigmaAccount, employeeId: string) {
  busy.value = `map:${account.figmaId}`;
  try {
    await figmaApi.mapAccount(account.figmaId, employeeId || null);
    const name = employees.value.find((e) => e.id === employeeId)?.name;
    showToast(name ? `${account.handle ?? account.figmaId} → ${name}` : `Pemetaan ${account.handle ?? account.figmaId} dilepas.`, "success");
    const [acc, act] = await Promise.all([figmaApi.accounts(), figmaApi.activity(30)]);
    accounts.value = acc;
    activity.value = act;
  } catch (err) {
    showToast(message(err, "Gagal menyimpan."), "error");
    accounts.value = await figmaApi.accounts().catch(() => accounts.value);
  } finally {
    busy.value = null;
  }
}
</script>
