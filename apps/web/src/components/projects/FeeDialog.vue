<template>
  <!-- Fee: set the percents, then preview the PDF and download or send it -->
  <Teleport to="body">
  <div v-if="fee" class="fixed inset-0 z-50 flex items-end justify-center bg-text/30 backdrop-blur-sm fade-in-fast sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="fee-title" @keydown.esc="closeFee" @keydown.tab="trapTabIn($event, feeEl)">
    <div ref="feeEl" class="flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-2xl border border-border bg-panel p-4 shadow-soft-lg sm:rounded-2xl sm:p-6" :class="fee.pdfUrl ? 'max-w-[960px]' : 'max-w-[560px]'">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 id="fee-title" class="text-lg font-extrabold text-text">Fee {{ feePeriodText }} - {{ fee.person.employee.name }}</h3>
          <p class="mt-0.5 text-xs text-text-muted">{{ fee.pdfUrl ? "Preview PDF" : "Langkah 1 dari 2 · Atur persen fee" }}</p>
        </div>
        <button type="button" class="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-lg text-text-dim hover:bg-panel-hover" aria-label="Tutup" @click="closeFee">×</button>
      </div>

      <template v-if="!fee.pdfUrl">
        <div class="mt-4 space-y-2">
          <div v-for="g in fee.person.statement.groups" :key="g.group" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3">
            <div class="min-w-0">
              <div class="text-sm font-bold text-text">Fee {{ GROUP_LABEL[g.group] }}</div>
              <div class="text-xs text-text-muted">
                Total {{ money(g.base, "USD") }}
                <template v-if="g.eligible"> · tabel {{ g.tierPercent }}%</template>
                <template v-else> · belum eligible (min. $500), dibawa ke periode berikutnya</template>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <label v-if="g.eligible" class="relative">
                <span class="sr-only">Persen {{ GROUP_LABEL[g.group] }}</span>
                <input
                  v-model.number="fee.percents[g.group]"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  class="min-h-10 w-24 rounded-xl border border-border bg-panel px-3 pr-7 text-right text-sm tabular-nums focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none"
                />
                <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-text-dim">%</span>
              </label>
              <span class="w-24 text-right font-bold tabular-nums text-text">{{ g.eligible ? money(feeBonus(g), "USD") : "-" }}</span>
            </div>
          </div>
          <div class="flex items-center justify-between rounded-xl bg-warning/10 px-4 py-3">
            <span class="text-sm font-extrabold text-text">TOTAL FEE</span>
            <span class="font-display text-[20px] font-extrabold tabular-nums text-text">{{ money(feeTotal, "USD") }}</span>
          </div>
        </div>
        <div class="mt-6 flex justify-end gap-2">
          <button type="button" class="min-h-12 rounded-xl px-5 text-sm font-semibold text-text-muted hover:bg-panel-hover" @click="closeFee">Batal</button>
          <button type="button" class="min-h-12 rounded-xl bg-accent px-5 text-sm font-bold text-white hover:bg-accent-hover disabled:opacity-60" :disabled="fee.busy" @click="previewFee">{{ fee.busy ? "Membuat PDF…" : "Preview PDF" }}</button>
        </div>
      </template>

      <template v-else>
        <iframe :src="fee.pdfUrl" :title="`Preview PDF fee ${fee.person.employee.name}`" class="mt-4 h-[65vh] w-full rounded-xl border border-border bg-panel-hover"></iframe>
        <div class="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" class="mr-auto min-h-12 rounded-xl px-5 text-sm font-semibold text-text-muted hover:bg-panel-hover" :disabled="fee.busy" @click="backToPercents">Kembali</button>
          <button type="button" class="min-h-12 rounded-xl border border-border px-5 text-sm font-bold text-text hover:bg-panel-hover" @click="downloadFee">Download PDF</button>
          <button type="button" class="min-h-12 rounded-xl border border-border px-5 text-sm font-bold text-text hover:bg-panel-hover disabled:opacity-60" :disabled="fee.busy" @click="sendFee">Kirim ke WhatsApp</button>
          <button type="button" class="min-h-12 rounded-xl bg-accent px-5 text-sm font-bold text-white hover:bg-accent-hover disabled:opacity-60" :disabled="fee.busy" @click="finalizeFee">Finalisasi</button>
        </div>
      </template>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { GROUP_LABEL } from "./constants";
import { trapTabIn } from "./dialog";
import { money } from "./format";
import { useFeeDialog } from "./useFeeDialog";

const props = defineProps<{ feeRange: { from: string; to: string }; feePeriodText: string; reload: () => Promise<void> }>();

const { fee, feeEl, openFee, closeFee, backToPercents, feeBonus, feeTotal, previewFee, downloadFee, sendFee, finalizeFee } = useFeeDialog({
  range: () => props.feeRange,
  periodText: () => props.feePeriodText,
  reload: () => props.reload(),
});

defineExpose({ open: openFee });
</script>
