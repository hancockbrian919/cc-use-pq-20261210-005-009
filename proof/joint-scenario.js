import assert from 'node:assert/strict';

// 四批概览 → 旧单批分布 → 发起联合复核 → 两批工位分别认领/补测/核对 →
// 一批办结后另一批按原承诺继续 → 新事实触发未认领项重新确认 → 质量员新签发与原号查验。
// 全程在窄屏限速、禁缓存的 Chromium 141 生产构建上由 proof/joint.js 驱动。
export async function jointJourney(page, origin, phase) {
  const headerOverview = page.locator('.bar a[href="/?view=overview"]');
  const headerReviews = page.locator('.bar a[href="/?view=reviews"]');
  const reviewDetail = id => page.locator('[data-review-id="' + id + '"]');
  const item = batch => page.locator('[data-review-item="' + batch + '"]');

  async function openReview(id) {
    await headerReviews.click();
    await page.locator('[data-review-list]').waitFor();
    await page.getByRole('link', { name: '打开复核 ' + id }).click();
    await reviewDetail(id).waitFor();
  }

  // ── 1. 打开四批概览，定位异常与证据范围（预算计量段）────────────────────
  await page.goto(origin + '/?view=overview&metric=thickness');
  await page.locator('[data-overview-ready="thickness"]').waitFor();
  await phase('overview', 'overview-locate');

  assert.deepEqual(await page.locator('[data-batch]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-batch'))), ['P-021', 'P-022', 'P-023', 'P-024']);
  assert.match(await page.locator('[data-overview-summary]').textContent(), /有资料 2 批/);
  assert.match(await page.locator('[data-overview-summary]').textContent(), /缺资料 2 批/);

  const p21Card = page.locator('[data-batch="P-021"]');
  const p22Card = page.locator('[data-batch="P-022"]');
  assert.match(await p21Card.locator('[data-spec-badge]').textContent(), /980–1020/);
  assert.match(await p22Card.locator('[data-spec-badge]').textContent(), /740–780/);
  assert.match(await page.locator('[data-batch="P-024"] [data-spec-badge]').textContent(), /980–1020/);
  assert.match(await page.locator('[data-batch="P-023"] [data-spec-badge]').textContent(), /740–780/);

  assert.match(await p21Card.locator('[data-board-badge]').textContent(), /含正式签发证据 #1/);
  const p21Row7 = p21Card.locator('[data-overview-row="7"]');
  assert.equal(await p21Row7.getAttribute('data-state'), 'outlier');
  assert.match(await p21Row7.textContent(), /1026/);
  assert.match(await p21Row7.textContent(), /签发 #1/);
  assert.match(await p22Card.locator('[data-board-badge]').textContent(), /当前可见检测/);
  const p22Row4 = p22Card.locator('[data-overview-row="4"]');
  assert.equal(await p22Row4.getAttribute('data-state'), 'outlier');
  assert.match(await p22Row4.textContent(), /792/);
  assert.match(await p22Row4.textContent(), /当前可见检测/);
  const p24Row1 = page.locator('[data-batch="P-024"] [data-overview-row="1"]');
  assert.equal(await p24Row1.getAttribute('data-state'), 'uncalibrated');
  assert.match(await p24Row1.textContent(), /1004/);
  assert.match(await page.locator('[data-batch="P-024"] [data-board-badge]').textContent(), /无有效设备读数/);
  assert.match(await page.locator('[data-batch="P-023"] [data-missing="P-023"]').textContent(), /没有所选指标的读数/);

  // 只开图、尚未发起复核：任何工位都还没有办理承诺。
  const emptyReviews = await page.evaluate(async base => {
    const response = await fetch(base + '/api/reviews');
    return response.json();
  }, origin);
  assert.equal(emptyReviews.reviews.length, 0);

  // ── 2. 打开一批的旧单批分布地址查单案 ────────────────────────────────────
  await p21Card.locator('a[href*="view=chart"]').first().click();
  await page.locator('[data-area="chart"]').waitFor();
  await page.locator('[data-series="thickness"]').waitFor();
  assert.match(page.url(), /id=P-021&view=chart/);
  const oldChartRows = await page.locator('[data-point]').allTextContents();
  assert.match(oldChartRows.at(-1), /1026/);
  assert.match(oldChartRows.at(-1), /超出规格/);
  await phase('chart', 'single-chart');

  // ── 3. 回到概览并选定两批证据 ────────────────────────────────────────────
  await headerOverview.click();
  await page.locator('[data-overview-ready="thickness"]').waitFor();
  await phase('overview', 'reopen-overview');

  await page.locator('[data-pick="P-021:7"]').check();
  await page.locator('[data-pick="P-022:4"]').check();
  await page.locator('[data-composer-scope][data-pick-count="2"]').waitFor();
  assert.match(await page.locator('[data-composer-scope]').textContent(), /P-021 ← #7/);
  assert.match(await page.locator('[data-composer-scope]').textContent(), /P-022 ← #4/);
  await page.locator('[data-composer-form] textarea').fill(
    '两批为同类厚度异常但规格不同：P-021 按 980–1020、P-022 按 740–780 判定，请各批工位分别补查。');
  await phase('overview', 'select-evidence');

  // ── 4. 发起一笔联合复核 ───────────────────────────────────────────────
  await page.locator('[data-create-review]').click();
  await reviewDetail('JR-0001').waitFor();
  await item('P-021').waitFor();
  await item('P-022').waitFor();
  await phase('reviews', 'review-created');

  assert.equal(await reviewDetail('JR-0001').getAttribute('data-review-status'), 'open');
  const p21Item = item('P-021');
  const p22Item = item('P-022');
  assert.equal(await p21Item.locator('[data-anchor-decision]').getAttribute('data-anchor-decision'), '1');
  assert.match(await p21Item.locator('[data-anchor] h3').textContent(), /承接签发 P-021 · 隔离 #1/);
  assert.match(await p21Item.locator('[data-anchor]').textContent(), /锁定读数 #7/);
  assert.match(await p21Item.locator('[data-anchor-spec]').textContent(), /980–1020/);
  assert.equal(await p22Item.locator('[data-anchor-readings]').getAttribute('data-anchor-readings'), '4');
  assert.match(await p22Item.locator('[data-anchor]').textContent(), /原值 792/);
  assert.match(await p22Item.locator('[data-anchor-spec]').textContent(), /740–780/);

  // ── 5. P-021 工位认领，明确承接的是签发 #1 / 读数 #7 ───────────────────
  await p21Item.getByLabel('工位名称').fill('甲线 · 北侧加工组工位');
  await p21Item.getByLabel('认领人').fill('沈工位');
  await p21Item.getByRole('button', { name: '认领本批复核', exact: true }).click();
  await p21Item.locator('[data-claim="P-021"]').waitFor();
  assert.equal(await p21Item.getAttribute('data-state'), 'claimed');
  await phase('reviews', 'claim-p021');

  // ── 6. P-021 工位收到必须补查的复验，并在检测录入实际登记有效复测 ────────
  await p21Item.getByRole('link', { name: /去 P-021 登记补测/ }).click();
  await page.locator('[data-area="input"]').waitFor();
  await page.locator('[data-replaces="7"]').waitFor();
  assert.equal(await page.locator('[data-replaces="7"]').getAttribute('data-prior-anomaly'), 'true');
  await page.getByLabel('读数', { exact: true }).fill('1005');
  await page.getByLabel('复测依据').fill('联合复核 JR-0001 要求的补查：桌面测厚仪有效复测，落在 980–1020');
  await page.getByLabel('检验员').fill('何工（甲线工位）');
  await page.getByLabel('检测时间（UTC）').fill('2026-12-06T09:10');
  await page.getByRole('button', { name: '登记检测', exact: true }).click();
  await page.locator('[data-readings="10"]').waitFor();
  assert.match(await page.locator('[data-reading="7"]').textContent(), /已替代/);
  await phase('input', 'retest-p021');

  // ── 7. 重新打开概览：最新点是 #10，但已承接证据不得被自动顶替 ───────────
  await headerOverview.click();
  await page.locator('[data-overview-ready="thickness"]').waitFor();
  await page.locator('[data-overview-row="10"]').waitFor();
  assert.match(await page.locator('[data-overview-row="10"]').textContent(), /1005/);
  assert.equal(await page.locator('[data-overview-row="7"]').count(), 0);
  await phase('overview', 'reopen-after-retest');

  await headerReviews.click();
  await page.locator('[data-review-list]').waitFor();
  await page.getByRole('link', { name: '打开复核 JR-0001' }).click();
  await reviewDetail('JR-0001').waitFor();
  assert.match(await item('P-021').locator('[data-anchor]').textContent(), /锁定读数 #7/);
  assert.match(await item('P-021').locator('[data-anchor]').textContent(), /1026/);
  assert.equal(await item('P-021').getAttribute('data-state'), 'claimed');
  assert.equal(await item('P-021').locator('[data-basis]').getAttribute('data-basis'), 'changed');
  assert.match(await item('P-021').locator('[data-basis]').textContent(), /当前裁决已变为 #10/);
  await phase('reviews', 'pin-anchor');

  // ── 8. P-021 完成复测与核对 ─────────────────────────────────────────────
  await item('P-021').locator('[data-complete-form="P-021"] textarea').fill(
    '补测 #10=1005 在本批 980–1020 规格内，复测与核对完成，提请质量员在放行核对判断是否新签发。');
  await item('P-021').getByRole('button', { name: '完成复测与核对', exact: true }).click();
  await item('P-021').locator('[data-completion="P-021"]').waitFor();
  assert.equal(await item('P-021').getAttribute('data-state'), 'done');
  assert.match(await item('P-021').locator('[data-completion]').textContent(), /补测 #10/);
  await phase('reviews', 'complete-p021');

  // ── 9. 质量员在放行核对判断并形成新的签发 #2 ────────────────────────────
  await item('P-021').getByRole('link', { name: '质量员放行核对' }).click();
  await page.locator('[data-area="check"]').waitFor();
  await page.locator('[data-decision-state="eligible"]').waitFor();
  assert.match(await page.locator('[data-decision-state]').textContent(), /完整样件 3\/3/);
  await page.getByLabel('处置结果').selectOption('release');
  await page.getByLabel('质量负责人').fill('质量员 周敏');
  await page.getByLabel('签发说明').fill(
    '联合复核 JR-0001/P-021：有效仪器超差 #7=1026 经补测 #10=1005 合格，授权形成新签发。');
  await page.getByRole('button', { name: '签发结论', exact: true }).click();
  await page.locator('[data-signed="2"]').waitFor();
  await phase('check', 'sign-p021');

  const original1 = await page.request.get(origin + '/api/decision?id=P-021&number=1').then(r => r.json());
  const new2 = await page.request.get(origin + '/api/decision?id=P-021&number=2').then(r => r.json());
  assert.equal(original1.outcome, 'hold');
  assert.equal(original1.readings.find(row => row.id === 7).value, 1026);
  assert.equal(new2.outcome, 'release');
  assert.equal(new2.readings.find(row => row.id === 10).value, 1005);
  const reviewAfterSign = await page.request.get(origin + '/api/review?review=JR-0001').then(r => r.json());
  const p21View = reviewAfterSign.items.find(entry => entry.batch === 'P-021');
  assert.equal(p21View.anchor.kind, 'decision');
  assert.equal(p21View.anchor.number, 1);
  assert.equal(p21View.anchor.decisionDigest, original1.digest);
  assert.equal(p21View.batchState.latestDecision.number, 2);

  // ── 10. 新事实：P-022 未认领项的锁定点被一条新补测接替 ──────────────────
  const fact = await page.evaluate(async base => {
    const response = await fetch(base + '/api/reading', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'P-022', request: 'joint-fact-p022-retest', data: {
        unit: 'T2', metric: 'thickness', instrument: 'gauge',
        at: '2026-12-06T10:00:00.000Z', value: 770, analyst: '南侧工位 罗工',
        replaces: 4, reason: '联合复核期间新到补测（新事实）' } }),
    });
    return { status: response.status, body: await response.json() };
  }, origin);
  assert.equal(fact.status, 201);
  assert.equal(fact.body.revision, 7);

  await page.goBack();
  await reviewDetail('JR-0001').waitFor();
  await item('P-022').locator('[data-basis="changed"]').waitFor();
  assert.match(await item('P-022').locator('[data-basis]').textContent(), /当前裁决已变为 #7/);
  assert.match(await item('P-022').locator('[data-basis]').textContent(), /770/);
  // 其他批已经完成的办理在同一复核单上可查。
  assert.match(await page.locator('[data-review-events]').textContent(), /P-021 完成复测与核对/);
  await phase('reviews', 'basis-fact');

  // ── 11. 复盘员对尚未承接的 P-022 重新确认该项 ──────────────────────────
  await item('P-022').locator('[data-reconfirm-form="P-022"] textarea').fill(
    '新补测 #7=770 已使当前点合格，但原 #4=792 是有效仪器超差的锁定证据；仍需南侧工位按原承诺核对，重新确认该项。');
  await item('P-022').getByLabel('复盘员').fill('林岚');
  await item('P-022').getByRole('button', { name: '重新确认该项', exact: true }).click();
  await item('P-022').locator('[data-reconfirmed="1"]').waitFor();
  assert.equal(await item('P-022').getAttribute('data-state'), 'pending');
  assert.equal(await item('P-022').locator('[data-anchor-readings]').getAttribute('data-anchor-readings'), '4');
  await phase('reviews', 'reconfirm-p022');

  // ── 12. 不同批的 P-022 工位认领，并按原承诺完成剩余范围 ────────────────
  await item('P-022').getByLabel('工位名称').fill('乙线 · 南侧加工组工位');
  await item('P-022').getByLabel('认领人').fill('罗工位');
  await item('P-022').getByRole('button', { name: '认领本批复核', exact: true }).click();
  await item('P-022').locator('[data-claim="P-022"]').waitFor();
  assert.equal(await item('P-022').getAttribute('data-state'), 'claimed');
  assert.equal(await item('P-022').locator('[data-anchor-readings]').getAttribute('data-anchor-readings'), '4');
  await item('P-022').locator('[data-retest="7"]').waitFor();
  await phase('reviews', 'claim-p022');

  await item('P-022').locator('[data-complete-form="P-022"] textarea').fill(
    '已核对新到补测 #7=770 符合 cover 规格 740–780；原 #4=792 有效仪器超差记录留档，按原承诺完成。');
  await item('P-022').getByRole('button', { name: '完成复测与核对', exact: true }).click();
  await item('P-022').locator('[data-completion="P-022"]').waitFor();
  await page.locator('[data-review-id="JR-0001"][data-all-done="1"]').waitFor();
  assert.equal(await reviewDetail('JR-0001').getAttribute('data-review-status'), 'closed');
  assert.match(await page.locator('[data-progress]').textContent(), /已完成 2 \/ 2/);
  const timeline = await page.locator('[data-review-events]').textContent();
  assert.match(timeline, /P-021 由 甲线 · 北侧加工组工位/);
  assert.match(timeline, /P-022 由 乙线 · 南侧加工组工位/);
  assert.match(timeline, /P-022 经复盘员 林岚 重新确认/);
  await phase('reviews', 'complete-p022');

  // ── 13. 原签发与发出的复核继续据原号查验 ───────────────────────────────
  await item('P-021').getByRole('link', { name: /据原号查验签发 #1/ }).click();
  await page.locator('[data-area="archive"]').waitFor();
  await page.locator('[data-frozen="1"]').waitFor();
  await page.locator('[data-proof="7"]').waitFor();
  const proof7 = await page.locator('[data-proof="7"]').textContent();
  assert.match(proof7, /1026/);
  assert.match(proof7, /超出规格/);
  assert.equal(await page.locator('[data-frozen-reading]').count(), 9);
  await phase('archive', 'verify-original-number');

  await page.goBack();
  await reviewDetail('JR-0001').waitFor();
  await page.locator('[data-review-id="JR-0001"][data-all-done="1"]').waitFor();

  return {
    reviewId: 'JR-0001',
    p21Retest: 10, p21NewDecision: 2, p22FactRetest: 7,
    budgetSegment: 'overview-locate',
    timeline: await page.locator('[data-review-events]').textContent(),
  };
}
