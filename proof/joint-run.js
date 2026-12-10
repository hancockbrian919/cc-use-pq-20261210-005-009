import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openLedger } from '../book/ledger.js';
import { seedCross, crossStamp } from '../lot/cross-fixtures.js';
import { station } from '../server.js';
import { engine } from './chromium.js';
import { runJointAcceptance, OVERVIEW_LIMIT } from './joint-scenario.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const buildDir = process.env.PILOT_BUILD ?? resolve(root, 'dist/split');
const reportJson = process.env.JOINT_REPORT ?? resolve(root, 'var/joint-acceptance.json');
const reportMd = process.env.JOINT_MD ?? resolve(root, 'var/joint-timing.md');

function markdown(report) {
  const lines = [];
  lines.push('# 跨批联合复核 · Chromium 真实访问时序报告');
  lines.push('');
  lines.push('- Chromium：' + report.chromium + '（要求 141.0.7390.37）');
  lines.push('- 生产构建：`' + report.buildDir + '`（Rollup split）');
  lines.push('- 工况：390×844 窄屏、触摸、缓存禁用、延迟 50 ms、下行 640 kB/s、上行 270 kB/s、CPU 3× 降速');
  lines.push('- 生成时间：' + report.generatedAt);
  lines.push('');
  if (report.fatal) {
    lines.push('## 旅程中断');
    lines.push('');
    lines.push('```');
    lines.push(String(report.fatal.stack ?? report.fatal.message).split('\n').slice(0, 25).join('\n'));
    lines.push('```');
    lines.push('');
  }
  const b = report.budget;
  if (b) {
    lines.push('## 概览定位段字节预算（0 → `cross:ready` 性能标记）');
    lines.push('');
    lines.push('| 类别 | 响应字节 encodedBodySize | 实传 transferSize |');
    lines.push('| --- | ---: | ---: |');
    lines.push(`| 脚本 /assets | ${b.scriptResponse} | ${b.scriptTransfer} |`);
    lines.push(`| 业务接口 /api | ${b.apiResponse} | ${b.apiTransfer} |`);
    lines.push(`| **合计** | **${b.response}** | **${b.transfer} / ${b.limit}（${b.ok ? '达标' : '超标'}）** |`);
    lines.push('');
  }
  lines.push('## 校验点');
  lines.push('');
  for (const check of report.checks) lines.push(`- [${check.ok ? 'x' : ' '}] ${check.name}`);
  lines.push('');
  for (const role of report.roles) {
    lines.push(`## 角色 ${role.name} · CLS=${role.cls ?? '—'} · 页面错误 ${role.errors.length}`);
    lines.push('');
    for (const seg of role.segments) {
      lines.push(`### 段 ${seg.name}（段内耗时 ${seg.elapsed} ms）`);
      lines.push('');
      lines.push(`脚本响应 ${seg.script.response} B / 实传 ${seg.script.transfer} B；接口响应 ${seg.api.response} B / 实传 ${seg.api.transfer} B。`);
      lines.push('');
      if (seg.requests.length) {
        lines.push('| 请求 | start ms | 耗时 ms | 响应 B | 实传 B | 解码 B |');
        lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
        for (const req of seg.requests) {
          lines.push(`| ${req.path.replace(/\|/g, '%7C')} | ${req.start} | ${req.duration} | ${req.response} | ${req.transfer} | ${req.decoded} |`);
        }
        lines.push('');
      }
    }
    if (role.apiCalls.length) {
      lines.push('接口状态序列：' + role.apiCalls.map(c => `${c.method} ${c.path} → ${c.status}`).join('；'));
      lines.push('');
    }
  }
  return lines.join('\n');
}

export async function main() {
  await mkdir(dirname(reportJson), { recursive: true });
  const ledger = openLedger(':memory:', () => new Date(crossStamp));
  seedCross(ledger);
  const server = station(ledger, buildDir);
  let browser;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await engine();
    const started = new Date().toISOString();
    let report;
    try {
      report = await runJointAcceptance(browser, origin);
    } catch (error) {
      report = { fatal: { message: error.message, stack: error.stack },
        checks: [], budget: null, maxCls: null, roles: [] };
    }
    const full = { generatedAt: started, chromium: browser.version(), origin, buildDir,
      throttling: { viewport: '390x844', latencyMs: 50, downloadBytesPerSecond: 640000,
        uploadBytesPerSecond: 270000, cpuRate: 3, cacheDisabled: true },
      budgetLimitBytes: OVERVIEW_LIMIT, ...report };
    await writeFile(reportJson, JSON.stringify(full, null, 2), 'utf8');
    await writeFile(reportMd, markdown(full), 'utf8');
    console.log(JSON.stringify({ ok: !full.fatal, chromium: full.chromium,
      budget: full.budget, maxCls: full.maxCls,
      checksPassed: full.checks.filter(c => c.ok).length, checksTotal: full.checks.length,
      roles: full.roles.map(r => ({ name: r.name, cls: r.cls, errors: r.errors.length,
        segments: r.segments.length })),
      reportJson, reportMd, ...(full.fatal ? { fatal: full.fatal.message } : {}) }, null, 2));
    if (full.fatal) process.exitCode = 1;
    else {
      assert.ok(full.budget?.ok, '16 KiB 预算未达标');
      assert.ok(full.maxCls <= 0.05, 'CLS 超过 0.05');
      assert.ok(full.checks.every(c => c.ok), '存在未通过校验点');
      assert.ok(full.roles.every(r => r.errors.length === 0), '存在浏览器错误');
    }
  } finally {
    await browser?.close().catch(() => {});
    await new Promise(resolve => server.close(resolve));
    ledger.close();
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => { console.error(error); process.exit(1); });
}
