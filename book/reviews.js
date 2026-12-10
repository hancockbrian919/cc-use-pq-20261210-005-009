import { lot, profiles } from '../lot/catalog.js';
import { instruments, currentReadings } from '../qualification/readings.js';
import { Invalid, requireTruth, str } from '../qualification/values.js';
import { decisionAt } from './releases.js';

export const REVIEW_METRICS = ['thickness', 'distortion'];
const MAX_ITEMS = 8;

function optionalText(value, max, label) {
  if (value == null || value === '') return '';
  return str(value, max, label);
}

function specOf(batch, metric) {
  const info = lot(batch);
  requireTruth(info, 'batch', '批次不存在', 404);
  const spec = profiles[info.profile]?.[metric];
  requireTruth(spec, 'metric', '只有数值指标可发起联览复核', 400);
  return { info, spec: { min: spec.min, max: spec.max } };
}

export function rowStatus(row, spec, metric) {
  if (!row.valid) return 'uncalibrated';
  if (metric === 'visual') return row.value === 'clear' ? 'pass' : 'outlier';
  return row.value >= spec.min && row.value <= spec.max ? 'pass' : 'outlier';
}

function frozenEntry(row) {
  return { id: row.id, unit: row.unit, box: row.box, metric: row.metric, instrument: row.instrument,
    value: row.value, valid: row.valid, at: row.at, recordedAt: row.recordedAt,
    analyst: row.analyst, replaces: row.replaces ?? null, reason: row.reason ?? null };
}

function checkDevice(metric, instrument) {
  requireTruth(typeof instrument === 'string' && Object.hasOwn(instruments, instrument) &&
    instruments[instrument].metric === metric, 'instrument', '联览范围须指定该指标的同一设备', 422);
}

// 把前端选定的证据引用冻结成复核项锚点。锚点一旦写入，后续概览出现的新点不会替换它。
function buildAnchor(store, raw, metric, instrument) {
  requireTruth(raw && typeof raw === 'object', 'anchor', '证据锚点格式无效', 400);
  const batch = raw.batch;
  const { spec } = specOf(batch, metric);
  checkDevice(metric, instrument);
  const kind = raw.anchor?.kind;

  if (kind === 'decision') {
    const number = raw.anchor.number;
    const readingId = raw.anchor.readingId;
    requireTruth(Number.isSafeInteger(number) && number >= 1, 'decision', '签发编号无效', 400);
    requireTruth(Number.isSafeInteger(readingId) && readingId >= 1, 'reading', '读数编号无效', 400);
    const file = store.get(batch);
    const decision = decisionAt(file, number);
    const entry = decision.readings.find(row => row.id === readingId);
    requireTruth(entry, 'reading', '所选读数不在该次签发的冻结证据中', 404);
    requireTruth(entry.metric === metric, 'metric', '证据指标与联览指标不一致', 422);
    requireTruth(entry.instrument === instrument, 'instrument', '所选证据不属于联览设备范围', 422);
    return { kind: 'decision', number: decision.number, outcome: decision.outcome,
      decisionDigest: decision.digest, evidenceRevision: decision.evidenceRevision,
      readingId: entry.id, unit: entry.unit,
      entry: frozenEntry(entry), spec, status: rowStatus(entry, spec, metric),
      anomaly: rowStatus(entry, spec, metric) !== 'pass' };
  }

  if (kind === 'readings') {
    const ids = raw.anchor.readingIds;
    requireTruth(Array.isArray(ids) && ids.length >= 1 && ids.length <= 8,
      'reading', '每组明确实测至少包含一条读数', 400);
    const file = store.get(batch);
    const entries = ids.map(id => {
      requireTruth(Number.isSafeInteger(id) && id >= 1, 'reading', '读数编号无效', 400);
      const row = file.readings.find(item => item.id === id);
      requireTruth(row, 'reading', '所选实测读数不存在', 404);
      requireTruth(row.metric === metric, 'metric', '证据指标与联览指标不一致', 422);
      requireTruth(row.instrument === instrument, 'instrument', '所选证据不属于联览设备范围', 422);
      return frozenEntry(row);
    });
    const statuses = entries.map(entry => rowStatus(entry, spec, metric));
    return { kind: 'readings', readingIds: entries.map(entry => entry.id), unit: entries[0].unit,
      entries, spec, status: statuses[0], anomaly: statuses.some(status => status !== 'pass') };
  }

  throw new Invalid('anchor', '证据锚点类型无效', 400);
}

