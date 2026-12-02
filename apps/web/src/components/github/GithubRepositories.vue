<template>
  <!-- Repositories (GIT-009) -->
  <section class="rounded-2xl border border-border bg-panel p-4 shadow-soft-lg sm:p-6" aria-labelledby="gh-repos">
    <h3 id="gh-repos" class="text-lg font-extrabold text-text">Repositori dipantau</h3>
    <p class="mt-1 mb-4 text-sm text-text-muted">Hanya repositori yang dicentang yang aktivitasnya dicatat.</p>
    <ul class="grid gap-2 sm:grid-cols-2">
      <li v-for="r in repositories" :key="r.id">
        <label class="flex min-h-12 items-center gap-3 rounded-xl border border-border px-3 text-sm">
          <input type="checkbox" class="h-5 w-5 accent-accent" :checked="r.isActive" :disabled="!isAdmin" @change="emit('track', r, ($event.target as HTMLInputElement).checked)" />
          <span class="min-w-0 flex-1 truncate font-semibold text-text">{{ r.fullName }}</span>
          <span v-if="r.isPrivate" class="rounded-full bg-panel-hover px-2 py-0.5 text-xs text-text-muted">private</span>
        </label>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { GithubRepository } from "../../api";
import { isAdmin } from "../../session";

defineProps<{ repositories: GithubRepository[] }>();
const emit = defineEmits<{ track: [repo: GithubRepository, isActive: boolean] }>();
</script>
