<template>
  <header class="flex items-baseline justify-between gap-3 flex-wrap mb-7">
    <div>
      <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Hari libur</h2>
      <p class="text-text-muted text-sm mt-1">
        Atur kalender dan tanggal saat standup dilewati.
      </p>
    </div>
  </header>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in">{{ error }}</div>

  <HolidaysTabs v-model="tab" />

  <!-- Settings -->
  <CalendarSettingsPanel
    v-if="tab === 'settings'"
    v-model:settings="settings"
    :saving-settings="savingSettings"
    @save="saveSettings"
  />

  <!-- Holidays list + sync -->
  <HolidaysListPanel
    v-if="tab === 'holidays'"
    v-model:holiday-year="holidayYear"
    v-model:sync-year="syncYear"
    :error="error"
    :loading-holidays="loadingHolidays"
    :holidays="holidays"
    :hidden-holidays="hiddenHolidays"
    :saving="savingHoliday"
    :update="updateHoliday"
    :syncing="syncing"
    :sync-year-min="syncYearMin"
    :sync-year-max="syncYearMax"
    :sync-result="syncResult"
    @load="loadHolidays"
    @sync="syncHolidays"
    @delete="removeHoliday"
    @restore="restoreHoliday"
  />

  <!-- Exceptions -->
  <CalendarExceptionsPanel
    v-if="tab === 'exceptions'"
    v-model:exc-date="excDate"
    v-model:exc-reason="excReason"
    v-model:exc-skip="excSkip"
    v-model:exc-error="excError"
    :exceptions="exceptions"
    :adding-exception="addingException"
    @add="addException"
    @delete="handleDeleteException"
  />

  <!-- Check date -->
  <CheckDatePanel
    v-if="tab === 'check'"
    v-model:check-date="checkDate"
    :checking="checking"
    :check-result="checkResult"
    @check="checkExcluded"
  />
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from "vue";
import HolidaysTabs from "../components/holidays/HolidaysTabs.vue";
import CalendarSettingsPanel from "../components/holidays/CalendarSettingsPanel.vue";
import HolidaysListPanel from "../components/holidays/HolidaysListPanel.vue";
import CalendarExceptionsPanel from "../components/holidays/CalendarExceptionsPanel.vue";
import CheckDatePanel from "../components/holidays/CheckDatePanel.vue";
import { useCalendarSettings } from "../components/holidays/useCalendarSettings";
import { useHolidayList } from "../components/holidays/useHolidayList";
import { useCalendarExceptions } from "../components/holidays/useCalendarExceptions";
import { useDateCheck } from "../components/holidays/useDateCheck";

const tab = ref("settings");
const error = ref("");

const { savingSettings, settings, loadSettings, saveSettings } = useCalendarSettings(error);
const {
  loadingHolidays,
  holidayYear,
  holidays,
  hiddenHolidays,
  savingHoliday,
  updateHoliday,
  removeHoliday,
  restoreHoliday,
  loadHolidays,
  syncing,
  syncYear,
  syncYearMin,
  syncYearMax,
  syncResult,
  syncHolidays,
} = useHolidayList(error);
const {
  exceptions,
  loadExceptions,
  excDate,
  excReason,
  excSkip,
  addingException,
  excError,
  addException,
  handleDeleteException,
} = useCalendarExceptions(error);
const { checking, checkDate, checkResult, checkExcluded } = useDateCheck(error);

onMounted(() => {
  loadSettings();
  if (tab.value === "holidays") loadHolidays();
  if (tab.value === "exceptions") loadExceptions();
});

watch(tab, (id) => {
  if (id === "holidays") loadHolidays();
  if (id === "exceptions") loadExceptions();
});
</script>
