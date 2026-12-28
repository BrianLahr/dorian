'use strict';
// Listening demo. Reference and coded scene run in sync; the A/B switch crossfades between them,
// and a change of codec, rate or azimuth restarts both at the current position.
const $ = id => document.getElementById(id);
const FADE = 0.02, CACHE = 80;
const MODES = [['dm', 'Dual-mono'], ['ow', 'One-way link'], ['jc', 'Joint coding']];
const GROUP = {dm: 'Dual-mono', ow: 'One-way link', jc: 'Joint coding'};
const FAMILY = {
  'LC3plus': 'ETSI fixed-point code, specification V1.7.1; 48 kHz, 10-ms frames. Table M2: timing and per-band ILD within tolerance from 24 kbit/s per ear.',
  'LC3 (LE Audio)': 'liblc3 1.1.3 in the Basic Audio Profile settings 16_2, 24_2 and 48_2 (16, 24 and 48 kHz), 10-ms frames. Only 48_2 (80 kbit/s) kept the coherence within 0.04 (Supp. S3.19).',
  'LC3 at 48 kHz': 'Controls outside the profile: LC3 at 48 kHz, as LC3plus. At equal rate the two were equivalent (Supp. S3.19).',
  'Opus': 'libopus 1.6.1, voip application, 20-ms frames, constant bitrate; 6 kbit/s is narrowband (4 kHz band) and 12 kbit/s wideband. Its ILD above 4 kHz failed at 24 and 32 kbit/s.',
  'Opus, 8 kHz band': 'Opus at 24 and 32 kbit/s held to the wideband (8 kHz) band, to separate the rate from the band.',
  'G.722': '16 kHz, no frames. The best-kept timing cues of all codecs, with the per-band ILD within tolerance as well.',
  'DAC 24 kHz': 'Non-causal, hop 13.3 ms. 3, 6 and 12 kbit/s keep the first 4, 8 and 16 codebooks of the 24-kbit/s model (Supp. S3.10).',
  'DAC 44.1 kHz': 'Hop 11.6 ms. 7.75 kbit/s is the highest rate of the model; 2.58 and 5.17 kbit/s keep its first 3 and 6 codebooks.',
  'EnCodec': 'Causal 24 kHz model, hop 13.3 ms. Pulls the envelope ITD towards zero at every rate (ratio 0.35–0.60).',
  'Lyra': 'Lyra v2 (TensorFlow Lite models of the reference library), 16 kHz, 20-ms frames. Kept no cue at any rate and decorrelated the ears below 500 Hz as well (Supp. S3.18).',
};
const GROUPNOTE = {
  'One-way link': 'Only one ear passes through the codec (Supp. S3.13). The damage does not halve: the common spectral tilt becomes a per-band ILD error, and any filter or delay that the uncoded path lacks becomes an ITD error (Opus voip: its input high-pass filter; compare the audio application).',
  'Joint coding': 'Both ears share one encoder (Supp. S3.12). Mid/side codes sum and difference; parametric cue coding sends a coded downmix plus per-band ILDs, IPDs and an envelope time difference in 2.75 kbit/s.',
};
const CUES = [
  {k: 'itd', j: 'itd_fine_us', name: 'Fine-structure ITD error', band: 'below 0.7 kHz', tol: '10 µs', fmt: v => `${v.toFixed(1)} µs`},
  {k: 'env', j: 'itd_env_us', name: 'Envelope ITD error', band: '1.5–4 kHz', tol: '50 µs', fmt: v => `${Math.round(v)} µs`},
  {k: 'ild', j: 'ild_band_db', name: 'ILD error', band: 'broadband; bar: per band', tol: '1 dB', fmt: v => `${v.toFixed(2)} dB`},
  {k: 'ic', j: 'coh_loss', name: 'Coherence change', band: '1.5–4 kHz', tol: '0.04', fmt: v => (v > 0 ? '+' : '') + v.toFixed(2)},
];
const state = {mode: 'dm', utt: null, az: 45, fam: 'EnCodec', rate: {}, ow: null, side: 'L', jc: null,
  view: 'coded', playing: false, offset: 0, startedAt: 0, duration: 4, bufs: new Map(), nodes: null};
let manifest, cues = {}, ctx, conds = {};

const audioCtx = () => (ctx ??= new (window.AudioContext || window.webkitAudioContext)());

