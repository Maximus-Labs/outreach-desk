// Cluster map (Planning page): the client's Category Map (imported from its Content Plan workbook by
// tools/catmap_import.py into Supabase planning.data.catmap) drawn like the sheet: one row per band (column A of the sheet:
// Root, Branches, Category level, Below ★ …), each box in its sheet column (slot) and in the sheet's colours (green = same line,
// yellow = adjacent, ★ = the client's category), joined by lines that show the flow: root → its branches → the green line → ★ →
// the tables under the ★. A box the sheet draws under another in the same column (the Below-★ sub-groups) sits inside it.
// Every domain in the client's Outreach Tracker (Supabase tracker:<key>) and every exchange partner (site:<slug>) is dropped into
// the box whose keywords appear in its article URL (no box is folded into another); a person can move a domain to another box
// (saved in planning.data.catmap_assign). Each box shows how many domains we reached; click it for the list, click it again
// (or ×, or Esc) to close.
window.CatMap = (() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const SKIP = /below threshold|no verified people|page blocked|already in another|listing, not outreach|budget only|bounced/i;
  const GEN = new Set("best top tool software platform app for the and of a to in on with vs your how what guide category free".split(" "));
  const sing = w => w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
  const toks = s => String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !/^\d{4}$/.test(w)).map(sing);
  const host = u => String(u || "").toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#\s]/)[0];
  const ST = {  // status of a domain, most advanced wins (each has its own colour in catmap.css: .s-<status>)
    exchanged: [5, "Exchanged", "Link exchange live on both sides"], agreed: [4, "Agreed", "Agreed, waiting for a link"],
    replied: [3, "Replied", "They replied"], pitched: [2, "Pitched", "Emailed, no reply yet"],
    untapped: [1, "Not pitched", "Found, not emailed yet"], skipped: [0, "Skipped", "Checked and left out (no people, below threshold, blocked…)"]};
  const ORDER = ["exchanged", "agreed", "replied", "pitched", "untapped", "skipped"];
  const reached = s => ST[s][0] >= 2;
  const S = {key: "", cm: null, lay: null, assign: {}, doms: [], scale: 1, open: null, side: "right", filter: "all", q: ""};

  const HIDE = {luca: ["doing it by hand"]};   // boxes of the sheet the user took off the map (21 Dec 2026); a new import keeps them off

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

  // ---------- layout: bands (rows) × sheet columns (slots), and the lines between the boxes ----------
  // Works for any number of bands. Lines, band by band from the top:
  //   a band with one box (the root) or with the ★ → every box in the band below;
  //   otherwise the green (line) boxes → the green boxes / ★ below (all of them into the ★, else each from the nearest column).
  // A yellow (adjacent) box that no line reaches gets a dashed tie to the nearest green box / ★ in its own band.
  function layout(cm) {
    const all = cm.boxes, has = new Set(all.map(b => b.id)), kids = {};
    all.forEach(b => { if (b.parent && has.has(b.parent)) (kids[b.parent] = kids[b.parent] || []).push(b); });
    const top = all.filter(b => !b.parent || !has.has(b.parent));
    const slot = b => Number.isFinite(b.slot) ? b.slot : top.indexOf(b), span = b => Math.max(1, b.span || 1), mid = b => slot(b) + span(b) / 2;
    const labels = [...(cm.bands || [])]; top.forEach(b => { if (!labels.includes(b.band)) labels.push(b.band); });
    const bands = labels.map(l => ({label: l, boxes: top.filter(b => b.band === l).sort((a, b) => slot(a) - slot(b))})).filter(x => x.boxes.length);
    const slots = Math.max(1, cm.slots || 0, ...top.map(b => slot(b) + span(b)));
    const flowy = b => b.kind === "line" || b.kind === "star", edges = [], fed = new Set();
    const add = (a, b, side) => { edges.push({from: a.id, to: b.id, adj: b.kind === "adj", side: !!side}); fed.add(b.id); };
    const nearest = (l, b) => l.slice().sort((x, y) => (y.kind === "star") - (x.kind === "star") || Math.abs(mid(x) - mid(b)) - Math.abs(mid(y) - mid(b)))[0];
    for (let i = 0; i + 1 < bands.length; i++) {
      const up = bands[i].boxes, dn = bands[i + 1].boxes, star = up.find(b => b.kind === "star");
      const src = star ? [star] : up.length === 1 ? up : up.filter(flowy);
      if (!src.length) continue;
      const tgt = src.length === 1 ? dn : dn.filter(flowy);
      for (const t of tgt) {
        if (src.length === 1) add(src[0], t);
        else if (t.kind === "star" || tgt.length === 1) src.forEach(s => add(s, t));
        else add(nearest(src, t), t);
      }
    }
    for (const bd of bands) for (const b of bd.boxes) if (b.kind === "adj" && !fed.has(b.id)) {
      const a = nearest(bd.boxes.filter(flowy), b); if (a) add(a, b, true);
    }
    return {bands, slots, kids, edges, slot, span};
  }
  function load(key, plan, tracker, site) {
    S.key = key; S.cm = plan && plan.catmap; S.assign = (plan && plan.catmap_assign) || {}; S.open = null;
    if (!S.cm || !Array.isArray(S.cm.boxes)) { S.cm = null; S.doms = []; S.lay = null; return; }
    S.cm.competitors = S.cm.competitors || [];
    const off = HIDE[key] || []; S.cm.boxes = S.cm.boxes.filter(b => !off.includes(String(b.name || "").trim().toLowerCase()));
    S.cm.boxes.forEach(b => { b.kws = b.kws || []; b.notes = b.notes || []; });
    const place = matcher(S.cm), ok = id => id === "unplaced" || S.cm.boxes.some(b => b.id === id);
    S.lay = layout(S.cm);
    S.doms = collect(tracker, site).map(d => { const auto = place(d.dom, d.url, d.cat), man = S.assign[d.dom];
      return {...d, auto, box: man && ok(man) ? man : auto.id, manual: !!(man && ok(man))}; });
  }
  async function saveAssign(dom, to) {
    const key = S.key;   // the client this move belongs to, even when the person opens another client while it saves
    const {data: cur, error: e1} = await SB.from("planning").select("data").eq("client", key).maybeSingle();
    if (e1) throw e1;
    const data = (cur && cur.data) || {}, a = {...(data.catmap_assign || {})};
    if (to == null) delete a[dom]; else a[dom] = to;
    data.catmap_assign = a;
    const {error} = await SB.from("planning").upsert({client: key, data, updated_at: new Date().toISOString(), updated_by: (window.__me || {}).email || ""}, {onConflict: "client"});
    if (error) throw error;
    if (S.key === key) S.assign = a;
  }

  // ---------- drawing ----------
  const boxOf = id => S.cm.boxes.find(b => b.id === id);
  const kidsOf = id => (S.lay.kids[id] || []);
  const idsOf = id => [id, ...kidsOf(id).map(k => k.id)];  // a table counts its sub-groups' domains too
  const nameOf = (id, full) => { if (id === "unplaced") return "Not placed yet"; const b = boxOf(id); if (!b) return id;
    return (full && b.parent && boxOf(b.parent) ? boxOf(b.parent).name + " › " : "") + b.name; };
  const ours = () => (String(S.cm.title || "").match(/–\s*(.+?)\s*\(/) || [, "Our"])[1].replace(/ AI$/, "");
  const kindLabel = b => !b ? "Not a cluster" : b.kind === "star" ? `★ ${ours()}'s category` : b.parent && boxOf(b.parent) ? `${b.band} · in ${boxOf(b.parent).name}`
    : `${b.band} · ${b.kind === "adj" ? "adjacent (yellow)" : "same line (green)"}`;
  const descLines = b => (Array.isArray(b.desc_lines) ? b.desc_lines : String(b.desc || "").split(" · ")).map(s => String(s).trim()).filter(Boolean);
  function stats(id) {
    const set = new Set(idsOf(id)), l = S.doms.filter(d => set.has(d.box)), n = {};
    ORDER.forEach(s => n[s] = 0); l.forEach(d => n[d.status]++);
    return {all: l.length, reached: l.filter(d => reached(d.status)).length, exchanged: n.exchanged, n, list: l};
  }
  const order = (a, b) => ST[b.status][0] - ST[a.status][0] || a.dom.localeCompare(b.dom);
  const cov = s => s.exchanged ? "c-live" : s.reached ? "c-reached" : "c-none";
  const covTxt = s => s.exchanged ? "has a live exchange" : s.reached ? "domains reached, none live yet" : "nobody reached yet";
  const vol = v => { const n = Number(v || 0); return n >= 1000 ? (n / 1000).toFixed(n % 1000 ? 1 : 0) + "k" : String(n); };
  // a box matches a search by its own domains, its name or its keywords
  const hitBox = id => { if (!S.q) return false; const b = boxOf(id);
    return S.doms.some(d => d.box === id && d.dom.includes(S.q)) || (!!b && [b.name, ...b.kws.map(k => k[0])].some(w => String(w).toLowerCase().includes(S.q))); };
  function boxHtml(b, o = {}) {
    // a sub-group shows its top keyword, any other box its top three; a box without keywords shows its header text
    const s = stats(b.id), pct = s.all ? Math.round(100 * s.reached / s.all) : 0, kw = o.grp ? [] : b.kws, lines = kw.length ? [] : descLines(b), nk = b.parent ? 1 : 3;
    const n = kidsOf(b.id).length;
    return `<div class="cm-box k-${esc(b.kind)} ${cov(s)}${o.grp ? " is-grp" : ""}${hitBox(b.id) ? " hit" : ""}${S.open === b.id ? " open" : ""}" data-box="${esc(b.id)}"${o.node ? ` data-node="${esc(b.id)}"` : ""}${o.style ? ` style="${o.style}"` : ""}
        role="button" tabindex="0" aria-expanded="${S.open === b.id}" aria-label="${esc(b.name)}: ${s.all} domains, ${s.reached} reached, ${s.exchanged} live · ${covTxt(s)}">
      <div class="cm-h"><span class="cm-n">${b.kind === "star" ? "★ " : ""}${esc(b.name)}</span>${o.tag ? `<span class="cm-k">${esc(o.tag)}</span>` : ""}</div>
      <div class="cm-bd">
        ${lines.length ? `<ul class="cm-d">${lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
        ${kw.length ? `<table class="cm-kw"><tbody>${kw.slice(0, nk).map(k => `<tr><td title="${esc(k[0])}">${esc(k[0])}</td><td>${vol(k[1])}</td></tr>`).join("")}</tbody></table>
          ${kw.length > nk ? `<p class="cm-more">+${kw.length - nk} more keyword${kw.length - nk > 1 ? "s" : ""}</p>` : ""}` : ""}
        ${o.grp ? `<p class="cm-more">${n} group${n > 1 ? "s" : ""} below · totals of all of them</p>` : ""}
        <div class="cm-pb" title="${s.reached} of ${s.all} domains reached (${pct}%)"><i style="width:${pct}%"></i></div>
        <div class="cm-st"><span><b>${s.all}</b>domains</span><span><b>${s.reached}</b>reached</span><span class="lv"><b>${s.exchanged}</b>live</span></div>
      </div>
    </div>`;
  }
  function binHtml(id, label) {
    const s = stats(id);
    return `<button type="button" class="cm-bin${hitBox(id) ? " hit" : ""}${S.open === id ? " open" : ""}" data-box="${esc(id)}" aria-expanded="${S.open === id}" aria-label="${esc(label)}: ${s.all} domains, ${s.reached} reached">
      <span>${esc(label)}</span><b>${s.all}</b></button>`;
  }
  function keyHtml() {
    const ln = c => `<svg width="22" height="8" aria-hidden="true"><path d="M1 4H21" class="${c}"/></svg>`;
    return `<div class="cm-key">
        <span><i class="sw k-line"></i>Green: same line (broader above, narrower below)</span>
        <span><i class="sw k-adj"></i>Yellow: adjacent (same job, a different kind of tool)</span>
        <span><i class="sw k-star"></i>★ ${esc(ours())}'s category</span>
        <span class="cm-wl">${ln("ln")}The line, top to bottom</span><span class="cm-wl">${ln("adj")}Adjacent</span>
      </div>
      <div class="cm-key"><span>Bar under each box:</span><span><i class="c-live"></i>Live exchange</span><span><i class="c-reached"></i>Reached, none live</span><span><i class="c-none"></i>Nobody reached</span></div>`;
  }
  function draw() {
    if (!$("cmCanvas")) return;
    $("cmNone").hidden = !!S.cm; $("cmCanvas").hidden = !S.cm;
    if (!S.cm) { $("cmNone").innerHTML = `<b>No cluster map for this client yet</b><span>The map is built from the client's Content Plan workbook (its "Category Map" sheet). Share the workbook and it gets imported; the domains then fill in by themselves.</span>`;
      $("cmDrawer").hidden = true; return; }
    const L = S.lay, cells = [];
    L.bands.forEach((bd, i) => {
      const row = i + 1;
      cells.push(`<div class="cm-bg" style="grid-row:${row}" aria-hidden="true"></div><div class="cm-band" style="grid-row:${row}">${esc(bd.label)}</div>`);
      for (const b of bd.boxes) {
        const pos = `grid-row:${row};grid-column:${L.slot(b) + 2} / span ${L.span(b)}`, kids = kidsOf(b.id);
        cells.push(kids.length
          ? `<div class="cm-grp" data-node="${esc(b.id)}" style="${pos}">${boxHtml(b, {grp: true})}<div class="cm-subs">${kids.map(k => boxHtml(k)).join("")}</div></div>`
          : boxHtml(b, {node: true, style: pos}));
      }
    });
    $("cmCanvas").innerHTML = `<div class="cm-map" style="grid-template-columns:var(--cm-band) repeat(${L.slots},minmax(var(--cm-col),1fr))">
        <svg class="cm-wires" aria-hidden="true"></svg>${cells.join("")}</div>
      <div class="cm-bins">${binHtml("unplaced", "Not placed yet")}</div>
      ${keyHtml()}`;
    apply(); wire(); drawDrawer();
  }
  // lines between boxes: an SVG under the boxes, redrawn whenever the map changes size
  function wire() {
    const map = $("cmCanvas") && $("cmCanvas").querySelector(".cm-map"), svg = map && map.querySelector(".cm-wires");
    if (!svg || !S.lay) return;
    const W = map.offsetWidth, H = map.offsetHeight;
    svg.setAttribute("width", W); svg.setAttribute("height", H); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const at = id => { const el = map.querySelector(`[data-node="${CSS.escape(id)}"]`); return el && {x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight}; };
    const out = [];
    for (const e of S.lay.edges) {
      const a = at(e.from), b = at(e.to); if (!a || !b) continue;
      const k = e.adj ? "adj" : "ln", on = S.open && (S.open === e.from || S.open === e.to) ? " on" : "";
      if (e.side) {  // same band: a dashed tie between the two headers
        const y = b.y + 16, right = b.x > a.x;
        out.push(`<path class="${k}${on}" d="M${right ? a.x + a.w : a.x} ${y}H${right ? b.x : b.x + b.w}"/>`);
        continue;
      }
      const sx = a.x + a.w / 2, sy = a.y + a.h, tx = b.x + b.w / 2, ty = b.y, my = Math.max(sy + 8, ty - 19);
      const d = `M${sx} ${sy}V${my}H${tx}V${ty - 6}`;
      out.push(`<path class="${k}${on}" d="${d}"/>${e.adj ? "" : `<path class="fl" d="${d}"/>`}<path class="ah ${k}${on}" d="M${tx - 4.5} ${ty - 8}L${tx + 4.5} ${ty - 8}L${tx} ${ty - 1}Z"/>`);
    }
    svg.innerHTML = out.join("");
  }

  // ---------- drawer: one box's domains ----------
  function moveOpts() {
    const o = [];
    for (const bd of S.lay.bands) for (const b of bd.boxes) { o.push([b.id, b.name]); kidsOf(b.id).forEach(k => o.push([k.id, b.name + " › " + k.name])); }
    return [...o, ["unplaced", "Not placed yet"]];
  }
  function drawDrawer() {
    const d = $("cmDrawer"); if (!S.open) { d.hidden = true; return; }
    const id = S.open, b = boxOf(id), s = stats(id), grp = kidsOf(id).length > 0;
    const f = S.filter, list = s.list.filter(x => f === "all" || (f === "reached" ? reached(x.status) : x.status === f)).sort(order);
    const opts = moveOpts();
    const tab = (k, l, n) => `<button type="button" class="tb" data-f="${k}" aria-pressed="${f === k}">${l} <b>${n}</b></button>`;
    const chip = k => `<button type="button" class="tb st s-${k}" data-f="${k}" aria-pressed="${f === k}"${s.n[k] ? "" : " data-zero"} title="${esc(ST[k][2])}"><i></i>${ST[k][1]} <b>${s.n[k]}</b></button>`;
    const page = b && b.kws.some(k => k[3]);
    d.hidden = false; d.classList.toggle("at-left", S.side === "left");
    d.innerHTML = `<div class="dr-h"><div><p class="eyebrow">${esc(kindLabel(b))}</p><h3>${b && b.kind === "star" ? "★ " : ""}${esc(nameOf(id))}</h3></div>
        <button type="button" class="dr-x" data-close aria-label="Close" title="Close (Esc)">×</button></div>
      <div class="dr-n"><span><b>${s.all}</b> domains</span><span><b>${s.reached}</b> reached</span><span><b>${s.exchanged}</b> live</span>${grp ? `<span class="muted">incl. its ${kidsOf(id).length} groups</span>` : ""}</div>
      <div class="tabs">${tab("all", "All", s.all)}${tab("reached", "Reached", s.reached)}${ORDER.map(chip).join("")}</div>
      <div class="dr-l">${list.length ? list.map(x => `<div class="dr-r s-${x.status}">
          <div class="dr-a"><i></i><b>${esc(x.dom)}</b><span class="pill" title="${esc(ST[x.status][2])}">${ST[x.status][1]}</span></div>
          ${grp && x.box !== id ? `<div class="dr-in">In ${esc(nameOf(x.box))}</div>` : ""}
          <div class="dr-b">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener" title="${esc(x.url)}">${esc(x.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 70))}</a>` : `<span class="muted">No article URL</span>`}</div>
          <div class="dr-c"><span>${esc([x.cat, x.people ? x.people + " people" : "", x.note].filter(Boolean).join(" · "))}</span>
            <label class="mv" title="${esc(x.manual ? "Moved by hand" : "Placed automatically: " + x.auto.how)}">${x.manual ? "Moved to" : "Move to"}
              <select data-mv="${esc(x.dom)}"><option value="">Auto · ${esc(nameOf(x.auto.id, true))}</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${(x.manual ? x.box : "") === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label></div></div>`).join("")
        : `<p class="muted" style="padding:12px 2px">No domains here.</p>`}</div>
      ${b && (b.kws.length || b.notes.length || descLines(b).length) ? `<details class="dr-k"><summary>Keywords and notes from the Category Map</summary>
        ${descLines(b).map(l => `<p class="small">${esc(l)}</p>`).join("")}
        ${b.kws.length ? `<table><thead><tr><th>Keyword</th><th>Vol (US)</th><th>KD · DR</th>${page ? "<th>Page</th>" : ""}</tr></thead><tbody>${b.kws.map(k => `<tr><td>${esc(k[0])}</td><td>${Number(k[1] || 0).toLocaleString()}</td><td>${esc(k[2])}</td>${page ? `<td>${esc(k[3])}</td>` : ""}</tr>`).join("")}</tbody></table>` : ""}
        ${b.notes.map(n => `<p class="small muted">${esc(n)}</p>`).join("")}</details>` : ""}`;
  }

  // ---------- zoom (− / +) and events ----------
  function apply() { $("cmCanvas").style.zoom = S.scale; }
  const zoomBy = d => { S.scale = Math.min(1.4, Math.max(.6, Math.round((S.scale + d) * 10) / 10)); apply(); wire(); };
  function bind() {
    $("cmIn").onclick = () => zoomBy(.1); $("cmOut").onclick = () => zoomBy(-.1);
    $("cmQ").addEventListener("input", e => { S.q = e.target.value.trim().toLowerCase(); draw();
      if (!S.q || !S.cm) { $("cmQn").textContent = ""; return; }
      const m = S.doms.find(d => d.dom.includes(S.q)), kb = S.cm.boxes.filter(b => hitBox(b.id)).length;
      $("cmQn").textContent = m ? `${m.dom} is in: ${nameOf(m.box, true)}` : kb ? `${kb} cluster${kb > 1 ? "s" : ""} match` : "No domain or keyword matches"; });
    // click a box: open its domains; click the same box again: close. The drawer opens on the side away from the box,
    // so the box stays in view (and clickable) while its list is open.
    const openBox = (id, el) => {
      if (S.open === id) S.open = null;
      else { S.open = id; S.filter = "all"; const r = el.getBoundingClientRect();
        S.side = innerWidth > 760 && r.left + r.width / 2 > innerWidth * .55 ? "left" : "right"; }
      draw();
      const again = $("cmCanvas").querySelector(`[data-box="${CSS.escape(id)}"]`); if (again) again.focus({preventScroll: true});
    };
    $("cmCanvas").addEventListener("click", e => { const b = e.target.closest("[data-box]"); if (b) openBox(b.dataset.box, b); });
    $("cmCanvas").addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("div[data-box]")) { e.preventDefault(); openBox(e.target.dataset.box, e.target); } });
    const close = () => { const id = S.open; S.open = null; draw(); const b = id && $("cmCanvas").querySelector(`[data-box="${CSS.escape(id)}"]`); if (b) b.focus({preventScroll: true}); };
    $("cmDrawer").addEventListener("click", e => { if (e.target.closest("[data-close]")) { close(); return; }
      const t = e.target.closest("[data-f]"); if (t) { S.filter = t.dataset.f; drawDrawer(); } });
    $("cmDrawer").addEventListener("change", e => { const s = e.target.closest("[data-mv]"); if (s) move(s.dataset.mv, s.value || null); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && S.open) close(); });
    if (window.ResizeObserver) new ResizeObserver(() => wire()).observe($("cmCanvas"));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => wire());
  }
  async function move(dom, to) {
    const d = S.doms.find(x => x.dom === dom); if (!d) return;
    const target = to && to !== d.auto.id ? to : null;  // moving back to its automatic box clears the hand placement
    const prev = {box: d.box, manual: d.manual}, key = S.key;
    d.box = target || d.auto.id; d.manual = !!target; draw();
    const done = `${dom} → ${nameOf(d.box, true)}${target ? "" : " (automatic)"}`;   // read now: another client may be open when the save ends
    try { await saveAssign(dom, target); flash(done); }
    catch (e) { d.box = prev.box; d.manual = prev.manual; if (S.key === key) draw(); alert("Not saved: " + (e.message || e)); }
  }
  function flash(t) { const f = $("cmFlash"); f.textContent = t; f.hidden = false; clearTimeout(f._t); f._t = setTimeout(() => f.hidden = true, 2600); }

  let bound = false;
  return {
    show(key, plan, tracker, site) {
      if (!bound) { bind(); bound = true; }
      load(key, plan, tracker, site); draw();
      // on a narrow screen the map scrolls sideways: start with the ★ column in the middle
      const v = $("cmView"), star = S.cm && S.cm.boxes.find(b => b.kind === "star"), el = star && $("cmCanvas").querySelector(`[data-node="${CSS.escape(star.id)}"]`);
      if (v && el && v.scrollWidth > v.clientWidth) v.scrollLeft = (el.offsetLeft + el.offsetWidth / 2) * S.scale - v.clientWidth / 2;
    },
  };
})();
