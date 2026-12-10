import { el, field } from './ui.js';

// 跨批概览上的“发起联合复核”作曲器：定位证据之后才按需载入，
// 使“打开概览到定位异常与证据范围”这一段只加载概览核心与概览接口。
export function mountCreateTray({ chosen, metricValue, deviceValue, writeJoint, open, report }) {
  const summary = el('p', { 'data-tray-summary': '' }, '尚未选择证据：请在两个不同批次各勾选一个异常点。');
  const reviewer = el('input', { name: 'reviewer', maxlength: 28, required: true, autocomplete: 'off' });
  const note = el('input', { name: 'note', maxlength: 160, required: true, autocomplete: 'off' });
  const go = el('button', { type: 'submit', 'data-joint-create': '', disabled: true }, '发起联合复核');

  function update() {
    go.disabled = chosen.size < 2;
    summary.textContent = chosen.size ?
      `已选 ${chosen.size} 项，来自 ${chosen.size} 个批次：` +
      [...chosen.values()].map(s => `${s.batch} #${s.readingId ?? s.readingIds[0]}`).join('、') +
      '；每批形成一个可分别认领的复核项。' :
      '尚未选择证据：请在两个不同批次各勾选一个异常点。';
  }

  const form = el('form', { class: 'card cross-tray', onsubmit: async event => {
    event.preventDefault();
    if (chosen.size < 2) return report('联合复核需要至少两个不同批次的证据', true);
    go.disabled = true;
    try {
      const outcome = await writeJoint('create', {
        metric: metricValue(), instrument: deviceValue(),
        reviewer: reviewer.value.trim(), note: note.value.trim(), selections: [...chosen.values()],
      });
      open({ view: 'joint', case: outcome.result.code });
    } catch (error) {
      report(error.message, true);
      go.disabled = false;
    }
  } }, el('h2', {}, '从已选证据发起一笔联合复核'), summary,
    el('div', { class: 'pair' }, field('复盘员', reviewer), field('复核说明', note)), go,
    el('p', { class: 'secondary' }, '发起后各批工位才可分别认领；只看图或明细不会产生办理承诺。'));

  update();
  return { form, update };
}
