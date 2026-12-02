import { query, queryOne } from "./index";
import { hashPassword } from "@/lib/auth";

async function seed() {
  console.log("Seeding TeamFlow PostgreSQL database...");

  const existingAdmin = await queryOne<{ id: string }>(
    `SELECT id FROM users WHERE email = 'admin@teamflow.dev' LIMIT 1`
  );
  if (existingAdmin) {
    console.log("Seed data already present. Skipping duplicate insert.");
    process.exit(0);
  }

  const passwordHash = await hashPassword("Password123!");

  const admin = (
    await queryOne<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role, job_title, bio, avatar_color)
       VALUES ('Elena Vance', 'admin@teamflow.dev', $1, 'ADMIN', 'VP of Engineering', 'Oversees platform teams and governance.', '#7c3aed')
       RETURNING id`,
      [passwordHash]
    )
  )!;

  const manager = (
    await queryOne<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role, job_title, bio, avatar_color)
       VALUES ('Marcus Chen', 'manager@teamflow.dev', $1, 'MANAGER', 'Engineering Manager', 'Leads Core Platform and Web Delivery.', '#4f46e5')
       RETURNING id`,
      [passwordHash]
    )
  )!;

  const member = (
    await queryOne<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role, job_title, bio, avatar_color)
       VALUES ('Priya Patel', 'member@teamflow.dev', $1, 'MEMBER', 'Full-Stack Developer', 'Builds APIs and React UI experiences.', '#059669')
       RETURNING id`,
      [passwordHash]
    )
  )!;

  const designer = (
    await queryOne<{ id: string }>(
      `INSERT INTO users (name, email, password_hash, role, job_title, bio, avatar_color)
       VALUES ('Liam Brooks', 'designer@teamflow.dev', $1, 'MEMBER', 'Product Designer', 'Designs SaaS workflows and component systems.', '#0284c7')
       RETURNING id`,
      [passwordHash]
    )
  )!;

  // Teams
  const platformTeam = (
    await queryOne<{ id: string }>(
      `INSERT INTO teams (name, description, owner_id)
       VALUES ('Core Platform', 'Backend infrastructure, auth, and database reliability.', $1)
       RETURNING id`,
      [manager.id]
    )
  )!;

  const growthTeam = (
    await queryOne<{ id: string }>(
      `INSERT INTO teams (name, description, owner_id)
       VALUES ('Product & Growth', 'Customer onboarding, analytics, and web portal.', $1)
       RETURNING id`,
      [admin.id]
    )
  )!;

  await query(
    `INSERT INTO team_members (team_id, user_id, team_role) VALUES
     ($1, $2, 'OWNER'), ($1, $3, 'MEMBER'), ($1, $4, 'MEMBER'),
     ($5, $6, 'OWNER'), ($5, $2, 'MEMBER')`,
    [platformTeam.id, manager.id, member.id, admin.id, growthTeam.id, admin.id]
  );

  // Pending invitation for member -> Product & Growth
  await query(
    `INSERT INTO team_invitations (team_id, inviter_id, invitee_id, status, message)
     VALUES ($1, $2, $3, 'PENDING', 'Join Product & Growth to help ship the new analytics portal!')`,
    [growthTeam.id, admin.id, member.id]
  );

  await query(
    `INSERT INTO notifications (user_id, type, title, message, link)
     VALUES ($1, 'TEAM_INVITATION', 'Team Invitation: Product & Growth', 'Elena Vance invited you to join Product & Growth.', '/teams')`,
    [member.id]
  );

  // Projects
  const now = Date.now();
  const day = 86400000;

  const proj1 = (
    await queryOne<{ id: string }>(
      `INSERT INTO projects (team_id, name, description, status, start_date, end_date, manager_id, created_by_id)
       VALUES ($1, 'API Gateway Modernization', 'Migrate legacy endpoints to typed Next.js route handlers and PostgreSQL.', 'ACTIVE', $2, $3, $4, $5)
       RETURNING id`,
      [
        platformTeam.id,
        new Date(now - 20 * day),
        new Date(now + 25 * day),
        manager.id,
        admin.id,
      ]
    )
  )!;

  const proj2 = (
    await queryOne<{ id: string }>(
      `INSERT INTO projects (team_id, name, description, status, start_date, end_date, manager_id, created_by_id)
       VALUES ($1, 'Design System v3', 'Unified SaaS UI tokens, Kanban components, and responsive layouts.', 'ACTIVE', $2, $3, $4, $5)
       RETURNING id`,
      [
        platformTeam.id,
        new Date(now - 10 * day),
        new Date(now + 18 * day),
        manager.id,
        manager.id,
      ]
    )
  )!;

  const proj3 = (
    await queryOne<{ id: string }>(
      `INSERT INTO projects (team_id, name, description, status, start_date, end_date, manager_id, created_by_id)
       VALUES ($1, 'Q4 Analytics Launch', 'Executive reporting, CSV/PDF exports, and customer health dashboards.', 'PLANNING', $2, $3, $4, $5)
       RETURNING id`,
      [
        growthTeam.id,
        new Date(now - 5 * day),
        new Date(now + 40 * day),
        admin.id,
        admin.id,
      ]
    )
  )!;

  await query(
    `INSERT INTO project_members (project_id, user_id) VALUES
     ($1, $4), ($1, $5), ($1, $6),
     ($2, $5), ($2, $6), ($2, $7),
     ($3, $4), ($3, $5)`,
    [proj1.id, proj2.id, proj3.id, admin.id, manager.id, member.id, designer.id]
  );

  // Tasks
  const seedTasks = [
    {
      projectId: proj1.id,
      title: "Implement JWT session rotation",
      description: "Ensure HttpOnly session cookies validate cleanly on every API request.",
      priority: "HIGH",
      status: "COMPLETED",
      dueDate: new Date(now - 5 * day),
      assigneeId: member.id,
      createdById: manager.id,
    },
    {
      projectId: proj1.id,
      title: "Configure PostgreSQL connection pooling",
      description: "Tune max pool connections and transaction rollback handling.",
      priority: "HIGH",
      status: "IN_PROGRESS",
      dueDate: new Date(now + 1 * day), // due soon
      assigneeId: member.id,
      createdById: manager.id,
    },
    {
      projectId: proj1.id,
      title: "Audit RBAC permissions for Member role",
      description: "Verify 403 Forbidden responses on manager-only project endpoints.",
      priority: "HIGH",
      status: "PENDING",
      dueDate: new Date(now - 2 * day), // overdue
      assigneeId: member.id,
      createdById: admin.id,
    },
    {
      projectId: proj1.id,
      title: "Add CSV bulk import validation tests",
      description: "Test malformed dates, missing titles, and invalid assignee emails.",
      priority: "MEDIUM",
      status: "PENDING",
      dueDate: new Date(now + 7 * day),
      assigneeId: manager.id,
      createdById: manager.id,
    },
    {
      projectId: proj2.id,
      title: "Build responsive Kanban board cards",
      description: "Support mobile stacking and quick status moves across columns.",
      priority: "MEDIUM",
      status: "COMPLETED",
      dueDate: new Date(now - 3 * day),
      assigneeId: designer.id,
      createdById: manager.id,
    },
    {
      projectId: proj2.id,
      title: "Refine notification center badges",
      description: "Color-code overdue, due-soon, invitation, and comment alerts.",
      priority: "LOW",
      status: "IN_PROGRESS",
      dueDate: new Date(now + 4 * day),
      assigneeId: member.id,
      createdById: designer.id,
    },
    {
      projectId: proj2.id,
      title: "Finalize color contrast accessibility",
      description: "Ensure WCAG AA contrast across all status and priority pills.",
      priority: "MEDIUM",
      status: "PENDING",
      dueDate: new Date(now - 1 * day), // overdue
      assigneeId: designer.id,
      createdById: manager.id,
    },
    {
      projectId: proj3.id,
      title: "Design PDF executive summary layout",
      description: "Include KPI strip, project progress table, and member workload breakdown.",
      priority: "HIGH",
      status: "COMPLETED",
      dueDate: new Date(now - 1 * day),
      assigneeId: manager.id,
      createdById: admin.id,
    },
    {
      projectId: proj3.id,
      title: "Validate CSV report export escaping",
      description: "Handle commas, quotes, and newlines safely in exported CSV files.",
      priority: "LOW",
      status: "PENDING",
      dueDate: new Date(now + 12 * day),
      assigneeId: manager.id,
      createdById: admin.id,
    },
  ];

  let firstTaskId = "";
  for (const t of seedTasks) {
    const inserted = (
      await queryOne<{ id: string }>(
        `INSERT INTO tasks (project_id, title, description, priority, status, due_date, assignee_id, created_by_id, updated_by_id)
         VALUES ($1, $2, $3, $4::task_priority, $5::task_status, $6, $7, $8, $8)
         RETURNING id`,
        [
          t.projectId,
          t.title,
          t.description,
          t.priority,
          t.status,
          t.dueDate,
          t.assigneeId,
          t.createdById,
        ]
      )
    )!;
    if (!firstTaskId) firstTaskId = inserted.id;

    await query(
      `INSERT INTO task_activities (task_id, actor_id, action, summary)
       VALUES ($1, $2, 'CREATED', $3)`,
      [inserted.id, t.createdById, `Task "${t.title}" was created`]
    );
  }

  // Add sample comment & activity on first task
  if (firstTaskId) {
    await query(
      `INSERT INTO task_comments (task_id, author_id, content)
       VALUES ($1, $2, 'Token verification and cookie flags are live in staging. Ready for QA!')`,
      [firstTaskId, member.id]
    );
    await query(
      `INSERT INTO task_activities (task_id, actor_id, action, field, old_value, new_value, summary)
       VALUES ($1, $2, 'STATUS_CHANGED', 'status', 'IN_PROGRESS', 'COMPLETED', 'Priya Patel changed status from IN_PROGRESS to COMPLETED')`,
      [firstTaskId, member.id]
    );
  }

  console.log("Seed completed successfully!");
  console.log("Demo accounts (password: Password123!):");
  console.log("  Admin:   admin@teamflow.dev");
  console.log("  Manager: manager@teamflow.dev");
  console.log("  Member:  member@teamflow.dev");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