async function load(key) {
  if (state.bufs.has(key)) { const b = state.bufs.get(key); state.bufs.delete(key); state.bufs.set(key, b); return b; }
  const file = manifest.files[key];
  if (!file) throw new Error(`no file for ${key}`);
  const data = await fetch(file.src).then(r => {
    if (!r.ok) throw new Error(`${file.src}: ${r.status}`);
    return r.arrayBuffer();
  });
  const buf = await audioCtx().decodeAudioData(data);
  state.bufs.set(key, buf);
  while (state.bufs.size > CACHE) state.bufs.delete(state.bufs.keys().next().value);
  return buf;
}

// ---- selection -------------------------------------------------------------------------------
const famConds = f => manifest.conditions.filter(c => c.group === 'Dual-mono' && c.family === f);
function current() {
  if (state.mode === 'dm') return conds[state.rate[state.fam] ?? famConds(state.fam)[0].id];
  if (state.mode === 'ow') return conds[`asym${state.side}_${state.ow}`];
  return conds[state.jc];
}
const keyOf = id => `u${state.utt}_az${state.az}_${id}`;
const kb = v => String(v);

function snapAz() {
  const a = current().azimuths;
  if (!a.includes(state.az)) state.az = a.reduce((b, x) => (Math.abs(x - state.az) < Math.abs(b - state.az) ? x : b));
}

// ---- transport -------------------------------------------------------------------------------
function position() {
  if (!state.playing) return state.offset;
  return (audioCtx().currentTime - state.startedAt) % state.duration;
}
function stopNodes() {
  if (!state.nodes) return;
  for (const n of state.nodes.src) { try { n.stop(); } catch (e) { /* already stopped */ } }
  state.nodes = null;
}
let token = 0;
async function start(at) {
  const c = audioCtx(), my = ++token, cond = current();
  setStatus('Loading…');
  let ref, coded;
  try {
    [ref, coded] = await Promise.all([load(keyOf('ref')), load(keyOf(cond.id))]);
  } catch (e) {
    setStatus(`Could not load the audio (${e.message})`);
    state.playing = false; render(); return;
  }
  if (my !== token) return;  // a newer selection superseded this one
  stopNodes();
  state.duration = Math.min(ref.duration, coded.duration);
  const t0 = c.currentTime + 0.04;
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
  setStatus(`Playing · ${state.view === 'ref' ? 'reference' : cond.label}`);
  render();
  prefetch();
}
function pause() {
  state.offset = position(); state.playing = false; token++;
  stopNodes(); setStatus('Paused'); render();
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
    setStatus(`Playing · ${v === 'ref' ? 'reference' : current().label}`);
  }
  render();
}
function changed() {
  snapAz();
  render();
  if (state.playing) start(position());
  else prefetch();
}
function prefetch() {
  if (!ctx) return;  // decoding needs a user gesture first in some browsers
  const ids = ['ref', current().id];
  if (state.mode === 'dm') ids.push(...famConds(state.fam).map(c => c.id));
  for (const id of ids) if (manifest.files[keyOf(id)]) load(keyOf(id)).catch(() => {});
}
const setStatus = t => { $('status').textContent = t; };
const fmtT = s => `0:${String(Math.floor(s)).padStart(2, '0')}`;

// ---- rendering -------------------------------------------------------------------------------
function pressed(el, test) { for (const b of el.children) b.setAttribute('aria-pressed', test(b.dataset.v)); }

function render() {
  const cond = current();
  $('playIcon').textContent = state.playing ? '❚❚' : '▶';
  $('playText').textContent = state.playing ? 'Pause' : 'Play scene';
  $('ref').setAttribute('aria-pressed', state.view === 'ref');
  $('coded').setAttribute('aria-pressed', state.view === 'coded');
  pressed($('mode'), v => v === state.mode);
  for (const [m] of MODES) $(`pane-${m}`).hidden = m !== state.mode;
  for (const b of $('az').children) {
    b.disabled = !cond.azimuths.includes(+b.dataset.v);
    b.setAttribute('aria-pressed', +b.dataset.v === state.az);
  }
  pressed($('utt'), v => +v === state.utt);
  pressed($('fam'), v => v === state.fam);
  if (state.mode === 'dm') renderLadder(cond);
  pressed($('side'), v => v === state.side);
  pressed($('jc'), v => v === state.jc);
  $('condNote').textContent = state.mode === 'dm' ? FAMILY[state.fam] ?? ''
    : `${GROUPNOTE[cond.group]}${cond.note ? ` This setting: ${cond.note}.` : ''}`;
  $('stageInfo').textContent = `az ${state.az}° · ${cond.label}`;
  $('count').textContent = `${manifest.conditions.length - 1} coded conditions · ${Object.keys(manifest.files).length} excerpts`;
  renderCues(cond);
  drawStage(cond);
  for (const tr of $('verdicts').querySelectorAll('tbody tr')) tr.classList.toggle('on', tr.dataset.id === cond.id);
}

