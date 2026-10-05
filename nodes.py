import json, re, hashlib, uuid

DEFAULT_HEADER = (
    "X:1\nT:\nM:4/4\nL:1/32\nQ:1/4=123\n"
    'V: Vocal clef=treble name="Vocal Melody" snm="Vocal"\n'
    'V: Ins clef=treble name="Ins Melody" snm="Inst."\n'
    "K:Am"
)


def bars_of(text):
    """'a|b|c|' -> ['a','b','c']"""
    return [b.strip() for b in (text or "").replace("\n", "").split("|") if b.strip()]


def join_bars(bars):
    return ("|".join(bars) + "|") if bars else ""


def header_info(header):
    ids = re.findall(r"^V:\s*(\S+)", header, re.M)
    m = re.search(r"^M:\s*(\S+)", header, re.M)
    return (ids[0] if ids else "Vocal",
            ids[1] if len(ids) > 1 else "Ins",
            m.group(1) if m else "4/4")


def hf(h, key):
    m = re.search(rf"^{key}:\s*(.+)$", h or "", re.M)
    return m.group(1).strip() if m else ""


def norm_bpm(x):
    try:
        v = float(str(x).strip())
    except Exception:
        return ""
    return str(int(round(v))) if v > 0 else ""


def tempo_info(header):
    """('1/4', '123') from 'Q:1/4=123' (or a bare 'Q:123'). Falls back to 1/4=120."""
    q = hf(header, "Q")
    m = re.match(r'(?:"[^"]*"\s*)?(\d+/\d+)\s*=\s*(\d+(?:\.\d+)?)', q)
    if m:
        return m.group(1), norm_bpm(m.group(2)) or "120"
    m = re.match(r'(?:"[^"]*"\s*)?(\d+(?:\.\d+)?)\s*$', q)
    if m:
        return "1/4", norm_bpm(m.group(1)) or "120"
    return "1/4", "120"


def bar_count(text):
    """Number of bars; a token like Z4 is a rest lasting 4 bars."""
    n = 0
    for b in bars_of(text):
        m = re.fullmatch(r"Z(\d*)", b)
        n += int(m.group(1) or 1) if m else 1
    return n


def meter_frac(m):
    m = (m or "").strip()
    if m == "C":
        return 4, 4
    if m == "C|":
        return 2, 2
    x = re.search(r"(\d+)\s*/\s*(\d+)", m)
    return (int(x.group(1)), int(x.group(2))) if x else (4, 4)


def fit_bpm(header, sections, target):
    """Song tempo that makes the song last `target` seconds; blocks with their own tempo stay as they are."""
    unit, _ = tempo_info(header)
    un, ud = (int(x) for x in unit.split("/"))
    hm = header_info(header)[2]
    g = o = 0.0
    for s in sections:
        n, d = meter_frac(s.get("meter") or hm)
        bars = max(bar_count(s.get("vocal")), bar_count(s.get("ins")))
        base = bars * (n / d) / (un / ud) * 60
        own = norm_bpm(s.get("bpm") or "")
        if own:
            o += base / float(own)
        else:
            g += base
    if g <= 0 or target - o <= 0:
        return None
    return g / (target - o)


def set_header_bpm(header, bpm):
    unit, _ = tempo_info(header)
    line = f"Q:{unit}={bpm}"
    if re.search(r"^Q:.*$", header, re.M):
        return re.sub(r"^Q:.*$", line, header, count=1, flags=re.M)
    return re.sub(r"^K:", line + "\nK:", header, count=1, flags=re.M)


def new_id():
    return uuid.uuid4().hex[:6]


