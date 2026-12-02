<template>
  <!-- Pemakaian -->
  <section class="mt-9">
    <div class="flex items-baseline justify-between gap-3 mb-3">
      <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim">Pemakaian 7 hari terakhir</div>
      <div class="text-sm text-text-muted">Hari ini: <span class="font-bold text-text">{{ usage.today }}</span> / {{ policy?.workspaceDailyLimit }}</div>
    </div>
    <p v-if="usage.week.length === 0" class="text-sm text-text-muted">Belum ada pemakaian AI.</p>
    <div v-else class="overflow-x-auto rounded-xl border border-border">
      <table class="w-full text-sm">
        <thead class="bg-panel-hover text-left text-[11px] font-extrabold uppercase tracking-wider text-text-dim">
          <tr>
            <th class="px-4 py-2.5">Anggota</th>
            <th class="px-4 py-2.5 text-right">Hari ini</th>
            <th class="px-4 py-2.5 text-right">7 hari</th>
            <th class="px-4 py-2.5 text-right">Token</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in usage.week" :key="row.name" class="border-t border-border">
            <td class="px-4 py-2.5 text-text">{{ row.name }}</td>
            <td class="px-4 py-2.5 text-right tabular-nums">{{ row.today }}</td>
            <td class="px-4 py-2.5 text-right tabular-nums">{{ row.messages }}</td>
            <td class="px-4 py-2.5 text-right tabular-nums text-text-muted">{{ row.tokens.toLocaleString("id-ID") }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { AiPolicy, AiUsage } from "../../api";

defineProps<{ usage: AiUsage; policy: AiPolicy | null }>();
</script>
