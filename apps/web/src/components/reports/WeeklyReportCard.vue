<template>
  <div class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-4">Laporan mingguan</div>
    <div class="flex items-center gap-3 mb-5 flex-wrap">
      <button
        class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
        :disabled="loading"
        @click="emit('load')"
      >
        Buat laporan mingguan
      </button>
    </div>

    <div v-if="loading && !report" class="flex flex-col items-center gap-2.5 py-24 text-center text-text-muted fade-in-fast">
      <span class="w-10 h-10 border-2 border-accent/20 border-t-accent rounded-full spin-slow" aria-hidden="true"></span> Membuat laporan…
    </div>

    <div v-if="report" class="report-body">
      <div class="mb-4">
        <span class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border bg-panel text-[12px] font-extrabold">{{ report.start }}</span>
        <span class="text-[11px] font-extrabold tracking-tight text-text-dim">sampai</span>
        <span class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border bg-panel text-[12px] font-extrabold">{{ report.end }}</span>
      </div>

      <div class="mb-6 grid gap-2 sm:hidden">
        <article v-for="d in report.days" :key="d.date" class="flex items-center justify-between gap-3 rounded-xl border border-border bg-panel-hover p-3 text-sm">
          <span class="font-semibold text-text">{{ d.date }}</span>
          <span class="text-text-muted">{{ d.submitted }} / {{ d.total }} mengisi</span>
        </article>
      </div>
      <div class="table-scroll mb-6 hidden rounded-xl border border-border sm:block">
        <table class="w-full border-collapse text-[13px]">
          <thead>
            <tr class="text-text-dim">
              <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Tanggal</th>
              <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Sudah mengisi</th>
              <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Jumlah anggota</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in report.days" :key="d.date" class="hover:bg-panel-hover transition-colors duration-200 ease-in">
              <td class="px-5 py-4 border-b border-border align-middle text-text">{{ d.date }}</td>
              <td class="px-5 py-4 border-b border-border align-middle text-text">{{ d.submitted }}</td>
              <td class="px-5 py-4 border-b border-border align-middle text-text">{{ d.total }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="report.repeatedBlockers.length">
        <div class="text-[17px] font-extrabold tracking-tight text-text mb-3">Hambatan berulang</div>
        <div class="flex flex-wrap gap-2 mb-6">
          <span
            v-for="b in report.repeatedBlockers"
            :key="b.blocker"
            class="badge bg-warning/8 text-warning border-warning/20"
          >
            {{ b.blocker }} ({{ b.count }}x)
          </span>
        </div>
      </div>

      <pre class="border border-border rounded-xl bg-panel-hover p-5 overflow-auto font-mono text-[13px] leading-[1.7] text-text-muted whitespace-pre-wrap">{{ report.text }}</pre>
    </div>

    <div v-if="!loading && !error && !report" class="flex flex-col items-center justify-center py-24 text-center fade-in">
      <div class="w-14 h-14 rounded-full border border-border bg-panel-hover flex items-center justify-center text-text-dim mb-4" aria-hidden="true">—</div>
      <h3 class="text-[18px] font-extrabold tracking-tight text-text mb-1">Belum ada laporan mingguan</h3>
      <p class="text-text-muted text-sm">Buat laporan mingguan untuk melihat progres tim.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { WeeklyReport } from "../../api";

defineProps<{ report: WeeklyReport | null; loading: boolean; error: string }>();
const emit = defineEmits<{ load: [] }>();
</script>
