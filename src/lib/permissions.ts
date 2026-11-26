// Workspace permission rules. The database enforces the same rules (row-level
// security); these helpers let the UI and the AI explain them before trying.
import type { Role } from "./db-map";

export const canManage = (role: Role | null | undefined) => role === "admin" || role === "manager";

export const canDeleteMember = (role: Role | null | undefined) => role === "admin" || role === "manager";

/** Managers/admins may assign anyone; members may only create work for themselves (or leave it unassigned). */
export const canAssignTo = (
  role: Role | null | undefined,
  meId: string | null,
  assigneeId: string | null | undefined,
) => canManage(role) || assigneeId == null || assigneeId === meId;

/** Managers/admins edit any task; members edit tasks assigned to or reported by them. */
export const canEditTask = (
  role: Role | null | undefined,
  meId: string | null,
  t: { assigneeId: string | null; reporterId: string },
) => canManage(role) || (!!meId && (t.assigneeId === meId || t.reporterId === meId));

/** Changes touching more than one task, or any deletion, must be confirmed by the user first. */
export const requiresConfirmation = (taskCount: number, deletes = false) =>
  deletes || taskCount > 1;

/** Managers/admins edit any CRM deal; members edit deals assigned to or reported by them. */
export const canEditCrmDeal = (
  role: Role | null | undefined,
  meId: string | null,
  d: { assigneeId: string | null; reporterId: string | null },
) => canManage(role) || (!!meId && (d.assigneeId === meId || d.reporterId === meId));

/** Managers/admins edit any CRM company/contact; members edit records they own or created. */
export const canEditCrmOwner = (
  role: Role | null | undefined,
  meId: string | null,
  r: { ownerId: string | null; createdBy: string | null },
) => canManage(role) || (!!meId && (r.ownerId === meId || r.createdBy === meId));

/** Managers/admins edit any CRM activity; members edit activities they own or unassigned ones. */
export const canEditCrmActivity = (
  role: Role | null | undefined,
  meId: string | null,
  a: { ownerId: string | null },
) => canManage(role) || (!!meId && (a.ownerId === meId || a.ownerId == null));

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  manager: "Project manager",
  member: "Member",
};
