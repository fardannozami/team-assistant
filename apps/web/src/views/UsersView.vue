<template>
  <header class="mb-7">
    <h2 class="text-[26px] font-display font-extrabold tracking-tight text-text">Pengguna</h2>
    <p class="text-text-muted text-sm mt-1">
      Siapa saja yang bisa membuka dashboard ini. Undang lewat email; mereka bergabung saat masuk dengan akun Google ber-email itu.
    </p>
  </header>

  <div v-if="error" class="mb-5 px-4 py-3.5 rounded-xl border border-danger/30 bg-danger/5 text-danger text-[12px] font-extrabold slide-in" role="alert">{{ error }}</div>

  <div class="space-y-6">
    <!-- Invite -->
    <InviteSection v-model:email="email" v-model:role="role" :created="created" :busy="busy" :workspace="me?.workspace.name" @invite="invite" />

    <!-- Pending invites -->
    <PendingInvites v-if="invites.length" :invites="invites" @reinvite="reinvite" @revoke="revoke" />

    <!-- Users -->
    <UserList :users="users" :members="members" :me="me" :loading="loading" :busy="busy" @update="update" @toggle-active="toggleActive" @link="link" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { authApi, showToast, usersApi, type InvitableRole, type LinkableMember, type Me, type WebInvite, type WebUser } from "../api";
import InviteSection from "../components/users/InviteSection.vue";
import PendingInvites from "../components/users/PendingInvites.vue";
import UserList from "../components/users/UserList.vue";
import { message, type CreatedInvite } from "../components/users/users";

const users = ref<WebUser[]>([]);
const invites = ref<WebInvite[]>([]);
const members = ref<LinkableMember[]>([]);
const me = ref<Me | null>(null);
const email = ref("");
const role = ref<InvitableRole>("Admin");
const created = ref<CreatedInvite | null>(null);
const loading = ref(false);
const error = ref("");
const busy = ref<string | null>(null);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [list, who] = await Promise.all([usersApi.list(), authApi.me()]);
    users.value = list.users;
    invites.value = list.invites;
    members.value = list.members;
    me.value = who;
  } catch (err) {
    error.value = message(err, "Gagal memuat pengguna.");
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function createInvite(target: string, targetRole: InvitableRole) {
  busy.value = "invite";
  try {
    const { invite, url } = await usersApi.invite(target, targetRole);
    created.value = { email: invite.email, role: targetRole, url };
    email.value = "";
    await load();
  } catch (err) {
    showToast(message(err, "Gagal membuat undangan."), "error");
  } finally {
    busy.value = null;
  }
}

function invite() {
  return createInvite(email.value.trim(), role.value);
}

function reinvite(i: WebInvite) {
  return createInvite(i.email, i.role as InvitableRole);
}

async function revoke(i: WebInvite) {
  if (!confirm(`Batalkan undangan untuk ${i.email}?`)) return;
  try {
    await usersApi.revoke(i.id);
    if (created.value?.email === i.email) created.value = null;
    await load();
  } catch (err) {
    showToast(message(err, "Gagal membatalkan."), "error");
  }
}

async function update(u: WebUser, input: { role?: InvitableRole; isActive?: boolean }) {
  busy.value = u.id;
  try {
    Object.assign(u, await usersApi.update(u.id, input));
    showToast(`${u.name} diperbarui.`, "success");
  } catch (err) {
    showToast(message(err, "Gagal menyimpan."), "error");
    await load();
  } finally {
    busy.value = null;
  }
}

/** One person, one account: their WhatsApp links then sign into this account, and an account made from their number is turned off. */
async function link(u: WebUser, employeeId: string | null) {
  const member = members.value.find((m) => m.id === employeeId);
  const takesOver = member?.userId && member.userId !== u.id;
  if (takesOver && !confirm(`${member.name} sudah punya akun. Pindahkan ke ${u.name}? Akun WhatsApp lamanya dinonaktifkan.`)) {
    await load();
    return;
  }
  busy.value = u.id;
  try {
    await usersApi.linkMember(u.id, employeeId);
    showToast(employeeId ? `${u.name} terhubung ke ${member?.name ?? "anggota"}.` : `${u.name} tidak lagi terhubung ke anggota.`, "success");
  } catch (err) {
    showToast(message(err, "Gagal menghubungkan."), "error");
  } finally {
    busy.value = null;
    await load();
  }
}

function toggleActive(u: WebUser) {
  if (u.isActive && !confirm(`Nonaktifkan ${u.name}? Ia langsung keluar dari dashboard.`)) return;
  return update(u, { isActive: !u.isActive });
}
</script>
