import { computed, nextTick, ref } from "vue";
import { projectsApi, showToast, type Project, type ProjectInput, type ProjectRepoResult } from "../../api";
import { localIsoDate } from "../../dates";
import { invalidField } from "./dialog";
import { message } from "./format";

/** What happened to the repo after a save, for a toast. */
export function repoMessage(result: ProjectRepoResult): string {
  if ("error" in result) return `Repo GitHub: ${result.error}`;
  const { invited, noLogin, failed } = result.grant;
  const parts = [result.created ? `Repo ${result.fullName} dibuat.` : `Repo: ${result.fullName}.`];
  if (invited.length) parts.push(`Diundang: ${invited.join(", ")}.`);
  if (noLogin.length) parts.push(`Belum punya username GitHub (hanya dikabari alamatnya): ${noLogin.join(", ")}.`);
  if (failed.length) parts.push(`Gagal diundang: ${failed.join(", ")}.`);
  return parts.join(" ");
}

// ---- Editor ----

export function useProjectForm(reload: () => Promise<void>) {
  const form = ref<ProjectInput | null>(null);
  const formEl = ref<HTMLFormElement | null>(null);
  const editingId = ref<string | null>(null);
  /** The repo the project being edited already has. */
  const savedRepo = ref<string | null>(null);
  const saving = ref(false);
  // Highlights invalid fields only once the user has tried to save.
  const triedSave = ref(false);

  // The button that opened the editor gets focus back when it closes.
  let editorOpener: HTMLElement | null = null;

  function openEditor(p: Project | null) {
    editorOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    editingId.value = p?.id ?? null;
    savedRepo.value = p?.githubRepo ?? null;
    triedSave.value = false;
    form.value = p
      ? {
          platform: p.platform,
          name: p.name,
          type: p.type,
          startDate: p.startDate,
          endDate: p.endDate,
          status: p.status,
          paymentType: p.paymentType,
          currency: p.currency,
          feeReceived: p.feeReceived,
          platformFeePercent: p.platformFeePercent,
          totalFee: p.totalFee,
          paymentStatus: p.paymentStatus,
          notes: p.notes,
          githubRepo: p.githubRepo ?? "",
          members: p.members.map((m) => ({ employeeId: m.employeeId, role: m.role, sharePercent: m.sharePercent })),
        }
      : {
          platform: "Upwork",
          name: "",
          type: "development",
          startDate: localIsoDate(),
          // Last day of the current month (day 0 of next month).
          endDate: localIsoDate(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)),
          status: "ongoing",
          paymentType: "fixed",
          currency: "USD",
          feeReceived: 0,
          platformFeePercent: 10,
          totalFee: null,
          paymentStatus: "pending",
          notes: null,
          githubRepo: "new",
          members: [],
        };
    // Move focus into the dialog: the first field (the name).
    nextTick(() => formEl.value?.querySelector<HTMLElement>("input, select, textarea")?.focus());
  }
  function closeEditor() {
    form.value = null;
    editingId.value = null;
    editorOpener?.focus();
    editorOpener = null;
  }

  const preview = computed(() => {
    const f = form.value;
    if (!f) return { cut: 0, auto: 0, base: 0 };
    const received = Number(f.feeReceived) || 0;
    const cut = Math.round(received * Math.min(Number(f.platformFeePercent) || 0, 99)) / 100;
    const auto = Math.round((received - cut) * 100) / 100;
    return { cut, auto, base: f.totalFee ?? auto };
  });
  const totalFeeTooHigh = computed(() => !!form.value && form.value.totalFee != null && form.value.totalFee > (Number(form.value.feeReceived) || 0));

  async function save() {
    if (!form.value) return;
    triedSave.value = true;
    const problem = invalidField(formEl.value);
    if (problem) {
      showToast(problem, "error");
      return;
    }
    if (totalFeeTooHigh.value) {
      showToast("Fee diterima tidak boleh lebih dari fee.", "error");
      return;
    }
    saving.value = true;
    try {
      const input: ProjectInput = {
        ...form.value,
        startDate: form.value.startDate || null,
        endDate: form.value.endDate || null,
        notes: form.value.notes?.trim() || null,
        // Only a development project has a repo; "" in the form is none.
        githubRepo: form.value.type === "development" ? form.value.githubRepo || null : undefined,
      };
      const saved = editingId.value ? await projectsApi.update(editingId.value, input) : await projectsApi.create(input);
      showToast("Project disimpan.", "success");
      if (saved.github) showToast(repoMessage(saved.github), "error" in saved.github || saved.github.grant.failed.length ? "error" : "info");
      closeEditor();
      await reload();
    } catch (err) {
      showToast(message(err, "Gagal menyimpan project."), "error");
    } finally {
      saving.value = false;
    }
  }

  return { form, formEl, editingId, savedRepo, saving, triedSave, openEditor, closeEditor, preview, totalFeeTooHigh, save };
}
