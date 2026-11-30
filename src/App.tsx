import { useEffect, useMemo, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import { ResourceManagerView } from './components/ResourceManagerView';
import { OptimizationView } from './components/OptimizationView';
import { ReportView } from './components/ReportView';
import { ScannerView } from './components/ScannerView';
import { ScriptQueueModal } from './components/ScriptQueueModal';
import {
  DEFAULT_OPTIMIZATION_CONFIG,
  PRESET_SNAPSHOTS,
  WORKSTATION_SNAPSHOT,
} from './data/presets';
import {
  ActionType,
  AiResourceItem,
  AppliedAction,
  NavSection,
  OptimizationConfig,
  OptimizationRecommendation,
  ResourceCategory,
  ResourceFilterState,
  SystemSnapshot,
} from './types/aiResource';
import {
  computeSystemSummary,
  createActionForResource,
  generateOptimizations,
  getEffectiveResources,
} from './utils/analyzer';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [snapshot, setSnapshot] = useState<SystemSnapshot>(WORKSTATION_SNAPSHOT);
  const [appliedActions, setAppliedActions] = useState<AppliedAction[]>([]);
  const [config, setConfig] = useState<OptimizationConfig>(DEFAULT_OPTIMIZATION_CONFIG);
  const [isScanning, setIsScanning] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [scriptModalOpen, setScriptModalOpen] = useState(false);

  const [filter, setFilter] = useState<ResourceFilterState>({
    category: 'all',
    harness: 'all',
    search: '',
    onlyActiveOrStartup: false,
    sortBy: 'diskGB',
    sortDir: 'desc',
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const effectiveResources = useMemo(
    () => getEffectiveResources(snapshot.resources, appliedActions),
    [snapshot.resources, appliedActions]
  );

  const summary = useMemo(
    () => computeSystemSummary(snapshot, appliedActions),
    [snapshot, appliedActions]
  );

  const recommendations = useMemo(
    () => generateOptimizations(snapshot, appliedActions, config),
    [snapshot, appliedActions, config]
  );

  const handleNavigate = (
    section: NavSection,
    categoryFilter?: ResourceCategory | 'all',
    harnessFilter?: string | 'all'
  ) => {
    setActiveSection(section);
    if (categoryFilter !== undefined || harnessFilter !== undefined) {
      setFilter((prev) => ({
        ...prev,
        category: categoryFilter ?? 'all',
        harness: harnessFilter ?? 'all',
      }));
    }
  };

  const handleExecuteAction = (item: AiResourceItem, actionType: ActionType) => {
    const original = snapshot.resources.find((r) => r.id === item.id) ?? item;
    const action = createActionForResource(original, actionType, config);
    setAppliedActions((prev) => {
      if (prev.some((a) => a.id === action.id)) return prev;
      return [...prev, action];
    });
  };

  const handleQuickAction = (item: AiResourceItem) => {
    const actionType: ActionType = item.recommendedAction ?? 'clean_files';
    handleExecuteAction(item, actionType);
  };

  const handleUndoResourceActions = (resourceId: string) => {
    setAppliedActions((prev) => prev.filter((a) => a.resourceId !== resourceId));
  };

  const handleBatchAction = (items: AiResourceItem[], actionType: ActionType) => {
    setAppliedActions((prev) => {
      const next = [...prev];
      for (const item of items) {
        const original = snapshot.resources.find((r) => r.id === item.id) ?? item;
        const resolvedAction: ActionType =
          actionType === 'clean_files' && original.status === 'running'
            ? 'stop_process'
            : actionType;
        const act = createActionForResource(original, resolvedAction, config);
        if (!next.some((a) => a.id === act.id)) {
          next.push(act);
        }
      }
      return next;
    });
  };

  const handleApplyRecommendation = (rec: OptimizationRecommendation) => {
    setAppliedActions((prev) => {
      const next = [...prev];
      for (const resId of rec.affectedResourceIds) {
        const original = snapshot.resources.find((r) => r.id === resId);
        if (!original) continue;
        const act = createActionForResource(original, rec.actionType, config);
        if (!next.some((a) => a.id === act.id)) {
          next.push(act);
        }
      }
      return next;
    });
  };

  const handleUndoRecommendation = (rec: OptimizationRecommendation) => {
    const targetIds = new Set(rec.affectedResourceIds.map((id) => `${id}::${rec.actionType}`));
    setAppliedActions((prev) => prev.filter((a) => !targetIds.has(a.id)));
  };

  const handleApplyAllRecommendations = () => {
    setAppliedActions((prev) => {
      const next = [...prev];
      for (const rec of recommendations) {
        if (rec.applied) continue;
        for (const resId of rec.affectedResourceIds) {
          const original = snapshot.resources.find((r) => r.id === resId);
          if (!original) continue;
          const act = createActionForResource(original, rec.actionType, config);
          if (!next.some((a) => a.id === act.id)) {
            next.push(act);
          }
        }
      }
      return next;
    });
  };

  const handleSelectSnapshot = (nextSnapshot: SystemSnapshot) => {
    setSnapshot(nextSnapshot);
    setAppliedActions([]);
    setFilter({
      category: 'all',
      harness: 'all',
      search: '',
      onlyActiveOrStartup: false,
      sortBy: 'diskGB',
      sortDir: 'desc',
    });
  };

  const handleRescan = () => {
    setIsScanning(true);
    setTimeout(() => {
      const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
      setSnapshot((prev) => ({
        ...prev,
        hardware: {
          ...prev.hardware,
          scannedAt: nowStr,
        },
      }));
      setIsScanning(false);
    }, 450);
  };

  return (
    <div className="min-h-screen flex bg-[#F4F5F7] dark:bg-[#0E1117] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        hardware={snapshot.hardware}
        pendingActionsCount={appliedActions.length}
        onOpenScriptQueue={() => setScriptModalOpen(true)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          hostname={snapshot.hardware.hostname}
          scannedAt={snapshot.hardware.scannedAt}
          isScanning={isScanning}
          darkMode={darkMode}
          onRescan={handleRescan}
          onToggleTheme={() => setDarkMode((d) => !d)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {isScanning ? (
            <div className="space-y-4 animate-pulse" aria-label="正在扫描本机 AI 资源">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-lg bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800"
                  />
                ))}
              </div>
              <div className="h-72 rounded-lg bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800" />
            </div>
          ) : (
            <>
              {activeSection === 'overview' && (
                <OverviewView
                  hardware={snapshot.hardware}
                  summary={summary}
                  resources={effectiveResources}
                  targetMigrationDrive={config.targetMigrationDrive}
                  onNavigate={handleNavigate}
                  onQuickAction={handleQuickAction}
                />
              )}

              {activeSection === 'manager' && (
                <ResourceManagerView
                  resources={effectiveResources}
                  appliedActions={appliedActions}
                  filter={filter}
                  onChangeFilter={setFilter}
                  onExecuteAction={handleExecuteAction}
                  onUndoResourceActions={handleUndoResourceActions}
                  onBatchAction={handleBatchAction}
                />
              )}

              {activeSection === 'optimize' && (
                <OptimizationView
                  recommendations={recommendations}
                  config={config}
                  totalRamGB={snapshot.hardware.totalRamGB}
                  onChangeConfig={setConfig}
                  onApplyRecommendation={handleApplyRecommendation}
                  onUndoRecommendation={handleUndoRecommendation}
                  onApplyAll={handleApplyAllRecommendations}
                />
              )}

              {activeSection === 'report' && (
                <ReportView
                  snapshot={snapshot}
                  summary={summary}
                  appliedActions={appliedActions}
                  config={config}
                />
              )}

              {activeSection === 'scanner' && (
                <ScannerView
                  presets={PRESET_SNAPSHOTS}
                  activeSnapshotId={snapshot.id}
                  onSelectSnapshot={handleSelectSnapshot}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ScriptQueueModal
        open={scriptModalOpen}
        actions={appliedActions}
        config={config}
        onClose={() => setScriptModalOpen(false)}
        onRemoveAction={(actionId) =>
          setAppliedActions((prev) => prev.filter((a) => a.id !== actionId))
        }
        onClearAll={() => setAppliedActions([])}
      />
    </div>
  );
}
