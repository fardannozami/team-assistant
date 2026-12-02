<template>
  <div class="mb-7 space-y-3 md:hidden">
    <article v-for="e in employees" :key="e.id" class="rounded-2xl border p-4 shadow-soft" :class="!e.lead ? 'border-warning border-l-4 bg-warning/15' : isAdminRole(e.roleName) ? 'border-accent/30 bg-accent/5' : 'border-border bg-panel'">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0"><h3 class="flex flex-wrap items-center gap-2 font-bold text-text">{{ e.name }} <span v-if="isAdminRole(e.roleName)" class="badge" :class="roleBadgeUtils(e.roleName)">{{ e.roleName }}</span></h3><p class="mt-0.5 break-all font-mono text-xs text-text-dim">{{ e.phone }}</p><p class="mt-1 text-xs text-text-muted"><template v-if="e.teamName">{{ e.teamName }} · </template>Shift {{ SHIFT_LABEL[e.shift].toLowerCase() }}<span v-if="e.lead"> · {{ LEAD_LABEL[e.lead] }}</span><span v-else> · <span class="font-semibold text-warning">Belum ada posisi</span></span></p></div>
        <span class="badge shrink-0" :class="e.isActive ? 'bg-success/8 text-success border-success/20' : 'bg-text-muted/10 text-text-dim border border-border'">{{ e.isActive ? 'Aktif' : 'Nonaktif' }}</span>
      </div>
      <form v-if="editingId === e.id" class="mt-3 space-y-2 border-t border-border pt-3" @submit.prevent="emit('save', e.id)">
        <input v-model="draft.name" type="text" required placeholder="Nama" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm" />
        <select v-model="draft.teamId" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm"><option :value="null">Tanpa tim</option><option v-for="t in teams" :key="t.id" :value="t.id">{{ t.name }}</option><option :value="NEW_TEAM">+ Tim baru…</option></select>
        <input v-if="draft.teamId === NEW_TEAM" v-model="draft.newTeamName" type="text" required placeholder="Nama tim baru" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm" />
        <label class="flex min-h-11 items-center gap-2 text-sm font-semibold text-text"><input v-model="draft.admin" type="checkbox" class="h-4 w-4 accent-accent" /> Admin</label>
        <select v-model="draft.shift" aria-label="Shift" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm"><option v-for="(label, key) in SHIFT_LABEL" :key="key" :value="key">Shift {{ label.toLowerCase() }}</option></select>
        <select v-model="draft.lead" aria-label="Posisi" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm"><option :value="null">Tanpa posisi</option><option v-for="(label, key) in LEAD_LABEL" :key="key" :value="key">{{ label }}</option></select>
        <div class="flex gap-2">
          <button type="button" class="min-h-11 flex-1 rounded-xl border border-border px-3 text-sm font-bold" @click="editingId = null">Batal</button>
          <button type="submit" :disabled="savingEditId === e.id" class="min-h-11 flex-1 rounded-xl bg-accent px-3 text-sm font-bold text-white disabled:opacity-60">{{ savingEditId === e.id ? '…' : 'Simpan' }}</button>
        </div>
      </form>
      <div v-else-if="isAdmin" class="mt-3 flex items-center justify-end gap-3 border-t border-border pt-3">
        <div class="flex gap-2">
          <button class="min-h-11 rounded-xl border border-border px-3 text-xs font-bold text-text" :disabled="savingId === e.id" @click="emit('toggle', e)">{{ savingId === e.id ? '…' : e.isActive ? 'Nonaktifkan' : 'Aktifkan' }}</button>
          <button class="min-h-11 rounded-xl border border-border px-3 text-xs font-bold text-text" @click="emit('edit', e)">Ubah</button>
          <button class="min-h-11 rounded-xl border border-danger/30 px-3 text-xs font-bold text-danger disabled:opacity-60" :disabled="deletingId === e.id" @click="emit('remove', e)">{{ deletingId === e.id ? '…' : 'Hapus' }}</button>
        </div>
      </div>
    </article>
  </div>
</template>

<script setup lang="ts">
import { isAdmin } from "../../session";
import type { Employee, Team } from "../../api";
import { LEAD_LABEL, NEW_TEAM, SHIFT_LABEL, isAdminRole, roleBadgeUtils, type EmployeeDraft } from "./constants";

defineProps<{
  employees: Employee[];
  teams: Team[];
  savingId: string | null;
  deletingId: string | null;
  savingEditId: string | null;
}>();
const editingId = defineModel<string | null>("editingId", { required: true });
const draft = defineModel<EmployeeDraft>("draft", { required: true });
const emit = defineEmits<{ save: [id: string]; toggle: [e: Employee]; edit: [e: Employee]; remove: [e: Employee] }>();
</script>
