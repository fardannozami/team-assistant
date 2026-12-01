<template>
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="invite-title">
    <h3 id="invite-title" class="text-lg font-extrabold text-text">Undang pengguna</h3>
    <form class="mt-4 flex flex-col gap-3 sm:flex-row" @submit.prevent="emit('invite')">
      <label class="sr-only" for="invite-email">Email Google</label>
      <input id="invite-email" v-model="email" type="email" required placeholder="nama@perusahaan.com" autocomplete="off" :class="inputClass" class="flex-1" />
      <label class="sr-only" for="invite-role">Peran</label>
      <select id="invite-role" v-model="role" :class="inputClass" class="sm:w-44">
        <option value="Admin">Admin</option>
        <option value="Manager">Manager</option>
        <option value="PM">PM</option>
      </select>
      <button type="submit" class="min-h-12 rounded-xl bg-accent px-5 text-sm font-bold text-white disabled:opacity-60" :disabled="busy === 'invite'">
        {{ busy === "invite" ? "Membuat…" : "Buat undangan" }}
      </button>
    </form>
    <p class="mt-2 text-sm text-text-muted">{{ ROLE_HELP[role] }}</p>

    <div v-if="created" class="mt-4 rounded-xl border border-accent/30 bg-accent/5 p-4" role="status">
      <p class="text-sm font-semibold text-text">Undangan untuk {{ created.email }} siap. Bagikan link ini (berlaku 7 hari):</p>
      <div class="mt-2 flex flex-col gap-2 sm:flex-row">
        <input :value="created.url" readonly aria-label="Link undangan" class="min-h-11 flex-1 rounded-xl border border-border bg-panel px-3 font-mono text-xs" @focus="($event.target as HTMLInputElement).select()" />
        <button type="button" class="min-h-11 rounded-xl border border-border bg-panel px-4 text-sm font-semibold text-text" @click="copy(created.url)">Salin</button>
        <a :href="whatsappLink(created, workspace)" target="_blank" rel="noopener" class="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-panel px-4 text-sm font-semibold text-text">Kirim lewat WhatsApp</a>
      </div>
      <p class="mt-2 text-xs text-text-muted">Link hanya bisa dipakai oleh akun Google {{ created.email }}. Membuat ulang undangan akan membatalkan link sebelumnya.</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { InvitableRole } from "../../api";
import { ROLE_HELP, copy, inputClass, whatsappLink, type CreatedInvite } from "./users";

defineProps<{ created: CreatedInvite | null; busy: string | null; workspace: string | undefined }>();
const emit = defineEmits<{ invite: [] }>();
const email = defineModel<string>("email", { required: true });
const role = defineModel<InvitableRole>("role", { required: true });
</script>
