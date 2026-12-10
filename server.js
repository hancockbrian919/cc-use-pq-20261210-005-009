import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { lot } from './lot/catalog.js';
import { previewSheet } from './qualification/sheet.js';
import { openLedger } from './book/ledger.js';
import { read } from './book/queries.js';
import { Invalid, requireTruth } from './qualification/values.js';

const formats = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const json = 'application/json';

// 生产构建在窄链路上按 Accept-Encoding 协商压缩；压缩后反而更大时回退原样。
function encodeBody(body, acceptEncoding) {
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  const accept = acceptEncoding ?? '';
  if (/\bbr\b/.test(accept)) {
    const compressed = brotliCompressSync(raw);
    if (compressed.length < raw.length) return { body: compressed, encoding: 'br' };
  }
  if (/gzip|deflate/.test(accept)) {
    const compressed = gzipSync(raw);
    if (compressed.length < raw.length) return { body: compressed, encoding: 'gzip' };
  }
  return { body: raw, encoding: null };
}

function write(response, status, type, data, cache = 'no-store', acceptEncoding = '') {
  const payload = type === json ? JSON.stringify(data) : data;
  const { body, encoding } = encodeBody(payload, acceptEncoding);
  const headers = { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff', 'Vary': 'Accept-Encoding', 'Content-Length': body.length };
  if (encoding) headers['Content-Encoding'] = encoding;
  response.writeHead(status, headers);
  response.end(body);
}

async function readBody(request) {
  requireTruth(request.headers['content-type']?.split(';')[0] === json, 'media', '请提交 JSON', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 8192) chunks.push(chunk);
  }
  requireTruth(size <= 8192, 'size', '请求过大', 413);
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
  } catch {
    throw new Invalid('json', '读不到有效的 JSON');
  }
  requireTruth(value && typeof value === 'object' && !Array.isArray(value), 'body', '须提交 JSON 对象');
  return value;
}

async function staticAsset(request, response, root, path) {
  requireTruth(request.method === 'GET', 'method', '此入口只提供读取', 405);
  const name = path === '/' ? 'index.html' : path.slice(1);
  requireTruth(['index.html', 'main.css'].includes(name) || /^assets\/[A-Za-z0-9-]+\.js$/.test(name),
    'path', '资源不存在', 404);
  try {
    const bytes = await readFile(resolve(root, name));
    write(response, 200, formats[extname(name)], bytes, name.startsWith('assets/') ?
      'public, max-age=31536000, immutable' : 'no-cache', request.headers['accept-encoding'] ?? '');
  } catch (error) {
    if (error.code === 'ENOENT') throw new Invalid('path', '未找到构建资源，请先执行构建', 404);
    throw error;
  }
}

async function dispatch(ledger, request, response, url) {
  const path = url.pathname.slice(5);
  const encoding = request.headers['accept-encoding'] ?? '';
  if (request.method === 'GET') {
    const result = read(ledger, path, url.searchParams);
    if (path === 'certificate') {
      response.setHeader('Content-Disposition', 'attachment; filename="' + result.filename + '"');
      write(response, 200, 'text/csv', result.content, 'no-store', encoding);
    } else {
      write(response, 200, json, result, 'no-store', encoding);
    }
    return;
  }
  requireTruth(request.method === 'POST', 'method', '不支持的请求方法', 405);
  const body = await readBody(request);
  if (path === 'sheet-preview') {
    const info = lot(body.id);
    requireTruth(info, 'batch', '批次不存在', 404);
    requireTruth(body.data && typeof body.data === 'object', 'input', '需要对象请求');
    write(response, 200, json, previewSheet(info, ledger.get(body.id), body.data, ledger.now()),
      'no-store', encoding);
    return;
  }
  if (path.startsWith('review-')) {
    const result = ledger.performReview(path, body.request, body.data);
    write(response, result.replayed ? 200 : 201, json, result, 'no-store', encoding);
    return;
  }
  const result = ledger.perform(path, body.id, body.request, body.data);
  write(response, result.replayed ? 200 : 201, json, result, 'no-store', encoding);
}

export function station(ledger, directory) {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) await dispatch(ledger, request, response, url);
      else await staticAsset(request, response, directory, url.pathname);
    } catch (error) {
      if (error instanceof Invalid) {
        write(response, error.status, json, { code: error.code, message: error.message, details: error.details },
          'no-store', request.headers['accept-encoding'] ?? '');
      } else {
        console.error(error);
        write(response, 500, json, { code: 'server', message: '账册暂时不可用' },
          'no-store', request.headers['accept-encoding'] ?? '');
      }
    }
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const ledger = openLedger(process.env.PILOT_LEDGER ?? 'var/pilot.sqlite3');
  const server = station(ledger, process.env.PILOT_BUILD ?? 'dist/split');
  server.on('close', () => ledger.close());
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
  server.listen(Number(process.env.PORT ?? 4195), '127.0.0.1',
    () => console.log('http://127.0.0.1:' + server.address().port));
}
