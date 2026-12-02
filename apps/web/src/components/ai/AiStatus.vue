<template>
  <!-- Status -->
  <section class="mb-7">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-3">Status</div>
    <div class="flex flex-wrap items-center gap-3 px-4 py-4 rounded-xl border border-border bg-panel-hover">
      <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold tracking-tight uppercase border" :class="settings.configured ? 'bg-success/8 text-success border-success/20' : 'bg-text-muted/10 text-text-dim border-border'">
        {{ settings.configured ? "Aktif" : settings.sharedKeyAvailable ? "Memakai key server" : "Belum diatur" }}
      </span>
      <span v-if="settings.configured" class="text-sm text-text-muted">
        {{ providerLabel(settings.provider) }} · <span class="font-mono text-text">{{ settings.model }}</span> · key berakhiran
        <span class="font-mono text-text">…{{ settings.apiKeyHint }}</span>
      </span>
      <span v-else class="text-sm text-text-muted">Tanpa API key, bot tetap mencatat standup, tetapi tidak menjawab pertanyaan bebas.</span>
    </div>
    <p v-if="warning" class="mt-3 px-4 py-3 rounded-xl border border-warning/30 bg-warning/5 text-sm text-text slide-in">{{ warning }}</p>
  </section>
</template>

<script setup lang="ts">
import type { AiSettings } from "../../api";
import { providerLabel } from "./format";

defineProps<{ settings: AiSettings; warning: string }>();
</script>
