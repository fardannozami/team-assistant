<template>
  <header class="mb-7 flex flex-wrap items-baseline justify-between gap-3">
    <div>
      <h2 class="font-display text-[26px] font-extrabold tracking-tight text-text">Project</h2>
      <p class="mt-1 text-sm text-text-muted">Catat project, fee yang diterima, dan pembagian fee ke PM, designer, dan developer.</p>
    </div>
    <button type="button" class="min-h-12 rounded-xl bg-accent px-5 text-sm font-bold text-white shadow-accent hover:bg-accent-hover" @click="openEditor(null)">Tambah project</button>
  </header>

  <div v-if="error" class="mb-5 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3.5 text-[12px] font-extrabold text-danger slide-in" role="alert">{{ error }}</div>

  <ProjectFilters
    v-model:search="search"
    v-model:type-filter="typeFilter"
    v-model:bonus-filter="bonusFilter"
    v-model:period="period"
    v-model:date-from="dateFrom"
    v-model:date-to="dateTo"
  />

  <div v-if="loading && !projects.length" class="flex flex-col items-center gap-2.5 py-24 text-center text-text-muted fade-in-fast">
    <span class="h-10 w-10 rounded-full border-2 border-accent/20 border-t-accent spin-slow" aria-hidden="true"></span>
    <span class="text-sm font-extrabold tracking-tight">Memuat project…</span>
  </div>

  <div v-else-if="!error && !projects.length" class="flex flex-col items-center justify-center py-24 text-center fade-in">
    <div class="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border bg-panel-hover text-text-dim" aria-hidden="true">—</div>
    <h3 class="mb-1 text-[18px] font-extrabold tracking-tight text-text">Belum ada project</h3>
    <p class="text-sm text-text-muted">Tambahkan project pertama beserta pembagian fee-nya.</p>
  </div>

  <template v-else-if="projects.length">
    <!-- Totals of what is filtered, cancelled projects left out -->
    <ProjectSummary :count="counted.length" :totals="totals" />

    <PerPersonTable v-if="perPerson.length" :per-person="perPerson" :fee-people="feePeople" @fee="openFee" />

    <p v-if="!filtered.length" class="py-10 text-center text-sm text-text-muted">Tidak ada project yang cocok dengan filter.</p>

    <ul class="space-y-3">
      <ProjectCard v-for="p in filtered" :key="p.id" :p="p" @edit="openEditor" @remove="remove" />
    </ul>
  </template>

  <ProjectEditor ref="editor" :people="people" :platforms="platforms" :reload="load" />

  <FeeDialog ref="feeDialog" :fee-range="feeRange" :fee-period-text="feePeriodText" :reload="load" />
</template>

<script setup lang="ts">
import { onMounted, useTemplateRef } from "vue";
import type { FeePerson, Project } from "../api";
import FeeDialog from "../components/projects/FeeDialog.vue";
import PerPersonTable from "../components/projects/PerPersonTable.vue";
import ProjectCard from "../components/projects/ProjectCard.vue";
import ProjectEditor from "../components/projects/ProjectEditor.vue";
import ProjectFilters from "../components/projects/ProjectFilters.vue";
import ProjectSummary from "../components/projects/ProjectSummary.vue";
import { useFeeOverview } from "../components/projects/useFeeOverview";
import { useProjectFilters } from "../components/projects/useProjectFilters";
import { useProjects } from "../components/projects/useProjects";

const filters = useProjectFilters();
const { search, typeFilter, bonusFilter, period, dateFrom, dateTo } = filters;
const { feeRange, feePeriodText, feePeople, loadFees } = useFeeOverview(dateFrom, dateTo);
const { projects, people, loading, error, load, filtered, counted, totals, perPerson, platforms, remove } = useProjects(filters, loadFees);
onMounted(load);

const editor = useTemplateRef<InstanceType<typeof ProjectEditor>>("editor");
const feeDialog = useTemplateRef<InstanceType<typeof FeeDialog>>("feeDialog");

function openEditor(p: Project | null) {
  editor.value?.open(p);
}
function openFee(person: FeePerson) {
  feeDialog.value?.open(person);
}
</script>
