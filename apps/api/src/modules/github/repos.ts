import { createDbClient, employeeIntegrations, employees, githubInstallations, githubRepoAccess, trackedRepositories } from "@repo/database";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { GithubRepoChoice } from "@repo/shared";
import { HttpError } from "../../lib/http-error.js";
import { normalizePhoneNumber, sendText } from "../whatsapp/service.js";
import { addCollaborator, createOrgRepo, GitHubApiError } from "./app.js";

// Repos for development work. A development project, or a Naya card continued to development, names
// a repo: a new private one made in the workspace's GitHub organization, or one the installation
// already has. Its developers are invited as collaborators (when their GitHub login is known) and
// told the address on WhatsApp, once per repo and person.

const db = createDbClient(
  process.env.DATABASE_URL ?? "postgres://teamassistant:teamassistant@localhost:5432/teamassistant",
);

const PROVIDER = "github";
const NAME_MAX = 100;

export const repoUrl = (fullName: string) => `https://github.com/${fullName}`;

/** The repos a project or card may name: those the workspace's installation tracks. */
export async function listWorkspaceRepos(workspaceId: string) {
  return db
    .select({ fullName: trackedRepositories.fullName, isPrivate: trackedRepositories.isPrivate })
    .from(trackedRepositories)
    .innerJoin(githubInstallations, eq(githubInstallations.id, trackedRepositories.installationId))
    .where(and(eq(trackedRepositories.workspaceId, workspaceId), eq(githubInstallations.isActive, true)))
    .orderBy(asc(trackedRepositories.fullName));
}

/**
 * The installation to work through: the one that has the repo, else an organization's (where new
 * repos are made), else any. A workspace may link several, e.g. a personal account and an org.
 */
async function activeInstallation(workspaceId: string, fullName?: string) {
  const installations = await db
    .select()
    .from(githubInstallations)
    .where(and(eq(githubInstallations.workspaceId, workspaceId), eq(githubInstallations.isActive, true)));
  if (!installations.length) throw new HttpError(409, "GitHub belum terhubung ke workspace ini (Pengaturan › GitHub).");
  if (fullName) {
    const [tracked] = await db
      .select({ installationId: trackedRepositories.installationId })
      .from(trackedRepositories)
      .where(and(eq(trackedRepositories.workspaceId, workspaceId), sql`lower(${trackedRepositories.fullName}) = ${fullName.toLowerCase()}`))
      .limit(1);
    const owner = installations.find((installation) => installation.id === tracked?.installationId);
    if (owner) return owner;
  }
  return installations.find((installation) => installation.accountType === "Organization") ?? installations[0]!;
}

/** "Website Toko Budi!" → "website-toko-budi". */
export function repoName(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, NAME_MAX - 3);
  return slug || "project";
}

/**
 * The repo a choice names: a new private repo in the organization (named after the title, with a
 * number when the name is taken), or a tracked one. Throws an HttpError a person can act on.
 */
export async function resolveRepo(workspaceId: string, choice: GithubRepoChoice, title: string): Promise<{ fullName: string; created: boolean }> {
  const installation = await activeInstallation(workspaceId, choice === "new" ? undefined : choice);
  if (choice !== "new") {
    const known = (await listWorkspaceRepos(workspaceId)).some((repo) => repo.fullName.toLowerCase() === choice.toLowerCase());
    if (!known) throw new HttpError(400, `Repo ${choice} tidak ada di GitHub yang terhubung ke workspace ini.`);
    return { fullName: choice, created: false };
  }
  if (installation.accountType !== "Organization" || !installation.accountLogin) {
    throw new HttpError(409, `GitHub terhubung ke akun pribadi${installation.accountLogin ? ` @${installation.accountLogin}` : ""}. Repo baru hanya bisa dibuat di GitHub Organization: pasang GitHub App di organization dengan izin Administration: write.`);
  }
  const base = repoName(title);
  for (let attempt = 1; attempt <= 5; attempt++) {
    const name = attempt === 1 ? base : `${base}-${attempt}`;
    try {
      const repo = await createOrgRepo(installation.installationId, installation.accountLogin, name, title.slice(0, 350));
      await db
        .insert(trackedRepositories)
        .values({ workspaceId, installationId: installation.id, githubRepoId: String(repo.id), owner: repo.owner.login, name: repo.name, fullName: repo.full_name, isPrivate: repo.private })
        .onConflictDoNothing();
      return { fullName: repo.full_name, created: true };
    } catch (error) {
      // 422: the name is taken; try the next one.
      if (error instanceof GitHubApiError && error.status === 422) continue;
      if (error instanceof GitHubApiError && (error.status === 403 || error.status === 404)) {
        throw new HttpError(409, "GitHub App belum boleh membuat repo: beri izin Administration: write di pengaturan App, lalu setujui di organization.");
      }
      throw error;
    }
  }
  throw new HttpError(409, `Nama repo ${base} dan variasinya sudah dipakai di @${installation.accountLogin}. Pilih repo yang ada atau ganti judulnya.`);
}