function renderLadder(cond) {
  const list = famConds(state.fam);
  const el = $('rate');
  if (el.dataset.fam !== state.fam) {
    el.dataset.fam = state.fam;
    el.replaceChildren(...list.map(c => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.v = c.id;
      const ok = ['itd_fine_us', 'itd_env_us', 'ild_band_db', 'coh_loss'].map(j => cues[c.id]?.jnd?.[j]?.pass);
      b.innerHTML = `<b>${kb(c.kbps)}</b><span class="pips" aria-hidden="true">${ok.map(p => `<i class="${p === undefined ? 'na' : p ? 'ok' : 'no'}"></i>`).join('')}</span>`;
      b.setAttribute('aria-label', `${kb(c.kbps)} kbit/s`);
      b.addEventListener('click', () => { state.rate[state.fam] = c.id; changed(); });
      return b;
    }));
  }
  pressed(el, v => v === cond.id);
  $('rateOut').textContent = `${kb(cond.kbps)} kbit/s · ${cond.fs / 1000} kHz`;
}

function renderCues(cond) {
  const e = cues[cond.id] ?? {}, row = e.az?.[state.az], sch = e.scheme;
  const grid = $('cueGrid');
  if (e.oneway) { renderOneway(cond, e); return; }
  if (row) {
    $('cueTitle').textContent = `Measured at ${state.az}°`;
    $('cueHelp').textContent = 'Means over the 140 scenes × 16 grid offsets of the campaign at this azimuth (Table M1, Supp. S3.1). Bars: share of scene–offset cases within the tolerance at this azimuth; Table M2 asks for at least 75 % (tick) at every azimuth.';
  } else if (e.jnd) {
    $('cueTitle').textContent = `Within tolerance at ${state.az}°`;
    $('cueHelp').textContent = 'Mean values are tabulated only for the campaign rates; the bars give the share of scene–offset cases within the tolerance at this azimuth (rate ladder of Supp. S3.10). Table M2 asks for at least 75 % (tick) at every azimuth.';
  } else if (sch) {
    $('cueTitle').textContent = 'Measured for this scheme';
    $('cueHelp').textContent = 'Means over all 140 scenes and azimuths (Supp. S3.12, Fig. M4). Bars: share of cases within the tolerance at the worst azimuth.';
  } else {
    $('cueTitle').textContent = 'Measured values';
    $('cueHelp').textContent = cond.group === 'One-way link'
      ? 'Per-condition values for the one-way link are tabulated in Supp. S3.13.'
      : 'Values for this scheme are in Supp. S3.12 and Fig. M4.';
  }
  grid.replaceChildren(...CUES.map(q => {
    const d = document.createElement('div'); d.className = 'cue';
    let v = row?.[q.k];
    if (v == null && sch && !row) v = sch[q.k];
    const j = e.jnd?.[q.j];
    let frac = j?.frac?.[state.az];
    if (frac == null && sch && !row) frac = sch.frac?.[q.j];
    const extra = q.k === 'env' && row?.ratio != null ? `<em>ratio ${row.ratio.toFixed(2)}</em>` : '';
    d.innerHTML = `<b>${v == null ? '–' : q.fmt(v)}${extra}</b><span>${q.name}, ${q.band}</span>`;
    if (frac != null) {
      const pct = Math.round(frac * 100), ok = frac >= 0.75;
      d.insertAdjacentHTML('beforeend', `<div class="bar ${ok ? 'ok' : 'no'}" role="img" aria-label="${pct} % of cases within ${q.tol}"><i style="width:${pct}%"></i><s></s></div><small>${pct} % within ${q.tol}</small>`);
    }
    if (j) {
      const border = j.boot != null && j.boot > 0.1 && j.boot < 0.9;
      d.insertAdjacentHTML('beforeend', `<small class="verdict ${j.pass ? 'ok' : 'no'}">${j.pass ? '✓ every azimuth' : `✗ worst ${j.worst_az}°: ${Math.round(j.worst * 100)} %`}${border ? ` · borderline (${Math.round(j.boot * 100)} % of resamples pass)` : ''}</small>`);
    }
    return d;
  }));
  drawSpark(cond);
}

