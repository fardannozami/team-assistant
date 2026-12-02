<template>
  <!-- Files (FIG-003) -->
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="fg-files">
    <h3 id="fg-files" class="text-lg font-extrabold text-text">File dipantau</h3>
    <p class="mt-1 mb-4 text-sm text-text-muted">Tempel link file dari tombol Share di Figma. Hanya file yang dicentang yang aktivitasnya dicatat.</p>
    <form v-if="isAdmin" class="mb-4 flex flex-col gap-2 sm:flex-row" @submit.prevent="emit('add')">
      <label class="sr-only" for="figma-file">Link file Figma</label>
      <input id="figma-file" v-model="fileUrl" type="url" placeholder="https://www.figma.com/design/…" class="min-h-11 w-full rounded-xl border border-border bg-panel px-3 text-sm" />
      <button type="submit" class="min-h-11 shrink-0 rounded-xl border border-border bg-panel px-4 text-sm font-bold text-text disabled:opacity-50" :disabled="!fileUrl.trim() || busy === 'file'">{{ busy === "file" ? "Menambahkan…" : "Tambah file" }}</button>
    </form>
    <p v-if="!files.length" class="rounded-xl bg-panel-hover p-4 text-sm text-text-muted">Belum ada file yang dipantau.</p>
    <ul class="space-y-2">
      <li v-for="f in files" :key="f.id" class="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-sm">
        <input type="checkbox" class="h-5 w-5 accent-accent" :checked="f.isActive" :disabled="!isAdmin" :aria-label="`Pantau ${f.name}`" @change="emit('track', f, ($event.target as HTMLInputElement).checked)" />
        <span class="min-w-0 flex-1">
          <a :href="`https://www.figma.com/file/${f.fileKey}`" target="_blank" rel="noopener" class="block truncate font-semibold text-text hover:text-accent hover:underline">{{ f.name }}</a>
          <span class="text-xs text-text-muted">
            {{ EDITOR_LABEL[f.editorType ?? ""] ?? "Figma" }}<template v-if="f.lastModified"> · diubah {{ when(f.lastModified) }}</template><template v-if="f.webhooks"> · webhook aktif</template>
          </span>
        </span>
        <button v-if="isAdmin" type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-danger/5 hover:text-danger" @click="emit('remove', f)">Hapus</button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { FigmaFile } from "../../api";
import { isAdmin } from "../../session";
import { EDITOR_LABEL, when } from "./labels";

defineProps<{ files: FigmaFile[]; busy: string | null }>();
const emit = defineEmits<{ add: []; track: [file: FigmaFile, isActive: boolean]; remove: [file: FigmaFile] }>();
const fileUrl = defineModel<string>("fileUrl", { required: true });
</script>
