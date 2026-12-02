<template>
  <div class="app">
    <div class="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col items-end gap-3 sm:right-6 sm:top-6" role="region" aria-label="Notifikasi">
      <div v-for="t in toasts" :key="t.id" class="pointer-events-auto flex min-w-[min(100%,280px)] items-start gap-3 rounded-2xl border border-border bg-panel px-4 py-3 text-text shadow-soft-lg toast-in" :class="{ 'border-l-4 border-l-danger': t.type === 'error', 'border-l-4 border-l-success': t.type === 'success', 'border-l-4 border-l-accent': t.type === 'info' }">
        <p class="text-sm leading-relaxed">{{ t.message }}</p>
        <button class="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-lg text-lg text-text-dim hover:bg-panel-hover" aria-label="Tutup notifikasi" @click="dismissToast(t.id)">×</button>
      </div>
    </div>

    <div v-if="token" class="flex min-h-screen flex-col">
      <header class="sticky top-0 z-30 border-b border-border bg-panel/95 backdrop-blur">
        <div class="mx-auto flex h-16 max-w-[1080px] items-center justify-between gap-3 px-4 sm:px-6">
          <button class="flex min-w-0 items-center gap-3 text-left" aria-label="Ke beranda" @click="navigateTo('home')">
            <span class="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent font-display text-sm font-extrabold text-white">
              TA
              <span class="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-panel" :class="apiOk === true ? 'bg-success' : apiOk === false ? 'bg-danger' : 'bg-text-muted'" :title="apiStatusTitle"></span>
            </span>
            <span class="min-w-0">
              <span class="block truncate font-display text-base font-extrabold leading-tight tracking-tight text-text">Team Assistant</span>
              <span v-if="me" class="block truncate text-xs text-text-muted">{{ me.workspace.name }}</span>
            </span>
          </button>

          <nav class="hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
            <button v-for="tab in tabs" :key="tab.id" class="min-h-10 rounded-xl px-3 text-sm font-semibold transition hover:bg-panel-hover" :class="currentTab === tab.id ? 'bg-accent/10 text-accent' : 'text-text-muted'" :aria-current="currentTab === tab.id ? 'page' : undefined" @click="navigateTo(tab.id)">{{ tab.label }}</button>
          </nav>

          <div class="flex shrink-0 items-center gap-1">
            <button v-if="nayaUrl" class="min-h-10 rounded-xl px-3 text-sm font-semibold text-accent transition hover:bg-accent/10" title="Buka Naya, kantor tim AI" @click="openNaya">Naya ↗</button>
            <button v-if="!isPm" class="grid h-10 w-10 place-items-center rounded-xl text-base font-bold text-text-muted transition hover:bg-panel-hover" aria-label="Panduan admin" title="Panduan admin" @click="navigateTo('guide')">?</button>
            <button class="min-h-10 rounded-xl px-3 text-sm font-semibold text-text-muted transition hover:bg-danger/5 hover:text-danger" @click="handleLogout">Keluar</button>
          </div>
        </div>
      </header>

      <main class="mx-auto w-full max-w-[1080px] flex-1 px-4 pb-28 pt-5 sm:px-6 sm:pt-8 md:pb-10">
        <div v-if="!meLoaded" class="flex justify-center py-24" aria-label="Memuat">
          <span class="h-10 w-10 rounded-full border-2 border-accent/20 border-t-accent spin-slow" aria-hidden="true"></span>
        </div>
        <section v-else :key="currentTab" class="reveal" aria-live="polite">
          <SettingsView v-if="currentTab === 'settings'" :section="settingsSection" @section="settingsSection = $event" />
          <component :is="currentComponent" v-else @navigate="navigateTo" @tour="showTour = true" />
        </section>
      </main>

      <nav v-if="tabs.length > 1" class="mobile-nav fixed inset-x-0 bottom-0 z-30 grid border-t border-border bg-panel/95 px-1 pt-2 backdrop-blur md:hidden" :style="{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }" aria-label="Navigasi utama">
        <button v-for="tab in tabs" :key="tab.id" class="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-semibold" :class="currentTab === tab.id ? 'text-accent' : 'text-text-muted'" :aria-current="currentTab === tab.id ? 'page' : undefined" @click="navigateTo(tab.id)">
          <span class="text-lg leading-none" aria-hidden="true">{{ tab.icon }}</span>
          <span>{{ tab.label }}</span>
        </button>
      </nav>

      <OnboardingTour v-if="showTour && meLoaded && !isPm" @close="closeTour" />
    </div>

    <div v-else class="relative z-10 flex min-h-screen items-center justify-center px-4 py-8 sm:px-6">
      <AuthView :initial-error="oauthError" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { ApiError, apiHealth, authApi, consumeOAuthRedirect, getToken, type Me, onUnauthorized, showToast, addToastListener, type Toast } from "./api";
import { currentRole, isAdmin } from "./session";
import AuthView from "./views/AuthView.vue";
import HomeView from "./views/HomeView.vue";
import EmployeesView from "./views/EmployeesView.vue";
import StandupsView from "./views/StandupsView.vue";
import ReportsView from "./views/ReportsView.vue";
import SettingsView from "./views/SettingsView.vue";
import OnboardingTour from "./views/OnboardingTour.vue";
import GuideView from "./views/GuideView.vue";
import ProjectsView from "./views/ProjectsView.vue";

