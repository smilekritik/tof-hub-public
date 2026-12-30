import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { runAdvancedMultype } from '../advanced-multype';

const temporaryDirs: string[] = [];

afterEach(() => {
  for (const dir of temporaryDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('Advanced Multype scanner', () => {
  it('keeps effect limits separate from dynamic magnitudes and unrelated objects in the same asset', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-policies-'));
    temporaryDirs.push(root);
    const inputDir = path.join(root, 'input');
    const outputDir = path.join(root, 'output');
    fs.mkdirSync(inputDir);
    const modifier = { Attribute: { AttributeName: 'Bonus' } };
    const policy = { StackLimitCount: 1, StackingType: 'AggregateByTarget', bDenyOverflowApplication: false };
    fs.writeFileSync(path.join(inputDir, 'Buff.json'), JSON.stringify([
      { Properties: { ...policy, ModuleExtraModifierInfos: [{ IsDynamicCalc: true, GameplayModifierInfo: modifier }] } },
      { Properties: { Modifiers: [modifier], StackLimitCount: 0 } },
      { Properties: { Modifiers: [modifier] } },
      { Properties: { CustomApplicationRequirement: [{ ...policy, GameplayModifierInfos: [modifier] }] } },
    ]));
    await runAdvancedMultype({ inputDir, outputDir, jobs: 1, linksOnly: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(outputDir, 'advanced-multype-progress.json'), 'utf8'));
    const record = JSON.parse(fs.readFileSync(path.join(outputDir, manifest.shards[0]), 'utf8'));
    assert.deepEqual(record.policies, { '/0/Properties': policy, '/1/Properties': { StackLimitCount: 0 } });
    assert.equal(record.modifiers[0][4].IsDynamicCalc, true);
  });

  it('keeps path collisions, repeated blocks and execution captures separate from Multype', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-links-'));
    temporaryDirs.push(root);
    const inputDir = path.join(root, 'input');
    const outputDir = path.join(root, 'output');
    const block = { Attribute: { AttributeName: 'Bonus' } };
    for (const folder of ['A', 'B']) {
      const dir = path.join(inputDir, 'Hotta', 'Content', folder);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'Buff.json'), JSON.stringify([{ Properties: {
        BuffObject: { AssetPathName: '/Game/A/Buff.Buff_C' },
        CustomApplicationRequirement: [{ GameplayModifierInfos: [block, block] }],
        Executions: [{ CalculationModifiers: [{
          CapturedAttribute: { AttributeToCapture: { AttributeName: 'Coefficient' } },
        }] }],
      } }]));
    }
    const result = await runAdvancedMultype({ inputDir, outputDir, jobs: 1, linksOnly: true });
    assert.deepEqual(result.mapping, { NoModule: { Bonus: ['Buff.json'] } });
    const manifest = JSON.parse(fs.readFileSync(path.join(outputDir, 'advanced-multype-progress.json'), 'utf8'));
    const records = manifest.shards.map((file: string) => JSON.parse(fs.readFileSync(path.join(outputDir, file), 'utf8')));
    assert.equal(records[0].asset, 'Hotta/Content/A/Buff');
    assert.equal(records[1].asset, 'Hotta/Content/B/Buff');
    assert.deepEqual(records[1].links, [['/0/Properties/BuffObject/AssetPathName', records[0].asset]]);
    assert.equal(records[0].modifiers.length, 2);
    assert.equal(records[0].modifiers[1][0], '/0/Properties/CustomApplicationRequirement/0/GameplayModifierInfos/1');
    assert.equal(records[0].executions[0][1], 'Coefficient');
  });

  it('extracts module mappings and explains an entity-name guess', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tof-advanced-multype-'));
    temporaryDirs.push(root);
    const inputDir = path.join(root, 'input');
    const outputDir = path.join(root, 'output');
    const referenceDir = path.join(root, 'references');
    fs.mkdirSync(inputDir, { recursive: true });
    fs.mkdirSync(referenceDir, { recursive: true });

    fs.writeFileSync(path.join(inputDir, 'GE_ArtifactSSR005_BeAtkUp.json'), JSON.stringify([
      {
        Properties: {
          ModuleExtraModifierInfos: [
            {
              ModuleExtraType: 'ModuleExtraType_CardPassive',
              GameplayModifierInfo: { Attribute: { AttributeName: 'FinalDamageBeExtraUpMult' } },
            },
          ],
        },
      },
    ]));
    fs.writeFileSync(path.join(root, 'export-version.json'), JSON.stringify({ version: '9.9.9', clientName: 'Test client' }));
    fs.writeFileSync(path.join(referenceDir, 'relics.json'), JSON.stringify({
      items: [{ id: 'artifact_ssr_005', name_en: 'Spacetime Rift', name_ru: 'Пространственно-временной разрыв' }],
    }));

    const result = await runAdvancedMultype({ inputDir, outputDir, referenceDir, jobs: 2 });

    assert.deepEqual(
      result.mapping.ModuleExtraType_CardPassive.FinalDamageBeExtraUpMult,
      ['GE_ArtifactSSR005_BeAtkUp.json'],
    );
    const candidate = result.guesses['GE_ArtifactSSR005_BeAtkUp.json'].candidates[0];
    assert.equal(candidate.label, 'Spacetime Rift');
    assert.equal(candidate.entityId, 'artifact_ssr_005');
    assert.equal(candidate.confidence, 0.98);
    assert.equal(fs.existsSync(path.join(outputDir, 'multype_ai_guesses.json')), true);
    const scan = JSON.parse(fs.readFileSync(path.join(outputDir, 'multype-scan.json'), 'utf8'));
    assert.equal(scan.gameVersion, '9.9.9');
    assert.equal(scan.clientName, 'Test client');
  });
});
