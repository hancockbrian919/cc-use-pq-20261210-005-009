import { el, field, link, select, title } from './ui.js';
import { DEVICE_LABEL, BASIS_TEXT, claimBlock, completionBlock, itemBadge, scopeBlock } from './joint-shared.js';

const DEVICES = {
  thickness: [['gauge', '桌面测厚仪'], ['expired', '备用测厚仪']],
  distortion: [['flat', '平面检测台']],
};

function claimForm(item, code, { writeJoint, reload, report }) {
  const station = el('input', { name: 'station', maxlength: 40, required: true, value: item.batch + ' 工位', autocomplete: 'off' });
  const operator = el('input', { name: 'operator', maxlength: 28, required: true, autocomplete: 'off' });
  const button = el('button', { type: 'submit', 'data-claim': item.id }, '认领此项复核');
  return el('form', { class: 'claim-form', onsubmit: async event => {
    event.preventDefault();
    button.disabled = true;
    try {
      await writeJoint('claim', { code, item: item.id, station: station.value.trim(), operator: operator.value.trim() });
      await reload();
    } catch (error) {
      report(error.message, true);
      button.disabled = false;
    }
  } }, el('h3', {}, '工位认领'),
    el('div', { class: 'pair' }, field('工位名称', station), field('经办人', operator)), button,
    el('p', { class: 'secondary' }, '认领即按上方承接范围承诺补查；承接的签发号或实测锚点会固定在本项。'));
}

function retestForm(item, c, { writeJoint, writeFor, reload, report }) {
  const anchor = item.task.anchorReadingId;
  const metricKey = c.metric;
  const devices = DEVICES[metricKey] ?? [['gauge', DEVICE_LABEL.gauge]];
  const instrument = select('instrument', devices, c.instrument || devices[0][0]);
  const at = el('input', { type: 'datetime-local', name: 'at', required: true, value: (c.now ?? '').slice(0, 16) });
  const value = el('input', { type: 'number', name: 'value', required: true, min: 0, max: 3000, step: 1 });
  const analyst = el('input', { name: 'analyst', maxlength: 28, required: true, autocomplete: 'off' });
  const reason = el('input', { name: 'reason', maxlength: 120, required: true,
    value: '联合复核 ' + c.code + ' 补查，接替原读数 #' + anchor });
  const submit = el('button', { type: 'submit', 'data-retest-submit': item.id }, '提交补查复测');
  const verify = el('button', { type: 'button', 'data-complete': item.id }, '核对补查结果');
  verify.addEventListener('click', async () => {
    verify.disabled = true;
    try {
      await writeJoint('complete', { code: c.code, item: item.id });
      await reload();
    } catch (error) {
      report(error.message, true);
      verify.disabled = false;
    }
  });
  return el('form', { class: 'retest-form', 'data-task': 'retest-' + anchor, 'data-task-anchor': anchor,
    onsubmit: async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      const outcome = await writeFor('reading', {
        unit: item.scope.unit, metric: metricKey, instrument: instrument.value,
        analyst: analyst.value.trim(),
        at: new Date(at.value + 'Z').toISOString(),
        value: Number(value.value), replaces: anchor, reason: reason.value.trim(),
      }, item.batch);
      report('补查复测已登记为读数 #' + outcome.result.id + '，请点击“核对补查结果”');
      await reload();
    } catch (error) {
      report(error.message, true);
      submit.disabled = false;
    }
  } }, el('h3', {}, '必须补查的复验（接替承接读数 #' + anchor + '）'),
    el('div', { class: 'pair' }, field('检测设备', instrument), field('检测时间（UTC）', at)),
    el('div', { class: 'pair' }, field('复测读数', value), field('检验员', analyst)),
    field('复测依据', reason),
    el('div', { class: 'line' }, submit, verify));
}

function itemCard(item, c, deps) {
  const stale = item.status === 'open' && item.basis.state === 'superseded';
  return el('section', { class: 'card joint-item', 'data-joint-item': item.id, 'data-case': c.code,
    'data-batch': item.batch, 'data-item-status': item.status, 'data-basis': item.basis.state },
    el('div', { class: 'cross-head' },
      el('h2', {}, c.code + ' · ' + item.batch + ' · ' + item.batchTitle), itemBadge(item)),
    scopeBlock(item, c.metric),
    el('p', { class: stale ? 'warning' : 'secondary', 'data-basis-line': '' },
      BASIS_TEXT[item.basis.state] ?? item.basis.state),
    stale ? el('p', { class: 'warning', 'data-board-stale': '' },
      '该项尚未认领且依据已变化：请复盘员在复核单中“重新确认该项”后，工位再认领。') : null,
    item.status === 'open' && !stale ? claimForm(item, c.code, deps) : null,
    claimBlock(item),
    item.status === 'claimed' && item.task && !item.completion ? retestForm(item, c, deps) : null,
    completionBlock(item),
    item.completion ? el('p', {}, '办理查询：其他批的进度见本台各卡片与复核单时序；',
      link('打开复核单 ' + c.code, { view: 'joint', case: c.code })) :
      el('nav', { class: 'line' }, link('打开复核单 ' + c.code, { view: 'joint', case: c.code })));
}

export async function render({ read, writeJoint, writeFor, query, report, live }) {
  const batch = query.get('batch') ?? '';
  const root = el('div', { class: 'stack', 'data-board-root': '', 'data-board-ready': 'loading' });
  async function reload() {
    const data = await read('joint-board', batch ? { batch } : {});
    if (!live()) return;
    const deps = { writeJoint, writeFor, reload, report };
    const items = data.cases.flatMap(c => c.items.map(item => ({ item, c })));
    root.replaceChildren(
      el('section', { class: 'card' },
        el('div', { class: 'cross-head' }, el('h1', {}, '工位接办台'),
          batch ? el('span', { class: 'badge badge-current', 'data-board-filter': batch }, '仅看 ' + batch) :
            el('span', { class: 'badge badge-current' }, '全部批次工位')),
        el('p', { class: 'secondary' }, '只有复盘员从跨批概览正式发起的联合复核才会出现在这里；只开图比较不会产生办理承诺。'),
        batch ? el('nav', { class: 'line' }, link('查看全部批次工位', { view: 'board' })) : null,
        el('nav', { class: 'line' }, link('跨批分布概览', { view: 'cross' }),
          el('button', { type: 'button', 'data-board-refresh': '', onclick: () => void reload() }, '刷新办理台'))),
      ...(items.length ? items.map(({ item, c }) => itemCard(item, c, deps)) :
        [el('section', { class: 'card', 'data-board-empty': '' },
          el('h2', {}, '暂无待办承诺'),
          el('p', {}, batch ? batch + ' 目前没有联合复核项。' : '还没有发起联合复核。'),
          link('去跨批概览选定证据', { view: 'cross' }))]));
    root.dataset.boardReady = 'ready';
  }
  await reload();
  return [title('联合复核 · 工位接办台', '各批工位分别认领；承接范围固定，复测与核对按原承诺推进。'), root];
}
