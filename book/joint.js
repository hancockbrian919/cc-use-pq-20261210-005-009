import { lot, profiles } from '../lot/catalog.js';
import { instruments, currentReadings } from '../qualification/readings.js';
import { qualify } from '../qualification/judge.js';
import { decisionAt, seal } from './releases.js';
import { integer, requireTruth, str } from '../qualification/values.js';

export const JOINT_METRICS = ['thickness', 'distortion'];

export function certCase(candidate) {
  const { digest, ...payload } = candidate;
  requireTruth(typeof digest === 'string' && digest === seal(payload),
    'storage', '联合复核记录校验值不一致', 500);
  return candidate;
}

function requireCase(ctx, code) {
  const c = ctx.getCase(code);
  requireTruth(c, 'case', '联合复核不存在', 404);
  return c;
}

function requireItem(c, itemId) {
  const item = c.items.find(row => row.id === itemId);
  requireTruth(item, 'item', '该复核项下没有这个批次', 404);
  return item;
}

function batchBrief(file) {
  const final = file.decisions.at(-1);
  return { revision: file.revision, number: final?.number ?? null, outcome: final?.outcome ?? null,
    dirty: !!final && final.evidenceRevision !== file.revision };
}

function liveBasis(item, file) {
  const scope = item.scope;
  if (scope.kind === 'decision') {
    return { state: 'frozen', anchorId: scope.readingId, number: scope.number };
  }
  const anchorId = scope.anchorId;
  const anchor = file.readings.find(row => row.id === anchorId);
  if (!anchor) return { state: 'missing', anchorId };
  const current = currentReadings(file).get(scope.unit + ':' + scope.metric);
  if (current?.id === anchorId) return { state: 'current', anchorId, currentId: anchorId };
  const immediate = file.readings.find(row => row.replaces === anchorId) ?? null;
  return { state: 'superseded', anchorId, replacementId: immediate?.id ?? null,
    currentId: current?.id ?? null };
}

export function caseView(c, ctx) {
  return {
    ...c,
    items: c.items.map(item => {
      const info = lot(item.batch);
      const file = ctx.getBatch(item.batch);
      return {
        ...item,
        batchTitle: info.title,
        batchLine: info.line,
        batchTeam: info.team,
        range: profiles[info.profile][c.metric],
        basis: liveBasis(item, file),
        brief: batchBrief(file),
      };
    }),
  };
}

function metricLabel(metric) {
  return metric === 'thickness' ? '厚度' : '翘曲';
}

function snapshotRow(row, state, range) {
  return { id: row.id, unit: row.unit, box: row.box, value: row.value, instrument: row.instrument,
    valid: row.valid, at: row.at, state, range: { min: range.min, max: range.max } };
}

function buildDecisionScope(sel, ctx, metric, instrument) {
  const batch = sel.batch;
  const file = ctx.getBatch(batch);
  const number = integer(Number(sel.number), 1, 999999, '签发编号');
  const decision = decisionAt(file, number);
  const readingId = integer(Number(sel.readingId ?? sel.readingIds?.[0]), 1, 999999, '读数编号');
  const entry = decision.readings.find(row => row.id === readingId);
  requireTruth(entry && entry.metric === metric && entry.instrument === instrument,
    'scope', '签发冻结证据中没有所选指标与设备的读数', 422);
  const finding = decision.evaluation.units.find(unit => unit.unit === entry.unit)
    .findings.find(row => row.metric === metric);
  const range = decision.evaluation.ranges[metric];
  return {
    kind: 'decision', number, outcome: decision.outcome, at: decision.at,
    digest: decision.digest, evidenceRevision: decision.evidenceRevision,
    unit: entry.unit, metric, readingId,
    snapshot: snapshotRow(entry, finding.status, range),
  };
}

function buildMeasurementsScope(sel, ctx, metric, instrument) {
  const batch = sel.batch;
  const info = lot(batch);
  const file = ctx.getBatch(batch);
  const ids = Array.isArray(sel.readingIds) ? sel.readingIds.map(Number) : [];
  requireTruth(ids.length >= 1 && ids.length <= 8 && ids.every(Number.isSafeInteger),
    'scope', '请给出明确的实测读数组');
  const rows = ids.map(id => file.readings.find(row => row.id === id));
  requireTruth(rows.every(Boolean), 'scope', '所选实测读数不存在', 404);
  requireTruth(rows.every(row => row.metric === metric && row.instrument === instrument),
    'scope', '所选读数与指标或设备不一致', 422);
  const active = currentReadings(file);
  for (const row of rows) {
    requireTruth(active.get(row.unit + ':' + metric)?.id === row.id,
      'scope', '只能把当前可见的实测选为证据组', 422);
  }
  const check = qualify(info, file);
  const range = profiles[info.profile][metric];
  const stateOf = row => check.units.find(unit => unit.unit === row.unit)
    .findings.find(finding => finding.metric === metric)?.status ?? 'missing';
  const anchor = rows[0];
  return {
    kind: 'measurements', unit: anchor.unit, metric,
    readingIds: ids, anchorId: anchor.id,
    snapshot: rows.map(row => snapshotRow(row, stateOf(row), range)),
  };
}

