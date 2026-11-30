import {
  ActionType,
  AiResourceItem,
  AppliedAction,
  CategorySummary,
  HarnessSummary,
  OptimizationConfig,
  OptimizationRecommendation,
  ProjectSubStorage,
  ResourceCategory,
  ResourceFilterState,
  SystemSnapshot,
  SystemSummary,
} from '../types/aiResource';

export const CATEGORY_META: Record<
  ResourceCategory,
  { label: string; shortLabel: string; color: string }
> = {
  models: { label: '本地模型与权重', shortLabel: '模型权重', color: '#0067C0' },
  harnesses: { label: '多 Harness 代理与评测存储', shortLabel: '多 Harness', color: '#7C3AED' },
  ai_projects: { label: 'AI 项目文件夹占用', shortLabel: 'AI 项目', color: '#0284C7' },
  processes: { label: 'AI 推理与容器进程', shortLabel: '推理进程', color: '#0D9488' },
  dev_cache: { label: 'AI 开发环境与缓存', shortLabel: '开发缓存', color: '#D97706' },
  system_ai: { label: 'Win11 系统 AI 组件', shortLabel: '系统组件', color: '#4F46E5' },
  desktop_apps: { label: '桌面 AI 应用缓存', shortLabel: '桌面应用', color: '#64748B' },
};

const ALL_CATEGORIES: ResourceCategory[] = [
  'models',
  'harnesses',
  'ai_projects',
  'processes',
  'dev_cache',
  'system_ai',
  'desktop_apps',
];

