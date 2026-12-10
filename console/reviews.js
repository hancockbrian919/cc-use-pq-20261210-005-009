import { el, field, link, names, select, stages, title } from './ui.js';

function fmtTime(value) {
  return value ? value.replace('T', ' ').replace('.000Z', ' UTC') : '—';
}

function anchorPanel(item, metric) {
  const anchor = item.anchor;
  const spec = anchor.spec;
  const panel = el('div', { class: 'anchor-panel', 'data-anchor': anchor.kind });
  if (anchor.kind === 'decision') {
    const entry = anchor.entry;
    panel.append(
      el('h3', {}, '承接签发 ' + item.batch + ' · ' + stages[anchor.outcome] + ' #' + anchor.number),
      el('p', { 'data-anchor-decision': anchor.number },
        '证据修订 ' + anchor.evidenceRevision + ' · 签发校验 ' + anchor.decisionDigest.slice(0, 12) + '…'),
      el('p', {}, '锁定读数 #' + entry.id + '：' + entry.unit + ' · ' + names[metric] +
        ' 原值 ' + entry.value + ' · ' + entry.instrument + (entry.valid ? '（有效设备）' : '（设备超有效期）') +
        ' · ' + fmtTime(entry.at)),
      el('p', { class: 'anchor-spec', 'data-anchor-spec': spec.min + '-' + spec.max },
        '该批实际生效规格：' + spec.min + '–' + spec.max + ' µm（' + item.profile + '）'),
      el('nav', { class: 'line' },
        link('据原号查验签发 #' + anchor.number,
          { id: item.batch, view: 'archive', number: anchor.number, reading: entry.id }),
        link('打开该批当前分布', { id: item.batch, view: 'chart', metric })),
    );
  } else {
    panel.append(
      el('h3', {}, '承接一组明确实测 · ' + item.batch),
      el('p', { 'data-anchor-readings': anchor.readingIds.join(',') },
        '发起复核时锁定读数 ' + anchor.readingIds.map(id => '#' + id).join('、') + '，概览最新点不会自动顶替。'),
      ...anchor.entries.map(entry => el('p', {},
        '读数 #' + entry.id + '：' + entry.unit + ' · ' + names[metric] + ' 原值 ' + entry.value +
        ' · ' + entry.instrument + (entry.valid ? '（有效设备）' : '（设备超有效期）') + ' · ' + fmtTime(entry.at))),
      el('p', { class: 'anchor-spec', 'data-anchor-spec': spec.min + '-' + spec.max },
        '该批实际生效规格：' + spec.min + '–' + spec.max + ' µm（' + item.profile + '）'),
      el('nav', { class: 'line' },
        link('打开该批检测历史', { id: item.batch, view: 'input', unit: anchor.unit, metric }),
        link('打开该批单批分布', { id: item.batch, view: 'chart', metric })),
    );
  }
  return panel;
}

function basisPanel(item) {
  const changed = item.basis?.changed;
  return el('div', {
    class: 'basis ' + (changed ? 'basis-changed' : 'basis-pinned'),
    'data-basis': changed ? 'changed' : 'pinned',
  }, ...item.basis.pins.map(pin => pin.changed ?
    el('p', { class: 'warning', 'data-basis-pin': pin.readingId },
      '新事实：锁定读数 #' + pin.readingId + ' 的当前裁决已变为 #' + pin.currentId +
      '（原值 ' + pin.current.value + '，' + (pin.current.valid ? '有效设备' : '设备过期') + '）。' +
      '承接证据仍按原锁定项办理，不会自动顶替。') :
    el('p', { class: 'good', 'data-basis-pin': pin.readingId },
      '锁定读数 #' + pin.readingId + ' 仍是该样件与指标的当前裁决证据。')));
}

function retestPanel(item, metric) {
  const retest = item.retest;
  const primaryUnit = item.anchor.kind === 'decision' ? item.anchor.entry.unit : item.anchor.unit;
  if (retest) {
    return el('div', { class: 'retest-panel', 'data-retest': retest.id },
      el('h3', {}, '本次复测已接住'),
      el('p', {}, '补测读数 #' + retest.id + ' · 原值 ' + retest.value + ' · ' + retest.instrument +
        ' · ' + (retest.valid ? '有效设备' : '设备无效') + ' · 核对状态 ' + (stages[retest.status] ?? retest.status)),
      retest.reason ? el('p', { class: 'secondary' }, '复测依据：' + retest.reason) : null,
      link('在检测录入中查看历史', { id: item.batch, view: 'input', unit: primaryUnit, metric }));
  }
  return el('div', { class: 'retest-panel retest-required', 'data-retest-missing': item.batch },
    el('h3', {}, '必须补查的复验尚未登记'),
    el('p', {}, '认领后须针对锁定的原证据，用更晚的有效设备登记一条替代读数并填写复测依据。'),
    link('去 ' + item.batch + ' 登记补测',
      { id: item.batch, view: 'input', unit: primaryUnit, metric }));
}