const OW = [
  {k: 'itd', name: 'Fine-structure ITD error', band: 'below 0.7 kHz', fmt: v => `${v.toFixed(1)} µs`},
  {k: 'ratio', name: 'Envelope ITD, output / reference', band: '1.5–4 kHz', fmt: v => v.toFixed(2)},
  {k: 'ild48', name: 'ILD error', band: '4–8 kHz', fmt: v => `${v.toFixed(2)} dB`},
  {k: 'ic', name: 'Coherence change', band: '1.5–4 kHz', fmt: v => (v > 0 ? '+' : '') + v.toFixed(2)},
];
function renderOneway(cond, e) {
  $('cueTitle').textContent = 'Measured for this link';
  $('cueHelp').textContent = `Means over the 140 scenes and all azimuths (Table S3.13); predicted envelope lateralization error for azimuths up to 60° (mean absolute error) ${e.oneway.lat == null ? 'not computed' : `${e.oneway.lat.toFixed(1)}° (both ears coded: ${e.both.lat.toFixed(1)}°)`}. Each card compares with the same codec coding both ears.`;
  $('sparkBox').hidden = true;
  $('cueGrid').replaceChildren(...OW.map(q => {
    const d = document.createElement('div'); d.className = 'cue';
    const v = e.oneway[q.k], w = e.both[q.k];
    d.innerHTML = `<b>${v == null ? '–' : q.fmt(v)}</b><span>${q.name}, ${q.band}</span><small>both ears coded: ${w == null ? '–' : q.fmt(w)}</small>`;
    return d;
  }));
}

const NS = 'http://www.w3.org/2000/svg';
function drawSpark(cond) {
  const svg = $('spark'), box = $('sparkBox');
  const series = state.mode === 'dm' ? famConds(state.fam).filter(c => cues[c.id]?.az) : [];
  const me = cues[cond.id]?.az;
  box.hidden = !series.length;
  if (!series.length) return;
  const W = 300, H = 120, L = 34, R = 8, T = 8, B = 22, az = manifest.azimuths;
  const all = series.flatMap(c => az.map(a => cues[c.id].az[a]?.ic ?? 0));
  const lo = Math.min(-0.1, ...all), x = a => L + (a / 90) * (W - L - R), y = v => T + (v / lo) * (H - T - B);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const parts = [];
  for (const t of [0, lo / 2, lo]) parts.push(`<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="tick" x="${L - 5}" y="${y(t) + 3.5}" text-anchor="end">${t.toFixed(2)}</text>`);
  for (const a of az) parts.push(`<text class="tick" x="${x(a)}" y="${H - 6}" text-anchor="middle">${a}°</text>`);
  parts.push(`<line class="tol" x1="${L}" x2="${W - R}" y1="${y(-0.04)}" y2="${y(-0.04)}"/>`);
  parts.push(`<line class="now" x1="${x(state.az)}" x2="${x(state.az)}" y1="${T}" y2="${H - B}"/>`);
  for (const c of series) {
    if (c.id === cond.id) continue;
    parts.push(`<polyline class="ctx" points="${az.map(a => `${x(a)},${y(cues[c.id].az[a].ic)}`).join(' ')}"><title>${c.label}</title></polyline>`);
  }
  if (me) {
    parts.push(`<polyline class="cur" points="${az.map(a => `${x(a)},${y(me[a].ic)}`).join(' ')}"/>`);
    for (const a of az) parts.push(`<circle class="pt${a === state.az ? ' sel' : ''}" cx="${x(a)}" cy="${y(me[a].ic)}" r="${a === state.az ? 5 : 4}"><title>${cond.label}, ${a}°: ${me[a].ic.toFixed(3)}</title></circle>`);
  }
  svg.innerHTML = parts.join('');
  $('sparkCap').textContent = `Coherence change in 1.5–4 kHz versus azimuth for ${state.fam}: ${cond.label} in blue, the other rates in gray (dashed: tolerance 0.04).`;
}

