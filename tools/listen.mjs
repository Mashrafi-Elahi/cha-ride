#!/usr/bin/env node
// listen — export Cha Ride's synthesized audio as WAV files and "hear" each one (tools/hear.sh: waveform + spectrogram PNG + levels).
// usage: node tools/listen.mjs [outdir=/tmp/cha-ride-listen] [names,comma — default: every one-shot + the full ambience track]
// The model can then Read the PNGs and the report. Zero deps besides Chrome + ffmpeg. Build first: python3 tools/build.py
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const OUT = path.resolve(process.argv[2] || '/tmp/cha-ride-listen'), ONLY = (process.argv[3] || '').split(',').filter(Boolean), HTML = path.resolve('dist/cha-ride.html');
fs.mkdirSync(OUT, { recursive: true });
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'listen-prof-'));
const chrome = spawn(process.env.CHROME || '/usr/bin/google-chrome', ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--use-angle=gl', '--enable-unsafe-swiftshader', '--mute-audio', '--no-first-run', '--allow-file-access-from-files', '--window-size=640,360'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => { let b = ''; const t = setTimeout(() => rej(new Error('chrome start timeout')), 20000); chrome.stderr.on('data', d => { b += d; const m = b.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); res(m[1]); } }); });
const ws = new WebSocket(wsUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 1; const pend = new Map(); ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); } });
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = id++; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
const ev = async (expr, s) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, s); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
const wav = (file, chans, sr) => { const n = chans[0].length, nc = chans.length, b = Buffer.alloc(44 + n * nc * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * nc * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(nc, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * nc * 2, 28); b.writeUInt16LE(nc * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * nc * 2, 40); for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) b.writeInt16LE(chans[c][i], 44 + (i * nc + c) * 2); fs.writeFileSync(file, b); };
let code = 0;
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true }); const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, s); await send('Page.navigate', { url: 'file://' + HTML + '?capture' }, s);
  for (let t0 = Date.now(); !(await ev('!!window.__READY', s).catch(() => false));) { if (Date.now() - t0 > 180000) throw new Error('page not ready'); await new Promise(r => setTimeout(r, 300)); }
  const meta = await ev(`(() => { const o = Sound.render(); window.__AUD = { full: o.fx, ...Object.fromEntries(Object.entries(o.bank).map(([k, v]) => [k, [v]])) }; return { sr: 32000, names: Object.keys(window.__AUD), lens: Object.fromEntries(Object.entries(window.__AUD).map(([k, v]) => [k, v[0].length])) }; })()`, s);
  const names = meta.names.filter(n => !ONLY.length || ONLY.includes(n)); const report = [];
  for (const n of names) { const chans = [], nc = await ev(`window.__AUD[${JSON.stringify(n)}].length`, s), len = meta.lens[n];
    for (let c = 0; c < nc; c++) { const out = new Int16Array(len); for (let a = 0; a < len; a += 400000) { const b64 = await ev(`(() => { const a = window.__AUD[${JSON.stringify(n)}][${c}].subarray(${a}, ${Math.min(len, a + 400000)}), q = new Int16Array(a.length); for (let i = 0; i < a.length; i++) q[i] = Math.max(-32767, Math.min(32767, Math.round(a[i] * 32767))); let s = ''; const u = new Uint8Array(q.buffer); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); })()`, s); const q = new Int16Array(Buffer.from(b64, 'base64').buffer.slice(0)); out.set(q.subarray(0, Math.min(q.length, len - a)), a); } chans.push(out); }
    const f = path.join(OUT, n + '.wav'); wav(f, chans, meta.sr); const h = spawnSync('bash', [path.resolve('tools/hear.sh'), f], { encoding: 'utf8' }); report.push(h.stdout || h.stderr); process.stdout.write('.'); }
  fs.writeFileSync(path.join(OUT, 'report.txt'), report.join('\n')); console.log(`\n${names.length} sounds -> ${OUT}  (WAV + PNG each, report.txt)`);
} catch (e) { console.error('FAIL', e.message); code = 1; }
try { ws.close(); chrome.kill('SIGKILL'); } catch {} fs.rmSync(prof, { recursive: true, force: true }); process.exit(code);
