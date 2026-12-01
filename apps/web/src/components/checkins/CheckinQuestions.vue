<template>
  <fieldset class="space-y-2 rounded-xl border border-border p-4">
    <legend class="px-1 text-sm font-semibold text-text">Pertanyaan</legend>
    <p v-if="kind === 'icebreaker'" class="text-sm text-text-muted">Pesan dibuka dengan kata motivasi: dibuat AI jika API key terpasang, selain itu dari daftar bawaan.</p>
    <ol class="space-y-2">
      <li v-for="(q, i) in questions" :key="q.key" class="flex flex-col gap-2 rounded-xl bg-panel-hover p-3 sm:flex-row sm:items-center">
        <span class="hidden w-6 shrink-0 text-sm font-bold text-text-dim sm:block">{{ i + 1 }}.</span>
        <input v-model="q.text" type="text" maxlength="300" required :aria-label="`Pertanyaan ${i + 1}`" :class="[inputClass, 'min-h-11 flex-1']" />
        <div class="flex shrink-0 items-center gap-1">
          <select v-model="q.type" :aria-label="`Jenis jawaban pertanyaan ${i + 1}`" class="min-h-11 rounded-xl border border-border bg-panel px-3 text-sm">
            <option value="text">Teks</option>
            <option value="mood">Skor 1–5</option>
          </select>
          <template v-if="isAdmin">
          <button type="button" class="grid h-11 w-11 place-items-center rounded-xl text-text-muted hover:bg-panel disabled:opacity-30" :disabled="i === 0" aria-label="Naikkan" @click="move(questions, i, -1)">↑</button>
          <button type="button" class="grid h-11 w-11 place-items-center rounded-xl text-text-muted hover:bg-panel disabled:opacity-30" :disabled="i === questions.length - 1" aria-label="Turunkan" @click="move(questions, i, 1)">↓</button>
          <button type="button" class="grid h-11 w-11 place-items-center rounded-xl text-text-muted hover:bg-danger/5 hover:text-danger disabled:opacity-30" :disabled="questions.length === 1" aria-label="Hapus" @click="questions.splice(i, 1)">✕</button>
          </template>
        </div>
      </li>
    </ol>
    <button v-if="isAdmin" type="button" class="min-h-11 rounded-xl px-3 text-sm font-semibold text-accent hover:bg-accent/5 disabled:opacity-40" :disabled="questions.length >= 10" @click="addQuestion(questions)">+ Tambah pertanyaan</button>
  </fieldset>
</template>

<script setup lang="ts">
import type { CheckinKind, CheckinQuestion } from "../../api";
import { isAdmin } from "../../session";
import { addQuestion, inputClass, move } from "./form";

defineProps<{ kind: CheckinKind }>();
const questions = defineModel<CheckinQuestion[]>({ required: true });
</script>
