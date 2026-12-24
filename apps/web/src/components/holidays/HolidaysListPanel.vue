<template>
  <div class="mb-7 rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
    <div class="text-lg font-extrabold text-text mb-4">Hari libur</div>
    <div class="flex items-end gap-3 mb-5 flex-wrap">
      <div class="min-w-[160px]">
        <label class="mb-1.5 block text-sm font-semibold text-text">Tahun</label>
        <input
          v-model.number="holidayYear"
          type="number"
          min="2000"
          max="2100"
          class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
          @change="emit('load')"
        />
      </div>
      <button
        class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border border-transparent text-[13px] leading-5 font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
        :disabled="loadingHolidays"
        @click="emit('load')"
      >
        Muat
      </button>
    </div>

    <div v-if="loadingHolidays && !holidays.length" class="flex flex-col items-center gap-2.5 py-24 text-center text-text-muted fade-in-fast">
      <span class="w-10 h-10 border-2 border-accent/20 border-t-accent rounded-full spin-slow" aria-hidden="true"></span> Memuat…
    </div>

    <div v-if="!loadingHolidays && !error && !holidays.length" class="flex flex-col items-center justify-center py-24 text-center text-text-muted fade-in">
      <p class="text-[17px] font-extrabold text-text mt-3.5 mb-1.5">Belum ada hari libur</p>
      <p>Pilih tahun untuk memuat kalender, atau sinkronkan kalender nasional di bawah.</p>
    </div>

    <div class="table-scroll mb-6 rounded-xl border border-border shadow-soft">
      <table class="w-full border-collapse text-[13px]">
        <thead>
          <tr class="text-text-dim">
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Tanggal</th>
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border">Nama</th>
            <th class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border w-[16%]">Jenis</th>
            <th v-if="isAdmin" class="text-left px-5 py-4 text-[11px] font-extrabold tracking-wider uppercase border-b border-border w-[18%]">Aksi</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="h in holidays" :key="h.id" class="hover:bg-panel-hover transition-colors duration-200 ease-in">
            <template v-if="editingId === h.id">
              <td class="px-5 py-4 border-b border-border align-middle text-text"><input v-model="draft.date" type="date" aria-label="Tanggal" class="w-full px-3 py-2 rounded-xl border text-sm transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border" /></td>
              <td class="px-5 py-4 border-b border-border align-middle text-text"><input v-model="draft.name" type="text" maxlength="200" aria-label="Nama" class="w-full px-3 py-2 rounded-xl border text-sm transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border" @keyup.enter="save" @keyup.esc="editingId = null" /></td>
              <td class="px-5 py-4 border-b border-border align-middle text-text">
                <select v-model="draft.type" aria-label="Jenis" class="w-full px-3 py-2 rounded-xl border text-sm transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border">
                  <option value="national">Nasional</option>
                  <option value="joint">Cuti bersama</option>
                </select>
              </td>
              <td class="px-5 py-4 border-b border-border align-middle text-text">
                <div class="flex gap-2">
                  <button class="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-[12px] font-extrabold tracking-tight border transition-all duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap border-transparent bg-accent text-white hover:bg-accent-hover" :disabled="saving || !draft.date || !draft.name.trim()" @click="save">Simpan</button>
                  <button class="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-[12px] font-extrabold tracking-tight border transition-all duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap border-border bg-panel text-text hover:bg-panel-hover" :disabled="saving" @click="editingId = null">Batal</button>
                </div>
              </td>
            </template>
            <template v-else>
              <td class="px-5 py-4 border-b border-border align-middle text-text font-mono text-[13px] text-text-dim">{{ h.date }}</td>
              <td class="px-5 py-4 border-b border-border align-middle text-text">{{ h.name }} <span v-if="h.edited" class="ml-1 text-xs text-text-muted">(diubah)</span></td>
              <td class="px-5 py-4 border-b border-border align-middle text-text">
                <span class="badge" :class="h.type === 'joint' ? 'bg-warning/8 text-warning border-warning/20' : 'bg-accent/8 text-accent border-accent/20'">{{ h.type === 'joint' ? 'Cuti bersama' : 'Nasional' }}</span>
              </td>
              <td v-if="isAdmin" class="px-5 py-4 border-b border-border align-middle text-text">
                <div class="flex gap-2">
                  <button class="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-[12px] font-extrabold tracking-tight border transition-all duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap border-border bg-panel text-text hover:bg-panel-hover" :disabled="saving" @click="edit(h)">Edit</button>
                  <button v-if="h.edited" class="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-[12px] font-extrabold tracking-tight border transition-all duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap border-border bg-panel text-text hover:bg-panel-hover" :disabled="saving" @click="emit('restore', h.id)">Kembalikan</button>
                  <button class="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-[12px] font-extrabold tracking-tight border transition-all duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap border-danger/20 bg-danger/6 text-danger hover:bg-danger/10 hover:border-danger/40" :disabled="saving" @click="emit('delete', h)">Hapus</button>
                </div>
              </td>
            </template>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="isAdmin && hiddenHolidays.length" class="mb-6">
      <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-2">Dihapus dari kalender workspace ini</div>
      <ul class="rounded-xl border border-border text-[13px]">
        <li v-for="h in hiddenHolidays" :key="h.id" class="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3 text-text-muted last:border-b-0">
          <span class="font-mono text-text-dim">{{ h.date }}</span>
          <span class="min-w-0 flex-1">{{ h.name }}</span>
          <button class="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-[12px] font-extrabold tracking-tight border transition-all duration-200 ease-in disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap border-border bg-panel text-text hover:bg-panel-hover" :disabled="saving" @click="emit('restore', h.id)">Kembalikan</button>
        </li>
      </ul>
    </div>

    <div v-if="isAdmin" class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6 reveal">
      <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-4">Sinkronkan kalender nasional</div>
      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <div class="min-w-[160px]">
          <label class="mb-1.5 block text-sm font-semibold text-text">Tahun</label>
          <input
            v-model.number="syncYear"
            type="number"
            :min="syncYearMin"
            :max="syncYearMax"
            class="w-full px-4 py-3.5 rounded-xl border text-sm placeholder-text-dim transition-all duration-200 ease-in focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20 focus-visible:outline-none bg-panel border-border"
          />
        </div>
        <button
          class="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
          :disabled="syncing"
          @click="emit('sync')"
        >
          Sinkronkan hari libur
        </button>
        <span v-if="syncResult" class="text-text">{{ syncResult.synced }} hari libur disinkronkan untuk tahun {{ syncResult.year }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import type { Holiday, HolidayInput } from "../../api";
import { isAdmin } from "../../session";

const holidayYear = defineModel<number>("holidayYear", { required: true });
const syncYear = defineModel<number>("syncYear", { required: true });

const props = defineProps<{
  error: string;
  loadingHolidays: boolean;
  holidays: Holiday[];
  hiddenHolidays: Holiday[];
  saving: boolean;
  /** Resolves to whether the change was saved, so a refused edit stays open. */
  update: (id: string, input: HolidayInput) => Promise<boolean>;
  syncing: boolean;
  syncYearMin: number;
  syncYearMax: number;
  syncResult: { year: number; synced: number } | null;
}>();

const emit = defineEmits<{ load: []; sync: []; delete: [holiday: Holiday]; restore: [id: string] }>();

const editingId = ref<string | null>(null);
const draft = ref<HolidayInput>({ date: "", name: "", type: "national" });

function edit(h: Holiday) {
  editingId.value = h.id;
  draft.value = { date: h.date, name: h.name, type: h.type };
}

async function save() {
  if (!editingId.value || props.saving || !draft.value.date || !draft.value.name.trim()) return;
  if (await props.update(editingId.value, draft.value)) editingId.value = null;
}
</script>
