"""Build index.html from index.tpl.html, the intro block and the tables of the main text (LaTeX) and the site CSVs.
Usage: python -I build_index.py <site dir> <access.tex>"""
import sys, csv, html, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from tex2html import table_rows
SITE, TEX = sys.argv[1], sys.argv[2]
tex = open(TEX, encoding="utf-8").read()
tpl = open(os.path.join(HERE, "index.tpl.html"), encoding="utf-8").read()
intro = open(os.path.join(HERE, "intro_fig.html"), encoding="utf-8").read()
intro = intro.replace("<figcaption>Fig. 1 · Dual-mono coding.", "<figcaption>Schematic · Dual-mono coding.")
def table(head, rows, caption, cls="sortable", num_from=1):
    out = [f'<table class="{cls}"><thead><tr>' + "".join(f"<th>{h}</th>" for h in head) + "</tr></thead><tbody>"]
    for r in rows:
        if r is None: out.append('</tbody><tbody class="group">'); continue
        out.append("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>")
    out.append(f"</tbody><caption>{caption}</caption></table>")
    return "".join(out)
m1 = table_rows(tex, "tab:campaign")
for r in m1:
    if r and r[0].startswith("DAC 44.1 kHz (8 kbit/s)"): r[0] = "DAC 44.1 kHz (7.75 kbit/s)"
M1 = table(["Codec", "IC 0.5–1.5k", "IC 1.5–4k", "|IPD| 0.5–1.5k (°)", "|ITD| &lt;0.7k (µs)", "|env. ITD| (µs)", "env. ratio", "|ILD| (dB)", "V<sub>grid</sub> low", "V<sub>grid</sub> env."], m1,
  "Table M1 · Main campaign, per-band cues (scene means over 140 scenes × 16 offsets, −26 dBFS). IC: interaural coherence change; env. ratio: output over reference envelope ITD (1.5–4 kHz); |ILD|: broadband, common band 0.2–8 kHz, so that a codec with a narrower audio band carries the missing band in this column; V<sub>grid</sub>: share of the variance of the signed error within scenes for the ITD below 0.7 kHz (low) and the envelope ITD (env.). Band-limited: the uncoded reference resampled through 8 and 4 kHz. Speaker-bootstrap 95 % CIs in Supp. S3.1–S3.2.")
m2 = table_rows(tex, "tab:jnd")
M2 = table(["Codec (rates tested)", "ITD &lt;0.7k (10 µs)", "env. ITD (50 µs)", "ILD band (1 dB)", "IC (0.04)"], m2,
  "Table M2 · Lowest per-ear bitrate (kbit/s) at which each cue stays within its tolerance for ≥75 % of the cases at every azimuth, at that rate and every higher tested rate. –: no tested rate qualifies (highest tested rate in parentheses). †: passes at 12 only (4–8 kHz band, borderline). ≤: passes at the lowest tested rate. ‡: borderline, the verdict that sets the entry held in 10–90 % of 2000 speaker-bootstrap resamples. §: Basic Audio Profile settings 16_2, 24_2 and 48_2; 80 kbit/s is the highest rate tested. Every entry assumes dual-mono streams to both ears with the frames of S2.1.", cls="plain")
m3 = [r for r in table_rows(tex, "tab:mech", start=r"\midrule", end=r"\end{tabular}") if r]
M3 = table(["Mechanism", "Test", "Signature", "Cue; codecs"], m3,
  "Table M3 · Mechanisms of the cue damage identified in this study, the test that isolates each, and the signature it leaves. Procedures, values and code: Supp. S3.20.", cls="plain mech")
f = lambda x: "–" if x == "" else x
ow = []
for r in csv.DictReader(open(f"{SITE}/data/supp_S3-13_oneway.csv")):
    ow.append([html.escape(r["codec"])] + [f(r[f"{m}_{s}"]) for m in ("dIC_1500_4000", "env_ratio", "abs_ild_4000_8000_db", "abs_itd_low_us", "lat_env_deg") for s in ("both", "ipsi", "contra")])
for r in ow:
    for i in (1, 2, 3): r[i] = r[i].replace("-", "−")
head = ["Codec (per ear)"] + [f"{m}<br><small>{s}</small>" for m in ("IC 1.5–4k", "env. ratio", "|ILD| 4–8k (dB)", "|ITD| &lt;0.7k (µs)", "lat. (°)") for s in ("B", "I", "C")]
OW = table(head, ow, "Table S3.13 · One-way link: only the ipsilateral (I) or only the contralateral (C) ear coded, versus both ears coded (B), at the same per-ear setting. Means over 140 scenes. Opus without suffix: <code>voip</code> application. lat.: predicted envelope lateralization error for |az| ≤ 60° (mean absolute error). <a href=\"data/supp_S3-13_oneway.csv\">CSV</a>.")
out = tpl.replace("{{INTRO}}", intro).replace("{{TAB_M1}}", M1).replace("{{TAB_M2}}", M2).replace("{{TAB_M3}}", M3).replace("{{TAB_OW}}", OW)
assert "{{" not in out
open(f"{SITE}/index.html", "w", encoding="utf-8").write(out)
print("ok", len(out))
