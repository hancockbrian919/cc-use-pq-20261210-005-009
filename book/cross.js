import { lot, profiles, sampleBox } from '../lot/catalog.js';
import { instruments, currentReadings } from '../qualification/readings.js';
import { qualify } from '../qualification/judge.js';
import { requireTruth } from '../qualification/values.js';

export const CROSS_BATCHES = ['P-023', 'P-024', 'P-025', 'P-026'];

function findingMap(check) {
  const map = new Map();
  for (const unit of check.units) {
    for (const finding of unit.findings) map.set(unit.unit + ':' + finding.metric, finding);
  }
  return map;
}

// 四批同类指标/设备概览：每个批次使用自己产品规则的规格边界，
// 点按证据来源分为“已用于正式签发 / 仅当前可见检测”，批次可缺所选指标的有效读数。
export function crossOverview(ledger, params) {
  const metric = params.get('metric') ?? 'thickness';
  requireTruth(['thickness', 'distortion'].includes(metric), 'metric', '只有数值试验可跨批绘制');
  const instrumentKey = params.get('instrument') || (metric === 'thickness' ? 'gauge' : 'flat');
  requireTruth(Object.hasOwn(instruments, instrumentKey) &&
    instruments[instrumentKey].metric === metric, 'instrument', '设备不适用于该指标');
  const requested = (params.get('batches') ?? CROSS_BATCHES.join(','))
    .split(',').map(value => value.trim().toUpperCase()).filter(Boolean);
  requireTruth(requested.length >= 1 && requested.length <= 8, 'batches', '概览批次数量无效');
  const batchIds = [...new Set(requested)];
  for (const id of batchIds) requireTruth(lot(id), 'batch', '批次不存在', 404);

  const batches = batchIds.map(id => {
    const info = lot(id);
    const range = profiles[info.profile][metric];
    const file = ledger.get(id);
    const active = currentReadings(file);
    const check = qualify(info, file);
    const findings = findingMap(check);

    // 任一正式签发的冻结裁决中把该读数作为裁决依据，即“已用于正式签发”。
    const issued = new Map();
    for (const decision of file.decisions) {
      for (const unit of decision.evaluation.units) {
        for (const finding of unit.findings) {
          if (finding.metric === metric && finding.id !== null) {
            issued.set(finding.id, { number: decision.number, outcome: decision.outcome });
          }
        }
      }
    }

    const allCurrent = profiles[info.profile].units.map(unit =>
      active.get(unit + ':' + metric)).filter(Boolean);
    const validOnMetric = allCurrent.filter(row => row.valid);
    const points = profiles[info.profile].units.map(unit => {
      const row = active.get(unit + ':' + metric);
      if (!row || row.instrument !== instrumentKey) return null;
      const finding = findings.get(unit + ':' + metric);
      const reference = issued.get(row.id) ?? null;
      return {
        id: row.id, unit, box: sampleBox(unit), value: row.value,
        state: finding?.status ?? 'missing', issued: reference ? reference.number : null,
      };
    }).filter(Boolean);

    const issuedCount = points.filter(row => row.issued !== null).length;
    let status;
    if (issuedCount) status = 'issued';
    else if (points.length) status = 'current';
    else if (validOnMetric.length) status = 'other-device';
    else status = 'empty';

    return {
      id, title: info.title, line: info.line, team: info.team,
      range: { min: range.min, max: range.max }, status,
      pointCount: points.length,
      anomalyCount: points.filter(row => row.state === 'outlier' || row.state === 'uncalibrated').length,
      points,
    };
  });

  return {
    metric, instrument: instrumentKey, instrumentName: instruments[instrumentKey].name,
    now: ledger.now(), batches,
  };
}
