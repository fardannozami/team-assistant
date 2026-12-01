<template>
  <div v-if="isAdmin && showAddForm" class="mb-7 rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
    <div class="mb-4 flex items-center justify-between gap-3">
      <div>
        <div class="text-lg font-extrabold text-text">Tambah anggota</div>
        <div class="mt-1 text-sm text-text-muted">Langkah {{ addStep }} dari 2</div>
      </div>
      <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-panel-hover" @click="showAddForm = false">Batal</button>
    </div>
    <div class="mb-5 h-1.5 overflow-hidden rounded-full bg-panel-hover"><div class="h-full rounded-full bg-accent transition-all" :style="{ width: addStep === 1 ? '50%' : '100%' }"></div></div>
    <form class="space-y-4" @submit.prevent="createEmployee">
      <template v-if="addStep === 1">
        <div>
          <label class="mb-1.5 block text-sm font-semibold text-text">Nama lengkap</label>
          <input v-model="empName" type="text" placeholder="Budi Santoso" required class="min-h-12 w-full rounded-xl border bg-panel px-4 text-base placeholder-text-dim focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20" :class="{ 'border-danger': createError, 'border-border': !createError }" @input="createError = ''" />
        </div>
        <div>
          <label class="mb-1.5 block text-sm font-semibold text-text">Nomor WhatsApp</label>
          <input v-model="empPhone" type="tel" placeholder="+62 812-3456-7890" required class="min-h-12 w-full rounded-xl border bg-panel px-4 text-base placeholder-text-dim focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20" :class="{ 'border-danger': createError, 'border-border': !createError }" @input="createError = ''" />
        </div>
        <div>
          <label for="emp-github" class="mb-1.5 block text-sm font-semibold text-text">Username GitHub <span class="font-normal text-text-dim">(opsional)</span></label>
          <input id="emp-github" v-model="empGithub" type="text" placeholder="budi-santoso" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" class="min-h-12 w-full rounded-xl border border-border bg-panel px-4 text-base placeholder-text-dim focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20" @input="createError = ''" />
          <p class="mt-1 text-xs text-text-dim">Agar commit &amp; PR-nya ikut masuk standup. Kosongkan untuk yang tidak pakai GitHub, misalnya tim design.</p>
        </div>
      </template>
      <template v-else>
        <div>
          <label for="emp-shift" class="mb-1.5 block text-sm font-semibold text-text">Shift</label>
          <select id="emp-shift" v-model="empShift" class="min-h-12 w-full rounded-xl border border-border bg-panel px-4 text-base focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20">
            <option v-for="(label, key) in SHIFT_LABEL" :key="key" :value="key">{{ label }}</option>
          </select>
          <p class="mt-1.5 text-xs text-text-muted">{{ SHIFT_HINT[empShift] }}</p>
        </div>
        <div>
          <label for="emp-lead" class="mb-1.5 block text-sm font-semibold text-text">Posisi</label>
          <select id="emp-lead" v-model="empLead" class="min-h-12 w-full rounded-xl border border-border bg-panel px-4 text-base focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20">
            <option :value="null">Tanpa posisi</option>
            <option v-for="(label, key) in LEAD_LABEL" :key="key" :value="key">{{ label }}</option>
          </select>
          <p class="mt-1.5 text-xs text-text-muted">Lead Design dan Lead Development mendapat bonus dari total semua project dengan tipe tersebut.</p>
        </div>
        <div class="rounded-xl bg-panel-hover p-4 text-sm text-text-muted">{{ empName }} · {{ empPhone }}<span v-if="empGithub.trim()"> · GitHub @{{ empGithub.trim().replace(/^@/, '') }}</span> · Shift {{ SHIFT_LABEL[empShift].toLowerCase() }}<span v-if="empLead"> · {{ LEAD_LABEL[empLead] }}</span></div>
      </template>
      <p v-if="createError" class="text-sm font-semibold text-danger" role="alert">{{ createError }}</p>
      <div class="flex gap-2 pt-1">
        <button v-if="addStep === 2" type="button" class="min-h-12 flex-1 rounded-xl border border-border px-4 text-sm font-bold text-text" @click="addStep = 1">Kembali</button>
        <button v-if="addStep === 1" type="button" class="min-h-12 flex-1 rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-50" :disabled="!empName.trim() || !empPhone.trim()" @click="addStep = 2">Lanjutkan</button>
        <button v-else type="submit" :disabled="creating" class="min-h-12 flex-1 rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-60">{{ creating ? 'Menyimpan…' : 'Simpan anggota' }}</button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { isAdmin } from "../../session";
import { employeesApi, ApiError, showToast, type EmployeeLead, type EmployeeShift } from "../../api";
import { LEAD_LABEL, SHIFT_HINT, SHIFT_LABEL } from "./constants";

const props = defineProps<{
  defaultRoleId: string | null;
  reload: () => Promise<void>;
}>();
const error = defineModel<string>("error", { required: true });

const showAddForm = ref(false);
const addStep = ref(1);
const empName = ref("");
const empPhone = ref("");
const empGithub = ref("");
const empShift = ref<EmployeeShift>("day");
const empLead = ref<EmployeeLead | null>(null);
const creating = ref(false);
const createError = ref("");

// Every new member starts from a blank form.
function resetAddForm() {
  empName.value = "";
  empPhone.value = "";
  empGithub.value = "";
  empShift.value = "day";
  empLead.value = null;
  createError.value = "";
  addStep.value = 1;
}

function openAddForm() {
  resetAddForm();
  showAddForm.value = true;
}

async function createEmployee() {
  createError.value = "";
  if (!empName.value.trim() || !empPhone.value.trim()) {
    createError.value = "Nama dan nomor telepon wajib diisi.";
    return;
  }
  error.value = "";
  creating.value = true;
  try {
    await employeesApi.create({
      name: empName.value.trim(),
      phone: empPhone.value.trim(),
      // Always Employee; admin is granted later from the edit form.
      roleId: props.defaultRoleId,
      githubLogin: empGithub.value.trim() || null,
      shift: empShift.value,
      lead: empLead.value,
    });
    showToast("Anggota berhasil ditambahkan.", "success");
    resetAddForm();
    showAddForm.value = false;
    await props.reload();
  } catch (err) {
    // Shown inside the form; a GitHub problem sends them back to that field.
    createError.value = err instanceof ApiError ? err.message : "Gagal menambahkan anggota.";
    if (/github/i.test(createError.value)) addStep.value = 1;
  } finally {
    creating.value = false;
  }
}

defineExpose({ openAddForm });
</script>
