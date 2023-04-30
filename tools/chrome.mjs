import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

export async function eventually(callback, label, milliseconds = 6000) {
  const deadline = performance.now() + milliseconds;
  while (performance.now() < deadline) {
    const value = await callback();
    if (value) return value;
    await wait(40);
  }
  throw new Error('Timed out waiting for ' + label);
}

async function getChrome() {
  if (process.env.BEAT_CHROME) return process.env.BEAT_CHROME;
  for (const path of ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']) {
    try {
      await access(path);
      return path;
    } catch {}
  }
  throw new Error('Set BEAT_CHROME to a Chrome or Chromium executable');
}

export async function openChrome(scratch) {
  const binary = await getChrome();
  const profile = await mkdtemp(join(scratch, 'chrome-'));
  const browser = spawn(binary, ['--headless=new', '--disable-gpu', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--no-first-run', '--disable-extensions', '--disable-sync',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let failure;
  let stderr = '';
  browser.on('error', error => { failure = error; });
  browser.stderr.on('data', portion => { stderr = (stderr + portion).slice(-12_000); });
  let socket;
  const pending = new Map();
  const errors = [];
  let counter = 0;
  let closed = false;

  async function close() {
    if (closed) return;
    closed = true;
    socket?.close();
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer);
      reject(new Error('Chrome session closed'));
    }
    pending.clear();
    if (browser.exitCode === null && browser.signalCode === null && browser.pid) {
      const exited = new Promise(resolve => browser.once('exit', resolve));
      browser.kill('SIGTERM');
      await Promise.race([exited, wait(3000, null, { ref: false })]);
      if (browser.exitCode === null && browser.signalCode === null) browser.kill('SIGKILL');
    }
    browser.stderr.destroy();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }

  function request(method, params = {}) {
    const id = ++counter;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timed out on ' + method)); }, 5000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  try {
    const port = await eventually(async () => {
      if (failure || browser.exitCode !== null) throw failure ?? new Error(stderr);
      try {
        return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return null;
      }
    }, 'DevTools', 18_000);
    const endpoint = await fetch('http://127.0.0.1:' + port + '/json/list').then(response => response.json());
    socket = new WebSocket(endpoint.find(entry => entry.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP socket open timed out')), 5000);
      socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP socket failed')); }, { once: true });
    });
    socket.addEventListener('message', event => {
      const info = JSON.parse(event.data);
      if (info.method === 'Runtime.exceptionThrown') errors.push(info.params.exceptionDetails);
      const call = pending.get(info.id);
      if (!call) return;
      pending.delete(info.id);
      clearTimeout(call.timer);
      if (info.error) call.reject(new Error(info.error.message));
      else call.resolve(info.result);
    });
    await request('Page.enable');
    await request('Runtime.enable');
    return { request, close, errors, stderr: () => stderr };
  } catch (error) {
    await close();
    const detail = stderr.trim();
    throw detail ? new Error(error.message + '\nChrome stderr:\n' + detail, { cause: error }) : error;
  }
}
