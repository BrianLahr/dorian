"""Export the listening examples of the DORIAN site (run on RTX-B, scratch copy).

Saved outputs at grid offset 0 of the main campaign, the DAC rate ladder, the one-way link and the
joint-coding runs, written as 16-bit FLAC at the codec's sampling rate. All conditions of a scene
share one gain (level-faithful A/B), after a level alignment per sampling rate: the campaign set
the speech level before an HRIR convolution done at the codec rate without rescaling the resampled
HRIR, so a codec at fs had ear signals 20*log10(fs/48k) dB below the 48 kHz scenes (24 kHz: -6 dB,
16 kHz: -9.5 dB). Each coded signal is multiplied by rms(scene at 48 kHz) / rms(scene at its fs),
both scenes rebuilt with the campaign code, so it plays at the level of the 48 kHz reference and keeps
only the level change the codec itself made. Main campaign: 2 utterances x 7 azimuths; one-way and joint:
2 utterances x 3 azimuths. The reverberant CEC2 scenes are not exported (no data licence stated).
"""
from __future__ import annotations
import json, sys
from pathlib import Path
import numpy as np
import soundfile as sf

ROOT = Path(r"D:\brian\Python\paper-ieee-access-2027\results\ieee_access_pe")
OUT = Path(sys.argv[1])
UTTS = (0, 11)
AZ_ALL = (0, 15, 30, 45, 60, 75, 90)
AZ_SUB = (0, 45, 90)
TARGET_PEAK, MAX_GAIN_DB = 0.7, 18.0
PAPER = ROOT.parents[1]
MANIFEST = PAPER / "results" / "ieee_access_pilot_v2" / "manifest.json"
EARS, SOFA, LEVEL_DBFS, SECONDS = Path(r"F:\EARS"), Path(r"F:\MMHR-HRIR\KEMAR_s.sofa"), -26.0, 4.0

C = []  # id, label, family, kbps, group, rel, note, azimuths, cue_id
def add(cid, label, family, kbps, group, rel, note="", az=AZ_ALL, cue=None):
    C.append(dict(id=cid, label=label, family=family, kbps=kbps, group=group, rel=rel, note=note,
                  az=az, cue=cue))

DM = "Dual-mono"
add("ref", "Reference (uncoded)", "Reference", None, "Reference", "campaign_identity_48k/audio_identity_48k.npz")
for r in (16, 24, 32, 64):
    add(f"lc3plus_{r}", f"LC3plus {r} kbit/s", "LC3plus", r, DM, f"campaign_lc3plus_{r}/audio_lc3plus_{r}.npz", cue=f"lc3plus_{r}")
for cfg, r, fs in (("16_2", 32, 16), ("24_2", 48, 24), ("48_2", 80, 48)):
    add(f"lc3le_{cfg}", f"LC3 {r} kbit/s ({cfg}, {fs} kHz)", "LC3 (LE Audio)", r, DM,
        f"campaign_lc3le_{cfg}/audio_lc3le_{cfg}.npz", cue=f"lc3le_{cfg}")
for r in (32, 64):
    add(f"lc3le_48_{r}", f"LC3 {r} kbit/s at 48 kHz (control)", "LC3 at 48 kHz", r, DM,
        f"campaign_lc3le_48_{r}/audio_lc3le_48_{r}.npz", cue=f"lc3le_48_{r}")
for r in (6, 12, 24, 32):
    add(f"opus_{r}", f"Opus {r} kbit/s", "Opus", r, DM, f"campaign_opus_{r}/audio_opus_{r}.npz", cue=f"opus_{r}")
for r in (24, 32):
    add(f"opus_{r}w", f"Opus {r} kbit/s, band capped at 8 kHz", "Opus, 8 kHz band", r, DM,
        f"campaign_opus_{r}w/audio_opus_{r}w.npz", cue=f"opus_{r}w")
add("g722_64", "G.722 64 kbit/s", "G.722", 64, DM, "campaign_g722_64/audio_g722_64.npz", cue="g722_64")
for q, r in ((4, 3), (8, 6), (16, 12)):
    add(f"dac24_{r}", f"DAC 24 kHz {r} kbit/s", "DAC 24 kHz", r, DM, f"dacrate_dac_24khz_q{q}/audio_dac_24khz_q{q}.npz")
