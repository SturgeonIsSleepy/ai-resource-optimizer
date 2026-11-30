import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Laptop,
  Monitor,
  Package,
  Upload,
} from 'lucide-react';
import { SystemSnapshot } from '../types/aiResource';
import {
  analyzeLocalDirectoryFiles,
  generateScannerScript,
  LocalFileEntry,
  parseSnapshotJson,
} from '../utils/analyzer';
import { copyToClipboard, downloadTextFile } from '../utils/download';

interface ScannerViewProps {
  presets: SystemSnapshot[];
  activeSnapshotId: string;
  onSelectSnapshot: (snapshot: SystemSnapshot) => void;
}

export const ScannerView: React.FC<ScannerViewProps> = ({
  presets,
  activeSnapshotId,
  onSelectSnapshot,
}) => {
  const [copiedScan, setCopiedScan] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const dirInputRef = useRef<HTMLInputElement | null>(null);

  const scannerScript = generateScannerScript();

  const handleCopyScanner = async () => {
    const ok = await copyToClipboard(scannerScript);
    if (ok) {
      setCopiedScan(true);
      setTimeout(() => setCopiedScan(false), 1800);
    }
  };

  const handleDownloadScanner = () => {
    downloadTextFile('WinAI-Scan.ps1', scannerScript);
  };

  const handleParseTextJson = (e: React.FormEvent) => {
    e.preventDefault();
    const result = parseSnapshotJson(jsonInput);
    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error });
      return;
    }
    onSelectSnapshot(result.snapshot);
    setFeedback({
      type: 'success',
      message: `已成功导入 ${result.snapshot.hardware.hostname} 的 ${result.snapshot.resources.length} 项 AI 资源快照。`,
    });
  };

  const handleUploadJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseSnapshotJson(text);
      if (!result.ok) {
        setFeedback({ type: 'error', message: result.error });
      } else {
        onSelectSnapshot(result.snapshot);
        setFeedback({
          type: 'success',
          message: `已导入文件 ${file.name}（检测到 ${result.snapshot.resources.length} 项 AI 资源）。`,
        });
      }
    } catch {
      setFeedback({ type: 'error', message: '读取上传文件失败，请重试。' });
    } finally {
      e.target.value = '';
    }
  };

  const handleScanLocalDirectory = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const entries: LocalFileEntry[] = Array.from(fileList).map((f) => ({
      name: f.name,
      size: f.size,
      relativePath:
        (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
      lastModified: f.lastModified,
    }));

    const result = analyzeLocalDirectoryFiles(entries);
    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error });
    } else {
      onSelectSnapshot(result.snapshot);
      setFeedback({
        type: 'success',
        message: `目录直扫完成：共检查 ${result.scannedFilesCount} 个文件，识别出 ${result.snapshot.resources.length} 组 AI 模型与缓存。`,
      });
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-lg border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-[#16A34A]/5 border-[#16A34A]/30 text-[#15803D] dark:text-[#4ADE80]'
              : 'bg-[#DC2626]/5 border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171]'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Real Windows 11 PowerShell Collector */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              方式一：在 Windows 11 本机运行多 Harness 与 AI 项目扫描器 (WinAI-Scan.ps1)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              自动扫描 GPU 显存、多 Harness 目录（Claude Code / Codex / Gemini CLI / Cline / Roo Code / Promptfoo / Ollama / LM Studio）以及本地 AI 项目目录（.venv / checkpoints / vector_db）。支持通过 <span className="font-mono">-ProjectRoots</span> 指定自定义项目根目录。
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyScanner}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedScan ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedScan ? '已复制' : '复制采集脚本'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadScanner}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-[#0067C0] hover:bg-[#005A9E] text-white whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下载 WinAI-Scan.ps1</span>
            </button>
          </div>
        </div>

        <pre className="p-4 rounded-md bg-slate-950 text-slate-200 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-56">
          {scannerScript}
        </pre>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          {/* Upload JSON file or Direct Directory Scan */}
          <div className="space-y-3">
            <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
              导入采集结果或直接扫描本地模型文件夹
            </div>
            <div className="flex flex-wrap gap-2.5">
              <input
                ref={jsonFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleUploadJsonFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => jsonFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>上传 winai-snapshot.json</span>
              </button>

              <input
                ref={dirInputRef}
                type="file"
                multiple
                webkitdirectory=""
                onChange={handleScanLocalDirectory}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => dirInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-[#0067C0] dark:hover:border-[#4CC2FF] whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>浏览器直扫本地 AI 目录</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              目录直扫完全在本地浏览器完成，支持直接选择 .claude / .codex / .gemini Harness 目录或本地 AI 项目文件夹，自动拆解 .venv、checkpoints、向量库与模型权重占用。
            </p>
          </div>

          {/* Paste JSON form */}
          <form onSubmit={handleParseTextJson} className="space-y-2">
            <label htmlFor="paste-snapshot-json" className="block text-xs font-medium text-slate-800 dark:text-slate-200">
              或直接粘贴 winai-snapshot.json 内容
            </label>
            <textarea
              id="paste-snapshot-json"
              rows={3}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='{"hardware": {...}, "resources": [...]}'
              className="w-full p-2.5 rounded-md bg-slate-50 dark:bg-[#0E1117] border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0067C0]"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0] hover:text-white dark:hover:bg-[#4CC2FF] dark:hover:text-[#0B1220] transition-colors"
            >
              解析并加载 JSON 快照
            </button>
          </form>
        </div>
      </section>

      {/* Preset Windows 11 Snapshots Switcher */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            方式二：切换预置 Windows 11 硬件分析样本
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            快速体验独显 AI 工作站与 Copilot+ PC 轻薄本 NPU 两类典型 Windows 11 场景的资源分析与管理流程。
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {presets.map((preset) => {
            const active = preset.id === activeSnapshotId;
            const isLaptop = preset.id.includes('laptop');
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onSelectSnapshot(preset);
                  setFeedback({
                    type: 'success',
                    message: `已切换至「${preset.label}」，并重置操作队列。`,
                  });
                }}
                className={`p-4 rounded-lg border text-left transition-colors ${
                  active
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/5 dark:bg-[#4CC2FF]/10'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isLaptop ? <Laptop className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
                    <span>{preset.label}</span>
                  </span>
                  {active && (
                    <span className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF]">
                      当前激活
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {preset.hardware.cpuModel} · {preset.hardware.gpuModel}
                </p>
                <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  包含 {preset.resources.length} 项典型 Windows 11 AI 进程、模型与系统组件
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Windows 11 One-Click Overwrite EXE Installer + GitHub Release Info */}
      <section className="bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Windows 11 一键安装（支持覆盖升级）与 GitHub Release 自动发布
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          项目已配置全自动 GitHub Actions 发布流水线（<span className="font-mono">.github/workflows/build-windows-exe.yml</span>）与 NSIS 一键覆盖安装脚本（<span className="font-mono">electron-builder.yml</span>、<span className="font-mono">build/installer.nsh</span>）。同步推送代码至 GitHub 后会自动编译并将一键安装程序 <span className="font-mono">WinAI-Lens-Setup-1.0.0.exe</span> 发布至仓库的 <strong>GitHub Releases</strong>：再次运行新版本安装包会自动关闭旧进程并无损覆盖升级；安装后会在安装目录和开始菜单自动生成 <span className="font-mono">Uninstall 智析Win11.exe</span> 一键卸载程序。
        </p>
      </section>
    </div>
  );
};
