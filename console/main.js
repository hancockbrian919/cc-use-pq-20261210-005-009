import { api, el, link, title } from './ui.js';

const views = {
  catalog: ['批次目录', () => import('./catalog.js')],
  cross: ['跨批概览', () => import('./cross.js')],
  joint: ['联合复核', () => import('./joint.js')],
  board: ['工位接办台', () => import('./board.js')],
  sheet: ['清单导入', () => import('./sheet.js')],
  check: ['放行核对', () => import('./check.js')],
  input: ['检测录入', () => import('./register.js')],
  chart: ['读数分布', () => import('./chart.js')],
  archive: ['签发档案', () => import('./archive.js')],
};
const globalAreas = new Set(['catalog', 'cross', 'joint', 'board']);
const main = document.querySelector('#main');
const feedback = document.querySelector('#feedback');
let active;
const mutations = new Map();

function open(args) {
  history.pushState(null, '', '/?' + new URLSearchParams(args));
  void render();
}

function scope(id, area) {
  return el('nav', { 'aria-label': '批次工作区' }, link('批次目录', {}),
    Object.entries(views).filter(([key]) => !globalAreas.has(key)).map(([view, [name]]) => el('a', {
      href: '/?' + new URLSearchParams({ view, id }), 'aria-current': view === area ? 'page' : null,
    }, name)),
    el('a', { href: '/?view=cross' }, '跨批概览'));
}

function globalScope(area) {
  return el('nav', { 'aria-label': '跨批复核工作区' },
    link('批次目录', {}),
    el('a', { href: '/?view=cross', 'aria-current': area === 'cross' ? 'page' : null }, '跨批分布概览'),
    el('a', { href: '/?view=board', 'aria-current': area === 'board' || area === 'joint' ? 'page' : null }, '工位接办台'));
}

async function submit(path, id, data) {
  const stamp = JSON.stringify([path, id, data]);
  const request = mutations.get(stamp) ?? 'form-' + crypto.randomUUID();
  mutations.set(stamp, request);
  if (mutations.size > 50) mutations.delete(mutations.keys().next().value);
  try {
    const result = await api(path, {}, { payload: { id, data, request } });
    mutations.delete(stamp);
    return result;
  } catch (error) {
    if (error.status >= 400 && error.status < 500) mutations.delete(stamp);
    throw error;
  }
}

async function render() {
  active?.abort();
  const controller = active = new AbortController();
  const live = () => active === controller;
  const query = new URL(location.href).searchParams;
  const id = query.get('id');
  const requested = query.get('view');
  const area = globalAreas.has(requested) ? requested : (id && Object.hasOwn(views, requested) ? requested : 'catalog');
  const read = (path, args) => api(path, { ...(id && area !== 'catalog' && !globalAreas.has(area) ? { id } : {}), ...args },
    { signal: controller.signal });
  const write = (path, data) => submit(path, id, data);
  const writeFor = (path, data, batchId) => submit(path, batchId, data);
  const writeJoint = (action, data) => submit('joint/' + action, null, data);
  const report = (message, error = false) => {
    if (!live()) return;
    feedback.textContent = message;
    feedback.classList.toggle('warning', error);
  };
  const refresh = () => { if (live()) void render(); };
  main.removeAttribute('data-area');
  main.setAttribute('aria-busy', 'true');
  main.replaceChildren(...(area === 'catalog' ? [] : [globalAreas.has(area) ? globalScope(area) : scope(id, area)]));
  report('');
  try {
    const viewModule = await views[area][1]();
    const view = viewModule.render ?? viewModule.catalog;
    const rows = await view({ id, read, write, writeFor, writeJoint, query, open, report, refresh, live });
    if (!live()) return;
    main.append(...rows);
    main.dataset.area = area;
    performance.mark(area + ':ready');
  } catch (error) {
    if (live()) main.append(title('暂时无法打开工作区', error.message), link('返回批次目录', {}));
  } finally {
    if (live()) main.setAttribute('aria-busy', 'false');
  }
}

document.addEventListener('click', event => {
  const node = event.target.closest('a[href]');
  if (!node || node.origin !== location.origin || node.target || node.hasAttribute('download') ||
      event.button !== 0 || event.defaultPrevented || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  history.pushState(null, '', node.href);
  void render();
});
addEventListener('popstate', () => void render());
void render();