add("dac24_24", "DAC 24 kHz 24 kbit/s", "DAC 24 kHz", 24, DM, "campaign_dac_24khz/audio_dac_24khz.npz", cue="dac_24khz")
for q, r in ((3, 2.58), (6, 5.17)):
    add(f"dac44_{q}", f"DAC 44.1 kHz {r} kbit/s", "DAC 44.1 kHz", r, DM, f"dacrate_dac_44khz_q{q}/audio_dac_44khz_q{q}.npz")
add("dac44_9", "DAC 44.1 kHz 7.75 kbit/s", "DAC 44.1 kHz", 7.75, DM, "campaign_dac_44khz/audio_dac_44khz.npz", cue="dac_44khz")
for r in (3, 6, 12, 24):
    add(f"encodec_{r}", f"EnCodec {r} kbit/s", "EnCodec", r, DM, f"campaign_encodec_{r}/audio_encodec_{r}.npz", cue=f"encodec_{r}")
for r in ("3.2", "6", "9.2"):
    add(f"lyra_{r}", f"Lyra {r} kbit/s", "Lyra", float(r), DM, f"campaign_lyra_{r}/audio_lyra_{r}.npz", cue=f"lyra_{r}")

OW = "One-way link"
ow = [("lc3plus_16", "LC3plus 16", "j6_joint_asym_cpu", "lc3plus_16"),
      ("lc3plus_24", "LC3plus 24", "j6_joint_asym_rev", "lc3plus_24"),
      ("lc3plus_32", "LC3plus 32", "j6_joint_asym_cpu", "lc3plus_32"),
      ("lc3plus_64", "LC3plus 64", "j6_joint_asym_cpu", "lc3plus_64"),
      ("opus_12", "Opus 12, voip", "j6_joint_asym_rev", "opus_12"),
      ("opus_24", "Opus 24, voip", "j6_joint_asym_rev", "opus_24"),
      ("opus_12a", "Opus 12, audio", "j6_joint_asym_opusa", "opus_12a"),
      ("opus_24a", "Opus 24, audio", "j6_joint_asym_opusa", "opus_24a"),
      ("g722_64", "G.722 64", "j6_joint_asym_rev", "g722_64"),
      ("lyra_6", "Lyra 6", "j6_joint_asym_rev", "lyra_6"),
      ("encodec_3", "EnCodec 3", "j6_joint_asym_gpu", "encodec_3"),
      ("encodec_6", "EnCodec 6", "j6_joint_asym_gpu", "encodec_6"),
      ("encodec_12", "EnCodec 12", "j6_joint_asym_gpu", "encodec_12"),
      ("encodec_24", "EnCodec 24", "j6_joint_asym_rev_gpu", "encodec_24"),
      ("dac_24khz", "DAC 24 kHz 24", "j6_joint_asym_gpu", "dac_24khz"),
      ("dac_44khz", "DAC 44.1 kHz 7.75", "j6_joint_asym_gpu", "dac_44khz")]
for cid, lab, d, tag in ow:
    for side, word in (("L", "ipsilateral (left) ear coded"), ("R", "contralateral (right) ear coded")):
        add(f"asym{side}_{cid}", f"{lab}, {word.split(' ')[0]} ear only", lab, None, OW,
            f"{d}/audio_asym{side}-{tag}.npz", note=word, az=AZ_SUB)

JC = "Joint coding"
jc = [("ms_encodec_3", "Mid/side, EnCodec 3 + 3", "j6_joint_enc/audio_ms-encodec_3-encodec_3.npz", "6 kbit/s in total"),
      ("pcue_encodec_3", "Parametric cues, EnCodec 3 + 2.75", "j6_joint_fix_enc/audio_pcue-encodec_3.npz", "about 6 kbit/s in total"),
      ("pcue_dac_24khz_q4", "Parametric cues, DAC 24 kHz 3 + 2.75", "j6_joint_fix_dac24/audio_pcue-dac_24khz_q4.npz", "about 6 kbit/s in total"),
      ("ms_opus_6", "Mid/side, Opus 6 + 6", "j6_joint_rev/audio_ms-opus_6-opus_6.npz", "12 kbit/s in total"),
      ("pcue_opus_9", "Parametric cues, Opus 9 + 2.75", "j6_joint_rev/audio_pcue-opus_9.npz", "about 12 kbit/s in total"),
      ("ms_lyra_6", "Mid/side, Lyra 6 + 6", "j6_joint_rev/audio_ms-lyra_6-lyra_6.npz", "12 kbit/s in total"),
      ("pcue_lyra_9.2", "Parametric cues, Lyra 9.2 + 2.75", "j6_joint_rev/audio_pcue-lyra_9.2.npz", "about 12 kbit/s in total"),
      ("pcue_lc3plus_29", "Parametric cues, LC3plus 29 + 2.75", "j6_joint_fix_lc3/audio_pcue-lc3plus_29.npz", "about 32 kbit/s in total")]
