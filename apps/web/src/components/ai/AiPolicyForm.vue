<template>
  <!-- Akses & batas -->
  <section class="mt-9">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-3">Akses & batas</div>
    <form class="grid gap-4" @submit.prevent="savePolicy">
      <label class="flex items-start gap-3 px-4 py-4 rounded-xl border border-border bg-panel-hover cursor-pointer">
        <input v-model="policyForm.allowEmployees" type="checkbox" class="mt-1 h-4 w-4 accent-accent" />
        <span>
          <span class="block text-sm font-bold text-text">Izinkan AI untuk karyawan</span>
          <span class="block text-sm text-text-muted">
            Mati: karyawan hanya memakai kata kunci standup (STANDUP, UBAH STANDUP, BANTUAN). Hidup: AI hanya membantu standup mereka sendiri, dengan batas harian di bawah. Owner, Admin, dan Manager selalu bisa memakai AI.
          </span>
        </span>
      </label>
      <div class="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
        <div>
          <label for="ai-employee-limit" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Pesan AI per karyawan / hari</label>
          <input id="ai-employee-limit" v-model.number="policyForm.employeeDailyLimit" type="number" min="1" max="500" required :disabled="!policyForm.allowEmployees" :class="[inputClass, 'disabled:opacity-50']" />
        </div>
        <div>
          <label for="ai-workspace-limit" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Pesan AI seluruh workspace / hari</label>
          <input id="ai-workspace-limit" v-model.number="policyForm.workspaceDailyLimit" type="number" min="1" max="10000" required :class="inputClass" />
        </div>
      </div>
      <p class="text-text-muted text-xs -mt-2">Pesan karyawan ke AI maksimal 1.000 karakter, admin 4.000. Hitungan harian direset tengah malam WIB.</p>
      <div>
        <button
          type="submit"
          :disabled="savingPolicy || !policyDirty"
          class="px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white transition hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {{ savingPolicy ? "Menyimpan…" : "Simpan batas" }}
        </button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { aiApi, ApiError, showToast, type AiPolicy } from "../../api";
import { inputClass } from "./constants";

const policy = defineModel<AiPolicy>("policy", { required: true });
const error = defineModel<string>("error", { required: true });

const policyForm = reactive<AiPolicy>({ allowEmployees: false, employeeDailyLimit: 10, workspaceDailyLimit: 200 });
const savingPolicy = ref(false);
const policyDirty = computed(
  () =>
    !!policy.value &&
    (policy.value.allowEmployees !== policyForm.allowEmployees ||
      policy.value.employeeDailyLimit !== policyForm.employeeDailyLimit ||
      policy.value.workspaceDailyLimit !== policyForm.workspaceDailyLimit),
);

function fillPolicy(p: AiPolicy) {
  policy.value = p;
  Object.assign(policyForm, p);
}

// The view mounts this form only after the policy has loaded.
fillPolicy(policy.value);

async function savePolicy() {
  error.value = "";
  savingPolicy.value = true;
  try {
    fillPolicy((await aiApi.savePolicy({ ...policyForm })).policy);
    showToast("Batas AI disimpan.", "success");
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Batas AI gagal disimpan.";
  } finally {
    savingPolicy.value = false;
  }
}
</script>