function claimForm(review, item, write, report, refresh) {
  const station = el('input', { maxlength: 40, required: true, value: item.batch + ' · ' + item.team + '工位' });
  const claimant = el('input', { maxlength: 28, required: true, placeholder: '认领工位经办人' });
  const button = el('button', { type: 'submit' }, '认领本批复核');
  const form = el('form', { 'data-claim-form': item.batch },
    el('h3', {}, '工位认领'),
    field('工位名称', station), field('认领人', claimant), button);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    button.disabled = true;
    try {
      await write('review-claim', { review: review.id, batch: item.batch,
        station: station.value, claimant: claimant.value });
      refresh();
    } catch (error) {
      report(error.message, true);
      button.disabled = false;
    }
  });
  return form;
}

function reconfirmForm(review, item, write, report, refresh, reviewer) {
  const by = el('input', { maxlength: 28, required: true, value: reviewer ?? '' });
  const note = el('textarea', { rows: 2, maxlength: 160, required: true,
    placeholder: '核对新事实后，说明仍按原证据继续办理的理由' });
  const button = el('button', { type: 'submit', 'data-reconfirm-button': item.batch }, '重新确认该项');
  const form = el('form', { class: 'reconfirm-form', 'data-reconfirm-form': item.batch },
    el('h3', {}, '复盘员重新确认'),
    field('复盘员', by), field('重新确认说明', note), button);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    button.disabled = true;
    try {
      await write('review-reconfirm', { review: review.id, batch: item.batch, by: by.value, note: note.value });
      refresh();
    } catch (error) {
      report(error.message, true);
      button.disabled = false;
    }
  });
  return form;
}

function completeForm(review, item, write, report, refresh) {
  const verdict = select('verdict', [['checked', '复测与核对通过'], ['escalated', '仍有异常，升级质量判定']], 'checked');
  const note = el('textarea', { rows: 2, maxlength: 160, placeholder: '本批复测与核对结论' });
  const button = el('button', { type: 'submit', 'data-complete-button': item.batch }, '完成复测与核对');
  const form = el('form', { 'data-complete-form': item.batch },
    el('h3', {}, '工位完成核对'),
    field('核对结论', verdict), field('核对说明', note), button);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    button.disabled = true;
    try {
      await write('review-complete', { review: review.id, batch: item.batch,
        verdict: verdict.value, note: note.value });
      refresh();
    } catch (error) {
      report(error.message, true);
      button.disabled = false;
    }
  });
  return form;
}

function itemCard(review, item, deps) {
  const card = el('section', {
    class: 'card review-item', 'data-review-item': item.batch, 'data-state': item.state,
  });
  card.append(el('div', { class: 'review-item-head' },
    el('h2', {}, item.batch + ' · ' + (item.title ?? '')),
    el('span', { class: 'badge state-badge-' + item.state, 'data-item-state-badge': item.state },
      { pending: '待认领', claimed: '已认领 · 办理中', done: '已完成' }[item.state])));
  card.append(el('p', { class: 'secondary' }, item.line + ' · ' + item.team + ' · 复核项号 ' +
    review.id + '/' + item.batch));
  card.append(anchorPanel(item, review.metric));
  card.append(basisPanel(item));

  if (item.state === 'pending') {
    if (item.reconfirmations.length) {
      card.append(el('div', { class: 'reconfirm-record', 'data-reconfirmed': item.reconfirmations.length },
        ...item.reconfirmations.map(rc => el('p', {}, '已重新确认（' + fmtTime(rc.at) + '）：' + rc.by + ' — ' + rc.note))));
    }
    card.append(reconfirmForm(review, item, deps.write, deps.report, deps.refresh, review.reviewer));
    card.append(claimForm(review, item, deps.write, deps.report, deps.refresh));
  }

  if (item.state === 'claimed') {
    card.append(el('div', { class: 'claim-record', 'data-claim': item.batch },
      el('p', {}, '承接工位：' + item.claim.station + ' · 认领人 ' + item.claim.claimant + ' · ' + fmtTime(item.claim.at))));
    card.append(retestPanel(item, review.metric));
    card.append(completeForm(review, item, deps.write, deps.report, deps.refresh));
  }

  if (item.state === 'done') {
    card.append(el('div', { class: 'claim-record', 'data-claim': item.batch },
      el('p', {}, '承接工位：' + item.claim.station + ' · 认领人 ' + item.claim.claimant + ' · ' + fmtTime(item.claim.at))));
    card.append(retestPanel(item, review.metric));
    const completion = item.completion;
    card.append(el('div', { class: 'completion-record', 'data-completion': item.batch },
      el('h3', {}, '办理完成 · ' + (completion.verdict === 'escalated' ? '升级判定' : '核对通过')),
      el('p', {}, '补测 #' + completion.retestReadingId + '（' + completion.retestValue +
        '，' + (stages[completion.retestStatus] ?? completion.retestStatus) + '） · ' + fmtTime(completion.at)),
      completion.note ? el('p', {}, completion.note) : null,
      el('nav', { class: 'line' },
        link('质量员放行核对', { id: item.batch, view: 'check' }),
        item.batchState?.latestDecision ?
          link('查阅最新签发 #' + item.batchState.latestDecision.number + '（' +
            stages[item.batchState.latestDecision.outcome] + '）',
            { id: item.batch, view: 'archive', number: item.batchState.latestDecision.number }) : null)));
  }
  return card;
}

