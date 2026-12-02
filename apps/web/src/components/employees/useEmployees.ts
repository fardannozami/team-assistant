import { ref, onMounted, onBeforeUnmount } from "vue";
import {
  employeesApi,
  rolesApi,
  teamsApi,
  ApiError,
  showToast,
  type Employee,
  type Role,
  type Team,
} from "../../api";

export function useEmployees() {
  const employees = ref<Employee[]>([]);
  const roles = ref<Role[]>([]);
  const teams = ref<Team[]>([]);
  const loading = ref(false);
  const error = ref("");

  const searchQuery = ref("");
  const activeFilter = ref<boolean | null>(null);

  const savingId = ref<string | null>(null);
  const deletingId = ref<string | null>(null);

  // Only the latest request may write the list, so a slow response for an
  // older search or filter can't overwrite a newer one.
  let loadSeq = 0;
  async function loadEmployees() {
    const seq = ++loadSeq;
    loading.value = true;
    error.value = "";
    try {
      const filters: { search?: string; active?: boolean | null } = {};
      if (searchQuery.value) filters.search = searchQuery.value;
      if (activeFilter.value !== null) filters.active = activeFilter.value;
      const list = await employeesApi.list(filters);
      if (seq === loadSeq) employees.value = list;
    } catch (err) {
      if (seq === loadSeq) error.value = err instanceof ApiError ? err.message : "Gagal memuat anggota.";
    } finally {
      if (seq === loadSeq) loading.value = false;
    }
  }

  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  function searchEmployees() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadEmployees, 250);
  }
  onBeforeUnmount(() => clearTimeout(searchTimer));

  // New members start as Employee, the role the server would give them anyway.
  function defaultRoleId() {
    return roles.value.find((r) => r.name === "Employee")?.id ?? null;
  }

  async function loadRoles() {
    try {
      // PM is a dashboard-only role, never a WhatsApp member's.
      roles.value = (await rolesApi.list()).filter((r) => r.name !== "PM");
    } catch {
      roles.value = [];
    }
  }

  async function loadTeams() {
    try {
      teams.value = await teamsApi.list();
    } catch {
      teams.value = [];
    }
  }

  onMounted(async () => {
    await loadEmployees();
    await Promise.all([loadRoles(), loadTeams()]);
  });

  async function toggleActive(e: Employee) {
    const confirmed = window.confirm(
      `Yakin ingin ${e.isActive ? "menonaktifkan" : "mengaktifkan"} "${e.name}"?`
    );
    if (!confirmed) return;

    savingId.value = e.id;
    try {
      await employeesApi.setActive(e.id, !e.isActive);
      showToast(`${e.name} ${e.isActive ? "dinonaktifkan" : "diaktifkan"}.`, "success");
      await loadEmployees();
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal memperbarui anggota.";
    } finally {
      savingId.value = null;
    }
  }

  async function removeEmployee(e: Employee) {
    const confirmed = window.confirm(
      `Hapus "${e.name}" secara permanen? Hanya anggota tanpa riwayat yang bisa dihapus.`
    );
    if (!confirmed) return;

    error.value = "";
    deletingId.value = e.id;
    try {
      await employeesApi.remove(e.id);
      showToast(`${e.name} dihapus.`, "success");
      await loadEmployees();
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal menghapus anggota.";
    } finally {
      deletingId.value = null;
    }
  }

  return {
    employees,
    roles,
    teams,
    loading,
    error,
    searchQuery,
    activeFilter,
    savingId,
    deletingId,
    loadEmployees,
    searchEmployees,
    defaultRoleId,
    loadTeams,
    toggleActive,
    removeEmployee,
  };
}
