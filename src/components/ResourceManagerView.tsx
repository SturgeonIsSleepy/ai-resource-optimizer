import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  FolderInput,
  PowerOff,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActionType,
  AiResourceItem,
  AppliedAction,
  ResourceCategory,
  ResourceFilterState,
  SortField,
} from '../types/aiResource';
import { CATEGORY_META, filterAndSortResources, formatGB } from '../utils/analyzer';

interface ResourceManagerViewProps {
  resources: AiResourceItem[];
  appliedActions: AppliedAction[];
  filter: ResourceFilterState;
  onChangeFilter: (next: ResourceFilterState) => void;
  onExecuteAction: (item: AiResourceItem, actionType: ActionType) => void;
  onUndoResourceActions: (resourceId: string) => void;
  onBatchAction: (items: AiResourceItem[], actionType: ActionType) => void;
}

const CATEGORY_TABS: { id: ResourceCategory | 'all'; label: string }[] = [
  { id: 'all', label: '全部资源' },
  { id: 'harnesses', label: '多 Harness' },
  { id: 'ai_projects', label: 'AI 项目目录' },
  { id: 'models', label: '模型权重' },
  { id: 'processes', label: '运行进程' },
  { id: 'dev_cache', label: '开发缓存' },
  { id: 'system_ai', label: '系统 AI' },
  { id: 'desktop_apps', label: '桌面应用' },
];

const STATUS_TEXT: Record<AiResourceItem['status'], { label: string; className: string }> = {
  running: { label: '运行中', className: 'text-[#0D9488] dark:text-[#2DD4BF]' },
  startup: { label: '开机自启', className: 'text-[#D97706] dark:text-[#FBBF24]' },
  idle: { label: '静默占用', className: 'text-slate-600 dark:text-slate-400' },
  stopped: { label: '已停止', className: 'text-[#16A34A] dark:text-[#4ADE80]' },
  cleaned: { label: '已清理', className: 'text-[#16A34A] dark:text-[#4ADE80]' },
  migrated: { label: '已迁移至数据盘', className: 'text-[#0067C0] dark:text-[#4CC2FF]' },
  disabled: { label: '已禁用自启', className: 'text-[#16A34A] dark:text-[#4ADE80]' },
};

