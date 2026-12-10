import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLedger } from '../book/ledger.js';
import { seedCross, crossStamp } from '../lot/cross-fixtures.js';
import { crossOverview } from '../book/cross.js';
import { jointBoardRead, jointCaseRead } from '../book/joint.js';
import { station } from '../server.js';

const clock = () => new Date(crossStamp);
const open = () => openLedger(':memory:', clock);
const params = obj => new URLSearchParams(obj);
const p024Rt10 = { unit: 'T3', metric: 'thickness', instrument: 'gauge', value: 1031,
  at: '2026-12-08T08:30:00.000Z', analyst: '另一检验员', replaces: 7, reason: '加测仍超上限' };
const p024Rt11 = { unit: 'T3', metric: 'thickness', instrument: 'gauge', value: 1006,
  at: '2026-12-09T14:00:00.000Z', analyst: '罗工', replaces: 10, reason: '联合复核补查' };
const p026Rt13 = { unit: 'T3', metric: 'thickness', instrument: 'gauge', value: 768,
  at: '2026-12-08T10:00:00.000Z', analyst: '高工', replaces: 7, reason: '联合复核补查' };
const createPayload = () => ({
  metric: 'thickness', instrument: 'gauge', reviewer: '林岚', note: '两批联合复核',
  selections: [
    { batch: 'P-024', kind: 'measurements', readingIds: [7] },
    { batch: 'P-026', kind: 'decision', number: 1, readingId: 7 },
  ],
});

test('四批概览按各批自己的规格区分已签发、当前检测与缺资料', () => {
  const ledger = open();
  seedCross(ledger);
  const ov = crossOverview(ledger, params({ metric: 'thickness', instrument: 'gauge' }));
  const by = Object.fromEntries(ov.batches.map(b => [b.id, b]));
  assert.deepEqual(Object.fromEntries(ov.batches.map(b => [b.id, b.status])),
    { 'P-023': 'current', 'P-024': 'current', 'P-025': 'empty', 'P-026': 'issued' });
  assert.deepEqual(by['P-024'].range, { min: 980, max: 1020 });
  assert.deepEqual(by['P-026'].range, { min: 740, max: 780 });
  const p24 = by['P-024'].points.find(p => p.unit === 'T3');
  assert.deepEqual(p24, { id: 7, unit: 'T3', box: 'B', value: 1036, state: 'outlier', issued: null });
  const p26 = by['P-026'].points.find(p => p.unit === 'T3');
  assert.equal(p26.value, 791);
  assert.equal(p26.state, 'outlier');
  assert.equal(p26.issued, 1);
  const dt = crossOverview(ledger, params({ metric: 'distortion', instrument: 'flat' }));
  const d25 = dt.batches.find(b => b.id === 'P-025');
  assert.equal(d25.status, 'current');
  assert.equal(d25.points.length, 2);
  assert.deepEqual(d25.range, { min: 0, max: 35 });
  assert.throws(() => crossOverview(ledger, params({ metric: 'visual' })), { code: 'metric', status: 400 });
  assert.throws(() => crossOverview(ledger, params({ metric: 'thickness', instrument: 'flat' })),
    { code: 'instrument', status: 400 });
  ledger.close();
});

test('有效仪器的超差原记录可由更晚有效复测接替，合格读数不能再被替换', () => {
  const ledger = open();
  seedCross(ledger);
  const r10 = ledger.perform('reading', 'P-024', 'retest-ext-10', p024Rt10);
  assert.equal(r10.result.id, 10);
  assert.equal(r10.result.valid, true);
  const r11 = ledger.perform('reading', 'P-024', 'retest-final-11', p024Rt11);
  assert.equal(r11.result.id, 11);
  assert.throws(() => ledger.perform('reading', 'P-024', 'retest-pass-again', {
    unit: 'T3', metric: 'thickness', instrument: 'gauge', value: 1000,
    at: '2026-12-09T15:00:00.000Z', analyst: 'x', replaces: 11, reason: '再测',
  }), { code: 'retest', status: 422 });
  assert.throws(() => ledger.perform('reading', 'P-024', 'retest-same-time', {
    ...p024Rt11, at: p024Rt11.at, replaces: 11,
  }), { code: 'retest', status: 422 });
  ledger.close();
});

