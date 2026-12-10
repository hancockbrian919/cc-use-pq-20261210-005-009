import { el, link, names, stages } from './ui.js';

export const DEVICE_LABEL = { gauge: '桌面测厚仪', expired: '备用测厚仪', flat: '平面检测台', lens: '目视检验台' };

export const ITEM_STATUS_TEXT = { open: '待工位认领', claimed: '工位已认领·补查中', done: '复测核对已完成' };
export const BASIS_TEXT = {
  frozen: '承接签发冻结证据（原号可查）',
  current: '承接的明确实测仍是当前证据',
  superseded: '原选证据已被新读数接替，依据变化',
  missing: '原锚点读数缺失',
};

export function itemBadge(item) {
  return el('span', { class: 'badge item-status-' + item.status, 'data-item-status': item.status },
    ITEM_STATUS_TEXT[item.status] ?? item.status);
}

// 渲染“这一项到底承接什么”：哪次签发，或哪一组明确实测，以及实际生效规格。
export function scopeBlock(item, metric) {
  const scope = item.scope;
  const range = item.range;
  const rangeText = '本批' + names[metric] + '实际规格 ' + range.min + '–' + range.max + ' µm';
  if (scope.kind === 'decision') {
    const snap = scope.snapshot;
    return el('div', { class: 'scope-block', 'data-scope-kind': 'decision', 'data-scope-anchor': scope.readingId },
      el('p', {}, '承接对象：正式签发 ', el('strong', {}, '#' + scope.number +
        '（' + (stages[scope.outcome] ?? scope.outcome) + '）'), ' 冻结的读数 #' + scope.readingId),
      el('p', { 'data-scope-value': snap.value }, '原值 ' + snap.value + ' µm · ' +
        (DEVICE_LABEL[snap.instrument] ?? snap.instrument) + ' · ' + snap.at + ' UTC'),
      el('p', { class: 'secondary' }, rangeText + '（签发评估内同一组边界）'),
      el('nav', { class: 'line' },
        link('查签发档案与凭据', { view: 'archive', id: item.batch, number: scope.number, reading: scope.readingId }),
        link('看该版冻结分布图', { view: 'chart', id: item.batch, number: scope.number, metric })),
      scope.digest ? el('p', { class: 'hash' }, '签发校验 ' + scope.digest.slice(0, 16) + '…') : null);
  }
  const anchors = scope.snapshot.map(row => '#' + row.id + '(' + row.value + ')').join('、');
  return el('div', { class: 'scope-block', 'data-scope-kind': 'measurements', 'data-scope-anchor': scope.anchorId },
    el('p', {}, '承接对象：一组明确实测 ', el('strong', {}, anchors),
      ' · 锚点读数 #' + scope.anchorId),
    el('p', { 'data-scope-value': scope.snapshot[0]?.value }, '锚点原值 ' + scope.snapshot[0]?.value +
      ' µm · ' + (DEVICE_LABEL[scope.snapshot[0]?.instrument] ?? scope.snapshot[0]?.instrument) +
      ' · ' + scope.snapshot[0]?.at + ' UTC'),
    el('p', { class: 'secondary' }, rangeText),
    item.reconfirmations.length ? el('ul', { class: 'reconfirm-log', 'data-reconfirm-log': '' },
      item.reconfirmations.map(event => el('li', {}, '重新确认：原锚点 #' + event.fromAnchorId +
        ' → #' + event.toAnchorId + '（' + event.at + ' · ' + event.by + ' · ' + event.reason + '）'))) : null,
    el('nav', { class: 'line' },
      link('打开该批检测录入', { view: 'input', id: item.batch, unit: scope.unit, metric }),
      link('打开单批分布图', { view: 'chart', id: item.batch, metric })));
}

export function claimBlock(item) {
  if (!item.claim) return null;
  return el('div', { class: 'claim-block', 'data-claim-by': item.claim.station },
    el('p', {}, '认领工位：', el('strong', {}, item.claim.station), ' · 经办人 ' + item.claim.operator),
    el('p', { class: 'secondary' }, '认领时间 ' + item.claim.at + ' UTC · 承诺范围以本次承接的证据为准，概览最新点不会自动顶替'));
}

export function completionBlock(item) {
  if (!item.completion) return null;
  const done = item.completion;
  return el('div', { class: 'completion-block', 'data-item-done': '', 'data-completion-state': done.state,
    'data-task-anchor': item.task?.anchorReadingId ?? null, 'data-retest-reading': done.retestReadingId },
    el('h3', {}, '复测与核对已完成'),
    el('p', {}, '补查复测读数 #' + done.retestReadingId + '：' + done.value + ' µm · ' +
      (DEVICE_LABEL[done.instrument] ?? done.instrument) + ' · ' + done.retestAt + ' UTC'),
    el('p', {}, '放行核对：', el('strong', { 'data-check-state': done.state }, stages[done.state] ?? done.state),
      ' · 证据修订 ' + done.revision + ' · 完整样件 ' + done.coverage.complete + '/' + done.coverage.minUnits),
    el('nav', { class: 'line' },
      link('质量员放行核对 / 新签发', { view: 'check', id: item.batch }),
      link('签发档案', { view: 'archive', id: item.batch })));
}

export function batchBriefLine(item) {
  const brief = item.brief;
  if (!brief?.number) return el('p', { class: 'secondary', 'data-batch-brief': '' }, '该批尚未正式签发');
  return el('p', { class: 'secondary', 'data-batch-brief': '' }, '该批最新签发 #' + brief.number +
    '（' + (stages[brief.outcome] ?? brief.outcome) + '）' + (brief.dirty ? ' · 其后有新增检验' : ''),
    link('查看签发 #' + brief.number, { view: 'archive', id: item.batch, number: brief.number }));
}

export function eventTimeline(events) {
  return el('ol', { class: 'timeline', 'data-events': '' },
    events.map(event => el('li', { 'data-event-type': event.type },
      el('span', { class: 'event-time' }, event.at), el('span', {}, event.detail))));
}
