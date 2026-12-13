#!/usr/bin/env node
// shoot — one-shot headless Chrome capture (Linux), zero deps (Node >= 22 global WebSocket).
// usage: node tools/shoot.mjs <html|http-url> <outdir> <t1,t2,...  seconds> [--w 1280 --h 720 --query "capture&x=1" --eval JS --live ms]
//        [--mobile  (Android phone: touch, mobile viewport, Android Chrome UA, dpr 2.625)] [--cpu 4  (CPU slow-down)] [--mem 3  (navigator.deviceMemory)] [--offline-reload]
// --eval may return a data:image URL (e.g. canvas.toDataURL()) -> saved as <outdir>/eval.jpg|png. Renders exact frames via window.__renderFrame(n) (n = t*60) and writes JPEGs + console.json.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const isUrl = /^https?:/.test(a[0]), html = isUrl ? a[0] : path.resolve(a[0]), out = path.resolve(a[1]), times = a[2].split(',').filter(Boolean).map(Number);
const mobile = a.includes('--mobile'), cpu = +opt('--cpu', 0), mem = opt('--mem'), offRe = a.includes('--offline-reload'), W = +opt('--w', mobile ? 412 : 1280), H = +opt('--h', mobile ? 915 : 720), query = opt('--query', 'capture'), evalJs = opt('--eval'), live = opt('--live');
fs.mkdirSync(out, { recursive: true });
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'shoot-prof-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl', '--enable-unsafe-swiftshader',
  '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--no-first-run', '--allow-file-access-from-files',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--window-size=${W},${H}`], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => { let buf = ''; const to = setTimeout(() => rej(new Error('chrome start timeout')), 20000);
  chrome.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(to); res(m[1]); } }); });
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let nextId = 1; const pending = new Map(); const listeners = new Set();
ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); } else for (const l of listeners) l(m); });
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = nextId++; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lines = []; let code = 0;
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true, width: W, height: H });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  listeners.add(m => { if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.consoleAPICalled') lines.push(m.params.type + ': ' + m.params.args.map(x => x.value ?? x.description ?? '').join(' ').slice(0, 600));
    if (m.method === 'Runtime.exceptionThrown') lines.push('EXCEPTION: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 1200)); });
  await send('Runtime.enable', {}, sessionId); await send('Page.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: mobile ? 2.625 : 1, mobile, screenWidth: W, screenHeight: H }, sessionId);
  if (mobile) { await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId); await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36', platform: 'Linux armv8l' }, sessionId); }
  if (cpu) await send('Emulation.setCPUThrottlingRate', { rate: cpu }, sessionId);
  if (mem) await send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator, 'deviceMemory', { get: () => ${+mem} });` }, sessionId);
  const URL_ = isUrl ? html + (query ? '?' + query : '') : 'file://' + html + (query ? '?' + query : '');
  await send('Page.navigate', { url: URL_ }, sessionId);
  const t0 = Date.now();
  for (;;) { const r = await send('Runtime.evaluate', { expression: '!!window.__READY', returnByValue: true }, sessionId); if (r.result.value) break;
    if (lines.some(l => l.startsWith('EXCEPTION') || l.includes('BOOT'))) throw new Error('page exception before ready'); if (Date.now() - t0 > 180000) throw new Error('ready timeout'); await sleep(200); }
  const info = await send('Runtime.evaluate', { expression: 'JSON.stringify({info:window.__INFO, gl: (()=>{const g=document.getElementById("c").getContext("webgl2");const e=g&&g.getExtension("WEBGL_debug_renderer_info");return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):"?"})()})', returnByValue: true }, sessionId);
  lines.push('INFO ' + info.result.value + ' loadms=' + (Date.now() - t0));
  if (offRe) { await sleep(4000); const sw = await send('Runtime.evaluate', { expression: 'navigator.serviceWorker && navigator.serviceWorker.ready.then(r => !!r.active && !!navigator.serviceWorker.controller || !!r.active)', awaitPromise: true, returnByValue: true }, sessionId); lines.push('SW active=' + JSON.stringify(sw.result.value));
    await send('Network.enable', {}, sessionId); await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, sessionId); await send('Page.reload', { ignoreCache: false }, sessionId); const t1 = Date.now(); let ok = false; for (;;) { const r = await send('Runtime.evaluate', { expression: '!!window.__READY', returnByValue: true }, sessionId).catch(() => ({ result: {} })); if (r.result.value) { ok = true; break; } if (Date.now() - t1 > 120000) break; await sleep(300); } lines.push('OFFLINE reload ready=' + ok + ' in ' + (Date.now() - t1) + 'ms'); }
  if (a.includes('--profile')) { await send('Profiler.enable', {}, sessionId); await send('Profiler.setSamplingInterval', { interval: 500 }, sessionId); await send('Profiler.start', {}, sessionId); await sleep(+opt('--profile', 5000)); const { profile } = await send('Profiler.stop', {}, sessionId); const self = new Map(), byId = new Map(profile.nodes.map(n => [n.id, n])); const dt = profile.timeDeltas; const cnt = new Map(); profile.samples.forEach((id, i) => cnt.set(id, (cnt.get(id) || 0) + (dt[i] || 0))); for (const [id, us] of cnt) { const n = byId.get(id), f = n.callFrame, k = (f.functionName || '(anon)') + ' :' + (f.lineNumber + 1); self.set(k, (self.get(k) || 0) + us); } const tot = [...self.values()].reduce((x, y) => x + y, 0); lines.push('PROFILE total ' + Math.round(tot / 1000) + 'ms\n' + [...self].sort((x, y) => y[1] - x[1]).slice(0, 28).map(([k, us]) => (100 * us / tot).toFixed(1).padStart(5) + '%  ' + k).join('\n')); }
  if (evalJs) { const r = await send('Runtime.evaluate', { expression: evalJs, awaitPromise: true, returnByValue: true }, sessionId); const v = r.result.value; if (typeof v === 'string' && v.startsWith('data:image/')) { fs.writeFileSync(path.join(out, 'eval.' + (v.startsWith('data:image/png') ? 'png' : 'jpg')), Buffer.from(v.split(',')[1], 'base64')); lines.push('EVAL image saved'); } else lines.push('EVAL ' + JSON.stringify(v ?? r.exceptionDetails).slice(0, 4000)); }
  for (const t of times) {
    const r = await send('Runtime.evaluate', { expression: live ? `new Promise(r=>setTimeout(()=>r(1),${live}))` : `window.__renderFrame(${Math.round(t * 60)})`, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) lines.push('RENDER ' + t + ' ' + JSON.stringify(r.exceptionDetails).slice(0, 800));
    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85, fromSurface: true }, sessionId);
    fs.writeFileSync(path.join(out, `t${t.toFixed(2).padStart(6, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
  }
} catch (e) { lines.push('FAIL ' + (e.stack || e)); code = 1; }
fs.writeFileSync(path.join(out, 'console.json'), JSON.stringify(lines, null, 1));
for (const l of lines) if (/error|EXCEPTION|FAIL|INFO|EVAL|RENDER|warn/i.test(l)) console.log(l.slice(0, 1500));
try { ws.close(); chrome.kill('SIGKILL'); } catch {}
fs.rmSync(prof, { recursive: true, force: true });
process.exit(code);