for cid, lab, rel, note in jc:
    add(cid, lab, lab.split(",")[0], None, JC, rel, note=note, az=AZ_SUB)


def pick(z, u, az):
    exact = f"u{u}_az{az}_out"
    if exact in z.files:
        return exact
    keys = [k for k in z.files if k.startswith(f"u{u}_az{az}_") and k.endswith("_out")]
    if len(keys) != 1:
        raise KeyError(f"{exact}: {keys[:5]}")
    return keys[0]


def fs_of(p: Path) -> int:
    meta = json.loads((p.parent / "run_meta.json").read_text(encoding="utf-8"))
    tag = p.stem.removeprefix("audio_")
    if "codecs" in meta and tag in meta["codecs"]:
        return int(meta["codecs"][tag]["fs"])
    for spec, info in meta.get("schemes", {}).items():
        if spec.replace(":", "-").replace("+", "-") == tag:
            return int(info["fs"])
    raise KeyError(f"fs of {p}: {list(meta.get('codecs', meta.get('schemes', {})))[:8]}")


def level_fix(fs_set):
    """{(fs, u, az): gain} bringing the scene at fs to the level of the same scene at 48 kHz."""
    sys.path.insert(0, str(PAPER / "scripts"))
    from codec_pilot_v2 import load_scenes, resample
    from codec_mechanism_pe import hrir_scene, dbfs
    man = json.loads(MANIFEST.read_text(encoding="utf-8"))
    sigs, hr, fs_h = load_scenes(man, EARS, SOFA)
    rms = lambda x: float(np.sqrt(np.mean(x ** 2)))
    def scene(fs, u, az):
        mono = resample(sigs[u], man["utterances"][u]["fs"], fs)[: int(SECONDS * fs)]
        return hrir_scene(mono, resample(hr[az], fs_h, fs, axis=-1), dbfs(LEVEL_DBFS))
    fix = {}
    for u in UTTS:
        for az in AZ_ALL:
            r48 = rms(scene(48000, u, az))
            for fs in fs_set:
                fix[(fs, u, az)] = 1.0 if fs == 48000 else r48 / rms(scene(fs, u, az))
    return fix


def main():
    adir = OUT / "audio"; adir.mkdir(parents=True, exist_ok=True)
    data, fsd = {}, {}
    for c in C:
        p = ROOT / c["rel"]
        z = np.load(p); fs = fs_of(p); fsd[c["id"]] = fs
        azs = AZ_ALL if c["id"] == "ref" else c["az"]
        for u in UTTS:
            for az in azs:
                y = z[pick(z, u, az)].astype(np.float64)
                data[(c["id"], u, az)] = y[:, : int(4.0 * fs)]
        print(c["id"], fs, flush=True)
    fix = level_fix(set(fsd.values()))
    for (i, u, az), y in data.items():
        data[(i, u, az)] = y * fix[(fsd[i], u, az)]
    for (fs, u, az), g in sorted(fix.items()):
        if az == 45: print(f"level fix fs={fs} u={u} az=45: {20 * np.log10(g):+.2f} dB")
    files = {}
    for u in UTTS:
        for az in AZ_ALL:
            ids = [c["id"] for c in C if az in (AZ_ALL if c["id"] == "ref" else c["az"])]
            peak = max(np.max(np.abs(data[(i, u, az)])) for i in ids)
            g = min(TARGET_PEAK / peak, 10 ** (MAX_GAIN_DB / 20))
            for i in ids:
                name = f"u{u}_az{az}_{i}.flac"
                sf.write(adir / name, (g * data[(i, u, az)]).T, fsd[i], subtype="PCM_16")
                files[f"u{u}_az{az}_{i}"] = {"src": f"audio/{name}", "fs": fsd[i]}
    man = {"utterances": [{"id": 0, "label": "Talker 1"}, {"id": 11, "label": "Talker 2"}],
           "azimuths": list(AZ_ALL),
           "conditions": [{k: c[k] for k in ("id", "label", "family", "kbps", "group", "note", "cue")}
                          | {"fs": fsd[c["id"]], "azimuths": list(AZ_ALL if c["id"] == "ref" else c["az"])} for c in C],
           "files": files}
    (OUT / "audio_manifest.json").write_text(json.dumps(man, indent=1), encoding="utf-8")
    print("files", len(files))


if __name__ == "__main__":
    main()