function anchorPrimaryId(item) {
  return item.anchor.kind === 'decision' ? item.anchor.readingId : item.anchor.readingIds[0];
}

// 依据当前账册计算锚点是否已被更新的读数接替（只用于展示与重新确认，不改写锚点）。
export function basisOf(store, item) {
  const file = store.get(item.batch);
  const pinnedIds = item.anchor.kind === 'decision' ? [item.anchor.readingId] : item.anchor.readingIds;
  const current = currentReadings(file);
  const pins = pinnedIds.map(readingId => {
    const pinned = file.readings.find(row => row.id === readingId);
    const active = pinned ? current.get(pinned.unit + ':' + pinned.metric) : null;
    const changed = !active || active.id !== readingId;
    return { readingId, changed, currentId: active?.id ?? null,
      current: active ? { id: active.id, value: active.value, valid: active.valid,
        instrument: active.instrument, at: active.at } : null };
  });
  return { changed: pins.some(pin => pin.changed), pins };
}

function retestOf(store, item) {
  const file = store.get(item.batch);
  const primary = anchorPrimaryId(item);
  const replacements = file.readings.filter(row => row.replaces === primary)
    .sort((a, b) => a.id - b.id);
  const retest = replacements.at(-1) ?? null;
  if (!retest) return null;
  const { spec } = specOf(item.batch, REVIEW_METRICS.includes(item.metric) ? item.metric : 'thickness');
  return { id: retest.id, value: retest.value, valid: retest.valid, instrument: retest.instrument,
    at: retest.at, analyst: retest.analyst, reason: retest.reason ?? '',
    status: rowStatus(retest, spec, item.metric) };
}

function batchBrief(store, batch) {
  const file = store.get(batch);
  const latest = file.decisions.at(-1) ?? null;
  return { revision: file.revision, decisionCount: file.decisions.length,
    latestDecision: latest ? { number: latest.number, outcome: latest.outcome,
      evidenceRevision: latest.evidenceRevision } : null };
}

export function createReview(store, input, at) {
  const metric = input.metric;
  requireTruth(REVIEW_METRICS.includes(metric), 'metric', '只有厚度或翘曲可发起联合复核', 400);
  const instrument = str(input.instrument, 24, '设备范围');
  checkDevice(metric, instrument);
  const rawItems = input.items;
  requireTruth(Array.isArray(rawItems) && rawItems.length >= 2 && rawItems.length <= MAX_ITEMS,
    'items', '联合复核须选择两批至八批的证据', 400);
  const reviewer = str(input.reviewer, 28, '复盘员');
  const title = str(input.title, 80, '复核标题');
  const note = optionalText(input.note, 200, '复核说明');

  const batches = new Set();
  const items = rawItems.map(raw => {
    const batch = str(raw.batch, 12, '批次');
    const info = lot(batch);
    requireTruth(info, 'batch', '批次不存在', 404);
    requireTruth(!batches.has(batch), 'item', '同一批次在一笔联合复核中只能有一个复核项', 409);
    batches.add(batch);
    const anchor = buildAnchor(store, raw, metric, instrument);
    requireTruth(anchor.anomaly, 'evidence', batch + ' 所选证据在该批规格下不是异常，不能发起异常联合复核', 422);
    return {
      batch, title: info.title, profile: info.profile, line: info.line, team: info.team,
      anchor, state: 'pending', createdAt: at,
      claim: null, reconfirmations: [], completion: null, retestLinkedAt: null,
      events: [{ type: 'created', at, by: reviewer, note: '' }],
    };
  });

  const seq = store.listReviews().length + 1;
  return {
    id: 'JR-' + String(seq).padStart(4, '0'), seq, revision: 1,
    metric, instrument, title, reviewer, note, at, status: 'open', items,
  };
}

