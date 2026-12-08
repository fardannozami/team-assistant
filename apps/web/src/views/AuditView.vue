<template>
  <header class="mb-7">
    <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Log aktivitas</h2>
    <p class="text-text-muted text-sm mt-1">
      Siapa mengubah apa di workspace ini: dari dashboard, WhatsApp, maupun AI. Terbaru di atas.
    </p>
  </header>

  <div class="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
    <label class="flex flex-col gap-1">
      <span class="text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Dari</span>
      <input v-model="from" type="date" :max="to || undefined" :class="inputClass" class="w-full min-w-0" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Sampai</span>
      <input v-model="to" type="date" :min="from || undefined" :class="inputClass" class="w-full min-w-0" />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Oleh</span>
      <select v-model="actor" :class="inputClass" class="w-full min-w-0">
        <option value="">Semua orang</option>
        <option v-for="u in people" :key="u.id" :value="u.id">{{ u.name }}</option>
      </select>
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Lewat</span>
      <select v-model="source" :class="inputClass" class="w-full min-w-0">
        <option value="">Semua sumber</option>
        <option v-for="s in SOURCES" :key="s.id" :value="s.id">{{ s.label }}</option>
      </select>
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Bagian</span>
      <select v-model="area" :class="inputClass" class="w-full min-w-0">
        <option value="">Semua bagian</option>
        <option v-for="a in AREAS" :key="a.id" :value="a.id">{{ a.label }}</option>
      </select>
    </label>
  </div>

  <div v-if="target" class="mb-4 flex flex-wrap items-center gap-2 text-sm text-text-muted">
    Riwayat <span class="font-semibold text-text">{{ target.resource }} · {{ target.resourceId }}</span>
    <button type="button" class="min-h-10 rounded-xl border border-border px-3 text-sm font-semibold hover:bg-panel-hover" @click="target = null">Tampilkan semua</button>
  </div>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in" role="alert">{{ error }}</div>

  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-label="Daftar aktivitas">
    <div v-if="loading && !entries.length" class="flex items-center gap-3 text-sm text-text-muted">
      <span class="h-5 w-5 animate-spin rounded-full border-2 border-accent/20 border-t-accent" aria-hidden="true"></span>
      Memuat…
    </div>
    <p v-else-if="!entries.length" class="text-sm text-text-muted">Belum ada aktivitas untuk filter ini.</p>
    <ul class="space-y-2">
      <li v-for="e in entries" :key="e.id" class="rounded-xl border border-border p-3">
        <div class="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
          <time class="shrink-0 text-xs tabular-nums text-text-muted" :datetime="e.createdAt">{{ when(e.createdAt) }}</time>
          <p class="min-w-0 text-sm text-text">
            <span class="font-semibold" :title="e.actor?.email">{{ actorName(e) }}</span>
            {{ actionLabel(e.action) }}
            <span v-if="sourceLabel(e.source)" class="ml-1 whitespace-nowrap rounded-full bg-panel-hover px-2 py-0.5 text-[11px] font-semibold text-text-muted">via {{ sourceLabel(e.source) }}</span>
          </p>
        </div>
        <div v-if="e.resource || details(e.metadata).length" class="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-muted">
          <button
            v-if="e.resource && e.resourceId && !target"
            type="button"
            class="min-h-8 rounded-lg px-2 font-semibold text-accent hover:bg-accent/10"
            :title="`${e.resource} · ${e.resourceId}`"
            @click="target = { resource: e.resource, resourceId: e.resourceId }"
          >
            Riwayat {{ e.resource }}
          </button>
          <details v-if="details(e.metadata).length" class="min-w-0 flex-1">
            <summary class="cursor-pointer select-none py-1">Detail</summary>
            <dl class="mt-1 grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-panel-hover p-2">
              <template v-for="[key, value] in details(e.metadata)" :key="key">
                <dt class="font-semibold text-text-dim">{{ key }}</dt>
                <dd class="break-words text-text">{{ value }}</dd>
              </template>
            </dl>
          </details>
        </div>
      </li>
    </ul>
    <button v-if="nextCursor" type="button" class="mt-4 min-h-11 w-full rounded-xl border border-border text-sm font-semibold text-text hover:bg-panel-hover disabled:opacity-50" :disabled="loading" @click="load(true)">
      {{ loading ? "Memuat…" : "Muat lebih banyak" }}
    </button>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { ApiError, auditApi, usersApi, type AuditLogEntry } from "../api";
import { AREAS, SOURCES, actionLabel, actorName, details, sourceLabel, when } from "../components/audit/labels";
import { inputClass } from "../components/users/users";

const entries = ref<AuditLogEntry[]>([]);
const nextCursor = ref<string | null>(null);
const people = ref<{ id: string; name: string }[]>([]);
const from = ref("");
const to = ref("");
const actor = ref("");
const source = ref("");
const area = ref("");
const target = ref<{ resource: string; resourceId: string } | null>(null);
const loading = ref(false);
const error = ref("");
// A newer filter wins over a slower earlier request.
let generation = 0;

async function load(more = false) {
  const mine = ++generation;
  loading.value = true;
  error.value = "";
  try {
    const page = await auditApi.list({
      from: from.value,
      to: to.value,
      actor: actor.value,
      source: source.value,
      area: area.value,
      resource: target.value?.resource,
      resourceId: target.value?.resourceId,
      cursor: more ? (nextCursor.value ?? undefined) : undefined,
    });
    if (mine !== generation) return;
    entries.value = more ? [...entries.value, ...page.entries] : page.entries;
    nextCursor.value = page.nextCursor;
  } catch (err) {
    if (mine !== generation) return;
    if (err instanceof ApiError && err.status === 403) error.value = "Hanya Owner atau Admin yang bisa melihat log aktivitas.";
    else error.value = err instanceof ApiError ? err.message : "Gagal memuat log aktivitas.";
  } finally {
    if (mine === generation) loading.value = false;
  }
}

watch([from, to, actor, source, area, target], () => load());

onMounted(async () => {
  await load();
  try {
    people.value = (await usersApi.list()).users.map((u) => ({ id: u.id, name: u.name }));
  } catch {
    // The person filter just stays empty.
  }
});
</script>
