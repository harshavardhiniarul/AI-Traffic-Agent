import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Cpu,
  History,
  Layers,
  MapPin,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react';

export type NavView =
  | 'vision'
  | 'map'
  | 'simulation'
  | 'incidents'
  | 'engine'
  | 'config'
  | 'tests'
  | 'architecture';

interface SidebarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  lastTestSummary: { passed: number; total: number } | null;
  incidentCount: number;
}

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  icon: typeof Cpu;
}> = [
  { id: 'vision', label: 'Video & Webcam', icon: Video },
  { id: 'map', label: 'Command Map', icon: MapPin },
  { id: 'simulation', label: 'Live Simulation', icon: Activity },
  { id: 'incidents', label: 'Incident History', icon: History },
  { id: 'engine', label: 'Decision Engine', icon: Cpu },
  { id: 'config', label: 'Threshold Config', icon: SlidersHorizontal },
  { id: 'tests', label: 'Test Suite', icon: ClipboardList },
  { id: 'architecture', label: 'Architecture', icon: Layers },
];

const ROADMAP = [
  { step: '01', name: 'Setup & Decision Engine', status: 'Done' },
  { step: '02', name: 'Simulation & Incident Log', status: 'Done' },
  { step: '03', name: 'Command Map & Corridor', status: 'Done' },
  { step: '04', name: 'Webcam & Video Detection', status: 'Active' },
];

export function Sidebar({
  activeView,
  onSelectView,
  mobileOpen,
  onCloseMobile,
  lastTestSummary,
  incidentCount,
}: SidebarProps) {
  const handleSelect = (view: NavView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-200">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          AI Traffic Guardian
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-5 pt-5 pb-2">
        <p className="text-xs font-medium text-slate-500">Workspace</p>
      </div>

      <nav className="px-3 space-y-1" aria-label="Workspace navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              {item.id === 'incidents' && incidentCount > 0 && (
                <span
                  className={`ml-auto font-mono text-xs tabular-nums ${
                    active ? 'text-slate-200' : 'text-slate-500'
                  }`}
                >
                  {incidentCount}
                </span>
              )}
              {item.id === 'tests' && lastTestSummary && (
                <span
                  className={`ml-auto font-mono text-xs tabular-nums ${
                    active ? 'text-slate-200' : 'text-slate-500'
                  }`}
                >
                  {lastTestSummary.passed}/{lastTestSummary.total}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-8 px-5 pt-5 border-t border-slate-200">
        <p className="text-xs font-medium text-slate-500 mb-3">Build Roadmap</p>
        <ol className="space-y-2.5">
          {ROADMAP.map((item) => (
            <li key={item.step} className="flex items-start justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-mono tabular-nums text-slate-400 mr-2">
                  {item.step}
                </span>
                <span
                  className={
                    item.status === 'Active' || item.status === 'Done'
                      ? 'font-medium text-slate-900'
                      : 'text-slate-600'
                  }
                >
                  {item.name}
                </span>
              </div>
              <span className="shrink-0 text-slate-500">
                {item.status === 'Done' || item.status === 'Active' ? (
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      item.status === 'Done' ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                    aria-label={item.status}
                  />
                ) : (
                  item.status
                )}
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-auto px-5 py-4 border-t border-slate-200 text-xs text-slate-500 leading-relaxed">
        Decision-support only · Final traffic authority remains with authorized police personnel.
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Dismiss navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-900/40"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
