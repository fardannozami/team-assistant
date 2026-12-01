import { ref } from "vue";
import { localIsoDate } from "../../dates";
import {
  reportsApi,
  ApiError,
  type DailyReport,
  type WeeklyReport,
} from "../../api";

export function useDailyReport() {
  const dailyDate = ref(localIsoDate());
  const dailyReport = ref<DailyReport | null>(null);
  const loadingDaily = ref(false);
  const dailyError = ref("");

  async function loadDaily() {
    loadingDaily.value = true;
    dailyError.value = "";
    try {
      dailyReport.value = await reportsApi.daily(dailyDate.value);
    } catch (err) {
      dailyError.value = err instanceof ApiError ? err.message : "Gagal memuat laporan harian.";
    } finally {
      loadingDaily.value = false;
    }
  }

  return { dailyDate, dailyReport, loadingDaily, dailyError, loadDaily };
}

export function useWeeklyReport() {
  const weeklyReport = ref<WeeklyReport | null>(null);
  const loadingWeekly = ref(false);
  const weeklyError = ref("");

  async function loadWeekly() {
    loadingWeekly.value = true;
    weeklyError.value = "";
    try {
      weeklyReport.value = await reportsApi.weekly();
    } catch (err) {
      weeklyError.value = err instanceof ApiError ? err.message : "Gagal memuat laporan mingguan.";
    } finally {
      loadingWeekly.value = false;
    }
  }

  return { weeklyReport, loadingWeekly, weeklyError, loadWeekly };
}