let dots = [];
function drawStage(cond) {
  const cv = $('stage'), r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const w = r.width, h = r.height, cx = w * 0.56, cy = h / 2 + 10, R = Math.min(w * 0.42, h * 0.36);
  g.strokeStyle = '#d9e0ea'; g.lineWidth = 1; g.setLineDash([3, 5]);
  g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.stroke(); g.setLineDash([]);
  const t = (state.az * Math.PI) / 180, sx = cx - Math.sin(t) * R, sy = cy - Math.cos(t) * R;
  g.strokeStyle = '#c7d5f8'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(sx, sy); g.lineTo(cx, cy); g.stroke();
  dots = [];
  g.font = '11px ui-sans-serif,system-ui,sans-serif'; g.textAlign = 'center';
  for (const a of manifest.azimuths) {
    const ta = (a * Math.PI) / 180, px = cx - Math.sin(ta) * R, py = cy - Math.cos(ta) * R;
    const ok = cond.azimuths.includes(a);
    dots.push({a, x: px, y: py, ok});
    g.fillStyle = ok ? '#566274' : '#b8c1cd';
    g.fillText(`${a}°`, cx - Math.sin(ta) * (R + 22), cy - Math.cos(ta) * (R + 22) + 4);
    if (a === state.az) continue;
    g.beginPath(); g.arc(px, py, 6, 0, 2 * Math.PI);
    g.fillStyle = '#fff'; g.fill(); g.strokeStyle = ok ? '#7d97d6' : '#d9e0ea'; g.lineWidth = 2; g.stroke();
  }
  const hr = 22, coded = {L: false, R: false};
  if (state.view === 'coded') {
    if (cond.group === 'One-way link') coded[cond.id.startsWith('asymL') ? 'L' : 'R'] = true;
    else coded.L = coded.R = true;
  }
  g.fillStyle = '#fff'; g.strokeStyle = '#0b1b2b'; g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cy, hr, 0, 2 * Math.PI); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(cx - 6, cy - hr + 1); g.lineTo(cx, cy - hr - 8); g.lineTo(cx + 6, cy - hr + 1); g.stroke();
  for (const [side, x] of [['L', cx - hr - 4], ['R', cx + hr + 4]]) {
    g.fillStyle = coded[side] ? '#c2410c' : '#0b1b2b';
    g.beginPath(); g.ellipse(x, cy, 4, 9, 0, 0, 2 * Math.PI); g.fill();
    g.fillStyle = '#566274'; g.fillText(side, x + (side === 'L' ? -14 : 14), cy + 4);
  }
  if (cond.group === 'Joint coding' && state.view === 'coded') {
    g.strokeStyle = '#c2410c'; g.lineWidth = 1.5; g.setLineDash([2, 3]);
    g.beginPath(); g.moveTo(cx - hr - 4, cy + 14); g.quadraticCurveTo(cx, cy + 46, cx + hr + 4, cy + 14); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#c2410c'; g.fillText('one encoder', cx, cy + 50);
  }
  g.fillStyle = '#0047e1'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.arc(sx, sy, 9, 0, 2 * Math.PI); g.fill(); g.stroke();
}

function buildTable() {
  const head = '<thead><tr><th>Condition</th><th>ITD &lt;0.7 kHz<br><small>10 µs</small></th><th>Env. ITD<br><small>50 µs</small></th><th>ILD per band<br><small>1 dB</small></th><th>Coherence<br><small>0.04</small></th></tr></thead>';
  const rows = manifest.conditions.filter(c => c.group === 'Dual-mono' && cues[c.id]?.jnd).map(c => {
    const cells = ['itd_fine_us', 'itd_env_us', 'ild_band_db', 'coh_loss'].map(k => {
      const j = cues[c.id].jnd[k];
      if (!j) return '<td>–</td>';
      const border = j.boot > 0.1 && j.boot < 0.9;
      return `<td class="${j.pass ? 'ok' : 'no'}" title="worst azimuth ${j.worst_az}°; ${Math.round(j.boot * 100)} % of bootstrap resamples pass">${j.pass ? '✓' : '✗'} ${Math.round(j.worst * 100)} %${border ? '<sup>‡</sup>' : ''}</td>`;
    }).join('');
    return `<tr data-id="${c.id}" tabindex="0"><td>${c.label}</td>${cells}</tr>`;
  }).join('');
  $('verdicts').innerHTML = `${head}<tbody>${rows}</tbody><caption>Share of scene–offset cases within the tolerance at the worst azimuth, at this rate only (Table M2 also requires every higher tested rate to pass). ✓: at least 75 % at every azimuth. ‡: borderline, the verdict held in 10–90 % of 2000 speaker-bootstrap resamples (Supp. S3.10). Click a row to listen.</caption>`;
  for (const tr of $('verdicts').querySelectorAll('tbody tr')) {
    const pick = () => { const c = conds[tr.dataset.id]; state.mode = 'dm'; state.fam = c.family; state.rate[c.family] = c.id; changed(); $('listen').scrollIntoView({behavior: 'smooth'}); };
    tr.addEventListener('click', pick);
    tr.addEventListener('keydown', ev => { if (ev.key === 'Enter') pick(); });
  }
}

