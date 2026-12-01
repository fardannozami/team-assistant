<template>
  <fieldset class="mt-6">
    <legend class="text-sm font-extrabold text-text">Fee</legend>
    <div class="mt-2 grid gap-4 sm:grid-cols-4">
      <label class="block">
        <span :class="labelClass">Mata uang</span>
        <input v-model="form.currency" required maxlength="3" :class="inputClass" class="w-full uppercase" />
      </label>
      <label class="block">
        <span :class="labelClass">Fee</span>
        <input v-model.number="form.feeReceived" type="number" min="0" step="0.01" required :class="inputClass" class="w-full" />
      </label>
      <label class="block">
        <span :class="labelClass">Potongan platform %</span>
        <input v-model.number="form.platformFeePercent" type="number" min="0" max="99" step="0.01" required :class="inputClass" class="w-full" />
      </label>
      <label class="block">
        <span :class="labelClass">Fee diterima</span>
        <input v-model.number="totalFeeInput" type="number" min="0" step="0.01" :placeholder="`Otomatis: ${preview.auto}`" :class="inputClass" class="w-full" />
      </label>
    </div>
    <p class="mt-2 text-sm text-text-muted">
      Potongan platform: <strong class="text-text">{{ money(preview.cut, form.currency) }}</strong> · Fee diterima: <strong class="text-text">{{ money(preview.base, form.currency) }}</strong>.
      "Fee diterima" otomatis fee dikurangi potongan platform; isi hanya kalau jumlahnya berbeda.
    </p>
    <p v-if="totalFeeTooHigh" class="mt-1 text-sm font-semibold text-danger">Fee diterima lebih besar dari fee.</p>
  </fieldset>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ProjectInput } from "../../api";
import { inputClass, labelClass } from "./constants";
import { money } from "./format";

defineProps<{ preview: { cut: number; auto: number; base: number }; totalFeeTooHigh: boolean }>();
const form = defineModel<ProjectInput>({ required: true });

// Empty input means "use fee received", stored as null.
const totalFeeInput = computed({
  get: () => form.value?.totalFee ?? "",
  set: (v: number | string) => {
    if (form.value) form.value.totalFee = v === "" || v === null ? null : Number(v);
  },
});
</script>
