'use strict';
// A/B player: reference and coded scene run in sync; the switch crossfades between them.
const $ = id => document.getElementById(id);
const FADE = 0.02;
const NOTES = {
  'Dual-mono': 'Each ear coded by its own codec instance, as in Fig. 1.',
  'One-way link': 'Only one ear passes through the codec; the other reaches the listener intact (S9).',
  'Joint coding, 6 kbit/s in total': 'Both ears share one bitstream of about 6 kbit/s (S8).',
  'Joint coding, 32 kbit/s in total': 'Both ears share one bitstream of about 32 kbit/s (S8).',
};
const state = {utt: null, az: 45, cond: 'encodec_6', view: 'coded', playing: false,
  offset: 0, startedAt: 0, duration: 4, bufs: {}, nodes: null};
let manifest, cues = {}, ctx;

function audioCtx() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

async function load(key) {
  if (state.bufs[key]) return state.bufs[key];
  const file = manifest.files[key];
  const data = await fetch(file.src).then(r => {
    if (!r.ok) throw new Error(`${file.src}: ${r.status}`);
    return r.arrayBuffer();
  });
  const buf = await audioCtx().decodeAudioData(data);
  state.bufs[key] = buf;
  return buf;
}

const keyOf = c => `u${state.utt}_az${state.az}_${c}`;

function position() {
  if (!state.playing) return state.offset;
  return (audioCtx().currentTime - state.startedAt) % state.duration;
}

function stopNodes() {
  if (!state.nodes) return;
  for (const n of state.nodes.src) { try { n.stop(); } catch (e) { /* already stopped */ } }
  state.nodes = null;
}

async function start(at) {
  const c = audioCtx();
  setStatus('Loading…');
  let ref, coded;
  try {
    [ref, coded] = await Promise.all([load(keyOf('ref')), load(keyOf(state.cond))]);
  } catch (e) {
    setStatus(`Could not load the audio (${e.message})`);
    state.playing = false; render(); return;
  }
  stopNodes();
  state.duration = Math.min(ref.duration, coded.duration);
  const t0 = c.currentTime + 0.05;
  const mk = (buf, on) => {
    const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = state.duration;
    const g = c.createGain(); g.gain.value = on ? 1 : 0;
    s.connect(g).connect(c.destination); s.start(t0, at % state.duration);
    return [s, g];
  };
  const [rs, rg] = mk(ref, state.view === 'ref');
  const [cs, cg] = mk(coded, state.view === 'coded');
  state.nodes = {src: [rs, cs], gain: {ref: rg, coded: cg}};
  state.startedAt = t0 - at;
  state.playing = true;
  setStatus(`Playing · ${state.view === 'ref' ? 'reference' : 'coded'}`);
  render();
}

function pause() {
  state.offset = position();
  state.playing = false;
  stopNodes();
  setStatus('Paused');
  render();
}

function setView(v) {
  state.view = v;
  if (state.nodes) {
    const t = audioCtx().currentTime;
    for (const [k, g] of Object.entries(state.nodes.gain)) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(k === v ? 1 : 0, t + FADE);
    }
    setStatus(`Playing · ${v === 'ref' ? 'reference' : 'coded'}`);
  }
  render();
}

function sceneChanged() {
  if (state.playing) start(position());
  else { prefetch(); render(); }
}

function prefetch() {
  if (!ctx) return;  // decoding needs a user gesture first in some browsers
  load(keyOf('ref')).catch(() => {});
  load(keyOf(state.cond)).catch(() => {});
}

function setStatus(t) { $('status').textContent = t; }

function fmt(s) { return `0:${String(Math.floor(s)).padStart(2, '0')}`; }

function render() {
  $('playIcon').textContent = state.playing ? '❚❚' : '▶';
  $('playText').textContent = state.playing ? 'Pause' : 'Play scene';
  $('ref').setAttribute('aria-pressed', state.view === 'ref');
  $('coded').setAttribute('aria-pressed', state.view === 'coded');
  for (const b of $('az').children) b.setAttribute('aria-pressed', +b.dataset.v === state.az);
  for (const b of $('utt').children) b.setAttribute('aria-pressed', +b.dataset.v === state.utt);
  const cond = manifest.conditions.find(c => c.id === state.cond);
  $('condNote').textContent = NOTES[cond.group] ?? '';
  $('stageInfo').textContent = `az ${state.az}° · ${cond.label}`;
  const row = cues[`${state.cond}|${state.az}`];
  const show = (id, v) => { $(id).textContent = v; };
  if (row) {
    show('cueIc', row.ic.toFixed(2));
    show('cueEnv', `${Math.round(row.env)} µs`);
    show('cueIld', `${row.ild.toFixed(2)} dB`);
    $('cueHelp').textContent = 'Means over the 20 utterances and 16 grid offsets of the main campaign, not values for this single excerpt.';
  } else {
    ['cueIc', 'cueEnv', 'cueIld'].forEach(id => show(id, '–'));
    $('cueHelp').textContent = 'Per-azimuth values are tabulated for dual-mono coding only; see S8 and S9 for the joint and one-way schemes.';
  }
  drawStage(cond);
}

