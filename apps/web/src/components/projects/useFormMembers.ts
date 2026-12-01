import { computed, type Ref } from "vue";
import type { ProjectInput, ProjectMemberRole, ProjectPerson } from "../../api";
import { MEMBER_ROLES, ROLE_POSITIONS, TYPE_ROLES } from "./constants";
import { round2 } from "./format";

export type FormMember = ProjectInput["members"][number];

export function useFormMembers(form: Ref<ProjectInput | null>, people: () => ProjectPerson[], splitBase: () => number) {
  // Same rounding as the API: cents, leftover cents to the largest remainders,
  // so shares adding up to 100% pay out the split base exactly.
  const previewFees = computed(() => {
    const members = form.value?.members ?? [];
    const base = splitBase();
    const exact = members.map((m) => Math.round(base * (Number(m.sharePercent) || 0) * 1e6) / 1e6);
    const cents = exact.map(Math.floor);
    let left = Math.round(exact.reduce((s, c) => s + c, 0)) - cents.reduce((s, c) => s + c, 0);
    const order = exact.map((_, k) => k).sort((a, b) => exact[b]! - cents[b]! - (exact[a]! - cents[a]!));
    for (const k of order) {
      if (left <= 0) break;
      cents[k]! += 1;
      left -= 1;
    }
    return new Map(members.map((m, k) => [m, cents[k]! / 100]));
  });

  // Every member's percent is a part of the one fee received; together they may pass 100%.
  const sumShares = (members: FormMember[]) => round2(members.reduce((s, m) => s + (Number(m.sharePercent) || 0), 0));
  const shareTotal = computed(() => sumShares(form.value?.members ?? []));
  function formMembers(role: ProjectMemberRole) {
    return form.value?.members.filter((m) => m.role === role) ?? [];
  }
  // PM & Sales start at 50% of the split fee, others at what is left, never past 100%.
  function addMember(role: ProjectMemberRole) {
    const left = Math.max(0, round2(100 - shareTotal.value));
    form.value?.members.push({ employeeId: "", role, sharePercent: role === "pm_sales" ? Math.min(50, left) : left });
  }
  function removeMember(m: FormMember) {
    if (form.value) form.value.members = form.value.members.filter((x) => x !== m);
  }
  // Splits what the other roles leave over evenly within this role.
  function splitEvenly(role: ProjectMemberRole) {
    const own = formMembers(role);
    const available = Math.max(0, round2(100 - sumShares(form.value?.members.filter((m) => m.role !== role) ?? [])));
    const each = Math.floor((available / own.length) * 100) / 100;
    own.forEach((m, i) => (m.sharePercent = i === own.length - 1 ? round2(available - each * (own.length - 1)) : each));
  }
  // The type's roles, plus any other role that still has members (older
  // projects, or a type switched mid-edit) so they can be seen and removed.
  const formRoles = computed(() =>
    MEMBER_ROLES.filter((r) => form.value && (TYPE_ROLES[form.value.type].includes(r.id) || formMembers(r.id).length)),
  );
  // Active people in that role's position, plus whoever is already picked
  // (they may have been deactivated or moved since).
  function peopleFor(m: FormMember) {
    const taken = new Set(formMembers(m.role).filter((x) => x !== m).map((x) => x.employeeId));
    return people().filter(
      (p) =>
        p.id === m.employeeId ||
        (p.isActive && !!p.lead && ROLE_POSITIONS[m.role].includes(p.lead) && !taken.has(p.id)),
    );
  }

  return { previewFees, formMembers, addMember, removeMember, splitEvenly, formRoles, peopleFor };
}
