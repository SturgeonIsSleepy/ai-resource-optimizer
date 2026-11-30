import React from 'react';
import { Menu, Moon, RefreshCw, Sun } from 'lucide-react';
import { NavSection } from '../types/aiResource';

interface TopBarProps {
  activeSection: NavSection;
  hostname: string;
  scannedAt: string;
  isScanning: boolean;
  darkMode: boolean;
  onRescan: () => void;
  onToggleTheme: () => void;
  onOpenMobileNav: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  overview: '总览分析',
  manager: '资源管理',
  optimize: '优化方案',
  report: '可视化报告',
  scanner: '本机采集',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  hostname,
  scannedAt,
  isScanning,
  darkMode,
  onRescan,
  onToggleTheme,
  onOpenMobileNav,
}) => {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#131720]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="打开导航菜单"
          className="lg:hidden p-2 -ml-1 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
            {hostname}
          </span>
          <span className="text-slate-300 dark:text-slate-600 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
            {SECTION_TITLES[activeSection]}
          </h1>
          <span className="hidden xl:inline text-xs text-slate-400 dark:text-slate-500 font-mono tabular-nums ml-2 whitespace-nowrap">
            最近采集 {scannedAt}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? '切换至浅色模式' : '切换至深色模式'}
          className="p-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1C2230] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onRescan}
          disabled={isScanning}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] dark:hover:bg-[#3BB5F5] text-white dark:text-[#0B1220] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
          <span>{isScanning ? '正在扫描...' : '重新扫描本机'}</span>
        </button>
      </div>
    </header>
  );
};
