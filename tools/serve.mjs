import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const mime = { '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json' };

export async function openServer({ root, port = 4173, source = null, version = '0.1.0' }) {
  const server = createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405, { Allow: 'GET, HEAD' }).end();
        return;
      }
      const url = new URL(request.url, 'http://localhost');
      const path = url.pathname === '/' || url.pathname === '/web/' ? '/web/index.html' : url.pathname;
      if (!/^\/(web|src|levels)\/[a-z0-9][a-z0-9.-]*\.(html|mjs|css|json)$/.test(path)) {
        response.writeHead(404).end();
        return;
      }
      const body = source && path === '/web/version.json' ?
        JSON.stringify({ version, source }) : await readFile(join(root, path));
      response.writeHead(200, {
        'Content-Type': mime[extname(path)] + '; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self'; object-src 'none'; base-uri 'none'",
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store'
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      if (!response.headersSent) response.writeHead(404);
      response.end();
    }
  });
  return new Promise((ready, failure) => {
    server.once('error', failure);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', failure);
      ready({ server, url: 'http://127.0.0.1:' + server.address().port + '/web/' });
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const root = resolve(import.meta.dirname, '..');
  const port = Number(process.env.BEAT_PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('BEAT_PORT must be 1024-65535');
  const source = process.argv.includes('--static') ? null :
    execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const { server, url } = await openServer({ root, source, port });
  console.log(url);
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
}
