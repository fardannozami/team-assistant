<template>
  <header class="mb-7">
    <h2 class="font-display text-[26px] font-extrabold tracking-tight text-text">Fee</h2>
    <p class="mt-1 text-sm text-text-muted">
      Bonus fee per orang dan lead dari project USD yang selesai di periode ini. Total di bawah $500 belum eligible dan dibawa ke periode berikutnya.
    </p>
  </header>

  <FeeFilters v-model:period="period" v-model:date-from="dateFrom" v-model:date-to="dateTo" />

  <FeeSettings v-model:start-draft="startDraft" :start-date :saving="savingSettings" @save="saveSettings" />

  <div v-if="error" class="mb-5 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3.5 text-[12px] font-extrabold text-danger slide-in" role="alert">{{ error }}</div>

  <div v-if="loading && !people.length" class="flex flex-col items-center gap-2.5 py-24 text-center text-text-muted fade-in-fast">
    <span class="h-10 w-10 rounded-full border-2 border-accent/20 border-t-accent spin-slow" aria-hidden="true"></span>
    <span class="text-sm font-extrabold tracking-tight">Memuat fee…</span>
  </div>

  <div v-else-if="!error && !people.length" class="flex flex-col items-center justify-center py-24 text-center fade-in">
    <div class="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border bg-panel-hover text-text-dim" aria-hidden="true">—</div>
    <h3 class="mb-1 text-[18px] font-extrabold tracking-tight text-text">Belum ada fee di periode ini</h3>
    <p class="text-sm text-text-muted">Tidak ada project USD yang selesai dan belum dibayar sampai {{ formatDate(dateTo) }}.</p>
  </div>

  <div v-else class="grid gap-5 lg:grid-cols-[320px_1fr]">
    <!-- People -->
    <FeePersonList v-model:selected-id="selectedId" :people :percent-for :total-for />

    <!-- Preview -->
    <FeePreview
      v-if="selected"
      :person="selected"
      :period-text
      :busy
      :payouts
      :percent-for
      :bonus-for
      :total-for
      @download="download"
      @send-wa="sendWa"
      @finalize="finalize"
      @set-percent="setPercent"
      @undo="undo"
    />
  </div>
</template>

<script setup lang="ts">
import FeeFilters from "../components/fees/FeeFilters.vue";
import { formatDate } from "../components/fees/feeFormat";
import FeePersonList from "../components/fees/FeePersonList.vue";
import FeePreview from "../components/fees/FeePreview.vue";
import FeeSettings from "../components/fees/FeeSettings.vue";
import { useFees } from "../components/fees/useFees";

const {
  period, dateFrom, dateTo, people, startDate, startDraft, loading, error, busy, savingSettings, selectedId, payouts, selected, periodText,
  percentFor, bonusFor, totalFor, setPercent, download, sendWa, finalize, undo, saveSettings,
} = useFees();
</script>
