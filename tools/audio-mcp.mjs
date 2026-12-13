#!/usr/bin/env node
// audio-mcp — a tiny MCP server (stdio, zero npm deps) that lets a model "hear" an audio file by looking at it.
// Tool `hear` {path}: runs tools/hear.sh (ffmpeg) and returns the numbers as text plus the labelled spectrogram and waveform as images.
// Works with any audio ffmpeg reads (wav, mp3, ogg, m4a, flac...). Register: see .mcp.json (Claude Code) or README "Hearing audio".
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const HEAR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hear.sh');
const out = m => process.stdout.write(JSON.stringify(m) + '\n');
const TOOLS = [{ name: 'hear', description: 'Analyse an audio file you cannot listen to: returns duration, peak/RMS dBFS, integrated loudness (LUFS), per-second loudness, a labelled log-frequency spectrogram image (time across, Hz up the side, brighter = louder) and a waveform image.', inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Absolute path to an audio file' } }, required: ['path'] } }];
function hear(p) { if (!p || !fs.existsSync(p)) return { isError: true, content: [{ type: 'text', text: 'No such file: ' + p }] };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hear-')), png = path.join(dir, 'spec.png'), r = spawnSync('bash', [HEAR, p, png], { encoding: 'utf8', timeout: 120000 });
  if (r.status !== 0) return { isError: true, content: [{ type: 'text', text: (r.stderr || 'hear.sh failed').slice(0, 2000) }] };
  const img = f => fs.existsSync(f) ? [{ type: 'image', mimeType: 'image/png', data: fs.readFileSync(f).toString('base64') }] : [];
  const res = { content: [{ type: 'text', text: r.stdout }, ...img(png), ...img(png.replace(/\.png$/, '.wave.png'))] }; fs.rmSync(dir, { recursive: true, force: true }); return res; }
let buf = ''; process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch { continue; }
  if (m.method === 'initialize') out({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'audio-hear', version: '1.0.0' } } });
  else if (m.method === 'tools/list') out({ jsonrpc: '2.0', id: m.id, result: { tools: TOOLS } });
  else if (m.method === 'tools/call') out({ jsonrpc: '2.0', id: m.id, result: m.params?.name === 'hear' ? hear(m.params.arguments?.path) : { isError: true, content: [{ type: 'text', text: 'unknown tool' }] } });
  else if (m.method === 'ping') out({ jsonrpc: '2.0', id: m.id, result: {} });
  else if (m.id !== undefined) out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } }); } });
