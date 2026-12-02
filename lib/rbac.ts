export type UserRole = "ADMIN" | "MANAGER" | "MEMBER";

export type Permission =
  | "users:manage"
  | "teams:create"
  | "teams:manage_all"
  | "teams:manage_owned"
  | "teams:view"
  | "projects:create"
  | "projects:manage_all"
  | "projects:manage_owned"
  | "projects:view"
  | "tasks:create"
  | "tasks:manage_all"
  | "tasks:manage_project"
  | "tasks:update_assigned"
  | "tasks:comment"
  | "tasks:import"
  | "reports:view_all"
  | "reports:view_team"
  | "reports:view_own"
  | "reports:export";

export const ROLE_PERMISSION_DEFINITIONS: Array<{
  role: UserRole;
  permission: Permission;
  description: string;
}> = [
  // ADMIN
  { role: "ADMIN", permission: "users:manage", description: "Manage user accounts and system roles" },
  { role: "ADMIN", permission: "teams:create", description: "Create new teams" },
  { role: "ADMIN", permission: "teams:manage_all", description: "Manage any team, invitations, and members" },
  { role: "ADMIN", permission: "teams:view", description: "View all teams" },
  { role: "ADMIN", permission: "projects:create", description: "Create projects in any team" },
  { role: "ADMIN", permission: "projects:manage_all", description: "Edit or delete any project" },
  { role: "ADMIN", permission: "projects:view", description: "View all projects" },
  { role: "ADMIN", permission: "tasks:create", description: "Create tasks in any project" },
  { role: "ADMIN", permission: "tasks:manage_all", description: "Edit, assign, or delete any task" },
  { role: "ADMIN", permission: "tasks:comment", description: "Comment on tasks" },
  { role: "ADMIN", permission: "tasks:import", description: "Bulk import tasks via CSV" },
  { role: "ADMIN", permission: "reports:view_all", description: "View organization-wide analytics and reports" },
  { role: "ADMIN", permission: "reports:export", description: "Export project and task reports as CSV or PDF" },

  // MANAGER
  { role: "MANAGER", permission: "teams:create", description: "Create new teams" },
  { role: "MANAGER", permission: "teams:manage_owned", description: "Manage owned teams, invitations, and members" },
  { role: "MANAGER", permission: "teams:view", description: "View teams you belong to" },
  { role: "MANAGER", permission: "projects:create", description: "Create projects inside your teams" },
  { role: "MANAGER", permission: "projects:manage_owned", description: "Edit or delete projects you manage" },
  { role: "MANAGER", permission: "projects:view", description: "View projects in your teams or assigned to you" },
  { role: "MANAGER", permission: "tasks:create", description: "Create tasks in accessible projects" },
  { role: "MANAGER", permission: "tasks:manage_project", description: "Edit, assign, or delete tasks in managed projects" },
  { role: "MANAGER", permission: "tasks:update_assigned", description: "Update tasks assigned to or created by you" },
  { role: "MANAGER", permission: "tasks:comment", description: "Comment on accessible tasks" },
  { role: "MANAGER", permission: "tasks:import", description: "Bulk import tasks via CSV into managed projects" },
  { role: "MANAGER", permission: "reports:view_team", description: "View analytics for your teams and projects" },
  { role: "MANAGER", permission: "reports:export", description: "Export project and task reports as CSV or PDF" },

  // MEMBER
  { role: "MEMBER", permission: "teams:view", description: "View teams you belong to and respond to invitations" },
  { role: "MEMBER", permission: "projects:view", description: "View projects you belong to" },
  { role: "MEMBER", permission: "tasks:update_assigned", description: "Update status and progress on your assigned tasks" },
  { role: "MEMBER", permission: "tasks:comment", description: "Comment and collaborate on tasks in your projects" },
  { role: "MEMBER", permission: "reports:view_own", description: "View progress reports for your projects and tasks" },
  { role: "MEMBER", permission: "reports:export", description: "Export accessible reports as CSV or PDF" },
];

const PERMISSIONS_BY_ROLE: Record<UserRole, Set<Permission>> = {
  ADMIN: new Set(
    ROLE_PERMISSION_DEFINITIONS.filter((d) => d.role === "ADMIN").map((d) => d.permission)
  ),
  MANAGER: new Set(
    ROLE_PERMISSION_DEFINITIONS.filter((d) => d.role === "MANAGER").map((d) => d.permission)
  ),
  MEMBER: new Set(
    ROLE_PERMISSION_DEFINITIONS.filter((d) => d.role === "MEMBER").map((d) => d.permission)
  ),
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return PERMISSIONS_BY_ROLE[role]?.has(permission) ?? false;
}

export function getPermissionsForRole(role: UserRole): Permission[] {
  return Array.from(PERMISSIONS_BY_ROLE[role] ?? []);
}

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  MEMBER: "Member",
};
