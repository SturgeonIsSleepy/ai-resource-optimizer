import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeLocalDirectoryFiles,
  buildMarkdownReport,
  computeSystemSummary,
  createActionForResource,
  filterAndSortResources,
  generateOptimizations,
  generatePowerShellScript,
  parseSnapshotJson,
} from './analyzer';
import { DEFAULT_OPTIMIZATION_CONFIG, WORKSTATION_SNAPSHOT } from '../data/presets';

test('computeSystemSummary calculates baseline totals and multi-harness breakdown accurately', () => {
  const summary = computeSystemSummary(WORKSTATION_SNAPSHOT, []);
  assert.ok(summary.initialDiskGB > 450, 'Expected workstation AI disk usage over 450 GB');
  assert.equal(summary.initialDiskGB, summary.currentDiskGB);
  assert.equal(summary.reclaimedDiskGB, 0);
  assert.ok(summary.initialVramGB > 20, 'Expected baseline VRAM usage > 20 GB');
  assert.equal(summary.byCategory.length, 7);
  assert.equal(summary.duplicateModelCount, 1);
  assert.ok(summary.harnessCount >= 6, 'Expected at least 6 harnesses/workspaces aggregated');
  assert.ok(summary.aiProjectDiskGB > 90, 'Expected AI project folders storage > 90 GB');
  assert.ok(summary.byHarness.some((h) => h.harnessName === 'Claude Code'));
  assert.ok(summary.byHarness.some((h) => h.harnessName === 'AI 项目工作区'));
});

test('applying stop_process and clean_files reduces VRAM, RAM, and Disk usage', () => {
  const ollamaProc = WORKSTATION_SNAPSHOT.resources.find((r) => r.id === 'res-ollama-server')!;
  const dupModels = WORKSTATION_SNAPSHOT.resources.find((r) => r.id === 'res-lmstudio-dup')!;

  const stopAct = createActionForResource(ollamaProc, 'stop_process', DEFAULT_OPTIMIZATION_CONFIG);
  const cleanAct = createActionForResource(dupModels, 'clean_files', DEFAULT_OPTIMIZATION_CONFIG);

  const summary = computeSystemSummary(WORKSTATION_SNAPSHOT, [stopAct, cleanAct]);
  assert.equal(summary.reclaimedVramGB, ollamaProc.vramGB);
  assert.equal(summary.reclaimedRamGB, ollamaProc.ramGB);
  assert.equal(summary.reclaimedDiskGB, dupModels.reclaimableGB);
  assert.equal(summary.duplicateModelCount, 0);
});

test('migrating C drive models relieves C drive pressure without deleting total disk footprint', () => {
  const hfCache = WORKSTATION_SNAPSHOT.resources.find((r) => r.id === 'res-hf-hub-cache')!;
  const migrateAct = createActionForResource(hfCache, 'migrate_drive', DEFAULT_OPTIMIZATION_CONFIG);

  const summary = computeSystemSummary(WORKSTATION_SNAPSHOT, [migrateAct]);
  assert.equal(summary.reclaimedDiskGB, 0);
  assert.equal(summary.reclaimedCDriveGB, hfCache.diskGB);
  assert.ok(migrateAct.command.includes('robocopy'));
  assert.ok(migrateAct.command.includes('SymbolicLink'));
});

test('generateOptimizations detects multi-harness and AI project rules and reflects applied state', () => {
  const initialRecs = generateOptimizations(WORKSTATION_SNAPSHOT, [], DEFAULT_OPTIMIZATION_CONFIG);
  assert.ok(initialRecs.length >= 7);
  assert.ok(initialRecs.some((r) => r.id === 'opt-multi-harness-cleanup'));
  assert.ok(initialRecs.some((r) => r.id === 'opt-ai-projects-bloat'));
  assert.equal(initialRecs.every((r) => !r.applied), true);

  const dupItem = WORKSTATION_SNAPSHOT.resources.find((r) => r.id === 'res-lmstudio-dup')!;
  const cleanAct = createActionForResource(dupItem, 'clean_files', DEFAULT_OPTIMIZATION_CONFIG);
  const nextRecs = generateOptimizations(WORKSTATION_SNAPSHOT, [cleanAct], DEFAULT_OPTIMIZATION_CONFIG);
  const dupRec = nextRecs.find((r) => r.id === 'opt-dup-res-lmstudio-dup')!;
  assert.equal(dupRec.applied, true);
});

