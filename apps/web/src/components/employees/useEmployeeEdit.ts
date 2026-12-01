import { ref, type Ref } from "vue";
import { employeesApi, teamsApi, ApiError, showToast, type Employee, type Role } from "../../api";
import { NEW_TEAM, isAdminRole, type EmployeeDraft } from "./constants";

export function useEmployeeEdit(opts: {
  roles: Ref<Role[]>;
  error: Ref<string>;
  defaultRoleId: () => string | null;
  loadTeams: () => Promise<void>;
  loadEmployees: () => Promise<void>;
}) {
  const { roles, error } = opts;

  const editingId = ref<string | null>(null);
  const draft = ref<EmployeeDraft>({ name: "", teamId: null, roleId: null, admin: false, shift: "day", lead: null, newTeamName: "" });
  const savingEditId = ref<string | null>(null);

  function startEdit(employee: Employee) {
    draft.value = {
      name: employee.name,
      teamId: employee.teamId,
      roleId: employee.roleId,
      admin: isAdminRole(employee.roleName),
      shift: employee.shift,
      lead: employee.lead,
      newTeamName: "",
    };
    editingId.value = employee.id;
  }

  async function saveEdit(id: string) {
    const name = draft.value.name.trim();
    if (!name) {
      error.value = "Nama wajib diisi.";
      return;
    }
    error.value = "";
    savingEditId.value = id;
    try {
      let teamId = draft.value.teamId;
      if (teamId === NEW_TEAM) {
        const teamName = draft.value.newTeamName.trim();
        if (!teamName) {
          error.value = "Nama tim baru wajib diisi.";
          return;
        }
        teamId = (await teamsApi.create(teamName)).id;
        // Point the draft at the new team so a retry after a failed update
        // below reuses it instead of creating a duplicate.
        draft.value.teamId = teamId;
        draft.value.newTeamName = "";
        await opts.loadTeams();
      }
      await employeesApi.update(id, { name, teamId, roleId: draftRoleId(), shift: draft.value.shift, lead: draft.value.lead });
      showToast("Anggota berhasil diperbarui.", "success");
      editingId.value = null;
      await opts.loadEmployees();
    } catch (err) {
      error.value = err instanceof ApiError ? err.message : "Gagal memperbarui anggota.";
    } finally {
      savingEditId.value = null;
    }
  }

  // The admin switch only changes the role when flipped, so an Owner or
  // Manager left as is keeps their role. Off means Employee.
  function draftRoleId() {
    const { roleId, admin } = draft.value;
    const current = roles.value.find((r) => r.id === roleId)?.name ?? null;
    if (admin === isAdminRole(current)) return roleId;
    return admin ? (roles.value.find((r) => r.name === "Admin")?.id ?? roleId) : opts.defaultRoleId();
  }

  return { editingId, draft, savingEditId, startEdit, saveEdit };
}
