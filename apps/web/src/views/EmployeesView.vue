<template>
  <header class="flex items-baseline justify-between gap-3 flex-wrap mb-7">
    <div>
      <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Anggota tim</h2>
      <p class="text-text-muted text-sm mt-1">
        Daftar anggota tim dan nomor WhatsApp mereka.
      </p>
    </div>
    <div v-if="isAdmin" class="flex items-center gap-2 flex-wrap">
    <button
      :disabled="loading || sendingOnboarding"
      class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight border border-border bg-panel text-text transition-all duration-200 ease-in hover:bg-panel-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
      @click="sendOnboarding"
    >
      {{ sendingOnboarding ? "Mengirim…" : "Kirim onboarding" }}
    </button>
    <button
      :disabled="loading"
      class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover hover:shadow-[0_0_0_12px_rgba(63,68,226,0.45)] active:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
      @click="addForm?.openAddForm()"
    >
      Tambah anggota
    </button>
    </div>
  </header>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in">{{ error }}</div>

  <EmployeeFilters v-model:search="searchQuery" v-model:active="activeFilter" @search="searchEmployees" @change="loadEmployees" />

  <div v-if="loading && !employees.length" class="flex flex-col items-center gap-2.5 py-24 text-center text-text-muted fade-in-fast">
    <span class="w-10 h-10 border-2 border-accent/20 border-t-accent rounded-full spin-slow" aria-hidden="true"></span>
    <span class="text-sm font-extrabold tracking-tight">Memuat anggota…</span>
  </div>

  <div v-if="!loading && !error && !employees.length" class="flex flex-col items-center justify-center py-24 text-center fade-in">
    <div class="w-14 h-14 rounded-full border border-border bg-panel-hover flex items-center justify-center text-text-dim mb-4" aria-hidden="true">—</div>
    <h3 class="text-[18px] font-extrabold tracking-tight text-text mb-1">Anggota tidak ditemukan</h3>
    <p class="text-text-muted text-sm">Tambahkan anggota pertama untuk memulai.</p>
  </div>

  <EmployeeCardList
    v-model:editing-id="editingId"
    v-model:draft="draft"
    :employees="employees"
    :teams="teams"
    :saving-id="savingId"
    :deleting-id="deletingId"
    :saving-edit-id="savingEditId"
    @save="saveEdit"
    @toggle="toggleActive"
    @edit="startEdit"
    @remove="removeEmployee"
  />

  <EmployeeTable
    v-model:editing-id="editingId"
    v-model:draft="draft"
    :employees="employees"
    :saving-id="savingId"
    :deleting-id="deletingId"
    :saving-edit-id="savingEditId"
    @save="saveEdit"
    @toggle="toggleActive"
    @edit="startEdit"
    @remove="removeEmployee"
  />

  <EmployeeAddForm ref="addForm" v-model:error="error" :default-role-id="defaultRoleId()" :reload="loadEmployees" />

  <EmployeePhoneForm v-model:error="error" :employees="employees" :reload="loadEmployees" />
</template>

<script setup lang="ts">
import { ref, useTemplateRef } from "vue";
import { isAdmin } from "../session";
import { employeesApi } from "../api/employees";
import { showToast } from "../api/toast";
import EmployeeFilters from "../components/employees/EmployeeFilters.vue";
import EmployeeCardList from "../components/employees/EmployeeCardList.vue";
import EmployeeTable from "../components/employees/EmployeeTable.vue";
import EmployeeAddForm from "../components/employees/EmployeeAddForm.vue";
import EmployeePhoneForm from "../components/employees/EmployeePhoneForm.vue";
import { useEmployees } from "../components/employees/useEmployees";
import { useEmployeeEdit } from "../components/employees/useEmployeeEdit";

const {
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
} = useEmployees();

const { editingId, draft, savingEditId, startEdit, saveEdit } = useEmployeeEdit({ roles, error, defaultRoleId, loadTeams, loadEmployees });

const addForm = useTemplateRef("addForm");

const sendingOnboarding = ref(false);

async function sendOnboarding() {
  const confirmed = window.confirm(
    "Kirim pesan onboarding lewat WhatsApp ke semua anggota aktif? Isinya sesuai role masing-masing, dikirim satu per satu dengan jeda 5 detik."
  );
  if (!confirmed) return;
  sendingOnboarding.value = true;
  error.value = "";
  try {
    const r = await employeesApi.sendOnboarding();
    const g = r.groups;
    showToast(
      `Onboarding dikirim ke ${r.queued} anggota (Admin/Owner ${g.admin}, Manager ${g.manager}, PM ${g.pm}, Employee ${g.employee}); selesai sekitar ${Math.ceil(r.seconds / 60)} menit.`,
      "success"
    );
  } catch (e) {
    error.value = e instanceof Error ? e.message : "Gagal mengirim onboarding.";
  } finally {
    sendingOnboarding.value = false;
  }
}
</script>
