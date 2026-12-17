# DORIAN supplementary site

Static site (no build step) with the visual identity of the GMETA Audio JAES companion
(joaocolombari.github.io/jaes-aar): `index.html` (methods and results), `demo.html`
(A/B listening), `data.html` (CSV downloads).

Regenerate the assets on RTX-B, then copy `audio/`, `figures/`, `data/` and `audio_manifest.json` here:

    python scripts/dorian_site_export.py --out <dir> --latex-dir <dir with scripts/fig_itd_azimuth.py and data/>

The `campaign_summary__*.csv` files come from `results/ieee_access_pe/campaign_summary/`.

Preview locally with any static server, e.g. `python -m http.server 8765 --directory site`
(the demo fetches files, so `file://` does not work).

Published at https://brianlahr.github.io/dorian/ (GitHub Pages, branch main, root). Source of truth: `site/` in the private code repository.
