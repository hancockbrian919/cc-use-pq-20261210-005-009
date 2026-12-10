import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, brotliDecompressSync } from 'node:zlib';
import { openLedger } from '../book/ledger.js';
import { seedJoint, jointNow } from '../lot/joint.js';
import { overviewBoard } from '../book/overview.js';
import { reviewView } from '../book/reviews.js';
import { station } from '../server.js';

const clock = () => new Date(jointNow);

function jointLedger(filename = ':memory:') {
  const reg = openLedger(filename, clock);
  seedJoint(reg);
  return reg;
}

const createPayload = (overrides = {}) => ({
  metric: 'thickness', instrument: 'gauge',
  title: '四批厚度同类异常联合复核', reviewer: '复盘员 林岚', note: '测试发起',
  items: [
    { batch: 'P-021', anchor: { kind: 'decision', number: 1, readingId: 7 } },
    { batch: 'P-022', anchor: { kind: 'readings', readingIds: [4] } },
  ],
  ...overrides,
});

function retestRow(unit, replaces, value, at, reason = '联合复核补测') {
  return { unit, metric: 'thickness', instrument: 'gauge', at,
    value, analyst: '工位检验员', replaces, reason };
}

test('四批联览按各批自己的规格区分签发证据、当前检测与缺资料', () => {
  const reg = jointLedger();
  try {
    const board = overviewBoard(reg, 'thickness');
    assert.deepEqual(board.summary, { total: 4, available: 2, noData: 1, noValid: 1, issuedBatches: 1 });
    const byId = Object.fromEntries(board.batches.map(batch => [batch.id, batch]));
    assert.deepEqual(byId['P-021'].spec, { min: 980, max: 1020 });
    assert.deepEqual(byId['P-022'].spec, { min: 740, max: 780 });
    assert.deepEqual(byId['P-024'].spec, { min: 980, max: 1020 });
    const p21r7 = byId['P-021'].points.find(point => point.id === 7);
    assert.equal(p21r7.state, 'outlier');
    assert.equal(p21r7.value, 1026);
    assert.equal(p21r7.source.kind, 'decision');
    assert.equal(p21r7.source.number, 1);
    const p22r4 = byId['P-022'].points.find(point => point.id === 4);
    assert.equal(p22r4.state, 'outlier');
    assert.equal(p22r4.value, 792);
    assert.equal(p22r4.source, null);
    assert.equal(byId['P-023'].boardState, 'no-data');
    assert.deepEqual(byId['P-023'].points, []);
    assert.equal(byId['P-024'].boardState, 'no-valid');
    assert.equal(byId['P-024'].points[0].state, 'uncalibrated');
    assert.equal(byId['P-024'].points[0].value, 1004);
    assert.throws(() => overviewBoard(reg, 'visual'), { code: 'metric', status: 400 });
  } finally {
    reg.close();
  }
});

test('有效仪器的原超差记录能接住更晚复测，合格当前读数不得再被顶替', () => {
  const reg = jointLedger();
  try {
    const fixed = reg.perform('reading', 'P-021', 'joint-test-p21-retest',
      retestRow('T3', 7, 1005, '2026-12-06T09:10:00.000Z'));
    assert.equal(fixed.revision, 10);
    assert.equal(fixed.result.id, 10);
    assert.equal(fixed.result.replaces, 7);
    assert.throws(() => reg.perform('reading', 'P-021', 'joint-test-replace-pass',
      retestRow('T3', 10, 1006, '2026-12-06T09:20:00.000Z')), { code: 'retest', status: 422 });
    const p24 = reg.perform('reading', 'P-024', 'joint-test-p24-retest',
      { unit: 'T1', metric: 'thickness', instrument: 'gauge', at: '2026-12-06T09:00:00.000Z',
        value: 999, analyst: '何工', replaces: 1, reason: '过期备用仪复核' });
    assert.equal(p24.result.id, 2);
    assert.equal(p24.result.valid, true);
  } finally {
    reg.close();
  }
});

