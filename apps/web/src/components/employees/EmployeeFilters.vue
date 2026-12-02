<template>
  <div class="flex items-end gap-3 mb-5 flex-wrap">
    <div class="min-w-[250px]">
      <label class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Cari nama atau nomor</label>
      <input
        v-model="searchQuery"
        type="search"
        placeholder="Cari anggota…"
        class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
        @input="emit('search')"
      />
    </div>
    <select
      v-model="activeFilter"
      class="px-4 py-3.5 rounded-xl border border-border text-sm leading-5 cursor-pointer bg-panel transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none"
      @change="emit('change')"
    >
      <option :value="null">Semua anggota</option>
      <option :value="true">Aktif saja</option>
      <option :value="false">Nonaktif saja</option>
    </select>
  </div>
</template>

<script setup lang="ts">
const searchQuery = defineModel<string>("search", { required: true });
const activeFilter = defineModel<boolean | null>("active", { required: true });
const emit = defineEmits<{ search: []; change: [] }>();
</script>
