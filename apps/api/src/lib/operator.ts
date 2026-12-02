/**
 * The workspace that runs this server: it owns the Hermes team (one Kanban, one set of agents) and
 * may restart the app's containers. Other workspaces, such as Google sign-ups, get neither.
 * Development without OPERATOR_WORKSPACE_ID treats every workspace as the operator; production
 * then treats none as the operator, so a missing setting closes the door rather than opening it.
 */
export function isOperatorWorkspace(workspaceId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const operator = env.OPERATOR_WORKSPACE_ID?.trim();
  if (!operator) return env.NODE_ENV !== "production";
  return workspaceId === operator;
}