function timeline(review) {
  const events = [];
  for (const item of review.items) {
    events.push({ at: review.at, text: item.batch + ' 复核项随联合复核 ' + review.id + ' 发出' });
    if (item.claim) events.push({ at: item.claim.at,
      text: item.batch + ' 由 ' + item.claim.station + '（认领人 ' + item.claim.claimant +
        '）认领，承接锁定证据' });
    for (const rc of item.reconfirmations) events.push({ at: rc.at,
      text: item.batch + ' 经复盘员 ' + rc.by + ' 重新确认' + (rc.basisChanged ? '（依据已变化）' : '') });
    if (item.completion) events.push({ at: item.completion.at,
      text: item.batch + ' 完成复测与核对（补测 #' + item.completion.retestReadingId + '）' });
  }
  events.sort((a, b) => a.at.localeCompare(b.at));
  return el('section', { class: 'card', 'data-review-events-card': '' },
    el('h2', {}, '各批办理时序（可查其他批已完成的办理）'),
    el('ol', { class: 'timeline', 'data-review-events': '' },
      ...events.map(event => el('li', { 'data-event-at': event.at },
        el('time', {}, fmtTime(event.at)), el('span', {}, event.text)))));
}

async function listView({ read }) {
  const { reviews } = await read('reviews');
  const body = reviews.length ? el('section', { class: 'stack', 'data-review-list': '' },
    ...reviews.map(review => el('article', { class: 'card', 'data-review-card': review.id },
      el('h2', {}, review.id + ' · ' + review.title),
      el('p', { class: 'secondary' }, review.reviewer + ' 发起 · ' + fmtTime(review.at) +
        ' · ' + names[review.metric] + ' / ' + review.instrument),
      el('p', { 'data-review-counts': review.id },
        '状态 ' + (review.status === 'closed' ? '全部办结' : '办理中') +
        ' · 待认领 ' + review.counts.pending + ' · 已认领 ' + review.counts.claimed +
        ' · 已完成 ' + review.counts.done + ' · 批次 ' + review.batches.join('、')),
      link('打开复核 ' + review.id, { view: 'reviews', review: review.id })))) :
    el('p', { class: 'card', 'data-review-empty': '' },
      '尚未发起联合复核。只打开分布图比较不会向任何批次工位发出办理承诺；请在四批联览中选定两批以上证据后发起。');
  return [title('联合复核办理台', '一笔联合复核锁定各批选定的签发或明确实测；各批工位分别认领、按原承诺办理。'),
    body, link('返回四批读数联览', { view: 'overview' })];
}

async function detailView(deps, reviewId) {
  const review = await deps.read('review', { review: reviewId });
  const counts = review.items.reduce((acc, item) => { acc[item.state] += 1; return acc; },
    { pending: 0, claimed: 0, done: 0 });
  const refreshButton = el('button', { type: 'button', 'data-review-refresh': '1' }, '刷新办理状态');
  refreshButton.addEventListener('click', () => deps.refresh());
  const header = el('section', { class: 'card review-header', 'data-review-id': review.id,
    'data-review-status': review.status, ...(review.status === 'closed' ? { 'data-all-done': '1' } : {}) },
    el('h1', {}, review.id + ' · ' + review.title),
    el('p', { class: 'secondary' }, review.reviewer + ' 发起于 ' + fmtTime(review.at) +
      ' · 指标 ' + names[review.metric] + ' · 设备 ' + review.instrument),
    review.note ? el('p', {}, review.note) : null,
    el('p', { 'data-progress': '' }, '办理进度：待认领 ' + counts.pending + ' · 已认领 ' + counts.claimed +
      ' · 已完成 ' + counts.done + ' / ' + review.items.length),
    el('div', { class: 'line' }, refreshButton,
      link('返回复核列表', { view: 'reviews' }),
      link('回到四批联览', { view: 'overview' })));
  return [title('联合复核 ' + review.id, '锚点证据在发起时冻结；重新打开概览看到的最新点不会顶替已承接证据。'),
    header,
    el('section', { class: 'review-grid', 'data-review-items': '' },
      ...review.items.map(item => itemCard(review, item, deps))),
    timeline(review)];
}

export async function render(deps) {
  const reviewId = deps.query.get('review');
  if (!reviewId) return listView(deps);
  try {
    return await detailView(deps, reviewId);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return [title('打不开联合复核', error.message), link('返回复核列表', { view: 'reviews' })];
  }
}
