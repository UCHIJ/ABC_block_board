import { app } from "../../scripts/app.js";

const KINDS = [["pre", "#d98cb3"], ["chorus", "#e0a64a"], ["verse", "#5aa0d8"],
               ["bridge", "#9a86e0"], ["intro", "#5bbf9a"], ["outro", "#5bbf9a"]];
const kindColor = (n) => {
  n = (n || "").toLowerCase();
  for (const [k, c] of KINDS) if (n.includes(k)) return c;
  return "#8a929c";
};
const SRC_COL = { A: "#4db6ac", B: "#ff8a65", C: "#ba68c8", D: "#90a4ae" };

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

app.registerExtension({
  name: "abc.blockboard",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== "ABCBlockBoard") return;

    const onCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      onCreated?.apply(this, arguments);
      const node = this;
      const W = (n) => node.widgets.find((w) => w.name === n);
      const songW = W("sections_json"), libW = W("library_json"), hashW = W("source_hash");
      [songW, libW, hashW].forEach((w) => (w.hidden = true));

      if (!document.getElementById("abcb-css")) {
        const st = document.createElement("style");
        st.id = "abcb-css";
        st.textContent = CSS;
        document.head.appendChild(st);
      }

      let song = [], lib = [], selected = null;
      const uid = () => Math.random().toString(36).slice(2, 8);
      const save = () => { songW.value = JSON.stringify(song); libW.value = JSON.stringify(lib); };
      const load = () => {
        try { song = JSON.parse(songW.value) || []; } catch { song = []; }
        try { lib = JSON.parse(libW.value) || []; } catch { lib = []; }
      };
      const cur = () => song.find((x) => x.id === selected);
      const hdr = () => {
        const h = W("header").value || "";
        return { L: +((/^L:\s*1\/(\d+)/m.exec(h) || [])[1] || 32),
                 M: (/^M:\s*(\S+)/m.exec(h) || [])[1] || "4/4" };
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

      const nameIn = el("input", { placeholder: "section name" }, "flex:1");
      const meterIn = el("input", { placeholder: "meter (blank = same)" }, "width:130px");
      const vocalTA = el("textarea", { placeholder: "vocal bars, separated by |" });
      const insTA = el("textarea", { placeholder: "instrument bars (blank = rests)" });
      const pickV = el("select"), pickI = el("select");
      const warnDiv = el("div", { className: "abcb-warn" });
      const row1 = el("div", { className: "abcb-row" }); row1.append(nameIn, meterIn);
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
        const { L, M } = hdr();
        const U = unitsPerBar(s.meter || M, L);
        const vb = barsOf(s.vocal), ib = barsOf(s.ins), warn = problems(s).length;
        const color = kindColor(s.name);
        const c = el("div", { className: "abcb-sec" + (compact ? " cmp" : "") + (!compact && s.id === selected ? " sel" : "") });
        c.dataset.id = s.id;
        c.style.borderLeftColor = color;
        const w = compact ? 108 : 148;
        c.innerHTML =
          `<div class="t"><span class="b" style="display:none"></span><span class="n"></span></div>` +
          `<div class="m"><span>${Math.max(vb.length, ib.length)} bars${s.meter && s.meter !== M ? " · " + s.meter : ""}</span>` +
          `<span class="w">${warn ? "⚠ " + warn : ""}</span></div>` +
          roll(vb, U, w, compact ? 24 : 34, color, R.vlo, R.vhi) +
          roll(ib, U, w, compact ? 9 : 14, "#8a929c", R.ilo, R.ihi);
        c.querySelector(".n").textContent = s.name || "section";
        if (s.src) {
          const b = c.querySelector(".b");
          b.style.display = "inline-block";
          b.style.background = SRC_COL[s.src] || "#999";
          b.textContent = s.src;
        }
        return c;
      };

      const render = () => {
        const R = ranges();
        songBoard.innerHTML = "";
        libBoard.innerHTML = "";
        song.forEach((s) => songBoard.appendChild(card(s, R, false)));
        lib.forEach((s) => libBoard.appendChild(card(s, R, true)));
        if (!lib.length) libBoard.appendChild(el("div", { textContent: "Connect abc_a … abc_d and run to fill the library.", style: "opacity:.5;padding:6px" }));
      };

      // ---------- editor ----------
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
        vocalTA.value = s?.vocal ?? "";
        insTA.value = s?.ins ?? "";
        fillPicks();
        fillReset();
        fillWarn();
      };
      const edit = (key) => (e) => {
        const s = cur();
        if (!s) return;
        s[key] = e.target.value;
        save(); render(); fillWarn();
      };
      nameIn.oninput = edit("name");
      meterIn.oninput = edit("meter");
      vocalTA.oninput = edit("vocal");
      insTA.oninput = edit("ins");
      const pick = (lane) => (e) => {
        const s = cur();
        if (!e.target.value) return;
        const [id, ln] = e.target.value.split(":");
        const l = lib.find((x) => x.id === id);
        if (s && l) { s[lane] = l[ln] || ""; save(); render(); fillEditor(); }
      };
      pickV.onchange = pick("vocal");
      pickI.onchange = pick("ins");

      const idx = () => song.findIndex((s) => s.id === selected);
      const addCopy = (s, at) => {
        const c = { ...s, id: uid() };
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
          if (s) { [s.vocal, s.ins] = [s.ins || "", s.vocal]; save(); render(); fillEditor(); }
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
        bar, notesDiv,
        head("Song", "drag to reorder · this is what gets exported"), songBoard,
        head("Library", "drag into the song, or double-click to append"), libBoard,
        lab("Name and meter"), row1,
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
        if (msg?.abc_library) {
          lib = JSON.parse(msg.abc_library[0]);
          song = JSON.parse(msg.abc_song[0]);
          hashW.value = msg.abc_hash[0];
          if (msg.abc_header) W("header").value = msg.abc_header[0];
          selected = null;
          save(); render(); fillEditor();
        }
      };
      const prevCfg = node.onConfigure;
      node.onConfigure = function () {
        prevCfg?.apply(this, arguments);
        load(); render(); fillEditor();
      };

      load();
      render();
      fillEditor();
    };
  },
});