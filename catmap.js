// Cluster map (Planning page): the client's Category Map (imported from its Content Plan workbook by
// tools/catmap_import.py into Supabase planning.data.catmap) drawn as a canvas with the sheet's layout and colours.
// Every domain in the client's Outreach Tracker (Supabase tracker:<key>) and every exchange partner (site:<slug>) is
// dropped into the box whose keywords appear in its article URL; a person can move a domain to another box
// (saved in planning.data.catmap_assign). Each box shows how many domains we reached; click it for the list.
window.CatMap = (() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const SIDE = [["Directory / review site", "Directories & review sites"], ["Paid placement", "Paid placements"],
    ["Agency / consultant", "Agencies & consultants"], ["Media / publisher", "Media & publishers"]];
  const SKIP = /below threshold|no verified people|page blocked|already in another|listing, not outreach|budget only|bounced/i;
  const GEN = new Set("best top tool software platform app for the and of a to in on with vs your how what guide category free".split(" "));
  const sing = w => w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
  const toks = s => String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !/^\d{4}$/.test(w)).map(sing);
  const host = u => String(u || "").toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#\s]/)[0];
  const ST = {  // status of a domain, most advanced wins
    exchanged: [5, "Exchanged", "Link exchange live on both sides"], agreed: [4, "Agreed", "Agreed, waiting for a link"],
    replied: [3, "Replied", "They replied"], pitched: [2, "Pitched", "Emailed, no reply yet"],
    untapped: [1, "Not pitched", "Found, not emailed yet"], skipped: [0, "Skipped", "Checked and left out (no people, below threshold, blocked…)"]};
  const reached = s => ST[s][0] >= 2;
  const S = {key: "", cm: null, assign: {}, doms: [], boxOf: {}, scale: 1, x: 0, y: 0, kw: false, open: null, filter: "all", q: ""};

  // ---------- placement: the same rule as tools/catmap_import.py's notes ----------
  function matcher(cm) {
    const terms = [];
    for (const b of cm.boxes) {
      const tl = [...b.kws.map(k => k[0]), ...(b.terms || []), ...(b.kind === "star" ? cm.competitors.map(c => c.name) : [])];
      for (const t of tl) {
        if (t.includes("[")) continue;  // region-only rows ("[UK db]") describe a market, not an article topic
        const tk = toks(t.replace(/\(.*?\)/g, "")).filter(w => !GEN.has(w));
        if (tk.length) terms.push({b, tk, j: tk.join("")});
      }
    }
    const owners = {}; terms.forEach(t => t.tk.forEach(w => (owners[w] = owners[w] || new Set()).add(t.b.id)));
    const byId = Object.fromEntries(cm.boxes.map(b => [b.id, b]));
    const anchor = b => new Set([...toks(b.name), ...(b.kws[0] ? toks(b.kws[0][0]) : [])]);
    const uniq = {};  // a word only one box uses, and that box is named after it ("attribution", "inventory")
    for (const [w, s] of Object.entries(owners)) if (s.size === 1) { const id = [...s][0]; if (anchor(byId[id]).has(w)) uniq[w] = id; }
    const star = cm.boxes.find(b => b.kind === "star"), comp = new Set(cm.competitors.map(c => c.domain).filter(Boolean));
    return (dom, url, cat) => {
      if (star && comp.has(dom)) return {id: star.id, how: "A competitor named in the Content Plan"};
      const side = SIDE.find(s => s[0] === cat); if (side) return {id: "side:" + side[0], how: "Tracker category: " + cat};
      const path = String(url || "").toLowerCase().replace(/^https?:\/\/[^/]+/, "").replace(/e-commerce/g, "ecommerce").replace(/d2c/g, "dtc");
      const ut = new Set(toks(path)), us = path.replace(/[^a-z0-9]/g, "");
      let best = null;
      for (const t of terms) if (t.tk.every(w => ut.has(w)) || (t.tk.length > 1 && us.includes(t.j))) {
        const sc = t.tk.length * 10 + (t.b.parent ? 1 : 0); if (!best || sc > best.sc) best = {sc, t}; }
      if (best) return {id: best.t.b.id, how: `Their article URL has "${best.t.tk.join(" ")}"`};
      const hits = {}; ut.forEach(w => { if (uniq[w]) hits[uniq[w]] = (hits[uniq[w]] || 0) + 1; });
      const h = Object.entries(hits).sort((a, b) => b[1] - a[1]);
      if (h.length && (h.length === 1 || h[0][1] > h[1][1])) return {id: h[0][0], how: `Their article URL has "${Object.keys(uniq).find(w => uniq[w] === h[0][0] && ut.has(w))}"`};
      return {id: "unplaced", how: "No box keyword in their article URL"};
    };
  }

  // ---------- domains: tracker rows + exchange partners + open conversations ----------
  function collect(tracker, site) {
    const out = {}, put = (d, rec) => { if (!d) return; const o = out[d]; if (!o || ST[rec.status][0] > ST[o.status][0]) out[d] = {...o, ...rec, url: rec.url || (o && o.url) || ""}; else if (!o.url && rec.url) o.url = rec.url; };
    if (tracker && tracker.rows && tracker.rows.length) {
      const [h, ...rows] = tracker.rows, ix = n => h.findIndex(x => String(x).toLowerCase().startsWith(n));
      const iD = ix("domain"), iU = ix("target url"), iC = ix("category"), iS = ix("status"), iR = ix("reason"), iE = ix("email sent"),
        iRp = ix("replied"), iP = ix("people"), iDA = ix("date added"), iSeq = ix("sequence");
      const g = (r, i) => i < 0 ? "" : String(r[i] ?? "").trim();
      for (const r of rows) {
        const d = host(g(r, iD)); if (!d) continue;
        const stt = g(r, iS), sent = /^y/i.test(g(r, iE)) || /^(in sequence|sent|replied)/i.test(stt), rep = /^y/i.test(g(r, iRp)) || /^replied/i.test(stt);
        put(d, {dom: d, url: g(r, iU), cat: g(r, iC), status: rep ? "replied" : sent ? "pitched" : SKIP.test(g(r, iR)) ? "skipped" : "untapped",
          note: g(r, iR) || stt, people: g(r, iP).split(/\n/).filter(Boolean).length, added: g(r, iDA), seq: g(r, iSeq)});
      }
    }
    const sr = (site && site.rows) || {};
    for (const c of sr.conversations || []) put(host(c.company), {dom: host(c.company), status: /agreed/i.test(c.status) ? "agreed" : "replied", note: c.status, url: ""});
    for (const x of sr.exchanges || []) put(host(x.partner), {dom: host(x.partner), status: "exchanged", url: x.their_url || "", note: "Live " + (x.live || ""), ours: x.our_url || ""});
    return Object.values(out);
  }

  // ---------- data in / out ----------
  function load(key, plan, tracker, site) {
    S.key = key; S.cm = plan && plan.catmap; S.assign = (plan && plan.catmap_assign) || {}; S.open = null; S.q = "";
    if (!S.cm) { S.doms = []; return; }
    const place = matcher(S.cm);
    S.doms = collect(tracker, site).map(d => { const auto = place(d.dom, d.url, d.cat), man = S.assign[d.dom];
      return {...d, auto, box: man && (man === "unplaced" || man.startsWith("side:") || S.cm.boxes.some(b => b.id === man)) ? man : auto.id, manual: !!man}; });
  }
  async function saveAssign(dom, to) {
    const {data: cur, error: e1} = await SB.from("planning").select("data").eq("client", S.key).maybeSingle();
    if (e1) throw e1;
    const data = (cur && cur.data) || {}, a = {...(data.catmap_assign || {})};
    if (to == null) delete a[dom]; else a[dom] = to;
    data.catmap_assign = a;
    const {error} = await SB.from("planning").upsert({client: S.key, data, updated_at: new Date().toISOString(), updated_by: (window.__me || {}).email || ""}, {onConflict: "client"});
    if (error) throw error;
    S.assign = a;
  }

  // ---------- drawing ----------
  const boxes = () => S.cm.boxes;
  const nameOf = id => id === "unplaced" ? "Not placed yet" : id.startsWith("side:") ? (SIDE.find(s => "side:" + s[0] === id) || [, id])[1] : ((boxes().find(b => b.id === id) || {}).name || id);
  const kindLabel = b => b.kind === "star" ? "★ " + (S.cm.title.match(/–\s*(.+?)\s*\(/) || [, "Our"])[1].replace(/ AI$/, "") + "'s category" : b.kind === "adj" ? "Adjacent" : "Same line";
  function stats(id) {
    const l = S.doms.filter(d => d.box === id), c = s => l.filter(d => d.status === s).length;
    return {all: l.length, reached: l.filter(d => reached(d.status)).length, replied: c("replied") + c("agreed"), exchanged: c("exchanged"),
      untapped: c("untapped"), skipped: c("skipped"), list: l};
  }
  const order = (a, b) => ST[b.status][0] - ST[a.status][0] || a.dom.localeCompare(b.dom);
  function boxHtml(b, sub) {
    const s = stats(b.id), pct = s.all ? Math.round(100 * s.reached / s.all) : 0, hit = S.q && s.list.some(d => d.dom.includes(S.q));
    const top = s.list.slice().sort(order).slice(0, 40);
    return `<div class="cm-box k-${b.kind}${sub ? " sub" : ""}${s.reached ? " on" : ""}${hit ? " hit" : ""}${S.open === b.id ? " open" : ""}" data-box="${b.id}" role="button" tabindex="0"
        aria-label="${esc(b.name)}: ${s.reached} domains reached of ${s.all}">
      <div class="cm-h"><span class="cm-n">${b.kind === "star" ? "★ " : ""}${esc(b.name)}</span>${sub ? "" : `<span class="cm-k">${kindLabel(b)}</span>`}</div>
      ${b.desc && !sub ? `<p class="cm-d">${esc(b.desc.split(" · ")[0])}</p>` : ""}
      <div class="cm-num"><b>${s.reached}</b><span>reached</span><em>of ${s.all} found</em></div>
      <div class="cm-pb" title="${pct}% of the domains found in this cluster were emailed"><i style="width:${pct}%"></i></div>
      <div class="cm-sub">${s.exchanged ? `<span class="x">${s.exchanged} exchanged</span>` : ""}${s.replied ? `<span class="r">${s.replied} replied</span>` : ""}<span class="u">${s.untapped} not pitched</span></div>
      ${top.length ? `<ul class="cm-dl">${top.map(d => `<li draggable="true" data-dom="${esc(d.dom)}" class="s-${d.status}${S.q && d.dom.includes(S.q) ? " hit" : ""}" title="${esc(ST[d.status][1] + " · drag to another box to move it")}"><i></i>${esc(d.dom)}</li>`).join("")}${s.all > top.length ? `<li class="more">+${s.all - top.length} more · open</li>` : ""}</ul>` : `<p class="cm-empty">No domains yet</p>`}
      ${S.kw && b.kws.length ? `<table class="cm-kw">${b.kws.slice(0, 6).map(k => `<tr><td>${esc(k[0])}</td><td>${k[1].toLocaleString()}</td></tr>`).join("")}${b.kws.length > 6 ? `<tr><td colspan="2" class="muted">+${b.kws.length - 6} more keywords</td></tr>` : ""}</table>` : ""}
    </div>`;
  }
  function sideHtml(id, label, note) {
    const s = stats(id), hit = S.q && s.list.some(d => d.dom.includes(S.q)), top = s.list.slice().sort(order).slice(0, 30);
    return `<div class="cm-box k-side${hit ? " hit" : ""}${S.open === id ? " open" : ""}" data-box="${esc(id)}" role="button" tabindex="0">
      <div class="cm-h"><span class="cm-n">${esc(label)}</span></div>${note ? `<p class="cm-d">${esc(note)}</p>` : ""}
      <div class="cm-num"><b>${s.reached}</b><span>reached</span><em>of ${s.all}</em></div>
      ${top.length ? `<ul class="cm-dl">${top.map(d => `<li draggable="true" data-dom="${esc(d.dom)}" class="s-${d.status}${S.q && d.dom.includes(S.q) ? " hit" : ""}"><i></i>${esc(d.dom)}</li>`).join("")}${s.all > top.length ? `<li class="more">+${s.all - top.length} more · open</li>` : ""}</ul>` : `<p class="cm-empty">None</p>`}</div>`;
  }
  function draw() {
    if (!$("cmCanvas")) return;
    $("cmNone").hidden = !!S.cm; $("cmCanvas").hidden = !S.cm;
    if (!S.cm) { $("cmNone").innerHTML = `<b>No cluster map for this client yet</b><span>The map is built from the client's Content Plan workbook (its "Category Map" sheet). Share the workbook and it gets imported; the domains then fill in by themselves.</span>`;
      $("cmMeta").textContent = ""; $("cmNext").innerHTML = ""; $("cmDrawer").hidden = true; return; }
    const slots = S.cm.slots, bands = [...S.cm.bands, "_side"];
    const tot = {all: S.doms.length, reached: S.doms.filter(d => reached(d.status)).length, rep: S.doms.filter(d => d.status === "replied" || d.status === "agreed").length,
      ex: S.doms.filter(d => d.status === "exchanged").length, un: S.doms.filter(d => d.box === "unplaced").length};
    $("cmMeta").innerHTML = `${tot.reached} of ${tot.all} domains reached · ${tot.rep} replied · ${tot.ex} exchanged${tot.un ? ` · ${tot.un} not placed yet` : ""}
      <span class="muted"> · Map from ${esc(S.cm.source)}, imported ${new Date(S.cm.imported_at).toLocaleDateString("en-GB", {day: "numeric", month: "short"})}</span>`;
    // pitch next: clusters with the most domains found but not emailed yet, our own line first
    const rank = boxes().map(b => ({b, s: stats(b.id)})).filter(x => x.s.untapped > 0)
      .sort((a, b) => b.s.untapped - a.s.untapped).slice(0, 6);
    $("cmNext").innerHTML = rank.length ? `<span class="lbl">Pitch next</span>` + rank.map(x => `<button type="button" class="nx k-${x.b.kind}" data-box="${x.b.id}" title="${esc(`${x.s.untapped} domains found in this cluster, not emailed yet · ${x.s.reached} reached so far`)}">
        <i class="dot"></i>${esc(x.b.name)}<b>${x.s.untapped}</b><small>${x.s.reached ? x.s.reached + " reached" : "untouched"}</small></button>`).join("") : "";
    const cols = `grid-template-columns:118px repeat(${slots}, 250px)`;
    let html = `<div class="cm-grid" style="${cols}">`;
    bands.forEach((band, i) => {
      const row = `grid-row:${i + 1}`;
      if (band === "_side") {
        html += `<div class="cm-band side" style="${row}">Not on the market tree</div>`;
        html += `<div class="cm-cell side" style="${row};grid-column:2 / span ${slots}">${SIDE.map(s => sideHtml("side:" + s[0], s[1], "")).join("")}${sideHtml("unplaced", "Not placed yet", "No box keyword in the article URL · drag a domain onto a box")}</div>`;
        return;
      }
      html += `<div class="cm-band" style="${row}">${esc(band)}</div>`;
      const top = boxes().filter(b => b.band === band && !b.parent);
      for (const b of top) {
        const kids = boxes().filter(k => k.parent === b.id);
        html += `<div class="cm-cell" style="${row};grid-column:${b.slot + 2} / span ${b.span}">${kids.length ? `<div class="cm-group"><div class="cm-gh">${esc(b.name)}</div>${kids.map(k => boxHtml(k, true)).join("")}</div>` : boxHtml(b)}</div>`;
      }
    });
    $("cmCanvas").innerHTML = html + `</div>`;
    apply(); drawDrawer();
  }

  // ---------- drawer: one box's domains ----------
  function drawDrawer() {
    const d = $("cmDrawer"); if (!S.open) { d.hidden = true; return; }
    const id = S.open, b = boxes().find(x => x.id === id), s = stats(id);
    const f = S.filter, list = s.list.filter(x => f === "all" || (f === "reached" ? reached(x.status) : f === "replied" ? (x.status === "replied" || x.status === "agreed" || x.status === "exchanged") : x.status === f)).sort(order);
    const opts = [...boxes().map(x => [x.id, (x.parent ? "  · " : "") + x.name]), ...SIDE.map(x => ["side:" + x[0], x[1]]), ["unplaced", "Not placed yet"]];
    const tab = (k, l, n) => `<button type="button" class="tb" data-f="${k}" aria-pressed="${f === k}">${l} <b>${n}</b></button>`;
    d.hidden = false;
    d.innerHTML = `<div class="dr-h"><div><p class="eyebrow">${b ? esc(kindLabel(b)) + (b.parent ? " · " + esc(nameOf(b.parent)) : "") : "Not on the market tree"}</p><h3>${b && b.kind === "star" ? "★ " : ""}${esc(nameOf(id))}</h3></div>
        <button type="button" class="ibtn" data-close aria-label="Close">×</button></div>
      <div class="dr-n"><span><b>${s.reached}</b> reached</span><span><b>${s.replied}</b> replied</span><span><b>${s.exchanged}</b> exchanged</span><span><b>${s.untapped}</b> not pitched</span>${s.skipped ? `<span><b>${s.skipped}</b> skipped</span>` : ""}</div>
      <div class="tabs">${tab("all", "All", s.all)}${tab("reached", "Reached", s.reached)}${tab("replied", "Replied", s.replied + s.exchanged)}${tab("untapped", "Not pitched", s.untapped)}</div>
      <div class="dr-l">${list.length ? list.map(x => `<div class="dr-r s-${x.status}">
          <div class="dr-a"><i></i><b>${esc(x.dom)}</b><span class="pill">${ST[x.status][1]}</span></div>
          <div class="dr-b">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener" title="${esc(x.url)}">${esc(x.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70))}</a>` : `<span class="muted">No article URL</span>`}</div>
          <div class="dr-c"><span>${esc([x.cat, x.people ? x.people + " people" : "", x.note].filter(Boolean).join(" · "))}</span>
            <label class="mv" title="${esc(x.manual ? "Moved by hand" : "Placed automatically: " + x.auto.how)}">${x.manual ? "Moved to" : "Move to"}
              <select data-mv="${esc(x.dom)}"><option value="">Auto · ${esc(nameOf(x.auto.id))}</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${(x.manual ? x.box : "") === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div></div>`).join("")
        : `<p class="muted" style="padding:12px 2px">No domains here.</p>`}</div>
      ${b && (b.kws.length || b.notes.length || b.desc) ? `<details class="dr-k"><summary>Keywords and notes from the Category Map</summary>
        ${b.desc ? `<p class="small">${esc(b.desc)}</p>` : ""}
        ${b.kws.length ? `<table><thead><tr><th>Keyword</th><th>Vol (US)</th><th>KD · DR</th><th>Page</th></tr></thead><tbody>${b.kws.map(k => `<tr><td>${esc(k[0])}</td><td>${k[1].toLocaleString()}</td><td>${esc(k[2])}</td><td>${esc(k[3])}</td></tr>`).join("")}</tbody></table>` : ""}
        ${b.notes.map(n => `<p class="small muted">${esc(n)}</p>`).join("")}</details>` : ""}`;
  }

  // ---------- canvas: pan (drag the background, wheel), zoom (ctrl/⌘ + wheel, buttons) ----------
  function apply() { const c = $("cmCanvas"); c.style.transform = `translate(${S.x}px,${S.y}px) scale(${S.scale})`; $("cmZoom").textContent = Math.round(S.scale * 100) + "%"; }
  function fit() {
    const v = $("cmView"), g = $("cmCanvas").firstElementChild; if (!g) return;
    S.scale = Math.min(1, Math.max(.35, (v.clientWidth - 24) / g.scrollWidth)); S.x = 12; S.y = 12; apply();
  }
  function zoomAt(f, cx, cy) {
    const v = $("cmView").getBoundingClientRect(), px = (cx ?? v.left + v.width / 2) - v.left, py = (cy ?? v.top + v.height / 2) - v.top;
    const ns = Math.min(1.6, Math.max(.3, S.scale * f)); S.x = px - (px - S.x) * ns / S.scale; S.y = py - (py - S.y) * ns / S.scale; S.scale = ns; apply();
  }
  function bind() {
    const v = $("cmView");
    let P = null;
    v.addEventListener("pointerdown", e => { if (e.button !== 0 || e.target.closest(".cm-box,button,a,input,select")) return; P = {x: e.clientX - S.x, y: e.clientY - S.y}; v.classList.add("panning"); v.setPointerCapture(e.pointerId); });
    v.addEventListener("pointermove", e => { if (!P) return; S.x = e.clientX - P.x; S.y = e.clientY - P.y; apply(); });
    const end = () => { P = null; v.classList.remove("panning"); }; v.addEventListener("pointerup", end); v.addEventListener("pointercancel", end);
    v.addEventListener("wheel", e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY); }
      else if (e.target.closest(".cm-dl")) return;  // scroll a box's domain list
      else { e.preventDefault(); S.x -= e.deltaX; S.y -= e.deltaY; apply(); } }, {passive: false});
    $("cmIn").onclick = () => zoomAt(1.15); $("cmOut").onclick = () => zoomAt(1 / 1.15); $("cmFit").onclick = fit;
    $("cmKw").onclick = () => { S.kw = !S.kw; $("cmKw").setAttribute("aria-pressed", S.kw); draw(); };
    $("cmQ").addEventListener("input", e => { S.q = e.target.value.trim().toLowerCase(); draw();
      const m = S.q && S.doms.find(d => d.dom.includes(S.q)); $("cmQn").textContent = S.q ? (m ? `In: ${nameOf(m.box)}` : "Not in the tracker") : ""; });
    const openBox = id => { S.open = S.open === id ? null : id; S.filter = "all"; draw(); };
    const onBox = e => { const b = e.target.closest("[data-box]"); if (!b || e.target.closest("li[data-dom]:not(.more)")) return false; openBox(b.dataset.box); return true; };
    $("cmCanvas").addEventListener("click", e => { const li = e.target.closest("li[data-dom]"); if (li) { S.open = li.closest("[data-box]").dataset.box; S.filter = "all"; draw();
        setTimeout(() => $("cmDrawer").querySelector(`[data-mv="${CSS.escape(li.dataset.dom)}"]`)?.closest(".dr-r")?.scrollIntoView({block: "center"}), 0); return; } onBox(e); });
    $("cmCanvas").addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-box]")) { e.preventDefault(); openBox(e.target.dataset.box); } });
    $("cmNext").addEventListener("click", e => { const b = e.target.closest("[data-box]"); if (b) openBox(b.dataset.box); });
    $("cmDrawer").addEventListener("click", e => { if (e.target.closest("[data-close]")) { S.open = null; draw(); return; }
      const t = e.target.closest("[data-f]"); if (t) { S.filter = t.dataset.f; drawDrawer(); } });
    $("cmDrawer").addEventListener("change", e => { const s = e.target.closest("[data-mv]"); if (s) move(s.dataset.mv, s.value || null); });
    // drag a domain from one box onto another
    $("cmCanvas").addEventListener("dragstart", e => { const li = e.target.closest("li[data-dom]"); if (!li || li.classList.contains("more")) return;
      e.dataTransfer.setData("text/plain", li.dataset.dom); e.dataTransfer.effectAllowed = "move"; document.body.classList.add("cm-dragging"); });
    $("cmCanvas").addEventListener("dragend", () => { document.body.classList.remove("cm-dragging"); document.querySelectorAll(".cm-box.drop").forEach(x => x.classList.remove("drop")); });
    $("cmCanvas").addEventListener("dragover", e => { const b = e.target.closest(".cm-box"); if (!b) return; e.preventDefault();
      document.querySelectorAll(".cm-box.drop").forEach(x => x !== b && x.classList.remove("drop")); b.classList.add("drop"); });
    $("cmCanvas").addEventListener("drop", e => { const b = e.target.closest(".cm-box"), dom = e.dataTransfer.getData("text/plain"); if (!b || !dom) return; e.preventDefault(); move(dom, b.dataset.box); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && S.open) { S.open = null; draw(); } });
  }
  async function move(dom, to) {
    const d = S.doms.find(x => x.dom === dom); if (!d) return;
    const target = to && to !== d.auto.id ? to : null;  // moving back to its automatic box clears the hand placement
    const prev = {box: d.box, manual: d.manual};
    d.box = target || d.auto.id; d.manual = !!target; draw();
    try { await saveAssign(dom, target); flash(`${dom} → ${nameOf(d.box)}${target ? "" : " (automatic)"}`); }
    catch (e) { d.box = prev.box; d.manual = prev.manual; draw(); alert("Not saved: " + (e.message || e)); }
  }
  function flash(t) { const f = $("cmFlash"); f.textContent = t; f.hidden = false; clearTimeout(f._t); f._t = setTimeout(() => f.hidden = true, 2600); }

  let bound = false;
  return {
    show(key, plan, tracker, site) {
      if (!bound) { bind(); bound = true; }
      load(key, plan, tracker, site); draw(); requestAnimationFrame(fit);
    },
  };
})();
