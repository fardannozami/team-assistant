import { ref, type Ref } from "vue";
import { holidaysApi, ApiError, showToast, type Holiday, type HolidayInput } from "../../api";

export function useHolidayList(error: Ref<string>) {
  // ---- Holidays list ----
  const loadingHolidays = ref(false);
  const holidayYear = ref(new Date().getFullYear());
  const holidays = ref<Holiday[]>([]);
  const hiddenHolidays = ref<Holiday[]>([]);

  async function loadHolidays() {
    error.value = "";
    loadingHolidays.value = true;
    try {
      const result = await holidaysApi.list(holidayYear.value);
      holidays.value = result.holidays;
      hiddenHolidays.value = result.hidden;
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal memuat hari libur.";
    } finally {
      loadingHolidays.value = false;
    }
  }

  // ---- Edit, remove, restore (this workspace only) ----
  const savingHoliday = ref(false);

  /** Runs one change and reloads; resolves to whether it was saved. */
  async function change(action: () => Promise<unknown>, done: string, failed: string) {
    error.value = "";
    savingHoliday.value = true;
    try {
      await action();
      showToast(done, "success");
      await loadHolidays();
      return true;
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : failed;
      return false;
    } finally {
      savingHoliday.value = false;
    }
  }

  const updateHoliday = (id: string, input: HolidayInput) =>
    change(() => holidaysApi.update(id, input), "Hari libur berhasil diubah.", "Gagal mengubah hari libur.");

  async function removeHoliday(holiday: Holiday) {
    if (!window.confirm(`Hapus "${holiday.name}" (${holiday.date})? Tanggal ini tidak lagi dihitung sebagai hari libur ini.`)) return;
    await change(() => holidaysApi.remove(holiday.id), "Hari libur berhasil dihapus.", "Gagal menghapus hari libur.");
  }

  const restoreHoliday = (id: string) =>
    change(() => holidaysApi.restore(id), "Hari libur dikembalikan.", "Gagal mengembalikan hari libur.");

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
  };
}
