<template>
  <div class="border border-border rounded-xl shadow-soft-lg p-6 max-w-[560px] reveal">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-4">Periksa tanggal</div>
    <div class="flex items-end gap-3 mb-5 flex-wrap">
      <div class="min-w-[200px]">
        <label class="mb-1.5 block text-sm font-semibold text-text">Tanggal</label>
        <input v-model="checkDate" type="date"
          class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
        />
      </div>
      <button
        class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border border-transparent text-[13px] leading-5 font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
        :disabled="checking"
        @click="emit('check')"
      >
        Periksa
      </button>
    </div>

    <div v-if="checkResult" class="flex items-center gap-2.5 px-4 py-3.5 rounded-xl border border-border bg-panel-hover mt-2 slide-in">
      <span class="badge" :class="checkResult.excluded ? 'bg-success/8 text-success border-success/20' : 'bg-text-muted/10 text-text-dim border border-border'">
        {{ checkResult.excluded ? "Standup dilewati" : "Standup tidak dilewati" }}
      </span>
      <span v-if="checkResult.reason" class="ml-2 font-mono text-[13px] text-text-dim">{{ checkResult.reason }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
const checkDate = defineModel<string>("checkDate", { required: true });

defineProps<{
  checking: boolean;
  checkResult: { excluded: boolean; reason?: string } | null;
}>();

const emit = defineEmits<{ check: [] }>();
</script>
