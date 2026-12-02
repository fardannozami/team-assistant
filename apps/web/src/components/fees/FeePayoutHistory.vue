<template>
  <div class="mt-6">
    <h4 class="text-sm font-extrabold text-text">Riwayat pembayaran</h4>
    <p v-if="!payouts.length" class="mt-1 text-sm text-text-muted">Belum ada fee {{ name }} yang difinalisasi.</p>
    <ul v-else class="mt-2 space-y-2">
      <li v-for="h in payouts" :key="h.id" class="rounded-xl border border-border px-4 py-3 text-sm">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span class="font-bold text-text">{{ GROUP_LABEL[h.group] }}</span>
            <span class="text-text-muted"> · {{ formatDate(h.periodFrom) }} – {{ formatDate(h.periodTo) }} · {{ h.percent }}% × {{ money(h.base) }} = </span>
            <span class="font-bold text-success">{{ money(h.bonus) }}</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs text-text-dim">difinalisasi {{ formatDate(h.createdAt.slice(0, 10)) }}</span>
            <button type="button" class="min-h-9 rounded-xl px-2 text-xs font-semibold text-text-muted hover:bg-danger/5 hover:text-danger" @click="emit('undo', h)">Batalkan</button>
          </div>
        </div>
        <details class="mt-1 text-xs text-text-muted">
          <summary class="cursor-pointer">{{ h.projects.length }} project</summary>
          <ul class="mt-1 space-y-0.5">
            <li v-for="pr in h.projects" :key="pr.name + pr.amount" class="flex justify-between gap-2"><span class="truncate">{{ pr.name }}</span><span class="tabular-nums">{{ money(pr.amount) }}</span></li>
          </ul>
        </details>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import type { FeePayout } from "../../api";
import { GROUP_LABEL, formatDate, money } from "./feeFormat";

defineProps<{ name: string; payouts: FeePayout[] }>();
const emit = defineEmits<{ undo: [payout: FeePayout] }>();
</script>
