import {
  Activity,
  Check,
  Copy,
  FileCode2,
  ListChecks,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {useState} from 'react';
import {NavSection} from '../types/automation';

interface SidebarProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  bridgeToken: string;
  pendingCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {id: NavSection; label: string; icon: typeof Activity}[] = [
  {id: 'overview', label: 'Overview & Queue', icon: Activity},
  {id: 'setup', label: 'Automation Setup', icon: FileCode2},
  {id: 'rules', label: 'Rules & Formatting', icon: SlidersHorizontal},
  {id: 'logs', label: 'Relay Activity Log', icon: ListChecks},
];

export function Sidebar({
  activeNav,
  onSelectNav,
  bridgeToken,
  pendingCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [copiedToken, setCopiedToken] = useState(false);

  const handleCopyToken = async () => {
    try {
      await navigator.clipboard.writeText(bridgeToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 1600);
    } catch {
      // Clipboard fallback not needed
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200 px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            EG Bridge
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectNav(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'overview' && pendingCount > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-emerald-300' : 'text-amber-700'
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 pt-4">
        <div className="px-2">
          <p className="text-xs font-medium text-slate-500">Bridge Token</p>
          <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
            <code className="truncate font-mono text-xs text-slate-700">
              {bridgeToken}
            </code>
            <button
              type="button"
              onClick={handleCopyToken}
              className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
              aria-label="Copy bridge token"
              title="Copy bridge token"
            >
              {copiedToken ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500 leading-relaxed">
            Scoped to your browser & extension scripts.
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}
