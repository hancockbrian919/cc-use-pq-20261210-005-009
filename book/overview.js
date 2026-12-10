import { batchIds, cohortIds, lot, profiles } from '../lot/catalog.js';
import { qualify, distribution } from '../qualification/judge.js';
import { requireTruth } from '../qualification/values.js';

function specRange(batch, metric) {
  const spec = profiles[batch.profile][metric];
  return { min: spec.min, max: spec.max };
}

// 单个批次在同一数值指标下的联览切片：点来自当前裁决读数，规格始终取该批自己的产品规则。
// 列表只携带定位异常所需字段；原值凭据在明细/复核锚点中按编号另查。
function batchBoard(ledger, id, metric) {
  const info = lot(id);
  const file = ledger.get(id);
  const check = qualify(info, file);
  const series = distribution(check, metric);
  const byId = new Map(file.readings.map(row => [row.id, row]));
  const latest = file.decisions.at(-1) ?? null;

  const sourceOf = point => {
    if (!latest) return null;
    const finding = latest.evaluation.units
      .find(unit => unit.unit === point.unit)?.findings.find(row => row.metric === metric);
    if (finding?.id !== point.id) return null;
    return { kind: 'decision', number: latest.number, outcome: latest.outcome };
  };

  const points = series.points.map(point => {
    const row = byId.get(point.id) ?? null;
    return { id: point.id, unit: point.unit, box: point.box, value: point.value,
      state: point.state, instrument: row?.instrument ?? null, source: sourceOf(point) };
  });

  const metricRecords = file.readings.filter(row => row.metric === metric);
  const validPoints = points.filter(point => byId.get(point.id)?.valid);
  const issuedPoints = points.filter(point => point.source);
  const missingUnits = check.units
    .filter(unit => unit.findings.find(finding => finding.metric === metric)?.id == null)
    .map(unit => unit.unit);

  // no-data：该指标一条记录都没有；no-valid：有记录但当前裁决读数没有有效设备；
  // available：至少有一条有效裁决读数（其中可能混有过期设备点或已签发证据）。
  const boardState = metricRecords.length === 0 ? 'no-data' :
    validPoints.length === 0 ? 'no-valid' : 'available';

  return {
    id, profile: info.profile, title: info.title, line: info.line, team: info.team, date: info.date,
    metric, spec: specRange(info, metric), boardState, missingUnits,
    latest: latest ? { number: latest.number, outcome: latest.outcome } : null,
    counts: { points: points.length, valid: validPoints.length,
      anomalous: points.filter(p => p.state === 'outlier' || p.state === 'uncalibrated').length,
      issued: issuedPoints.length },
    points,
  };
}

export function overviewBoard(ledger, metric, scope = 'cohort') {
  requireTruth(['thickness', 'distortion'].includes(metric), 'metric', '只有数值试验可绘制分布');
  const ids = scope === 'all' ? batchIds : cohortIds;
  const batches = ids.map(id => batchBoard(ledger, id, metric));
  const summary = {
    total: batches.length,
    available: batches.filter(b => b.boardState === 'available').length,
    noData: batches.filter(b => b.boardState === 'no-data').length,
    noValid: batches.filter(b => b.boardState === 'no-valid').length,
    issuedBatches: batches.filter(b => b.counts.issued > 0).length,
  };
  return { metric, scope, summary, batches };
}
