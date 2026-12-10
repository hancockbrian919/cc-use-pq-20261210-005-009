import { el, field, gridTable, link, select, title, names, stages } from './ui.js';

const METRICS = [['thickness', '厚度'], ['distortion', '翘曲']];
const DEV = {
  thickness: [['gauge', '桌面测厚仪'], ['expired', '备用测厚仪（已过期）']],
  distortion: [['flat', '平面检测台']],
};
const ST = { issued: '已签发', current: '当前检测', empty: '缺有效读数', other_device: '设备不同' };
const COLOR = { pass: '#236f58', outlier: '#a33b30', uncalibrated: '#996611' };
const TAU = 6.2832;

function paint(c, b) {
  const W = c.width, H = c.height, x = c.getContext('2d', { alpha: false });
  const vs = b.points.map(p => p.value).concat([b.range.min, b.range.max]);
  const pad = Math.max(2, Math.ceil((Math.max(...vs) - Math.min(...vs)) * .15));
  const floor = Math.max(0, Math.min(...vs) - pad), ceil = Math.max(...vs) + pad;
  const L = 28, R = 8, T = 9, B = 18;
  const y = v => T + (H - T - B) * (1 - (v - floor) / (ceil - floor));
  x.fillStyle = '#f4f8fd'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#dcece6';
  x.fillRect(L, y(b.range.max), W - L - R, Math.max(1, y(b.range.min) - y(b.range.max)));
  x.strokeStyle = '#446273';
  for (const v of [b.range.max, b.range.min]) { x.beginPath(); x.moveTo(L, y(v)); x.lineTo(W - R, y(v)); x.stroke(); }
  const n = b.points.length;
  b.points.forEach((p, i) => {
    const px = n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1);
    x.fillStyle = COLOR[p.state] ?? '#555';
    x.beginPath(); x.arc(px, y(p.value), 4.5, 0, TAU); x.fill();
    if (p.issued) { x.strokeStyle = '#192932'; x.lineWidth = 1.6; x.beginPath(); x.arc(px, y(p.value), 7, 0, TAU); x.stroke(); }
    x.fillStyle = '#192932'; x.fillText(p.unit, px - 6, H - 5);
  });
}

export async function render({ read, writeJoint, open, report, live, query }) {
  const metric = select('metric', METRICS, query.get('metric') === 'distortion' ? 'distortion' : 'thickness');
  const device = select('instrument', DEV[metric.value], 'gauge');
  const body = el('div', { class: 'stack', 'data-cross-body': '' });
  const traySlot = el('div', { 'data-tray-slot': '' });
  const chosen = new Map();
  let trayUpdate = () => {};
  let trayCtrl = null;

  function row(b, p) {
    const check = el('input', { type: 'checkbox', 'data-select-evidence': '', 'data-batch': b.id,
      'data-reading': p.id, 'aria-label': `选择 ${b.id} ${p.unit} 读数 #${p.id}`,
      onchange: () => {
        if (check.checked) {
          for (const o of body.querySelectorAll(`[data-select-evidence][data-batch="${b.id}"]`)) if (o !== check) o.checked = false;
          chosen.set(b.id, p.issued ?
            { batch: b.id, kind: 'decision', number: p.issued, readingId: p.id, readingIds: [p.id] } :
            { batch: b.id, kind: 'measurements', unit: p.unit, readingIds: [p.id] });
        } else chosen.delete(b.id);
        trayUpdate();
      } });
    return el('tr', { 'data-cross-point': p.id, 'data-batch': b.id,
      'data-cross-anomaly': ['outlier', 'uncalibrated'].includes(p.state) ? '' : null }, [
      `${p.unit} · ${p.box} 箱`, '#' + p.id, p.value + ' µm', stages[p.state] ?? p.state,
      p.issued ? link('签发 #' + p.issued, { view: 'archive', id: b.id, number: p.issued, reading: p.id }) :
        el('span', { class: 'secondary' }, '当前检测'), check,
    ]);
  }

  function card(b, key) {
    const canvas = el('canvas', { width: 340, height: 118, class: 'cross-chart',
      'aria-label': `${b.id} ${names[key]} 读数与本批规格带` });
    paint(canvas, b);
    return el('section', { class: 'card cross-batch', 'data-cross-batch': b.id, 'data-batch-status': b.status },
      el('div', { class: 'cross-head' },
        el('h2', {}, `${b.id} · ${b.title}`),
        el('span', { class: `badge badge-${b.status}`, 'data-status-badge': '' }, ST[b.status] ?? b.status)),
      el('p', { class: 'secondary' }, `${b.line} · ${b.team} · 本批${names[key]}规格 ${b.range.min}–${b.range.max} µm`),
      canvas,
      b.points.length ? gridTable(['样件·箱', '读数', '原值', '核对', '证据来源', '选'], b.points.map(p => row(b, p))) :
        el('p', { class: 'warning', 'data-cross-missing': '' },
          `本批没有所选指标与设备的当前读数（缺资料）；仍按本批规格 ${b.range.min}–${b.range.max} µm 标界。`),
      el('nav', { class: 'line' },
        link(`打开 ${b.id} 明细`, { view: 'check', id: b.id })));
  }

  async function mountTray() {
    if (trayCtrl) { trayCtrl.update(); return; }
    const mod = await import('./cross-create.js');
    if (!live()) return;
    trayCtrl = mod.mountCreateTray({
      chosen, metricValue: () => metric.value, deviceValue: () => device.value,
      writeJoint, open, report,
    });
    traySlot.replaceChildren(trayCtrl.form);
    trayUpdate = trayCtrl.update;
    trayCtrl.update();
  }

  async function load() {
    const key = metric.value;
    device.replaceChildren(...DEV[key].map(([v, label]) => el('option', { value: v }, label)));
    device.value = DEV[key][0][0];
    chosen.clear();
    trayUpdate();
    root.dataset.metric = key;
    root.dataset.crossOverview = 'loading';
    body.replaceChildren(el('p', {}, '正在汇总四批读数…'));
    try {
      const data = await read('cross-overview', { metric: key, instrument: device.value });
      if (!live()) return;
      body.replaceChildren(
        el('p', { class: 'legend-line' },
          el('span', { class: 'badge badge-issued' }, '已签发'), ' 随签发冻结；　',
          el('span', { class: 'badge badge-current' }, '当前检测'), ' 仅当前可见；　',
          el('span', { class: 'badge badge-empty' }, '缺有效读数'), ' 批次无所选指标读数。'),
        ...data.batches.map(b => card(b, data.metric)));
      root.dataset.crossOverview = 'ready';
      void mountTray();
    } catch (error) {
      if (live()) {
        body.replaceChildren(el('p', { class: 'warning' }, error.message));
        root.dataset.crossOverview = 'error';
        report(error.message, true);
      }
    }
  }
  metric.addEventListener('change', () => void load());
  device.addEventListener('change', () => void load());

  const root = el('div', { class: 'stack', 'data-cross-root': '', 'data-cross-overview': 'loading' },
    el('section', { class: 'card' }, el('div', { class: 'pair' },
      field('数值指标', metric), field('核对设备', device))), body, traySlot);

  await load();
  return [title('跨批读数分布概览', '同一指标与设备，各批按本批规格边界核对同类异常。'), root];
}
