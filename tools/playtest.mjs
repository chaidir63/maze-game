// Lantern Maze live play-test: loads the real game (no ?shot), confirms no
// console errors or exceptions, presses Enter to start, walks a few tiles
// with the arrow keys, and reports the status line + a screenshot. Run:
//   node tools/playtest.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const here = fileURLToPath(new URL('..', import.meta.url));
const gameRoot = resolve(join(here, 'game'));
const CHROME = process.env.CHROME_PATH ?? '/opt/meta-chromium/chrome';
const POLICY_BODY = 'hatch-webgl-all-origins-v1\n';

function connect(wsUrl) {
  return new Promise((done, fail) => {
    const socket = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const listeners = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
      if (message.id !== undefined) {
        const entry = pending.get(message.id);
        if (entry === undefined) return;
        pending.delete(message.id);
        if (message.error) entry.fail(new Error(`${entry.method}: ${message.error.message}`));
        else entry.done(message.result);
        return;
      }
      const bucket = listeners.get(message.method);
      if (bucket !== undefined) for (const listener of bucket) listener(message.params);
    });
    socket.addEventListener('error', () => fail(new Error('the devtools websocket failed')));
    socket.addEventListener('open', () => {
      done({
        send(method, params, sessionId) {
          return new Promise((res, rej) => {
            const id = nextId++;
            pending.set(id, { done: res, fail: rej, method });
            socket.send(JSON.stringify({ id, method, params: params ?? {}, sessionId }));
          });
        },
        on(method, listener) {
          if (!listeners.has(method)) listeners.set(method, []);
          listeners.get(method).push(listener);
        },
        close() { socket.close(); },
      });
    });
  });
}

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

async function main() {
  const profileDir = join(here, '.chrome-profile');
  mkdirSync(profileDir, { recursive: true });
  const policyPath = join(profileDir, 'webgl-domains.txt');
  writeFileSync(policyPath, POLICY_BODY);
  const policySha = createHash('sha256').update(readFileSync(policyPath)).digest('hex');

  const child = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--hide-scrollbars', '--force-device-scale-factor=1',
    '--window-size=1280,800', '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    `--hatch-webgl-allowed-domains-file=${policyPath}`,
    `--hatch-webgl-allowed-domains-sha256=${policySha}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights',
    '--disable-web-security', '--allow-file-access-from-files', '--mute-audio',
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.setEncoding('utf8');

  const address = await new Promise((done, fail) => {
    let buffer = '';
    const timer = setTimeout(() => fail(new Error(`no devtools address:\n${buffer.slice(-900)}`)), 30000);
    child.stderr.on('data', (chunk) => {
      buffer += chunk;
      const match = buffer.match(/ws:\/\/[^\s]+/);
      if (match !== null) { clearTimeout(timer); done(match[0]); }
    });
    child.on('exit', (code) => fail(new Error(`chrome exited ${code}:\n${buffer.slice(-900)}`)));
  });
  const browser = await connect(address);
  const errors = [];
  const requests = [];
  try {
    const url = pathToFileURL(join(gameRoot, 'index.html')).href;
    const target = await browser.send('Target.createTarget', { url });
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
    browser.on('Runtime.exceptionThrown', (p) => {
      if (p.sessionId === sessionId) errors.push(`exception: ${p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text}`);
    });
    browser.on('Runtime.consoleAPICalled', (p) => {
      if (p.sessionId === sessionId && p.type === 'error') errors.push(`console.error: ${p.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    });
    browser.on('Network.requestWillBeSent', (p) => {
      if (p.sessionId === sessionId) requests.push(p.request.url);
    });
    for (const d of ['Page', 'Runtime', 'Network']) await browser.send(`${d}.enable`, {}, sessionId);
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
    await sleep(1500);
    const evalJs = async (expr) => {
      const r = await browser.send('Runtime.evaluate', { expression: expr, returnByValue: true }, sessionId);
      return r.result?.value;
    };
    const statusBefore = await evalJs(`document.getElementById('status').textContent`);
    const canvasOk = await evalJs(`!!document.querySelector('canvas#game')`);

    async function key(code, keyName, holdMs) {
      await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName }, sessionId);
      await sleep(holdMs ?? 320); // hold it: steering reads held keys per frame
      await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName }, sessionId);
    }
    await key('Enter', 'Enter');
    await sleep(400);
    const statusAfterEnter = await evalJs(`document.getElementById('status').textContent`);
    // Walk: right, right, down, left — real rules, real movement.
    for (const [code, k] of [['ArrowRight', 'ArrowRight'], ['ArrowRight', 'ArrowRight'], ['ArrowDown', 'ArrowDown'], ['ArrowLeft', 'ArrowLeft']]) {
      await key(code, k);
      await sleep(250);
    }
    const statusAfterWalk = await evalJs(`document.getElementById('status').textContent`);
    const live = await evalJs(`JSON.stringify({ moves: window.__lantern.state.moves, cell: [window.__lantern.state.cx, window.__lantern.state.cy], elapsed: Math.round(window.__lantern.state.elapsed) })`);
    const capture = await browser.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }, sessionId);
    writeFileSync(join(here, 'screenshots', '0-live-playtest.jpg'), Buffer.from(capture.data, 'base64'));
    const offDisk = requests.filter((r) => !r.startsWith(pathToFileURL(gameRoot).href));
    console.log(JSON.stringify({
      canvasPresent: canvasOk,
      statusBefore, statusAfterEnter, statusAfterWalk,
      live: JSON.parse(live),
      requests: requests.length, offDisk,
      errors,
    }, null, 2));
    if (errors.length > 0 || offDisk.length > 0) process.exitCode = 1;
    await browser.send('Target.closeTarget', { targetId: target.targetId });
  } finally {
    browser.close();
    child.kill('SIGTERM');
  }
}

main().catch((error) => { console.error(error.stack ?? String(error)); process.exitCode = 1; });