export const ResourceManagerView: React.FC<ResourceManagerViewProps> = ({
  resources,
  appliedActions,
  filter,
  onChangeFilter,
  onExecuteAction,
  onUndoResourceActions,
  onBatchAction,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [inspectId, setInspectId] = useState<string | null>(null);

  const visibleItems = useMemo(
    () => filterAndSortResources(resources, filter),
    [resources, filter]
  );

  const availableHarnesses = useMemo(() => {
    const set = new Set<string>();
    for (const r of resources) {
      if (r.harnessName) set.add(r.harnessName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [resources]);

  const appliedMap = useMemo(() => {
    const map = new Map<string, AppliedAction[]>();
    for (const a of appliedActions) {
      const list = map.get(a.resourceId) ?? [];
      list.push(a);
      map.set(a.resourceId, list);
    }
    return map;
  }, [appliedActions]);

  const inspectedItem = useMemo(
    () => resources.find((r) => r.id === inspectId) ?? null,
    [resources, inspectId]
  );

  const selectedItems = useMemo(
    () => visibleItems.filter((item) => selectedIds.includes(item.id)),
    [visibleItems, selectedIds]
  );

  const allVisibleSelected =
    visibleItems.length > 0 && visibleItems.every((i) => selectedIds.includes(i.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleItems.map((i) => i.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const renderInlineActions = (item: AiResourceItem) => {
    const hasActions = (appliedMap.get(item.id)?.length ?? 0) > 0;
    if (hasActions) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onUndoResourceActions(item.id);
          }}
          aria-label={`撤销对 ${item.name} 的操作`}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          <span>撤销</span>
        </button>
      );
    }

    if (item.status === 'running') {
      return (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExecuteAction(item, 'stop_process');
            }}
            aria-label={`结束进程 ${item.name}`}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-[#DC2626] dark:text-[#F87171] border border-[#DC2626]/30 hover:bg-[#DC2626]/10 whitespace-nowrap"
          >
            <Square className="w-3 h-3" />
            <span>结束进程</span>
          </button>
        </div>
      );
    }

    if (item.status === 'startup') {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExecuteAction(item, 'disable_startup');
          }}
          aria-label={`禁用自启 ${item.name}`}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-[#D97706] dark:text-[#FBBF24] border border-[#D97706]/35 hover:bg-[#D97706]/10 whitespace-nowrap"
        >
          <PowerOff className="w-3 h-3" />
          <span>禁用自启</span>
        </button>
      );
    }

    return (
      <div className="flex items-center justify-end gap-1.5">
        {item.drive === 'C' && (item.category === 'models' || item.category === 'ai_projects') && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExecuteAction(item, 'migrate_drive');
            }}
            aria-label={`迁移 ${item.name} 至数据盘`}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 hover:bg-[#0067C0]/10 whitespace-nowrap"
          >
            <FolderInput className="w-3 h-3" />
            <span>迁移</span>
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExecuteAction(item, 'clean_files');
          }}
          aria-label={`清理释放 ${item.name}`}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:border-[#DC2626] hover:text-[#DC2626] dark:hover:text-[#F87171] whitespace-nowrap"
        >
          <Trash2 className="w-3 h-3" />
          <span>清理释放</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Filter & Search Toolbar */}
      <div className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0E1117] rounded-md overflow-x-auto max-w-full"
            role="tablist"
            aria-label="资源分类筛选"
          >
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter.category === tab.id}
                onClick={() => onChangeFilter({ ...filter, category: tab.id })}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  filter.category === tab.id
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="resource-search" className="sr-only">
                搜索 AI 资源名称或路径
              </label>
              <input
                id="resource-search"
                type="search"
                value={filter.search}
                onChange={(e) => onChangeFilter({ ...filter, search: e.target.value })}
                placeholder="搜索模型、进程名或路径..."
                className="w-56 sm:w-64 pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0067C0] dark:focus:border-[#4CC2FF]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={filter.onlyActiveOrStartup}
                onChange={(e) =>
                  onChangeFilter({ ...filter, onlyActiveOrStartup: e.target.checked })
                }
                className="rounded border-slate-300 dark:border-slate-600 accent-[#0067C0]"
              />
              <span>仅看活跃/自启</span>
            </label>

            <div className="flex items-center gap-1.5">
              <label htmlFor="harness-filter" className="sr-only">
                按 Harness 筛选
              </label>
              <select
                id="harness-filter"
                value={filter.harness}
                onChange={(e) =>
                  onChangeFilter({ ...filter, harness: e.target.value })
                }
                className="text-xs py-1.5 px-2.5 rounded-md bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#0067C0]"
              >
                <option value="all">全部 Harness ({availableHarnesses.length})</option>
                {availableHarnesses.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <ArrowDownUp className="w-3.5 h-3.5 text-slate-400" />
              <label htmlFor="resource-sort" className="sr-only">
                排序方式
              </label>
              <select
                id="resource-sort"
                value={filter.sortBy}
                onChange={(e) =>
                  onChangeFilter({ ...filter, sortBy: e.target.value as SortField })
                }
                className="text-xs py-1.5 px-2.5 rounded-md bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#0067C0]"
              >
                <option value="diskGB">按磁盘占用排序</option>
                <option value="vramGB">按显存占用排序</option>
                <option value="ramGB">按内存占用排序</option>
                <option value="lastUsedDaysAgo">按闲置天数排序</option>
              </select>
            </div>
          </div>
        </div>

        {/* Batch selection action bar */}
        {selectedItems.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-700 dark:text-slate-300 font-mono tabular-nums">
              已勾选 {selectedItems.length} 项 · 合计磁盘{' '}
              {formatGB(selectedItems.reduce((s, i) => s + i.diskGB, 0))} · 显存{' '}
              {formatGB(selectedItems.reduce((s, i) => s + i.vramGB, 0))}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onBatchAction(selectedItems, 'clean_files');
                  setSelectedIds([]);
                }}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#0067C0] hover:bg-[#005A9E] text-white whitespace-nowrap"
              >
                批量清理选中项
              </button>
              <button
                type="button"
                onClick={() => {
                  onBatchAction(selectedItems, 'migrate_drive');
                  setSelectedIds([]);
                }}
                className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                批量迁移至数据盘
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                取消选择
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main High-Density Data Table + Optional Right Detail Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div
          className={`${
            inspectedItem ? 'xl:col-span-8' : 'xl:col-span-12'
          } bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden`}
        >
          {visibleItems.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                未找到匹配的 AI 资源记录
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                尝试清空搜索关键词或切换回“全部资源”分类。
              </p>
              <button
                type="button"
                onClick={() =>
                  onChangeFilter({
                    category: 'all',
                    harness: 'all',
                    search: '',
                    onlyActiveOrStartup: false,
                    sortBy: 'diskGB',
                    sortDir: 'desc',
                  })
                }
                className="px-4 py-2 rounded-md text-xs font-medium bg-[#0067C0] text-white hover:bg-[#005A9E]"
              >
                重置筛选条件
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-4 pr-2 w-9">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        aria-label="全选当前列表资源"
                        className="rounded border-slate-300 dark:border-slate-600 accent-[#0067C0]"
                      />
                    </th>
                    <th className="py-2.5 px-3">资源名称与路径</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">状态</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">磁盘</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">显存</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">内存</th>
                    <th className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">快速操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {visibleItems.map((item) => {
                    const isSelected = selectedIds.includes(item.id);
                    const isInspected = inspectId === item.id;
                    const statusMeta = STATUS_TEXT[item.status];
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setInspectId(item.id)}
                        className={`cursor-pointer transition-colors ${
                          isInspected
                            ? 'bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td
                          className="py-3 pl-4 pr-2 align-middle"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(item.id)}
                            aria-label={`选择 ${item.name}`}
                            className="rounded border-slate-300 dark:border-slate-600 accent-[#0067C0]"
                          />
                        </td>
                        <td className="py-3 px-3 max-w-[300px]">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.name}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                            <span>{CATEGORY_META[item.category].shortLabel}</span>
                            {item.harnessName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#0067C0] dark:text-[#4CC2FF]">
                                  {item.harnessName}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{item.drive}: 盘</span>
                            {item.duplicateOf && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#D97706] dark:text-[#FBBF24] font-medium">
                                  疑似重复副本
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`font-medium ${statusMeta.className}`}>
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatGB(item.diskGB)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.vramGB > 0 ? formatGB(item.vramGB) : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.ramGB > 0 ? formatGB(item.ramGB) : '—'}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                          {renderInlineActions(item)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Detail Inspector Side Panel */}
        {inspectedItem && (
          <aside
            aria-label="资源详情检查器"
            className="xl:col-span-4 bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {inspectedItem.provider} · {CATEGORY_META[inspectedItem.category].label}
                </div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {inspectedItem.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectId(null)}
                aria-label="关闭资源详情面板"
                className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {inspectedItem.description}
            </p>

            <dl className="grid grid-cols-2 gap-3 text-xs py-3 border-y border-slate-100 dark:border-slate-800">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">磁盘占用</dt>
                <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {formatGB(inspectedItem.diskGB)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">可安全释放</dt>
                <dd className="mt-0.5 font-mono tabular-nums font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                  {formatGB(inspectedItem.reclaimableGB)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">显存 / 内存</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatGB(inspectedItem.vramGB)} / {formatGB(inspectedItem.ramGB)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">闲置天数</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {inspectedItem.lastUsedDaysAgo === 0
                    ? '今日活跃'
                    : `${inspectedItem.lastUsedDaysAgo} 天未访问`}
                </dd>
              </div>
            </dl>

            {inspectedItem.projectSubBreakdown && inspectedItem.projectSubBreakdown.length > 0 && (
              <div className="space-y-2 text-xs pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="font-medium text-slate-700 dark:text-slate-300">
                  子目录 / Harness 存储构成拆解
                </div>
                <div className="space-y-2">
                  {inspectedItem.projectSubBreakdown.map((sub) => {
                    const maxSub = Math.max(
                      0.1,
                      ...inspectedItem.projectSubBreakdown!.map((x) => x.sizeGB)
                    );
                    const pct = Math.max(6, Math.round((sub.sizeGB / maxSub) * 100));
                    return (
                      <div key={sub.label} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            {sub.label}
                          </span>
                          <span className="font-mono tabular-nums shrink-0 text-slate-900 dark:text-slate-100">
                            {formatGB(sub.sizeGB)}
                            {sub.reclaimable && (
                              <span className="ml-1.5 text-[#0067C0] dark:text-[#4CC2FF]">
                                可清理
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden">
                          <div
                            className={`h-full ${
                              sub.reclaimable
                                ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                                : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400 mb-1">Windows 11 文件路径</div>
                <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                  {inspectedItem.path}
                </div>
              </div>
              {inspectedItem.commandLine && (
                <div>
                  <div className="text-slate-500 dark:text-slate-400 mb-1">
                    进程命令行 (PID {inspectedItem.pid ?? '—'})
                  </div>
                  <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all">
                    {inspectedItem.commandLine}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2 flex flex-wrap gap-2">
              {renderInlineActions(inspectedItem)}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