test('filterAndSortResources filters by category, harness, search query, and sorts descending', () => {
  const modelsOnly = filterAndSortResources(WORKSTATION_SNAPSHOT.resources, {
    category: 'models',
    harness: 'all',
    search: '',
    onlyActiveOrStartup: false,
    sortBy: 'diskGB',
    sortDir: 'desc',
  });
  assert.ok(modelsOnly.length >= 3);
  assert.equal(modelsOnly.every((r) => r.category === 'models'), true);
  assert.ok(modelsOnly[0].diskGB >= modelsOnly[1].diskGB);

  const claudeOnly = filterAndSortResources(WORKSTATION_SNAPSHOT.resources, {
    category: 'all',
    harness: 'Claude Code',
    search: '',
    onlyActiveOrStartup: false,
    sortBy: 'diskGB',
    sortDir: 'desc',
  });
  assert.ok(claudeOnly.length >= 2);
  assert.equal(claudeOnly.every((r) => r.harnessName === 'Claude Code'), true);

  const searchRes = filterAndSortResources(WORKSTATION_SNAPSHOT.resources, {
    category: 'all',
    harness: 'all',
    search: 'DeepSeek',
    onlyActiveOrStartup: false,
    sortBy: 'vramGB',
    sortDir: 'desc',
  });
  assert.ok(searchRes.length >= 2);
});

test('parseSnapshotJson validates strict schema and preserves harnessName and projectSubBreakdown', () => {
  const emptyRes = parseSnapshotJson('');
  assert.equal(emptyRes.ok, false);

  const badJson = parseSnapshotJson('{ broken');
  assert.equal(badJson.ok, false);

  const missingResources = parseSnapshotJson(JSON.stringify({ hardware: {} }));
  assert.equal(missingResources.ok, false);

  const validRes = parseSnapshotJson(JSON.stringify(WORKSTATION_SNAPSHOT));
  assert.equal(validRes.ok, true);
  if (validRes.ok) {
    assert.equal(validRes.snapshot.hardware.hostname, 'DESKTOP-WIN11-AI');
    assert.equal(validRes.snapshot.resources.length, WORKSTATION_SNAPSHOT.resources.length);
    const loraProj = validRes.snapshot.resources.find((r) => r.id === 'res-proj-lora-finetune');
    assert.ok(loraProj?.projectSubBreakdown && loraProj.projectSubBreakdown.length === 4);
  }
});

test('analyzeLocalDirectoryFiles classifies AI models, multi-harness folders, and AI project folders', () => {
  const nonAi = analyzeLocalDirectoryFiles([
    { name: 'notes.txt', size: 1200, relativePath: 'docs/notes.txt', lastModified: Date.now() },
  ]);
  assert.equal(nonAi.ok, false);

  const aiFiles = analyzeLocalDirectoryFiles([
    {
      name: 'deepseek-r1-14b.gguf',
      size: 9 * 1024 ** 3,
      relativePath: 'models/deepseek/deepseek-r1-14b.gguf',
      lastModified: Date.now() - 10 * 86400_000,
    },
    {
      name: 'session-01.jsonl',
      size: 1.2 * 1024 ** 3,
      relativePath: '.claude/projects/session-01.jsonl',
      lastModified: Date.now() - 2 * 86400_000,
    },
    {
      name: 'step-2000.safetensors',
      size: 6.4 * 1024 ** 3,
      relativePath: 'my-lora-repo/checkpoints/step-2000.safetensors',
      lastModified: Date.now() - 12 * 86400_000,
    },
    {
      name: 'torch-2.5.0-cu124.whl',
      size: 2.5 * 1024 ** 3,
      relativePath: 'pip-cache/wheels/torch-2.5.0-cu124.whl',
      lastModified: Date.now() - 40 * 86400_000,
    },
  ]);
  assert.equal(aiFiles.ok, true);
  if (aiFiles.ok) {
    assert.equal(aiFiles.snapshot.resources.length, 4);
    assert.ok(aiFiles.snapshot.resources.some((r) => r.category === 'harnesses' && r.harnessName === 'Claude Code'));
    assert.ok(aiFiles.snapshot.resources.some((r) => r.category === 'ai_projects'));
    assert.ok(aiFiles.snapshot.resources.some((r) => r.category === 'dev_cache'));
  }
});

test('generatePowerShellScript and buildMarkdownReport include multi-harness sections', () => {
  const script = generatePowerShellScript([], DEFAULT_OPTIMIZATION_CONFIG);
  assert.ok(script.includes('OLLAMA_KEEP_ALIVE'));
  assert.ok(script.includes('HF_HOME'));
  assert.ok(script.includes('.wslconfig'));

  const summary = computeSystemSummary(WORKSTATION_SNAPSHOT, []);
  const md = buildMarkdownReport(WORKSTATION_SNAPSHOT, summary, [], DEFAULT_OPTIMIZATION_CONFIG);
  assert.ok(md.includes('DESKTOP-WIN11-AI'));
  assert.ok(md.includes('多 Harness 与 AI 项目工作区汇总'));
  assert.ok(md.includes('Claude Code'));
});