function seg(el, items, onPick) {
  el.replaceChildren(...items.map(([v, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.v = v; b.textContent = label;
    b.addEventListener('click', () => onPick(v));
    return b;
  }));
}

function step(list, cur, d) {
  const i = list.indexOf(cur), n = i + d;
  return n >= 0 && n < list.length ? list[n] : cur;
}

async function init() {
  manifest = await fetch('audio_manifest.json').then(r => r.json());
  for (const c of manifest.conditions) conds[c.id] = c;
  try { cues = await fetch('data/demo_cues.json').then(r => r.json()); } catch (e) { /* cues optional */ }
  state.utt = manifest.utterances[0].id;
  const fams = [...new Set(manifest.conditions.filter(c => c.group === 'Dual-mono').map(c => c.family))];
  for (const f of fams) state.rate[f] = famConds(f)[famConds(f).length > 1 ? 1 : 0].id;
  state.rate.EnCodec = 'encodec_6';
  const owList = manifest.conditions.filter(c => c.group === 'One-way link' && c.id.startsWith('asymL_'));
  state.ow = 'encodec_6';
  state.jc = manifest.conditions.find(c => c.group === 'Joint coding').id;

  seg($('mode'), MODES, v => { state.mode = v; changed(); });
  seg($('fam'), fams.map(f => [f, f]), v => { state.fam = v; changed(); });
  const sel = $('owCodec');
  for (const c of owList) sel.append(new Option(c.family, c.id.slice(6)));
  sel.value = state.ow;
  sel.addEventListener('change', () => { state.ow = sel.value; changed(); });
  seg($('side'), [['L', 'Ipsilateral (left)'], ['R', 'Contralateral (right)']], v => { state.side = v; changed(); });
  seg($('jc'), manifest.conditions.filter(c => c.group === 'Joint coding').map(c => [c.id, `${c.label} · ${c.note}`]), v => { state.jc = v; changed(); });
  seg($('az'), manifest.azimuths.map(a => [a, `${a}°`]), v => { state.az = +v; changed(); });
  seg($('utt'), manifest.utterances.map(u => [u.id, u.label]), v => { state.utt = +v; changed(); });
  buildTable();

  $('play').addEventListener('click', () => (state.playing ? pause() : start(state.offset)));
  $('ref').addEventListener('click', () => setView('ref'));
  $('coded').addEventListener('click', () => setView('coded'));
  $('seek').addEventListener('input', e => {
    const at = (e.target.value / 1000) * state.duration;
    state.offset = at;
    if (state.playing) start(at);
  });
  $('stage').addEventListener('click', e => {
    const r = e.target.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    const hit = dots.filter(d => d.ok).sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
    if (hit && Math.hypot(hit.x - px, hit.y - py) < 28) { state.az = hit.a; changed(); }
  });
  document.addEventListener('keydown', e => {
    if (e.target.matches('select,input,textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
    const azs = current().azimuths;
    if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
    else if (e.key === 'a' || e.key === 'A') setView('ref');
    else if (e.key === 'b' || e.key === 'B') setView('coded');
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); state.az = step(azs, state.az, e.key === 'ArrowRight' ? 1 : -1); changed();
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && state.mode === 'dm') {
      e.preventDefault();
      const ids = famConds(state.fam).map(c => c.id);
      state.rate[state.fam] = step(ids, current().id, e.key === 'ArrowUp' ? 1 : -1); changed();
    }
  });
  window.addEventListener('resize', render);
  (function tick() {
    const p = position();
    if (state.playing) $('seek').value = Math.round((p / state.duration) * 1000);
    $('clock').textContent = `${fmtT(p)} / ${fmtT(state.duration)}`;
    requestAnimationFrame(tick);
  })();
  render();
}

init();
