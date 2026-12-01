import { ref, type Ref } from "vue";
import { localIsoDate } from "../../dates";
import { holidaysApi, ApiError } from "../../api";

// ---- Check date ----
export function useDateCheck(error: Ref<string>) {
  const checking = ref(false);
  const checkDate = ref(localIsoDate());
  const checkResult = ref<{ excluded: boolean; reason?: string } | null>(null);

  async function checkExcluded() {
    if (!checkDate.value) return;
    error.value = "";
    checking.value = true;
    try {
      checkResult.value = await holidaysApi.checkDate(checkDate.value);
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal memeriksa tanggal.";
    } finally {
      checking.value = false;
    }
  }

  return { checking, checkDate, checkResult, checkExcluded };
}
