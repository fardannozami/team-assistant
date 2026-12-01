<template>
  <div>
    <label for="ai-model" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Model</label>
    <input id="ai-model" v-model="model" type="text" :placeholder="settings.providers[provider].model || 'nama-model'" :class="inputClass" />
    <div v-if="modelOptions.length" class="mt-2">
      <p class="text-text-muted text-xs mb-1.5">Gratis dan mendukung tool calling:</p>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="m in modelOptions"
          :key="m.id"
          type="button"
          class="rounded-xl border px-3 py-2 text-left transition"
          :class="activeModel === m.id ? 'border-accent bg-accent/10' : 'border-border hover:bg-panel-hover'"
          :aria-pressed="activeModel === m.id"
          @click="model = m.id"
        >
          <span class="block font-mono text-xs font-semibold text-text">{{ m.id }}</span>
          <span class="block text-[11px] text-text-muted">{{ m.note }}</span>
        </button>
      </div>
    </div>
    <p v-else-if="provider !== 'custom'" class="mt-1.5 text-text-muted text-xs">Pilih model yang mendukung tool calling; tanpa itu bot tidak bisa membaca data tim.</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { AiProvider, AiSettings } from "../../api";
import { inputClass } from "./constants";

const props = defineProps<{ provider: AiProvider; settings: AiSettings }>();
const model = defineModel<string>({ required: true });

const modelOptions = computed(() => props.settings?.providers[props.provider].models ?? []);
const activeModel = computed(() => model.value.trim() || props.settings?.providers[props.provider].model || "");
</script>
