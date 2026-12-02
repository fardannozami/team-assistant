<template>
  <section class="mb-6 rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="per-person-title">
    <h3 id="per-person-title" class="text-lg font-extrabold text-text">Rekap kontribusi per orang</h3>
    <p class="mt-1 text-sm text-text-muted">Dari project yang tampil di filter, tanpa project batal.</p>
    <div class="table-scroll mt-3">
      <table class="w-full border-collapse text-[13px]">
        <thead>
          <tr class="text-text-dim">
            <th class="border-b border-border px-3 py-2.5 text-left text-[11px] font-extrabold uppercase tracking-wider">Nama</th>
            <th class="border-b border-border px-3 py-2.5 text-right text-[11px] font-extrabold uppercase tracking-wider">Project</th>
            <th class="border-b border-border px-3 py-2.5 text-right text-[11px] font-extrabold uppercase tracking-wider">Total achievement</th>
            <th v-if="isAdmin" class="border-b border-border px-3 py-2.5 text-right text-[11px] font-extrabold uppercase tracking-wider">Fee</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in perPerson" :key="p.employeeId">
            <td class="border-b border-border px-3 py-2.5 text-text">{{ p.name }}</td>
            <td class="border-b border-border px-3 py-2.5 text-right tabular-nums text-text">{{ p.projects }}</td>
            <td class="border-b border-border px-3 py-2.5 text-right font-bold tabular-nums text-text">{{ formatTotals(p.total) }}</td>
            <td v-if="isAdmin" class="border-b border-border px-3 py-2.5 text-right">
              <template v-if="feeOf(p.employeeId)">
                <button
                  v-if="feeEligible(feeOf(p.employeeId)!)"
                  type="button"
                  class="min-h-9 whitespace-nowrap rounded-xl border border-accent/30 bg-accent/5 px-3 text-xs font-bold text-accent hover:bg-accent/10"
                  :aria-label="`Buat fee ${p.name}`"
                  @click="emit('fee', feeOf(p.employeeId)!)"
                >{{ money(feeOf(p.employeeId)!.statement.total, "USD") }} · Buat fee</button>
                <span v-else class="text-xs text-warning" title="Total di bawah $500, dibawa ke periode berikutnya">Belum eligible</span>
              </template>
              <span v-else class="text-text-dim">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { FeePerson } from "../../api";
import { isAdmin } from "../../session";
import { formatTotals, money } from "./format";
import type { PersonTotal } from "./useProjects";

const props = defineProps<{ perPerson: PersonTotal[]; feePeople: FeePerson[] }>();
const emit = defineEmits<{ fee: [person: FeePerson] }>();

function feeOf(employeeId: string) {
  return props.feePeople.find((f) => f.employee.id === employeeId) ?? null;
}
const feeEligible = (f: FeePerson) => f.statement.groups.some((g) => g.eligible);
</script>
