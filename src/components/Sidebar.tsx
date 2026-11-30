import React from 'react';
import {
  Activity,
  FileBarChart2,
  FolderSearch,
  Layers,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react';
import { HardwareProfile, NavSection } from '../types/aiResource';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  hardware: HardwareProfile;
  pendingActionsCount: number;
  onOpenScriptQueue: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: '总览分析', icon: Activity },
  { id: 'manager', label: '资源管理', icon: Layers },
  { id: 'optimize', label: '优化方案', icon: SlidersHorizontal },
  { id: 'report', label: '可视化报告', icon: FileBarChart2 },
  { id: 'scanner', label: '本机采集', icon: FolderSearch },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  hardware,
  pendingActionsCount,
  onOpenScriptQueue,
  mobileOpen,
  onCloseMobile,
}) => {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#F8F9FB] dark:bg-[#131720] border-r border-slate-200 dark:border-slate-800">
      <div>
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-md bg-[#0067C0] dark:bg-[#4CC2FF] text-white dark:text-[#0B1220] flex items-center justify-center shrink-0">
              <svg viewBox="0 0 20 20" className="w-4 h-4 fill-current" aria-hidden="true">
                <rect x="2" y="2" width="7" height="7" rx="1" />
                <rect x="11" y="2" width="7" height="7" rx="1" opacity="0.72" />
                <rect x="2" y="11" width="7" height="7" rx="1" opacity="0.72" />
                <rect x="11" y="11" width="7" height="7" rx="1" />
              </svg>
            </div>
            <span className="text-[16px] font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              智析 Win11
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="关闭导航菜单"
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="主导航" className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-md text-sm font-medium whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-[#1C2230] text-[#0067C0] dark:text-[#4CC2FF] border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="space-y-1 text-xs">
          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
            {hardware.hostname}
          </div>
          <div className="text-slate-500 dark:text-slate-400 truncate">
            {hardware.gpuModel}
          </div>
          <div className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            VRAM {hardware.totalVramGB} GB · RAM {hardware.totalRamGB} GB
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenScriptQueue}
          className="w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium bg-white dark:bg-[#1C2230] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-[#0067C0] dark:hover:border-[#4CC2FF] transition-colors whitespace-nowrap"
        >
          <span className="flex items-center gap-2">
            <Terminal className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>PowerShell 执行队列</span>
          </span>
          <span className="font-mono tabular-nums font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
            {pendingActionsCount}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-[260px] max-w-[82vw] h-full z-10">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
};
