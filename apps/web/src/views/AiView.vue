<template>
  <header class="flex items-baseline justify-between gap-3 flex-wrap mb-7">
    <div>
      <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Asisten AI</h2>
      <p class="text-text-muted text-sm mt-1">
        Bot memakai AI untuk memahami pesan bebas dari anggota. Gunakan API key milik Anda sendiri, sehingga pemakaian dan kuotanya terpisah dari workspace lain.
      </p>
    </div>
  </header>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in" role="alert">{{ error }}</div>

  <div v-if="loading" class="flex items-center gap-3 text-sm text-text-muted">
    <span class="h-5 w-5 animate-spin rounded-full border-2 border-accent/20 border-t-accent" aria-hidden="true"></span>
    Memuat pengaturan…
  </div>

  <template v-else-if="settings">
    <AiStatus :settings="settings" :warning="warning" />
    <AiKeyForm v-model:settings="settings" v-model:warning="warning" v-model:error="error" />
    <NayaAgents v-if="nayaAgents" v-model:agents="nayaAgents" v-model:error="error" />
    <AgentTokens v-if="agentTokens" v-model:tokens="agentTokens" v-model:error="error" />
    <AiPolicyForm v-if="policy" v-model:policy="policy" v-model:error="error" />
    <AiUsageTable v-if="usage" :usage="usage" :policy="policy" />
  </template>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { aiApi, ApiError, nayaApi, type AgentToken, type NayaAgent, type AiPolicy, type AiSettings, type AiUsage } from "../api";
import AgentTokens from "../components/ai/AgentTokens.vue";
import AiKeyForm from "../components/ai/AiKeyForm.vue";
import AiPolicyForm from "../components/ai/AiPolicyForm.vue";
import AiStatus from "../components/ai/AiStatus.vue";
import AiUsageTable from "../components/ai/AiUsageTable.vue";
import NayaAgents from "../components/ai/NayaAgents.vue";

const settings = ref<AiSettings | null>(null);
const loading = ref(true);
const error = ref("");
const warning = ref("");

const nayaAgents = ref<NayaAgent[] | null>(null);
const agentTokens = ref<AgentToken[] | null>(null);

const policy = ref<AiPolicy | null>(null);
const usage = ref<AiUsage | null>(null);

// Each section fills its own form from these once it mounts after loading.
async function load() {
  loading.value = true;
  try {
    const [s, p, t, n] = await Promise.all([aiApi.settings(), aiApi.policy(), nayaApi.tokens(), nayaApi.agents()]);
    agentTokens.value = t;
    nayaAgents.value = n;
    policy.value = p.policy;
    usage.value = p.usage;
    settings.value = s;
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Pengaturan AI gagal dimuat.";
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>
