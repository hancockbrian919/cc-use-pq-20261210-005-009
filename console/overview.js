import { el, gridTable, link, stages, title, tr } from './ui.js';

const METRICS = [['thickness', '厚度'], ['distortion', '翘曲']];
const DEVICES = {
  thickness: [['', '全部设备'], ['gauge', '桌面测厚仪'], ['expired', '备用测厚仪']],
  distortion: [['', '全部设备'], ['flat', '平面检测台']],
};
const DEVICE_NAME = { gauge: '桌面测厚仪', expired: '备用测厚仪', flat: '平面检测台' };
const STATE_BADGE = {
  available: ['有资料', 'badge-current'],
  'no-data': ['缺资料 · 无该指标读数', 'badge-missing'],
  'no-valid': ['缺资料 · 无有效设备读数', 'badge-missing'],
};

// 用各批自己的规格带把点定位到同一条数值轨道（跨规格时不会误用别的批边界）。
function rangeStrip(batch, points, focusId, onPick) {
  const values = points.map(p => p.value);
  const low = Math.min(batch.spec.min, ...values);
  const high = Math.max(batch.spec.max, ...values);
  const pad = Math.max(2, (high - low) * 0.16);
  const floor = Math.max(0, low - pad);
  const ceil = high + pad;
  const pos = value => ((value - floor) / (ceil - floor)) * 100;
  const left = pos(batch.spec.min);
  const right = pos(batch.spec.max);
  const strip = el('div', { class: 'range-strip', 'data-plot': batch.id,
    role: 'img', 'aria-label': batch.id + ' 读数与本批规格带' },
    el('div', { class: 'range-band', style: 'left:' + left + '%;width:' + Math.max(0, right - left) + '%' }),
    el('span', { class: 'range-label range-label-max', style: 'left:' + right + '%' }, String(batch.spec.max)),
    el('span', { class: 'range-label range-label-min', style: 'left:' + left + '%' }, String(batch.spec.min)),
    ...points.map(point => el('button', {
      type: 'button', class: 'range-dot range-' + point.state + (point.id === focusId ? ' is-focus' : ''),
      style: 'left:' + pos(point.value) + '%', 'data-marker': point.id,
      'aria-label': batch.id + ' ' + point.unit + ' 读数 #' + point.id + ' ' + point.value,
      onclick: () => onPick(point),
    }, '')));
  return strip;
}

function sourceCell(batch, point) {
  if (!point.source) return el('span', { class: 'source-current' }, '当前可见检测');
  return el('span', { class: 'source-issued' },
    '签发 #' + point.source.number + ' · ' + stages[point.source.outcome] + ' ',
    link('查验', { id: batch.id, view: 'archive', number: point.source.number }));
}

