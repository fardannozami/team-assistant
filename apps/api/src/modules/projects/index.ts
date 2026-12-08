import { Hono } from "hono";
import { projectInputSchema } from "@repo/shared";
import { audit, requireRole } from "../auth/index.js";
import { parseWith } from "../../lib/validate.js";
import { getActorId, getWorkspaceId } from "../../lib/tenant.js";
import {
  createProject,
  deleteProject,
  listProjectPeople,
  listProjects,
  syncProjectRepo,
  updateProject,
} from "./service.js";
import { listWorkspaceRepos } from "../github/repos.js";

// Projects and fee splits. Fees are sensitive: PMs, Admins and the Owner only.
export const projectsApi = new Hono();

const canManage = requireRole("Owner", "Admin", "PM");

projectsApi.get("/", canManage, async (c) => {
  return c.json({ projects: await listProjects(getWorkspaceId(c)) });
});

// PMs cannot open /employees, so the member picker gets its names here.
projectsApi.get("/people", canManage, async (c) => {
  return c.json({ people: await listProjectPeople(getWorkspaceId(c)) });
});

// The repos a development project may use, for its form (PMs cannot open GitHub settings).
projectsApi.get("/repos", canManage, async (c) => {
  return c.json({ repos: await listWorkspaceRepos(getWorkspaceId(c)) });
});

// A development project's repo is made or set after the save, and its developers invited; `github` says how it went.
projectsApi.post("/", canManage, async (c) => {
  const input = parseWith(projectInputSchema, await c.req.json());
  const created = await createProject(getWorkspaceId(c), input, getActorId(c));
  await audit(getWorkspaceId(c), getActorId(c), "project.create", "projects", created.id, { name: created.name });
  const github = await syncProjectRepo(getWorkspaceId(c), created.id, input.githubRepo);
  if (github && "fullName" in github) await audit(getWorkspaceId(c), getActorId(c), "project.repo", "projects", created.id, { repo: github.fullName, created: github.created, invited: github.grant.invited });
  const project = (await listProjects(getWorkspaceId(c))).find((p) => p.id === created.id)!;
  return c.json({ ...project, github }, 201);
});

projectsApi.put("/:id", canManage, async (c) => {
  const input = parseWith(projectInputSchema, await c.req.json());
  const updated = await updateProject(getWorkspaceId(c), c.req.param("id"), input);
  await audit(getWorkspaceId(c), getActorId(c), "project.update", "projects", updated.id, { name: updated.name });
  const github = await syncProjectRepo(getWorkspaceId(c), updated.id, input.githubRepo);
  if (github && "fullName" in github && (github.created || github.grant.invited.length)) {
    await audit(getWorkspaceId(c), getActorId(c), "project.repo", "projects", updated.id, { repo: github.fullName, created: github.created, invited: github.grant.invited });
  }
  const project = (await listProjects(getWorkspaceId(c))).find((p) => p.id === updated.id)!;
  return c.json({ ...project, github });
});

projectsApi.delete("/:id", canManage, async (c) => {
  const row = await deleteProject(getWorkspaceId(c), c.req.param("id"));
  await audit(getWorkspaceId(c), getActorId(c), "project.delete", "projects", row.id, { name: row.name });
  return c.json({ deleted: true });
});
