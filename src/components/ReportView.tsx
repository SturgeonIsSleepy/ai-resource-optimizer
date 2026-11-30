import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2, FileText, Printer } from 'lucide-react';
import {
  AppliedAction,
  OptimizationConfig,
  SystemSnapshot,
  SystemSummary,
} from '../types/aiResource';
import {
  buildHtmlReport,
  buildMarkdownReport,
  formatGB,
  generatePowerShellScript,
} from '../utils/analyzer';
import { copyToClipboard, downloadTextFile } from '../utils/download';

interface ReportViewProps {
  snapshot: SystemSnapshot;
  summary: SystemSummary;
  appliedActions: AppliedAction[];
  config: OptimizationConfig;
}

export const ReportView: React.FC<ReportViewProps> = ({
  snapshot,
  summary,
  appliedActions,
  config,
}) => {
  const [copiedPs, setCopiedPs] = useState(false);

  const psScript = generatePowerShellScript(appliedActions, config);

  const comparisons = [
    {
      label: 'AI 总磁盘占用',
      before: summary.initialDiskGB,
      after: summary.currentDiskGB,
      saved: summary.reclaimedDiskGB,
      unitMax: Math.max(1, summary.initialDiskGB),
    },
    {
      label: `${snapshot.hardware.systemDriveLetter}: 盘 AI 占用`,
      before: summary.initialCDriveAiGB,
      after: summary.currentCDriveAiGB,
      saved: summary.reclaimedCDriveGB,
      unitMax: Math.max(1, summary.initialCDriveAiGB),
    },
    {
      label: 'GPU 显存 (VRAM)',
      before: summary.initialVramGB,
      after: summary.currentVramGB,
      saved: summary.reclaimedVramGB,
      unitMax: Math.max(1, snapshot.hardware.totalVramGB),
    },
    {
      label: '系统内存 (RAM)',
      before: summary.initialRamGB,
      after: summary.currentRamGB,
      saved: summary.reclaimedRamGB,
      unitMax: Math.max(1, snapshot.hardware.totalRamGB),
    },
  ];

  const handleExportHtml = () => {
    const html = buildHtmlReport(snapshot, summary, appliedActions, config);
    downloadTextFile(`WinAI-Report-${snapshot.hardware.hostname}.html`, html, 'text/html;charset=utf-8');
  };

  const handleExportMarkdown = () => {
    const md = buildMarkdownReport(snapshot, summary, appliedActions, config);
    downloadTextFile(`WinAI-Report-${snapshot.hardware.hostname}.md`, md, 'text/markdown;charset=utf-8');
  };

  const handleExportJson = () => {
    downloadTextFile(
      `WinAI-Snapshot-${snapshot.hardware.hostname}.json`,
      JSON.stringify({ snapshot, summary, appliedActions, config }, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const handleDownloadPs = () => {
    downloadTextFile('WinAI-Apply.ps1', psScript);
  };

  const handleCopyPs = async () => {
    const ok = await copyToClipboard(psScript);
    if (ok) {
      setCopiedPs(true);
      setTimeout(() => setCopiedPs(false), 1800);
    }
  };

  return (
    <div className="space-y-6">
      {/* Report Action Header */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Windows 11 AI 资源占用可视化诊断报告
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums truncate">
            {snapshot.hardware.hostname} · {snapshot.hardware.osVersion} · {snapshot.hardware.scannedAt}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={handleExportHtml}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] dark:hover:bg-[#3BB5F5] text-white dark:text-[#0B1220] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出 HTML</span>
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Markdown</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>打印 / PDF</span>
          </button>
        </div>
      </section>

      {/* Before vs After Optimization Comparison Chart */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              优化前后资源对比视图
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              对比扫描基线与已排队清理/迁移/停止操作后的预计资源释放收益
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
              <span>优化前基线</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0067C0] dark:bg-[#4CC2FF]" aria-hidden="true" />
              <span>优化后当前值</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {comparisons.map((row) => {
            const beforePct = Math.min(100, Math.round((row.before / row.unitMax) * 100));
            const afterPct = Math.min(100, Math.round((row.after / row.unitMax) * 100));
            return (
              <div key={row.label} className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {row.label}
                  </span>
                  <span className="font-mono tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">
                      {formatGB(row.before)}
                    </span>
                    <span className="mx-1.5 text-slate-400">→</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatGB(row.after)}
                    </span>
                    {row.saved > 0 && (
                      <span className="ml-2 text-[#16A34A] dark:text-[#4ADE80] font-medium">
                        (-{formatGB(row.saved)})
                      </span>
                    )}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden">
                    <div
                      className="h-full bg-slate-300 dark:bg-slate-600 transition-all duration-300"
                      style={{ width: `${beforePct}%` }}
                    />
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-xs overflow-hidden">
                    <div
                      className="h-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all duration-300"
                      style={{ width: `${afterPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Category Breakdown Table */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            按 AI 资源类别汇总明细
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-6 font-medium">资源类别</th>
                <th className="py-2.5 px-4 text-right font-medium">检测项数</th>
                <th className="py-2.5 px-4 text-right font-medium">当前磁盘</th>
                <th className="py-2.5 px-4 text-right font-medium">当前显存</th>
                <th className="py-2.5 px-4 text-right font-medium">当前内存</th>
                <th className="py-2.5 px-6 text-right font-medium">仍可释放空间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {summary.byCategory.map((cat) => (
                <tr key={cat.category}>
                  <td className="py-3 px-6 font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: cat.color }}
                      aria-hidden="true"
                    />
                    <span>{cat.label}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {cat.itemCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatGB(cat.diskGB)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatGB(cat.vramGB)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatGB(cat.ramGB)}
                  </td>
                  <td className="py-3 px-6 text-right font-mono tabular-nums font-medium text-[#0067C0] dark:text-[#4CC2FF]">
                    {formatGB(cat.reclaimableGB)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Multi-Harness & AI Project Workspace Breakdown Table */}
      {summary.byHarness.length > 0 && (
        <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              多 Harness 与 AI 项目工作区占用汇总
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-6 font-medium">Harness / 工作区</th>
                  <th className="py-2.5 px-4 text-right font-medium">检测项数</th>
                  <th className="py-2.5 px-4 text-right font-medium">当前磁盘</th>
                  <th className="py-2.5 px-4 text-right font-medium">当前显存</th>
                  <th className="py-2.5 px-4 text-right font-medium">当前内存</th>
                  <th className="py-2.5 px-6 text-right font-medium">可释放空间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.byHarness.map((h) => (
                  <tr key={h.harnessName}>
                    <td className="py-3 px-6 font-medium text-slate-900 dark:text-slate-100">
                      {h.harnessName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {h.itemCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatGB(h.diskGB)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatGB(h.vramGB)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatGB(h.ramGB)}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums font-medium text-[#0067C0] dark:text-[#4CC2FF]">
                      {formatGB(h.reclaimableGB)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Executable PowerShell Script Section */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              可执行 Windows 11 PowerShell 管理脚本 (WinAI-Apply.ps1)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              包含已排队的 {appliedActions.length} 条资源处置命令及系统级 AI 环境变量 / .wslconfig 配置
            </p>
          </div>
          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={handleCopyPs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedPs ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPs ? '已复制脚本' : '复制脚本'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#0067C0] hover:bg-[#005A9E] text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下载 WinAI-Apply.ps1</span>
            </button>
          </div>
        </div>

        <pre className="p-4 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-80">
          {psScript}
        </pre>
      </section>
    </div>
  );
};
