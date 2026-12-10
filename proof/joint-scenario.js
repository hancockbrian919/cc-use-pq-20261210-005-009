import assert from 'node:assert/strict';
import { transfer, layout } from './resources.js';
import { inBrowser, throttle } from './chromium.js';

export const OVERVIEW_LIMIT = 16 * 1024;
const ORIGIN_NOTE = 'http://127.0.0.1';

async function role(browser, name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, acceptDownloads: false });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.addInitScript(inBrowser);
  const cdp = await context.newCDPSession(page);
  await throttle(cdp, true); // README 窄屏工况：50ms、640/270 kB/s、CPU 3x、禁用缓存
  const errors = [];
  page.on('pageerror', error => errors.push('pageerror: ' + error.message));
  page.on('requestfailed', request => errors.push('requestfailed: ' + request.url() + ' ' + (request.failure()?.errorText ?? '')));
  const apiCalls = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin.startsWith('http') && url.pathname.startsWith('/api/')) {
      apiCalls.push({ method: response.request().method(), path: url.pathname + url.search, status: response.status() });
    }
  });
  const marks = [];
  return {
    name, context, page, errors, apiCalls, marks,
    async mark(name) {
      const t = await page.evaluate(() => performance.now());
      marks.push({ name, t });
      return t;
    },
    async markPerf(name, perfMark) {
      const t = await page.evaluate(markName => {
        const entry = performance.getEntriesByName(markName)[0];
        return entry ? entry.startTime : performance.now();
      }, perfMark);
      marks.push({ name, t });
      return t;
    },
    async resources() {
      return page.evaluate(() => performance.getEntriesByType('resource').map(row => ({
        name: row.name, startTime: row.startTime, responseEnd: row.responseEnd,
        encodedBodySize: row.encodedBodySize, transferSize: row.transferSize,
        decodedBodySize: row.decodedBodySize, duration: row.duration,
      })));
    },
    async shifts() { return page.evaluate(() => window.shiftLog); },
    async close() { await context.close(); },
  };
}

function segmentsOf(r) {
  return Promise.resolve(r.resources()).then(resources => r.marks.map((mark, index) => {
    const start = r.marks[index - 1]?.t ?? 0;
    const buckets = transfer(resources, start, mark.t);
    const requests = resources
      .filter(row => row.responseEnd > start && row.responseEnd <= mark.t)
      .map(row => {
        const url = new URL(row.name);
        return { path: url.pathname + url.search, start: Math.round(row.startTime),
          duration: Math.round(row.duration), response: row.encodedBodySize,
          transfer: row.transferSize, decoded: row.decodedBodySize };
      })
      .sort((a, b) => a.start - b.start);
    return { name: mark.name, elapsed: Math.round(mark.t - (r.marks[index - 1]?.t ?? 0)),
      script: buckets.script, api: buckets.api, requests };
  }));
}

async function apiJson(origin, path) {
  const reply = await fetch(origin + path);
  return { status: reply.status, body: await reply.json() };
}
async function apiPost(origin, path, requestKey, data, id = null) {
  const reply = await fetch(origin + path, { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, request: requestKey, data }) });
  return { status: reply.status, body: await reply.json() };
}

const label = (page, text) => page.getByLabel(text, { exact: true });
const button = (page, text) => page.getByRole('button', { name: text, exact: true });
const link = (page, text) => page.getByRole('link', { name: text, exact: true });
const globalLink = (page, text) =>
  page.locator('nav[aria-label="跨批复核工作区"]').getByRole('link', { name: text, exact: true });