export function formatGB(gb: number): string {
  if (!Number.isFinite(gb) || gb <= 0) return '0.0 GB';
  if (gb < 0.1) return `${Math.round(gb * 1024)} MB`;
  return `${gb.toFixed(1)} GB`;
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Derive current effective resource items by applying all queued actions cleanly.
 */
export function getEffectiveResources(
  resources: AiResourceItem[],
  appliedActions: AppliedAction[]
): AiResourceItem[] {
  const byResource = new Map<string, AppliedAction[]>();
  for (const act of appliedActions) {
    const existing = byResource.get(act.resourceId) ?? [];
    existing.push(act);
    byResource.set(act.resourceId, existing);
  }

  return resources.map((item) => {
    const acts = byResource.get(item.id);
    if (!acts || acts.length === 0) return item;

    let next: AiResourceItem = { ...item };
    for (const act of acts) {
      if (act.actionType === 'stop_process') {
        next = {
          ...next,
          status: 'stopped',
          vramGB: 0,
          ramGB: 0,
          cpuPercent: 0,
          npuPercent: 0,
        };
      } else if (act.actionType === 'low_priority') {
        next = {
          ...next,
          ramGB: round1(Math.max(2, next.ramGB - act.ramSavedGB)),
          cpuPercent: round1(next.cpuPercent * 0.5),
        };
      } else if (act.actionType === 'clean_files') {
        next = {
          ...next,
          status: next.status === 'running' ? 'running' : 'cleaned',
          diskGB: round1(Math.max(0, next.diskGB - act.diskSavedGB)),
          reclaimableGB: 0,
        };
      } else if (act.actionType === 'migrate_drive') {
        const targetDrive = act.targetDrive || 'D';
        const migratedPath = next.path.replace(/^[A-Za-z]:\\/, `${targetDrive}:\\AI_Migrated\\`);
        next = {
          ...next,
          status: 'migrated',
          drive: targetDrive,
          path: migratedPath,
        };
      } else if (act.actionType === 'disable_startup') {
        next = {
          ...next,
          status: 'disabled',
          vramGB: 0,
          ramGB: 0,
          cpuPercent: 0,
          npuPercent: 0,
          diskGB: round1(Math.max(0.2, next.diskGB - act.diskSavedGB)),
          reclaimableGB: 0,
        };
      }
    }
    return next;
  });
}

/**
 * Build an AppliedAction record with the real Windows 11 PowerShell command for a given resource & action.
 */
export function createActionForResource(
  item: AiResourceItem,
  actionType: ActionType,
  config: OptimizationConfig
): AppliedAction {
  const safePath = item.path.replace(/'/g, "''");
  const targetDrive = config.targetMigrationDrive || 'D';
  const id = `${item.id}::${actionType}`;
  const timestamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });

  switch (actionType) {
    case 'stop_process': {
      const cmd = item.pid
        ? `Stop-Process -Id ${item.pid} -Force -ErrorAction SilentlyContinue # 结束 ${item.name}`
        : `Get-Process | Where-Object { $_.Path -eq '${safePath}' } | Stop-Process -Force`;
      return {
        id,
        resourceId: item.id,
        resourceName: item.name,
        actionType,
        diskSavedGB: 0,
        cDriveSavedGB: 0,
        vramSavedGB: round1(item.vramGB),
        ramSavedGB: round1(item.ramGB),
        command: cmd,
        timestamp,
      };
    }
    case 'low_priority': {
      const ramSaved = item.id.includes('wsl')
        ? round1(Math.max(0, item.ramGB - Math.min(item.ramGB, config.wslMaxRamGB * 0.55)))
        : round1(item.ramGB * 0.25);
      const cmd = item.id.includes('wsl')
        ? `wsl --shutdown; Set-Content "$env:USERPROFILE\\.wslconfig" "[wsl2]\`nmemory=${config.wslMaxRamGB}GB\`nautoMemoryReclaim=gradual"`
        : `(Get-Process -Id ${item.pid ?? 0}).PriorityClass = 'BelowNormal'`;
      return {
        id,
        resourceId: item.id,
        resourceName: item.name,
        actionType,
        diskSavedGB: 0,
        cDriveSavedGB: 0,
        vramSavedGB: 0,
        ramSavedGB: ramSaved,
        command: cmd,
        timestamp,
      };
    }
    case 'clean_files': {
      const diskSaved = round1(item.reclaimableGB > 0 ? item.reclaimableGB : item.diskGB);
      const cDriveSaved = item.drive.toUpperCase() === 'C' ? diskSaved : 0;
      const splitPaths = item.path
        .split(';')
        .map((p) => p.trim().replace(/'/g, "''"))
        .filter(Boolean);
      let cmd =
        splitPaths.length > 1
          ? splitPaths
              .map(
                (p) =>
                  `Remove-Item -LiteralPath '${p}\\sessions','${p}\\tmp','${p}\\debug' -Recurse -Force -ErrorAction SilentlyContinue`
              )
              .join('; ')
          : `Remove-Item -LiteralPath '${safePath}' -Recurse -Force -ErrorAction SilentlyContinue`;
      if (item.id.includes('conda')) {
        cmd = `conda clean --all --yes; Remove-Item -LiteralPath '${safePath}\\*.tar.bz2' -Force -ErrorAction SilentlyContinue`;
      } else if (item.id.includes('pip')) {
        cmd = `python -m pip cache purge; Remove-Item -LiteralPath '${safePath}' -Recurse -Force -ErrorAction SilentlyContinue`;
      } else if (item.category === 'ai_projects') {
        cmd = `Remove-Item -LiteralPath '${safePath}\\checkpoints','${safePath}\\wandb','${safePath}\\harness_traces','${safePath}\\eval_logs' -Recurse -Force -ErrorAction SilentlyContinue`;
      } else if (item.id.includes('cline')) {
        cmd = `Remove-Item -LiteralPath '${safePath}\\checkpoints','${safePath}\\tasks' -Recurse -Force -ErrorAction SilentlyContinue`;
      } else if (item.id.includes('claude-code')) {
        cmd = `Remove-Item -LiteralPath '${safePath}\\debug','${safePath}\\shell-snapshots' -Recurse -Force -ErrorAction SilentlyContinue`;
      }
      return {
        id,
        resourceId: item.id,
        resourceName: item.name,
        actionType,
        diskSavedGB: diskSaved,
        cDriveSavedGB: cDriveSaved,
        vramSavedGB: 0,
        ramSavedGB: 0,
        command: cmd,
        timestamp,
      };
    }
    case 'migrate_drive': {
      const folderName = item.path.split('\\').pop() || item.id;
      const targetPath = `${targetDrive}:\\AI_Models\\${folderName}`;
      const cDriveSaved = item.drive.toUpperCase() === 'C' ? round1(item.diskGB) : 0;
      const cmd = `robocopy '${safePath}' '${targetPath}' /E /MOVE /MT:8; New-Item -ItemType SymbolicLink -Path '${safePath}' -Target '${targetPath}'`;
      return {
        id,
        resourceId: item.id,
        resourceName: item.name,
        actionType,
        targetDrive,
        diskSavedGB: 0,
        cDriveSavedGB: cDriveSaved,
        vramSavedGB: 0,
        ramSavedGB: 0,
        command: cmd,
        timestamp,
      };
    }
    case 'disable_startup': {
      const diskSaved = round1(item.reclaimableGB);
      const cDriveSaved = item.drive.toUpperCase() === 'C' ? diskSaved : 0;
      const cmd = item.name.includes('Recall')
        ? `Dism /Online /Disable-Feature /FeatureName:Recall /NoRestart; Remove-Item -LiteralPath '${safePath}' -Recurse -Force -ErrorAction SilentlyContinue`
        : `Get-CimInstance Win32_StartupCommand | Where-Object { $_.Location -like '*Run*' -and $_.Command -like '*${item.provider.split(' ')[0]}*' } | Out-Null; Stop-Process -Id ${item.pid ?? 0} -Force -ErrorAction SilentlyContinue`;
      return {
        id,
        resourceId: item.id,
        resourceName: item.name,
        actionType,
        diskSavedGB: diskSaved,
        cDriveSavedGB: cDriveSaved,
        vramSavedGB: round1(item.vramGB),
        ramSavedGB: round1(item.ramGB),
        command: cmd,
        timestamp,
      };
    }
  }
}

export function computeSystemSummary(
  snapshot: SystemSnapshot,
  appliedActions: AppliedAction[]
): SystemSummary {
  const initial = snapshot.resources;
  const current = getEffectiveResources(initial, appliedActions);
  const sysDrive = snapshot.hardware.systemDriveLetter.toUpperCase();

  const rawInitialDisk = initial.reduce((sum, r) => sum + r.diskGB, 0);
  const rawCurrentDisk = current.reduce((sum, r) => sum + r.diskGB, 0);

  const rawInitialCDriveAi = initial
    .filter((r) => r.drive.toUpperCase() === sysDrive)
    .reduce((s, r) => s + r.diskGB, 0);
  const rawCurrentCDriveAi = current
    .filter((r) => r.drive.toUpperCase() === sysDrive)
    .reduce((s, r) => s + r.diskGB, 0);

  const rawInitialVram = initial.reduce((s, r) => s + r.vramGB, 0);
  const rawCurrentVram = current.reduce((s, r) => s + r.vramGB, 0);

  const rawInitialRam = initial.reduce((s, r) => s + r.ramGB, 0);
  const rawCurrentRam = current.reduce((s, r) => s + r.ramGB, 0);

  const initialDiskGB = round1(rawInitialDisk);
  const currentDiskGB = round1(rawCurrentDisk);
  const initialCDriveAiGB = round1(rawInitialCDriveAi);
  const currentCDriveAiGB = round1(rawCurrentCDriveAi);
  const initialVramGB = round1(rawInitialVram);
  const currentVramGB = round1(rawCurrentVram);
  const initialRamGB = round1(rawInitialRam);
  const currentRamGB = round1(rawCurrentRam);

  const currentCpuPercent = round1(
    Math.min(100, current.reduce((s, r) => s + r.cpuPercent, 0))
  );
  const currentNpuPercent = round1(
    Math.min(100, current.reduce((s, r) => s + r.npuPercent, 0))
  );

  const reclaimableDiskGB = round1(current.reduce((s, r) => s + r.reclaimableGB, 0));

  const byCategory: CategorySummary[] = ALL_CATEGORIES.map((cat) => {
    const items = current.filter((r) => r.category === cat);
    return {
      category: cat,
      label: CATEGORY_META[cat].label,
      itemCount: items.length,
      diskGB: round1(items.reduce((s, r) => s + r.diskGB, 0)),
      vramGB: round1(items.reduce((s, r) => s + r.vramGB, 0)),
      ramGB: round1(items.reduce((s, r) => s + r.ramGB, 0)),
      reclaimableGB: round1(items.reduce((s, r) => s + r.reclaimableGB, 0)),
      color: CATEGORY_META[cat].color,
    };
  });

  const byHarnessMap = new Map<string, HarnessSummary>();
  for (const r of current) {
    if (!r.harnessName) continue;
    const prev = byHarnessMap.get(r.harnessName);
    if (prev) {
      prev.itemCount += 1;
      prev.diskGB = round1(prev.diskGB + r.diskGB);
      prev.vramGB = round1(prev.vramGB + r.vramGB);
      prev.ramGB = round1(prev.ramGB + r.ramGB);
      prev.reclaimableGB = round1(prev.reclaimableGB + r.reclaimableGB);
    } else {
      byHarnessMap.set(r.harnessName, {
        harnessName: r.harnessName,
        itemCount: 1,
        diskGB: round1(r.diskGB),
        vramGB: round1(r.vramGB),
        ramGB: round1(r.ramGB),
        reclaimableGB: round1(r.reclaimableGB),
      });
    }
  }
  const byHarness = Array.from(byHarnessMap.values()).sort(
    (a, b) => b.diskGB + b.vramGB * 4 - (a.diskGB + a.vramGB * 4)
  );

  const aiProjectDiskGB = round1(
    current.filter((r) => r.category === 'ai_projects').reduce((s, r) => s + r.diskGB, 0)
  );

  return {
    initialDiskGB,
    currentDiskGB,
    initialCDriveAiGB,
    currentCDriveAiGB,
    initialVramGB,
    currentVramGB,
    initialRamGB,
    currentRamGB,
    currentCpuPercent,
    currentNpuPercent,
    reclaimableDiskGB,
    reclaimedDiskGB: round1(Math.max(0, rawInitialDisk - rawCurrentDisk)),
    reclaimedCDriveGB: round1(Math.max(0, rawInitialCDriveAi - rawCurrentCDriveAi)),
    reclaimedVramGB: round1(Math.max(0, rawInitialVram - rawCurrentVram)),
    reclaimedRamGB: round1(Math.max(0, rawInitialRam - rawCurrentRam)),
    runningProcessCount: current.filter((r) => r.status === 'running').length,
    startupEnabledCount: current.filter((r) => r.status === 'startup').length,
    duplicateModelCount: current.filter((r) => Boolean(r.duplicateOf) && r.diskGB > 0).length,
    harnessCount: byHarness.length,
    aiProjectDiskGB,
    byCategory,
    byHarness,
  };
}

export function generateOptimizations(
  snapshot: SystemSnapshot,
  appliedActions: AppliedAction[],
  config: OptimizationConfig
): OptimizationRecommendation[] {
  const effective = getEffectiveResources(snapshot.resources, appliedActions);
  const appliedIds = new Set(appliedActions.map((a) => `${a.resourceId}::${a.actionType}`));
  const sysDrive = snapshot.hardware.systemDriveLetter.toUpperCase();
  const targetDrive = config.targetMigrationDrive || 'D';
  const recs: OptimizationRecommendation[] = [];

  // 1. VRAM contention rule
  const vramProcesses = snapshot.resources.filter(
    (r) => r.category === 'processes' && r.vramGB >= 4
  );
  const totalVramRatio =
    snapshot.resources.reduce((s, r) => s + r.vramGB, 0) /
    Math.max(1, snapshot.hardware.totalVramGB);
  if (vramProcesses.length > 0 && totalVramRatio >= 0.35) {
    const topVram = [...vramProcesses].sort((a, b) => b.vramGB - a.vramGB)[0];
    const isApplied = appliedIds.has(`${topVram.id}::stop_process`);
    recs.push({
      id: 'opt-vram-release',
      title: `卸载常驻高显存推理进程 (${topVram.provider})`,
      severity: totalVramRatio >= 0.75 ? 'high' : 'medium',
      category: 'processes',
      summary: `${topVram.name} 当前占用 ${formatGB(topVram.vramGB)} 显存与 ${formatGB(topVram.ramGB)} 内存。空闲时停止或缩短 OLLAMA_KEEP_ALIVE 可立即恢复 GPU 响应。`,
      impactText: `释放 ${formatGB(topVram.vramGB)} 显存 · ${formatGB(topVram.ramGB)} 内存`,
      diskGainGB: 0,
      cDriveGainGB: 0,
      vramGainGB: topVram.vramGB,
      ramGainGB: topVram.ramGB,
      affectedResourceIds: [topVram.id],
      actionType: 'stop_process',
      applied: isApplied,
    });
  }

  // 2. Duplicate quantized model files
  const duplicates = snapshot.resources.filter((r) => Boolean(r.duplicateOf));
  for (const dup of duplicates) {
    const isApplied = appliedIds.has(`${dup.id}::clean_files`);
    recs.push({
      id: `opt-dup-${dup.id}`,
      title: `清理重复的量化模型副本 (${dup.provider})`,
      severity: 'high',
      category: 'models',
      summary: `${dup.name} 与本机已有权重重复且已 ${dup.lastUsedDaysAgo} 天未访问，安全清理后不会影响主力推理工具。`,
      impactText: `释放 ${formatGB(dup.reclaimableGB || dup.diskGB)} 磁盘空间`,
      diskGainGB: dup.reclaimableGB || dup.diskGB,
      cDriveGainGB: dup.drive.toUpperCase() === sysDrive ? dup.reclaimableGB || dup.diskGB : 0,
      vramGainGB: 0,
      ramGainGB: 0,
      affectedResourceIds: [dup.id],
      actionType: 'clean_files',
      applied: isApplied,
    });
  }

  // 3. C:\ System Drive model migration
  const cDriveModels = snapshot.resources.filter(
    (r) =>
      r.category === 'models' &&
      !r.duplicateOf &&
      r.drive.toUpperCase() === sysDrive &&
      r.diskGB >= 15
  );
  if (cDriveModels.length > 0) {
    const totalCModels = round1(cDriveModels.reduce((s, r) => s + r.diskGB, 0));
    const allMigrated = cDriveModels.every((r) =>
      appliedIds.has(`${r.id}::migrate_drive`)
    );
    recs.push({
      id: 'opt-migrate-c-models',
      title: `将 ${sysDrive}: 盘 AI 模型目录迁移至 ${targetDrive}: 盘并建立符号链接`,
      severity: totalCModels >= 50 ? 'high' : 'medium',
      category: 'models',
      summary: `检测到 ${cDriveModels.length} 个默认模型缓存目录位于系统盘，总计 ${formatGB(totalCModels)}。使用 robocopy + mklink 无损迁移并配置环境变量可显著减轻系统盘压力。`,
      impactText: `为 ${sysDrive}: 盘腾出 ${formatGB(totalCModels)} 空间`,
      diskGainGB: 0,
      cDriveGainGB: totalCModels,
      vramGainGB: 0,
      ramGainGB: 0,
      affectedResourceIds: cDriveModels.map((m) => m.id),
      actionType: 'migrate_drive',
      applied: allMigrated,
    });
  }

  // 4. WSL2 uncapped memory
  const wslItem = snapshot.resources.find((r) => r.id.includes('wsl'));
  if (wslItem && wslItem.ramGB > 10) {
    const isApplied = appliedIds.has(`${wslItem.id}::low_priority`);
    const estSave = round1(Math.max(2, wslItem.ramGB - config.wslMaxRamGB * 0.55));
    recs.push({
      id: 'opt-wsl-cap',
      title: `配置 .wslconfig 限制 WSL2 内存上限 (${config.wslMaxRamGB} GB) 并启用渐进回收`,
      severity: 'high',
      category: 'config',
      summary: `当前 vmmemWSL 占用 ${formatGB(wslItem.ramGB)} 物理内存。启用 autoMemoryReclaim=gradual 可在容器空闲后自动归还宿主机内存。`,
      impactText: `预计回收约 ${formatGB(estSave)} 物理内存`,
      diskGainGB: 0,
      cDriveGainGB: 0,
      vramGainGB: 0,
      ramGainGB: estSave,
      affectedResourceIds: [wslItem.id],
      actionType: 'low_priority',
      applied: isApplied,
    });
  }

  // 5. Dev & wheel cache cleanup
  const devCaches = snapshot.resources.filter(
    (r) => r.category === 'dev_cache' && r.reclaimableGB >= 5
  );
  if (devCaches.length > 0) {
    const totalCache = round1(devCaches.reduce((s, r) => s + r.reclaimableGB, 0));
    const allCleaned = devCaches.every((r) => appliedIds.has(`${r.id}::clean_files`));
    recs.push({
      id: 'opt-dev-caches',
      title: '清理 PyTorch / pip / Conda / uv 离线包缓存',
      severity: 'medium',
      category: 'dev_cache',
      summary: `检测到 ${devCaches.length} 处 AI 开发依赖缓存目录，共计 ${formatGB(totalCache)}。此类离线压缩包清理后不影响已安装的虚拟环境。`,
      impactText: `安全释放 ${formatGB(totalCache)} 磁盘空间`,
      diskGainGB: totalCache,
      cDriveGainGB: round1(
        devCaches
          .filter((r) => r.drive.toUpperCase() === sysDrive)
          .reduce((s, r) => s + r.reclaimableGB, 0)
      ),
      vramGainGB: 0,
      ramGainGB: 0,
      affectedResourceIds: devCaches.map((d) => d.id),
      actionType: 'clean_files',
      applied: allCleaned,
    });
  }

  // 6. Windows 11 system AI startup services
  const startupAi = snapshot.resources.filter(
    (r) => r.status === 'startup' && (r.category === 'system_ai' || r.category === 'desktop_apps')
  );
  if (startupAi.length > 0) {
    const ramSum = round1(startupAi.reduce((s, r) => s + r.ramGB, 0));
    const diskSum = round1(startupAi.reduce((s, r) => s + r.reclaimableGB, 0));
    const allDisabled = startupAi.every((r) => appliedIds.has(`${r.id}::disable_startup`));
    recs.push({
      id: 'opt-win11-startup-ai',
      title: '禁用非必要的 Windows 11 后台 AI 自启与索引服务',
      severity: 'medium',
      category: 'system_ai',
      summary: `包含 ${startupAi.map((s) => s.provider).join('、')} 等 ${startupAi.length} 项后台常驻组件。关闭自启并清理历史索引可降低待机功耗与内存占用。`,
      impactText: `释放 ${formatGB(ramSum)} 内存 · ${formatGB(diskSum)} 索引缓存`,
      diskGainGB: diskSum,
      cDriveGainGB: diskSum,
      vramGainGB: round1(startupAi.reduce((s, r) => s + r.vramGB, 0)),
      ramGainGB: ramSum,
      affectedResourceIds: startupAi.map((s) => s.id),
      actionType: 'disable_startup',
      applied: allDisabled,
    });
  }

  // 7. Multi-Harness historical snapshots & shadow git checkpoints
  const harnessCaches = snapshot.resources.filter(
    (r) => r.category === 'harnesses' && r.reclaimableGB >= 5
  );
  if (harnessCaches.length > 0) {
    const totalHarnessSave = round1(harnessCaches.reduce((s, r) => s + r.reclaimableGB, 0));
    const allCleaned = harnessCaches.every((r) => appliedIds.has(`${r.id}::clean_files`));
    recs.push({
      id: 'opt-multi-harness-cleanup',
      title: `清理多 Harness 历史快照与 Shadow Git 检查点 (${harnessCaches.length} 组)`,
      severity: totalHarnessSave >= 25 ? 'high' : 'medium',
      category: 'harnesses',
      summary: `覆盖 ${harnessCaches.map((h) => h.harnessName || h.provider).join('、')} 的会话日志、影子检查点与评测数据库缓存，清理历史快照可立即释放 ${formatGB(totalHarnessSave)} 空间。`,
      impactText: `释放 ${formatGB(totalHarnessSave)} Harness 存储空间`,
      diskGainGB: totalHarnessSave,
      cDriveGainGB: round1(
        harnessCaches
          .filter((r) => r.drive.toUpperCase() === sysDrive)
          .reduce((s, r) => s + r.reclaimableGB, 0)
      ),
      vramGainGB: 0,
      ramGainGB: 0,
      affectedResourceIds: harnessCaches.map((h) => h.id),
      actionType: 'clean_files',
      applied: allCleaned,
    });
  }

  // 8. AI project folders checkpoints & duplicate .venv cleanup
  const projectBloat = snapshot.resources.filter(
    (r) => r.category === 'ai_projects' && r.reclaimableGB >= 5
  );
  if (projectBloat.length > 0) {
    const totalProjSave = round1(projectBloat.reduce((s, r) => s + r.reclaimableGB, 0));
    const allCleaned = projectBloat.every((r) => appliedIds.has(`${r.id}::clean_files`));
    recs.push({
      id: 'opt-ai-projects-bloat',
      title: `精简 AI 项目文件夹中间 Checkpoints、回放日志与重复 .venv`,
      severity: totalProjSave >= 20 ? 'high' : 'medium',
      category: 'ai_projects',
      summary: `检测到 ${projectBloat.length} 个本地 AI 项目目录存在大量中间训练 checkpoints、wandb 日志或重复安装的独立 PyTorch .venv，清理冗余产物可释放 ${formatGB(totalProjSave)}。`,
      impactText: `释放 ${formatGB(totalProjSave)} AI 项目存储`,
      diskGainGB: totalProjSave,
      cDriveGainGB: round1(
        projectBloat
          .filter((r) => r.drive.toUpperCase() === sysDrive)
          .reduce((s, r) => s + r.reclaimableGB, 0)
      ),
      vramGainGB: 0,
      ramGainGB: 0,
      affectedResourceIds: projectBloat.map((p) => p.id),
      actionType: 'clean_files',
      applied: allCleaned,
    });
  }

  // Suppress unused variable warning while keeping effective available for future rules
  void effective;

  return recs;
}

export function filterAndSortResources(
  resources: AiResourceItem[],
  filter: ResourceFilterState
): AiResourceItem[] {
  const q = filter.search.trim().toLowerCase();

  const filtered = resources.filter((item) => {
    if (filter.category !== 'all' && item.category !== filter.category) return false;
    if (filter.harness !== 'all' && item.harnessName !== filter.harness) return false;
    if (
      filter.onlyActiveOrStartup &&
      item.status !== 'running' &&
      item.status !== 'startup'
    ) {
      return false;
    }
    if (q) {
      const subLabels = (item.projectSubBreakdown ?? []).map((s) => s.label).join(' ');
      const hay = `${item.name} ${item.provider} ${item.harnessName ?? ''} ${item.path} ${item.description} ${subLabels}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const mult = filter.sortDir === 'desc' ? -1 : 1;
  return [...filtered].sort((a, b) => {
    const diff = (a[filter.sortBy] - b[filter.sortBy]) * mult;
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
}

export function generateWslConfigText(config: OptimizationConfig): string {
  return [
    '# 保存路径: %USERPROFILE%\\.wslconfig',
    '[wsl2]',
    `memory=${config.wslMaxRamGB}GB`,
    'swap=4GB',
    'localhostForwarding=true',
    '',
    '[experimental]',
    'autoMemoryReclaim=gradual',
    'sparseVhd=true',
  ].join('\n');
}

export function generatePowerShellScript(
  actions: AppliedAction[],
  config: OptimizationConfig
): string {
  const lines: string[] = [
    '#Requires -Version 5.1',
    '# ==========================================================================',
    '# 智析 Win11 — Windows 11 AI 资源清理与配置优化脚本 (WinAI-Apply.ps1)',
    `# 生成时间: ${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    '# 使用方式: 右键“使用 PowerShell 运行”或在管理员终端执行',
    '# ==========================================================================',
    '',
    '$ErrorActionPreference = "Continue"',
    'Write-Host "[智析 Win11] 开始应用 AI 资源管理与系统配置..." -ForegroundColor Cyan',
    '',
  ];

  if (actions.length > 0) {
    lines.push('# --- 1. 已排队的资源管理操作 ---');
    actions.forEach((act, idx) => {
      lines.push(`Write-Host "[${idx + 1}/${actions.length}] ${act.resourceName}" -ForegroundColor Yellow`);
      lines.push(act.command);
      lines.push('');
    });
  } else {
    lines.push('# 当前暂未排队单条资源操作，以下仅包含系统级 AI 环境变量与内存策略配置。');
    lines.push('');
  }

  lines.push('# --- 2. 系统级 AI 运行时与环境变量优化 ---');
  lines.push(
    `[Environment]::SetEnvironmentVariable("OLLAMA_KEEP_ALIVE", "${config.ollamaKeepAliveMin}m", "User")`
  );
  lines.push(
    `[Environment]::SetEnvironmentVariable("OLLAMA_MAX_LOADED_MODELS", "${config.ollamaMaxLoadedModels}", "User")`
  );

  if (config.redirectOllamaModels) {
    lines.push(
      `New-Item -ItemType Directory -Force -Path "${config.targetMigrationDrive}:\\AI_Models\\Ollama" | Out-Null`
    );
    lines.push(
      `[Environment]::SetEnvironmentVariable("OLLAMA_MODELS", "${config.targetMigrationDrive}:\\AI_Models\\Ollama", "User")`
    );
  }

  if (config.redirectHfHome) {
    lines.push(
      `New-Item -ItemType Directory -Force -Path "${config.targetMigrationDrive}:\\AI_Models\\HuggingFace" | Out-Null`
    );
    lines.push(
      `[Environment]::SetEnvironmentVariable("HF_HOME", "${config.targetMigrationDrive}:\\AI_Models\\HuggingFace", "User")`
    );
  }

  lines.push('');
  lines.push('# --- 3. 写入 WSL2 内存自动回收配置 (.wslconfig) ---');
  lines.push('$wslCfg = @"');
  lines.push(generateWslConfigText(config));
  lines.push('"@');
  lines.push('Set-Content -Path "$env:USERPROFILE\\.wslconfig" -Value $wslCfg -Encoding UTF8');

  if (config.disableCopilotStartup) {
    lines.push('');
    lines.push('# --- 4. 减少 Edge / Copilot 后台预加载 ---');
    lines.push(
      'New-Item -Path "HKCU:\\Software\\Policies\\Microsoft\\Edge" -Force | Out-Null'
    );
    lines.push(
      'Set-ItemProperty -Path "HKCU:\\Software\\Policies\\Microsoft\\Edge" -Name "StartupBoostEnabled" -Value 0 -Type DWord'
    );
  }

  lines.push('');
  lines.push('Write-Host "[智析 Win11] 全部优化配置已写入完成，部分环境变量需重启终端后生效。" -ForegroundColor Green');

  return lines.join('\n');
}

export function generateScannerScript(): string {
  return `#Requires -Version 5.1
# ==========================================================================
# 智析 Win11 — Windows 11 本机 AI 资源与多 Harness 扫描采集器 (WinAI-Scan.ps1)
# 支持自定义扫描 AI 项目根目录: .\\WinAI-Scan.ps1 -ProjectRoots "D:\\AI_Projects","C:\\Users\\$env:USERNAME\\Projects"
# ==========================================================================

param(
  [string[]]$ProjectRoots = @(
    "$env:USERPROFILE\\Projects",
    "$env:USERPROFILE\\Documents\\AI",
    "D:\\AI_Projects",
    "D:\\Projects"
  )
)

$ErrorActionPreference = "SilentlyContinue"
Write-Host "正在扫描 Windows 11 AI 进程、显存、多 Harness 存储与 AI 项目目录..." -ForegroundColor Cyan

$os = Get-CimInstance Win32_OperatingSystem
$cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
$gpuObj = Get-CimInstance Win32_VideoController | Sort-Object AdapterRAM -Descending | Select-Object -First 1
$cDrive = Get-PSDrive C
$dDrive = Get-PSDrive D

# 检测 NVIDIA 显存 (如存在 nvidia-smi)
$totalVramGB = [math]::Round(($gpuObj.AdapterRAM / 1GB), 1)
$gpuProcs = @{}
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  $vramRaw = nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits | Select-Object -First 1
  if ($vramRaw) { $totalVramGB = [math]::Round(([double]$vramRaw / 1024), 1) }
  $procRows = nvidia-smi --query-compute-apps=pid,used_gpu_memory --format=csv,noheader,nounits
  foreach ($row in $procRows) {
    $parts = $row -split ","
    if ($parts.Count -ge 2) {
      $gpuProcs[[int]$parts[0].Trim()] = [math]::Round(([double]$parts[1].Trim() / 1024), 2)
    }
  }
}

$resources = New-Object System.Collections.ArrayList

# 1. 扫描运行中的 AI 与多 Harness 进程
$aiPatterns = "ollama|llama|comfy|python|vmmem|cursor|windsurf|chatgpt|claude|codex|gemini|lm studio|jan|aihost|msedge"
Get-Process | Where-Object { $_.ProcessName -match $aiPatterns } | ForEach-Object {
  $ramGB = [math]::Round($_.WorkingSet64 / 1GB, 2)
  $vramGB = if ($gpuProcs.ContainsKey($_.Id)) { $gpuProcs[$_.Id] } else { 0 }
  if ($ramGB -ge 0.25 -or $vramGB -gt 0) {
    $harness = if ($_.ProcessName -match "ollama") { "Ollama" }
      elseif ($_.ProcessName -match "comfy") { "ComfyUI" }
      elseif ($_.ProcessName -match "claude") { "Claude Code" }
      elseif ($_.ProcessName -match "cursor|windsurf") { "Cursor / Cline" }
      elseif ($_.ProcessName -match "codex|gemini") { "Codex / Gemini CLI" }
      else { $null }
    [void]$resources.Add(@{
      id = "proc-$($_.Id)"
      name = "$($_.ProcessName).exe (PID $($_.Id))"
      provider = $_.ProcessName
      harnessName = $harness
      category = if ($_.ProcessName -match "aihost|msedge") { "system_ai" } elseif ($_.ProcessName -match "cursor|windsurf|chatgpt") { "desktop_apps" } else { "processes" }
      status = "running"
      diskGB = 0.2
      vramGB = $vramGB
      ramGB = $ramGB
      cpuPercent = 2.0
      npuPercent = 0
      drive = "C"
      path = if ($_.Path) { $_.Path } else { "System Process" }
      pid = $_.Id
      lastUsedDaysAgo = 0
      reclaimableGB = 0
      safety = "active"
      description = "本机扫描到的活跃 AI / Harness 相关进程。"
      recommendedAction = "stop_process"
    })
  }
}

# 2. 扫描多 Harness 存储目录、模型库与开发缓存
$targets = @(
  @{ id="dir-hf"; name="HuggingFace 模型缓存"; provider="HuggingFace"; harness="HuggingFace"; cat="models"; path="$env:USERPROFILE\\.cache\\huggingface"; action="migrate_drive" },
  @{ id="dir-ollama"; name="Ollama 本地模型库"; provider="Ollama"; harness="Ollama"; cat="models"; path="$env:USERPROFILE\\.ollama\\models"; action="migrate_drive" },
  @{ id="dir-lmstudio"; name="LM Studio 模型目录"; provider="LM Studio"; harness="LM Studio"; cat="models"; path="$env:USERPROFILE\\.cache\\lm-studio\\models"; action="clean_files" },
  @{ id="dir-claude"; name="Claude Code Harness 会话与 MCP 存储"; provider="Claude Code"; harness="Claude Code"; cat="harnesses"; path="$env:USERPROFILE\\.claude"; action="clean_files" },
  @{ id="dir-codex"; name="Codex CLI Harness 会话与沙箱缓存"; provider="Codex CLI"; harness="Codex / Gemini CLI"; cat="harnesses"; path="$env:USERPROFILE\\.codex"; action="clean_files" },
  @{ id="dir-gemini"; name="Gemini CLI Harness 扩展与轨迹缓存"; provider="Gemini CLI"; harness="Codex / Gemini CLI"; cat="harnesses"; path="$env:USERPROFILE\\.gemini"; action="clean_files" },
  @{ id="dir-cline"; name="VS Code Cline Harness 影子仓库与检查点"; provider="Cline"; harness="Cursor / Cline"; cat="harnesses"; path="$env:APPDATA\\Code\\User\\globalStorage\\saoudrizwan.claude-dev"; action="clean_files" },
  @{ id="dir-roo"; name="VS Code Roo Code Harness 检查点存储"; provider="Roo Code"; harness="Cursor / Cline"; cat="harnesses"; path="$env:APPDATA\\Code\\User\\globalStorage\\rooveterinaryinc.roo-cline"; action="clean_files" },
  @{ id="dir-promptfoo"; name="Promptfoo 评测 Harness 数据库与缓存"; provider="Promptfoo"; harness="lm-eval / Promptfoo"; cat="harnesses"; path="$env:USERPROFILE\\.promptfoo"; action="clean_files" },
  @{ id="dir-lmeval"; name="lm-evaluation-harness 评测缓存"; provider="lm-eval"; harness="lm-eval / Promptfoo"; cat="harnesses"; path="$env:USERPROFILE\\.cache\\lm_eval"; action="clean_files" },
  @{ id="dir-jan"; name="Jan 本地模型与对话存储"; provider="Jan AI"; harness="Jan"; cat="models"; path="$env:APPDATA\\Jan"; action="migrate_drive" },
  @{ id="dir-pip"; name="Python pip 缓存"; provider="Python"; harness=$null; cat="dev_cache"; path="$env:LOCALAPPDATA\\pip\\cache"; action="clean_files" },
  @{ id="dir-uv"; name="Python uv 缓存"; provider="uv"; harness=$null; cat="dev_cache"; path="$env:LOCALAPPDATA\\uv\\cache"; action="clean_files" },
  @{ id="dir-recall"; name="Windows AI / Recall 本地索引"; provider="Microsoft"; harness=$null; cat="system_ai"; path="$env:LOCALAPPDATA\\CoreAIPlatform.00"; action="disable_startup" },
  @{ id="dir-cursor"; name="Cursor 工作区与 AI 索引"; provider="Cursor"; harness="Cursor / Cline"; cat="desktop_apps"; path="$env:APPDATA\\Cursor\\User\\workspaceStorage"; action="clean_files" }
)

foreach ($t in $targets) {
  if (Test-Path $t.path) {
    $bytes = (Get-ChildItem -Path $t.path -Recurse -File -Force | Measure-Object -Property Length -Sum).Sum
    $gb = [math]::Round($bytes / 1GB, 2)
    if ($gb -gt 0.05) {
      [void]$resources.Add(@{
        id = $t.id
        name = $t.name
        provider = $t.provider
        harnessName = $t.harness
        category = $t.cat
        status = "idle"
        diskGB = $gb
        vramGB = 0
        ramGB = 0
        cpuPercent = 0
        npuPercent = 0
        drive = $t.path.Substring(0,1).ToUpper()
        path = $t.path
        lastUsedDaysAgo = 7
        reclaimableGB = if ($t.cat -in @("dev_cache","harnesses")) { [math]::Round($gb * 0.75, 2) } else { [math]::Round($gb * 0.4, 2) }
        safety = if ($t.cat -in @("dev_cache","harnesses")) { "safe" } else { "caution" }
        description = "Windows 11 本机扫描检测到的 AI / Harness 存储目录。"
        recommendedAction = $t.action
      })
    }
  }
}

# 3. 扫描本地 AI 项目文件夹 (.venv / checkpoints / vector_db / datasets / .claude / .cursor)
$aiSubMarkers = @(".venv","venv","checkpoints","vector_db","chroma","qdrant","lancedb","datasets","wandb",".claude",".cursor","harness_traces","eval_logs")
$projIdx = 0
foreach ($root in $ProjectRoots) {
  if (-not (Test-Path $root)) { continue }
  Get-ChildItem -Path $root -Directory -Force | ForEach-Object {
    $projDir = $_
    $subBreakdown = New-Object System.Collections.ArrayList
    $matchedAi = $false
    $reclaimBytes = 0
    foreach ($marker in $aiSubMarkers) {
      $subPath = Join-Path $projDir.FullName $marker
      if (Test-Path $subPath) {
        $matchedAi = $true
        $subBytes = (Get-ChildItem -Path $subPath -Recurse -File -Force | Measure-Object -Property Length -Sum).Sum
        $subGB = [math]::Round($subBytes / 1GB, 2)
        if ($subGB -ge 0.05) {
          $isRec = $marker -in @("checkpoints","wandb","harness_traces","eval_logs",".claude",".cursor")
          if ($isRec) { $reclaimBytes += $subBytes }
          [void]$subBreakdown.Add(@{ label = "$marker/"; sizeGB = $subGB; reclaimable = $isRec })
        }
      }
    }
    if ($matchedAi) {
      $totalBytes = (Get-ChildItem -Path $projDir.FullName -Recurse -File -Force | Measure-Object -Property Length -Sum).Sum
      $totalGB = [math]::Round($totalBytes / 1GB, 2)
      if ($totalGB -ge 0.2) {
        $projIdx++
        [void]$resources.Add(@{
          id = "proj-$projIdx-$($projDir.Name)"
          name = "AI 项目文件夹：$($projDir.Name)"
          provider = "本地 AI 项目目录"
          harnessName = "AI 项目工作区"
          category = "ai_projects"
          status = "idle"
          diskGB = $totalGB
          vramGB = 0
          ramGB = 0
          cpuPercent = 0
          npuPercent = 0
          drive = $projDir.FullName.Substring(0,1).ToUpper()
          path = $projDir.FullName
          lastUsedDaysAgo = [math]::Max(0, ((Get-Date) - $projDir.LastWriteTime).Days)
          reclaimableGB = [math]::Round($reclaimBytes / 1GB, 2)
          safety = "caution"
          projectSubBreakdown = $subBreakdown
          description = "检测到包含 AI 虚拟环境、训练权重、向量库或代理 Harness 缓存的本地项目文件夹。"
          recommendedAction = if ($projDir.FullName.Substring(0,1).ToUpper() -eq "C") { "migrate_drive" } else { "clean_files" }
        })
      }
    }
  }
}

$snapshot = @{
  id = "local-win11-scan"
  label = "本机实时扫描 ($env:COMPUTERNAME)"
  hardware = @{
    hostname = $env:COMPUTERNAME
    osVersion = "$($os.Caption) ($($os.BuildNumber))"
    cpuModel = $cpu
    gpuModel = $gpuObj.Name
    npuModel = "Windows 11 硬件检测"
    totalVramGB = if ($totalVramGB -gt 0) { $totalVramGB } else { 8 }
    totalRamGB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 0)
    systemDriveLetter = "C"
    systemDriveTotalGB = [math]::Round(($cDrive.Used + $cDrive.Free) / 1GB, 0)
    systemDriveUsedGB = [math]::Round($cDrive.Used / 1GB, 0)
    dataDriveLetter = if ($dDrive) { "D" } else { "C" }
    dataDriveFreeGB = if ($dDrive) { [math]::Round($dDrive.Free / 1GB, 0) } else { [math]::Round($cDrive.Free / 1GB, 0) }
    scannedAt = (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
    sourceLabel = "PowerShell 本机多 Harness 采集 JSON"
  }
  resources = $resources
}

$outFile = Join-Path (Get-Location) "winai-snapshot.json"
$snapshot | ConvertTo-Json -Depth 7 | Set-Content -Path $outFile -Encoding UTF8
Write-Host "采集完成！共检测到 $($resources.Count) 项 AI / Harness / 项目存储，已输出至: $outFile" -ForegroundColor Green`;
}

export function parseSnapshotJson(
  rawText: string
): { ok: true; snapshot: SystemSnapshot } | { ok: false; error: string } {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: '导入内容为空，请上传有效的 winai-snapshot.json 文件。' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'JSON 语法解析失败，请确认文件是由 WinAI-Scan.ps1 生成的完整 JSON。' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: '快照格式无效：根节点必须是对象。' };
  }
  const obj = parsed as Record<string, unknown>;
  if (!obj.hardware || typeof obj.hardware !== 'object') {
    return { ok: false, error: '缺少 hardware 硬件信息字段。' };
  }
  if (!Array.isArray(obj.resources)) {
    return { ok: false, error: '缺少 resources 资源列表数组。' };
  }

  const validCategories = new Set<ResourceCategory>(ALL_CATEGORIES);
  const cleanedResources: AiResourceItem[] = [];

  for (let i = 0; i < obj.resources.length; i++) {
    const r = obj.resources[i] as Record<string, unknown>;
    if (!r || typeof r !== 'object' || typeof r.name !== 'string') continue;
    const cat = validCategories.has(r.category as ResourceCategory)
      ? (r.category as ResourceCategory)
      : 'models';

    const subBreakdown: ProjectSubStorage[] | undefined = Array.isArray(r.projectSubBreakdown)
      ? r.projectSubBreakdown
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((s) => ({
            label: typeof s.label === 'string' ? s.label : '子目录',
            sizeGB: Math.max(0, Number(s.sizeGB) || 0),
            reclaimable: Boolean(s.reclaimable),
          }))
      : undefined;

    cleanedResources.push({
      id: typeof r.id === 'string' && r.id ? r.id : `imported-${i}`,
      name: r.name,
      provider: typeof r.provider === 'string' ? r.provider : '本机检测',
      harnessName: typeof r.harnessName === 'string' && r.harnessName ? r.harnessName : undefined,
      category: cat,
      status:
        r.status === 'running' ||
        r.status === 'idle' ||
        r.status === 'startup' ||
        r.status === 'stopped' ||
        r.status === 'cleaned' ||
        r.status === 'migrated' ||
        r.status === 'disabled'
          ? r.status
          : 'idle',
      diskGB: Math.max(0, Number(r.diskGB) || 0),
      vramGB: Math.max(0, Number(r.vramGB) || 0),
      ramGB: Math.max(0, Number(r.ramGB) || 0),
      cpuPercent: Math.max(0, Number(r.cpuPercent) || 0),
      npuPercent: Math.max(0, Number(r.npuPercent) || 0),
      drive: typeof r.drive === 'string' && r.drive ? r.drive.slice(0, 1).toUpperCase() : 'C',
      path: typeof r.path === 'string' ? r.path : 'C:\\',
      pid: typeof r.pid === 'number' ? r.pid : undefined,
      commandLine: typeof r.commandLine === 'string' ? r.commandLine : undefined,
      lastUsedDaysAgo: Math.max(0, Number(r.lastUsedDaysAgo) || 0),
      reclaimableGB: Math.max(0, Number(r.reclaimableGB) || 0),
      safety:
        r.safety === 'safe' || r.safety === 'caution' || r.safety === 'active'
          ? r.safety
          : 'caution',
      duplicateOf: typeof r.duplicateOf === 'string' ? r.duplicateOf : undefined,
      projectSubBreakdown: subBreakdown && subBreakdown.length > 0 ? subBreakdown : undefined,
      description:
        typeof r.description === 'string' && r.description
          ? r.description
          : '通过本机快照导入检测到的 AI 资源项。',
      recommendedAction:
        r.recommendedAction === 'stop_process' ||
        r.recommendedAction === 'low_priority' ||
        r.recommendedAction === 'clean_files' ||
        r.recommendedAction === 'migrate_drive' ||
        r.recommendedAction === 'disable_startup'
          ? r.recommendedAction
          : 'clean_files',
    });
  }

  if (cleanedResources.length === 0) {
    return { ok: false, error: '快照中未包含任何有效的 AI 资源记录。' };
  }

  const hw = obj.hardware as Record<string, unknown>;
  const snapshot: SystemSnapshot = {
    id: typeof obj.id === 'string' ? obj.id : `imported-${Date.now()}`,
    label: typeof obj.label === 'string' ? obj.label : `本机导入 (${String(hw.hostname || 'Win11')})`,
    hardware: {
      hostname: typeof hw.hostname === 'string' ? hw.hostname : 'WIN11-LOCAL',
      osVersion: typeof hw.osVersion === 'string' ? hw.osVersion : 'Windows 11',
      cpuModel: typeof hw.cpuModel === 'string' ? hw.cpuModel : '未知处理器',
      gpuModel: typeof hw.gpuModel === 'string' ? hw.gpuModel : '未知显卡',
      npuModel: typeof hw.npuModel === 'string' ? hw.npuModel : '未检测到独立 NPU',
      totalVramGB: Math.max(1, Number(hw.totalVramGB) || 12),
      totalRamGB: Math.max(4, Number(hw.totalRamGB) || 32),
      systemDriveLetter:
        typeof hw.systemDriveLetter === 'string' ? hw.systemDriveLetter.slice(0, 1).toUpperCase() : 'C',
      systemDriveTotalGB: Math.max(64, Number(hw.systemDriveTotalGB) || 512),
      systemDriveUsedGB: Math.max(1, Number(hw.systemDriveUsedGB) || 320),
      dataDriveLetter:
        typeof hw.dataDriveLetter === 'string' ? hw.dataDriveLetter.slice(0, 1).toUpperCase() : 'D',
      dataDriveFreeGB: Math.max(1, Number(hw.dataDriveFreeGB) || 500),
      scannedAt:
        typeof hw.scannedAt === 'string'
          ? hw.scannedAt
          : new Date().toLocaleString('zh-CN', { hour12: false }),
      sourceLabel: '用户本机导入 JSON 快照',
    },
    resources: cleanedResources,
  };

  return { ok: true, snapshot };
}

export interface LocalFileEntry {
  name: string;
  size: number;
  relativePath: string;
  lastModified: number;
}

const AI_MODEL_EXTS = new Set([
  '.gguf',
  '.safetensors',
  '.onnx',
  '.pt',
  '.pth',
  '.ckpt',
  '.bin',
  '.mlmodel',
  '.tflite',
]);

/**
 * Analyze real local files chosen via browser directory input (<input webkitdirectory />).
 */
export function analyzeLocalDirectoryFiles(
  files: LocalFileEntry[]
): { ok: true; snapshot: SystemSnapshot; scannedFilesCount: number } | { ok: false; error: string } {
  if (!files || files.length === 0) {
    return { ok: false, error: '未选择任何文件。' };
  }

  const now = Date.now();
  const grouped = new Map<
    string,
    {
      bytes: number;
      fileCount: number;
      ext: string;
      latestModified: number;
      samplePath: string;
      detectedCategory: ResourceCategory;
      detectedHarness?: string;
      subMap: Map<string, number>;
    }
  >();

  for (const file of files) {
    const lowerPath = file.relativePath.toLowerCase();
    const lowerName = file.name.toLowerCase();
    const dotIdx = lowerName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';

    const isAiModel = AI_MODEL_EXTS.has(ext) || lowerName.includes('sha256-');
    const isHarnessPath =
      lowerPath.includes('.claude') ||
      lowerPath.includes('.codex') ||
      lowerPath.includes('.gemini') ||
      lowerPath.includes('promptfoo') ||
      lowerPath.includes('claude-dev') ||
      lowerPath.includes('roo-cline') ||
      lowerPath.includes('lm_eval') ||
      lowerPath.includes('harness_traces');
    const isAiProjectPath =
      lowerPath.includes('/.venv/') ||
      lowerPath.includes('/checkpoints/') ||
      lowerPath.includes('/vector_db/') ||
      lowerPath.includes('/chroma/') ||
      lowerPath.includes('/qdrant/') ||
      lowerPath.includes('/lancedb/') ||
      lowerPath.includes('/datasets/') ||
      lowerPath.includes('/wandb/') ||
      lowerPath.includes('/eval_logs/');
    const isCache =
      lowerPath.includes('cache') ||
      lowerPath.includes('pkgs') ||
      ext === '.whl' ||
      ext === '.conda';

    if (!isAiModel && !isHarnessPath && !isAiProjectPath && !isCache && file.size < 50 * 1024 * 1024) {
      continue;
    }

    const parts = file.relativePath.split('/').filter(Boolean);
    const topDir = parts[0] || 'SelectedFolder';
    const subDir = parts[1] || file.name;
    const key = isAiProjectPath ? topDir : `${topDir}/${subDir}`;

    let detectedCategory: ResourceCategory = 'models';
    let detectedHarness: string | undefined;

    if (isHarnessPath) {
      detectedCategory = 'harnesses';
      if (lowerPath.includes('.claude')) detectedHarness = 'Claude Code';
      else if (lowerPath.includes('.codex') || lowerPath.includes('.gemini')) detectedHarness = 'Codex / Gemini CLI';
      else if (lowerPath.includes('claude-dev') || lowerPath.includes('roo-cline')) detectedHarness = 'Cursor / Cline';
      else if (lowerPath.includes('promptfoo') || lowerPath.includes('lm_eval')) detectedHarness = 'lm-eval / Promptfoo';
      else detectedHarness = '多 Harness';
    } else if (isAiProjectPath) {
      detectedCategory = 'ai_projects';
      detectedHarness = 'AI 项目工作区';
    } else if (isCache) {
      detectedCategory = 'dev_cache';
    }

    const prev = grouped.get(key);
    if (prev) {
      prev.bytes += file.size;
      prev.fileCount += 1;
      prev.latestModified = Math.max(prev.latestModified, file.lastModified);
      prev.subMap.set(subDir, (prev.subMap.get(subDir) ?? 0) + file.size);
    } else {
      const subMap = new Map<string, number>();
      subMap.set(subDir, file.size);
      grouped.set(key, {
        bytes: file.size,
        fileCount: 1,
        ext: ext || 'dir',
        latestModified: file.lastModified,
        samplePath: file.relativePath.replace(/\//g, '\\'),
        detectedCategory,
        detectedHarness,
        subMap,
      });
    }
  }

  if (grouped.size === 0) {
    return {
      ok: false,
      error: `已扫描 ${files.length} 个文件，但未检测到常见 AI 模型权重（.gguf/.safetensors/.onnx/.pt/.bin）、Harness 目录（.claude/.codex/.gemini/promptfoo）或 AI 项目目录（.venv/checkpoints/vector_db）。`,
    };
  }

  const resources: AiResourceItem[] = [];
  let idx = 0;
  for (const [groupKey, info] of grouped.entries()) {
    const gb = round1(Math.max(0.05, info.bytes / (1024 ** 3)));
    const daysAgo = Math.max(0, Math.floor((now - info.latestModified) / (1000 * 60 * 60 * 24)));
    const isSafeClean = info.detectedCategory === 'dev_cache' || info.detectedCategory === 'harnesses';
    const breakdown: ProjectSubStorage[] = Array.from(info.subMap.entries())
      .map(([sub, b]) => ({
        label: `${sub}/`,
        sizeGB: round1(Math.max(0.05, b / (1024 ** 3))),
        reclaimable:
          sub.toLowerCase().includes('checkpoint') ||
          sub.toLowerCase().includes('log') ||
          sub.toLowerCase().includes('debug') ||
          sub.toLowerCase().includes('wandb') ||
          sub.toLowerCase().includes('session'),
      }))
      .sort((a, b) => b.sizeGB - a.sizeGB)
      .slice(0, 5);

    resources.push({
      id: `local-dir-${idx++}`,
      name:
        info.detectedCategory === 'ai_projects'
          ? `AI 项目文件夹：${groupKey} (${info.fileCount} 个文件)`
          : `${groupKey} (${info.fileCount} 个文件)`,
      provider: info.detectedHarness || info.ext.replace('.', '').toUpperCase() || 'LOCAL',
      harnessName: info.detectedHarness,
      category: info.detectedCategory,
      status: 'idle',
      diskGB: gb,
      vramGB: 0,
      ramGB: 0,
      cpuPercent: 0,
      npuPercent: 0,
      drive: 'C',
      path: `C:\\LocalScan\\${info.samplePath}`,
      lastUsedDaysAgo: daysAgo,
      reclaimableGB: isSafeClean || daysAgo >= 30 ? gb : round1(gb * 0.45),
      safety: isSafeClean ? 'safe' : 'caution',
      projectSubBreakdown: breakdown.length > 0 ? breakdown : undefined,
      description: `浏览器本地目录直扫检测结果：识别为「${CATEGORY_META[info.detectedCategory].label}」，共 ${info.fileCount} 个相关文件，最后修改于 ${daysAgo} 天前。`,
      recommendedAction: isSafeClean ? 'clean_files' : 'migrate_drive',
    });
  }

  resources.sort((a, b) => b.diskGB - a.diskGB);

  return {
    ok: true,
    scannedFilesCount: files.length,
    snapshot: {
      id: `browser-dir-${Date.now()}`,
      label: `本地目录直扫 (${resources.length} 项AI/Harness内容)`,
      hardware: {
        hostname: 'WIN11-BROWSER-SCAN',
        osVersion: 'Windows 11 (浏览器本地目录扫描)',
        cpuModel: '本地文件系统检测模式',
        gpuModel: '目录磁盘分析 (需运行 PS1 获取实时显存)',
        npuModel: '目录磁盘分析',
        totalVramGB: 16,
        totalRamGB: 32,
        systemDriveLetter: 'C',
        systemDriveTotalGB: 1000,
        systemDriveUsedGB: 500,
        dataDriveLetter: 'D',
        dataDriveFreeGB: 1000,
        scannedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
        sourceLabel: `本地目录实时分析 (${files.length} 个文件)`,
      },
      resources,
    },
  };
}

export function buildMarkdownReport(
  snapshot: SystemSnapshot,
  summary: SystemSummary,
  actions: AppliedAction[],
  config: OptimizationConfig
): string {
  const lines: string[] = [
    `# Windows 11 AI 资源占用分析报告`,
    ``,
    `- **设备名称**: ${snapshot.hardware.hostname}`,
    `- **操作系统**: ${snapshot.hardware.osVersion}`,
    `- **显卡 / NPU**: ${snapshot.hardware.gpuModel} / ${snapshot.hardware.npuModel}`,
    `- **扫描时间**: ${snapshot.hardware.scannedAt}`,
    ``,
    `## 一、核心资源占用对比`,
    ``,
    `| 资源维度 | 扫描基线 | 优化后当前值 | 已释放 / 减轻 |`,
    `| :--- | ---: | ---: | ---: |`,
    `| AI 总磁盘占用 | ${formatGB(summary.initialDiskGB)} | ${formatGB(summary.currentDiskGB)} | ${formatGB(summary.reclaimedDiskGB)} |`,
    `| 系统 C 盘 AI 占用 | ${formatGB(summary.initialCDriveAiGB)} | ${formatGB(summary.currentCDriveAiGB)} | ${formatGB(summary.reclaimedCDriveGB)} |`,
    `| GPU 显存占用 (VRAM) | ${formatGB(summary.initialVramGB)} | ${formatGB(summary.currentVramGB)} | ${formatGB(summary.reclaimedVramGB)} |`,
    `| 系统内存占用 (RAM) | ${formatGB(summary.initialRamGB)} | ${formatGB(summary.currentRamGB)} | ${formatGB(summary.reclaimedRamGB)} |`,
    ``,
    `## 二、分类占用明细`,
    ``,
    `| 类别 | 项数 | 磁盘占用 | 显存占用 | 内存占用 | 仍可清理 |`,
    `| :--- | ---: | ---: | ---: | ---: | ---: |`,
    ...summary.byCategory.map(
      (c) =>
        `| ${c.label} | ${c.itemCount} | ${formatGB(c.diskGB)} | ${formatGB(c.vramGB)} | ${formatGB(c.ramGB)} | ${formatGB(c.reclaimableGB)} |`
    ),
    ``,
    `## 三、多 Harness 与 AI 项目工作区汇总`,
    ``,
    `| Harness / 工作区 | 项数 | 磁盘占用 | 显存占用 | 内存占用 | 可清理空间 |`,
    `| :--- | ---: | ---: | ---: | ---: | ---: |`,
    ...summary.byHarness.map(
      (h) =>
        `| ${h.harnessName} | ${h.itemCount} | ${formatGB(h.diskGB)} | ${formatGB(h.vramGB)} | ${formatGB(h.ramGB)} | ${formatGB(h.reclaimableGB)} |`
    ),
    ``,
    `## 四、已生成的管理操作队列 (${actions.length} 项)`,
    ``,
    ...(actions.length > 0
      ? actions.map((a, i) => `${i + 1}. **${a.resourceName}** (\`${a.actionType}\`)\n   \`${a.command}\``)
      : ['暂未添加单条资源清理/结束操作。']),
    ``,
    `## 五、推荐系统配置参数`,
    ``,
    `- WSL2 内存上限: **${config.wslMaxRamGB} GB** (autoMemoryReclaim=gradual)`,
    `- Ollama 自动卸载时长: **${config.ollamaKeepAliveMin} 分钟**`,
    `- Ollama 最大并发驻留模型数: **${config.ollamaMaxLoadedModels}**`,
    `- 模型统一迁移目标盘: **${config.targetMigrationDrive}:\\AI_Models**`,
  ];

  return lines.join('\n');
}

export function buildHtmlReport(
  snapshot: SystemSnapshot,
  summary: SystemSummary,
  actions: AppliedAction[],
  config: OptimizationConfig
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const rows = summary.byCategory
    .map(
      (c) =>
        `<tr><td>${esc(c.label)}</td><td class="num">${c.itemCount}</td><td class="num">${formatGB(c.diskGB)}</td><td class="num">${formatGB(c.vramGB)}</td><td class="num">${formatGB(c.ramGB)}</td><td class="num">${formatGB(c.reclaimableGB)}</td></tr>`
    )
    .join('');

  const harnessRows = summary.byHarness
    .map(
      (h) =>
        `<tr><td>${esc(h.harnessName)}</td><td class="num">${h.itemCount}</td><td class="num">${formatGB(h.diskGB)}</td><td class="num">${formatGB(h.vramGB)}</td><td class="num">${formatGB(h.ramGB)}</td><td class="num">${formatGB(h.reclaimableGB)}</td></tr>`
    )
    .join('');

  const script = esc(generatePowerShellScript(actions, config));

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>Windows 11 AI 资源占用分析报告 - ${esc(snapshot.hardware.hostname)}</title>
<style>
  body { font-family: "Segoe UI", "Microsoft YaHei UI", sans-serif; color: #111827; max-width: 960px; margin: 32px auto; padding: 0 24px; line-height: 1.6; }
  h1 { font-size: 24px; margin-bottom: 4px; }
  .meta { color: #4B5563; font-size: 13px; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .card { border: 1px solid #E5E7EB; border-radius: 8px; padding: 14px; }
  .card .k { font-size: 12px; color: #6B7280; }
  .card .v { font-size: 20px; font-weight: 600; font-family: Consolas, monospace; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px; }
  th, td { border-bottom: 1px solid #E5E7EB; padding: 10px 8px; text-align: left; }
  .num { text-align: right; font-family: Consolas, monospace; }
  pre { background: #0F172A; color: #E2E8F0; padding: 16px; border-radius: 8px; overflow-x: auto; font-size: 12px; }
</style>
</head>
<body>
  <h1>Windows 11 AI 资源占用分析报告</h1>
  <div class="meta">${esc(snapshot.hardware.hostname)} · ${esc(snapshot.hardware.osVersion)} · ${esc(snapshot.hardware.gpuModel)} · 扫描于 ${esc(snapshot.hardware.scannedAt)}</div>
  <div class="grid">
    <div class="card"><div class="k">当前 AI 磁盘占用</div><div class="v">${formatGB(summary.currentDiskGB)}</div></div>
    <div class="card"><div class="k">当前显存占用</div><div class="v">${formatGB(summary.currentVramGB)}</div></div>
    <div class="card"><div class="k">当前内存占用</div><div class="v">${formatGB(summary.currentRamGB)}</div></div>
    <div class="card"><div class="k">已释放 / 减轻 C 盘</div><div class="v">${formatGB(summary.reclaimedDiskGB)} / ${formatGB(summary.reclaimedCDriveGB)}</div></div>
  </div>
  <h2>分类占用明细</h2>
  <table>
    <thead><tr><th>分类</th><th class="num">数量</th><th class="num">磁盘</th><th class="num">显存</th><th class="num">内存</th><th class="num">可清理</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <h2>多 Harness 与 AI 项目工作区汇总</h2>
  <table>
    <thead><tr><th>Harness / 工作区</th><th class="num">数量</th><th class="num">磁盘</th><th class="num">显存</th><th class="num">内存</th><th class="num">可清理</th></tr></thead>
    <tbody>${harnessRows}</tbody>
  </table>
  <h2>可执行 Windows 11 PowerShell 优化脚本</h2>
  <pre>${script}</pre>
</body>
</html>`;
}
