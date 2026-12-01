<template>
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" :aria-labelledby="`checkin-${form.kind}`">
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h3 :id="`checkin-${form.kind}`" class="text-lg font-extrabold text-text">{{ META[form.kind].title }}</h3>
        <p class="mt-1 text-sm text-text-muted">{{ META[form.kind].description }}</p>
      </div>
      <label class="inline-flex min-h-11 items-center gap-3 rounded-xl border border-border px-4 text-sm font-semibold text-text">
        <input v-model="form.isActive" type="checkbox" :disabled="!isAdmin" class="h-5 w-5 accent-accent" />Aktif
      </label>
    </div>

    <!-- Read-only for Managers: only Owner/Admin may change check-ins. -->
    <fieldset class="min-w-0 space-y-4" :disabled="!isAdmin">
      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label :for="`${form.kind}-time`" class="mb-1.5 block text-sm font-semibold text-text">Jam kirim</label>
          <input :id="`${form.kind}-time`" v-model="form.timeOfDay" type="time" required :class="inputClass" />
        </div>
        <div>
          <label :for="`${form.kind}-tz`" class="mb-1.5 block text-sm font-semibold text-text">Zona waktu</label>
          <input :id="`${form.kind}-tz`" v-model="form.timezone" type="text" placeholder="Asia/Jakarta" :class="inputClass" />
        </div>
        <div>
          <label :for="`${form.kind}-reminder`" class="mb-1.5 block text-sm font-semibold text-text">Pengingat (menit setelah dikirim)</label>
          <input :id="`${form.kind}-reminder`" v-model.number="form.reminder" type="number" min="1" max="1440" placeholder="Kosong = tanpa pengingat" :class="inputClass" />
        </div>
        <div>
          <label :for="`${form.kind}-close`" class="mb-1.5 block text-sm font-semibold text-text">Ditutup jam (opsional)</label>
          <input :id="`${form.kind}-close`" v-model="form.closeTime" type="time" :class="inputClass" />
        </div>
      </div>

      <div>
        <span class="mb-2 block text-sm font-semibold text-text">Hari</span>
        <div class="flex flex-wrap gap-2">
          <label v-for="(d, index) in DAYS" :key="d" class="inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-bold" :class="form.weekdays.includes(index) ? 'border-accent bg-accent text-white' : 'border-border bg-panel-hover text-text-muted'">
            <input type="checkbox" :checked="form.weekdays.includes(index)" class="h-4 w-4 accent-accent" @change="toggleWeekday(form.weekdays, index)" />{{ d }}
          </label>
        </div>
      </div>

      <CheckinQuestions v-model="form.questions" :kind="form.kind" />

      <p class="rounded-xl bg-panel-hover p-4 text-sm text-text-muted">{{ summary(form) }}</p>

      <div v-if="isAdmin" class="flex flex-col gap-2 sm:flex-row">
        <button type="button" class="min-h-12 flex-1 rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-60" :disabled="busy === form.kind" @click="emit('save', form)">
          {{ busy === form.kind ? "Menyimpan…" : "Simpan" }}
        </button>
        <button type="button" class="min-h-12 flex-1 rounded-xl border border-border px-4 text-sm font-bold text-text disabled:opacity-60" :disabled="!form.saved || busy === `${form.kind}:send`" :title="form.saved ? '' : 'Simpan dulu sebelum mengirim'" @click="emit('send', form)">
          {{ busy === `${form.kind}:send` ? "Mengirim…" : "Kirim sekarang" }}
        </button>
      </div>
    </fieldset>
  </section>
</template>

<script setup lang="ts">
import { isAdmin } from "../../session";
import CheckinQuestions from "./CheckinQuestions.vue";
import { DAYS, META, inputClass, summary, toggleWeekday, type Form } from "./form";

defineProps<{ busy: string | null }>();
const emit = defineEmits<{ save: [form: Form]; send: [form: Form] }>();
const form = defineModel<Form>("form", { required: true });
</script>
