# DORIAN supplementary site

Static site (no build step at deploy time) with the visual identity of the GMETA Audio JAES companion
(joaocolombari.github.io/jaes-aar): `index.html` (methods and results, numbered as the supplementary
material), `demo.html` + `demo.js` (A/B listening for every codec, rate and azimuth), `data.html` (CSV downloads),
`results.js` (sortable tables and the cue-fidelity explorer).

## Regenerating

1. Audio (on RTX-B, with the project venv): `python tools/export_site_audio.py <out dir>` reads the saved
   outputs of the level-corrected runs (mirror of `results/ieee_access_pe/`) and writes `audio/*.flac` and `audio_manifest.json`
   (2 utterances; dual-mono at 7 azimuths, one-way and joint coding at 0/45/90°; one gain per scene; the level-corrected runs, see tools/export_site_audio.py).
   The reverberant CEC2 scenes are not exported (no licence for redistributing their audio was found).
2. Data: copy the CSVs listed in `data.html` from `results/ieee_access_pe/rev31/`, `rev3/`, `dorian_quality/`
   and `c1_lateral_rev/` into `data/` (file name = `<folder>_<file>`).
3. Figures: `figures/*.pdf` are the figure PDFs of the article and supplement; the PNGs are rendered at 200 dpi.
4. `python -I tools/build_demo_cues.py . <supplement>/text/text_03.tex` writes `data/demo_cues.json` and
   `data/supp_S3-13_oneway.csv`; `python -I tools/build_index.py . <latex>/access.tex` writes `index.html`
   from `tools/index.tpl.html`, with Tables M1–M3 taken from the LaTeX source.

Preview locally with any static server, e.g. `python -m http.server 8765` (the demo fetches files, so `file://` does not work).

Published at https://brianlahr.github.io/dorian/ (GitHub Pages via Actions).
