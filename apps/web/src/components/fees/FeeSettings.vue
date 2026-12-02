<template>
  <details class="mb-6 rounded-2xl border border-border bg-panel p-4 shadow-soft">
    <summary class="cursor-pointer text-sm font-bold text-text">Pengaturan · Hitung bonus mulai {{ startDate ? formatDate(startDate) : "awal" }}</summary>
    <div class="mt-3 flex flex-wrap items-end gap-3">
      <label class="block">
        <span class="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-text-dim">Hitung bonus mulai</span>
        <input v-model="startDraft" type="date" :class="inputClass" />
      </label>
      <button type="button" class="min-h-12 rounded-xl border border-border px-4 text-sm font-bold text-text hover:bg-panel-hover disabled:opacity-60" :disabled="saving" @click="emit('save')">Simpan</button>
    </div>
    <p class="mt-2 text-sm text-text-muted">Project yang selesai sebelum tanggal ini dianggap sudah dibayar di luar aplikasi dan tidak ikut carry over.</p>
  </details>
</template>

<script setup lang="ts">
import { formatDate, inputClass } from "./feeFormat";

defineProps<{ startDate: string | null; saving: boolean }>();
const emit = defineEmits<{ save: [] }>();
const startDraft = defineModel<string>("startDraft", { required: true });
</script>
