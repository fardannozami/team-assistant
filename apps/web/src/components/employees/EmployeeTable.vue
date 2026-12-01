<template>
  <div class="table-scroll mb-7 hidden rounded-xl border border-border shadow-soft md:block">
    <table class="w-full border-collapse text-[13px]">
      <thead>
        <tr class="text-text-dim">
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Nama</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Telepon</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Shift</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Posisi</th>
          <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border w-[16%]">Status</th>
          <th v-if="isAdmin" class="text-right px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Aksi</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="e in employees" :key="e.id" class="transition-colors duration-200 ease-in" :class="!e.lead ? 'bg-warning/15 shadow-[inset_4px_0_0_#c4942e] hover:bg-warning/25' : isAdminRole(e.roleName) ? 'bg-accent/5 hover:bg-accent/10' : 'hover:bg-panel-hover'">
          <td class="px-5 py-4 border-b border-border align-middle text-text">
            <input v-if="editingId === e.id" v-model="draft.name" type="text" required class="px-3 py-2 rounded-xl border border-border text-[13px] bg-panel transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none w-full min-w-[140px]" />
            <label v-if="editingId === e.id" class="mt-2 flex items-center gap-2 text-[13px] font-semibold text-text"><input v-model="draft.admin" type="checkbox" class="h-4 w-4 accent-accent" /> Admin</label>
            <span v-else class="inline-flex flex-wrap items-center gap-2">{{ e.name }} <span v-if="isAdminRole(e.roleName)" class="badge" :class="roleBadgeUtils(e.roleName)">{{ e.roleName }}</span></span>
          </td>
          <td class="px-5 py-4 border-b border-border align-middle font-mono text-[13px] text-text-dim">{{ e.phone }}</td>
          <td class="px-5 py-4 border-b border-border align-middle text-text">
            <select v-if="editingId === e.id" v-model="draft.shift" aria-label="Shift" class="px-3 py-2 rounded-xl border border-border text-[13px] bg-panel transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none pr-7 cursor-pointer w-full min-w-[100px]">
              <option v-for="(label, key) in SHIFT_LABEL" :key="key" :value="key">{{ label }}</option>
            </select>
            <template v-else>{{ SHIFT_LABEL[e.shift] }}</template>
          </td>
          <td class="px-5 py-4 border-b border-border align-middle text-text">
            <select v-if="editingId === e.id" v-model="draft.lead" aria-label="Posisi" class="px-3 py-2 rounded-xl border border-border text-[13px] bg-panel transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none pr-7 cursor-pointer w-full min-w-[130px]">
              <option :value="null">—</option>
              <option v-for="(label, key) in LEAD_LABEL" :key="key" :value="key">{{ label }}</option>
            </select>
            <template v-else-if="e.lead">{{ LEAD_LABEL[e.lead] }}</template>
            <span v-else class="badge bg-warning/8 text-warning border-warning/20" title="Tanpa posisi, tidak muncul di pilihan anggota project">Belum ada posisi</span>
          </td>
          <td class="px-5 py-4 border-b border-border align-middle">
            <span class="badge" :class="e.isActive ? 'bg-success/8 text-success border-success/20' : 'bg-text-muted/10 text-text-dim border border-border'">{{ e.isActive ? "Aktif" : "Nonaktif" }}</span>
          </td>
          <td v-if="isAdmin" class="px-5 py-4 border-b border-border align-middle text-text">
            <div v-if="editingId === e.id" class="flex items-center justify-end gap-1.5">
              <button type="button" class="h-9 w-9 grid place-items-center rounded-xl border transition-colors duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed border-border text-text-muted hover:bg-panel-hover" aria-label="Batal" title="Batal" @click="editingId = null">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
              <button type="button" :disabled="savingEditId === e.id" class="h-9 w-9 grid place-items-center rounded-xl border transition-colors duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed border-accent bg-accent text-white hover:bg-accent-hover" aria-label="Simpan" title="Simpan" @click="emit('save', e.id)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
              </button>
            </div>
            <div v-else class="flex items-center justify-end gap-1.5">
              <button
                type="button"
                class="h-9 w-9 grid place-items-center rounded-xl border transition-colors duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed border-border hover:bg-panel-hover"
                :class="e.isActive ? 'text-text-muted' : 'text-success'"
                :disabled="savingId === e.id"
                :aria-label="e.isActive ? `Nonaktifkan ${e.name}` : `Aktifkan ${e.name}`"
                :title="e.isActive ? 'Nonaktifkan' : 'Aktifkan'"
                @click="emit('toggle', e)"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v10" /><path d="M18.4 6.6a9 9 0 1 1-12.77.04" /></svg>
              </button>
              <button type="button" class="h-9 w-9 grid place-items-center rounded-xl border transition-colors duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed border-border text-text hover:bg-panel-hover" :aria-label="`Ubah ${e.name}`" title="Ubah" @click="emit('edit', e)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
              </button>
              <button
                type="button"
                class="h-9 w-9 grid place-items-center rounded-xl border transition-colors duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed border-danger/30 text-danger hover:bg-danger/5"
                :disabled="deletingId === e.id"
                :aria-label="`Hapus ${e.name}`"
                title="Hapus"
                @click="emit('remove', e)"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></svg>
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { isAdmin } from "../../session";
import type { Employee } from "../../api";
import { LEAD_LABEL, SHIFT_LABEL, isAdminRole, roleBadgeUtils, type EmployeeDraft } from "./constants";

defineProps<{
  employees: Employee[];
  savingId: string | null;
  deletingId: string | null;
  savingEditId: string | null;
}>();
const editingId = defineModel<string | null>("editingId", { required: true });
const draft = defineModel<EmployeeDraft>("draft", { required: true });
const emit = defineEmits<{ save: [id: string]; toggle: [e: Employee]; edit: [e: Employee]; remove: [e: Employee] }>();
</script>
