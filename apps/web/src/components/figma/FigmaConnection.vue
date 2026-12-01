<template>
  <!-- Connection (FIG-001) -->
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="fg-connection">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 id="fg-connection" class="text-lg font-extrabold text-text">Koneksi</h3>
        <p class="mt-1 text-sm text-text-muted">
          Pakai Personal Access Token dari akun Figma yang punya akses ke file desain tim
          (Figma → Settings → Security → Personal access tokens).
        </p>
      </div>
      <div v-if="isAdmin && status.connected" class="flex gap-1">
        <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-panel-hover disabled:opacity-50" :disabled="busy === 'sync'" @click="emit('sync')">{{ busy === "sync" ? "Menyinkronkan…" : "Sinkronkan" }}</button>
        <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-danger/5 hover:text-danger" @click="emit('disconnect')">Lepas</button>
      </div>
    </div>

    <div v-if="status.connected && status.account" class="rounded-xl border border-border p-3 text-sm">
      <span class="font-bold text-text">{{ status.account.handle ?? status.account.id }}</span>
      <span v-if="status.account.email" class="ml-2 text-text-muted">{{ status.account.email }}</span>
      <span class="ml-2 text-xs text-text-dim">token …{{ status.tokenHint }}</span>
      <p class="mt-1 text-xs text-text-muted">
        {{ status.lastSyncedAt ? `Sinkron terakhir ${when(status.lastSyncedAt)}` : "Belum pernah disinkronkan" }} · otomatis tiap jam
        · webhook {{ status.webhooksEnabled ? "aktif" : "nonaktif (PUBLIC_API_URL belum diisi)" }}
      </p>
      <p v-if="status.lastSyncError" class="mt-2 whitespace-pre-line rounded-lg bg-warning/10 px-3 py-2 text-xs font-semibold text-warning">{{ status.lastSyncError }}</p>
    </div>
    <p v-else-if="!isAdmin" class="rounded-xl bg-panel-hover p-4 text-sm text-text-muted">Figma belum terhubung.</p>

    <form v-if="isAdmin" class="mt-3 flex flex-col gap-2 sm:flex-row" @submit.prevent="emit('connect')">
      <label class="sr-only" for="figma-token">Personal Access Token Figma</label>
      <input id="figma-token" v-model="token" type="password" autocomplete="off" :placeholder="status.connected ? 'Ganti token (figd_…)' : 'figd_…'" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm" />
      <button type="submit" class="min-h-11 shrink-0 rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-60" :disabled="!token.trim() || busy === 'connect'">
        {{ busy === "connect" ? "Memeriksa…" : status.connected ? "Ganti token" : "Hubungkan Figma" }}
      </button>
    </form>
    <p v-if="isAdmin" class="mt-2 text-xs text-text-dim">
      Scope token: <code class="font-mono">current_user:read</code>, <code class="font-mono">file_content:read</code>,
      <code class="font-mono">file_versions:read</code>, <code class="font-mono">file_comments:read</code>, dan
      <code class="font-mono">webhooks:write</code> bila memakai webhook. Token disimpan terenkripsi.
    </p>
  </section>
</template>

<script setup lang="ts">
import type { FigmaStatus } from "../../api";
import { isAdmin } from "../../session";
import { when } from "./labels";

defineProps<{ status: FigmaStatus; busy: string | null }>();
const emit = defineEmits<{ connect: []; sync: []; disconnect: [] }>();
const token = defineModel<string>("token", { required: true });
</script>
