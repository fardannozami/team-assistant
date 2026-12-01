<template>
  <div v-if="isAdmin" class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
    <div class="mb-4 text-lg font-extrabold text-text">Ubah nomor telepon</div>
    <form class="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4 items-end" @submit.prevent="updatePhone">
      <div>
        <label class="mb-1.5 block text-sm font-semibold text-text">Anggota</label>
        <select
          v-model="phoneEmployeeId"
          class="w-full px-4 py-3.5 pr-7 rounded-xl border border-border text-sm cursor-pointer bg-panel transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none"
          required
        >
          <option :value="null">Pilih anggota</option>
          <option v-for="e in employees" :key="e.id" :value="e.id">{{ e.name }} — {{ e.phone }}</option>
        </select>
      </div>
      <div>
        <label class="mb-1.5 block text-sm font-semibold text-text">Nomor WhatsApp baru</label>
        <input
          v-model="phoneNumber"
          type="tel"
          placeholder="+62 812…"
          required
          class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
          :class="{ 'border-danger': phoneError, 'border-border': !phoneError }"
          @input="phoneError = ''"
        />
      </div>
      <p v-if="phoneError" class="col-span-full text-danger text-[11px] font-extrabold mt-1.5 slide-in">{{ phoneError }}</p>
      <div class="flex gap-2 items-end">
        <button
          type="submit"
          :disabled="!phoneEmployeeId || !phoneNumber || updatingPhone"
          class="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
        >
Simpan nomor
        </button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { isAdmin } from "../../session";
import { employeesApi, ApiError, showToast, type Employee } from "../../api";

const props = defineProps<{
  employees: Employee[];
  reload: () => Promise<void>;
}>();
const error = defineModel<string>("error", { required: true });

const phoneEmployeeId = ref<string | null>(null);
const phoneNumber = ref("");
const updatingPhone = ref(false);
const phoneError = ref("");

async function updatePhone() {
  phoneError.value = "";
  if (!phoneEmployeeId.value || !phoneNumber.value.trim()) {
    phoneError.value = "Pilih anggota dan masukkan nomor telepon.";
    return;
  }
  error.value = "";
  updatingPhone.value = true;
  try {
    await employeesApi.updatePhone(phoneEmployeeId.value, phoneNumber.value.trim());
    showToast("Nomor telepon berhasil diperbarui.", "success");
    phoneEmployeeId.value = null;
    phoneNumber.value = "";
    await props.reload();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Gagal memperbarui nomor telepon.";
  } finally {
    updatingPhone.value = false;
  }
}
</script>