const ALL_TABS = [
  { id: "home", label: "Beranda", icon: "⌂" },
  { id: "standups", label: "Standup", icon: "☷" },
  { id: "employees", label: "Anggota", icon: "♧" },
  { id: "projects", label: "Project", icon: "◫" },
  { id: "reports", label: "Laporan", icon: "▤" },
  { id: "settings", label: "Pengaturan", icon: "⚙" },
];
// Who sees which tab; the API enforces the same split.
const PM_TABS = ["projects"];
const PROJECT_ROLES = ["Owner", "Admin", "PM"];
const settingsSections = ["whatsapp", "users", "ai", "github", "figma", "checkins", "holidays"];
const views: Record<string, any> = { home: HomeView, employees: EmployeesView, standups: StandupsView, projects: ProjectsView, reports: ReportsView, guide: GuideView };
const ONBOARDED_KEY = "ta_onboarded";

const oauthError = consumeOAuthRedirect();
const token = ref(getToken() ?? "");
const me = ref<Me | null>(null);
const meLoaded = ref(false);
const isPm = computed(() => me.value?.user.role === "PM");
const tabs = computed(() =>
  isPm.value
    ? ALL_TABS.filter((t) => PM_TABS.includes(t.id))
    : ALL_TABS.filter(
        (t) =>
          (t.id !== "projects" || PROJECT_ROLES.includes(me.value?.user.role ?? "")) &&
          // Managers get Settings read-only, without the admin-only sections.
          (t.id !== "settings" || isAdmin.value || currentRole.value === "Manager"),
      ),
);
const initialPage = consumePageParam();
const currentTab = ref(settingsSections.includes(initialPage) ? "settings" : initialPage);
const settingsSection = ref(settingsSections.includes(initialPage) ? initialPage : "whatsapp");
const apiOk = ref<boolean | null>(null);
const nayaUrl = ref<string | null>(null);
const toasts = ref<Toast[]>([]);
const showTour = ref(!!token.value && !hasOnboarded());
const currentComponent = computed(() => views[currentTab.value]);
const apiStatusTitle = computed(() => apiOk.value === null ? "Memeriksa koneksi API" : apiOk.value ? "API terhubung" : "API tidak terhubung");

// Deep links such as the admin welcome message's /?page=guide or the GitHub
// install redirect's /?page=github (settings sections open inside Settings).
function consumePageParam() {
  const params = new URLSearchParams(window.location.search);
  const page = params.get("page");
  if (!page || !(views[page] || settingsSections.includes(page))) return "home";
  params.delete("page");
  const query = params.toString();
  history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
  return page;
}
function hasOnboarded() {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === "1";
  } catch {
    return true;
  }
}
function closeTour() {
  showTour.value = false;
  try {
    localStorage.setItem(ONBOARDED_KEY, "1");
  } catch {
    // Storage unavailable; the tour simply shows again next time.
  }
}

function dismissToast(id: number) { toasts.value = toasts.value.filter((toast) => toast.id !== id); }
addToastListener((toast) => {
  toasts.value.push(toast);
  setTimeout(() => dismissToast(toast.id), 5000);
});
onUnauthorized(() => {
  // Already logged out: a burst of 401s should show the toast only once.
  if (!token.value) return;
  token.value = "";
  me.value = null;
  currentRole.value = null;
  currentTab.value = "home";
  showToast("Sesi berakhir. Silakan masuk kembali.", "error");
});
// A 401 signs out (via onUnauthorized); other failures keep the previous state
// and retry with backoff, then again whenever the window regains focus.
let meBusy = false;
async function loadMe(attempt = 0) {
  if (!token.value) {
    me.value = null;
    currentRole.value = null;
    meLoaded.value = true;
    return;
  }
  meBusy = true;
  try {
    me.value = await authApi.me();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      me.value = null;
      currentRole.value = null;
      meLoaded.value = true;
      meBusy = false;
    } else if (attempt < 3) {
      setTimeout(() => void loadMe(attempt + 1), 1000 * 2 ** attempt);
    } else {
      meLoaded.value = true;
      meBusy = false;
    }
    return;
  }
  meBusy = false;
  currentRole.value = me.value?.user.role ?? null;
  // PMs only have the Projects page, whatever the link asked for.
  if (isPm.value && !PM_TABS.includes(currentTab.value)) currentTab.value = "projects";
  meLoaded.value = true;
}
window.addEventListener("focus", () => {
  if (token.value && !me.value && !meBusy) void loadMe();
});
onMounted(async () => {
  loadMe();
  authApi.providers().then((p) => (nayaUrl.value = p.nayaUrl));
  apiOk.value = await apiHealth();
});
// The tab opens first (popup blockers allow it only during the click), then gets the one-time link.
async function openNaya() {
  const tab = window.open("", "_blank");
  try {
    const { url } = await authApi.nayaLink();
    if (!tab) return window.location.assign(url);
    tab.opener = null;
    tab.location.href = url;
  } catch {
    tab?.close();
    showToast("Naya belum bisa dibuka. Coba lagi sebentar lagi.", "error");
  }
}
function navigateTo(tab: string) {
  if (isPm.value && !PM_TABS.includes(tab)) tab = "projects";
  if (settingsSections.includes(tab)) {
    settingsSection.value = tab;
    currentTab.value = "settings";
  } else {
    currentTab.value = tab;
  }
}
function handleLogout() { authApi.logout(); token.value = ""; me.value = null; currentRole.value = null; currentTab.value = "home"; toasts.value = []; showTour.value = false; }
</script>
