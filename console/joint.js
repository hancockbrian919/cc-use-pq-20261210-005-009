import { el, link, title } from './ui.js';
import { BASIS_TEXT, batchBriefLine, claimBlock, completionBlock, eventTimeline, itemBadge, scopeBlock } from './joint-shared.js';

function itemCard(item, code, { writeJoint, report, reload }) {
  const basisStale = item.status === 'open' && item.basis.state === 'superseded';
  const basisText = (BASIS_TEXT[item.basis.state] ?? item.basis.state) +
    (item.basis.state === 'superseded' && item.basis.replacementId ?
      '（接替读数 #' + item.basis.replacementId + '）' : '');
  const reconfirm = el('button', { type: 'button', 'data-reconfirm': item.id,
    onclick: async () => {
      reconfirm.disabled = true;
      try {
        await writeJoint('reconfirm', { code, item: item.id, reviewer: null });
        await reload();
      } catch (error) {
        report(error.message, true);
        reconfirm.disabled = false;
      }
    } }, '重新确认该项');
  return el('section', { class: 'card joint-item', 'data-joint-item': item.id, 'data-case': code,
    'data-batch': item.batch, 'data-item-status': item.status, 'data-basis': item.basis.state },
    el('div', { class: 'cross-head' },
      el('h2', {}, item.batch + ' · ' + item.batchTitle + '（' + item.batchTeam + '）'),
      itemBadge(item)),
    el('p', { class: 'secondary' }, item.batchLine + ' · 第 ' + item.seq + ' 项'),
    scopeBlock(item, item.scope.metric),
    el('p', { class: 'basis-line ' + (basisStale ? 'warning' : 'secondary'), 'data-basis-line': '' },
      basisText),
    basisStale ? el('div', { class: 'line' }, reconfirm,
      el('span', { class: 'warning' }, '新事实使这份未承接复核失去原依据，重新确认后工位才可按新锚点认领。')) : null,
    claimBlock(item),
    item.task ? el('div', { class: 'task-block', 'data-task': item.task.id, 'data-task-anchor': item.task.anchorReadingId },
      el('h3', {}, '必须补查的复验'),
      el('p', {}, item.task.instruction),
      item.task.completedAt ? el('p', { 'data-task-done': item.task.retestReadingId },
        '补查已于 ' + item.task.completedAt + ' 完成，复测读数 #' + item.task.retestReadingId) :
        el('p', { class: 'secondary' }, '等待 ' + item.claim.station + ' 在工位接办台登记复测并核对。')) : null,
    completionBlock(item),
    batchBriefLine(item),
    el('details', { class: 'item-events' }, el('summary', {}, '本项办理记录（' + item.events.length + '）'),
      eventTimeline(item.events)),
    el('nav', { class: 'line' }, link('到该批工位接办', { view: 'board', batch: item.batch })));
}

export async function render({ read, writeJoint, query, report, live }) {
  const code = query.get('case');
  if (!code) {
    return [title('联合复核'),
      el('section', { class: 'card' }, el('p', {}, '请从跨批概览选定两批证据发起复核，或在接办台选择一笔复核。'),
        link('打开工位接办台', { view: 'board' }))];
  }
  const root = el('div', { class: 'stack', 'data-joint-case-root': code });
  async function reload() {
    const vm = await read('joint-case', { code });
    if (!live()) return;
    root.dataset.caseStatus = vm.status;
    root.replaceChildren(
      el('section', { class: 'card' },
        el('div', { class: 'cross-head' }, el('h1', {}, '联合复核 ' + vm.code),
          el('span', { class: 'badge badge-current' }, vm.status === 'open' ? '办理中' : '已闭环')),
        el('p', {}, '指标 ' + (vm.metric === 'thickness' ? '厚度' : '翘曲') + ' · 设备 ' + vm.instrument),
        el('p', {}, '复盘员 ' + vm.reviewer + ' · 发起于 ' + vm.createdAt + ' UTC'),
        el('p', {}, '说明：' + vm.note),
        el('nav', { class: 'line' }, link('返回跨批概览', { view: 'cross' }),
          link('工位接办台', { view: 'board' }),
          el('button', { type: 'button', 'data-refresh-case': '', onclick: () => void reload() }, '刷新办理状态'))),
      ...vm.items.map(item => itemCard(item, vm.code, { writeJoint, report, reload })),
      el('section', { class: 'card' }, el('h2', {}, '本笔复核办理时序'), eventTimeline(vm.events)));
    root.dataset.jointCase = code;
  }
  await reload();
  return [title('联合复核 ' + code), root];
}
