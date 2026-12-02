<template>
  <li class="rounded-2xl border border-border bg-panel p-4 shadow-soft sm:p-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0 flex-1">
        <div class="text-xs font-bold uppercase tracking-wider text-text-dim">{{ PROJECT_TYPE_LABEL[p.type] }} · {{ p.platform }} · {{ PAYMENT_TYPE_LABEL[p.paymentType] }}</div>
        <h3 class="mt-0.5 font-bold text-text">{{ p.name }}</h3>
        <p class="mt-0.5 text-xs text-text-muted">{{ dateRange(p) }}</p>
      </div>
    </div>

    <dl class="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm sm:grid-cols-3">
      <div><dt class="text-xs font-bold text-text-dim">Fee</dt><dd class="tabular-nums text-text">{{ money(p.feeReceived, p.currency) }}</dd></div>
      <div><dt class="text-xs font-bold text-text-dim">Potongan platform {{ p.platformFeePercent }}%</dt><dd class="tabular-nums text-text">{{ money(p.platformFee, p.currency) }}</dd></div>
      <div><dt class="text-xs font-bold text-text-dim">Fee diterima</dt><dd class="font-bold tabular-nums text-text">{{ money(p.splitBase, p.currency) }}</dd></div>
    </dl>

    <div class="mt-3 grid gap-3 sm:grid-cols-3">
      <div v-for="role in MEMBER_ROLES" :key="role.id">
        <div class="text-xs font-bold text-text-dim">{{ role.label }}</div>
        <ul v-if="membersOf(p, role.id).length" class="mt-1 space-y-0.5 text-[13px]">
          <li v-for="m in membersOf(p, role.id)" :key="m.employeeId" class="flex justify-between gap-2">
            <span class="truncate text-text">{{ m.employeeName }} <span class="text-text-dim">{{ m.sharePercent }}%</span></span>
            <span class="flex shrink-0 items-center gap-1.5">
              <span class="tabular-nums text-text-muted">{{ money(m.fee, p.currency) }}</span>
              <span
                class="rounded-full px-1.5 text-[10px] font-bold"
                :class="m.bonusPaidAt ? 'bg-success/10 text-success' : 'bg-text-muted/10 text-text-dim'"
                :title="m.bonusPaidAt ? `Bonus difinalisasi ${formatDate(m.bonusPaidAt.slice(0, 10))}` : 'Bonus belum dibayar'"
              >{{ m.bonusPaidAt ? "Paid ✓" : "Bonus belum" }}</span>
            </span>
          </li>
        </ul>
        <p v-else class="mt-1 text-[13px] text-text-dim">—</p>
      </div>
    </div>

    <p v-if="p.leadPaid.length" class="mt-2 text-xs text-success">
      Bonus lead dibayar: <span v-for="(l, i) in p.leadPaid" :key="l.group + l.employeeName">{{ i ? ", " : "" }}{{ l.employeeName }} ({{ formatDate(l.paidAt.slice(0, 10)) }})</span>
    </p>

    <p v-if="p.notes" class="mt-3 whitespace-pre-wrap text-sm text-text-muted">{{ p.notes }}</p>

    <div class="mt-3 flex justify-end gap-1">
      <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-panel-hover" @click="emit('edit', p)">Ubah</button>
      <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-danger/5 hover:text-danger" @click="emit('remove', p)">Hapus</button>
    </div>
  </li>
</template>

<script setup lang="ts">
import type { Project, ProjectMemberRole } from "../../api";
import { MEMBER_ROLES, PAYMENT_TYPE_LABEL, PROJECT_TYPE_LABEL } from "./constants";
import { dateRange, formatDate, money } from "./format";

defineProps<{ p: Project }>();
const emit = defineEmits<{ edit: [project: Project]; remove: [project: Project] }>();

function membersOf(p: Project, role: ProjectMemberRole) {
  return p.members.filter((m) => m.role === role);
}
</script>