export const jointActions = {
  create(ctx, input, at) {
    requireTruth(JOINT_METRICS.includes(input.metric), 'metric', '只有厚度或翘曲可发起联合复核');
    requireTruth(Object.hasOwn(instruments, input.instrument) &&
      instruments[input.instrument].metric === input.metric, 'instrument', '设备不适用于该指标');
    const reviewer = str(input.reviewer, 28, '复盘员');
    const note = str(input.note, 160, '复核说明');
    const selections = Array.isArray(input.selections) ? input.selections : null;
    requireTruth(selections && selections.length >= 2 && selections.length <= 4,
      'selections', '联合复核须选择两到四个不同批次的证据');
    const batches = new Set();
    const items = selections.map((sel, index) => {
      const batch = sel?.batch;
      const info = lot(batch);
      requireTruth(info, 'batch', '批次不存在', 404);
      requireTruth(!batches.has(batch), 'selections', '同一批次在一笔联合复核中只能有一项');
      batches.add(batch);
      const scope = sel.kind === 'decision' ?
        buildDecisionScope(sel, ctx, input.metric, input.instrument) :
        buildMeasurementsScope(sel, ctx, input.metric, input.instrument);
      return {
        id: 'i' + (index + 1), seq: index + 1, batch, profile: info.profile,
        status: 'open', scope, claim: null, task: null, completion: null,
        reconfirmations: [],
        events: [{ at, type: 'item-created', actor: reviewer,
          detail: scope.kind === 'decision' ?
            `选定签发 #${scope.number} 的读数 #${scope.readingId}` :
            `选定明确实测组 ${scope.readingIds.map(id => '#' + id).join('、')}` }],
      };
    });
    const nextNumber = ctx.listCases().reduce((max, c) => Math.max(max, c.number), 0) + 1;
    const code = 'JR-' + String(nextNumber).padStart(2, '0');
    const c = {
      code, number: nextNumber, metric: input.metric, instrument: input.instrument,
      reviewer, note, createdAt: at, status: 'open', items,
      events: [{ at, type: 'created', actor: reviewer,
        detail: `发起联合复核：${items.map(item => item.batch).join('、')} 各一项` }],
    };
    ctx.saveCase(c);
    return caseView(c, ctx);
  },

  claim(ctx, input, at) {
    const c = requireCase(ctx, input.code);
    const item = requireItem(c, input.item);
    requireTruth(item.status === 'open', 'claim', '该项已被认领或已办结', 409,
      { status: item.status });
    const station = str(input.station, 40, '工位名称');
    const operator = str(input.operator, 28, '经办人');
    const anchorId = item.scope.kind === 'decision' ? item.scope.readingId : item.scope.anchorId;
    item.status = 'claimed';
    item.claim = { station, operator, at };
    item.task = {
      id: item.id + '-retest', type: 'retest', anchorReadingId: anchorId,
      instruction: `对 ${item.batch} ${item.scope.unit} 的${metricLabel(c.metric)}原读数 #${anchorId} ` +
        '用有效设备补查复测，登记时以该原读数为复测依据',
      createdAt: at, retestReadingId: null, completedAt: null,
    };
    const scopeText = item.scope.kind === 'decision' ?
      `承接签发 #${item.scope.number}（${item.scope.outcome === 'release' ? '放行' : '隔离'}）冻结证据读数 #${anchorId}` :
      `承接明确实测组锚点读数 #${anchorId}`;
    item.events.push({ at, type: 'claimed', actor: operator, detail: `${station} 认领：${scopeText}` });
    c.events.push({ at, type: 'claimed', actor: operator, detail: `${item.batch} 工位认领 ${item.id}` });
    ctx.saveCase(c);
    return caseView(c, ctx);
  },

  reconfirm(ctx, input, at) {
    const c = requireCase(ctx, input.code);
    const item = requireItem(c, input.item);
    requireTruth(item.status === 'open', 'reconfirm', '已承接的项按原承诺办理，不能重新确认', 409);
    requireTruth(item.scope.kind === 'measurements', 'reconfirm', '签发证据按原号冻结，无需重新确认');
    const reviewer = typeof input.reviewer === 'string' && input.reviewer.trim() ?
      str(input.reviewer, 28, '复盘员') : c.reviewer;
    const reason = typeof input.reason === 'string' && input.reason.trim() ?
      str(input.reason, 120, '重新确认说明') : '新事实改变了尚未承接的证据';
    const file = ctx.getBatch(item.batch);
    const current = currentReadings(file).get(item.scope.unit + ':' + c.metric);
    requireTruth(current, 'scope', '该批次已没有所选指标的当前读数', 422);
    requireTruth(current.instrument === c.instrument, 'instrument',
      '最新实测使用了不同设备，请按新设备重新打开概览', 422);
    const fromAnchorId = item.scope.anchorId;
    const changed = current.id !== fromAnchorId;
    if (changed) {
      const info = lot(item.batch);
      const check = qualify(info, file);
      const range = profiles[info.profile][c.metric];
      const state = check.units.find(unit => unit.unit === current.unit)
        .findings.find(finding => finding.metric === c.metric)?.status ?? 'missing';
      item.reconfirmations.push({ at, by: reviewer, reason, fromAnchorId, toAnchorId: current.id });
      item.scope.readingIds = [current.id];
      item.scope.anchorId = current.id;
      item.scope.snapshot = [snapshotRow(current, state, range)];
      item.events.push({ at, type: 'reconfirmed', actor: reviewer,
        detail: `重新确认：原锚点 #${fromAnchorId} 已被 #${current.id} 接替，按当前明确实测继续` });
      c.events.push({ at, type: 'reconfirmed', actor: reviewer,
        detail: `${item.batch} ${item.id} 证据锚点 #${fromAnchorId} → #${current.id}` });
    }
    ctx.saveCase(c);
    return caseView(c, ctx);
  },

  complete(ctx, input, at) {
    const c = requireCase(ctx, input.code);
    const item = requireItem(c, input.item);
    requireTruth(item.status === 'claimed' && item.task, 'complete', '只有已认领且收到补查任务的项可以核对', 409);
    const task = item.task;
    const file = ctx.getBatch(item.batch);
    let retest;
    if (input.retestReadingId !== undefined && input.retestReadingId !== null) {
      const id = integer(Number(input.retestReadingId), 1, 999999, '复测读数编号');
      retest = file.readings.find(row => row.id === id);
      requireTruth(retest, 'reading', '找不到本次补查复测读数', 404);
    } else {
      retest = currentReadings(file).get(item.scope.unit + ':' + c.metric);
    }
    const anchor = file.readings.find(row => row.id === task.anchorReadingId);
    requireTruth(anchor, 'reading', '承接的原读数已不在账册', 500);
    requireTruth(retest && retest.replaces === task.anchorReadingId, 'retest-link',
      '补查复测必须明确接替承接的原读数 #' + task.anchorReadingId, 422);
    requireTruth(retest.valid && retest.at > anchor.at, 'retest',
      '补查复测须为检测时间更晚的有效设备读数', 422);
    const check = qualify(lot(item.batch), file);
    task.retestReadingId = retest.id;
    task.completedAt = at;
    item.status = 'done';
    item.completion = {
      at, retestReadingId: retest.id, value: retest.value, instrument: retest.instrument,
      retestAt: retest.at, revision: file.revision, state: check.state,
      coverage: check.coverage, blockers: check.blockers,
    };
    item.events.push({ at, type: 'completed', actor: item.claim.operator,
      detail: `补查复测 #${retest.id} 已接住，放行核对状态为 ${check.state}` });
    c.events.push({ at, type: 'item-done', actor: item.claim.operator,
      detail: `${item.batch} ${item.id} 完成复测与核对（#${retest.id} · ${check.state}）` });
    ctx.saveCase(c);
    return caseView(c, ctx);
  },
};

export function jointCaseRead(ledger, code) {
  requireTruth(typeof code === 'string' && /^JR-\d{2,4}$/.test(code), 'code', '联合复核编号无效');
  const c = ledger.jointGet(code);
  requireTruth(c, 'case', '联合复核不存在', 404);
  return caseView(c, { getBatch: id => ledger.get(id), getCase: key => ledger.jointGet(key),
    listCases: () => ledger.jointList(), saveCase: () => { throw new Error('read-only'); } });
}

export function jointBoardRead(ledger, params) {
  const batch = params.get('batch') ?? '';
  requireTruth(!batch || lot(batch), 'batch', '批次不存在', 404);
  const ctx = { getBatch: id => ledger.get(id), getCase: key => ledger.jointGet(key),
    listCases: () => ledger.jointList(), saveCase: () => { throw new Error('read-only'); } };
  let cases = ledger.jointList().map(c => caseView(c, ctx));
  if (batch) cases = cases.map(c => ({ ...c, items: c.items.filter(item => item.batch === batch) }))
    .filter(c => c.items.length > 0);
  return { now: ledger.now(), batch: batch || null, cases };
}
