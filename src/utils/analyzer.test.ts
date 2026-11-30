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

test('computeSystemSummary calculates baseline totals accurately', () => {
  const summary = computeSystemSummary(WORKSTATION_SNAPSHOT, []);
  assert.ok(summary.initialDiskGB > 300, 'Expected workstation AI disk usage over 300 GB');
  assert.equal(summary.initialDiskGB, summary.currentDiskGB);
  assert.equal(summary.reclaimedDiskGB, 0);
  assert.ok(summary.initialVramGB > 20, 'Expected baseline VRAM usage > 20 GB');
  assert.equal(summary.byCategory.length, 5);
  assert.equal(summary.duplicateModelCount, 1);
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

test('generateOptimizations detects actionable rules and reflects applied state', () => {
  const initialRecs = generateOptimizations(WORKSTATION_SNAPSHOT, [], DEFAULT_OPTIMIZATION_CONFIG);
  assert.ok(initialRecs.length >= 5);
  assert.equal(initialRecs.every((r) => !r.applied), true);

  const dupItem = WORKSTATION_SNAPSHOT.resources.find((r) => r.id === 'res-lmstudio-dup')!;
  const cleanAct = createActionForResource(dupItem, 'clean_files', DEFAULT_OPTIMIZATION_CONFIG);
  const nextRecs = generateOptimizations(WORKSTATION_SNAPSHOT, [cleanAct], DEFAULT_OPTIMIZATION_CONFIG);
  const dupRec = nextRecs.find((r) => r.id === 'opt-dup-res-lmstudio-dup')!;
  assert.equal(dupRec.applied, true);
});

test('filterAndSortResources filters by category, search query, and sorts descending', () => {
  const modelsOnly = filterAndSortResources(WORKSTATION_SNAPSHOT.resources, {
    category: 'models',
    search: '',
    onlyActiveOrStartup: false,
    sortBy: 'diskGB',
    sortDir: 'desc',
  });
  assert.ok(modelsOnly.length >= 3);
  assert.equal(modelsOnly.every((r) => r.category === 'models'), true);
  assert.ok(modelsOnly[0].diskGB >= modelsOnly[1].diskGB);

  const searchRes = filterAndSortResources(WORKSTATION_SNAPSHOT.resources, {
    category: 'all',
    search: 'DeepSeek',
    onlyActiveOrStartup: false,
    sortBy: 'vramGB',
    sortDir: 'desc',
  });
  assert.ok(searchRes.length >= 2);
});

test('parseSnapshotJson validates strict schema and rejects malformed input', () => {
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
  }
});

test('analyzeLocalDirectoryFiles groups real AI weights and rejects unrelated tiny files', () => {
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
      name: 'torch-2.5.0-cu124.whl',
      size: 2.5 * 1024 ** 3,
      relativePath: 'pip-cache/wheels/torch-2.5.0-cu124.whl',
      lastModified: Date.now() - 40 * 86400_000,
    },
  ]);
  assert.equal(aiFiles.ok, true);
  if (aiFiles.ok) {
    assert.equal(aiFiles.snapshot.resources.length, 2);
    assert.equal(aiFiles.snapshot.resources[0].category, 'models');
    assert.equal(aiFiles.snapshot.resources[1].category, 'dev_cache');
  }
});

test('generatePowerShellScript and buildMarkdownReport produce valid output', () => {
  const script = generatePowerShellScript([], DEFAULT_OPTIMIZATION_CONFIG);
  assert.ok(script.includes('OLLAMA_KEEP_ALIVE'));
  assert.ok(script.includes('HF_HOME'));
  assert.ok(script.includes('.wslconfig'));

  const summary = computeSystemSummary(WORKSTATION_SNAPSHOT, []);
  const md = buildMarkdownReport(WORKSTATION_SNAPSHOT, summary, [], DEFAULT_OPTIMIZATION_CONFIG);
  assert.ok(md.includes('DESKTOP-WIN11-AI'));
  assert.ok(md.includes('Windows 11 AI 资源占用分析报告'));
});
