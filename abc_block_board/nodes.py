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
            mline = []
            if k == 0 and meter != cur_meter:
                mline = [f"M:{meter}"]
                cur_meter = meter
            out += [f"V: {vid}"] + mline + [lane(v, n)]
            out += [f"V: {iid}"] + mline + [lane(i, n)]
    return "\n".join(out)


SRC = ["A", "B", "C", "D"]


def hf(h, key):
    m = re.search(rf"^{key}:\s*(.+)$", h or "", re.M)
    return m.group(1).strip() if m else ""


class ABCBlockBoard:
    """Several ABC sources -> one library -> one hand-arranged song with a single header."""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "header": ("STRING", {"multiline": True, "default": DEFAULT_HEADER}),
                "sections_json": ("STRING", {"multiline": True, "default": "[]"}),
                "library_json": ("STRING", {"multiline": True, "default": "[]"}),
                "source_hash": ("STRING", {"default": ""}),
                "bars_per_line": ("INT", {"default": 4, "min": 1, "max": 16}),
                "max_bars_per_section": ("INT", {"default": 16, "min": 1, "max": 64}),
                "header_source": ("INT", {"default": 1, "min": 1, "max": 4}),
                "initial_fill": (["all sources", "first source only", "empty"],),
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
              abc_a="", abc_b="", abc_c="", abc_d=""):
        def load(t):
            try:
                return json.loads(t) or []
            except Exception:
                return []

        song, lib = load(sections_json), load(library_json)
        inputs = dict(zip(SRC, [abc_a, abc_b, abc_c, abc_d]))
        old = (source_hash.split("|") + [""] * 4)[:4]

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

        if not changed and parsed and not lib:
            changed = list(parsed)

        ui = {}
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
            hs = SRC[max(1, min(4, header_source)) - 1]
            if (hs in changed and hs in parsed and parsed[hs][0]) or not header.strip():
                header = (parsed.get(hs) or next(iter(parsed.values()), ("", [])))[0] or header
            ui = {"abc_library": [json.dumps(lib)], "abc_song": [json.dumps(song)],
                  "abc_hash": ["|".join(hashes)], "abc_header": [header]}

        notes = []
        ref = {k: hf(header, k) for k in "KLQ"}
        for k, (ph, _) in parsed.items():
            diffs = []
            for key in "KLQ":
                v = hf(ph, key)
                if v and ref[key] and v != ref[key]:
                    diffs.append(f"{key}:{v} vs {ref[key]}" + (" (durations will be off)" if key == "L" else ""))
            if diffs:
                notes.append(f"Source {k} differs from the output header: " + ", ".join(diffs))
        ui["abc_notes"] = notes

        return {"ui": ui, "result": (build_abc(header, song, bars_per_line),)}


NODE_CLASS_MAPPINGS = {"ABCBlockBoard": ABCBlockBoard}
NODE_DISPLAY_NAME_MAPPINGS = {"ABCBlockBoard": "ABC Block Board"}