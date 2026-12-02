<template>
  <div class="table-scroll mt-4">
    <table class="w-full border-collapse text-[13px]">
      <thead>
        <tr class="text-text-dim">
          <th class="border-b border-border px-3 py-2.5 text-left text-[11px] font-extrabold uppercase tracking-wider">Platform</th>
          <th class="border-b border-border px-3 py-2.5 text-left text-[11px] font-extrabold uppercase tracking-wider">Nama project</th>
          <th class="border-b border-border px-3 py-2.5 text-left text-[11px] font-extrabold uppercase tracking-wider">Anggota</th>
          <th class="border-b border-border px-3 py-2.5 text-right text-[11px] font-extrabold uppercase tracking-wider">Total fee</th>
          <th class="border-b border-border px-3 py-2.5 text-right text-[11px] font-extrabold uppercase tracking-wider">Kontribusi</th>
          <th class="border-b border-border px-3 py-2.5 text-right text-[11px] font-extrabold uppercase tracking-wider">Fee</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in rows" :key="r.projectId">
          <td class="border-b border-border px-3 py-2 text-text-muted">{{ r.platform }}</td>
          <td class="border-b border-border px-3 py-2 text-text">
            {{ r.name }}
            <span v-if="r.carried" class="ml-1 rounded-full bg-warning/10 px-1.5 text-[10px] font-bold text-warning" :title="`Selesai ${formatDate(r.endDate)}`">carry over</span>
          </td>
          <td class="border-b border-border px-3 py-2 text-text-muted">{{ r.members.join(", ") }}</td>
          <td class="border-b border-border px-3 py-2 text-right tabular-nums text-text">{{ money(r.total) }}</td>
          <td class="border-b border-border px-3 py-2 text-right tabular-nums text-text-muted">{{ r.fee ? `${r.contributionPercent}%` : "" }}</td>
          <td class="border-b border-border px-3 py-2 text-right tabular-nums text-text">{{ money(r.fee) }}</td>
        </tr>
        <tr v-if="!rows.length">
          <td colspan="6" class="px-3 py-6 text-center text-text-muted">Tidak ada project yang belum dibayar.</td>
        </tr>
      </tbody>
      <tfoot v-if="rows.length">
        <tr class="font-bold">
          <td colspan="3"></td>
          <td class="px-3 py-2.5 text-right tabular-nums text-text">{{ money(sum(rows.map((r) => r.total))) }}</td>
          <td class="px-3 py-2.5 text-right text-text-dim">Total</td>
          <td class="px-3 py-2.5 text-right tabular-nums text-text">{{ money(sum(rows.map((r) => r.fee))) }}</td>
        </tr>
      </tfoot>
    </table>
  </div>
</template>

<script setup lang="ts">
import type { FeeRow } from "../../api";
import { formatDate, money, sum } from "./feeFormat";

defineProps<{ rows: FeeRow[] }>();
</script>
