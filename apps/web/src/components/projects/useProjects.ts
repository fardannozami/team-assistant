import { computed, ref } from "vue";
import { projectsApi, showToast, type Project, type ProjectPerson, type ProjectType } from "../../api";
import { localIsoDate } from "../../dates";
import { add, message, type Totals } from "./format";
import type { ProjectFilters } from "./useProjectFilters";

export type PersonTotal = { employeeId: string; name: string; projects: number; total: Totals };

const bonusPaid = (p: Project) => p.members.length > 0 && p.members.every((m) => m.bonusPaidAt);

export function useProjects(filters: ProjectFilters, loadFees: () => void) {
  const { search, typeFilter, bonusFilter, dateFrom, dateTo } = filters;
  const projects = ref<Project[]>([]);
  const people = ref<ProjectPerson[]>([]);
  const loading = ref(false);
  const error = ref("");

  async function load() {
    loading.value = true;
    error.value = "";
    try {
      [projects.value, people.value] = await Promise.all([projectsApi.list(), projectsApi.people()]);
    } catch (err) {
      error.value = message(err, "Gagal memuat project.");
    } finally {
      loading.value = false;
    }
    loadFees();
  }

  // ---- List ----

  // A project matches when its run overlaps the range: no end date means still
  // running, and one without any dates counts on the day it was last updated.
  function inDateRange(p: Project) {
    const start = p.startDate ?? p.endDate ?? localIsoDate(new Date(p.updatedAt));
    const end = p.endDate ?? (p.startDate ? "9999-12-31" : start);
    return (!dateTo.value || start <= dateTo.value) && (!dateFrom.value || end >= dateFrom.value);
  }

  const filtered = computed(() => {
    const q = search.value.trim().toLowerCase();
    return projects.value.filter(
      (p) =>
        (!typeFilter.value || p.type === typeFilter.value) &&
        (!bonusFilter.value || (bonusFilter.value === "paid") === bonusPaid(p)) &&
        inDateRange(p) &&
        (!q || [p.name, p.platform, ...p.members.map((m) => m.employeeName)].some((s) => s.toLowerCase().includes(q))),
    );
  });
  const counted = computed(() => filtered.value.filter((p) => p.status !== "cancelled"));

  const totals = computed(() => {
    // Fee diterima: what is left after the platform's cut, the base members split.
    const received: Totals = {};
    for (const p of counted.value) add(received, p.currency, p.splitBase);
    const ofType = (t: ProjectType) => counted.value.filter((p) => p.type === t).length;
    return { received, design: ofType("design"), development: ofType("development") };
  });

  const perPerson = computed<PersonTotal[]>(() => {
    const map = new Map<string, { employeeId: string; name: string; projects: Set<string>; total: Totals }>();
    for (const p of counted.value) {
      for (const m of p.members) {
        const entry = map.get(m.employeeId) ?? { employeeId: m.employeeId, name: m.employeeName, projects: new Set(), total: {} };
        entry.projects.add(p.id);
        add(entry.total, p.currency, m.fee);
        map.set(m.employeeId, entry);
      }
    }
    return [...map.values()]
      .map((e) => ({ ...e, projects: e.projects.size }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  const platforms = computed(() => [...new Set(["Upwork", "Fiverr", "Direct", ...projects.value.map((p) => p.platform)])]);

  async function remove(p: Project) {
    if (!confirm(`Hapus project "${p.name}" beserta pembagian fee-nya?`)) return;
    try {
      await projectsApi.remove(p.id);
      projects.value = projects.value.filter((x) => x.id !== p.id);
      showToast("Project dihapus.", "success");
    } catch (err) {
      showToast(message(err, "Gagal menghapus project."), "error");
    }
  }

  return { projects, people, loading, error, load, filtered, counted, totals, perPerson, platforms, remove };
}
