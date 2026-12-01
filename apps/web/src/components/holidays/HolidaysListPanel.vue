<template>
  <div class="mb-7 rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
    <div class="text-lg font-extrabold text-text mb-4">Hari libur</div>
    <div class="flex items-end gap-3 mb-5 flex-wrap">
      <div class="min-w-[160px]">
        <label class="mb-1.5 block text-sm font-semibold text-text">Tahun</label>
        <input
          v-model.number="holidayYear"
          type="number"
          min="2000"
          max="2100"
          class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
          @change="emit('load')"
        />
      </div>
      <button
        class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border border-transparent text-[13px] leading-5 font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
        :disabled="loadingHolidays"
        @click="emit('load')"
      >
        Muat
      </button>
    </div>

    <div v-if="loadingHolidays && !holidays.length" class="flex flex-col items-center gap-2.5 py-24 text-center text-text-muted fade-in-fast">
      <span class="w-10 h-10 border-2 border-accent/20 border-t-accent rounded-full spin-slow" aria-hidden="true"></span> Memuat…
    </div>

    <div v-if="!loadingHolidays && !error && !holidays.length" class="flex flex-col items-center justify-center py-24 text-center text-text-muted fade-in">
      <p class="text-[17px] font-extrabold text-text mt-3.5 mb-1.5">Belum ada hari libur</p>
      <p>Pilih tahun untuk memuat kalender, atau sinkronkan kalender nasional di bawah.</p>
    </div>

    <div class="table-scroll mb-6 rounded-xl border border-border shadow-soft">
      <table class="w-full border-collapse text-[13px]">
        <thead>
          <tr class="text-text-dim">
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Tanggal</th>
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Nama</th>
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border w-[16%]">Jenis</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="h in holidays" :key="h.date" class="hover:bg-panel-hover transition-colors duration-200 ease-in">
            <td class="px-5 py-4 border-b border-border align-middle text-text font-mono text-[13px] text-text-dim">{{ h.date }}</td>
            <td class="px-5 py-4 border-b border-border align-middle text-text">{{ h.name }}</td>
            <td class="px-5 py-4 border-b border-border align-middle text-text">
              <span class="badge" :class="h.type === 'joint' ? 'bg-warning/8 text-warning border-warning/20' : 'bg-accent/8 text-accent border-accent/20'">{{ h.type === 'joint' ? 'Cuti bersama' : 'Nasional' }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="isAdmin" class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
      <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-4">Sinkronkan kalender nasional</div>
      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <div class="min-w-[160px]">
          <label class="mb-1.5 block text-sm font-semibold text-text">Tahun</label>
          <input
            v-model.number="syncYear"
            type="number"
            :min="syncYearMin"
            :max="syncYearMax"
            class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
          />
        </div>
        <button
          class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
          :disabled="syncing"
          @click="emit('sync')"
        >
          Sinkronkan hari libur
        </button>
        <span v-if="syncResult" class="text-text">{{ syncResult.synced }} hari libur disinkronkan untuk tahun {{ syncResult.year }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Holiday } from "../../api";
import { isAdmin } from "../../session";

const holidayYear = defineModel<number>("holidayYear", { required: true });
const syncYear = defineModel<number>("syncYear", { required: true });

defineProps<{
  error: string;
  loadingHolidays: boolean;
  holidays: Holiday[];
  syncing: boolean;
  syncYearMin: number;
  syncYearMax: number;
  syncResult: { year: number; synced: number } | null;
}>();

const emit = defineEmits<{ load: []; sync: [] }>();
</script>
