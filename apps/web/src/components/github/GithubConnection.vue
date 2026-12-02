<template>
  <!-- Connection -->
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="gh-connection">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 id="gh-connection" class="text-lg font-extrabold text-text">Koneksi</h3>
        <p class="mt-1 text-sm text-text-muted">Pasang GitHub App di akun atau organisasi, lalu pilih repositori yang boleh dibaca.</p>
      </div>
      <button v-if="isAdmin" type="button" class="min-h-11 rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-60" :disabled="!status.configured || busy === 'install'" @click="emit('install')">
        {{ status.installations.length ? "Tambah akun GitHub" : "Hubungkan GitHub" }}
      </button>
    </div>
    <p v-if="!status.installations.length" class="rounded-xl bg-panel-hover p-4 text-sm text-text-muted">Belum ada akun GitHub yang terhubung.</p>
    <ul class="space-y-2">
      <li v-for="i in status.installations" :key="i.id" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
        <div class="min-w-0">
          <span class="font-bold text-text">@{{ i.accountLogin ?? i.installationId }}</span>
          <span class="ml-2 text-xs text-text-muted">{{ i.accountType === "Organization" ? "Organisasi" : "Pengguna" }} · {{ i.repositorySelection === "all" ? "semua repo" : "repo terpilih" }}</span>
          <span v-if="!i.isActive" class="ml-2 rounded-full bg-danger/10 px-2 py-0.5 text-xs font-bold text-danger">Ditangguhkan</span>
        </div>
        <div v-if="isAdmin" class="flex gap-1">
          <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-panel-hover disabled:opacity-50" :disabled="busy === `sync:${i.id}`" @click="emit('sync', i.id)">Sinkronkan repo</button>
          <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-danger/5 hover:text-danger" @click="emit('unlink', i.id, i.accountLogin)">Lepas</button>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { GithubStatus } from "../../api";
import { isAdmin } from "../../session";

defineProps<{ status: GithubStatus; busy: string | null }>();
const emit = defineEmits<{ install: []; sync: [id: string]; unlink: [id: string, account: string | null] }>();
</script>
