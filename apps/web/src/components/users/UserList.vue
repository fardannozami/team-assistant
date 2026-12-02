<template>
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="users-title">
    <h3 id="users-title" class="text-lg font-extrabold text-text">Pengguna dashboard</h3>
    <div v-if="loading && !users.length" class="mt-3 flex items-center gap-3 text-sm text-text-muted">
      <span class="h-5 w-5 animate-spin rounded-full border-2 border-accent/20 border-t-accent" aria-hidden="true"></span>
      Memuat…
    </div>
    <ul class="mt-3 space-y-2">
      <li v-for="u in users" :key="u.id" class="flex flex-col gap-2 rounded-xl border border-border p-3 sm:flex-row sm:items-center">
        <div class="min-w-0 flex-1">
          <div class="truncate font-semibold" :class="u.isActive ? 'text-text' : 'text-text-muted line-through'">
            {{ u.name }}<span v-if="u.email === me?.user.email" class="ml-2 text-xs font-normal text-text-muted">(Anda)</span>
          </div>
          <div class="truncate text-xs text-text-muted">{{ u.email }}</div>
        </div>
        <span v-if="u.isOwner" class="self-start rounded-full bg-accent/10 px-2.5 py-1 text-xs font-bold text-accent sm:self-center">Owner</span>
        <template v-else-if="u.email === me?.user.email">
          <span class="self-start rounded-full bg-panel-hover px-2.5 py-1 text-xs font-bold text-text-muted sm:self-center">{{ u.role }}</span>
        </template>
        <div v-else class="flex gap-2">
          <select :value="u.role ?? ''" :aria-label="`Peran ${u.name}`" class="min-h-11 rounded-xl border border-border bg-panel px-3 text-sm" :disabled="!u.isActive || busy === u.id" @change="emit('update', u, { role: ($event.target as HTMLSelectElement).value as InvitableRole })">
            <option v-if="!['Admin', 'Manager', 'PM'].includes(u.role ?? '')" :value="u.role ?? ''" disabled>{{ u.role ?? "Tanpa peran" }}</option>
            <option value="Admin">Admin</option>
            <option value="Manager">Manager</option>
            <option value="PM">PM</option>
          </select>
          <button type="button" class="min-h-11 rounded-xl border border-border px-3 text-sm font-semibold disabled:opacity-50" :class="u.isActive ? 'text-text-muted hover:bg-danger/5 hover:text-danger' : 'text-text hover:bg-panel-hover'" :disabled="busy === u.id" @click="emit('toggleActive', u)">
            {{ u.isActive ? "Nonaktifkan" : "Aktifkan" }}
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { InvitableRole, Me, WebUser } from "../../api";

defineProps<{ users: WebUser[]; me: Me | null; loading: boolean; busy: string | null }>();
const emit = defineEmits<{
  update: [user: WebUser, input: { role?: InvitableRole; isActive?: boolean }];
  toggleActive: [user: WebUser];
}>();
</script>
