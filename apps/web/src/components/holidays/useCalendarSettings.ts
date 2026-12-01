import { ref, type Ref } from "vue";
import { holidaysApi, ApiError, showToast, type CalendarSettings } from "../../api";

// ---- Settings ----
export function useCalendarSettings(error: Ref<string>) {
  const savingSettings = ref(false);
  const settings = ref<CalendarSettings>({
    id: "",
    country: "ID",
    timezone: "Asia/Jakarta",
    skipWeekends: true,
    skipNationalHolidays: true,
    skipJointHolidays: true,
    config: null,
    createdAt: "",
    updatedAt: "",
  });

  // Each load or action clears the shared banner first, so an old failure
  // doesn't linger (and hide the empty state) after a later success.
  async function loadSettings() {
    error.value = "";
    try {
      settings.value = await holidaysApi.getSettings();
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal memuat pengaturan kalender.";
    }
  }

  async function saveSettings() {
    error.value = "";
    savingSettings.value = true;
    try {
      await holidaysApi.updateSettings({
        country: settings.value.country,
        timezone: settings.value.timezone,
        skipWeekends: settings.value.skipWeekends,
        skipNationalHolidays: settings.value.skipNationalHolidays,
        skipJointHolidays: settings.value.skipJointHolidays,
      });
      showToast("Pengaturan kalender berhasil disimpan.", "success");
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal menyimpan pengaturan.";
    } finally {
      savingSettings.value = false;
    }
  }

  return { savingSettings, settings, loadSettings, saveSettings };
}