# ---------- ABC text  ->  sections ----------
def parse_abc(abc, max_bars):
    lines = abc.strip().splitlines()
    k = next((i for i, l in enumerate(lines) if l.strip().startswith("K:")), -1)
    header = "\n".join(lines[: k + 1]) if k >= 0 else ""
    body = lines[k + 1:]
    vocal_id, ins_id, header_meter = header_info(header)

    def new(name, meter):
        return {"id": new_id(), "name": name, "vocal": [], "ins": [], "meter": meter}

    secs, cur, voice = [], None, "vocal"
    for ln in body:
        s = ln.strip()
        if not s:
            continue
        if s.startswith("%"):
            cur = new(s.lstrip("% ").strip() or "section", cur["meter"] if cur else header_meter)
            secs.append(cur)
            continue
        if cur is None:
            cur = new("music", header_meter)
            secs.append(cur)
        m = re.match(r"^V:\s*(\S+)", s)
        if m:
            voice = "ins" if m.group(1) == ins_id else "vocal"
            continue
        m = re.match(r"^M:\s*(\S+)", s)
        if m:
            if m.group(1) != cur["meter"]:
                if cur["vocal"] or cur["ins"]:
                    # meter changes mid-section: start a new block from here
                    cur = new(f'{cur["name"]} ({m.group(1)})', m.group(1))
                    secs.append(cur)
                else:
                    cur["meter"] = m.group(1)
            continue
        if re.match(r"^[A-Za-z]:", s):
            continue
        cur[voice].extend(bars_of(s))

    out = []
    for sec in secs:
        if sec["ins"] and all(re.fullmatch(r"Z\d*", b) for b in sec["ins"]):
            sec["ins"] = []
        n = max(len(sec["vocal"]), len(sec["ins"]))
        if n == 0:
            continue
        for k0 in range(0, n, max_bars):
            out.append({
                "id": new_id(),
                "name": sec["name"] if k0 == 0 else f'{sec["name"]} {k0 // max_bars + 1}',
                "vocal": join_bars(sec["vocal"][k0:k0 + max_bars]),
                "ins": join_bars(sec["ins"][k0:k0 + max_bars]),
                "meter": sec["meter"],
            })
    return header, out


# ---------- sections  ->  ABC text ----------
def build_abc(header, sections, per_line):
    vid, iid, cur_meter = header_info(header)
    unit, base_bpm = tempo_info(header)
    cur_bpm = base_bpm
    out = [header.strip()]

    def lane(bars, n):
        if not bars:
            return f"Z{n}|"
        if len(bars) < n:
            bars = bars + [f"Z{n - len(bars)}"]
        return join_bars(bars)

    for s in sections:
        out.append("% " + s.get("name", "section"))
        vb, ib = bars_of(s.get("vocal")), bars_of(s.get("ins"))
        total = max(len(vb), len(ib), 1)
        meter = (s.get("meter") or "").strip() or cur_meter
        for k in range(0, total, per_line):
            v, i = vb[k:k + per_line], ib[k:k + per_line]
            n = max(len(v), len(i), 1)
            mline, qline = [], []
            if k == 0 and meter != cur_meter:
                mline = [f"M:{meter}"]
                cur_meter = meter
            if k == 0:
                bpm = norm_bpm(s.get("bpm") or "") or base_bpm
                if bpm != cur_bpm:                       # per-block tempo: only written when it changes
                    qline = [f"Q:{unit}={bpm}"]
                    cur_bpm = bpm
            out += [f"V: {vid}"] + mline + qline + [lane(v, n)]
            out += [f"V: {iid}"] + mline + [lane(i, n)]
    return "\n".join(out)


SRC = ["A", "B", "C", "D"]





