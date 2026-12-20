import {
  ClipboardList,
  History,
  Layers,
  LogOut,
  MapPin,
  ScanEye,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { OfficerUser } from '../types/traffic';

export type NavView =
  | 'analyzer'
  | 'map'
  | 'incidents'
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
  user: OfficerUser;
  onLogout: () => void;
}

const OPERATIONS_ITEMS: Array<{ id: NavView; label: string; icon: typeof ScanEye }> = [
  { id: 'analyzer', label: 'Video Analyzer', icon: ScanEye },
  { id: 'map', label: 'Corridor Map', icon: MapPin },
  { id: 'incidents', label: 'Incidents', icon: History },
];

const SYSTEM_ITEMS: Array<{ id: NavView; label: string; icon: typeof ScanEye }> = [
  { id: 'config', label: 'Thresholds', icon: SlidersHorizontal },
  { id: 'tests', label: 'System Tests', icon: ClipboardList },
  { id: 'architecture', label: 'System Guide', icon: Layers },
];

export function Sidebar({
  activeView,
  onSelectView,
  mobileOpen,
  onCloseMobile,
  lastTestSummary,
  incidentCount,
  user,
  onLogout,
}: SidebarProps) {
  const handleSelect = (view: NavView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const renderLink = (item: { id: NavView; label: string; icon: typeof ScanEye }) => {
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
        <p className="text-xs font-medium text-slate-500">Traffic Operations</p>
      </div>
      <nav className="px-3 space-y-1" aria-label="Traffic operations navigation">
        {OPERATIONS_ITEMS.map(renderLink)}
      </nav>

      <div className="px-5 pt-6 pb-2 mt-4 border-t border-slate-200">
        <p className="text-xs font-medium text-slate-500">Configuration & Safety</p>
      </div>
      <nav className="px-3 space-y-1" aria-label="Configuration and safety navigation">
        {SYSTEM_ITEMS.map(renderLink)}
      </nav>

      <div className="mt-auto border-t border-slate-200 p-4 space-y-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 truncate">{user.name}</p>
          <p className="text-[11px] text-slate-500 truncate">
            {user.badgeId ? `${user.badgeId} · ` : ''}
            {user.station || user.email}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Decision-support only · Final clearance authority remains with authorized traffic police personnel.
        </p>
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