export interface RepoGrant {
  /** Invited (or already a collaborator) and told. */
  invited: string[];
  /** Told the address, but not invited: no GitHub login on record. */
  noLogin: string[];
  /** GitHub refused the invitation. */
  failed: string[];
}

/** `created`: a repo made just now, or one that existed; undefined when not known (told later, at a card's handover). */
function grantText(title: string, fullName: string, created: boolean | undefined, login: string | null, failed: boolean) {
  const head = created === undefined ? `Repo GitHub untuk "${title}":` : created ? `Repo GitHub baru untuk "${title}" sudah dibuat:` : `"${title}" dikerjakan di repo GitHub yang sudah ada:`;
  const access = login && !failed
    ? `Undangan collaborator sudah dikirim ke @${login}. Terima lewat email GitHub-mu atau ${repoUrl(fullName)}/invitations`
    : login
      ? `Undangan ke @${login} gagal dikirim; minta admin mengundangmu.`
      : "Username GitHub-mu belum terdaftar, jadi belum bisa diundang. Minta admin mengisinya di Anggota tim.";
  return [head, repoUrl(fullName), "", access].join("\n");
}

/**
 * Gives these members a repo: invites each one with a GitHub login and tells them on WhatsApp.
 * Someone already invited is skipped; someone without a login (or whose invitation failed) is tried
 * again, and told again only once the invitation goes out. Never throws for one person.
 */
export async function grantRepo(workspaceId: string, fullName: string, employeeIds: string[], context: { title: string; created?: boolean }): Promise<RepoGrant> {
  const result: RepoGrant = { invited: [], noLogin: [], failed: [] };
  const ids = [...new Set(employeeIds)];
  if (!ids.length) return result;
  const earlier = new Map(
    (
      await db
        .select({ employeeId: githubRepoAccess.employeeId, status: githubRepoAccess.status })
        .from(githubRepoAccess)
        .where(and(eq(githubRepoAccess.workspaceId, workspaceId), eq(githubRepoAccess.repoFullName, fullName), inArray(githubRepoAccess.employeeId, ids)))
    ).map((row) => [row.employeeId, row.status]),
  );
  const pending = ids.filter((id) => earlier.get(id) !== "invited");
  if (!pending.length) return result;

  const installation = await activeInstallation(workspaceId, fullName);
  const people = await db
    .select({ id: employees.id, name: employees.name, phone: employees.phone, isActive: employees.isActive, login: employeeIntegrations.externalId })
    .from(employees)
    .leftJoin(employeeIntegrations, and(eq(employeeIntegrations.employeeId, employees.id), eq(employeeIntegrations.provider, PROVIDER)))
    .where(and(eq(employees.workspaceId, workspaceId), inArray(employees.id, pending)));

  for (const person of people) {
    if (!person.isActive) continue;
    let status: "invited" | "no_login" | "failed" = person.login ? "invited" : "no_login";
    let error: string | null = null;
    if (person.login) {
      try {
        await addCollaborator(installation.installationId, fullName, person.login);
      } catch (cause) {
        status = "failed";
        error = cause instanceof Error ? cause.message : String(cause);
      }
    }
    const before = earlier.get(person.id);
    await db
      .insert(githubRepoAccess)
      .values({ workspaceId, repoFullName: fullName, employeeId: person.id, login: person.login, status, error })
      .onConflictDoUpdate({
        target: [githubRepoAccess.workspaceId, githubRepoAccess.repoFullName, githubRepoAccess.employeeId],
        set: { login: person.login, status, error, updatedAt: new Date() },
      });
    result[status === "invited" ? "invited" : status === "no_login" ? "noLogin" : "failed"].push(person.name);
    // Told the address the first time; after that only when the invitation finally goes out.
    if (before && status !== "invited") continue;
    await sendText(workspaceId, `${normalizePhoneNumber(person.phone)}@s.whatsapp.net`, grantText(context.title, fullName, before ? undefined : context.created, person.login, status === "failed")).catch(
      (cause) => console.error("Failed to send repo notice to", person.phone, cause),
    );
  }
  return result;
}
