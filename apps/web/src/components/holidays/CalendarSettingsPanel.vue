<template>
  <div class="max-w-[560px] rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-4">Pengaturan kalender</div>
    <!-- Managers may read the calendar settings; only Owner/Admin may change them. -->
    <form class="flex flex-col gap-5" @submit.prevent="emit('save')">
      <fieldset class="flex min-w-0 flex-col gap-5" :disabled="!isAdmin">
        <div>
          <label class="mb-1.5 block text-sm font-semibold text-text">Negara</label>
          <input v-model="settings.country" type="text"
            class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
          />
        </div>
        <div>
          <label class="mb-1.5 block text-sm font-semibold text-text">Zona waktu</label>
          <input v-model="settings.timezone" type="text" placeholder="Asia/Jakarta"
            class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
          />
        </div>
        <div class="flex items-center gap-2.5 mb-3 cursor-pointer leading-none">
          <input id="skipWeekends" v-model="settings.skipWeekends" type="checkbox" class="w-4 h-4 shrink-0 accent-accent cursor-pointer" />
          <label for="skipWeekends" class="text-[11px] font-extrabold tracking-tight text-text">Lewati akhir pekan</label>
        </div>
        <div class="flex items-center gap-2.5 mb-3 cursor-pointer leading-none">
          <input id="skipNational" v-model="settings.skipNationalHolidays" type="checkbox" class="w-4 h-4 shrink-0 accent-accent cursor-pointer" />
          <label for="skipNational" class="text-[11px] font-extrabold tracking-tight text-text">Lewati hari libur nasional</label>
        </div>
        <div class="flex items-center gap-2.5 mb-3 cursor-pointer leading-none">
          <input id="skipJoint" v-model="settings.skipJointHolidays" type="checkbox" class="w-4 h-4 shrink-0 accent-accent cursor-pointer" />
          <label for="skipJoint" class="text-[11px] font-extrabold tracking-tight text-text">Lewati cuti bersama</label>
        </div>
      </fieldset>
      <div v-if="isAdmin" class="flex gap-2 items-end">
        <button
          class="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
          type="submit"
          :disabled="savingSettings"
        >
          Simpan pengaturan
        </button>
      </div>
    </form>
    <p class="text-text-muted text-[12px] mt-2">Bawaan: negara ID, zona waktu Asia/Jakarta.</p>
  </div>
</template>

<script setup lang="ts">
import type { CalendarSettings } from "../../api";
import { isAdmin } from "../../session";

// The form edits the parent's settings object in place.
const settings = defineModel<CalendarSettings>("settings", { required: true });

defineProps<{ savingSettings: boolean }>();

const emit = defineEmits<{ save: [] }>();
</script>
