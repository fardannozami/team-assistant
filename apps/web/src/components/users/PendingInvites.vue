<template>
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="pending-title">
    <h3 id="pending-title" class="text-lg font-extrabold text-text">Undangan menunggu</h3>
    <ul class="mt-3 space-y-2">
      <li v-for="i in invites" :key="i.id" class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3">
        <div class="min-w-0">
          <div class="truncate font-semibold text-text">{{ i.email }}</div>
          <div class="text-xs text-text-muted">{{ i.role }} · berlaku sampai {{ date(i.expiresAt) }}<template v-if="i.invitedBy"> · oleh {{ i.invitedBy }}</template></div>
        </div>
        <div class="flex gap-1">
          <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-panel-hover" @click="emit('reinvite', i)">Buat link baru</button>
          <button type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-danger/5 hover:text-danger" @click="emit('revoke', i)">Batalkan</button>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { WebInvite } from "../../api";
import { date } from "./users";

defineProps<{ invites: WebInvite[] }>();
const emit = defineEmits<{ reinvite: [invite: WebInvite]; revoke: [invite: WebInvite] }>();
</script>