test('联合复核创建时冻结两批锚点，拒绝数量、重复批次、无效号与非异常证据', () => {
  const reg = jointLedger();
  try {
    const created = reg.performReview('review-create', 'jr-create-0001', createPayload());
    assert.equal(created.review.id, 'JR-0001');
    assert.equal(created.review.status, 'open');
    assert.equal(created.review.items[0].anchor.kind, 'decision');
    assert.equal(created.review.items[0].anchor.number, 1);
    assert.equal(created.review.items[0].anchor.readingId, 7);
    assert.equal(created.review.items[1].anchor.kind, 'readings');
    assert.deepEqual(created.review.items[1].anchor.readingIds, [4]);
    const replay = reg.performReview('review-create', 'jr-create-0001', createPayload());
    assert.equal(replay.replayed, true);
    assert.equal(reg.listReviews().length, 1);

    assert.throws(() => reg.performReview('review-create', 'jr-too-few',
      createPayload({ items: [createPayload().items[0]] })), { code: 'items' });
    assert.throws(() => reg.performReview('review-create', 'jr-dup-batch', createPayload({ items: [
      { batch: 'P-021', anchor: { kind: 'decision', number: 1, readingId: 7 } },
      { batch: 'P-021', anchor: { kind: 'readings', readingIds: [1] } },
    ] })), { code: 'item', status: 409 });
    assert.throws(() => reg.performReview('review-create', 'jr-bad-decision', createPayload({ items: [
      { batch: 'P-021', anchor: { kind: 'decision', number: 9, readingId: 7 } },
      createPayload().items[1],
    ] })), { code: 'decision', status: 404 });
    assert.throws(() => reg.performReview('review-create', 'jr-non-anomaly', createPayload({ items: [
      { batch: 'P-021', anchor: { kind: 'decision', number: 1, readingId: 1 } },
      createPayload().items[1],
    ] })), { code: 'evidence', status: 422 });
    assert.throws(() => reg.performReview('review-create', 'jr-mixed-device',
      createPayload({ instrument: 'flat' })), { code: 'instrument', status: 422 });
    assert.equal(reg.listReviews().length, 1);
  } finally {
    reg.close();
  }
});

test('认领锁定锚点、新事实重新确认、补测接住后各批可分别完成并关闭', () => {
  const reg = jointLedger();
  try {
    reg.performReview('review-create', 'jr-life-create', createPayload());
    assert.throws(() => reg.performReview('review-complete', 'jr-complete-too-early',
      { review: 'JR-0001', batch: 'P-021', verdict: 'checked', note: '未补测' }),
    { code: 'claim', status: 409 });
    reg.performReview('review-claim', 'jr-claim-p21',
      { review: 'JR-0001', batch: 'P-021', station: '甲线北侧工位', claimant: '沈工位' });
    assert.throws(() => reg.performReview('review-claim', 'jr-claim-p21-again',
      { review: 'JR-0001', batch: 'P-021', station: 'other', claimant: 'x' }),
    { code: 'claimed', status: 409 });

    reg.perform('reading', 'P-021', 'jr-life-p21-r10',
      retestRow('T3', 7, 1005, '2026-12-06T09:10:00.000Z'));
    let view = reviewView(reg, 'JR-0001');
    const p21 = view.items.find(item => item.batch === 'P-021');
    assert.equal(p21.anchor.readingId, 7);
    assert.equal(p21.basis.changed, true);
    assert.equal(p21.basis.pins[0].currentId, 10);
    assert.equal(p21.retest.id, 10);

    const done21 = reg.performReview('review-complete', 'jr-complete-p21',
      { review: 'JR-0001', batch: 'P-021', verdict: 'checked', note: '复测合格' });
    assert.equal(done21.review.items[0].state, 'done');
    assert.equal(done21.review.status, 'open');

    // P-022 尚未认领时新到一条接替 #4 的补测，依据漂移；复盘员重新确认但锚点不变。
    reg.perform('reading', 'P-022', 'jr-life-p22-r7',
      retestRow('T2', 4, 770, '2026-12-06T10:00:00.000Z', '联合复核期间新到补测（新事实）'));
    view = reviewView(reg, 'JR-0001');
    const p22 = view.items.find(item => item.batch === 'P-022');
    assert.equal(p22.basis.changed, true);
    assert.equal(p22.basis.pins[0].currentId, 7);
    assert.equal(p22.retest.id, 7);
    reg.performReview('review-reconfirm', 'jr-reconfirm-p22',
      { review: 'JR-0001', batch: 'P-022', by: '林岚', note: '原证据仍需核对，重新确认' });
    const reconfirmed = reg.getReview('JR-0001').items.find(item => item.batch === 'P-022');
    assert.equal(reconfirmed.state, 'pending');
    assert.deepEqual(reconfirmed.anchor.readingIds, [4]);
    assert.equal(reconfirmed.reconfirmations.length, 1);

    reg.performReview('review-claim', 'jr-claim-p22',
      { review: 'JR-0001', batch: 'P-022', station: '乙线南侧工位', claimant: '罗工位' });
    const closed = reg.performReview('review-complete', 'jr-complete-p22',
      { review: 'JR-0001', batch: 'P-022', verdict: 'checked', note: '核对完成' });
    assert.equal(closed.review.status, 'closed');
    assert.deepEqual(closed.review.items.map(item => item.state), ['done', 'done']);
    assert.throws(() => reg.performReview('review-complete', 'jr-complete-p22-again',
      { review: 'JR-0001', batch: 'P-022', verdict: 'checked', note: '' }),
    { code: 'claim', status: 409 });
  } finally {
    reg.close();
  }
});

