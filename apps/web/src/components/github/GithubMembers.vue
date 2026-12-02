<template>
  <!-- Identity mapping (GIT-007) -->
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="gh-members">
    <h3 id="gh-members" class="text-lg font-extrabold text-text">Akun GitHub anggota</h3>
    <p class="mt-1 mb-4 text-sm text-text-muted">
      Aktivitas hanya dikaitkan ke anggota lewat username GitHub di sini. Commit dengan email atau nama yang tidak terhubung ke akun GitHub tidak dikaitkan ke siapa pun.
    </p>
    <ul class="space-y-2">
      <li v-for="m in members" :key="m.employeeId" class="flex flex-col gap-2 rounded-xl bg-panel-hover p-3 sm:flex-row sm:items-center">
        <span class="min-w-0 flex-1 font-semibold text-text" :class="{ 'text-text-muted': !m.isActive }">{{ m.name }}<span v-if="!m.isActive" class="ml-2 text-xs font-normal">(nonaktif)</span></span>
        <div class="flex gap-2">
          <input v-model="logins[m.employeeId]" type="text" placeholder="username GitHub" maxlength="40" :aria-label="`Username GitHub ${m.name}`" :disabled="!isAdmin" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm sm:w-56" @keydown.enter="emit('save', m)" />
          <button v-if="isAdmin" type="button" class="min-h-11 shrink-0 rounded-xl border border-border bg-panel px-3 text-sm font-semibold text-text disabled:opacity-40" :disabled="(logins[m.employeeId] ?? '').trim() === (m.login ?? '') || busy === `login:${m.employeeId}`" @click="emit('save', m)">Simpan</button>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { GithubMember } from "../../api";
import { isAdmin } from "../../session";

defineProps<{ members: GithubMember[]; busy: string | null }>();
const emit = defineEmits<{ save: [member: GithubMember] }>();
const logins = defineModel<Record<string, string>>("logins", { required: true });
</script>