export async function render({ read, write, open, report, live, query }) {
  const initialMetric = ['thickness', 'distortion'].includes(query?.get('metric')) ?
    query.get('metric') : 'thickness';
  const metric = el('select', { 'aria-label': '联览指标' },
    METRICS.map(([key, label]) => el('option', { value: key, selected: key === initialMetric ? '' : null }, label)));
  const device = el('select', { 'aria-label': '设备范围' });
  const scopeButton = el('button', { type: 'button', 'data-scope-all': '1' }, '查看全部 8 批');
  const board = el('section', { 'data-overview-board': '' });
  const scopeLine = el('p', { class: 'secondary', 'data-composer-scope': '' }, '尚未选择证据。');
  const reviewer = el('input', { maxlength: 28, required: true, value: '复盘员 林岚' });
  const titleInput = el('input', { maxlength: 80, required: true, value: '四批厚度同类异常联合复核' });
  const note = el('textarea', { rows: 3, maxlength: 200, placeholder: '说明同类异常、设备与各批规格差异及补查范围' });
  const submit = el('button', { type: 'submit', 'data-create-review': '1', disabled: true }, '发起联合复核');

  const picks = new Map();
  let data = null;
  let scope = 'cohort';
  let generation = 0;
  let busy = false;

  function syncDevices() {
    const current = device.value || '';
    device.replaceChildren(...DEVICES[metric.value].map(([key, label]) =>
      el('option', { value: key, selected: key === current ? '' : null }, label)));
  }
  syncDevices();
  metric.addEventListener('change', () => { picks.clear(); syncDevices(); void load(); });
  device.addEventListener('change', () => renderCards());
  scopeButton.addEventListener('click', () => {
    scope = scope === 'cohort' ? 'all' : 'cohort';
    scopeButton.textContent = scope === 'cohort' ? '查看全部 8 批' : '只看四批队列';
    picks.clear();
    void load();
  });

  function syncSelection() {
    for (const card of board.querySelectorAll('[data-batch]')) {
      const id = card.getAttribute('data-batch');
      const chosen = picks.get(id);
      card.querySelectorAll('[data-pick]').forEach(radio => {
        radio.checked = !!chosen && radio.getAttribute('data-pick') === id + ':' + chosen.id;
      });
      card.querySelectorAll('[data-marker]').forEach(marker => {
        marker.classList.toggle('is-focus', !!chosen && Number(marker.getAttribute('data-marker')) === chosen.id);
      });
    }
    updateComposer();
  }

  function select(batchId, point) {
    picks.set(batchId, point);
    syncSelection();
  }

  function updateComposer() {
    const chosen = [...picks.values()];
    submit.disabled = picks.size < 2 || busy;
    submit.textContent = picks.size >= 2 ? '发起联合复核（已选 ' + picks.size + ' 批）' : '发起联合复核（至少选两批）';
    if (!chosen.length) {
      scopeLine.textContent = '尚未选择证据：勾选各批表格中的异常读数，或点击轨道上的点位。';
      scopeLine.removeAttribute('data-pick-count');
      return;
    }
    const parts = [...picks.entries()].map(([batchId, point]) => {
      const spec = data.batches.find(batch => batch.id === batchId).spec;
      return batchId + ' ← #' + point.id + '（' + (point.source ? '签发 #' + point.source.number : '当前实测') +
        '，原值 ' + point.value + '，本批规格 ' + spec.min + '–' + spec.max + '）';
    });
    scopeLine.textContent = '已选 ' + picks.size + ' 批 · ' + metric.selectedOptions[0].textContent +
      ' · ' + device.selectedOptions[0].textContent + '：' + parts.join('；');
    scopeLine.setAttribute('data-pick-count', String(picks.size));
  }

  function renderCards() {
    if (!data) return;
    const filter = device.value;
    const s = data.summary;
    const summaryLine = el('p', { class: 'overview-summary', 'data-overview-summary': '' },
      '有资料 ' + s.available + ' 批（含正式签发证据 ' + s.issuedBatches + ' 批） · 缺资料 ' +
      (s.noData + s.noValid) + ' 批（无读数 ' + s.noData + ' / 无有效设备读数 ' + s.noValid + '）');
    const cards = data.batches.map(batch => {
      const points = batch.points.filter(point => !filter || point.instrument === filter);
      const [stateText, stateClass] = STATE_BADGE[batch.boardState];
      const badgeText = batch.counts.issued > 0 ? '含正式签发证据 #' + batch.latest.number :
        batch.boardState === 'available' ? '当前可见检测' : stateText;
      const card = el('article', { class: 'card overview-batch', 'data-batch': batch.id,
        'data-board-state': batch.boardState, 'data-spec': batch.spec.min + '-' + batch.spec.max });
      card.append(el('div', { class: 'overview-head' },
        el('div', {}, el('h2', {}, batch.id + ' · ' + batch.title),
          el('p', { class: 'secondary' }, batch.line + ' · ' + batch.team + ' · ' + batch.date)),
        el('div', { class: 'overview-tags' },
          el('span', { class: 'badge badge-spec', 'data-spec-badge': batch.id },
            '生效规格 ' + batch.spec.min + '–' + batch.spec.max + ' µm'),
          el('span', { class: 'badge ' + (batch.counts.issued > 0 ? 'badge-issued' : stateClass),
            'data-board-badge': batch.id }, badgeText))));
      card.append(el('p', { class: 'overview-meta' },
        '当前点 ' + batch.counts.points + ' · 异常 ' + batch.counts.anomalous + ' · 有效 ' + batch.counts.valid +
        (batch.missingUnits.length ? ' · 缺样件 ' + batch.missingUnits.join('、') : '')));
      card.append(el('nav', { class: 'line overview-links' },
        link('单批分布明细（旧地址）', { id: batch.id, view: 'chart', metric: metric.value })));
      if (points.length) {
        card.append(rangeStrip(batch, points, picks.get(batch.id)?.id ?? null,
          point => select(batch.id, point)));
        const rows = points.map(point => {
          const radio = el('input', { type: 'radio', name: 'pick-' + batch.id,
            'data-pick': batch.id + ':' + point.id,
            'aria-label': '选择 ' + batch.id + ' ' + point.unit + ' 读数 #' + point.id,
            checked: picks.get(batch.id)?.id === point.id ? '' : null });
          radio.addEventListener('change', () => select(batch.id, point));
          return tr({ 'data-overview-row': point.id, 'data-batch-row': batch.id, 'data-state': point.state }, [
            point.unit + ' · ' + point.box + ' 箱',
            el('strong', { class: 'value-' + point.state }, String(point.value)),
            DEVICE_NAME[point.instrument] ?? point.instrument,
            el('span', { class: 'state-text state-' + point.state }, stages[point.state] ?? point.state),
            sourceCell(batch, point), radio,
          ]);
        });
        card.append(gridTable(['样件/箱', '原值', '设备', '核对', '证据范围', '选择'], rows));
      } else {
        card.append(el('p', { class: 'overview-missing', 'data-missing': batch.id },
          filter ? '当前设备筛选下无读数；全部设备共有 ' + batch.counts.points + ' 个当前点。' :
            batch.boardState === 'no-valid' ?
              '只有超出有效期设备的记录，没有所选指标的有效读数。' :
              '压根没有所选指标的读数，标记为缺资料，不能选作证据。'));
      }
      return card;
    });
    board.replaceChildren(summaryLine,
      el('section', { class: 'overview-grid', 'data-batch-grid': '' }, ...cards));
    board.setAttribute('data-overview-ready', metric.value);
    syncSelection();
  }

  async function load() {
    const requested = ++generation;
    board.removeAttribute('data-overview-ready');
    board.replaceChildren(el('p', {}, '正在按各批规格汇总读数…'));
    try {
      const result = await read('overview', { metric: metric.value, scope });
      if (!live() || requested !== generation) return;
      data = result;
      renderCards();
    } catch (error) {
      if (live() && requested === generation && error.name !== 'AbortError') {
        board.replaceChildren(el('p', { class: 'warning' }, error.message));
        report(error.message, true);
      }
    }
  }

  const form = el('form', { class: 'card composer', 'data-composer-form': '' },
    el('h2', {}, '从已选证据发起一笔联合复核'), scopeLine,
    el('div', { class: 'pair' },
      el('label', {}, el('span', {}, '复盘员'), reviewer),
      el('label', {}, el('span', {}, '复核标题'), titleInput)),
    el('label', {}, el('span', {}, '复核说明'), note),
    el('div', { class: 'line' }, submit,
      el('p', { class: 'secondary', 'data-composer-hint': '1' },
        '发起后各批工位才收到认领承诺；只开图比较不会生成任何办理。')));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    if (picks.size < 2) { report('请至少选择两批的异常证据', true); return; }
    const chosen = [...picks.entries()].map(([batchId, point]) => ({ batch: batchId, point }));
    const devicesChosen = new Set(chosen.map(entry => entry.point.instrument));
    if (devicesChosen.size > 1) { report('联合复核要求同一设备，请统一设备筛选后重选', true); return; }
    const items = chosen.map(({ batch, point }) => ({
      batch,
      anchor: point.source ? { kind: 'decision', number: point.source.number, readingId: point.id } :
        { kind: 'readings', readingIds: [point.id] },
    }));
    busy = true;
    submit.disabled = true;
    try {
      const result = await write('review-create', {
        metric: metric.value, instrument: chosen[0].point.instrument,
        title: titleInput.value, reviewer: reviewer.value, note: note.value, items });
      report('联合复核 ' + result.review.id + ' 已发出，各批工位可分别认领');
      open({ view: 'reviews', review: result.review.id });
    } catch (error) {
      report(error.message, true);
      busy = false;
      submit.disabled = false;
    }
  });

  await load();
  return [
    title('四批读数联览', '同一指标与设备跨批核对，每批按自己的产品规格边界判定；定位原值与实际生效规格，并从选定证据发起联合复核。'),
    el('section', { class: 'card overview-controls' },
      el('div', { class: 'pair' },
        el('label', {}, el('span', {}, '数值指标'), metric),
        el('label', {}, el('span', {}, '设备'), device)),
      scopeButton),
    board, form,
  ];
}
