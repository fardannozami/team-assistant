<template>
  <!-- Naya: tokens for Hermes agents reading daily over MCP -->
  <section class="mt-9">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-3">Token MCP agent</div>
    <p class="text-text-muted text-sm mb-4">
      Agent Hermes bisa membaca proyek, anggota, standup, laporan, dan anggota yang sedang kosong (tanpa fee dan nomor HP).
      Token dengan akses <b>ops</b> (khusus Owner) juga bisa melihat status dan log service app, dan me-restart-nya. Berikan hanya ke agent <span class="font-mono text-text">ops</span>.
      Buat satu token per agent, lalu pasang di <span class="font-mono text-text">config.yaml</span> profil Hermes-nya.
    </p>
    <div class="px-4 py-3 mb-4 rounded-xl border border-border bg-panel-hover text-sm">
      <span class="text-text-muted">URL MCP:</span> <span class="font-mono text-text break-all">{{ nayaApi.mcpUrl }}</span>
    </div>
    <div v-if="newToken" class="mb-4 px-4 py-4 rounded-xl border border-success/30 bg-success/5 slide-in">
      <p class="text-sm font-bold text-text mb-2">Token untuk "{{ newToken.name }}". Salin sekarang, token ini tidak ditampilkan lagi.</p>
      <div class="flex flex-wrap items-center gap-2">
        <code class="flex-1 min-w-0 break-all rounded-lg border border-border bg-panel px-3 py-2 font-mono text-xs text-text">{{ newToken.token }}</code>
        <button type="button" class="px-3 py-2 rounded-lg text-xs font-extrabold border border-border hover:bg-panel-hover" @click="copyToken">Salin</button>
      </div>
    </div>
    <form class="flex flex-wrap items-end gap-2 mb-4" @submit.prevent="createAgentToken">
      <div class="flex-1 min-w-[200px]">
        <label for="agent-token-name" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Nama agent</label>
        <input id="agent-token-name" v-model="agentName" type="text" maxlength="60" placeholder="mis. sales" required :class="inputClass" />
      </div>
      <fieldset class="flex flex-wrap items-center gap-3 basis-full">
        <legend class="sr-only">Akses token</legend>
        <label v-for="o in SCOPE_OPTIONS" :key="o.scope" class="flex items-center gap-2 text-sm" :class="o.ownerOnly && currentRole !== 'Owner' ? 'opacity-50' : ''"><input v-model="tokenScopes" type="checkbox" :value="o.scope" :disabled="o.ownerOnly && currentRole !== 'Owner'" class="h-4 w-4 accent-accent" /> {{ o.label }}</label>
      </fieldset>
      <button
        type="submit"
        :disabled="savingToken || tokenScopes.length === 0"
        class="px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white transition hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {{ savingToken ? "Membuat…" : "Buat token" }}
      </button>
    </form>
    <p v-if="tokens.length === 0" class="text-sm text-text-muted">Belum ada token agent.</p>
    <div v-else class="overflow-x-auto rounded-xl border border-border">
      <table class="w-full text-sm">
        <thead class="bg-panel-hover text-left text-[11px] font-extrabold uppercase tracking-wider text-text-dim">
          <tr>
            <th class="px-4 py-2.5">Agent</th>
            <th class="px-4 py-2.5">Token</th>
            <th class="px-4 py-2.5">Akses</th>
            <th class="px-4 py-2.5">Terakhir dipakai</th>
            <th class="px-4 py-2.5"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in tokens" :key="t.id" class="border-t border-border">
            <td class="px-4 py-2.5 text-text">{{ t.name }}</td>
            <td class="px-4 py-2.5 font-mono text-text-muted">…{{ t.tokenHint }}</td>
            <td class="px-4 py-2.5 text-xs text-text-muted">{{ t.scopes.join(", ") }}</td>
            <td class="px-4 py-2.5 text-text-muted">{{ t.lastUsedAt ? formatDateTime(t.lastUsedAt) : "Belum pernah" }}</td>
            <td class="px-4 py-2.5 text-right">
              <button type="button" :disabled="savingToken" class="text-xs font-extrabold text-danger hover:underline disabled:opacity-60" @click="revokeAgentToken(t)">Cabut</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { currentRole } from "../../session";
import { ApiError, nayaApi, showToast, type AgentToken, type AgentTokenScope } from "../../api";
import { inputClass, SCOPE_OPTIONS } from "./constants";
import { formatDateTime } from "./format";

const tokens = defineModel<AgentToken[]>("tokens", { required: true });
const error = defineModel<string>("error", { required: true });

const tokenScopes = ref<AgentTokenScope[]>(["mcp:read"]);
const agentName = ref("");
const newToken = ref<{ name: string; token: string } | null>(null);
const savingToken = ref(false);

async function createAgentToken() {
  error.value = "";
  savingToken.value = true;
  try {
    const name = agentName.value.trim();
    const { token } = await nayaApi.createToken(name, tokenScopes.value);
    newToken.value = { name, token };
    agentName.value = "";
    tokenScopes.value = ["mcp:read"];
    tokens.value = await nayaApi.tokens();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Token agent gagal dibuat.";
  } finally {
    savingToken.value = false;
  }
}

async function copyToken() {
  if (!newToken.value) return;
  try {
    await navigator.clipboard.writeText(newToken.value.token);
    showToast("Token disalin.", "success");
  } catch {
    showToast("Gagal menyalin. Pilih teksnya lalu salin manual.", "error");
  }
}

async function revokeAgentToken(t: AgentToken) {
  if (!confirm(`Cabut token agent "${t.name}"? Agent itu tidak bisa membaca data daily lagi.`)) return;
  savingToken.value = true;
  try {
    await nayaApi.revokeToken(t.id);
    tokens.value = await nayaApi.tokens();
    showToast("Token dicabut.", "success");
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Token gagal dicabut.";
  } finally {
    savingToken.value = false;
  }
}
</script>