export function claimItem(store, input, at) {
  const review = store.getReview(str(input.review, 40, '复核单号'));
  requireTruth(review, 'review', '联合复核不存在', 404);
  const batch = str(input.batch, 12, '批次');
  const item = review.items.find(candidate => candidate.batch === batch);
  requireTruth(item, 'item', '该批不在这笔联合复核中', 404);
  requireTruth(item.state === 'pending', 'claimed', '该批复核已经认领，不能重复认领', 409);
  const station = str(input.station, 40, '工位');
  const claimant = str(input.claimant, 28, '认领人');
  item.state = 'claimed';
  item.claim = { station, claimant, at };
  item.events.push({ type: 'claimed', at, by: claimant, note: '工位 ' + station + ' 认领，承接锁定证据' });
  review.revision += 1;
  return review;
}

export function reconfirmItem(store, input, at) {
  const review = store.getReview(str(input.review, 40, '复核单号'));
  requireTruth(review, 'review', '联合复核不存在', 404);
  const batch = str(input.batch, 12, '批次');
  const item = review.items.find(candidate => candidate.batch === batch);
  requireTruth(item, 'item', '该批不在这笔联合复核中', 404);
  requireTruth(item.state === 'pending', 'reconfirm', '已承接的复核项按原承诺办理，无需复盘员重新确认', 409);
  const by = str(input.by, 28, '复盘员');
  const note = str(input.note, 160, '重新确认说明');
  const basis = basisOf(store, item);
  item.reconfirmations.push({ by, note, at, basisChanged: basis.changed });
  item.reconfirmedAt = at;
  item.events.push({ type: 'reconfirmed', at, by, note, basisChanged: basis.changed });
  review.revision += 1;
  return review;
}

export function completeItem(store, input, at) {
  const review = store.getReview(str(input.review, 40, '复核单号'));
  requireTruth(review, 'review', '联合复核不存在', 404);
  const batch = str(input.batch, 12, '批次');
  const item = review.items.find(candidate => candidate.batch === batch);
  requireTruth(item, 'item', '该批不在这笔联合复核中', 404);
  requireTruth(item.state === 'claimed', 'claim', '只有已认领的工位才能完成复核', 409);
  const verdict = input.verdict === 'escalated' ? 'escalated' : 'checked';
  const note = optionalText(input.note, 160, '核对说明');
  const retest = retestOf(store, item);
  requireTruth(retest, 'retest', '尚未接住针对锁定原证据的补测读数，不能完成核对', 422);
  requireTruth(retest.valid, 'retest', '补测必须来自有效设备', 422);
  item.completion = { at, note, verdict, retestReadingId: retest.id,
    retestStatus: retest.status, retestValue: retest.value,
    station: item.claim.station, claimant: item.claim.claimant };
  item.state = 'done';
  item.events.push({ type: 'completed', at, by: item.claim.claimant,
    note: '复测 #' + retest.id + ' 核对：' + (retest.status === 'pass' ? '符合规格' : '仍超差') +
      (note ? '；' + note : '') });
  if (review.items.every(candidate => candidate.state === 'done')) review.status = 'closed';
  review.revision += 1;
  return review;
}

export const reviewActions = {
  'review-create': createReview,
  'review-claim': claimItem,
  'review-reconfirm': reconfirmItem,
  'review-complete': completeItem,
};

export function reviewSummary(review) {
  const counts = { pending: 0, claimed: 0, done: 0 };
  for (const item of review.items) counts[item.state] += 1;
  return { id: review.id, seq: review.seq, title: review.title, metric: review.metric,
    instrument: review.instrument, reviewer: review.reviewer, at: review.at,
    status: review.status, revision: review.revision, counts,
    batches: review.items.map(item => item.batch) };
}

// 读取复核单时附加实时依据漂移、补测接住情况与批次最新签发，锚点本身保持冻结。
export function reviewView(store, id) {
  const review = store.getReview(id);
  requireTruth(review, 'review', '联合复核不存在', 404);
  return { ...review, items: review.items.map(item => ({
    ...item,
    basis: basisOf(store, item),
    retest: retestOf(store, item),
    batchState: batchBrief(store, item.batch),
  })) };
}

export function listReviewViews(store) {
  return { reviews: store.listReviews().map(reviewSummary).toReversed() };
}
