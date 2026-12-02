<template>
  <!-- Naya: Hermes agents people can chat with -->
  <section class="mt-9">
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-3">Agent Naya</div>
    <p class="text-text-muted text-sm mb-4">
      Daftarkan profil Hermes yang bisa diajak chat di Naya. API key adalah <span class="font-mono text-text">API_SERVER_KEY</span> profil itu, disimpan terenkripsi.
      Agent <b>lead</b> menjawab "Tanya Naya".
    </p>
    <ul v-if="agents.length" class="mb-4 space-y-2">
      <li v-for="a in agents" :key="a.profile" class="flex flex-wrap items-center gap-2 rounded-xl border border-border px-4 py-3">
        <div class="min-w-0 flex-1">
          <div class="font-semibold text-text">{{ a.displayName }} <span class="font-mono text-xs text-text-muted">({{ a.profile }})</span><span v-if="a.isLead" class="ml-2 rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-bold text-accent">lead</span></div>
          <div class="text-xs text-text-muted">Chat: {{ a.chatRoles.join(", ") || "—" }} · {{ a.hasKey ? `key …${a.apiKeyHint}` : "API key belum diisi" }}</div>
        </div>
        <button type="button" class="text-xs font-extrabold text-accent hover:underline" @click="editAgent(a)">Ubah</button>
        <button type="button" :disabled="savingAgent" class="text-xs font-extrabold text-danger hover:underline disabled:opacity-60" @click="removeAgent(a)">Hapus</button>
      </li>
    </ul>
    <form class="grid gap-3 rounded-xl border border-border p-4" @submit.prevent="saveAgent">
      <div class="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        <div>
          <label for="agent-profile" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Profil Hermes</label>
          <input id="agent-profile" v-model="agentForm.profile" type="text" maxlength="64" placeholder="mis. sales" required :disabled="agentEditing" :class="[inputClass, 'disabled:opacity-60']" />
        </div>
        <div>
          <label for="agent-display" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Nama tampilan</label>
          <input id="agent-display" v-model="agentForm.displayName" type="text" maxlength="60" placeholder="mis. Sales Hunter" required :class="inputClass" />
        </div>
      </div>
      <div>
        <label for="agent-key" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">API key Hermes</label>
        <input id="agent-key" v-model="agentForm.apiKey" type="password" autocomplete="off" :placeholder="agentEditing ? 'Kosongkan untuk tetap memakai key lama' : 'API_SERVER_KEY profil ini'" :class="inputClass" />
      </div>
      <fieldset>
        <legend class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Boleh chat</legend>
        <div class="flex flex-wrap gap-3">
          <label v-for="r in CHAT_ROLE_OPTIONS" :key="r" class="flex items-center gap-2 text-sm"><input v-model="agentForm.chatRoles" type="checkbox" :value="r" class="h-4 w-4 accent-accent" /> {{ r }}</label>
        </div>
      </fieldset>
      <label class="flex items-center gap-2 text-sm"><input v-model="agentForm.isLead" type="checkbox" class="h-4 w-4 accent-accent" /> Agent lead (menjawab "Tanya Naya")</label>
      <div class="flex flex-wrap gap-2">
        <button type="submit" :disabled="savingAgent" class="px-4 py-3 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white transition hover:bg-accent-hover disabled:opacity-60">{{ savingAgent ? "Menyimpan…" : agentEditing ? "Simpan agent" : "Tambah agent" }}</button>
        <button v-if="agentEditing" type="button" class="px-4 py-3 rounded-xl text-[13px] font-extrabold tracking-tight border border-border" @click="resetAgentForm">Batal</button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
import { reactive, ref } from "vue";
import { ApiError, nayaApi, showToast, type NayaAgent } from "../../api";
import { CHAT_ROLE_OPTIONS, inputClass } from "./constants";

const agents = defineModel<NayaAgent[]>("agents", { required: true });
const error = defineModel<string>("error", { required: true });

const emptyAgent = () => ({ profile: "", displayName: "", apiKey: "", chatRoles: ["Owner", "Admin"], isLead: false });
const agentForm = reactive(emptyAgent());
const agentEditing = ref(false);
const savingAgent = ref(false);

function resetAgentForm() {
  Object.assign(agentForm, emptyAgent());
  agentEditing.value = false;
}

function editAgent(a: NayaAgent) {
  Object.assign(agentForm, { profile: a.profile, displayName: a.displayName, apiKey: "", chatRoles: [...a.chatRoles], isLead: a.isLead });
  agentEditing.value = true;
}

async function saveAgent() {
  error.value = "";
  savingAgent.value = true;
  try {
    await nayaApi.saveAgent(agentForm.profile.trim(), {
      displayName: agentForm.displayName.trim(),
      apiKey: agentForm.apiKey.trim() || undefined,
      chatRoles: agentForm.chatRoles,
      isLead: agentForm.isLead,
    });
    agents.value = await nayaApi.agents();
    showToast(`Agent ${agentForm.displayName.trim()} disimpan.`, "success");
    resetAgentForm();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Agent gagal disimpan.";
  } finally {
    savingAgent.value = false;
  }
}

async function removeAgent(a: NayaAgent) {
  if (!confirm(`Hapus agent "${a.displayName}" dari Naya? Agent di Hermes tidak ikut terhapus.`)) return;
  savingAgent.value = true;
  try {
    await nayaApi.removeAgent(a.profile);
    agents.value = await nayaApi.agents();
    if (agentForm.profile === a.profile) resetAgentForm();
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "Agent gagal dihapus.";
  } finally {
    savingAgent.value = false;
  }
}
</script>