test('联合复核写入 SQLite 后可跨进程重开，办理号重放不产生第二笔', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'pilot-review-persist-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'ledger.sqlite3');
  const first = jointLedger(file);
  first.performReview('review-create', 'jr-persist-create', createPayload());
  first.close();
  const second = openLedger(file, clock);
  try {
    const view = reviewView(second, 'JR-0001');
    assert.equal(view.items.length, 2);
    assert.equal(view.items[0].anchor.decisionDigest.length, 64);
    const replay = second.performReview('review-create', 'jr-persist-create', createPayload());
    assert.equal(replay.replayed, true);
    assert.equal(second.listReviews().length, 1);
  } finally {
    second.close();
  }
});

async function rawGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const request = http.request({ hostname: target.hostname, port: target.port,
      path: target.pathname + target.search, headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers,
        body: Buffer.concat(chunks) }));
    });
    request.on('error', reject);
    request.end();
  });
}

async function serveHttp(t) {
  const directory = await mkdtemp(join(tmpdir(), 'pilot-review-http-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const reg = jointLedger();
  const app = station(reg, directory);
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(async () => { await new Promise(resolve => app.close(resolve)); reg.close(); });
  return 'http://127.0.0.1:' + app.address().port;
}

test('HTTP 联览/复核接口贯通，旧单批分布与压缩协商保持可用', async t => {
  const origin = await serveHttp(t);
  const board = await (await fetch(origin + '/api/overview?metric=thickness')).json();
  assert.equal(board.batches.length, 4);
  assert.equal(board.summary.noData + board.summary.noValid, 2);

  const gzip = await rawGet(origin + '/api/overview?metric=thickness', { 'Accept-Encoding': 'gzip' });
  assert.equal(gzip.status, 200);
  assert.equal(gzip.headers['content-encoding'], 'gzip');
  assert.equal(JSON.parse(gunzipSync(gzip.body).toString('utf8')).batches.length, 4);
  const br = await rawGet(origin + '/api/overview?metric=thickness', { 'Accept-Encoding': 'br' });
  assert.equal(br.headers['content-encoding'], 'br');
  assert.equal(JSON.parse(brotliDecompressSync(br.body).toString('utf8')).summary.available, 2);
  const plain = await rawGet(origin + '/api/overview?metric=thickness', {});
  assert.equal(plain.headers['content-encoding'], undefined);

  const post = (path, request, data) => fetch(origin + '/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: null, request, data }),
  }).then(async response => ({ status: response.status, json: await response.json() }));

  const created = await post('review-create', 'http-jr-create-01', createPayload());
  assert.equal(created.status, 201);
  assert.equal(created.json.review.id, 'JR-0001');
  const list = await (await fetch(origin + '/api/reviews')).json();
  assert.equal(list.reviews.length, 1);
  assert.equal(list.reviews[0].counts.pending, 2);
  const detail = await (await fetch(origin + '/api/review?review=JR-0001')).json();
  assert.equal(detail.items.length, 2);

  const claim = await post('review-claim', 'http-jr-claim-21',
    { review: 'JR-0001', batch: 'P-021', station: '甲线工位', claimant: '沈' });
  assert.equal(claim.status, 201);
  assert.equal(claim.json.review.items[0].state, 'claimed');

  const oldChart = await (await fetch(origin + '/api/distribution?id=P-021&metric=thickness')).json();
  assert.equal(oldChart.points.at(-1).id, 7);
  const oldChartHistoric = await (await fetch(origin + '/api/distribution?id=P-021&metric=thickness&number=1')).json();
  assert.equal(oldChartHistoric.points.at(-1).value, 1026);

  const missing = await fetch(origin + '/api/review?review=JR-9999');
  assert.equal(missing.status, 404);
});
