<template>
  <header class="mb-7">
    <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">GitHub</h2>
    <p class="text-text-muted text-sm mt-1">
      Aktivitas commit, pull request, review, dan issue dari repositori pilihan. Ini catatan aktivitas, bukan nilai kinerja.
    </p>
  </header>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in" role="alert">{{ error }}</div>
  <div v-if="loading && !status" class="flex items-center gap-3 text-sm text-text-muted">
    <span class="h-5 w-5 animate-spin rounded-full border-2 border-accent/20 border-t-accent" aria-hidden="true"></span>
    Memuat…
  </div>

  <div v-if="status" class="space-y-6">
    <section v-if="!status.configured" class="rounded-2xl border border-border bg-panel p-4 shadow-soft sm:p-6">
      <h3 class="text-lg font-extrabold text-text">Belum dikonfigurasi di server</h3>
      <p class="mt-1 text-sm text-text-muted">
        Pengelola server perlu membuat GitHub App dan mengisi variabel <code class="font-mono text-xs">GITHUB_APP_*</code>,
        <code class="font-mono text-xs">GITHUB_WEBHOOK_SECRET</code>, dan <code class="font-mono text-xs">GITHUB_CLIENT_*</code> (lihat .env.example).
      </p>
    </section>

    <GithubConnection :status="status" :busy="busy" @install="install" @sync="sync" @unlink="unlink" />
    <GithubRepositories v-if="status.repositories.length" :repositories="status.repositories" @track="track" />
    <GithubMembers v-model:logins="logins" :members="members" :busy="busy" @save="saveLogin" />
    <GithubActivityFeed :summary="summary" :activity="activity" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
  ApiError,
  githubApi,
  showToast,
  type GithubActivity,
  type GithubMember,
  type GithubRepository,
  type GithubStatus,
  type GithubSummary,
} from "../api";
import GithubActivityFeed from "../components/github/GithubActivityFeed.vue";
import GithubConnection from "../components/github/GithubConnection.vue";
import GithubMembers from "../components/github/GithubMembers.vue";
import GithubRepositories from "../components/github/GithubRepositories.vue";
import { REDIRECT_MESSAGES } from "../components/github/labels";

const status = ref<GithubStatus | null>(null);
const members = ref<GithubMember[]>([]);
const logins = ref<Record<string, string>>({});
const summary = ref<GithubSummary[]>([]);
const activity = ref<GithubActivity[]>([]);
const loading = ref(false);
const error = ref("");
const busy = ref<string | null>(null);

function message(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [s, m, sum, act] = await Promise.all([githubApi.status(), githubApi.members(), githubApi.summary(7), githubApi.activity({ limit: 30 })]);
    status.value = s;
    members.value = m;
    logins.value = Object.fromEntries(m.map((x) => [x.employeeId, x.login ?? ""]));
    summary.value = sum.summary;
    activity.value = act;
  } catch (err) {
    error.value = message(err, "Gagal memuat data GitHub.");
  } finally {
    loading.value = false;
  }
}

/**
 * Result of the GitHub install redirect (?github=… / ?github_error=…). A
 * successful install comes back as ?github_link=<token>, which this logged-in
 * admin redeems to actually link the installation to the workspace.
 */
async function consumeRedirect() {
  const params = new URLSearchParams(window.location.search);
  const ok = params.get("github");
  const failed = params.get("github_error");
  const link = params.get("github_link");
  if (!ok && !failed && !link) return;
  params.delete("github");
  params.delete("github_error");
  params.delete("github_link");
  const query = params.toString();
  history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);

  if (ok && ok !== "updated") showToast(REDIRECT_MESSAGES[ok] ?? "GitHub diperbarui.", "success");
  if (failed) showToast(REDIRECT_MESSAGES[failed] ?? "Gagal menghubungkan GitHub.", "error");
  if (link) {
    try {
      await githubApi.link(link);
      showToast(REDIRECT_MESSAGES.connected!, "success");
    } catch (err) {
      const conflict = err instanceof ApiError && err.status === 409;
      showToast(conflict ? REDIRECT_MESSAGES.already_linked! : message(err, "Gagal menghubungkan GitHub."), "error");
    }
  }
}

onMounted(async () => {
  await consumeRedirect();
  load();
});

async function install() {
  busy.value = "install";
  try {
    window.location.href = (await githubApi.install()).url;
  } catch (err) {
    showToast(message(err, "Gagal memulai pemasangan."), "error");
    busy.value = null;
  }
}

async function sync(id: string) {
  busy.value = `sync:${id}`;
  try {
    const { repositories } = await githubApi.sync(id);
    showToast(`${repositories} repositori disinkronkan.`, "success");
    await load();
  } catch (err) {
    showToast(message(err, "Gagal sinkronisasi."), "error");
  } finally {
    busy.value = null;
  }
}

async function unlink(id: string, account: string | null) {
  if (!confirm(`Lepas @${account ?? "akun ini"} dari workspace? Aktivitas yang sudah tercatat tetap disimpan. Untuk mencabut akses sepenuhnya, uninstall juga GitHub App di GitHub.`)) return;
  try {
    await githubApi.unlink(id);
    await load();
  } catch (err) {
    showToast(message(err, "Gagal melepas."), "error");
  }
}

async function track(repo: GithubRepository, isActive: boolean) {
  try {
    Object.assign(repo, await githubApi.track(repo.id, isActive));
  } catch (err) {
    showToast(message(err, "Gagal menyimpan."), "error");
    await load();
  }
}

async function saveLogin(m: GithubMember) {
  const value = (logins.value[m.employeeId] ?? "").trim();
  busy.value = `login:${m.employeeId}`;
  try {
    const saved = await githubApi.setLogin(m.employeeId, value || null);
    m.login = saved.login;
    logins.value[m.employeeId] = saved.login ?? "";
    showToast(saved.login ? `${m.name} → @${saved.login}` : `Akun GitHub ${m.name} dilepas.`, "success");
    const [sum, act] = await Promise.all([githubApi.summary(7), githubApi.activity({ limit: 30 })]);
    summary.value = sum.summary;
    activity.value = act;
  } catch (err) {
    showToast(message(err, "Gagal menyimpan."), "error");
  } finally {
    busy.value = null;
  }
}
</script>
