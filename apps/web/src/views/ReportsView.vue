<template>
  <header class="flex items-baseline justify-between gap-3 flex-wrap mb-7">
    <div>
      <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Laporan</h2>
      <p class="text-text-muted text-sm mt-1">
        Ringkasan standup harian dan mingguan tim.
      </p>
    </div>
  </header>

  <!-- Each tab keeps its own error so one failure doesn't hide the other's empty state. -->
  <div v-if="reportTab === 'daily' && dailyError" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in">{{ dailyError }}</div>
  <div v-if="reportTab === 'weekly' && weeklyError" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in">{{ weeklyError }}</div>

  <div class="mb-7 flex overflow-x-auto border-b border-border">
    <button
      v-for="t in TABS"
      :key="t.id"
      class="flex-shrink-0 h-10 flex items-center px-4 text-[12px] font-extrabold tracking-tight uppercase border-b-2 border-transparent whitespace-nowrap transition-colors duration-200 ease-in hover:text-accent hover:bg-accent/4"
      :class="{ 'text-accent border-accent bg-accent/4': reportTab === t.id }"
      @click="reportTab = t.id"
    >
      {{ t.label }}
    </button>
  </div>

  <!-- Daily report -->
  <DailyReportCard
    v-if="reportTab === 'daily'"
    v-model:date="dailyDate"
    :report="dailyReport"
    :loading="loadingDaily"
    :error="dailyError"
    @load="loadDaily"
  />

  <!-- Weekly report -->
  <WeeklyReportCard
    v-if="reportTab === 'weekly'"
    :report="weeklyReport"
    :loading="loadingWeekly"
    :error="weeklyError"
    @load="loadWeekly"
  />

  <CheckinResults v-if="reportTab === 'checkout'" key="checkout" kind="checkout" />
  <CheckinResults v-if="reportTab === 'icebreaker'" key="icebreaker" kind="icebreaker" />
</template>

<script setup lang="ts">
import { ref, onMounted } from "vue";
import CheckinResults from "./CheckinResults.vue";
import DailyReportCard from "../components/reports/DailyReportCard.vue";
import WeeklyReportCard from "../components/reports/WeeklyReportCard.vue";
import { useDailyReport, useWeeklyReport } from "../components/reports/useReports";

const TABS = [
  { id: "daily", label: "Harian" },
  { id: "weekly", label: "Mingguan" },
  { id: "checkout", label: "Check-out" },
  { id: "icebreaker", label: "Mood" },
];

const reportTab = ref("daily");

// ---- Daily ----
const { dailyDate, dailyReport, loadingDaily, dailyError, loadDaily } = useDailyReport();

onMounted(() => {
  loadDaily();
});

// ---- Weekly ----
const { weeklyReport, loadingWeekly, weeklyError, loadWeekly } = useWeeklyReport();
</script>
