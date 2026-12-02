<template>
  <!-- Timeline (FIG-007) -->
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="fg-activity">
    <h3 id="fg-activity" class="text-lg font-extrabold text-text">Aktivitas terbaru</h3>
    <p v-if="!activity.length" class="mt-3 rounded-xl bg-panel-hover p-4 text-sm text-text-muted">Belum ada aktivitas.</p>
    <ol class="mt-2 divide-y divide-border">
      <li v-for="a in activity" :key="a.id" class="flex gap-3 py-2.5 text-sm">
        <span class="w-28 shrink-0 text-text-muted">{{ when(a.occurredAt) }}</span>
        <span class="min-w-0 flex-1">
          <span class="font-semibold text-text">{{ a.employeeName ?? a.handle ?? "Tidak diketahui" }}</span>
          <span class="text-text-muted"> · {{ TYPE_LABEL[a.type] ?? a.type }} · {{ a.file }}</span>
          <a v-if="a.url" :href="a.url" target="_blank" rel="noopener" class="block truncate text-accent hover:underline">{{ a.title }}</a>
          <span v-else class="block truncate text-text">{{ a.title }}</span>
        </span>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import type { FigmaActivity } from "../../api";
import { TYPE_LABEL, when } from "./labels";

defineProps<{ activity: FigmaActivity[] }>();
</script>
