import { app } from "../../scripts/app.js";

const KINDS = [["pre", "#d98cb3"], ["chorus", "#e0a64a"], ["verse", "#5aa0d8"],
               ["bridge", "#9a86e0"], ["intro", "#5bbf9a"], ["outro", "#5bbf9a"]];
const kindColor = (n) => {
  n = (n || "").toLowerCase();
  for (const [k, c] of KINDS) if (n.includes(k)) return c;
  return "#8a929c";
};
const SRC_COL = { A: "#4db6ac", B: "#ff8a65", C: "#ba68c8", D: "#90a4ae" };
const DEFAULT_HEADER =
  'X:1\nT:\nM:4/4\nL:1/32\nQ:1/4=123\n' +
  'V: Vocal clef=treble name="Vocal Melody" snm="Vocal"\n' +
  'V: Ins clef=treble name="Ins Melody" snm="Inst."\nK:Am';

const CSS = `
.abcb{position:relative;display:flex;flex-direction:column;gap:6px;width:100%;font:12px sans-serif;color:#ddd}
.abcb button{padding:3px 10px;background:#3a3f47;color:#eee;border:1px solid #555;border-radius:4px;cursor:pointer}
.abcb button:hover{background:#4a505a}
.abcb select{background:#14171b;color:#eee;border:1px solid #444;border-radius:4px;padding:3px;min-width:0;flex:1}
.abcb-bar{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.abcb-h{font-weight:bold;opacity:.8;margin-top:2px;display:flex;justify-content:space-between}
.abcb-h span{font-weight:normal;opacity:.6}
.abcb-board{position:relative;display:flex;flex-wrap:wrap;gap:8px;padding:8px;min-height:110px;
  background:#1d2026;border-radius:6px;touch-action:none;align-content:flex-start}
.abcb-lib{max-height:230px;overflow-y:auto;background:#181b20;min-height:70px}
.abcb-sec{width:168px;padding:6px 8px 8px;background:#2b2f36;border-radius:6px;border:2px solid transparent;
  border-left-width:5px;cursor:grab;user-select:none;box-sizing:border-box}
.abcb-sec.cmp{width:128px;padding:4px 6px 6px}
.abcb-sec.sel{border-color:#f0c060}
.abcb-sec.ghost{cursor:grabbing;box-shadow:0 8px 20px rgba(0,0,0,.6);transform:rotate(1.5deg);opacity:.95}
.abcb-sec.ph{background:transparent;border:2px dashed #f0c060;border-left-width:2px}
.abcb-sec .t{font-weight:bold;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.abcb-sec .b{display:inline-block;min-width:14px;text-align:center;border-radius:3px;color:#111;font-size:10px;margin-right:5px;padding:0 3px}
.abcb-sec .m{display:flex;justify-content:space-between;opacity:.7;margin-bottom:3px}
.abcb-sec .w{color:#f0b040;opacity:1}
.abcb-sec .e{color:#8ab4f8;opacity:1}
.abcb-tabs{display:flex;gap:4px;flex-wrap:wrap}
.abcb-sec .m span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.abcb-tab.on{background:#5a6a80 !important;border-color:#8ab4f8 !important}
.abcb-grp{flex-basis:100%;font-weight:bold;opacity:.75;cursor:pointer;user-select:none;padding:2px 0}
.abcb-sec svg{display:block;margin-top:3px}
.abcb input,.abcb textarea{background:#14171b;color:#eee;border:1px solid #444;border-radius:4px;padding:4px;
  box-sizing:border-box;font:12px monospace}
.abcb textarea{width:100%;min-height:54px;resize:vertical}
.abcb-row{display:flex;gap:6px}
.abcb-lab{opacity:.6;margin-top:2px}
.abcb-warn{color:#f0b040;white-space:pre-wrap}
`;

// ---------- ABC reading (display only; Python builds the real output) ----------
const barsOf = (t) => (t || "").replace(/\n/g, "").split("|").map((b) => b.trim()).filter(Boolean);

const pitchOf = (l, mod) => {
  let p = "CDEFGAB".indexOf(l.toUpperCase());
  if (l === l.toLowerCase()) p += 7;
  for (const c of mod) p += c === "'" ? 7 : -7;
  return p;
};

