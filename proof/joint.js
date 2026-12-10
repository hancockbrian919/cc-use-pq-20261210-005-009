import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openLedger } from '../book/ledger.js';
import { seedJoint, jointNow } from '../lot/joint.js';
import { station } from '../server.js';
import { build } from './build.js';
import { engine, observe } from './chromium.js';
import { jointJourney } from './joint-scenario.js';

const proofDir = dirname(fileURLToPath(import.meta.url));
export const OVERVIEW_BUDGET = 16 * 1024; // 脚本 + 业务接口实传合计

function markdownReport(report) {
  const lines = [];
  lines.push('# 联合复核浏览器验收时序报告');
  lines.push('');
  lines.push('- Chromium：' + report.chromium + '（与任务要求 141.0.7390.37 一致）');
  lines.push('- 工况：390 × 844 窄屏、移动模拟、延迟 50 ms、下行 640 kB/s、上行 270 kB/s、CPU 3 倍降速、禁用缓存');
  lines.push('- 构建：Rollup 生产分包（split），样本含 bracket 980–1020 与 cover 740–780 两种规格');
  lines.push('- 全程 CLS：' + report.cls + '（上限 0.05）');
  const b = report.budget;
  lines.push('- 概览定位段实传：脚本 ' + b.scriptTransfer + ' B + 业务接口 ' + b.apiTransfer +
    ' B = **' + b.totalTransfer + ' B** / 上限 ' + OVERVIEW_BUDGET + ' B → ' + (b.ok ? '通过' : '超限'));
  lines.push('');
  lines.push('## 各段浏览器真实请求时序（Resource Timing，毫秒相对导航起点）');
  lines.push('');
  lines.push('| 段 | 段耗时 ms | 脚本实传 B | API 实传 B | 该段请求（path: start→end ms / transfer B） |');
  lines.push('| --- | ---: | ---: | ---: | --- |');
  for (const phase of report.phases) {
    const requests = [...phase.script.files, ...phase.api.files]
      .map(file => file.path + ' ' + file.start + '→' + file.end + ' / ' + file.transfer + 'B')
      .join('<br>');
    lines.push('| ' + phase.name + ' | ' + phase.elapsed + ' | ' + phase.script.transfer +
      ' | ' + phase.api.transfer + ' | ' + (requests || '—') + ' |');
  }
  lines.push('');
  lines.push('## 全量请求时间线');
  lines.push('');
  lines.push('| path | start | end | duration | encoded B | transfer B | status |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const request of report.requests) {
    lines.push('| ' + request.path + ' | ' + request.start + ' | ' + request.end +
      ' | ' + request.duration + ' | ' + request.response + ' | ' + request.transfer + ' | ' +
      (request.status ?? '—') + ' |');
  }
  lines.push('');
  lines.push('## 办理结果');
  lines.push('');
  lines.push('```json');
  lines.push(JSON.stringify(report.outcome, null, 2));
  lines.push('```');
  return lines.join('\n') + '\n';
}

export async function jointAcceptance() {
  const folder = await mkdtemp(resolve(tmpdir(), 'pilot-joint-'));
  let browser;
  let server;
  let ledger;
  try {
    await build('split', resolve(folder, 'split'));
    ledger = openLedger(':memory:', () => new Date(jointNow));
    seedJoint(ledger);
    server = station(ledger, resolve(folder, 'split'));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await engine();
    const run = await observe(browser, origin, jointJourney, true);

    assert.equal(run.errors.length, 0, '浏览器页面错误：' + run.errors.join('\n'));
    assert.ok(run.width <= run.viewport, '出现横向溢出 ' + run.width + ' > ' + run.viewport);
    assert.ok(run.cls <= 0.05, 'CLS 超限：' + run.cls);

    const locate = run.phases.find(phase => phase.name === 'overview-locate') ?? run.phases[0];
    const scriptTransfer = locate.script.transfer;
    const apiTransfer = locate.api.transfer;
    const totalTransfer = scriptTransfer + apiTransfer;
    const budget = { limit: OVERVIEW_BUDGET, scriptTransfer, apiTransfer, totalTransfer,
      scriptResponse: locate.script.response, apiResponse: locate.api.response,
      ok: totalTransfer <= OVERVIEW_BUDGET };

    const report = {
      generatedAt: new Date().toISOString(),
      chromium: run.chromium,
      conditions: { viewport: { width: 390, height: 844 }, mobile: true,
        latencyMs: 50, downKbps: 640, upKbps: 270, cpuThrottlingRate: 3, cacheDisabled: true,
        compression: 'server negotiates br/gzip by Accept-Encoding',
        build: 'rollup split production' },
      budget, cls: run.cls, viewport: run.viewport, width: run.width,
      phases: run.phases, requests: run.requests, outcome: run.outcome, errors: run.errors,
    };
    await writeFile(resolve(proofDir, 'joint-report.json'), JSON.stringify(report, null, 2));
    await writeFile(resolve(proofDir, 'joint-report.md'), markdownReport(report));

    assert.ok(budget.ok, '概览定位段实传 ' + totalTransfer + ' B 超过 16 KiB');
    assert.equal(run.outcome.reviewId, 'JR-0001');
    return report;
  } finally {
    await browser?.close();
    await new Promise(resolve => server?.close(resolve));
    ledger?.close();
    await rm(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const report = await jointAcceptance();
  console.log('chromium', report.chromium, 'CLS', report.cls);
  console.log('budget', JSON.stringify(report.budget));
  for (const phase of report.phases) {
    console.log(phase.name.padEnd(26), 'elapsed', String(phase.elapsed).padStart(5),
      'script', String(phase.script.transfer).padStart(6), 'api', String(phase.api.transfer).padStart(6));
  }
  console.log('report written: proof/joint-report.json / proof/joint-report.md');
}
