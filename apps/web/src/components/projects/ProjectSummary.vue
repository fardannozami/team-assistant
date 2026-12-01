<template>
  <section class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Ringkasan">
    <div class="rounded-2xl border border-border bg-panel p-4 shadow-soft">
      <div class="font-display text-[26px] font-extrabold tracking-tight text-text">{{ count }}</div>
      <div class="mt-1 text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Project (tanpa batal)</div>
    </div>
    <div class="rounded-2xl border border-border bg-panel p-4 shadow-soft">
      <div class="font-display text-[26px] font-extrabold tracking-tight text-text">{{ totals.design }}</div>
      <div class="mt-1 text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Project design</div>
    </div>
    <div class="rounded-2xl border border-border bg-panel p-4 shadow-soft">
      <div class="font-display text-[26px] font-extrabold tracking-tight text-text">{{ totals.development }}</div>
      <div class="mt-1 text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Project development</div>
    </div>
    <div class="rounded-2xl border border-border bg-panel p-4 shadow-soft">
      <div class="font-display text-[20px] font-extrabold tracking-tight text-success">{{ formatTotals(totals.received) }}</div>
      <div class="mt-1 text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Fee diterima</div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { formatTotals, type Totals } from "./format";

defineProps<{ count: number; totals: { received: Totals; design: number; development: number } }>();
</script>
