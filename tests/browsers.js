// The same small set of controls for two engines, so every test runs in both.
//   chromium: Chrome and Edge.   webkit: WebKitGTK, the engine family Safari uses (Linux build, not Safari itself).
const { spawn, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');

const ask = (fn, arg) => `return (async () => { try { const v = await (${fn})(${arg === undefined ? '' : JSON.stringify(arg)}); return JSON.stringify({ v }); } catch (e) { return JSON.stringify({ e: String(e?.message || e) }); } })()`;
const answer = s => { const r = JSON.parse(s); if ('e' in r) throw new Error(r.e); return r.v; };

async function chromium() {
  const browser = await require('playwright').chromium.launch();
  return {
    name: `Chromium ${browser.version()}`,
    async device({ init = '', timezone, width = 1100, height = 800, touch = false } = {}) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cr-')); let c;
      const start = async () => { c = await require('playwright').chromium.launchPersistentContext(dir, { timezoneId: timezone, viewport: { width, height }, hasTouch: touch, isMobile: touch }); if (init) await c.addInitScript(init); };
      await start();
      const lines = new Map(), wrap = p => ({ fingers: async (type, points) => { if (!lines.has(p)) lines.set(p, await c.newCDPSession(p)); const line = lines.get(p); await line.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y, id = 0]) => ({ x, y, id })) }); }, goto: u => p.goto(u), evaluate: async (fn, arg) => answer(await p.evaluate(s => new Function(s)(), ask(fn, arg))), shot: f => p.screenshot({ path: f, fullPage: true }), click: (x, y, n = 1) => p.mouse.click(x, y, { clickCount: n }), touch: (x, y) => p.touchscreen.tap(x, y),
        drag: async (a, b) => { await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...b, { steps: 8 }); await p.mouse.up(); }, key: k => p.keyboard.press(k) });
      return { tab: async () => wrap(await c.newPage()), restart: async () => { await c.close(); await start(); }, close: async () => { await c.close(); await clear(dir); } };
    },
    close: () => browser.close()
  };
}

async function webkit() {
  const py = '/usr/bin/python3.12';
  const version = execFileSync(py, ['-c', "import gi; gi.require_version('WebKit2','4.1'); from gi.repository import WebKit2 as W; print(W.get_major_version(), W.get_minor_version(), W.get_micro_version(), sep='.')"], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  // The virtual screen picks a free number itself and says which, so suites running side by side never share one.
  const x = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1280x900x24', '-nolisten', 'tcp'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
  const display = await new Promise((ok, no) => { let n = ''; x.stdio[3].on('data', d => { n += d; if (n.includes('\n')) ok(n.trim()); }); x.on('error', no); x.on('exit', () => no(new Error('The virtual screen did not start'))); });
  // A real mouse and keyboard, through the virtual screen. Use with one device open at a time.
  const xdo = async (...args) => { execFileSync('xdotool', args.map(String), { env: { ...process.env, DISPLAY: ':' + display } }); await wait(60); };
  const hands = {
    click: (x, y, n = 1) => xdo('mousemove', x, y, 'click', '--repeat', n, '--delay', 80, 1),
    drag: async (a, b) => { await xdo('mousemove', ...a, 'mousedown', 1); for (let i = 1; i <= 8; i++) await xdo('mousemove', Math.round(a[0] + (b[0] - a[0]) * i / 8), Math.round(a[1] + (b[1] - a[1]) * i / 8)); await xdo('mouseup', 1); },
    key: k => xdo('key', { ArrowRight: 'Right', ' ': 'space', Enter: 'Return' }[k] || k)
  };
  return {
    name: `WebKit (WebKitGTK ${version})`,
    async device({ init = '', timezone, width = 1100, height = 800 } = {}) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cr-')); let child, calls, n = 0, tabs = 0, noise;
      const start = () => {
        calls = new Map(); noise = '';
        child = spawn(py, [path.join(__dirname, 'webkit.py'), dir, init, width, height], { env: { ...process.env, DISPLAY: ':' + display, HOME: dir, XDG_RUNTIME_DIR: dir, GDK_BACKEND: 'x11', LIBGL_ALWAYS_SOFTWARE: '1', WEBKIT_DISABLE_COMPOSITING_MODE: '1', no_proxy: 'localhost', ...(timezone && { TZ: timezone }) } });
        const mine = calls; let buf = '';
        child.stderr.on('data', d => { noise += d; });
        child.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); const c = mine.get(m.n); mine.delete(m.n); if (c) 'error' in m ? c.no(new Error(m.error)) : c.ok(m.ok); } });
        child.on('exit', () => { for (const c of mine.values()) c.no(new Error('WebKit stopped: ' + noise.slice(-500))); });
      };
      const send = c => new Promise((ok, no) => { calls.set(++n, { ok, no }); child.stdin.write(JSON.stringify({ ...c, n }) + '\n'); });
      const stop = () => new Promise(r => { child.on('exit', r); child.stdin.end(); });
      start();
      return {
        tab: async () => { const tab = 't' + tabs++; return { ...hands, goto: url => send({ do: 'goto', tab, url }), evaluate: async (fn, arg) => answer(await send({ do: 'run', tab, js: ask(fn, arg) })), shot: f => send({ do: 'shot', tab, path: f }) }; },
        restart: async () => { await stop(); start(); }, close: async () => { await stop(); await clear(dir); }
      };
    },
    close: () => { x.kill(); }
  };
}

// Runs one test file in both engines side by side, or in the one named on the command line.
const wait = ms => new Promise(r => setTimeout(r, ms));
// A browser's helpers can still write for a moment after it has closed, so the whole folder is tried again.
const clear = async dir => { for (let i = 0; ; i++) { try { return fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { if (i === 50) throw e; await wait(100); } } };
async function suite(file, test) {
  const engines = { chromium, webkit }, which = process.argv[2];
  if (!engines[which]) {
    const run = e => new Promise(r => { let out = ''; const c = spawn(process.execPath, [file, e]); c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; }); c.on('exit', code => { console.log(out); r(code); }); });
    const codes = await Promise.all(Object.keys(engines).map(run));
    process.exit(codes.some(c => c) ? 1 : 0);
  }
  const root = path.join(__dirname, '..', 'app'), types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', wav: 'audio/wav', webmanifest: 'application/manifest+json' };
  const extra = {}; // tests can add their own addresses
  const server = require('http').createServer((q, r) => {
    const p = q.url.split('?')[0];
    for (const k in extra) if (p.startsWith(k)) return extra[k](q, r);
    if (p === '/app/blank') return r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>t</title>');
    fs.readFile(path.join(root, p === '/app/' ? 'index.html' : path.normalize(p).replace(/^\/(app\/)?/, '')), (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': types[p.split('.').pop()] || 'text/html' }).end(d));
  });
  await new Promise(r => server.listen(0, r));
  let browser, code = 0;
  try {
    browser = await engines[which](); console.log(browser.name);
    await test({ types, browser, url: `http://localhost:${server.address().port}/app/`, extra, step: m => console.log('ok  ' + m) });
  } catch (e) { console.log('FAILED', e); code = 1; }
  await browser?.close(); process.exit(code);
}
module.exports = { suite, wait };
