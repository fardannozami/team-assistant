<template>
  <!-- Editor: teleported because the page's reveal transform would pin `fixed` to the page, under the header -->
  <Teleport to="body">
  <div v-if="form" class="fixed inset-0 z-50 flex items-end justify-center bg-text/30 backdrop-blur-sm fade-in-fast sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="editor-title" @keydown.esc="closeEditor" @keydown.tab="trapTabIn($event, formEl)">
    <form ref="formEl" novalidate :class="{ 'show-invalid': triedSave }" class="max-h-[92vh] w-full max-w-[720px] overflow-y-auto rounded-t-2xl border border-border bg-panel p-4 shadow-soft-lg sm:rounded-2xl sm:p-6" @submit.prevent="save">
      <div class="flex items-center justify-between gap-3">
        <h3 id="editor-title" class="text-lg font-extrabold text-text">{{ editingId ? "Ubah project" : "Tambah project" }}</h3>
        <button type="button" class="grid h-10 w-10 place-items-center rounded-xl text-lg text-text-dim hover:bg-panel-hover" aria-label="Tutup" @click="closeEditor">×</button>
      </div>

      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <label class="block">
          <span :class="labelClass">Nama project</span>
          <input v-model="form.name" required maxlength="300" :class="inputClass" class="w-full" />
        </label>
        <label class="block">
          <span :class="labelClass">Tipe project</span>
          <select v-model="form.type" :class="inputClass" class="w-full">
            <option v-for="(label, key) in PROJECT_TYPE_LABEL" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <label class="block">
          <span :class="labelClass">Platform</span>
          <input v-model="form.platform" required maxlength="100" list="platforms" placeholder="Upwork" :class="inputClass" class="w-full" />
          <datalist id="platforms"><option v-for="p in platforms" :key="p" :value="p" /></datalist>
        </label>
        <label class="block">
          <span :class="labelClass">Tipe payment</span>
          <select v-model="form.paymentType" :class="inputClass" class="w-full">
            <option v-for="(label, key) in PAYMENT_TYPE_LABEL" :key="key" :value="key">{{ label }}</option>
          </select>
        </label>
        <label class="block">
          <span :class="labelClass">Start date</span>
          <input v-model="form.startDate" type="date" :class="inputClass" class="w-full" />
        </label>
        <label class="block">
          <span :class="labelClass">End date</span>
          <input v-model="form.endDate" type="date" :min="form.startDate || undefined" :class="inputClass" class="w-full" />
        </label>
      </div>

      <ProjectFeeFields v-model="form" :preview="preview" :total-fee-too-high="totalFeeTooHigh" />

      <ProjectMembersFields v-model="form" :people="people" :base="preview.base" />

      <label v-if="form.type === 'development'" class="mt-6 block">
        <span :class="labelClass">Repo GitHub</span>
        <select v-model="form.githubRepo" :class="inputClass" class="w-full">
          <option v-if="!editingId || !savedRepo" value="new">Buat repo private baru</option>
          <option v-if="savedRepo && !repos.some((r) => r.fullName === savedRepo)" :value="savedRepo">{{ savedRepo }}</option>
          <option v-for="r in repos" :key="r.fullName" :value="r.fullName">{{ r.fullName }}</option>
          <option value="">Tanpa repo</option>
        </select>
        <span class="mt-1.5 block text-xs text-text-muted">Developer di project ini diundang ke repo tersebut dan dikabari alamatnya lewat WhatsApp.</span>
      </label>

      <label class="mt-6 block">
        <span :class="labelClass">Catatan</span>
        <textarea v-model="form.notes" rows="2" maxlength="2000" :class="inputClass" class="w-full py-3"></textarea>
      </label>

      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class="min-h-12 rounded-xl px-5 text-sm font-semibold text-text-muted hover:bg-panel-hover" @click="closeEditor">Batal</button>
        <button type="submit" class="min-h-12 rounded-xl bg-accent px-5 text-sm font-bold text-white disabled:opacity-60" :disabled="saving">{{ saving ? "Menyimpan…" : "Simpan" }}</button>
      </div>
    </form>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { projectsApi, type ProjectPerson } from "../../api";
import { PAYMENT_TYPE_LABEL, PROJECT_TYPE_LABEL, inputClass, labelClass } from "./constants";
import { trapTabIn } from "./dialog";
import ProjectFeeFields from "./ProjectFeeFields.vue";
import ProjectMembersFields from "./ProjectMembersFields.vue";
import { useProjectForm } from "./useProjectForm";

const props = defineProps<{ people: ProjectPerson[]; platforms: string[]; reload: () => Promise<void> }>();

const { form, formEl, editingId, savedRepo, saving, triedSave, openEditor, closeEditor, preview, totalFeeTooHigh, save } = useProjectForm(() => props.reload());

// Repos a development project may continue in; none when GitHub is not connected.
const repos = ref<{ fullName: string }[]>([]);
onMounted(() => {
  projectsApi.repos().then((list) => (repos.value = list)).catch(() => undefined);
});

defineExpose({ open: openEditor });
</script>
