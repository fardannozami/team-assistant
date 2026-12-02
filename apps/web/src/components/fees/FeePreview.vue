<template>
  <section class="min-w-0 rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="preview-title">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 id="preview-title" class="text-lg font-extrabold text-text">Fee {{ periodText }} - {{ person.employee.name }}</h3>
        <p class="mt-0.5 font-mono text-xs text-text-dim">{{ person.employee.phone }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="min-h-11 rounded-xl border border-border px-4 text-sm font-bold text-text hover:bg-panel-hover disabled:opacity-60" :disabled="busy" @click="emit('download')">Download PDF</button>
        <button type="button" class="min-h-11 rounded-xl border border-border px-4 text-sm font-bold text-text hover:bg-panel-hover disabled:opacity-60" :disabled="busy" @click="emit('sendWa')">Kirim WA</button>
        <button type="button" class="min-h-11 rounded-xl bg-accent px-4 text-sm font-bold text-white hover:bg-accent-hover disabled:opacity-60" :disabled="busy || !person.statement.groups.some((g) => g.eligible)" @click="emit('finalize')">Finalisasi</button>
      </div>
    </div>

    <FeeStatementTable :rows="person.statement.rows" />

    <FeeGroupList :person :percent-for :bonus-for :total-for @set-percent="(group, value) => emit('setPercent', group, value)" />

    <FeePayoutHistory :name="person.employee.name" :payouts @undo="(h) => emit('undo', h)" />
  </section>
</template>

<script setup lang="ts">
import type { FeeGroup, FeeGroupTotal, FeePayout, FeePerson } from "../../api";
import FeeGroupList from "./FeeGroupList.vue";
import FeePayoutHistory from "./FeePayoutHistory.vue";
import FeeStatementTable from "./FeeStatementTable.vue";

defineProps<{
  person: FeePerson;
  periodText: string;
  busy: boolean;
  payouts: FeePayout[];
  percentFor: (p: FeePerson, g: FeeGroupTotal) => number;
  bonusFor: (p: FeePerson, g: FeeGroupTotal) => number;
  totalFor: (p: FeePerson) => number;
}>();
const emit = defineEmits<{
  download: [];
  sendWa: [];
  finalize: [];
  setPercent: [group: FeeGroup, value: string];
  undo: [payout: FeePayout];
}>();
</script>
