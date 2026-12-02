import { ref, type Ref } from "vue";
import { holidaysApi, ApiError, showToast, type CalendarException } from "../../api";

// ---- Exceptions ----
export function useCalendarExceptions(error: Ref<string>) {
  const loadingExceptions = ref(false);
  const exceptions = ref<CalendarException[]>([]);

  async function loadExceptions() {
    error.value = "";
    loadingExceptions.value = true;
    try {
      exceptions.value = await holidaysApi.listExceptions();
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal memuat pengecualian.";
    } finally {
      loadingExceptions.value = false;
    }
  }

  const excDate = ref("");
  const excReason = ref("");
  const excSkip = ref(true);
  const addingException = ref(false);
  const excError = ref("");

  async function addException() {
    excError.value = "";
    if (!excDate.value) {
      excError.value = "Tanggal wajib diisi.";
      return;
    }
    error.value = "";
    addingException.value = true;
    try {
      await holidaysApi.createException({
        date: excDate.value,
        reason: excReason.value || null,
        skip: excSkip.value,
      });
      showToast("Pengecualian berhasil ditambahkan.", "success");
      excDate.value = "";
      excReason.value = "";
      excSkip.value = true;
      await loadExceptions();
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal menambahkan pengecualian.";
    } finally {
      addingException.value = false;
    }
  }

  async function handleDeleteException(id: string) {
    if (!window.confirm("Hapus pengecualian ini?")) return;
    error.value = "";
    try {
      await holidaysApi.deleteException(id);
      showToast("Pengecualian berhasil dihapus.", "success");
      await loadExceptions();
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal menghapus pengecualian.";
    }
  }

  return {
    loadingExceptions,
    exceptions,
    loadExceptions,
    excDate,
    excReason,
    excSkip,
    addingException,
    excError,
    addException,
    handleDeleteException,
  };
}
