<template>
  <!-- Activity (GIT-008) -->
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="gh-activity">
    <h3 id="gh-activity" class="text-lg font-extrabold text-text">Aktivitas 7 hari terakhir</h3>
    <p v-if="!summary.length" class="mt-3 rounded-xl bg-panel-hover p-4 text-sm text-text-muted">Belum ada aktivitas yang terkait ke anggota.</p>
    <ul v-else class="mt-3 grid gap-2 sm:grid-cols-2">
      <li v-for="s in summary" :key="s.employeeId" class="rounded-xl border border-border p-3">
        <div class="font-bold text-text">{{ s.employeeName }}</div>
        <ul class="mt-1 text-sm text-text-muted">
          <li v-for="line in summaryLines(s.counts)" :key="line">{{ line }}</li>
        </ul>
      </li>
    </ul>

    <h4 class="mt-6 mb-2 text-sm font-extrabold uppercase tracking-wider text-text-dim">Terbaru</h4>
    <p v-if="!activity.length" class="rounded-xl bg-panel-hover p-4 text-sm text-text-muted">Belum ada aktivitas.</p>
    <ol class="divide-y divide-border">
      <li v-for="a in activity" :key="a.id" class="flex gap-3 py-2.5 text-sm">
        <span class="w-28 shrink-0 text-text-muted">{{ when(a.occurredAt) }}</span>
        <span class="min-w-0 flex-1">
          <span class="font-semibold text-text">{{ a.employeeName ?? (a.actorLogin ? `@${a.actorLogin}` : "Tidak diketahui") }}</span>
          <span class="text-text-muted"> · {{ TYPE_LABEL[a.type] ?? a.type }} · {{ a.repository }}</span>
          <a v-if="a.url" :href="a.url" target="_blank" rel="noopener" class="block truncate text-accent hover:underline">{{ a.title }}</a>
          <span v-else class="block truncate text-text">{{ a.title }}</span>
        </span>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import type { GithubActivity, GithubSummary } from "../../api";
import { summaryLines, TYPE_LABEL, when } from "./labels";

defineProps<{ summary: GithubSummary[]; activity: GithubActivity[] }>();
</script>