function drawStage(cond) {
  const cv = $('stage'), r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const w = r.width, h = r.height, cx = w / 2, cy = h / 2 + 6, R = Math.min(w, h) * 0.34;
  g.strokeStyle = '#d9e0ea'; g.lineWidth = 1; g.setLineDash([3, 5]);
  g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#566274'; g.font = '11px ui-sans-serif,system-ui,sans-serif'; g.textAlign = 'center';
  for (const a of [0, 45, 90, -90]) {
    const t = (a * Math.PI) / 180;
    if (a === state.az) continue;
    g.fillText(`${a}°`, cx - Math.sin(t) * (R + 20), cy - Math.cos(t) * (R + 20) + 4);
  }
  const t = (state.az * Math.PI) / 180, sx = cx - Math.sin(t) * R, sy = cy - Math.cos(t) * R;
  g.strokeStyle = '#c7d5f8'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(sx, sy); g.lineTo(cx, cy); g.stroke();
  const hr = 22;
  const coded = {L: false, R: false};
  if (state.view === 'coded') {
    if (cond.group === 'One-way link') coded[cond.note.startsWith('left') ? 'L' : 'R'] = true;
    else if (cond.group !== 'Reference') coded.L = coded.R = true;
  }
  g.fillStyle = '#fff'; g.strokeStyle = '#0b1b2b'; g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, hr, 0, 2 * Math.PI); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(cx - 6, cy - hr + 1); g.lineTo(cx, cy - hr - 8); g.lineTo(cx + 6, cy - hr + 1); g.stroke();
  for (const [side, x] of [['L', cx - hr - 4], ['R', cx + hr + 4]]) {
    g.fillStyle = coded[side] ? '#c2410c' : '#0b1b2b';
    g.beginPath(); g.ellipse(x, cy, 4, 9, 0, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#566274'; g.fillText(side, x + (side === 'L' ? -14 : 14), cy + 4);
  }
  g.fillStyle = '#0047e1'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.arc(sx, sy, 9, 0, 2 * Math.PI); g.fill(); g.stroke();
}

function seg(el, items, onPick) {
  el.replaceChildren(...items.map(([v, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.v = v; b.textContent = label;
    b.addEventListener('click', () => onPick(+v));
    return b;
  }));
}

function parseCues(text) {
  const [head, ...rows] = text.trim().split(/\r?\n/);
  const cols = head.split(',');
  const ix = n => cols.indexOf(n);
  for (const line of rows) {
    const f = line.split(',');
    cues[`${f[ix('codec')]}|${f[ix('azimuth')]}`] = {
      ic: +f[ix('dcoh_1500_4000')], env: +f[ix('abs_itd_env')], ild: +f[ix('abs_ild_bb')]};
  }
}

async function init() {
  manifest = await fetch('audio_manifest.json').then(r => r.json());
  try { parseCues(await fetch('data/campaign_summary__by_azimuth.csv').then(r => r.text())); } catch (e) { /* cues optional */ }
  state.utt = manifest.utterances[0].id;
  const sel = $('cond');
  const groups = {};
  for (const c of manifest.conditions) {
    if (c.id === 'ref') continue;
    if (!groups[c.group]) {
      groups[c.group] = document.createElement('optgroup');
      groups[c.group].label = c.group;
      sel.append(groups[c.group]);
    }
    groups[c.group].append(new Option(c.label, c.id));
  }
  sel.value = state.cond;
  sel.addEventListener('change', () => { state.cond = sel.value; sceneChanged(); });
  seg($('az'), manifest.azimuths.map(a => [a, `${a}°`]), v => { state.az = v; sceneChanged(); });
  seg($('utt'), manifest.utterances.map(u => [u.id, u.label]), v => { state.utt = v; sceneChanged(); });
  $('play').addEventListener('click', () => (state.playing ? pause() : start(state.offset)));
  $('ref').addEventListener('click', () => setView('ref'));
  $('coded').addEventListener('click', () => setView('coded'));
  $('seek').addEventListener('input', e => {
    const at = (e.target.value / 1000) * state.duration;
    state.offset = at;
    if (state.playing) start(at);
  });
  document.addEventListener('keydown', e => {
    if (e.target.matches('select,input')) return;
    if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
    if (e.key === 'a' || e.key === 'A') setView('ref');
    if (e.key === 'b' || e.key === 'B') setView('coded');
  });
  window.addEventListener('resize', render);
  (function tick() {
    const p = position();
    if (state.playing) $('seek').value = Math.round((p / state.duration) * 1000);
    $('clock').textContent = `${fmt(p)} / ${fmt(state.duration)}`;
    requestAnimationFrame(tick);
  })();
  render();
}

init();
