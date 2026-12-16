import { Link, Outlet } from 'react-router-dom';
import { Award, Code2, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/auth-context';

export function PublicLayout() {
  const { profile } = useAuth();

  const portalHref =
    profile?.role === 'admin'
      ? '/admin'
      : profile?.role === 'judge'
        ? '/judge'
        : profile?.role === 'pending'
          ? '/pending'
          : '/login';

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-slate-100">
      <header className="border-b border-white/10 bg-slate-950/80 backdrop-blur no-print">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/results" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400 text-slate-950 shadow-sm">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <span className="font-display text-base font-bold tracking-tight text-white">
                JUDGEBOARD
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-widest text-amber-300">
                Official Results
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-300 hover:bg-white/10 hover:text-white"
              asChild
            >
              <Link to="/api-docs">
                <Code2 className="h-4 w-4" />
                <span className="hidden sm:inline">Public API</span>
              </Link>
            </Button>
            <Button size="sm" className="bg-amber-400 text-slate-950 hover:bg-amber-300" asChild>
              <Link to={portalHref}>
                <LogIn className="h-4 w-4" />
                {profile ? 'Open Workspace' : 'Staff Sign In'}
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <Outlet />
      </main>
    </div>
  );
}
