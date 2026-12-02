import { ref, type Ref } from "vue";
import { holidaysApi, ApiError, showToast, type Holiday } from "../../api";

export function useHolidayList(error: Ref<string>) {
  // ---- Holidays list ----
  const loadingHolidays = ref(false);
  const holidayYear = ref(new Date().getFullYear());
  const holidays = ref<Holiday[]>([]);

  async function loadHolidays() {
    error.value = "";
    loadingHolidays.value = true;
    try {
      holidays.value = await holidaysApi.list(holidayYear.value);
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal memuat hari libur.";
    } finally {
      loadingHolidays.value = false;
    }
  }

  // ---- Sync ----
  const syncing = ref(false);
  const syncYear = ref(new Date().getFullYear());
  // The API only syncs the years around now (holidays are shared by every workspace).
  const syncYearMin = syncYear.value - 1;
  const syncYearMax = syncYear.value + 1;
  const syncResult = ref<{ year: number; synced: number } | null>(null);

  async function syncHolidays() {
    error.value = "";
    syncing.value = true;
    try {
      const result = await holidaysApi.sync(syncYear.value);
      syncResult.value = { year: result.year, synced: result.synced };
      showToast(`${result.synced} hari libur disinkronkan untuk tahun ${result.year}.`, "success");
      if (holidayYear.value === result.year) {
        await loadHolidays();
      }
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal menyinkronkan hari libur.";
    } finally {
      syncing.value = false;
    }
  }

  return {
    loadingHolidays,
    holidayYear,
    holidays,
    loadHolidays,
    syncing,
    syncYear,
    syncYearMin,
    syncYearMax,
    syncResult,
    syncHolidays,
  };
}
