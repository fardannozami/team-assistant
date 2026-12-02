<template>
  <header class="flex items-baseline justify-between gap-3 flex-wrap mb-7">
    <div>
      <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Standup</h2>
      <p class="text-text-muted text-sm mt-1">
        Lihat rencana pagi dan checkout sore tim berdasarkan tanggal.
      </p>
    </div>
  </header>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in">{{ error }}</div>

  <div class="flex items-end gap-3 mb-5 flex-wrap">
    <div class="min-w-[220px]">
      <label class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Tanggal</label>
      <input v-model="date" type="date"
        class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
      />
    </div>
    <button
      :disabled="loading"
      class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border border-transparent text-[13px] leading-5 font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
      @click="load"
    >
      Muat standup
    </button>
  </div>

  <div v-if="loading && !standups.length" class="flex flex-col items-center gap-2.5 py-24 text-center text-text-muted fade-in-fast">
    <span class="w-10 h-10 border-2 border-accent/20 border-t-accent rounded-full spin-slow" aria-hidden="true"></span>
    <span class="text-sm font-extrabold tracking-tight">Memuat standup…</span>
  </div>

  <div v-if="!loading && !error && standups.length === 0" class="flex flex-col items-center justify-center py-24 text-center fade-in">
    <div class="w-14 h-14 rounded-full border border-border bg-panel-hover flex items-center justify-center text-text-dim mb-4" aria-hidden="true">—</div>
    <h3 class="text-[18px] font-extrabold tracking-tight text-text mb-1">Belum ada standup pada {{ date }}</h3>
    <p class="text-text-muted text-sm">Jalankan jadwal atau tunggu anggota mengirim jawaban.</p>
  </div>

  <div v-if="standups.length" class="space-y-3 md:hidden">
    <article v-for="s in standups" :key="s.sessionId" class="rounded-2xl border border-border bg-panel p-4 shadow-soft">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0"><h3 class="font-bold text-text">{{ s.employeeName }}</h3><p class="mt-0.5 break-all font-mono text-xs text-text-dim">{{ s.employeePhone }}</p><p v-if="s.teamName" class="mt-1 text-xs text-text-muted">{{ s.teamName }}</p></div>
        <div class="flex shrink-0 flex-col items-end gap-1">
          <span class="badge" :class="statusBadgeUtils(s.status)">Pagi: {{ statusLabel(s.status) }}</span>
          <span class="badge" :class="statusBadgeUtils(s.checkoutStatus)">Checkout: {{ statusLabel(s.checkoutStatus) }}</span>
        </div>
      </div>
      <dl class="mt-4 space-y-3 border-t border-border pt-3 text-sm">
        <div><dt class="text-xs font-bold text-text-dim">Kemarin</dt><dd class="mt-0.5 whitespace-pre-wrap text-text">{{ s.answers.yesterday || 'Belum ada jawaban' }}</dd></div>
        <div v-if="s.github"><dt class="text-xs font-bold text-text-dim">GitHub sejak {{ s.githubSince }}</dt><dd class="mt-0.5"><GithubActivity :activity="s.github" /></dd></div>
        <div><dt class="text-xs font-bold text-text-dim">Rencana hari ini</dt><dd class="mt-0.5 whitespace-pre-wrap text-text">{{ s.answers.today || 'Belum ada jawaban' }}</dd></div>
        <div><dt class="text-xs font-bold text-text-dim">Dikerjakan (checkout)</dt><dd class="mt-0.5 whitespace-pre-wrap text-text">{{ s.answers.done || 'Belum checkout' }}</dd></div>
        <div><dt class="text-xs font-bold text-text-dim">Hambatan</dt><dd class="mt-0.5 whitespace-pre-wrap text-text">{{ s.answers.blockers || 'Tidak ada' }}</dd></div>
      </dl>
    </article>
  </div>

  <div v-if="standups.length" class="table-scroll hidden rounded-xl border border-border shadow-soft md:block">
    <table class="w-full border-collapse text-[13px]">
      <thead>
        <tr class="text-text-dim">
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Anggota</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Tim</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border w-[14%]">Status</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Kemarin</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Rencana hari ini</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Dikerjakan</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Hambatan</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="s in standups" :key="s.sessionId" class="hover:bg-panel-hover transition-colors duration-200 ease-in">
          <td class="px-5 py-4 border-b border-border align-middle text-text">
            {{ s.employeeName }}
            <span class="font-mono text-[12px] text-text-dim block">{{ s.employeePhone }}</span>
          </td>
          <td class="px-5 py-4 border-b border-border align-middle text-text">{{ s.teamName || "—" }}</td>
          <td class="px-5 py-4 border-b border-border align-middle text-text">
            <div class="flex flex-col items-start gap-1">
              <span class="badge" :class="statusBadgeUtils(s.status)">Pagi: {{ statusLabel(s.status) }}</span>
              <span class="badge" :class="statusBadgeUtils(s.checkoutStatus)">Checkout: {{ statusLabel(s.checkoutStatus) }}</span>
            </div>
          </td>
          <td class="px-5 py-4 border-b border-border align-middle text-text answers">
            <!-- Capped so long commit titles truncate instead of widening the column. -->
            <div class="max-w-[260px] break-words">
              {{ s.answers.yesterday || "—" }}
              <div v-if="s.github" class="mt-2 pt-2 border-t border-border">
                <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1">GitHub sejak {{ s.githubSince }}</div>
                <GithubActivity :activity="s.github" />
              </div>
            </div>
          </td>
          <td class="px-5 py-4 border-b border-border align-middle text-text answers">{{ s.answers.today || "—" }}</td>
          <td class="px-5 py-4 border-b border-border align-middle text-text answers">{{ s.answers.done || "—" }}</td>
          <td class="px-5 py-4 border-b border-border align-middle text-text answers">{{ s.answers.blockers || "—" }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from "vue";
import {
  standupsApi,
  ApiError,
  type StandupSession,
} from "../api";
import GithubActivity from "./GithubActivity.vue";
import { localIsoDate } from "../dates";

const date = ref(localIsoDate());
const standups = ref<StandupSession[]>([]);
const loading = ref(false);
const error = ref("");

// Changing the date quickly can leave several requests in flight; only the
// latest one may update the list.
let loadSeq = 0;
async function load() {
  if (!date.value) return;
  const seq = ++loadSeq;
  loading.value = true;
  error.value = "";
  try {
    const res = await standupsApi.list(date.value);
    if (seq === loadSeq) standups.value = res.standups;
  } catch (err) {
    if (seq === loadSeq) error.value = err instanceof ApiError ? err.message : "Gagal memuat standup.";
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

onMounted(load);
// A new date must not show the previous date's standups, while loading or on error.
watch(date, () => {
  standups.value = [];
  void load();
});

function statusLabel(status: string | null) {
  if (!status) return "Belum dikirim";
  const key = String(status).toLowerCase();
  if (key === "completed") return "Selesai";
  if (key === "pending") return "Menunggu";
  if (key === "in_progress") return "Sebagian";
  if (key === "missed") return "Tidak mengisi";
  return status;
}

function statusBadgeUtils(status: string | null) {
  const key = String(status).toLowerCase();
  if (key === "completed") return "bg-success/8 text-success border-success/20";
  if (key === "pending" || key === "in_progress") return "bg-warning/8 text-warning border-warning/20";
  if (key === "missed") return "bg-danger/8 text-danger border-danger/20";
  return "bg-text-muted/10 text-text-dim border border-border";
}

</script>
