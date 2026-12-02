<template>
  <fieldset v-for="role in formRoles" :key="role.id" class="mt-6">
    <legend class="text-sm font-extrabold text-text">{{ role.label }}</legend>
    <ul class="mt-2 space-y-2">
      <li v-for="(m, i) in formMembers(role.id)" :key="i" class="grid grid-cols-[1fr_88px_auto] items-center gap-2 sm:grid-cols-[1fr_96px_120px_auto]">
        <label class="sr-only" :for="`member-${role.id}-${i}`">{{ role.label }} {{ i + 1 }}</label>
        <select :id="`member-${role.id}-${i}`" v-model="m.employeeId" required :class="inputClass" class="min-w-0">
          <option value="" disabled>Pilih anggota</option>
          <option v-for="person in peopleFor(m)" :key="person.id" :value="person.id">{{ person.name }}{{ person.isActive ? "" : " (nonaktif)" }}</option>
        </select>
        <label class="relative">
          <span class="sr-only">Persen</span>
          <input v-model.number="m.sharePercent" type="number" min="0" max="100" step="0.01" required :class="inputClass" class="w-full pr-7" />
          <span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-text-dim">%</span>
        </label>
        <span class="hidden text-right text-sm tabular-nums text-text-muted sm:block">{{ money(previewFees.get(m) ?? 0, form.currency) }}</span>
        <button type="button" class="grid h-11 w-11 place-items-center rounded-xl text-lg text-text-dim hover:bg-danger/5 hover:text-danger" :aria-label="`Hapus ${role.label} ${i + 1}`" @click="removeMember(m)">×</button>
      </li>
    </ul>
    <div class="mt-2 flex flex-wrap gap-2">
      <button type="button" class="min-h-10 rounded-xl border border-border px-3 text-sm font-semibold text-text hover:bg-panel-hover" @click="addMember(role.id)">+ {{ role.label }}</button>
      <button v-if="formMembers(role.id).length > 1" type="button" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted hover:bg-panel-hover" @click="splitEvenly(role.id)">Bagi rata</button>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
import type { ProjectInput, ProjectPerson } from "../../api";
import { inputClass } from "./constants";
import { money } from "./format";
import { useFormMembers } from "./useFormMembers";

const props = defineProps<{ people: ProjectPerson[]; base: number }>();
const form = defineModel<ProjectInput>({ required: true });

const { previewFees, formMembers, addMember, removeMember, splitEvenly, formRoles, peopleFor } = useFormMembers(
  form,
  () => props.people,
  () => props.base,
);
</script>
