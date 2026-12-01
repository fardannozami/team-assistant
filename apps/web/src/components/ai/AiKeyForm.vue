<template>
  <!-- Form -->
  <section>
    <div class="text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-3">{{ settings.configured ? "Ubah API key" : "Masukkan API key" }}</div>

    <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-5" role="radiogroup" aria-label="Penyedia AI">
      <button
        v-for="p in providerOptions"
        :key="p.id"
        type="button"
        role="radio"
        :aria-checked="form.provider === p.id"
        class="min-h-12 rounded-xl border px-3 text-sm font-semibold transition"
        :class="form.provider === p.id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-text-muted hover:bg-panel-hover'"
        @click="selectProvider(p.id)"
      >
        {{ p.label }}
      </button>
    </div>

    <p v-if="currentOption.help" class="text-text-muted text-sm mb-5">
      {{ currentOption.help }}
      <a v-if="currentOption.keyUrl" :href="currentOption.keyUrl" target="_blank" rel="noopener" class="font-semibold text-accent hover:underline">Buat API key ›</a>
    </p>

    <form class="grid gap-4" @submit.prevent="save">
      <div v-if="form.provider === 'custom'">
        <label for="ai-base-url" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">Base URL (kompatibel OpenAI)</label>
        <input id="ai-base-url" v-model="form.baseUrl" type="url" placeholder="https://api.contoh.com/v1" required :class="inputClass" />
      </div>
      <AiModelField v-model="form.model" :provider="form.provider" :settings="settings" />
      <div>
        <label for="ai-key" class="block text-[11px] font-extrabold tracking-wider uppercase text-text-dim mb-1.5">API key</label>
        <input
          id="ai-key"
          v-model="form.apiKey"
          type="password"
          autocomplete="off"
          :placeholder="keepsExistingKey ? `Biarkan kosong untuk tetap memakai …${settings.apiKeyHint}` : 'Tempel API key'"
          :required="!keepsExistingKey"
          :class="inputClass"
        />
        <p class="mt-1.5 text-text-muted text-xs">Disimpan terenkripsi dan tidak pernah ditampilkan kembali.</p>
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          type="submit"
          :disabled="saving"
          class="inline-flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight bg-accent text-white shadow-accent transition-all duration-200 ease-in hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <span v-if="saving" class="w-5 h-5 border-2 border-white/30 border-t-white rounded-full spin-slow" aria-hidden="true"></span>
          {{ saving ? "Menguji key…" : "Uji & simpan" }}
        </button>
        <button
          v-if="settings.configured"
          type="button"
          :disabled="saving"
          class="px-4 py-3.5 rounded-xl text-[13px] font-extrabold tracking-tight border border-border text-danger hover:bg-danger/5 disabled:opacity-60"
          @click="remove"
        >
          Hapus key
        </button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { aiApi, ApiError, showToast, type AiProvider, type AiSettings } from "../../api";
import AiModelField from "./AiModelField.vue";
import { inputClass, providerOptions } from "./constants";

const settings = defineModel<AiSettings>("settings", { required: true });
const warning = defineModel<string>("warning", { required: true });
const error = defineModel<string>("error", { required: true });

const saving = ref(false);
const form = reactive<{ provider: AiProvider; baseUrl: string; model: string; apiKey: string }>({
  provider: "gemini",
  baseUrl: "",
  model: "",
  apiKey: "",
});

const currentOption = computed(() => providerOptions.find((p) => p.id === form.provider)!);
// The server keeps the stored key only when the endpoint stays the same.
const keepsExistingKey = computed(() => Boolean(settings.value?.configured && settings.value.provider === form.provider && (form.provider !== "custom" || form.baseUrl.replace(/\/+$/, "") === settings.value.baseUrl)));

// `current` is passed explicitly by fillForm: a written model only reaches settings.value after the parent re-renders.
function selectProvider(id: AiProvider, current: AiSettings | null = settings.value) {
  form.provider = id;
  form.model = current?.provider === id ? (current.model ?? "") : "";
  form.baseUrl = current?.provider === id ? (current.baseUrl ?? "") : "";
  error.value = "";
}

function fillForm(s: AiSettings) {
  settings.value = s;
  selectProvider(s.provider ?? "gemini", s);
  form.apiKey = "";
}

// The view mounts this form only after settings have loaded.
fillForm(settings.value);

async function save() {
  error.value = "";
  warning.value = "";
  saving.value = true;
  try {
    const res = await aiApi.save({
      provider: form.provider,
      baseUrl: form.provider === "custom" ? form.baseUrl : undefined,
      model: form.model.trim() || undefined,
      apiKey: form.apiKey.trim() || undefined,
    });
    fillForm(res.settings);
    warning.value = res.warning ? `Key disimpan, tetapi: ${res.warning}` : "";
    showToast("API key berhasil diuji dan disimpan.", "success");
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "API key gagal disimpan.";
  } finally {
    saving.value = false;
  }
}

async function remove() {
  if (!confirm("Hapus API key? Bot akan berhenti menjawab pertanyaan bebas.")) return;
  saving.value = true;
  try {
    fillForm(await aiApi.remove());
    warning.value = "";
    showToast("API key dihapus.", "success");
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : "API key gagal dihapus.";
  } finally {
    saving.value = false;
  }
}
</script>