test('联合复核全生命周期：发起、分别认领、补查核对、重新确认、新签发与重放', () => {
  const ledger = open();
  seedCross(ledger);
  assert.equal(jointBoardRead(ledger, params({})).cases.length, 0);

  const created = ledger.performJoint('create', 'jr-create-1', createPayload());
  assert.equal(created.replayed, false);
  const vm = created.result;
  assert.equal(vm.code, 'JR-01');
  assert.deepEqual(vm.items.map(i => [i.id, i.batch, i.status]),
    [['i1', 'P-024', 'open'], ['i2', 'P-026', 'open']]);
  assert.throws(() => ledger.performJoint('create', 'jr-create-dup-batch', {
    ...createPayload(),
    selections: [
      { batch: 'P-024', kind: 'measurements', readingIds: [7] },
      { batch: 'P-024', kind: 'measurements', readingIds: [1] },
    ],
  }), { code: 'selections' });
  assert.throws(() => ledger.performJoint('create', 'jr-create-bad-scope', {
    ...createPayload(),
    selections: [createPayload().selections[0],
      { batch: 'P-026', kind: 'decision', number: 9, readingId: 7 }],
  }), { code: 'decision', status: 404 });

  const replay = ledger.performJoint('create', 'jr-create-1', createPayload());
  assert.equal(replay.replayed, true);
  assert.equal(replay.result.code, 'JR-01');
  assert.throws(() => ledger.performJoint('create', 'jr-create-1', { ...createPayload(), note: '改了' }),
    { code: 'request', status: 409 });

  // P-026 先认领、补查、核对，质量员随后形成新签发 #2
  ledger.performJoint('claim', 'jr-claim-a', { code: 'JR-01', item: 'i2', station: '曲面试制组·P-026工位', operator: '高工' });
  assert.throws(() => ledger.performJoint('claim', 'jr-claim-a-again',
    { code: 'JR-01', item: 'i2', station: '其他工位', operator: 'x' }), { code: 'claim', status: 409 });
  assert.throws(() => ledger.performJoint('complete', 'jr-complete-a-early',
    { code: 'JR-01', item: 'i1' }), { code: 'complete', status: 409 });
  ledger.perform('reading', 'P-026', 'jr-a-retest-13', p026Rt13);
  const doneA = ledger.performJoint('complete', 'jr-complete-a', { code: 'JR-01', item: 'i2' });
  assert.equal(doneA.result.items[1].status, 'done');
  assert.equal(doneA.result.items[1].completion.state, 'eligible');
  assert.equal(doneA.result.items[1].completion.retestReadingId, 13);
  ledger.perform('sign', 'P-026', 'jr-sign-p026-2',
    { expected: 13, outcome: 'release', inspector: '沈质量', note: '授权新签发' });

  // 新事实让未承接的 P-024 项失去依据，复盘员重新确认
  ledger.perform('reading', 'P-024', 'jr-ext-b-10', p024Rt10);
  const stale = jointCaseRead(ledger, 'JR-01');
  assert.equal(stale.items[0].basis.state, 'superseded');
  assert.equal(stale.items[0].basis.replacementId, 10);
  assert.throws(() => ledger.performJoint('reconfirm', 'jr-reconfirm-a',
    { code: 'JR-01', item: 'i2' }), { code: 'reconfirm', status: 409 });
  const reconfirmed = ledger.performJoint('reconfirm', 'jr-reconfirm-b',
    { code: 'JR-01', item: 'i1', reviewer: '林岚' });
  assert.equal(reconfirmed.result.items[0].scope.anchorId, 10);
  assert.equal(reconfirmed.result.items[0].reconfirmations[0].fromAnchorId, 7);

  // P-024 工位按重新确认的锚点认领并完成
  ledger.performJoint('claim', 'jr-claim-b',
    { code: 'JR-01', item: 'i1', station: '曲面试制组·P-024工位', operator: '罗工' });
  assert.equal(jointCaseRead(ledger, 'JR-01').items[0].task.anchorReadingId, 10);
  ledger.perform('reading', 'P-024', 'jr-b-retest-11', p024Rt11);
  const doneB = ledger.performJoint('complete', 'jr-complete-b', { code: 'JR-01', item: 'i1' });
  assert.equal(doneB.result.items[0].status, 'done');
  assert.equal(doneB.result.items[0].completion.state, 'eligible');
  ledger.perform('sign', 'P-024', 'jr-sign-p024-1',
    { expected: 11, outcome: 'release', inspector: '沈质量', note: '闭环签发' });

  // 原签发与原复核号均可按原号查验，且互不改写
  const p026 = ledger.get('P-026');
  assert.equal(p026.decisions[0].number, 1);
  assert.equal(p026.decisions[0].outcome, 'hold');
  assert.equal(p026.decisions[0].readings.find(r => r.id === 7).value, 791);
  assert.equal(p026.decisions[1].number, 2);
  const board26 = jointBoardRead(ledger, params({ batch: 'P-026' }));
  assert.equal(board26.cases.length, 1);
  assert.equal(board26.cases[0].items[0].status, 'done');
  assert.equal(board26.cases[0].items[0].claim.station, '曲面试制组·P-026工位');
  assert.equal(jointBoardRead(ledger, params({})).cases[0].items.length, 2);
  assert.throws(() => jointCaseRead(ledger, 'JR-99'), { code: 'case', status: 404 });
  ledger.close();
});

