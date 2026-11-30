import React, { useState } from 'react';
import { ArrowRight, HardDrive, Cpu, MemoryStick, Trash2 } from 'lucide-react';
import {
  AiResourceItem,
  HardwareProfile,
  NavSection,
  ResourceCategory,
  SystemSummary,
} from '../types/aiResource';
import { CATEGORY_META, formatGB } from '../utils/analyzer';

interface OverviewViewProps {
  hardware: HardwareProfile;
  summary: SystemSummary;
  resources: AiResourceItem[];
  targetMigrationDrive: string;
  onNavigate: (
    section: NavSection,
    categoryFilter?: ResourceCategory | 'all',
    harnessFilter?: string | 'all'
  ) => void;
  onQuickAction: (item: AiResourceItem) => void;
}

type ChartMetric = 'diskGB' | 'vramGB' | 'ramGB';

export const OverviewView: React.FC<OverviewViewProps> = ({
  hardware,
  summary,
  resources,
  targetMigrationDrive,
  onNavigate,
  onQuickAction,
}) => {
  const [chartMetric, setChartMetric] = useState<ChartMetric>('diskGB');
  const [hoveredCategory, setHoveredCategory] = useState<ResourceCategory | null>(null);

  const vramPercent = Math.min(100, Math.round((summary.currentVramGB / Math.max(1, hardware.totalVramGB)) * 100));
  const ramPercent = Math.min(100, Math.round((summary.currentRamGB / Math.max(1, hardware.totalRamGB)) * 100));
  const cDriveAiPercent = Math.min(
    100,
    Math.round((summary.currentCDriveAiGB / Math.max(1, hardware.systemDriveTotalGB)) * 100)
  );
  const cDriveTotalUsedAfter = Math.max(
    0,
    hardware.systemDriveUsedGB - summary.reclaimedCDriveGB
  );
  const cDriveUsagePercent = Math.min(
    100,
    Math.round((cDriveTotalUsedAfter / Math.max(1, hardware.systemDriveTotalGB)) * 100)
  );

  // Compute donut segments for active metric
  const metricValues = summary.byCategory.map((c) => ({
    ...c,
    value: c[chartMetric],
  }));
  const metricTotal = metricValues.reduce((s, c) => s + c.value, 0);

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  const donutSegments = metricValues
    .filter((m) => m.value > 0)
    .map((m) => {
      const fraction = metricTotal > 0 ? m.value / metricTotal : 0;
      const strokeLength = fraction * circumference;
      const seg = {
        ...m,
        fraction,
        dashArray: `${Math.max(0, strokeLength - 2)} ${circumference}`,
        dashOffset: -runningOffset,
      };
      runningOffset += strokeLength;
      return seg;
    });

  // Top 6 consumers sorted by combined resource weight or selected metric
  const topConsumers = [...resources]
    .sort((a, b) => {
      const scoreA = a.diskGB + a.vramGB * 6 + a.ramGB * 3;
      const scoreB = b.diskGB + b.vramGB * 6 + b.ramGB * 3;
      return scoreB - scoreA;
    })
    .slice(0, 6);

  const maxDisk = Math.max(1, ...topConsumers.map((r) => r.diskGB));

  const activeCategoryObj = hoveredCategory
    ? metricValues.find((m) => m.category === hoveredCategory)
    : null;

  return (
    <div className="space-y-6">
      {/* Row 1: 4-Column Flat KPI Strip */}
      <section aria-label="核心资源指标" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>AI 总磁盘占用</span>
            <HardDrive className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatGB(summary.currentDiskGB)}
            </span>
            {summary.reclaimedDiskGB > 0 && (
              <span className="text-xs font-mono tabular-nums font-medium text-[#16A34A] dark:text-[#4ADE80]">
                已释放 {formatGB(summary.reclaimedDiskGB)}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {hardware.systemDriveLetter}: 盘 {formatGB(summary.currentCDriveAiGB)} ({cDriveAiPercent}%) · 项目目录 {formatGB(summary.aiProjectDiskGB)}
          </p>
        </div>

        <div className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>GPU 显存实时占用</span>
            <Cpu className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatGB(summary.currentVramGB)}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              / {hardware.totalVramGB} GB
            </span>
          </div>
          <p className="mt-2 text-xs font-medium">
            {vramPercent >= 75 ? (
              <span className="text-[#DC2626] dark:text-[#F87171]">高负载 ({vramPercent}%) · 存在显存争抢</span>
            ) : vramPercent >= 40 ? (
              <span className="text-[#D97706] dark:text-[#FBBF24]">中负载 ({vramPercent}%) · {summary.runningProcessCount} 个活跃进程</span>
            ) : (
              <span className="text-[#16A34A] dark:text-[#4ADE80]">负载充裕 ({vramPercent}%) · 运行正常</span>
            )}
          </p>
        </div>

        <div className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>系统内存占用 (RAM)</span>
            <MemoryStick className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatGB(summary.currentRamGB)}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              / {hardware.totalRamGB} GB
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            AI 占用率 {ramPercent}% · 开机自启 {summary.startupEnabledCount} 项
          </p>
        </div>

        <div className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>可安全释放冗余空间</span>
            <Trash2 className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#0067C0] dark:text-[#4CC2FF]">
              {formatGB(summary.reclaimableDiskGB)}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              {summary.duplicateModelCount > 0
                ? `含 ${summary.duplicateModelCount} 组重复模型副本`
                : '无重复模型副本'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('optimize')}
              className="text-[#0067C0] dark:text-[#4CC2FF] hover:underline font-medium whitespace-nowrap"
            >
              前往优化
            </button>
          </div>
        </div>
      </section>

      {/* Row 2: Main Visualizations (Donut Distribution + Hardware Pressure) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Category Distribution Interactive Donut */}
        <div className="xl:col-span-7 bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                AI 资源分类构成分析
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                点击任意分类条目直接筛选并管理对应资源
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0E1117] rounded-md" role="tablist" aria-label="图表维度切换">
              {(
                [
                  { id: 'diskGB', label: '磁盘' },
                  { id: 'vramGB', label: '显存' },
                  { id: 'ramGB', label: '内存' },
                ] as { id: ChartMetric; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={chartMetric === tab.id}
                  onClick={() => setChartMetric(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    chartMetric === tab.id
                      ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center pt-5">
            <div className="md:col-span-5 flex justify-center">
              <div className="relative w-44 h-44">
                <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90" role="img" aria-label="AI资源分类占比环形图">
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    className="text-slate-100 dark:text-slate-800"
                    strokeWidth="18"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.category}
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={hoveredCategory === seg.category ? '21' : '18'}
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      className="transition-all duration-200 cursor-pointer"
                      onMouseEnter={() => setHoveredCategory(seg.category)}
                      onMouseLeave={() => setHoveredCategory(null)}
                      onClick={() => onNavigate('manager', seg.category)}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                    {activeCategoryObj ? CATEGORY_META[activeCategoryObj.category].shortLabel : '当前总计'}
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatGB(activeCategoryObj ? activeCategoryObj.value : metricTotal)}
                  </span>
                </div>
              </div>
            </div>

            <div className="md:col-span-7 divide-y divide-slate-100 dark:divide-slate-800">
              {metricValues.map((cat) => {
                const pct = metricTotal > 0 ? Math.round((cat.value / metricTotal) * 100) : 0;
                return (
                  <button
                    key={cat.category}
                    type="button"
                    onMouseEnter={() => setHoveredCategory(cat.category)}
                    onMouseLeave={() => setHoveredCategory(null)}
                    onClick={() => onNavigate('manager', cat.category)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 px-2 -mx-2 rounded transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                        {cat.label}
                      </span>
                      <span className="text-xs text-slate-400 dark:text-slate-500 font-mono tabular-nums shrink-0">
                        {cat.itemCount} 项
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatGB(cat.value)}
                      </span>
                      <span className="w-9 text-right text-slate-500 dark:text-slate-400">
                        {pct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Hardware Resource Pressure Panel */}
        <div className="xl:col-span-5 bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-col justify-between">
          <div>
            <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Windows 11 硬件资源水位
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {hardware.osVersion}
              </p>
            </div>

            <div className="mt-5 space-y-4">
              {/* C Drive Pressure */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    系统盘 ({hardware.systemDriveLetter}:) 总容量与 AI 占比
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {cDriveTotalUsedAfter.toFixed(0)} / {hardware.systemDriveTotalGB} GB ({cDriveUsagePercent}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-xs bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div
                    className="h-full bg-slate-400 dark:bg-slate-600 transition-all duration-300"
                    style={{ width: `${Math.max(0, cDriveUsagePercent - cDriveAiPercent)}%` }}
                    title="非 AI 系统与软件占用"
                  />
                  <div
                    className="h-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all duration-300"
                    style={{ width: `${cDriveAiPercent}%` }}
                    title="AI 模型与缓存占用"
                  />
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>蓝色段为 AI 模型/缓存 ({formatGB(summary.currentCDriveAiGB)})</span>
                  <span>{hardware.dataDriveLetter}: 盘可用 {hardware.dataDriveFreeGB} GB</span>
                </div>
              </div>

              {/* GPU VRAM */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    GPU 显存负载 (VRAM)
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {formatGB(summary.currentVramGB)} / {hardware.totalVramGB} GB ({vramPercent}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-xs bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      vramPercent >= 75
                        ? 'bg-[#DC2626]'
                        : vramPercent >= 45
                        ? 'bg-[#D97706]'
                        : 'bg-[#0D9488]'
                    }`}
                    style={{ width: `${vramPercent}%` }}
                  />
                </div>
              </div>

              {/* System RAM */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    AI 相关物理内存占用 (RAM)
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {formatGB(summary.currentRamGB)} / {hardware.totalRamGB} GB ({ramPercent}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-xs bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-[#4F46E5] dark:bg-[#818CF8] transition-all duration-300"
                    style={{ width: `${ramPercent}%` }}
                  />
                </div>
              </div>

              {/* CPU & NPU */}
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">AI 进程 CPU 合计</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                    {summary.currentCpuPercent.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">NPU 引擎占用</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                    {summary.currentNpuPercent.toFixed(0)}%
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              数据源：{hardware.sourceLabel}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('scanner')}
              className="text-[#0067C0] dark:text-[#4CC2FF] hover:underline font-medium whitespace-nowrap"
            >
              导入本机实时快照
            </button>
          </div>
        </div>
      </section>

      {/* Row 2.5: Multi-Harness & AI Project Workspace Storage Breakdown */}
      {summary.byHarness.length > 0 && (
        <section
          aria-label="多 Harness 与 AI 项目工作区占用"
          className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                多 Harness 与 AI 项目工作区存储分布
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                已识别 {summary.harnessCount} 个独立 AI Harness / 项目工作区，点击任一条目可进入资源管理按 Harness 筛选清理
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('manager', 'harnesses', 'all')}
                className="text-[#0067C0] dark:text-[#4CC2FF] hover:underline font-medium whitespace-nowrap"
              >
                查看全部 Harness
              </button>
              <button
                type="button"
                onClick={() => onNavigate('manager', 'ai_projects', 'all')}
                className="text-[#0067C0] dark:text-[#4CC2FF] hover:underline font-medium whitespace-nowrap"
              >
                查看 AI 项目目录
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {(() => {
              const maxHarnessDisk = Math.max(1, ...summary.byHarness.map((h) => h.diskGB));
              return summary.byHarness.map((h) => {
                const widthPct = Math.max(5, Math.round((h.diskGB / maxHarnessDisk) * 100));
                return (
                  <button
                    key={h.harnessName}
                    type="button"
                    onClick={() => onNavigate('manager', 'all', h.harnessName)}
                    className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 hover:border-[#0067C0] dark:hover:border-[#4CC2FF] text-left transition-colors bg-slate-50/40 dark:bg-[#121620]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {h.harnessName}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                        {formatGB(h.diskGB)}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full bg-slate-200/70 dark:bg-slate-800 rounded-xs overflow-hidden">
                      <div
                        className="h-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>
                        {h.itemCount} 项{h.vramGB > 0 ? ` · VRAM ${formatGB(h.vramGB)}` : ''}
                      </span>
                      <span className="text-[#0067C0] dark:text-[#4CC2FF]">
                        可清理 {formatGB(h.reclaimableGB)}
                      </span>
                    </div>
                  </button>
                );
              });
            })()}
          </div>
        </section>
      )}

      {/* Row 3: Top Resource Consumers with Inline Quick Actions */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              高占用 AI 资源排行与快速处置
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              按磁盘体积、显存与内存综合权重排序，可直接触发一键管理操作
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('manager', 'all')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline whitespace-nowrap shrink-0"
          >
            <span>管理全部 {resources.length} 项资源</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {topConsumers.map((item) => {
            const barWidth = Math.max(4, Math.round((item.diskGB / maxDisk) * 100));
            const isHandled =
              item.status === 'stopped' ||
              item.status === 'cleaned' ||
              item.status === 'migrated' ||
              item.status === 'disabled';

            const actionLabel =
              item.recommendedAction === 'stop_process'
                ? '结束进程'
                : item.recommendedAction === 'migrate_drive'
                ? `迁移至 ${targetMigrationDrive} 盘`
                : item.recommendedAction === 'disable_startup'
                ? '禁用自启'
                : item.recommendedAction === 'low_priority'
                ? '限制内存'
                : '清理释放';

            return (
              <div
                key={item.id}
                className="px-6 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.name}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{CATEGORY_META[item.category].shortLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono truncate max-w-md">{item.path}</span>
                  </div>
                </div>

                <div className="flex items-center gap-5 shrink-0">
                  <div className="hidden sm:block w-28">
                    <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden">
                      <div
                        className="h-full transition-all duration-300"
                        style={{
                          width: `${barWidth}%`,
                          backgroundColor: CATEGORY_META[item.category].color,
                        }}
                      />
                    </div>
                  </div>

                  <div className="w-44 text-right font-mono tabular-nums text-xs space-y-0.5">
                    <div className="text-slate-900 dark:text-slate-100 font-semibold">
                      磁盘 {formatGB(item.diskGB)}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      VRAM {formatGB(item.vramGB)} · RAM {formatGB(item.ramGB)}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isHandled}
                    onClick={() => onQuickAction(item)}
                    aria-label={`${actionLabel} ${item.name}`}
                    className={`w-24 py-1.5 px-2.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      isHandled
                        ? 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900 cursor-default'
                        : 'border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 bg-white dark:bg-[#1C2230] hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:border-[#4CC2FF] dark:hover:text-[#4CC2FF]'
                    }`}
                  >
                    {isHandled ? '已处理' : actionLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
