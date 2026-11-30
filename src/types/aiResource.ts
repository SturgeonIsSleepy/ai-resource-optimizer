export type ResourceCategory =
  | 'models'
  | 'harnesses'
  | 'ai_projects'
  | 'processes'
  | 'dev_cache'
  | 'system_ai'
  | 'desktop_apps';

export type ResourceStatus =
  | 'running'
  | 'idle'
  | 'startup'
  | 'stopped'
  | 'cleaned'
  | 'migrated'
  | 'disabled';

export type SafetyLevel = 'safe' | 'caution' | 'active';

export type ActionType =
  | 'stop_process'
  | 'low_priority'
  | 'clean_files'
  | 'migrate_drive'
  | 'disable_startup';

export interface ProjectSubStorage {
  label: string;
  sizeGB: number;
  reclaimable?: boolean;
}

export interface AiResourceItem {
  id: string;
  name: string;
  provider: string;
  harnessName?: string;
  category: ResourceCategory;
  status: ResourceStatus;
  diskGB: number;
  vramGB: number;
  ramGB: number;
  cpuPercent: number;
  npuPercent: number;
  drive: string;
  path: string;
  pid?: number;
  commandLine?: string;
  lastUsedDaysAgo: number;
  reclaimableGB: number;
  safety: SafetyLevel;
  duplicateOf?: string;
  projectSubBreakdown?: ProjectSubStorage[];
  description: string;
  recommendedAction?: ActionType;
}

export interface HardwareProfile {
  hostname: string;
  osVersion: string;
  cpuModel: string;
  gpuModel: string;
  npuModel: string;
  totalVramGB: number;
  totalRamGB: number;
  systemDriveLetter: string;
  systemDriveTotalGB: number;
  systemDriveUsedGB: number;
  dataDriveLetter: string;
  dataDriveFreeGB: number;
  scannedAt: string;
  sourceLabel: string;
}

export interface SystemSnapshot {
  id: string;
  label: string;
  hardware: HardwareProfile;
  resources: AiResourceItem[];
}

export interface AppliedAction {
  id: string;
  resourceId: string;
  resourceName: string;
  actionType: ActionType;
  targetDrive?: string;
  diskSavedGB: number;
  cDriveSavedGB: number;
  vramSavedGB: number;
  ramSavedGB: number;
  command: string;
  timestamp: string;
}

export interface OptimizationConfig {
  wslMaxRamGB: number;
  ollamaKeepAliveMin: number;
  ollamaMaxLoadedModels: number;
  targetMigrationDrive: string;
  redirectHfHome: boolean;
  redirectOllamaModels: boolean;
  disableCopilotStartup: boolean;
}

export interface OptimizationRecommendation {
  id: string;
  title: string;
  severity: 'high' | 'medium' | 'low';
  category: ResourceCategory | 'config';
  summary: string;
  impactText: string;
  diskGainGB: number;
  cDriveGainGB: number;
  vramGainGB: number;
  ramGainGB: number;
  affectedResourceIds: string[];
  actionType: ActionType;
  applied: boolean;
}

export interface CategorySummary {
  category: ResourceCategory;
  label: string;
  itemCount: number;
  diskGB: number;
  vramGB: number;
  ramGB: number;
  reclaimableGB: number;
  color: string;
}

export interface HarnessSummary {
  harnessName: string;
  itemCount: number;
  diskGB: number;
  vramGB: number;
  ramGB: number;
  reclaimableGB: number;
}

export interface SystemSummary {
  initialDiskGB: number;
  currentDiskGB: number;
  initialCDriveAiGB: number;
  currentCDriveAiGB: number;
  initialVramGB: number;
  currentVramGB: number;
  initialRamGB: number;
  currentRamGB: number;
  currentCpuPercent: number;
  currentNpuPercent: number;
  reclaimableDiskGB: number;
  reclaimedDiskGB: number;
  reclaimedCDriveGB: number;
  reclaimedVramGB: number;
  reclaimedRamGB: number;
  runningProcessCount: number;
  startupEnabledCount: number;
  duplicateModelCount: number;
  harnessCount: number;
  aiProjectDiskGB: number;
  byCategory: CategorySummary[];
  byHarness: HarnessSummary[];
}

export type SortField = 'diskGB' | 'vramGB' | 'ramGB' | 'lastUsedDaysAgo';

export interface ResourceFilterState {
  category: ResourceCategory | 'all';
  harness: string | 'all';
  search: string;
  onlyActiveOrStartup: boolean;
  sortBy: SortField;
  sortDir: 'desc' | 'asc';
}

export type NavSection =
  | 'overview'
  | 'manager'
  | 'optimize'
  | 'report'
  | 'scanner';
