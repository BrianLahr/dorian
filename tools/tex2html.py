import re, html
UNITS = {r"\micro\second": "µs", r"\milli\second": "ms", r"\kilo\hertz": "kHz", r"\hertz": "Hz", r"\degree": "°",
         r"\decibel": "dB", "dB": "dB", "dBFS": "dBFS", r"\second": "s"}
def unit(u): return UNITS.get(u.strip(), u.strip())
def conv(s):
    s = s.strip()
    s = re.sub(r"\\SIrange\{([^}]*)\}\{([^}]*)\}\{([^}]*)\}", lambda m: f"{m[1]}–{m[2]} {unit(m[3])}", s)
    s = re.sub(r"\\SI\{([^}]*)\}\{([^}]*)\}", lambda m: f"{m[1]}{'' if unit(m[2])=='°' else ' '}{unit(m[2])}", s)
    s = re.sub(r"\\si\{([^}]*)\}", lambda m: unit(m[1]), s)
    s = re.sub(r"\\texttt\{([^}]*)\}", r"<code>\1</code>", s)
    s = re.sub(r"\\emph\{([^}]*)\}", r"<em>\1</em>", s)
    s = re.sub(r"\\(raggedright|tabularnewline|centering|footnotesize|small)\b", "", s)
    rep = [(r"\Vgrid", "V<sub>grid</sub>"), (r"\le", "≤"), (r"\ge", "≥"), (r"\tau", "τ"), (r"\times", "×"), (r"\theta", "θ"),
           (r"^\dagger", "<sup>†</sup>"), (r"^\ddagger", "<sup>‡</sup>"), (r"^\S", "<sup>§</sup>"), (r"^\circ", "°"),
           (r"\gamma", "γ"), (r"\,", " "), (r"\%", "%"), (r"\_", "_"), ("~", " "), ("--", "–"), (r"\ ", " "), (r"\pm", "±")]
    s = s.replace("$|$", "|").replace("$<$", "&lt;").replace("$>$", "&gt;")
    s = re.sub(r"\$([^$]*)\$", lambda m: m[1].replace("-", "−").replace("<", "&lt;"), s)
    for a, b in rep: s = s.replace(a, b)
    s = re.sub(r"\\[a-zA-Z]+\{([^}]*)\}", r"\1", s)
    s = s.replace("{", "").replace("}", "").replace("\\", "")
    return re.sub(r"\s+", " ", s).strip()
def table_rows(tex, label, start=r"\midrule", end=r"\bottomrule"):
    body = tex[tex.index(r"\label{" + label + "}"):]
    seg = body[body.index(start):body.index(end)]
    rows, cur = [], ""
    for line in seg.split("\n"):
        line = re.sub(r"(?<!\\)%.*", "", line)
        if line.strip() in (r"\midrule", r"\addlinespace", ""): 
            if line.strip() == r"\midrule" and rows: rows.append(None)
            continue
        cur += " " + line.strip()
        if cur.rstrip().endswith(r"\\") or cur.rstrip().endswith(r"\tabularnewline"):
            cur = re.sub(r"(\\\\|\\tabularnewline)\s*$", "", cur.strip())
            rows.append([conv(c) for c in cur.split("&")]); cur = ""
    return rows
