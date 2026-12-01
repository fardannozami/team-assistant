<template>
  <ul class="space-y-2" aria-label="Anggota">
    <li v-for="p in people" :key="p.employee.id">
      <button
        type="button"
        class="w-full rounded-2xl border bg-panel p-4 text-left shadow-soft transition hover:border-accent/40"
        :class="selectedId === p.employee.id ? 'border-accent ring-2 ring-accent/20' : 'border-border'"
        :aria-pressed="selectedId === p.employee.id"
        @click="selectedId = p.employee.id"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="truncate font-bold text-text">{{ p.employee.name }}</div>
            <div v-if="p.employee.lead" class="mt-0.5 text-xs font-semibold text-accent">{{ LEAD_LABEL[p.employee.lead] }}</div>
          </div>
          <div class="shrink-0 text-right font-display text-[17px] font-extrabold tabular-nums" :class="totalFor(p) > 0 ? 'text-success' : 'text-text-dim'">{{ money(totalFor(p)) }}</div>
        </div>
        <ul class="mt-2 space-y-0.5 text-xs">
          <li v-for="g in p.statement.groups" :key="g.group" class="flex justify-between gap-2">
            <span class="text-text-muted">{{ GROUP_LABEL[g.group] }} {{ money(g.base) }}</span>
            <span v-if="g.eligible" class="font-semibold text-success">{{ percentFor(p, g) }}%</span>
            <span v-else class="text-warning">belum eligible</span>
          </li>
        </ul>
      </button>
    </li>
  </ul>
</template>

<script setup lang="ts">
import type { FeeGroupTotal, FeePerson } from "../../api";
import { GROUP_LABEL, LEAD_LABEL, money } from "./feeFormat";

defineProps<{
  people: FeePerson[];
  percentFor: (p: FeePerson, g: FeeGroupTotal) => number;
  totalFor: (p: FeePerson) => number;
}>();
const selectedId = defineModel<string | null>("selectedId", { required: true });
</script>
