"""Build data/demo_cues.json (and data/supp_S3-13_oneway.csv) for demo.js from the site CSVs and the supplement.
Usage: python -I build_demo_cues.py <site dir> <supplement text_03.tex>"""
import csv, json, sys
D = sys.argv[1]
man = json.load(open(f"{D}/audio_manifest.json", encoding="utf-8"))
camp = {}
for r in csv.DictReader(open(f"{D}/data/rev31_campaign_by_azimuth.csv")):
    camp[(r["codec"], int(float(r["azimuth"])))] = r
jnd = {}
for r in csv.DictReader(open(f"{D}/data/rev31_jnd_cells.csv")):
    jnd[(r["family"], float(r["kbps"]), r["cue"])] = r
tabv = {r["scheme"]: r for r in csv.DictReader(open(f"{D}/data/rev3_joint_tabV.csv"))}
CAMP = {"dac24_24": "dac_24khz", "dac44_9": "dac_44khz"}
def fam(c):
    i = c["id"]
    if i.startswith("lc3plus"): return ("LC3plus", c["kbps"])
    if i in ("lc3le_48_32", "lc3le_48_64"): return ("LC3 48 kHz", c["kbps"])
    if i.startswith("lc3le"): return ("LC3 LE Audio", c["kbps"])
    if i.startswith("opus") and not i.endswith("w"): return ("Opus", c["kbps"])
    if i.startswith("g722"): return ("G.722", 64)
    if i.startswith("dac24"): return ("DAC 24 kHz", c["kbps"])
    if i.startswith("dac44"): return ("DAC 44.1 kHz", c["kbps"])
    if i.startswith("encodec"): return ("EnCodec", c["kbps"])
    if i.startswith("lyra"): return ("Lyra", c["kbps"])
    return None
TABV = {"ms_encodec_3": "ms-encodec_3-encodec_3", "pcue_encodec_3": "pcue-encodec_3",
        "pcue_dac_24khz_q4": "pcue-dac_24khz_q4", "ms_opus_6": "ms-opus_6-opus_6",
        "pcue_opus_9": "pcue-opus_9", "pcue_lc3plus_29": "pcue-lc3plus_29"}
f = lambda x: None if x in ("", None) else round(float(x), 4)
out = {}
for c in man["conditions"]:
    if c["id"] == "ref": continue
    e = {}
    code = CAMP.get(c["id"], c["id"])
    az = {}
    for a in man["azimuths"]:
        r = camp.get((code, a))
        if r: az[a] = {"ic": f(r["dcoh_1500_4000"]), "itd": f(r["abs_itd_low"]), "env": f(r["abs_itd_env"]),
                       "ratio": f(r["itd_env_ratio"]), "ild": f(r["abs_ild_bb"]), "ild48": f(r["abs_ild_4000_8000"])}
    if az: e["az"] = az
    fk = fam(c)
    if fk:
        cues = {}
        for cue in ("itd_fine_us", "itd_env_us", "ild_band_db", "coh_loss"):
            r = jnd.get((fk[0], float(fk[1]), cue))
            if r:
                cues[cue] = {"frac": {a: f(r[f"frac_{a}"]) for a in man["azimuths"]}, "worst": f(r["worst_frac"]),
                             "worst_az": int(float(r["worst_az"])), "pass": r["pass"] == "True", "boot": f(r["p_pass_boot"])}
        if cues: e["jnd"] = cues
    t = tabv.get(TABV.get(c["id"], ""))
    if t:
        e["scheme"] = {"ic": -f(t["coh_loss_mean"]), "env": f(t["env_mean_abs_us"]), "itd": f(t["fine_mean_abs_us"]),
                       "frac": {k: f(t[f"frac_{k}"]) for k in ("itd_fine_us", "itd_env_us", "ild_band_db", "coh_loss")}}
    out[c["id"]] = e
json.dump(out, open(f"{D}/data/demo_cues.json", "w"), separators=(",", ":"))
print(len(out), sum("jnd" in v for v in out.values()), sum("az" in v for v in out.values()), sum("scheme" in v for v in out.values()))

# One-way link: Table S3.13 (tab:oneway) of the supplement, parsed from its LaTeX source.
import re
tex = open(sys.argv[2], encoding="utf-8").read()
body = tex[tex.index(r"\label{tab:oneway}"):]
body = body[body.index(r"\midrule"):body.index(r"\bottomrule")]
ROW = {"LC3plus 64": "lc3plus_64", "LC3plus 32": "lc3plus_32", "LC3plus 24": "lc3plus_24", "LC3plus 16": "lc3plus_16",
       "DAC 24 kHz": "dac_24khz", "DAC 44.1 kHz": "dac_44khz", "EnCodec 12": "encodec_12", "EnCodec 6": "encodec_6",
       "EnCodec 3": "encodec_3", "Opus 24": "opus_24", r"Opus 24 (\texttt{audio})": "opus_24a", "Opus 12": "opus_12",
       r"Opus 12 (\texttt{audio})": "opus_12a", "G.722 64": "g722_64", "EnCodec 24": "encodec_24", "Lyra 6": "lyra_6"}
num = lambda s: None if s.strip() in ("--", "") else float(s.replace("$", "").strip())
rows = []
for line in body.splitlines():
    if "&" not in line: continue
    f = [x.strip() for x in line.rstrip("\\ ").split("&")]
    cid = ROW[f[0]]
    v = [num(x) for x in f[1:16]]
    rows.append((f[0].replace(r"\texttt{audio}", "audio"), cid, v))
    names = ("ic", "ratio", "ild48", "itd", "lat")
    for side, k in (("L", 1), ("R", 2)):
        e = out.setdefault(f"asym{side}_{cid}", {})
        e["oneway"] = {n: v[3 * i + k] for i, n in enumerate(names)}
        e["both"] = {n: v[3 * i] for i, n in enumerate(names)}
assert len(rows) == 16, len(rows)
with open(f"{D}/data/supp_S3-13_oneway.csv", "w", newline="") as fh:
    w = csv.writer(fh)
    w.writerow(["codec", "id"] + [f"{m}_{s}" for m in ("dIC_1500_4000", "env_ratio", "abs_ild_4000_8000_db", "abs_itd_low_us", "lat_env_deg") for s in ("both", "ipsi", "contra")])
    for name, cid, v in rows: w.writerow([name, cid] + ["" if x is None else x for x in v])
json.dump(out, open(f"{D}/data/demo_cues.json", "w"), separators=(",", ":"))
print("oneway rows", len(rows))
