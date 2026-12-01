<template>
  <div class="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
    <label class="sr-only" for="project-search">Cari project</label>
    <input id="project-search" v-model="search" type="search" placeholder="Cari nama project, platform, atau anggota" :class="inputClass" />
    <label class="sr-only" for="filter-type">Tipe project</label>
    <select id="filter-type" v-model="typeFilter" :class="inputClass">
      <option value="">Semua tipe</option>
      <option v-for="(label, key) in PROJECT_TYPE_LABEL" :key="key" :value="key">{{ label }}</option>
    </select>
  </div>

  <div class="-mt-2 mb-5 grid gap-3 sm:grid-cols-[auto_auto_1fr_1fr]">
    <label class="sr-only" for="filter-bonus">Status bonus</label>
    <select id="filter-bonus" v-model="bonusFilter" :class="inputClass">
      <option value="">Semua bonus</option>
      <option value="unpaid">Bonus belum dibayar</option>
      <option value="paid">Bonus sudah dibayar</option>
    </select>
    <label class="sr-only" for="filter-period">Periode</label>
    <select id="filter-period" v-model="period" :class="inputClass">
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
import type { ProjectType } from "../../api";
import { PERIOD_LABEL, PROJECT_TYPE_LABEL, inputClass, type Period } from "./constants";

const search = defineModel<string>("search", { required: true });
const typeFilter = defineModel<ProjectType | "">("typeFilter", { required: true });
const bonusFilter = defineModel<"" | "paid" | "unpaid">("bonusFilter", { required: true });
const period = defineModel<Period>("period", { required: true });
const dateFrom = defineModel<string>("dateFrom", { required: true });
const dateTo = defineModel<string>("dateTo", { required: true });
</script>
