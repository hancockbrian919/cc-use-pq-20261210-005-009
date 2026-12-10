import { el, field, link, select, stages, title } from './ui.js';

function card(row) {
  const last = row.outcome ? stages[row.outcome] + ' #' + row.number : '未签发';
  return el('article', { class: 'card', 'data-lot': row.id },
    el('h2', {}, row.id + ' · ' + row.title), el('p', {}, row.line + ' · ' + row.team),
    el('p', {}, row.date + ' · ' + last + (row.dirty ? ' · 有新增检验' : '')),
    link('查看 ' + row.id, { view: 'check', id: row.id }));
}

export async function catalog({ read, query, open }) {
  const args = { q: query.get('q') ?? '', line: query.get('line') ?? '', offset: query.get('offset') ?? '0' };
  const result = await read('lots', args);
  const term = el('input', { name: 'q', value: args.q, maxlength: 60 });
  const line = select('line', [['', '全部产线'], ['甲线', '甲线'], ['乙线', '乙线'], ['丙线', '丙线']], args.line);
  const search = el('form', { onsubmit: event => {
    event.preventDefault();
    open({ q: term.value, line: line.value });
  } }, el('div', { class: 'pair' }, field('查找批次或班组', term), field('产线', line)),
  el('button', { type: 'submit' }, '筛选批次'));
  const pager = el('nav', { 'aria-label': '批次分页' },
    result.offset > 0 ? link('上一页', { ...args, offset: Math.max(0, result.offset - result.limit) }) : null,
    result.offset + result.rows.length < result.total ?
      link('下一页', { ...args, offset: result.offset + result.limit }) : null,
    el('span', {}, '共 ' + result.total + ' 批'));
  const joint = el('section', { class: 'card joint-entry', 'data-joint-entry': '' },
    el('h2', {}, '多批同类异常联览'),
    el('p', { class: 'secondary' }, '同一指标与设备跨四批核对，各批使用自己的规格边界；可从已选定证据发起一笔联合复核，由各批工位分别认领。'),
    link('打开四批读数联览', { view: 'overview' }),
    ' · ',
    link('联合复核办理台', { view: 'reviews' }));
  return [title('待检批次'), joint, search,
    result.rows.length ? el('section', { class: 'tiles' }, result.rows.map(card)) : el('p', {}, '没有符合条件的批次。'),
    pager];
}
