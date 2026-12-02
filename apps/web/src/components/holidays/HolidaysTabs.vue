<template>
  <div class="mb-7 flex overflow-x-auto border-b border-border">
    <button
      v-for="t in TABS"
      :key="t.id"
      class="flex-shrink-0 h-10 flex items-center px-4 text-[12px] font-extrabold tracking-tight uppercase border-b-2 border-transparent whitespace-nowrap transition-colors duration-200 ease-in hover:text-accent hover:bg-accent/4"
      :class="{ 'text-accent border-accent bg-accent/4': tab === t.id }"
      @click="tab = t.id"
    >
      {{ t.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { TABS } from "./holidayTabs";

const tab = defineModel<string>({ required: true });
</script>
