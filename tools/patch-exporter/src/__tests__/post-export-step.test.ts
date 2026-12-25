import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postExportStep } from '../post-export-step';
import { validateExportRequirements } from '../selective-list';

const rules = {
  requirements: [
    ...Array.from({ length: 4 }, (_, i) => ({ label: `Metadata ${i}`, paths: [`meta${i}.json`] })),
    ...Array.from({ length: 36 }, (_, i) => ({ label: `Table ${i}`, paths: [`table${i}.json`] })),
  ],
  imageRequirementGroups: [{ label: 'Portraits', relativePath: 'portraits' }],
};

function withResult(fn: (dir: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-post-export-'));
  try { fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function addData(dir: string, metadataOnly = false) {
  for (const { paths } of rules.requirements.slice(0, metadataOnly ? 4 : undefined)) {
    fs.writeFileSync(path.join(dir, paths[0]), '{}');
  }
}

function addImages(dir: string) {
  fs.mkdirSync(path.join(dir, 'portraits'));
  fs.writeFileSync(path.join(dir, 'portraits', 'fixture.png'), 'fixture');
}

test('Text/Short and Small: metadata alone cannot enter site generation', () => withResult(dir => {
  addData(dir, true);
  for (const mode of ['Text', 'Small'] as const) {
    const report = validateExportRequirements(dir, mode, rules);
    assert.throws(() => postExportStep(report), /4\/40 required checks passed\. Missing: Table 0; .*export-validation\.txt/);
  }
}));

test('Text and Small can materialize without full-size media; Full requires both', () => withResult(dir => {
  addData(dir);
  for (const mode of ['Text', 'Small'] as const) {
    assert.equal(postExportStep(validateExportRequirements(dir, mode, rules)), 'materialize');
  }
  assert.throws(() => postExportStep(validateExportRequirements(dir, 'Full', rules)), /Missing: Portraits/);
  addImages(dir);
  assert.equal(postExportStep(validateExportRequirements(dir, 'Full', rules)), 'materialize');
}));

test('Pic requires an existing text snapshot even when all image groups are present', () => withResult(dir => {
  addImages(dir);
  assert.throws(() => postExportStep(validateExportRequirements(dir, 'Pic', rules)),
    /1\/41 required checks passed\..*Pic requires an existing complete text snapshot.*export-validation\.txt/);
}));

test('Pic materializes the existing text snapshot only when its image requirements also pass', () => withResult(dir => {
  addData(dir);
  assert.throws(() => postExportStep(validateExportRequirements(dir, 'Pic', rules)), /40\/41 required checks passed\. Missing: Portraits/);
  addImages(dir);
  assert.equal(postExportStep(validateExportRequirements(dir, 'Pic', rules)), 'materialize');
}));

test('analyzed raw inputs use their separate workflow', () => withResult(dir => {
  assert.equal(postExportStep(validateExportRequirements(dir, 'AdvancedMultype', rules)), 'analyze');
}));
