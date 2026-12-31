import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeBlueprintCode, encodeBlueprintCode } from '../data/blueprints';
import { createDefaultProfile } from '../storage/Persistence';
import {
  ReplayRecorder,
  parseReplayJson,
  sampleReplayFrame,
  serializeReplayJson,
} from './ReplayTheater';

test('ReplayRecorder serializes, parses, samples, and rejects malformed JSON safely', () => {
  const rec = new ReplayRecorder(2);
  rec.maybeRecordFrame(0.2, { t: 0.2, entities: [], shots: [] });
  rec.maybeRecordFrame(0.2, { t: 0.4, entities: [], shots: [] });
  rec.recordChapter({ t: 0.4, killerName: 'OP-1', victimName: 'BOT-1', isHeadshot: true });

  const replay = rec.buildReplay({
    mode: 'TDM',
    mapId: 'drydock',
    durationSec: 0.4,
    playerKills: 1,
    playerDeaths: 0,
    victory: true,
  });
  const json = serializeReplayJson(replay);
  const parsed = parseReplayJson(json);
  assert.ok(parsed);
  assert.equal(parsed.frames.length, 2);
  assert.equal(parsed.chapters.length, 1);
  assert.equal(sampleReplayFrame(parsed, 0.3)?.t, 0.4);

  assert.equal(parseReplayJson('{broken'), null);
  assert.equal(parseReplayJson(JSON.stringify({ schema: 99 })), null);
  assert.equal(parseReplayJson(JSON.stringify({ schema: 1, mode: 'INVALID', mapId: 'drydock', frames: [{ t: 0, entities: [] }] })), null);
});

test('blueprint encode/decode round-trips loadout config and rejects tampered codes', () => {
  const slot = {
    ...createDefaultProfile().loadouts[0],
    weaponWear: 0.45,
    reticleShape: 'circle_dot' as const,
    reticleColor: '#22d3ee',
  };
  const code = encodeBlueprintCode(slot);
  assert.ok(code.startsWith('MRDN-'));

  const decoded = decodeBlueprintCode(code);
  assert.ok(decoded);
  assert.equal(decoded.primaryWeapon, slot.primaryWeapon);
  assert.equal(decoded.weaponWear, 0.45);
  assert.equal(decoded.reticleShape, 'circle_dot');
  assert.equal(decoded.reticleColor, '#22d3ee');

  assert.equal(decodeBlueprintCode('INVALID-CODE'), null);
  assert.equal(decodeBlueprintCode('MRDN-fake_gun-iron-standard-standard-none-standard-matte_carbon'), null);
});
