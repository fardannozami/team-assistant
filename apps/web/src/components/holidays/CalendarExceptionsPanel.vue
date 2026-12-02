<template>
  <div class="mb-7 rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-4">Pengecualian manual</div>

    <div class="table-scroll mb-6 rounded-xl border border-border shadow-soft">
      <table class="w-full border-collapse text-[13px]">
        <thead>
          <tr class="text-text-dim">
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Tanggal</th>
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Alasan</th>
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border w-[16%]">Lewati</th>
            <th v-if="isAdmin" class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border w-[18%]">Aksi</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="e in exceptions" :key="e.id" class="hover:bg-panel-hover transition-colors duration-200 ease-in">
            <td class="px-5 py-4 border-b border-border align-middle text-text font-mono text-[13px] text-text-dim">{{ e.date }}</td>
            <td class="px-5 py-4 border-b border-border align-middle text-text">{{ e.reason || "—" }}</td>
            <td class="px-5 py-4 border-b border-border align-middle text-text">
              <span class="badge" :class="e.skip ? 'bg-success/8 text-success border-success/20' : 'bg-text-muted/10 text-text-dim border border-border'">{{ e.skip ? "Ya" : "Tidak" }}</span>
            </td>
            <td v-if="isAdmin" class="px-5 py-4 border-b border-border align-middle text-text flex gap-2">
              <button
                class="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-[12px] font-extrabold tracking-tight border border-danger/20 bg-danger/6 text-danger transition-all duration-200 ease-in hover:bg-danger/10 hover:border-danger/40 whitespace-nowrap"
                @click="emit('delete', e.id)"
              >
                Hapus
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="isAdmin" class="flex items-center gap-3 mb-4 flex-wrap mt-4">
      <div class="min-w-[170px]" :class="{ 'border-danger': excError, 'border-border': !excError }">
        <label class="mb-1.5 block text-sm font-semibold text-text">Tanggal</label>
        <input v-model="excDate" type="date" class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
          @input="excError = ''"
        />
      </div>
      <div class="min-w-[200px]">
        <label class="mb-1.5 block text-sm font-semibold text-text">Alasan</label>
        <input v-model="excReason" type="text" placeholder="Libur kantor"
          class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
        />
      </div>
      <div class="flex items-center gap-2.5 mb-3 cursor-pointer leading-none">
        <input id="excSkip" v-model="excSkip" type="checkbox" class="w-4 h-4 shrink-0 accent-accent cursor-pointer" />
        <label for="excSkip" class="text-[11px] font-extrabold tracking-tight text-text">Lewati standup pada tanggal ini</label>
      </div>
      <p v-if="excError" class="col-span-full text-danger text-[11px] font-extrabold mt-1.5 slide-in">{{ excError }}</p>
      <button
        class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
        :disabled="addingException"
        @click="emit('add')"
      >
        Tambah pengecualian
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CalendarException } from "../../api";
import { isAdmin } from "../../session";

const excDate = defineModel<string>("excDate", { required: true });
const excReason = defineModel<string>("excReason", { required: true });
const excSkip = defineModel<boolean>("excSkip", { required: true });
const excError = defineModel<string>("excError", { required: true });

defineProps<{
  exceptions: CalendarException[];
  addingException: boolean;
}>();

const emit = defineEmits<{ add: []; delete: [id: string] }>();
</script>