export async function runJointAcceptance(browser, origin) {
  const checks = [];
  const check = (name, condition, detail) => {
    checks.push({ name, ok: !!condition, detail: detail ?? null });
    assert.ok(condition, name + (detail ? ' :: ' + JSON.stringify(detail) : ''));
  };
  const roles = [];
  const roleReports = [];
  let budget = null;
  let fatal = null;

  try {
    // ---------- 复盘员 R：四批概览（冷启动窄屏限速，预算段） ----------
    const R = await role(browser, 'reviewer-overview');
    roles.push(R);
    await R.page.goto(origin + '/?view=cross&metric=thickness', { waitUntil: 'domcontentloaded' });
    await R.page.waitForSelector('[data-cross-overview="ready"]', { timeout: 20000 });
    const locateT = await R.markPerf('01-overview-locate', 'cross:ready');
    const locateResources = await R.resources();
    const locateBuckets = transfer(locateResources, 0, locateT);
    const locateTransfer = locateBuckets.script.transfer + locateBuckets.api.transfer;
    const locateResponse = locateBuckets.script.response + locateBuckets.api.response;
    budget = { limit: OVERVIEW_LIMIT, transfer: locateTransfer, response: locateResponse,
      scriptTransfer: locateBuckets.script.transfer, apiTransfer: locateBuckets.api.transfer,
      scriptResponse: locateBuckets.script.response, apiResponse: locateBuckets.api.response,
      ok: locateTransfer <= OVERVIEW_LIMIT };
    check('概览定位段脚本+接口实传 ≤ 16 KiB', budget.ok, budget);

    await R.page.waitForSelector('[data-joint-create]');
    await R.mark('02-composer-mounted');

    // 四批三种资料状态与两种规格
    const batchStatus = await R.page.locator('[data-cross-batch]').evaluateAll(nodes =>
      Object.fromEntries(nodes.map(n => [n.dataset.crossBatch, n.dataset.batchStatus])));
    check('四批概览齐全且分清三种情况',
      batchStatus['P-023'] === 'current' && batchStatus['P-024'] === 'current' &&
      batchStatus['P-025'] === 'empty' && batchStatus['P-026'] === 'issued', batchStatus);
    const p024Card = R.page.locator('[data-cross-batch="P-024"]');
    const p026Card = R.page.locator('[data-cross-batch="P-026"]');
    await p024Card.scrollIntoViewIfNeeded();
    check('P-024 用支架规格 980–1020 定位 1036 异常',
      (await p024Card.innerText()).includes('980–1020') &&
      (await p024Card.locator('[data-cross-point="7"]').innerText()).includes('1036'));
    check('P-026 用罩件规格 740–780 定位 791 且绑定签发 #1',
      (await p026Card.innerText()).includes('740–780') &&
      (await p026Card.locator('[data-cross-point="7"]').innerText()).includes('791') &&
      (await p026Card.locator('[data-cross-point="7"]').innerText()).includes('签发 #1'));
    check('P-025 明确缺厚度有效读数', await R.page.locator('[data-cross-batch="P-025"] [data-cross-missing]').count() === 1);
    check('概览提供 11 个可定位厚度点与勾选证据', await R.page.locator('[data-cross-point]').count() === 11 &&
      await R.page.locator('[data-select-evidence]').count() === 11);

    // 指标切换：翘曲下 P-025 有资料，两种规格边界再次出现
    await label(R.page, '数值指标').selectOption('distortion');
    await R.page.waitForSelector('[data-cross-root][data-metric="distortion"]');
    await R.page.waitForFunction(() => document.querySelector('[data-cross-batch="P-025"] [data-cross-point]') !== null);
    const p025Dist = R.page.locator('[data-cross-batch="P-025"]');
    check('切到翘曲后缺资料批 P-025 出现实测且用 0–35 边界',
      (await p025Dist.innerText()).includes('0–35') && await p025Dist.locator('[data-cross-point]').count() === 2);
    check('罩件翘曲边界为 0–24', (await R.page.locator('[data-cross-batch="P-026"]').innerText()).includes('0–24'));
    await label(R.page, '数值指标').selectOption('thickness');
    await R.page.waitForSelector('[data-cross-root][data-metric="thickness"]');
    await R.page.locator('[data-cross-batch="P-024"] [data-cross-point="7"]').waitFor();
    await R.mark('03-metric-switch-back');

    // 打开一批明细（P-024 放行核对，自己的规格与阻断状态）
    await link(R.page, '打开 P-024 明细').click();
    await R.page.locator('[data-area="check"]').waitFor();
    await R.page.locator('[data-decision-state="blocked"]').waitFor();
    check('P-024 明细按本批规格显示阻断', (await R.page.locator('main').innerText()).includes('厚度 980–1020 µm'));
    await R.mark('04-batch-detail');
    await link(R.page, '跨批概览').click();
    await R.page.waitForSelector('[data-cross-overview="ready"]');
    await R.page.waitForSelector('[data-joint-create]');

    // ---------- 旧单批地址 + 发起前工位无承诺（两个独立观察上下文） ----------
    const OLD = await role(browser, 'old-single-chart');
    roles.push(OLD);
    await OLD.page.goto(origin + '/?view=chart&id=P-024&metric=thickness', { waitUntil: 'domcontentloaded' });
    await OLD.page.locator('[data-series="thickness"]').waitFor();
    await OLD.page.locator('[data-point="7"]').waitFor();
    check('旧版单批分布地址仍可查 P-024 单案原值 1036 与 980–1020 带',
      (await OLD.page.locator('[data-point="7"]').innerText()).includes('1036') &&
      (await OLD.page.locator('main').innerText()).includes('980–1020'));
    await OLD.mark('old-chart');

    const B0 = await role(browser, 'board-empty-before-issue');
    roles.push(B0);
    await B0.page.goto(origin + '/?view=board', { waitUntil: 'domcontentloaded' });
    await B0.page.locator('[data-board-ready="ready"]').waitFor();
    check('只看图与明细、未发起复核时接办台为空承诺',
      await B0.page.locator('[data-board-empty]').count() === 1 &&
      await B0.page.locator('[data-joint-item]').count() === 0);
    const boardBefore = await apiJson(origin, '/api/joint-board');
    check('业务接口在发起前没有任何联合复核', Array.isArray(boardBefore.body.cases) && boardBefore.body.cases.length === 0);
    await B0.mark('board-empty');

    // ---------- 复盘员选定两批证据并实际发起一笔联合复核 ----------
    await R.page.locator('[data-select-evidence][data-batch="P-024"][data-reading="7"]').check();
    await R.page.locator('[data-select-evidence][data-batch="P-026"][data-reading="7"]').check();
    check('勾选后作曲器显示两个批次', (await R.page.locator('[data-tray-summary]').innerText()).includes('P-024') &&
      (await R.page.locator('[data-tray-summary]').innerText()).includes('P-026'));
    await label(R.page, '复盘员').fill('林岚');
    await label(R.page, '复核说明').fill('四批同类厚度异常联合复核：支架批与罩件批各按本批规格判定');
    await button(R.page, '发起联合复核').click();
    await R.page.waitForURL(/view=joint&case=JR-01/);
    await R.page.locator('[data-joint-case-root="JR-01"]').waitFor();
    await R.page.locator('[data-joint-item="i1"][data-batch="P-024"]').waitFor();
    await R.page.locator('[data-joint-item="i2"][data-batch="P-026"]').waitFor();
    const createCall = R.apiCalls.filter(call => call.path === '/api/joint/create').at(-1);
    check('联合复核创建接口返回 201', createCall?.status === 201, createCall);
    const i1 = R.page.locator('[data-joint-item="i1"]');
    const i2 = R.page.locator('[data-joint-item="i2"]');
    check('P-024 项承接“一组明确实测”锚点 #7（1036 / 980–1020）',
      (await i1.locator('[data-scope-kind]').getAttribute('data-scope-kind')) === 'measurements' &&
      (await i1.locator('[data-scope-anchor]').getAttribute('data-scope-anchor')) === '7' &&
      (await i1.innerText()).includes('1036') && (await i1.innerText()).includes('980–1020'));
    check('P-026 项承接签发 #1 的冻结读数 #7（791 / 740–780）',
      (await i2.locator('[data-scope-kind]').getAttribute('data-scope-kind')) === 'decision' &&
      (await i2.locator('[data-scope-anchor]').getAttribute('data-scope-anchor')) === '7' &&
      (await i2.innerText()).includes('签发 #1') && (await i2.innerText()).includes('791') &&
      (await i2.innerText()).includes('740–780'));
    await R.mark('05-issue-joint-review');

    // ---------- P-026 工位（不同批工位之一）认领并完成复测核对 ----------
    const SA = await role(browser, 'station-P-026');
    roles.push(SA);
    await SA.page.goto(origin + '/?view=board&batch=P-026', { waitUntil: 'domcontentloaded' });
    await SA.page.locator('[data-board-ready="ready"]').waitFor();
    await SA.page.locator('[data-joint-item][data-batch="P-026"][data-item-status="open"]').waitFor();
    const aCard = SA.page.locator('[data-joint-item][data-batch="P-026"]');
    check('P-026 工位台只看到本批待认领项且写明承接签发', (await aCard.innerText()).includes('签发 #1'));
    await label(SA.page, '工位名称').fill('曲面试制组·P-026工位');
    await label(SA.page, '经办人').fill('高工');
    await SA.page.locator('[data-claim="i2"]').click();
    await SA.page.locator('[data-joint-item][data-batch="P-026"][data-item-status="claimed"]').waitFor();
    await SA.page.locator('[data-task-anchor="7"]').waitFor();
    check('认领后固定承接签发 #1/读数 #7 并下发必补复验',
      (await SA.page.locator('[data-claim-by]').getAttribute('data-claim-by')) === '曲面试制组·P-026工位' &&
      (await SA.page.locator('[data-task]').innerText()).includes('#7'));
    await SA.mark('A-claim');

    await label(SA.page, '检测设备').selectOption('gauge');
    await label(SA.page, '检测时间（UTC）').fill('2026-12-08T10:00');
    await label(SA.page, '复测读数').fill('768');
    await label(SA.page, '检验员').fill('高工');
    await label(SA.page, '复测依据').fill('联合复核JR-01补查：P-026台面测厚仪复测T3');
    await SA.page.locator('[data-retest-submit="i2"]').click();
    await SA.page.waitForFunction(() => /读数 #13/.test(document.querySelector('#feedback')?.textContent ?? ''));
    const p026History = await apiJson(origin, '/api/history?id=P-026&unit=T3&metric=thickness');
    const rt13 = p026History.body.readings.find(row => row.id === 13);
    check('有效仪器原超差 #7 被本次复测 #13=768 实际接住（replaces=7）',
      rt13 && rt13.replaces === 7 && rt13.value === 768 && rt13.valid === true, rt13);
    await SA.mark('A-retest-registered');

    await SA.page.locator('[data-complete="i2"]').click();
    await SA.page.locator('[data-joint-item][data-batch="P-026"][data-item-status="done"]').waitFor();
    await SA.page.locator('[data-item-done][data-completion-state="eligible"]').waitFor();
    check('P-026 复测与核对完成且放行状态 eligible',
      (await SA.page.locator('[data-item-done]').getAttribute('data-completion-state')) === 'eligible' &&
      (await SA.page.locator('[data-item-done]').innerText()).includes('#13'));
    await SA.mark('A-complete');

    // ---------- 质量员：P-026 放行核对判断并形成新签发 #2 ----------
    const Q = await role(browser, 'quality-P-026');
    roles.push(Q);
    await Q.page.goto(origin + '/?view=check&id=P-026', { waitUntil: 'domcontentloaded' });
    await Q.page.locator('[data-decision-state="eligible"]').waitFor();
    await label(Q.page, '处置结果').selectOption('release');
    await label(Q.page, '质量负责人').fill('沈质量');
    await label(Q.page, '签发说明').fill('联合复核补查768落在740–780，两箱覆盖满足，授权新签发');
    await button(Q.page, '签发结论').click();
    await Q.page.locator('[data-signed="2"]').waitFor();
    await Q.mark('Q-sign-P026-2');
    const d1 = await apiJson(origin, '/api/decision?id=P-026&number=1');
    const d2 = await apiJson(origin, '/api/decision?id=P-026&number=2');
    check('原签发 #1 仍按原号查验且冻结 791/隔离',
      d1.status === 200 && d1.body.outcome === 'hold' &&
      d1.body.readings.find(row => row.id === 7).value === 791);
    check('新签发 #2 接住复测 #13=768 并放行',
      d2.status === 200 && d2.body.outcome === 'release' &&
      d2.body.readings.find(row => row.id === 13).value === 768);
    const csv1 = await fetch(origin + '/api/certificate?id=P-026&number=1').then(r => r.text());
    const csv2 = await fetch(origin + '/api/certificate?id=P-026&number=2').then(r => r.text());
    check('两份 CSV 各自按原号保留原超差与新复测行',
      /P-026,1,hold,T3,B,thickness,7,791,gauge/.test(csv1) &&
      /P-026,2,release,T3,B,thickness,13,768,gauge/.test(csv2));

    // ---------- 复盘员查到 P-026 已完成办理与新签发 ----------
    await R.page.locator('[data-refresh-case]').click();
    await R.page.locator('[data-joint-item="i2"][data-item-status="done"]').waitFor();
    await R.page.locator('[data-joint-item="i2"] [data-batch-brief]').waitFor();
    check('复核单显示 P-026 已完成并指向最新签发 #2',
      (await R.page.locator('[data-joint-item="i2"] [data-batch-brief]').innerText()).includes('最新签发 #2'));
    await R.mark('R-sees-A-done');
    await globalLink(R.page, '工位接办台').click();
    await R.page.locator('[data-board-ready="ready"]').waitFor();
    await R.page.locator('[data-joint-item][data-batch="P-026"][data-item-status="done"]').waitFor();
    check('办理台可查到其他批（P-026）已完成的工位办理',
      (await R.page.locator('[data-joint-item][data-batch="P-026"]').innerText()).includes('曲面试制组·P-026工位') &&
      (await R.page.locator('[data-completion-state="eligible"]').count()) >= 1);
    await R.mark('R-query-completed-A');

    // ---------- 新事实使尚未承接的 P-024 项失去原依据 ----------
    const fact = await apiPost(origin, '/api/reading', 'joint-ext-p024-fact-1', {
      unit: 'T3', metric: 'thickness', instrument: 'gauge', analyst: '另一检验员',
      at: '2026-12-08T08:30:00.000Z', value: 1031, replaces: 7, reason: '加测仍超上限，构成新事实',
    }, 'P-024');
    check('新事实登记为 P-024 读数 #10 并接替原锚点 #7', fact.status === 201 && fact.body.revision === 10, fact.body);

    await R.page.locator('a[href*="view=joint"][href*="JR-01"]').first().click();
    await R.page.locator('[data-joint-case-root="JR-01"]').waitFor();
    await R.page.locator('[data-joint-item="i1"][data-basis="superseded"]').waitFor();
    check('未承接的 P-024 项被标出依据变化（#7 已被 #10 接替）',
      (await R.page.locator('[data-joint-item="i1"] [data-basis-line]').innerText()).includes('接替读数 #10') &&
      (await R.page.locator('[data-joint-item="i1"] [data-scope-anchor]').getAttribute('data-scope-anchor')) === '7');
    await R.page.locator('[data-reconfirm="i1"]').click();
    await R.page.locator('[data-joint-item="i1"][data-basis="current"]').waitFor();
    await R.page.locator('[data-joint-item="i1"] [data-scope-anchor="10"]').waitFor();
    check('复盘员重新确认后锚点固定到当前实测 #10 并留痕',
      (await R.page.locator('[data-reconfirm-log]').innerText()).includes('#7 → #10'));
    await R.mark('R-reconfirm-B');

    // ---------- P-024 工位认领重新确认后的项并完成补查 ----------
    const SB = await role(browser, 'station-P-024');
    roles.push(SB);
    await SB.page.goto(origin + '/?view=board&batch=P-024', { waitUntil: 'domcontentloaded' });
    await SB.page.locator('[data-board-ready="ready"]').waitFor();
    await SB.page.locator('[data-joint-item][data-batch="P-024"][data-item-status="open"]').waitFor();
    const bCard = SB.page.locator('[data-joint-item][data-batch="P-024"]');
    check('P-024 工位看到的是重新确认后的明确实测组 #10=1031 与支架规格',
      (await bCard.innerText()).includes('明确实测') && (await bCard.innerText()).includes('1031') &&
      (await bCard.innerText()).includes('980–1020'));
    await label(SB.page, '工位名称').fill('曲面试制组·P-024工位');
    await label(SB.page, '经办人').fill('罗工');
    await SB.page.locator('[data-claim="i1"]').click();
    await SB.page.locator('[data-joint-item][data-batch="P-024"][data-item-status="claimed"]').waitFor();
    await SB.page.locator('[data-task-anchor="10"]').waitFor();
    await SB.mark('B-claim');

    await label(SB.page, '检测设备').selectOption('gauge');
    await label(SB.page, '检测时间（UTC）').fill('2026-12-09T14:00');
    await label(SB.page, '复测读数').fill('1006');
    await label(SB.page, '检验员').fill('罗工');
    await label(SB.page, '复测依据').fill('联合复核JR-01补查：P-024工位有效仪复测');
    await SB.page.locator('[data-retest-submit="i1"]').click();
    await SB.page.waitForFunction(() => /读数 #11/.test(document.querySelector('#feedback')?.textContent ?? ''));
    const p024History = await apiJson(origin, '/api/history?id=P-024&unit=T3&metric=thickness');
    const rt11 = p024History.body.readings.find(row => row.id === 11);
    check('P-024 有效仪器超差链 #10→#11=1006 被接住',
      rt11 && rt11.replaces === 10 && rt11.value === 1006 && rt11.valid === true, rt11);
    await SB.mark('B-retest-registered');

    await SB.page.locator('[data-complete="i1"]').click();
    await SB.page.locator('[data-joint-item][data-batch="P-024"][data-item-status="done"]').waitFor();
    await SB.page.locator('[data-item-done][data-completion-state="eligible"]').waitFor();
    await SB.mark('B-complete');

    // 锚点不被概览最新点自动顶替
    const ovNow = await apiJson(origin, '/api/cross-overview?metric=thickness&instrument=gauge');
    const p024Now = ovNow.body.batches.find(b => b.id === 'P-024');
    const latest = p024Now.points.find(p => p.unit === 'T3');
    const caseNow = await apiJson(origin, '/api/joint-case?code=JR-01');
    const i1Api = caseNow.body.items.find(item => item.id === 'i1');
    const i2Api = caseNow.body.items.find(item => item.id === 'i2');
    check('重开概览只见最新点 #11=1006，但已承接证据仍固定 #10、办结链指向 #11',
      latest.id === 11 && latest.value === 1006 &&
      i1Api.scope.anchorId === 10 && i1Api.task.anchorReadingId === 10 &&
      i1Api.completion.retestReadingId === 11 &&
      i2Api.scope.kind === 'decision' && i2Api.scope.number === 1 && i2Api.completion.retestReadingId === 13,
      { latest, i1: { anchor: i1Api.scope.anchorId, task: i1Api.task.anchorReadingId, done: i1Api.completion.retestReadingId } });
    check('P-024 工位卡片任务锚点仍为认领时的 #10',
      (await SB.page.locator('[data-task-anchor]').getAttribute('data-task-anchor')) === '10');

    // ---------- 质量员为 P-024 形成其第一份签发 ----------
    const Q2 = await role(browser, 'quality-P-024');
    roles.push(Q2);
    await Q2.page.goto(origin + '/?view=check&id=P-024', { waitUntil: 'domcontentloaded' });
    await Q2.page.locator('[data-decision-state="eligible"]').waitFor();
    await label(Q2.page, '处置结果').selectOption('release');
    await label(Q2.page, '质量负责人').fill('沈质量');
    await label(Q2.page, '签发说明').fill('联合复核闭环，复测1006在980–1020内且覆盖齐全，授权签发');
    await button(Q2.page, '签发结论').click();
    await Q2.page.locator('[data-signed="1"]').waitFor();
    await Q2.mark('Q-sign-P024-1');
    const dP024 = await apiJson(origin, '/api/decision?id=P-024&number=1');
    check('P-024 新签发 #1 放行且含复测 #11=1006',
      dP024.body.outcome === 'release' && dP024.body.readings.find(r => r.id === 11).value === 1006);

    // ---------- 复盘员最终查询：复核单与办理台（同文档内刷新，保持时序连续） ----------
    await R.page.locator('[data-refresh-case]').click();
    await R.page.locator('[data-joint-item="i1"][data-item-status="done"]').waitFor();
    await R.page.locator('[data-joint-item="i2"][data-item-status="done"]').waitFor();
    check('复核单两项均办结且保留全部时序事件',
      await R.page.locator('[data-event-type]').count() >= 8);
    await R.mark('R-final-case-refresh');
    await globalLink(R.page, '工位接办台').click();
    await R.page.locator('[data-board-ready="ready"]').waitFor();
    check('办理台列出两批不同工位的完成办理',
      await R.page.locator('[data-joint-item][data-item-status="done"]').count() === 2 &&
      (await R.page.locator('.timeline, main').innerText()).includes('P-024工位'));
    await R.mark('R-final-board');

    const boardFinal = await apiJson(origin, '/api/joint-board');
    check('接口终态：一笔 JR-01 含两个 done 项，工位分别留痕',
      boardFinal.body.cases.length === 1 && boardFinal.body.cases[0].items.length === 2 &&
      boardFinal.body.cases[0].items.every(i => i.status === 'done') &&
      boardFinal.body.cases[0].items.map(i => i.claim.station).sort().join('|') ===
        ['曲面试制组·P-024工位', '曲面试制组·P-026工位'].sort().join('|'));
  } catch (error) {
    fatal = { message: error.message, stack: error.stack };
  } finally {
    // 汇总每个角色的真实时序与 CLS，然后关闭全部上下文。
    for (const r of roles) {
      try {
        const segments = await segmentsOf(r);
        const shifts = await r.shifts();
        const cls = layout(shifts);
        checks.push({ name: '角色 ' + r.name + ' 无浏览器错误', ok: r.errors.length === 0, detail: r.errors });
        checks.push({ name: '角色 ' + r.name + ' CLS ≤ 0.05', ok: cls <= 0.05, detail: { cls } });
        roleReports.push({ name: r.name, cls, errors: r.errors, apiCalls: r.apiCalls, segments,
          shifts: shifts.filter(e => !e.recent).sort((a, b) => b.shift - a.shift).slice(0, 10) });
      } catch (error) {
        roleReports.push({ name: r.name, cls: null, errors: [...r.errors, 'collect: ' + error.message],
          apiCalls: r.apiCalls, segments: [] });
      }
      try { await r.close(); } catch { /* 已关闭 */ }
    }
  }
  const maxCls = Math.max(0, ...roleReports.map(r => r.cls ?? 0));
  return { checks, budget, maxCls, roles: roleReports, fatal };
}
