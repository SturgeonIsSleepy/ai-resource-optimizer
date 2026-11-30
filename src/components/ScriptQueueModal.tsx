import React, { useState } from 'react';
import { Check, Copy, Download, RotateCcw, Terminal, Trash2, X } from 'lucide-react';
import { AppliedAction, OptimizationConfig } from '../types/aiResource';
import { formatGB, generatePowerShellScript } from '../utils/analyzer';
import { copyToClipboard, downloadTextFile } from '../utils/download';

interface ScriptQueueModalProps {
  open: boolean;
  actions: AppliedAction[];
  config: OptimizationConfig;
  onClose: () => void;
  onRemoveAction: (actionId: string) => void;
  onClearAll: () => void;
}

export const ScriptQueueModal: React.FC<ScriptQueueModalProps> = ({
  open,
  actions,
  config,
  onClose,
  onRemoveAction,
  onClearAll,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const fullScript = generatePowerShellScript(actions, config);

  const handleCopy = async () => {
    const ok = await copyToClipboard(fullScript);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="script-queue-title"
    >
      <div className="w-full max-w-3xl max-h-[86vh] flex flex-col bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h2
              id="script-queue-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Windows 11 PowerShell 管理操作队列 ({actions.length} 项)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭执行队列窗口"
            className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {actions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              当前暂无单条资源清理或停止操作。您可以在「资源管理」或「优化方案」中添加任务，下方脚本已自动包含系统级环境变量与 .wslconfig 优化策略。
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  已排队任务清单
                </span>
                <button
                  type="button"
                  onClick={onClearAll}
                  className="inline-flex items-center gap-1 text-[#DC2626] dark:text-[#F87171] hover:underline"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>清空全部</span>
                </button>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-100 dark:divide-slate-800">
                {actions.map((act) => (
                  <div
                    key={act.id}
                    className="p-3 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {act.resourceName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                        {act.command}
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-[#0067C0] dark:text-[#4CC2FF]">
                        {act.diskSavedGB > 0 && `释放磁盘 ${formatGB(act.diskSavedGB)} · `}
                        {act.cDriveSavedGB > 0 && `减轻 C 盘 ${formatGB(act.cDriveSavedGB)} · `}
                        {act.vramSavedGB > 0 && `释放显存 ${formatGB(act.vramSavedGB)} · `}
                        {act.ramSavedGB > 0 && `释放内存 ${formatGB(act.ramSavedGB)} · `}
                        添加于 {act.timestamp}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveAction(act.id)}
                      aria-label={`撤销任务 ${act.resourceName}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>撤销</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              完整可执行脚本 (WinAI-Apply.ps1)
            </div>
            <pre className="p-3.5 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-60">
              {fullScript}
            </pre>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#131720] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1C2230] text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '已复制' : '复制脚本'}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile('WinAI-Apply.ps1', fullScript)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-[#0067C0] hover:bg-[#005A9E] text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>下载 WinAI-Apply.ps1</span>
          </button>
        </div>
      </div>
    </div>
  );
};
