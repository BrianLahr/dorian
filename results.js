'use strict';
// Sortable tables and the cue-fidelity explorer of S3.10.
const num = s => {
  const t = s.replace(/[−–]/g, '-').replace(/[^\d.\-]/g, ' ').trim().split(/\s+/)[0];
  return t === '' || t === '-' ? NaN : parseFloat(t);
};

for (const table of document.querySelectorAll('table.sortable')) {
  const heads = [...table.tHead.rows[0].cells];
  heads.forEach((th, i) => {
    th.tabIndex = 0; th.classList.add('sort'); th.setAttribute('aria-sort', 'none');
    const go = () => {
      const dir = th.getAttribute('aria-sort') === 'ascending' ? -1 : 1;
      heads.forEach(h => h.setAttribute('aria-sort', 'none'));
      th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
      for (const body of table.tBodies) {
        const rows = [...body.rows];
        rows.sort((a, b) => {
          const x = a.cells[i].textContent, y = b.cells[i].textContent, nx = num(x), ny = num(y);
          if (!isNaN(nx) && !isNaN(ny)) return dir * (nx - ny);
          if (isNaN(nx) !== isNaN(ny)) return isNaN(nx) ? 1 : -1;
          return dir * x.localeCompare(y);
        });
        body.append(...rows);
      }
    };
    th.addEventListener('click', go);
    th.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
}

(async function explorer() {
  const box = document.getElementById('jndx');
  if (!box) return;
  const CUES = [['itd_fine_us', 'ITD <0.7 kHz', '10 µs'], ['itd_env_us', 'Envelope ITD', '50 µs'],
    ['ild_band_db', 'ILD per band', '1 dB'], ['coh_loss', 'Coherence', '0.04']];
  const AZ = [0, 15, 30, 45, 60, 75, 90];
  let rows;
  try {
    const text = await fetch('data/rev31_jnd_cells.csv').then(r => r.text());
    const [head, ...lines] = text.trim().split(/\r?\n/);
    const cols = head.split(',');
    rows = lines.map(l => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v])));
  } catch (e) { box.hidden = true; return; }
  const cell = {};
  const fams = [];
  for (const r of rows) {
    const k = `${r.family}|${+r.kbps}`;
    if (!cell[k]) { cell[k] = {family: r.family, kbps: +r.kbps}; fams.push(k); }
    cell[k][r.cue] = r;
  }
  const state = {tol: 'mid', az: 'worst'};
  const seg = (el, items, key) => {
    el.replaceChildren(...items.map(([v, label]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.v = v;
      b.addEventListener('click', () => { state[key] = v; draw(); });
      return b;
    }));
  };
  seg(document.getElementById('jtol'), [['mid', 'Midline'], ['lat', 'Scaled 1 + θ/90°']], 'tol');
  seg(document.getElementById('jaz'), [['worst', 'Worst'], ...AZ.map(a => [String(a), `${a}°`])], 'az');
  function draw() {
    for (const [id, key] of [['jtol', 'tol'], ['jaz', 'az']])
      for (const b of document.getElementById(id).children) b.setAttribute('aria-pressed', b.dataset.v === state[key]);
    const azBtns = document.getElementById('jaz').children;
    for (const b of azBtns) b.disabled = state.tol === 'lat' && b.dataset.v !== 'worst';
    if (state.tol === 'lat') state.az = 'worst';
    const t = document.getElementById('jtab');
    let prev = '';
    const body = fams.map(k => {
      const c = cell[k];
      const sep = c.family !== prev ? ' class="first"' : ''; prev = c.family;
      const tds = CUES.map(([cue]) => {
        const r = c[cue];
        if (!r) return '<td>–</td>';
        let frac, pass;
        if (state.tol === 'lat' && cue !== 'coh_loss') { frac = +r.worst_frac_lateral_tol; pass = r.pass_lateral_tol === 'True'; }
        else if (state.tol === 'lat') { frac = +r.worst_frac; pass = r.pass === 'True'; }
        else if (state.az === 'worst') { frac = +r.worst_frac; pass = r.pass === 'True'; }
        else { frac = +r[`frac_${state.az}`]; pass = frac >= 0.75; }
        const pct = Math.round(frac * 100), boot = +r.p_pass_boot;
        const border = state.tol === 'mid' && state.az === 'worst' && boot > 0.1 && boot < 0.9;
        const tip = `${c.family} ${c.kbps} kbit/s · ${AZ.map(a => `${a}°: ${Math.round(+r[`frac_${a}`] * 100)} %`).join(' · ')}${state.az === 'worst' && state.tol === 'mid' ? ` · worst ${+r.worst_az}° · ${Math.round(boot * 100)} % of resamples pass` : ''}`;
        return `<td class="${pass ? 'ok' : 'no'}" title="${tip}"><span class="fill" style="width:${pct}%"></span><span class="v">${pass ? '✓' : '✗'} ${pct} %${border ? '<sup>‡</sup>' : ''}</span></td>`;
      }).join('');
      return `<tr${sep}><th scope="row">${c.family}</th><td class="rate">${c.kbps}</td>${tds}</tr>`;
    }).join('');
    t.innerHTML = `<thead><tr><th>Codec</th><th>kbit/s</th>${CUES.map(([, n, tol]) => `<th>${n}<br><small>${tol}</small></th>`).join('')}</tr></thead><tbody>${body}</tbody>`;
    document.getElementById('jnote').textContent = state.tol === 'lat'
      ? 'Share of cases within the scaled tolerance at the worst azimuth; ✓: at least 75 % at every azimuth. The coherence tolerance is not scaled.'
      : state.az === 'worst'
        ? 'Share of scene–offset cases within the tolerance at the worst azimuth of each cell; ✓: at least 75 % at every azimuth (at this rate only). ‡: borderline, the verdict held in 10–90 % of 2000 speaker-bootstrap resamples. Hover a cell for every azimuth.'
        : `Share of scene–offset cases within the tolerance at ${state.az}°; ✓: at least 75 % at this azimuth. Hover a cell for every azimuth.`;
  }
  draw();
})();
