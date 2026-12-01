<template>
  <div class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-4">Laporan harian</div>
    <div class="flex items-end gap-3 mb-5 flex-wrap">
      <div class="min-w-[220px]">
        <label class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Tanggal</label>
        <input v-model="date" type="date"
          class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
        />
      </div>
      <button
        class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border border-transparent text-[13px] leading-5 font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
        :disabled="loading"
        @click="emit('load')"
      >
        Muat laporan
      </button>
    </div>

    <div v-if="loading && !report" class="flex flex-col items-center gap-2.5 py-24 text-center text-text-muted fade-in-fast">
      <span class="w-10 h-10 border-2 border-accent/20 border-t-accent rounded-full spin-slow" aria-hidden="true"></span> Membuat laporan…
    </div>

    <div v-if="report" class="report-body">
      <div class="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))] sm:gap-4">
        <div class="border border-border rounded-xl bg-panel-hover p-5 transition-colors duration-200 ease-in hover:border-border-focus">
          <div class="text-[30px] font-display font-extrabold tracking-tight text-text">{{ report.total }}</div>
          <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mt-2">Anggota</div>
        </div>
        <div class="border border-border rounded-xl bg-panel-hover p-5 transition-colors duration-200 ease-in hover:border-border-focus">
          <div class="text-[30px] font-display font-extrabold tracking-tight text-success">{{ report.submittedCount }}</div>
          <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mt-2">Sudah mengisi</div>
        </div>
        <div class="border border-border rounded-xl bg-panel-hover p-5 transition-colors duration-200 ease-in hover:border-border-focus">
          <div class="text-[30px] font-display font-extrabold tracking-tight text-danger">{{ report.notSubmittedCount }}</div>
          <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mt-2">Belum mengisi</div>
        </div>
        <div class="border border-border rounded-xl bg-panel-hover p-5 transition-colors duration-200 ease-in hover:border-border-focus">
          <div class="text-[30px] font-display font-extrabold tracking-tight text-danger">{{ report.blockers.length }}</div>
          <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mt-2">Hambatan</div>
        </div>
      </div>
      <pre class="border border-border rounded-xl bg-panel-hover p-5 overflow-auto font-mono text-[13px] leading-[1.7] text-text-muted whitespace-pre-wrap"><template v-for="(part, i) in linkParts(report.text, commitLinks(report))" :key="i"><a v-if="part.url" :href="part.url" target="_blank" rel="noopener noreferrer" class="text-accent underline hover:text-accent-hover">{{ part.text }}</a><template v-else>{{ part.text }}</template></template></pre>
    </div>

    <div v-if="!loading && !error && !report" class="flex flex-col items-center justify-center py-24 text-center fade-in">
      <div class="w-14 h-14 rounded-full border border-border bg-panel-hover flex items-center justify-center text-text-dim mb-4" aria-hidden="true">—</div>
      <h3 class="text-[18px] font-extrabold tracking-tight text-text mb-1">Belum ada laporan</h3>
      <p class="text-text-muted text-sm">Pilih tanggal dan muat laporan harian.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DailyReport } from "../../api";
import { commitLinks, linkParts } from "./links";

defineProps<{ report: DailyReport | null; loading: boolean; error: string }>();
const emit = defineEmits<{ load: [] }>();
const date = defineModel<string>("date", { required: true });
</script>
