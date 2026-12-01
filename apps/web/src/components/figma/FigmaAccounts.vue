<template>
  <!-- Identity mapping (FIG-006) -->
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="fg-accounts">
    <h3 id="fg-accounts" class="text-lg font-extrabold text-text">Akun Figma anggota</h3>
    <p class="mt-1 mb-4 text-sm text-text-muted">
      Akun di bawah ini muncul dari versi dan komentar yang dicatat Figma beserta pembuatnya. Aktivitas baru dikaitkan ke anggota setelah dipetakan di sini.
      Perubahan file tanpa nama pengubah tidak pernah dikaitkan ke siapa pun.
    </p>
    <p v-if="!accounts.length" class="rounded-xl bg-panel-hover p-4 text-sm text-text-muted">Belum ada akun Figma yang terlihat. Tambahkan file lalu sinkronkan.</p>
    <ul class="space-y-2">
      <li v-for="a in accounts" :key="a.figmaId" class="flex flex-col gap-2 rounded-xl bg-panel-hover p-3 sm:flex-row sm:items-center">
        <span class="min-w-0 flex-1">
          <span class="font-semibold text-text">{{ a.handle ?? `Akun ${a.figmaId}` }}</span>
          <span class="ml-2 text-xs text-text-muted">{{ a.events }} aktivitas<template v-if="a.lastSeen"> · terakhir {{ when(a.lastSeen) }}</template></span>
        </span>
        <select :value="a.employeeId ?? ''" :disabled="!isAdmin || busy === `map:${a.figmaId}`" :aria-label="`Anggota untuk ${a.handle ?? a.figmaId}`" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm sm:w-64" @change="emit('map', a, ($event.target as HTMLSelectElement).value)">
          <option value="">Belum dipetakan</option>
          <option v-for="e in employees" :key="e.id" :value="e.id">{{ e.name }}</option>
        </select>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { Employee, FigmaAccount } from "../../api";
import { isAdmin } from "../../session";
import { when } from "./labels";

defineProps<{ accounts: FigmaAccount[]; employees: Employee[]; busy: string | null }>();
const emit = defineEmits<{ map: [account: FigmaAccount, employeeId: string] }>();
</script>
