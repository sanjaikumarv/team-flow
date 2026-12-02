import Link from "next/link";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white flex flex-col">
      <header className="border-b border-white/10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500 flex items-center justify-center font-bold text-white">
              TF
            </div>
            <span className="font-bold text-lg tracking-tight">TeamFlow</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-500 hover:bg-indigo-400 text-white shadow-sm transition-colors"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="max-w-6xl mx-auto px-6 py-16 grid lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-semibold">
              PostgreSQL-Backed SaaS Workspace
            </div>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-tight">
              Manage teams, projects, and tasks with real-time clarity.
            </h1>
            <p className="text-lg text-slate-300 leading-relaxed">
              TeamFlow brings role-based access control, Kanban &amp; table task workflows,
              team invitations, activity timelines, bulk CSV imports, due-date reminders,
              and CSV/PDF analytics into one unified platform.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/register"
                className="px-6 py-3 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 transition-colors"
              >
                Create Free Account
              </Link>
              <Link
                href="/login"
                className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm transition-colors"
              >
                Sign In to Workspace
              </Link>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            {[
              {
                title: "Role-Based Access",
                desc: "Admin, Manager, and Member permissions enforced across teams, projects, and tasks.",
              },
              {
                title: "Kanban & Table Views",
                desc: "Filter by status, priority, project, or due date and move tasks seamlessly.",
              },
              {
                title: "Bulk CSV Import",
                desc: "Validate task rows upfront, view exact line errors, and track import history.",
              },
              {
                title: "Reports & PDF/CSV Export",
                desc: "Monitor completion rates, team workload, and overdue tasks with instant exports.",
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-2xl bg-white/5 border border-white/10 p-5 backdrop-blur-sm"
              >
                <h3 className="font-semibold text-white mb-1.5">{card.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{card.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
