<template>
  <div class="mt-4 space-y-2">
    <div v-for="g in person.statement.groups" :key="g.group" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
      <div class="min-w-0">
        <div class="text-sm font-bold text-text">Fee {{ GROUP_LABEL[g.group] }}</div>
        <div class="text-xs text-text-muted">
          Total {{ money(g.base) }}
          <template v-if="g.eligible"> · tabel {{ g.tierPercent }}%</template>
          <template v-else> · belum eligible (min. $500), dibawa ke periode berikutnya</template>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <template v-if="g.eligible">
          <label class="relative">
            <span class="sr-only">Persen {{ GROUP_LABEL[g.group] }}</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              :value="percentFor(person, g)"
              class="min-h-10 w-24 rounded-xl border border-border bg-panel px-3 pr-7 text-right text-sm tabular-nums focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none"
              @input="emit('setPercent', g.group, ($event.target as HTMLInputElement).value)"
            />
            <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-text-dim">%</span>
          </label>
          <button v-if="percentFor(person, g) !== g.tierPercent" type="button" class="min-h-10 rounded-xl px-2 text-xs font-semibold text-text-muted hover:bg-panel-hover" @click="emit('setPercent', g.group, '')">Reset ke tabel</button>
        </template>
        <span class="w-24 text-right font-bold tabular-nums text-text">{{ g.eligible ? money(bonusFor(person, g)) : "-" }}</span>
      </div>
    </div>
    <div class="flex items-center justify-between rounded-xl bg-warning/10 px-4 py-3">
      <span class="text-sm font-extrabold text-text">TOTAL FEE</span>
      <span class="font-display text-[20px] font-extrabold tabular-nums text-text">{{ money(totalFor(person)) }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { FeeGroup, FeeGroupTotal, FeePerson } from "../../api";
import { GROUP_LABEL, money } from "./feeFormat";

defineProps<{
  person: FeePerson;
  percentFor: (p: FeePerson, g: FeeGroupTotal) => number;
  bonusFor: (p: FeePerson, g: FeeGroupTotal) => number;
  totalFor: (p: FeePerson) => number;
}>();
const emit = defineEmits<{ setPercent: [group: FeeGroup, value: string] }>();
</script>