function tokenize(bar, U) {
  const s = bar.replace(/"[^"]*"/g, "").replace(/![^!]*!/g, "").replace(/[\^_=]/g, "");
  const re = /([A-Ga-gzZ])([',]*)(\d*)/g;
  let m, pos = 0;
  const t = [];
  while ((m = re.exec(s))) {
    const rest = m[1] === "z" || m[1] === "Z";
    const d = m[1] === "Z" ? (m[3] ? +m[3] : 1) * U : m[3] ? +m[3] : 1;
    t.push({ rest, p: rest ? null : pitchOf(m[1], m[2]), start: pos, d });
    pos += d;
  }
  return { t, total: pos };
}

const unitsPerBar = (meter, L) => {
  const m = /(\d+)\s*\/\s*(\d+)/.exec(meter || "");
  return m ? (+m[1] * L) / +m[2] : 32;
};

const meterFrac = (m) => {
  m = (m || "").trim();
  if (m === "C") return [4, 4];
  if (m === "C|") return [2, 2];
  const x = /(\d+)\s*\/\s*(\d+)/.exec(m);
  return x ? [+x[1], +x[2]] : [4, 4];
};
const parseQ = (h) => {
  let m = /^Q:\s*(?:"[^"]*"\s*)?(\d+)\s*\/\s*(\d+)\s*=\s*(\d+(?:\.\d+)?)/m.exec(h);
  if (m) return { n: +m[1], d: +m[2], bpm: +m[3] };
  m = /^Q:\s*(?:"[^"]*"\s*)?(\d+(?:\.\d+)?)\s*$/m.exec(h);
  if (m) return { n: 1, d: 4, bpm: +m[1] };
  return { n: 1, d: 4, bpm: 120 };
};
// a bar token like Z4 is a rest lasting 4 bars
const barCount = (txt) => barsOf(txt).reduce((n, b) => {
  const m = /^Z(\d*)$/.exec(b);
  return n + (m ? (m[1] ? +m[1] : 1) : 1);
}, 0);
const blockBars = (s) => Math.max(barCount(s.vocal), barCount(s.ins));
const blockSec = (s, hd) => {
  const [n, d] = meterFrac(s.meter || hd.M);
  const bpm = +s.bpm > 0 ? +s.bpm : hd.Q.bpm;
  return (blockBars(s) * (n / d)) / (hd.Q.n / hd.Q.d) * 60 / bpm;
};
const fmt = (sec) => {
  const m = Math.floor(sec / 60);
  return `${m}:${(sec - m * 60).toFixed(1).padStart(4, "0")}`;
};
const fmtS = (sec) => (sec < 60 ? `${sec.toFixed(1)}s` : fmt(sec));

app.registerExtension({
  name: "abc.blockboard",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== "ABCBlockBoard") return;

    const onCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      onCreated?.apply(this, arguments);
      const node = this;
      const W = (n) => node.widgets.find((w) => w.name === n);
      const songW = W("sections_json"), libW = W("library_json"), hashW = W("source_hash"), shelfW = W("shelf_names");
      [songW, libW, hashW, shelfW, W("auto_tempo")].forEach((w) => { if (w) w.hidden = true; });

      if (!document.getElementById("abcb-css")) {
        const st = document.createElement("style");
        st.id = "abcb-css";
        st.textContent = CSS;
        document.head.appendChild(st);
      }

      let song = [], lib = [], selected = null;
      let shelves = {}, libTab = "*";
      const collapsed = new Set();
      const uid = () => Math.random().toString(36).slice(2, 8);
      const save = () => {
        songW.value = JSON.stringify(song);
        libW.value = JSON.stringify(lib);
        shelfW.value = JSON.stringify(shelves);
      };
      const load = () => {
        try { song = JSON.parse(songW.value) || []; } catch { song = []; }
        try { lib = JSON.parse(libW.value) || []; } catch { lib = []; }
        try { shelves = JSON.parse(shelfW.value) || {}; } catch { shelves = {}; }
      };
      const cur = () => song.find((x) => x.id === selected);
      const shelfLabel = (k) => (shelves[k] ? `${k} · ${shelves[k]}` : `Source ${k}`);
      const snapOf = (s) => ({ name: s.name || "", vocal: s.vocal || "", ins: s.ins || "", meter: s.meter || "", bpm: s.bpm || "" });
      const applySnap = (s, p) => { s.name = p.name; s.vocal = p.vocal; s.ins = p.ins; s.meter = p.meter; s.bpm = p.bpm || ""; };
      const snapPrev = () => { const s = cur(); if (s) s.prev = snapOf(s); };
      const isEdited = (s) => !!s.orig && (s.orig.name !== (s.name || "") || s.orig.vocal !== (s.vocal || "") ||
        s.orig.ins !== (s.ins || "") || s.orig.meter !== (s.meter || "") || (s.orig.bpm || "") !== (s.bpm || ""));
      const autoOn = () => !!W("auto_tempo")?.value;
      const targetSec = () => +(W("target_seconds")?.value) || 0;
      const rawHdr = () => {
        const h = W("header").value || "";
        return { L: +((/^L:\s*1\/(\d+)/m.exec(h) || [])[1] || 32),
                 M: (/^M:\s*(\S+)/m.exec(h) || [])[1] || "4/4", Q: parseQ(h) };
      };
      // song tempo that makes the song last `t` seconds; blocks with their own tempo keep it
      const fitBpm = (M, Q, t) => {
        let G = 0, O = 0;
        song.forEach((s) => {
          const [n, d] = meterFrac(s.meter || M);
          const base = (blockBars(s) * (n / d)) / (Q.n / Q.d) * 60;
          if (+s.bpm > 0) O += base / +s.bpm; else G += base;
        });
        return G > 0 && t - O > 0 ? G / (t - O) : null;
      };
      const hdr = () => {
        const r = rawHdr();
        const t = targetSec();
        if (autoOn() && t > 0 && song.length) {
          const f = fitBpm(r.M, r.Q, t);
          if (f) r.Q = { ...r.Q, bpm: Math.max(20, Math.min(400, Math.round(f))), auto: true, headerBpm: r.Q.bpm };
        }
        return r;
      };

      // ---------- DOM ----------
      const wrap = document.createElement("div");
      wrap.className = "abcb";
      ["pointerdown", "mousedown", "wheel", "keydown", "keyup", "dblclick", "contextmenu"].forEach((t) =>
        wrap.addEventListener(t, (e) => e.stopPropagation())
      );
      const el = (tag, props = {}, css = "") => {
        const e = Object.assign(document.createElement(tag), props);
        if (css) e.style.cssText = css;
        return e;
      };
      const head = (t, hint) => {
        const h = el("div", { className: "abcb-h" });
        h.append(el("div", { textContent: t }), el("span", { textContent: hint || "" }));
        return h;
      };
      const btn = (txt, fn) => el("button", { textContent: txt, onclick: fn });

      const bar = el("div", { className: "abcb-bar" });
      const notesDiv = el("div", { className: "abcb-warn" });
      const songBoard = el("div", { className: "abcb-board" });
      const libBoard = el("div", { className: "abcb-board abcb-lib" });
      const bar2 = el("div", { className: "abcb-bar" });
      const timeText = el("div", {}, "flex:2;min-width:0");
      const trackBar = el("div", {}, "height:8px;background:#14171b;border-radius:4px;overflow:hidden;flex:1;min-width:60px");
      const fillBar = el("div", {}, "height:100%;width:0;background:#5bbf9a");
      trackBar.appendChild(fillBar);
      const timeRow = el("div", { className: "abcb-row" }, "align-items:center");
      const tabsDiv = el("div", { className: "abcb-tabs" });
      const shelfIn = el("input", { placeholder: "name this shelf, e.g. dointime melody" }, "flex:1");
      const shelfRow = el("div", { className: "abcb-row" }, "display:none;align-items:center");
      shelfRow.append(el("span", { textContent: "Shelf name", className: "abcb-lab" }), shelfIn);
      shelfIn.oninput = () => { if (libTab !== "*") { shelves[libTab] = shelfIn.value; save(); render(); } };

      const nameIn = el("input", { placeholder: "section name" }, "flex:1");
      const meterIn = el("input", { placeholder: "meter (blank = same)" }, "width:130px");
      const tempoIn = el("input", { placeholder: "tempo (blank = song)" }, "width:130px");
      const vocalTA = el("textarea", { placeholder: "vocal bars, separated by |" });
      const insTA = el("textarea", { placeholder: "instrument bars (blank = rests)" });
      const pickV = el("select"), pickI = el("select");
      const warnDiv = el("div", { className: "abcb-warn" });
      let lastNudge = 0;
      const nudge = (dir) => (e) => {
        const s = cur();
        if (!s) return;
        const base = +s.bpm > 0 ? +s.bpm : hdr().Q.bpm;
        const next = Math.max(20, Math.min(400, Math.round(base) + dir * (e.shiftKey ? 1 : 5)));
        if (Date.now() - lastNudge > 1500) snapPrev();     // one undo step per burst of nudges
        lastNudge = Date.now();
        s.bpm = String(next);
        save(); render(); fillEditor();
      };
      const slower = el("button", { textContent: "−", title: "slower by 5 BPM (Shift = 1)", onclick: nudge(-1) });
      const faster = el("button", { textContent: "+", title: "faster by 5 BPM (Shift = 1)", onclick: nudge(1) });
      const row1 = el("div", { className: "abcb-row" }); row1.append(nameIn, meterIn, slower, tempoIn, faster);
      const row2 = el("div", { className: "abcb-row" }); row2.append(pickV, pickI);
      const lab = (t) => el("div", { className: "abcb-lab", textContent: t });

      // ---------- mini piano rolls ----------
      const roll = (barsArr, U, w, h, color, lo, hi) => {
        const total = Math.max(barsArr.length, 1) * U;
        let s = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" rx="3" fill="#14171b"/>`;
        for (let i = 1; i < barsArr.length; i++) {
          const x = ((i * U) / total) * w;
          s += `<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="#333"/>`;
        }
        const span = Math.max(hi - lo, 1);
        const nh = Math.max(2, Math.min(4, h / (span + 1)));
        barsArr.forEach((b, bi) => {
          tokenize(b, U).t.forEach((n) => {
            if (n.rest) return;
            const x = ((bi * U + n.start) / total) * w;
            const nw = Math.max(1, (n.d / total) * w - 0.5);
            const y = 2 + (1 - (n.p - lo) / span) * (h - 4 - nh);
            s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${nw.toFixed(1)}" height="${nh}" fill="${color}"/>`;
          });
        });
        return s + "</svg>";
      };

      const problems = (sec) => {
        const { L, M } = hdr();
        const U = unitsPerBar(sec.meter || M, L);
        const out = [];
        [["vocal", sec.vocal], ["ins", sec.ins]].forEach(([lane, txt]) =>
          barsOf(txt).forEach((b, i) => {
            if (/Z/.test(b)) return;
            const { total } = tokenize(b, U);
            if (total !== U) out.push(`${lane} bar ${i + 1}: ${total}/${U}`);
          })
        );
        return out;
      };

      const ranges = () => {
        const { L, M } = hdr();
        const r = { vlo: 99, vhi: -99, ilo: 99, ihi: -99 };
        [...song, ...lib].forEach((s) => {
          const U = unitsPerBar(s.meter || M, L);
          [["vocal", "vlo", "vhi"], ["ins", "ilo", "ihi"]].forEach(([k, a, b]) =>
            barsOf(s[k]).forEach((bar) => tokenize(bar, U).t.forEach((n) => {
              if (!n.rest) { r[a] = Math.min(r[a], n.p); r[b] = Math.max(r[b], n.p); }
            }))
          );
        });
        if (r.vhi < r.vlo) { r.vlo = 0; r.vhi = 1; }
        if (r.ihi < r.ilo) { r.ilo = 0; r.ihi = 1; }
        return r;
      };

      const card = (s, R, compact) => {
        const hd = hdr();
        const { L, M } = hd;
        const U = unitsPerBar(s.meter || M, L);
        const vb = barsOf(s.vocal), ib = barsOf(s.ins), warn = problems(s).length;
        const nb = blockBars(s), secs = blockSec(s, hd);
        const color = kindColor(s.name);
        const edited = !compact && isEdited(s);
        const c = el("div", { className: "abcb-sec" + (compact ? " cmp" : "") + (!compact && s.id === selected ? " sel" : "") });
        c.dataset.id = s.id;
        c.style.borderLeftColor = color;
        const w = compact ? 108 : 148;
        c.innerHTML =
          `<div class="t"><span class="b" style="display:none"></span><span class="n"></span></div>` +
          `<div class="m"><span title="${nb} bars, ${secs.toFixed(1)} s${+s.bpm > 0 ? " at " + s.bpm + " BPM" : " at the song tempo"}">${nb} bars · ${fmtS(secs)}${s.meter && s.meter !== M ? " · " + s.meter : ""}${+s.bpm > 0 ? " · ♩" + s.bpm : ""}</span>` +
          `<span>${edited ? '<span class="e" title="edited from the original">✎</span> ' : ""}${warn ? '<span class="w">⚠ ' + warn + "</span>" : ""}</span></div>` +
          roll(vb, U, w, compact ? 24 : 34, color, R.vlo, R.vhi) +
          roll(ib, U, w, compact ? 9 : 14, "#8a929c", R.ilo, R.ihi);
        c.querySelector(".n").textContent = s.name || "section";
        if (s.src) {
          const b = c.querySelector(".b");
          b.style.display = "inline-block";
          b.style.background = SRC_COL[s.src] || "#999";
          b.textContent = s.src;
          b.title = shelfLabel(s.src);
        }
        return c;
      };

      const render = () => {
        let fixed = false;
        song.forEach((s) => { if (!s.orig) { s.orig = snapOf(s); fixed = true; } });
        if (fixed) save();
        const R = ranges();
        songBoard.innerHTML = "";
        libBoard.innerHTML = "";
        const srcs = [...new Set(lib.map((s) => s.src || "•"))];
        if (libTab !== "*" && !srcs.includes(libTab)) libTab = "*";
        tabsDiv.innerHTML = "";
        const mkTab = (key, label) => tabsDiv.appendChild(el("button", {
          textContent: label, className: "abcb-tab" + (libTab === key ? " on" : ""),
          onclick: () => { libTab = key; render(); },
        }));
        mkTab("*", `All (${lib.length})`);
        srcs.forEach((k) => mkTab(k, `${shelfLabel(k)} (${lib.filter((s) => (s.src || "•") === k).length})`));
        shelfRow.style.display = libTab === "*" ? "none" : "flex";
        if (document.activeElement !== shelfIn) shelfIn.value = libTab === "*" ? "" : shelves[libTab] || "";
        song.forEach((s) => songBoard.appendChild(card(s, R, false)));
        srcs.forEach((k) => {
          if (libTab !== "*" && libTab !== k) return;
          const items = lib.filter((s) => (s.src || "•") === k);
          libBoard.appendChild(el("div", {
            className: "abcb-grp",
            textContent: `${collapsed.has(k) ? "▸" : "▾"} ${shelfLabel(k)} · ${items.length} blocks`,
            onclick: () => { collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k); render(); },
          }));
          if (!collapsed.has(k)) items.forEach((s) => libBoard.appendChild(card(s, R, true)));
        });
        if (!lib.length) libBoard.appendChild(el("div", { textContent: "Connect abc_a … abc_d and run to fill the library.", style: "opacity:.5;padding:6px" }));
        updateTime();
      };

      // ---------- editor ----------
      const updateTime = () => {
        const hd = hdr();
        const total = song.reduce((t, s) => t + blockSec(s, hd), 0);
        const bars = song.reduce((t, s) => t + blockBars(s), 0);
        const target = +(W("target_seconds")?.value) || 0;
        let msg = `${song.length} blocks · ${bars} bars · ${fmt(total)} (song tempo ♩=${hd.Q.bpm}${hd.Q.auto ? " AUTO, header says " + hd.Q.headerBpm : ""})`;
        if (hd.Q.auto) {
          const ch = (hd.Q.bpm - hd.Q.headerBpm) / hd.Q.headerBpm;
          if (Math.abs(ch) > 0.15) msg += ` · ⚠ ${Math.round(Math.abs(ch) * 100)}% ${ch > 0 ? "faster" : "slower"} than the header`;
        } else if (autoOn()) {
          msg += targetSec() > 0 ? " · AUTO could not fit (check block tempos)" : " · AUTO needs a target";
        }
        tempoIn.placeholder = `tempo (blank = song ${hd.Q.bpm})`;
        let color = "#5bbf9a", pct = 0;
        if (target > 0) {
          const diff = total - target;
          pct = Math.min(100, (total / target) * 100);
          const off = Math.abs(diff) / target;
          color = off <= 0.03 ? "#5bbf9a" : off <= 0.1 ? "#f0b040" : "#e06c6c";
          msg += ` · target ${fmt(target)} · ${Math.abs(diff).toFixed(1)} s ${diff > 0 ? "over" : "under"}`;
        } else {
          msg += " · set target_seconds to compare";
        }
        timeText.textContent = msg;
        timeText.style.color = target > 0 ? color : "#aaa";
        fillBar.style.width = pct + "%";
        fillBar.style.background = color;
        trackBar.style.display = target > 0 ? "block" : "none";
        autoBtn.textContent = autoOn() ? "AUTO tempo: ON" : "AUTO tempo: OFF";
        autoBtn.style.background = autoOn() ? "#2f6f55" : "";
        autoBtn.style.borderColor = autoOn() ? "#5bbf9a" : "";
      };

      const autoBtn = btn("AUTO tempo: OFF", () => {
        const w = W("auto_tempo");
        if (!w) { notesDiv.textContent = "Restart ComfyUI and refresh the page: the node is missing its auto_tempo widget."; return; }
        w.value = !w.value;
        notesDiv.textContent = w.value
          ? "AUTO tempo on: the song tempo is worked out so the song matches target_seconds. Blocks with their own tempo keep it. Your header is untouched."
          : "AUTO tempo off: the header tempo applies again.";
        render();
      });
      timeRow.append(timeText, trackBar, autoBtn);

      const fillWarn = () => {
        const s = cur();
        const p = s ? problems(s) : [];
        warnDiv.textContent = p.length ? "Bars that don't add up: " + p.slice(0, 6).join(", ") + (p.length > 6 ? " …" : "") : "";
      };
      const fillPicks = () => {
        [[pickV, "Fill vocal from library…"], [pickI, "Fill instrument from library…"]].forEach(([sel, label]) => {
          sel.innerHTML = "";
          sel.appendChild(el("option", { value: "", textContent: label }));
          lib.forEach((l) => ["vocal", "ins"].forEach((ln) => {
            const n = barsOf(l[ln]).length;
            if (!n) return;
            sel.appendChild(el("option", {
              value: `${l.id}:${ln}`,
              textContent: `${l.src || "•"} · ${l.name} — ${ln === "ins" ? "instrument" : "vocal"} (${n} bars)`,
            }));
          }));
        });
      };
      const fillEditor = () => {
        const s = cur();
        nameIn.value = s?.name ?? "";
        meterIn.value = s?.meter ?? "";
        tempoIn.value = s?.bpm ?? "";
        vocalTA.value = s?.vocal ?? "";
        insTA.value = s?.ins ?? "";
        fillPicks();
        fillReset();
        fillWarn();
      };
      let pending = null;
      const edit = (key) => (e) => {
        const s = cur();
        if (!s) return;
        if (pending) { s.prev = pending; pending = null; }
        s[key] = e.target.value;
        save(); render(); fillWarn();
      };
      nameIn.oninput = edit("name");
      meterIn.oninput = edit("meter");
      tempoIn.oninput = edit("bpm");
      vocalTA.oninput = edit("vocal");
      insTA.oninput = edit("ins");
      [nameIn, meterIn, tempoIn, vocalTA, insTA].forEach((i) =>
        i.addEventListener("focus", () => { const s = cur(); pending = s ? snapOf(s) : null; })
      );
      const pick = (lane) => (e) => {
        const s = cur();
        if (!e.target.value) return;
        const [id, ln] = e.target.value.split(":");
        const l = lib.find((x) => x.id === id);
        if (s && l) { snapPrev(); s[lane] = l[ln] || ""; save(); render(); fillEditor(); }
      };
      pickV.onchange = pick("vocal");
      pickI.onchange = pick("ins");

      const idx = () => song.findIndex((s) => s.id === selected);
      const addCopy = (s, at) => {
        const c = { ...s, id: uid() };
        delete c.prev;
        song.splice(at, 0, c);
        selected = c.id;
        save(); render(); fillEditor();
      };
      bar.append(
        btn("+ section", () => addCopy({ name: "verse", vocal: "z32|z32|z32|z32|", ins: "", meter: "" },
                                       idx() >= 0 ? idx() + 1 : song.length)),
        btn("duplicate", () => { const s = cur(); if (s) addCopy(s, idx() + 1); }),
        btn("swap lanes", () => {
          const s = cur();
          if (s) { snapPrev(); [s.vocal, s.ins] = [s.ins || "", s.vocal]; save(); render(); fillEditor(); }
        }),
        btn("undo block change", () => {
          const s = cur();
          if (!s || !s.prev) return;
          const now = snapOf(s);
          applySnap(s, s.prev);
          s.prev = now;            // pressing again flips back
          save(); render(); fillEditor();
        }),
        btn("restore original", () => {
          const s = cur();
          if (!s || !s.orig) return;
          s.prev = snapOf(s);
          applySnap(s, s.orig);
          save(); render(); fillEditor();
        }),
        btn("delete", () => {
          const i = idx();
          if (i < 0) return;
          song.splice(i, 1); selected = null;
          save(); render(); fillEditor();
        })
      );

      // rebuild the song from the library (all sources, or just one)
      const resetSel = el("select", {}, "flex:0 0 auto;max-width:190px");
      const fillReset = () => {
        resetSel.innerHTML = "";
        resetSel.appendChild(el("option", { value: "", textContent: "Reset song from…" }));
        resetSel.appendChild(el("option", { value: "__clear__", textContent: "Empty (clear the song)" }));
        const srcs = [...new Set(lib.map((s) => s.src).filter(Boolean))];
        if (srcs.length > 1) resetSel.appendChild(el("option", { value: "*", textContent: "all sources, in order" }));
        srcs.forEach((k) => resetSel.appendChild(el("option", { value: k, textContent: k + " only" })));
      };
      resetSel.onchange = () => {
        const v = resetSel.value;
        resetSel.value = "";
        if (!v) return;
        if (song.length && !confirm("Replace the current song? Any edits to it will be lost.")) return;
        song = v === "__clear__" ? [] : lib.filter((s) => v === "*" || s.src === v).map((s) => ({ ...s, id: uid() }));
        selected = null;
        save(); render(); fillEditor();
      };
      bar.append(resetSel);

      bar2.append(
        btn("Re-import sources", () => {
          hashW.value = "";
          notesDiv.textContent = "Re-import queued. Press Run: the library and header reload from your inputs, and your song is kept.";
        }),
        btn("Start fresh", () => {
          if (!confirm("Clear the song and the library? Press Run afterwards to reload everything from your inputs.")) return;
          song = []; lib = []; selected = null;
          hashW.value = "";
          save(); render(); fillEditor();
          notesDiv.textContent = "Cleared. Press Run to reload the library from your inputs.";
        }),
        btn("Reset header", () => {
          W("header").value = DEFAULT_HEADER;
          notesDiv.textContent = "Header reset to the default.";
          render();
        })
      );

      // ---------- drag: ghost follows cursor; library -> song makes a copy ----------
      const scaleOf = () => wrap.getBoundingClientRect().width / wrap.offsetWidth || 1;

      const flip = (skip, fn) => {
        const cs = [...songBoard.querySelectorAll(".abcb-sec")].filter((c) => c !== skip);
        const first = new Map(cs.map((c) => [c, c.getBoundingClientRect()]));
        fn();
        const s = scaleOf();
        cs.forEach((c) => {
          const a = first.get(c), b = c.getBoundingClientRect();
          const x = (a.left - b.left) / s, y = (a.top - b.top) / s;
          if (x || y) {
            c.style.transition = "none";
            c.style.transform = `translate(${x}px,${y}px)`;
            requestAnimationFrame(() => { c.style.transition = "transform .15s"; c.style.transform = ""; });
          }
        });
      };

      const onDown = (kind) => (e) => {
        const cardEl = e.target.closest(".abcb-sec");
        if (!cardEl || e.button !== 0) return;
        const src = (kind === "song" ? song : lib).find((s) => s.id === cardEl.dataset.id);
        if (!src) return;
        e.stopPropagation();
        const host = kind === "song" ? songBoard : libBoard;
        host.setPointerCapture(e.pointerId);
        if (kind === "song") {
          selected = src.id;
          fillEditor();
          songBoard.querySelectorAll(".abcb-sec").forEach((c) => c.classList.toggle("sel", c === cardEl));
        }

        const sx = e.clientX, sy = e.clientY;
        let ghost = null, dragging = false, dx = 0, dy = 0, ph = null;

        const place = (ev, item) => {
          let best = null, bd = 1e9;
          songBoard.querySelectorAll(".abcb-sec").forEach((c) => {
            if (c === item) return;
            const r = c.getBoundingClientRect();
            const d = Math.hypot(ev.clientX - (r.left + r.width / 2), ev.clientY - (r.top + r.height / 2));
            if (d < bd) { bd = d; best = c; }
          });
          flip(item, () => {
            if (!best) { if (item.parentNode !== songBoard) songBoard.appendChild(item); return; }
            const r = best.getBoundingClientRect();
            const ref = ev.clientX < r.left + r.width / 2 ? best : best.nextElementSibling;
            if (item.parentNode !== songBoard || (ref !== item && item.nextElementSibling !== ref))
              songBoard.insertBefore(item, ref);
          });
        };

        const move = (ev) => {
          if (!dragging) {
            if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
            dragging = true;
            const r = cardEl.getBoundingClientRect(), s = scaleOf();
            dx = (sx - r.left) / s;
            dy = (sy - r.top) / s;
            ghost = cardEl.cloneNode(true);
            ghost.classList.add("ghost");
            ghost.classList.remove("sel");
            ghost.style.cssText = `position:absolute;width:${cardEl.offsetWidth}px;pointer-events:none;z-index:20;`;
            wrap.appendChild(ghost);
            if (kind === "song") cardEl.style.opacity = 0.25;
          }
          const s = scaleOf(), wr = wrap.getBoundingClientRect();
          ghost.style.left = (ev.clientX - wr.left) / s - dx + "px";
          ghost.style.top = (ev.clientY - wr.top) / s - dy + "px";

          if (kind === "song") { place(ev, cardEl); return; }
          const br = songBoard.getBoundingClientRect();
          const over = ev.clientX >= br.left && ev.clientX <= br.right && ev.clientY >= br.top && ev.clientY <= br.bottom;
          if (over) {
            if (!ph) ph = el("div", { className: "abcb-sec ph" }, `height:${cardEl.offsetHeight}px;width:168px`);
            place(ev, ph);
          } else if (ph && ph.parentNode) {
            flip(ph, () => ph.remove());
          }
        };

        const up = () => {
          host.removeEventListener("pointermove", move);
          host.removeEventListener("pointerup", up);
          host.removeEventListener("pointercancel", up);
          try { host.releasePointerCapture(e.pointerId); } catch {}
          if (dragging) {
            ghost.remove();
            if (kind === "song") {
              const order = [...songBoard.querySelectorAll(".abcb-sec")].map((c) => c.dataset.id);
              song = order.map((id) => song.find((s) => s.id === id));
            } else if (ph && ph.parentNode === songBoard) {
              const pos = [...songBoard.children].indexOf(ph);
              ph.remove();
              const c = { ...src, id: uid() };
              song.splice(pos, 0, c);
              selected = c.id;
            }
            save();
          }
          render();
          fillEditor();
        };
        host.addEventListener("pointermove", move);
        host.addEventListener("pointerup", up);
        host.addEventListener("pointercancel", up);
      };
      songBoard.addEventListener("pointerdown", onDown("song"));
      libBoard.addEventListener("pointerdown", onDown("lib"));
      libBoard.addEventListener("dblclick", (e) => {
        const c = e.target.closest(".abcb-sec");
        const s = c && lib.find((x) => x.id === c.dataset.id);
        if (s) addCopy(s, idx() >= 0 ? idx() + 1 : song.length);
      });

      wrap.append(
        bar, bar2, notesDiv,
        head("Song", "drag to reorder · this is what gets exported"), songBoard, timeRow,
        head("Library", "drag into the song, or double-click to append"), tabsDiv, shelfRow, libBoard,
        lab("Name, meter and tempo for this block"), row1,
        lab("Vocal bars"), vocalTA, lab("Instrument bars"), insTA,
        lab("Take a lane from another section"), row2, warnDiv
      );
      node.addDOMWidget("board", "abc_board", wrap, { serialize: false });
      node.setSize([720, 900]);

      // new ABC arrives after a run
      const prevExec = node.onExecuted;
      node.onExecuted = function (msg) {
        prevExec?.apply(this, arguments);
        if (msg?.abc_notes) notesDiv.textContent = msg.abc_notes.join("\n");
        if (msg?.abc_hash) hashW.value = msg.abc_hash[0];
        if (msg?.abc_header) W("header").value = msg.abc_header[0];
        if (msg?.abc_library) {
          lib = JSON.parse(msg.abc_library[0]);
          song = JSON.parse(msg.abc_song[0]);
          selected = null;
          save(); render(); fillEditor();
        } else if (msg?.abc_header) {
          render();
        }
      };
      const prevCfg = node.onConfigure;
      node.onConfigure = function () {
        prevCfg?.apply(this, arguments);
        load(); render(); fillEditor();
      };

      // header text and the target box can change without any event we get; check twice a second
      let sig = "";
      const poll = setInterval(() => {
        const s = (W("header").value || "") + "|" + (W("target_seconds")?.value ?? "") + "|" + (W("auto_tempo")?.value ?? "");
        if (s !== sig) { sig = s; render(); }
      }, 600);
      const prevRemoved = node.onRemoved;
      node.onRemoved = function () { clearInterval(poll); prevRemoved?.apply(this, arguments); };

      load();
      render();
      fillEditor();
    };
  },
});