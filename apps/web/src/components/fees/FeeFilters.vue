<template>
  <div class="mb-5 grid gap-3 sm:grid-cols-[auto_1fr_1fr]">
    <label class="sr-only" for="fee-period">Periode</label>
    <select id="fee-period" v-model="period" :class="inputClass">
      <option v-for="(label, key) in PERIOD_LABEL" :key="key" :value="key">{{ label }}</option>
    </select>
    <label class="flex items-center gap-2">
      <span class="w-14 shrink-0 text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Dari</span>
      <input v-model="dateFrom" type="date" :max="dateTo || undefined" :class="inputClass" class="w-full min-w-0" @input="period = 'custom'" />
    </label>
    <label class="flex items-center gap-2">
      <span class="w-14 shrink-0 text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Sampai</span>
      <input v-model="dateTo" type="date" :min="dateFrom || undefined" :class="inputClass" class="w-full min-w-0" @input="period = 'custom'" />
    </label>
  </div>
</template>

<script setup lang="ts">
import { PERIOD_LABEL, inputClass, type Period } from "./feeFormat";

const period = defineModel<Period>("period", { required: true });
const dateFrom = defineModel<string>("dateFrom", { required: true });
const dateTo = defineModel<string>("dateTo", { required: true });
</script>
