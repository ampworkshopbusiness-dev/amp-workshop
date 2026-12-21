/**
 * Ride performance profile in headless Chrome.
 *
 *   node scripts/perf/profile_ride.mjs <scenario> [seconds] [baseUrl]
 *   PERF_GPU=1 node scripts/perf/profile_ride.mjs <scenario> [seconds] [baseUrl]
 *
 * Scenarios:
 *   cityOn       city start, traffic Normal, stationary: early vs late frame times + CPU profiles
 *   cityOff      city start, traffic Off from the start, stationary
 *   cityDriveOn  city start, hold W (drives Crosstown through the city), traffic Normal
 *   cityDriveOff city start, hold W, traffic Off
 *   fwyOn        freeway (The Belt) spawn, hold W, traffic Normal (laps the Belt)
 *   fwyOff       freeway (The Belt) spawn, hold W, traffic Off
 *
 * The probe records requestAnimationFrame timestamps and the app's .ride-stage data fields.
 * Frame time = rAF interval, so it includes the main-thread work of the frame.
 * CPU profiles are split by file so traffic.ts cost can be compared with three.js and the rest.
 * Set PERF_GPU=1 to use the hardware GPU instead of SwiftShader.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const SCEN = process.argv[2] || 'cityOn';
const SECONDS = Number(process.argv[3] || 120);
const BASE = process.argv[4] || 'http://127.0.0.1:4521';
const USE_GPU = process.env.PERF_GPU === '1';
const OUT = process.env.PERF_OUT || 'C:/Users/wobby/AppData/Local/Temp/perf';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 9470 + Math.floor(Math.random() * 20);
const PROFILE = `${OUT}/chrome-${SCEN}`;
try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {}
const chromeFlags = [
  '--headless=new', '--hide-scrollbars', '--no-first-run',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=600,400',
];
if (USE_GPU) chromeFlags.push('--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11');
else chromeFlags.push('--enable-unsafe-swiftshader', '--use-angle=swiftshader');
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [...chromeFlags, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bws;
for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { bws = (await r.json()).webSocketDebuggerUrl; break; } } catch {} await sleep(250); }
if (!bws) throw new Error('no chrome');
const nt = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(nt.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errs = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const evalJs = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception ?? r.exceptionDetails)); return r.result.value; };
const VK = { w: 87, s: 83, a: 65, d: 68, c: 67, m: 77 };
const key = (type, k) => send('Input.dispatchKeyEvent', { type, key: k, code: 'Key' + k.toUpperCase(), windowsVirtualKeyCode: VK[k], nativeVirtualKeyCode: VK[k] });
const down = (k) => key('keyDown', k);
const up = (k) => key('keyUp', k);
const log = (...a) => { console.log(...a); fs.appendFileSync(`${OUT}/${SCEN}.log`, a.join(' ') + '\n'); };
fs.writeFileSync(`${OUT}/${SCEN}.log`, '');

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 600, height: 400, deviceScaleFactor: 1, mobile: false });

const ds = () => evalJs(`(()=>{const h=document.querySelector('.ride-stage'); if(!h) return null; return {speed:+h.dataset.speed,pos:h.dataset.pos||'',traffic:h.dataset.traffic||'',density:h.dataset.density||'',chunks:h.dataset.chunks||'',spawn:h.dataset.spawn||'',ready:h.dataset.spawnReady||h.dataset.ready||'',surface:h.dataset.surface||'',time:h.dataset.time||''};})()`);
const waitFor = async (fn, ms, step = 200) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await ds(); if (v && fn(v)) return v; await sleep(step); } return null; };
const openOptions = () => evalJs(`(()=>{ const panel=document.querySelector('#ride-options'); if(panel) return 'open'; const b=[...document.querySelectorAll('.ride-actions button')].find(x=>x.textContent.trim().startsWith('Options')); if(!b) return 'no-button'; b.click(); return document.querySelector('#ride-options') ? 'opened' : 'failed'; })()`);
const setSelect = async (rowText, value) => {
  await openOptions(); await sleep(150);
  return evalJs(`(()=>{const rows=[...document.querySelectorAll('.ride-select-row')]; const row=rows.find(r=>r.textContent.trim().startsWith(${JSON.stringify(rowText)})); const s=row&&row.querySelector('select'); if(!s) return 'missing:'+rows.map(r=>r.textContent.trim().slice(0,12)).join('|'); const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value;})()`);
};
const setSpawn = (value) => evalJs(`(()=>{const s=document.querySelector('select[aria-label="Spawn point"]'); if(!s) return 'missing'; const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set; set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value;})()`);

await send('Page.navigate', { url: `${BASE}/` }); await sleep(1500);
const SEED = { controllerId: 'fardriver-nd72195', motorId: 'torp-tm40-pro', wheelId: 'w19-moto', frameId: 'dirt', suspId: 'emoto200', series: 24, ampHours: 45, cruiseMph: 30, weightLb: 205, budgetUsd: 4000, treadId: 'knobby', colorId: 'steel' };
await evalJs(`(()=>{try{localStorage.clear(); localStorage.setItem('amp.bike.labs', JSON.stringify({ build: ${JSON.stringify(SEED)} }));}catch(e){} return 'ok';})()`);
await send('Page.navigate', { url: `${BASE}/labs?lab=build` }); await sleep(4500);
await evalJs(`document.querySelector('.build-ride-btn')?.click(); 1`);
let started = await waitFor((v) => v.chunks && v.ready === '1', 40000);
const glInfo = await evalJs(`(()=>{const c=document.createElement('canvas'); const gl=c.getContext('webgl2')||c.getContext('webgl'); if(!gl) return 'no-webgl'; const e=gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);})()`);
log('SCENARIO', SCEN, USE_GPU ? 'GPU' : 'SwiftShader', 'webgl:', glInfo);
log('ride ready', JSON.stringify(started && { spawn: started.spawn, chunks: started.chunks, ready: started.ready, traffic: started.traffic }));
await sleep(600);

// install the continuous frame probe
await evalJs(`(()=>{ window.__ft=[]; window.__probeOn=true; const loop=(t)=>{ if(!window.__probeOn) return; window.__ft.push(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop); return 1; })()`);
let markT = 0;

const wantsSpawn = SCEN.startsWith('fwy') ? 'freeway' : 'city';
if (SCEN.startsWith('fwy')) {
  log('options ->', await openOptions());
  await sleep(150);
  const sv = await setSpawn('freeway');
  log('spawn select ->', sv);
  await sleep(300);
  started = await waitFor((v) => v.spawn === 'freeway' && v.ready === '1', 30000);
  log('freeway spawned', JSON.stringify(started && { spawn: started.spawn, pos: started.pos, chunks: started.chunks }));
  await sleep(900);
}
if (SCEN.endsWith('Off')) {
  log('traffic select ->', await setSelect('Traffic', '0'));
  await sleep(1200);
  const chk = await ds();
  log('after traffic off:', JSON.stringify(chk && { traffic: chk.traffic, density: chk.density }));
}
const drives = SCEN.startsWith('fwy') || SCEN.startsWith('cityDrive');
if (drives) {
  await down('w');
  await sleep(250);
}

const bucketSnap = async (label) => {
  const r = await evalJs(`(()=>{ const v=document.querySelector('.ride-stage'); return {pos:v.dataset.pos||'', speed:+v.dataset.speed, traffic:v.dataset.traffic||'', chunks:v.dataset.chunks||'', surface:v.dataset.surface||''}; })()`);
  const n = await evalJs(`window.__ft.length`);
  log(`  [${label}] t=${((Date.now() - t0) / 1000).toFixed(0)}s frames=${n} pos=${r.pos} speed=${r.speed} traffic=${r.traffic} chunks=${r.chunks} surface=${r.surface}`);
};

async function cpuProfile(label, ms) {
  await send('Profiler.enable');
  await send('Profiler.setSamplingInterval', { interval: 1000 });
  const f0 = await evalJs(`window.__ft.length`);
  await send('Profiler.start');
  await sleep(ms);
  const { profile } = await send('Profiler.stop');
  const f1 = await evalJs(`window.__ft.length`);
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
  const selfMs = new Map();
  let total = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const n = nodes.get(profile.samples[i]);
    const dt = (profile.timeDeltas[i] || 0) / 1000;
    total += dt;
    const cf = n.callFrame;
    const url = (cf.url || '').split('/').pop().split('?')[0];
    const key = `${cf.functionName || '(anon)'} @ ${url}:${(cf.lineNumber || 0) + 1}`;
    selfMs.set(key, (selfMs.get(key) || 0) + dt);
  }
  const top = [...selfMs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16);
  const cat = { idle: 0, program: 0, gc: 0, traffic: 0, three: 0, world: 0, react: 0, other: 0 };
  for (const [k, v] of selfMs) {
    if (k.startsWith('(idle)')) cat.idle += v;
    else if (k.startsWith('(program)')) cat.program += v;
    else if (k.startsWith('(garbage collector)')) cat.gc += v;
    else if (k.includes('traffic.ts')) cat.traffic += v;
    else if (k.includes('three.module')) cat.three += v;
    else if (/freeRoam\.ts|layout\.ts|buildingKit\.ts|rideModel\.ts/.test(k)) cat.world += v;
    else if (/react|jsx/.test(k)) cat.react += v;
    else cat.other += v;
  }
  const frames = Math.max(1, f1 - f0);
  log(`CPU PROFILE ${label} (${(total / 1000).toFixed(2)}s sampled, ${frames} frames): traffic=${cat.traffic.toFixed(0)}ms (${(cat.traffic / frames).toFixed(1)}ms/frame) three=${cat.three.toFixed(0)}ms world=${cat.world.toFixed(0)}ms react=${cat.react.toFixed(0)}ms gc=${cat.gc.toFixed(0)}ms program=${cat.program.toFixed(0)}ms idle=${cat.idle.toFixed(0)}ms`);
  for (const [k, v] of top) log(`   ${v.toFixed(0).padStart(5)}ms  ${(100 * v / total).toFixed(1).padStart(4)}%  ${k}`);
  return { label, total, frames, cat, top: top.map(([k, v]) => ({ k, ms: +v.toFixed(1) })) };
}
const profiles = [];
const t0 = Date.now();

const totalMs = SECONDS * 1000;
let lastSnap = 0;
const profEarlyAt = 8000;
const profMidAt = Math.round(totalMs * 0.45);
const profLateAt = Math.max(20000, totalMs - 12000);
let earlyDone = false, midDone = false, lateDone = false;
// For city drive, measure until SECONDS, then toggle traffic off/on in the same view.
while (Date.now() - t0 < totalMs) {
  const el = Date.now() - t0;
  if (!earlyDone && el >= profEarlyAt && SCEN.endsWith('On')) { earlyDone = true; profiles.push(await cpuProfile('early', 5000)); continue; }
  if (!midDone && el >= profMidAt && el < profLateAt - 6000 && SECONDS >= 50 && SCEN.endsWith('On')) { midDone = true; profiles.push(await cpuProfile('mid', 5000)); continue; }
  if (!lateDone && el >= profLateAt && SCEN.endsWith('On')) { lateDone = true; profiles.push(await cpuProfile('late', 5000)); continue; }
  if (el - lastSnap >= 5000) { lastSnap = el; await bucketSnap('run'); }
  await sleep(150);
}
if (drives) await up('w');

const domCityToggle = async () => {
  if (!SCEN.startsWith('cityDrive')) return;
  const p0 = await evalJs(`window.__ft.length`);
  const sel = await setSelect('Traffic', '0');
  await sleep(3500); // let parking settle
  const p1 = await evalJs(`window.__ft.length`);
  const chk = await ds();
  log('same-view traffic off select ->', sel, JSON.stringify(chk && { traffic: chk.traffic, density: chk.density }));
  await sleep(10000);
  const p2 = await evalJs(`window.__ft.length`);
  await bucketSnap('city-traffic-off');
  await setSelect('Traffic', '1');
  await sleep(1500);
  const p3 = await evalJs(`window.__ft.length`);
  await sleep(8000);
  await bucketSnap('city-traffic-normal-again');
  const p4 = await evalJs(`window.__ft.length`);
  return { offFrom: p1, offTo: p2, onFrom: p3, onTo: p4, preOff: p0 };
};
const toggle = await domCityToggle();

const frames = await evalJs(`window.__ft`);
// bucket stats: 5 s windows aligned to the start of the probe
const windows = [];
const tStart = frames[0];
for (let b = 0; b * 5000 < frames[frames.length - 1] - tStart; b++) {
  const lo = tStart + b * 5000, hi = lo + 5000;
  const arr = [];
  for (let i = 1; i < frames.length; i++) { if (frames[i] >= lo && frames[i] < hi) arr.push(frames[i] - frames[i - 1]); }
  if (!arr.length) continue;
  arr.sort((a, b) => a - b);
  const avg = arr.reduce((s, v) => s + v, 0) / arr.length;
  const p50 = arr[Math.floor(arr.length * 0.5)];
  const p95 = arr[Math.floor(arr.length * 0.95)];
  windows.push({ sec: b * 5, n: arr.length, avg: +avg.toFixed(1), p50: +p50.toFixed(1), p95: +p95.toFixed(1), max: +arr[arr.length - 1].toFixed(1) });
}
log('FRAME WINDOWS (ms, 5 s buckets):');
for (const w of windows) log(`  t=${String(w.sec).padStart(3)}s n=${String(w.n).padStart(3)} avg=${w.avg} p50=${w.p50} p95=${w.p95} max=${w.max}`);
const summary = (label, lo, hi) => {
  const arr = [];
  for (let i = 1; i < frames.length; i++) { const t = frames[i] - tStart; if (t >= lo && t < hi) arr.push(frames[i] - frames[i - 1]); }
  if (!arr.length) { log(`${label}: no frames`); return null; }
  arr.sort((a, b) => a - b);
  const avg = arr.reduce((s, v) => s + v, 0) / arr.length;
  const p95 = arr[Math.floor(arr.length * 0.95)];
  const out = { label, n: arr.length, avg: +avg.toFixed(1), p50: +arr[Math.floor(arr.length * 0.5)].toFixed(1), p95: +p95.toFixed(1), max: +arr[arr.length - 1].toFixed(1) };
  log(`SUMMARY ${label}: n=${out.n} avg=${out.avg}ms p50=${out.p50}ms p95=${out.p95}ms max=${out.max}ms`);
  return out;
};
const first5 = summary('first 5 s', 0, 5000);
const last10 = summary('last 10 s of run', (SECONDS - 10) * 1000, SECONDS * 1000);
const results = { scenario: SCEN, gpu: USE_GPU, glInfo, seconds: SECONDS, errs, first5, last10, windows, profiles, toggle, framesCount: frames.length };
if (toggle) {
  const take = (a, b) => { const out = []; for (let i = a; i < b; i++) out.push(frames[i] - frames[i - 1]); out.sort((x, y) => x - y); return { n: out.length, avg: +(out.reduce((s, v) => s + v, 0) / out.length).toFixed(1), p50: +out[Math.floor(out.length * 0.5)].toFixed(1), p95: +out[Math.floor(out.length * 0.95)].toFixed(1) }; };
  results.cityTrafficOff = take(toggle.offFrom, toggle.offTo);
  results.cityTrafficOnAgain = take(toggle.onFrom, toggle.onTo);
  log('SAME VIEW traffic Off:', JSON.stringify(results.cityTrafficOff));
  log('SAME VIEW traffic Normal again:', JSON.stringify(results.cityTrafficOnAgain));
}
fs.writeFileSync(`${OUT}/${SCEN}.json`, JSON.stringify(results, null, 1));
log('errors:', errs.length, errs.slice(0, 3));
log('DONE', SCEN, 'frames=' + frames.length);
process.exit(0);