test('联合复核账册落盘后重开仍可按原号查验且校验值完整', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'pilot-joint-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'joint.sqlite3');
  const ledger = openLedger(file, clock);
  seedCross(ledger);
  ledger.performJoint('create', 'persist-create-1', createPayload());
  ledger.close();
  const reopened = openLedger(file, clock);
  try {
    const vm = jointCaseRead(reopened, 'JR-01');
    assert.equal(vm.code, 'JR-01');
    assert.equal(vm.items.length, 2);
    assert.equal(vm.items[1].scope.number, 1);
  } finally {
    reopened.close();
  }
});

async function serve(t) {
  const folder = await mkdtemp(join(tmpdir(), 'pilot-joint-http-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const ledger = openLedger(join(folder, 'x.sqlite3'), clock);
  seedCross(ledger);
  const app = station(ledger, folder);
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(async () => { await new Promise(resolve => app.close(resolve)); ledger.close(); });
  const origin = 'http://127.0.0.1:' + app.address().port;
  const get = path => fetch(origin + path);
  const post = (path, request, data) => fetch(origin + path, { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request, data }) });
  return { origin, get, post };
}

test('HTTP 贯通跨批概览与 joint/* 办件路由', async t => {
  const { get, post } = await serve(t);
  const overview = await (await get('/api/cross-overview?metric=thickness&instrument=gauge')).json();
  assert.equal(overview.batches.length, 4);
  const created = await post('/api/joint/create', 'http-create-1', createPayload());
  assert.equal(created.status, 201);
  const body = await created.json();
  assert.equal(body.result.code, 'JR-01');
  const board = await (await get('/api/joint-board?batch=P-024')).json();
  assert.equal(board.cases[0].items[0].batch, 'P-024');
  const claim = await post('/api/joint/claim', 'http-claim-1',
    { code: 'JR-01', item: 'i1', station: 'P-024工位', operator: '罗工' });
  assert.equal(claim.status, 201);
  const claimBody = await claim.json();
  assert.equal(claimBody.result.items[0].status, 'claimed');
  const bad = await post('/api/joint/nope', 'http-bad-1', {});
  assert.equal(bad.status, 404);
  const badBody = await bad.json();
  assert.equal(badBody.code, 'action');
});