class ABCBlockBoard:
    """Several ABC sources -> one library (one shelf per input) -> one hand-arranged song."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "header": ("STRING", {"multiline": True, "default": DEFAULT_HEADER,
                           "tooltip": "Key, tempo, meter and voice setup for the exported song. "
                                      "If it is blank or has no K: line, the default is restored on the next run."}),
                "sections_json": ("STRING", {"multiline": True, "default": "[]"}),
                "library_json": ("STRING", {"multiline": True, "default": "[]"}),
                "source_hash": ("STRING", {"default": ""}),
                "bars_per_line": ("INT", {"default": 4, "min": 1, "max": 16,
                                "tooltip": "Only changes how the exported text is wrapped. The music is identical either way."}),
                "max_bars_per_section": ("INT", {"default": 16, "min": 1, "max": 64,
                                "tooltip": "Import only: long stretches are chopped into blocks of this many bars. "
                                           "Applies when a source loads or is re-imported, not to blocks that already exist."}),
                "header_source": ("INT", {"default": 1, "min": 1, "max": 4,
                                "tooltip": "Which input (1=A ... 4=D) supplies the header. Changing this copies that "
                                           "input's header into the header box on the next run."}),
                "initial_fill": (["all sources", "first source only", "empty"],
                                {"tooltip": "What the song starts with when it is empty and inputs load."}),
                "shelf_names": ("STRING", {"default": "{}"}),
                "auto_tempo": ("BOOLEAN", {"default": False,
                               "tooltip": "When on, the exported song tempo is worked out so the song lasts target_seconds. "
                                          "Your header text is not changed; turn it off and the header tempo applies again."}),
                "target_seconds": ("FLOAT", {"default": 0.0, "min": 0.0, "max": 3600.0, "step": 0.1,
                                  "tooltip": "Optional. Type a number or wire a Primitive here. The board shows how your "
                                             "song's length compares; 0 = no target. Nothing changes automatically."}),
            },
            "optional": {
                "abc_a": ("STRING", {"forceInput": True}),
                "abc_b": ("STRING", {"forceInput": True}),
                "abc_c": ("STRING", {"forceInput": True}),
                "abc_d": ("STRING", {"forceInput": True}),
            },
        }

    RETURN_TYPES = ("STRING",)
    FUNCTION = "build"
    CATEGORY = "music"

    def build(self, header, sections_json, library_json, source_hash, bars_per_line,
              max_bars_per_section, header_source, initial_fill="all sources",
              shelf_names="{}", target_seconds=0.0, auto_tempo=False, abc_a="", abc_b="", abc_c="", abc_d=""):
        def load(t):
            try:
                return json.loads(t) or []
            except Exception:
                return []

        ui, notes = {}, []

        # never export without a usable header
        if not header.strip() or not re.search(r"^K:", header, re.M):
            header = DEFAULT_HEADER
            ui["abc_header"] = [header]
            notes.append("The header was blank or had no K: line, so the default header was restored.")

        song, lib = load(sections_json), load(library_json)
        inputs = dict(zip(SRC, [abc_a, abc_b, abc_c, abc_d]))
        hs_idx = max(1, min(4, int(header_source)))
        hs = SRC[hs_idx - 1]
        old = (source_hash.split("|") + [""] * 5)[:5]

        hashes, parsed, changed = [], {}, []
        for i, k in enumerate(SRC):
            txt = inputs[k]
            if txt and txt.strip():
                h = hashlib.md5(txt.encode()).hexdigest()
                parsed[k] = parse_abc(txt, max_bars_per_section)
                if h != old[i]:
                    changed.append(k)
            else:
                h = ""
                if old[i]:
                    changed.append(k)       # source was unplugged
            hashes.append(h)

        header_switch = old[4] != "" and old[4] != str(hs_idx)
        if not changed and parsed and not lib:
            changed = list(parsed)

        if changed:
            lib = [s for s in lib if s.get("src") not in changed]
            for k in changed:
                if k in parsed:
                    for s in parsed[k][1]:
                        s["src"] = k
                        lib.append(s)
            lib.sort(key=lambda s: s.get("src", ""))
            if not song and parsed and initial_fill != "empty":
                keep = list(parsed) if initial_fill == "all sources" else [next(iter(parsed))]
                song = [dict(s, id=new_id()) for s in lib if s.get("src") in keep]
            if hs in changed and hs in parsed and parsed[hs][0]:
                header = parsed[hs][0]
                ui["abc_header"] = [header]
            ui.update(abc_library=[json.dumps(lib)], abc_song=[json.dumps(song)])
        elif header_switch:
            if hs in parsed and parsed[hs][0]:
                header = parsed[hs][0]
                ui["abc_header"] = [header]
            else:
                notes.append(f"header_source is {hs_idx}, but input {hs} is not connected, so the header was left alone.")

        if changed or header_switch or old[4] == "":
            ui["abc_hash"] = ["|".join(hashes + [str(hs_idx)])]

        header_out = header
        if auto_tempo and target_seconds and target_seconds > 0 and song:
            fb = fit_bpm(header, song, float(target_seconds))
            if fb is None:
                notes.append("AUTO tempo could not fit: every block has its own tempo, or those blocks already fill the target.")
            else:
                bpm = max(20, min(400, int(round(fb))))
                if bpm != int(round(fb)):
                    notes.append(f"AUTO tempo wanted {int(round(fb))} BPM and was limited to {bpm}. Add or remove blocks.")
                header_out = set_header_bpm(header, bpm)
        ref = {k: hf(header_out, k) for k in "KLQ"}
        for k, (ph, _) in parsed.items():
            diffs = []
            for key in "KLQ":
                v = hf(ph, key)
                if v and ref[key] and v != ref[key]:
                    diffs.append(f"{key}:{v} vs {ref[key]}" + (" (durations will be off)" if key == "L" else ""))
            if diffs:
                notes.append(f"Source {k} differs from the output header: " + ", ".join(diffs))
        ui["abc_notes"] = notes

        return {"ui": ui, "result": (build_abc(header_out, song, bars_per_line),)}


NODE_CLASS_MAPPINGS = {"ABCBlockBoard": ABCBlockBoard}
NODE_DISPLAY_NAME_MAPPINGS = {"ABCBlockBoard": "ABC Block Board"}