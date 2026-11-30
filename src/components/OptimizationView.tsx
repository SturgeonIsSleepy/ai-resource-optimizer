import React, { useState } from 'react';
import { Check, Copy, Download, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  OptimizationConfig,
  OptimizationRecommendation,
} from '../types/aiResource';
import { generatePowerShellScript, generateWslConfigText } from '../utils/analyzer';
import { copyToClipboard, downloadTextFile } from '../utils/download';

interface OptimizationViewProps {
  recommendations: OptimizationRecommendation[];
  config: OptimizationConfig;
  totalRamGB: number;
  onChangeConfig: (next: OptimizationConfig) => void;
  onApplyRecommendation: (rec: OptimizationRecommendation) => void;
  onUndoRecommendation: (rec: OptimizationRecommendation) => void;
  onApplyAll: () => void;
}

const SEVERITY_LABEL: Record<OptimizationRecommendation['severity'], { text: string; className: string }> = {
  high: { text: '高优先级', className: 'text-[#DC2626] dark:text-[#F87171]' },
  medium: { text: '中优先级', className: 'text-[#D97706] dark:text-[#FBBF24]' },
  low: { text: '常规建议', className: 'text-slate-500 dark:text-slate-400' },
};

export const OptimizationView: React.FC<OptimizationViewProps> = ({
  recommendations,
  config,
  totalRamGB,
  onChangeConfig,
  onApplyRecommendation,
  onUndoRecommendation,
  onApplyAll,
}) => {
  const [copiedWsl, setCopiedWsl] = useState(false);

  const pendingCount = recommendations.filter((r) => !r.applied).length;
  const wslPreview = generateWslConfigText(config);

  const handleCopyWsl = async () => {
    const ok = await copyToClipboard(wslPreview);
    if (ok) {
      setCopiedWsl(true);
      setTimeout(() => setCopiedWsl(false), 1800);
    }
  };

  const handleDownloadEnvScript = () => {
    const ps = generatePowerShellScript([], config);
    downloadTextFile('WinAI-Optimize-Config.ps1', ps);
  };

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            自动化瓶颈诊断与一键优化建议
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            共检测到 {recommendations.length} 项可优化项，当前仍有 {pendingCount} 项待应用。所有操作均会同步生成安全的 PowerShell 脚本队列。
          </p>
        </div>

        <button
          type="button"
          disabled={pendingCount === 0}
          onClick={onApplyAll}
          className="px-4 py-2 rounded-md text-xs font-medium bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] dark:hover:bg-[#3BB5F5] text-white dark:text-[#0B1220] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
        >
          {pendingCount === 0 ? '全部优化已加入队列' : `一键应用全部 ${pendingCount} 项优化`}
        </button>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Diagnostic Recommendations List */}
        <section
          aria-label="优化建议列表"
          className="xl:col-span-7 bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800"
        >
          {recommendations.map((rec, idx) => {
            const sev = SEVERITY_LABEL[rec.severity];
            return (
              <div key={rec.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                      0{idx + 1}.
                    </span>
                    <span className={`font-semibold ${sev.className}`}>{sev.text}</span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-[#0067C0] dark:text-[#4CC2FF] font-medium">
                      {rec.impactText}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {rec.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {rec.summary}
                  </p>
                </div>

                <div className="shrink-0 pt-1">
                  {rec.applied ? (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#16A34A] dark:text-[#4ADE80] whitespace-nowrap">
                        <Check className="w-3.5 h-3.5" />
                        <span>已应用</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onUndoRecommendation(rec)}
                        aria-label={`撤销优化 ${rec.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>撤销</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onApplyRecommendation(rec)}
                      aria-label={`应用优化 ${rec.title}`}
                      className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0] hover:text-white dark:hover:bg-[#4CC2FF] dark:hover:text-[#0B1220] transition-colors whitespace-nowrap"
                    >
                      应用此优化
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {/* Right: Windows 11 Resource Config Tuner */}
        <section
          aria-label="Windows 11 AI 系统配置参数调节"
          className="xl:col-span-5 bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-5"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <SlidersHorizontal className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Windows 11 AI 运行时参数配置
            </h3>
          </div>

          <div className="space-y-4 text-xs">
            {/* WSL2 RAM Slider */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="wsl-ram-slider" className="font-medium text-slate-700 dark:text-slate-300">
                  WSL2 最大物理内存上限 (.wslconfig)
                </label>
                <span className="font-mono tabular-nums font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                  {config.wslMaxRamGB} GB / {totalRamGB} GB
                </span>
              </div>
              <input
                id="wsl-ram-slider"
                type="range"
                min={4}
                max={Math.max(8, Math.floor(totalRamGB * 0.75))}
                step={2}
                value={config.wslMaxRamGB}
                onChange={(e) =>
                  onChangeConfig({ ...config, wslMaxRamGB: Number(e.target.value) })
                }
                className="w-full accent-[#0067C0]"
              />
              <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                <span>4 GB (保守)</span>
                <span>推荐 ≤ 35% 总内存</span>
                <span>{Math.max(8, Math.floor(totalRamGB * 0.75))} GB</span>
              </div>
            </div>

            {/* Ollama Keep Alive */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="ollama-keepalive" className="font-medium text-slate-700 dark:text-slate-300">
                  Ollama 空闲自动卸载显存时长
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {config.ollamaKeepAliveMin} 分钟
                </span>
              </div>
              <input
                id="ollama-keepalive"
                type="range"
                min={1}
                max={30}
                step={1}
                value={config.ollamaKeepAliveMin}
                onChange={(e) =>
                  onChangeConfig({ ...config, ollamaKeepAliveMin: Number(e.target.value) })
                }
                className="w-full accent-[#0067C0]"
              />
            </div>

            {/* Target Migration Drive & Concurrent Models */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label htmlFor="target-drive-select" className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  模型迁移目标盘符
                </label>
                <select
                  id="target-drive-select"
                  value={config.targetMigrationDrive}
                  onChange={(e) =>
                    onChangeConfig({ ...config, targetMigrationDrive: e.target.value })
                  }
                  className="w-full py-1.5 px-2.5 rounded-md bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="D">D:\AI_Models</option>
                  <option value="E">E:\AI_Models</option>
                  <option value="F">F:\AI_Models</option>
                </select>
              </div>

              <div>
                <label htmlFor="ollama-max-models" className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  最大常驻并发模型数
                </label>
                <select
                  id="ollama-max-models"
                  value={config.ollamaMaxLoadedModels}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      ollamaMaxLoadedModels: Number(e.target.value),
                    })
                  }
                  className="w-full py-1.5 px-2.5 rounded-md bg-white dark:bg-[#0E1117] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value={1}>1 个 (优先释放显存)</option>
                  <option value={2}>2 个 (多任务均衡)</option>
                  <option value={3}>3 个 (高显存工作站)</option>
                </select>
              </div>
            </div>

            {/* Env Toggles */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.redirectHfHome}
                  onChange={(e) =>
                    onChangeConfig({ ...config, redirectHfHome: e.target.checked })
                  }
                  className="rounded accent-[#0067C0]"
                />
                <span>重定向 HF_HOME 环境变量至 {config.targetMigrationDrive}:\AI_Models\HuggingFace</span>
              </label>

              <label className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.redirectOllamaModels}
                  onChange={(e) =>
                    onChangeConfig({ ...config, redirectOllamaModels: e.target.checked })
                  }
                  className="rounded accent-[#0067C0]"
                />
                <span>重定向 OLLAMA_MODELS 至 {config.targetMigrationDrive}:\AI_Models\Ollama</span>
              </label>

              <label className="flex items-center gap-2.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.disableCopilotStartup}
                  onChange={(e) =>
                    onChangeConfig({ ...config, disableCopilotStartup: e.target.checked })
                  }
                  className="rounded accent-[#0067C0]"
                />
                <span>通过注册表策略禁用 Edge Copilot 后台预加载</span>
              </label>
            </div>
          </div>

          {/* Live .wslconfig Preview */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                实时生成的 .wslconfig 预览
              </span>
              <button
                type="button"
                onClick={handleCopyWsl}
                className="inline-flex items-center gap-1 text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
              >
                {copiedWsl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWsl ? '已复制' : '复制配置'}</span>
              </button>
            </div>
            <pre className="p-3 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] leading-relaxed overflow-x-auto">
              {wslPreview}
            </pre>
            <button
              type="button"
              onClick={handleDownloadEnvScript}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-[#0067C0] dark:hover:border-[#4CC2FF] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下载系统配置脚本 (WinAI-Optimize-Config.ps1)</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
