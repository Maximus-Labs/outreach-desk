// Domain Rating growth for one client (internal Monitoring page only, never client.html).
// Mounts into #client-dr on monitor.html?c=<slug>. Data: Supabase sheet_tabs row "dr:<key>", rows.weeks = [[YYYY-MM-DD, DR], ...].
(() => {
  const KEYS = {  // Monitoring slug -> [dr key, domain]
    "luca": ["luca", "ask-luca.com"], "easywebinar": ["easywebinar", "easywebinar.com"], "versatile-club": ["versatile", "versatile.club"],
    "oliv-ai": ["oliv", "oliv.ai"], "maximuslabs": ["maximuslabs", "maximuslabs.ai"], "teamvoy": ["teamvoy", "teamvoy.com"],
    "fundwell": ["fundwell", "fundwell.com"]};
  const slug = new URLSearchParams(location.search).get("c") || "";
  if (!KEYS[slug]) return;
  const [key, dom] = KEYS[slug];
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const fmtD = d => { const t = new Date(d + "T00:00:00"); return isNaN(t) ? d : t.toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"}); };
  const r1 = v => Math.round(v * 10) / 10;

  const css = document.createElement("style");
  css.textContent = `
.drg { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-card); padding: 18px; display: grid; gap: 14px; min-width: 0 }
.drg-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px }
.drg-head h3 { margin: 0; font-size: 15px; font-weight: 600 } .drg-head .seg button { padding: 5px 11px; font-size: 12.5px }
.drg-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px }
.drg-tile { border-radius: 12px; border: 1px solid var(--line); background: var(--raised); color: var(--text2); padding: 12px 14px 13px; display: grid; gap: 8px; min-width: 0; font-size: 12.5px; line-height: 1.25 }
.drg-tile b { font-family: var(--mono); font-size: 26px; font-weight: 500; letter-spacing: -.02em; color: var(--text); line-height: 1.2 }
.drg-tile b.up { color: var(--good) } .drg-tile small { font-family: var(--sans); font-size: 12px; font-weight: 400; color: var(--text3); letter-spacing: 0 }
.drg-plot { position: relative; min-width: 0 }
.drg-plot svg { display: block; width: 100%; height: 250px; overflow: visible; touch-action: pan-y }
.drg-plot .ax { font-family: var(--mono); font-size: 10.5px; fill: var(--text3) }
.drg-plot .grid { stroke: var(--line-soft, #1f1f1f); stroke-width: 1 } .drg-plot .base { stroke: var(--line); stroke-width: 1 }
.drg-plot .ln { fill: none; stroke: var(--sky); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke }
.drg-plot .ar { fill: var(--sky); fill-opacity: .08 } .drg-plot .xh { stroke: var(--text3); stroke-width: 1; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke }
.drg-plot .dot { fill: var(--sky); stroke: var(--surface); stroke-width: 2 }
.drg-tip { position: absolute; top: 0; pointer-events: none; background: var(--ground, #080808); border: 1px solid var(--line); border-radius: 10px; padding: 9px 11px; font-size: 12.5px; display: grid; gap: 3px; white-space: nowrap; box-shadow: 0 6px 20px rgba(0,0,0,.45); z-index: 2; color: var(--text2) }
.drg-tip b { font-family: var(--mono); font-weight: 500; color: var(--text) }
.drg-tbl { overflow: auto; max-height: 360px; border: 1px solid var(--line); border-radius: 12px }
.drg-tbl table { width: 100%; border-collapse: collapse; font-size: 13px }
.drg-tbl th { position: sticky; top: 0; background: var(--raised); text-align: left; font-weight: 500; color: var(--text3); padding: 8px 12px; border-bottom: 1px solid var(--line) }
.drg-tbl td { padding: 7px 12px; border-bottom: 1px solid var(--line-soft); font-family: var(--mono); font-variant-numeric: tabular-nums; color: var(--text) }
.drg-tbl td:first-child { font-family: var(--sans) } .drg-tbl .z { color: var(--text3) } .drg-tbl .up { color: var(--good) } .drg-tbl .dn { color: var(--bad) }
.drg-foot { font-size: 12px; color: var(--text3) }
.drg-none { font-size: 13px; color: var(--text2) }
@media (max-width: 900px) { .drg-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)) } }
@media (max-width: 480px) { .drg { padding: 14px 12px } .drg-tile b { font-size: 21px } .drg-plot svg { height: 200px } }`;
  document.head.appendChild(css);

  let row = null, table = false;
  const NS = "http://www.w3.org/2000/svg";

  function draw(box) {
    const pts = row && row.rows ? (row.rows.weeks || []).filter(x => x && x[0] && x[1] != null).map(x => [x[0], +x[1]]).sort((a, b) => a[0] < b[0] ? -1 : 1) : [];
    const head = `<div class="drg-head"><h3>Domain Rating growth</h3>${pts.length ? `<div class="seg" role="group" aria-label="Chart or table">
      <button type="button" data-v="chart" aria-pressed="${!table}" aria-selected="${!table}">Chart</button><button type="button" data-v="table" aria-pressed="${table}" aria-selected="${table}">Table</button></div>` : ""}</div>`;
    if (!pts.length) {
      const one = window.DR && window.DR[dom] != null ? ` Latest single DR we have: <b class="num">${window.DR[dom]}</b>.` : "";
      box.innerHTML = `<div class="drg">${head}<p class="drg-none">No DR history yet — weekly Ahrefs pull pending.${one}</p></div>`; return;
    }
    const v = row.rows, first = pts[0], last = pts[pts.length - 1], peak = pts.reduce((a, b) => b[1] > a[1] ? b : a), ch = r1(last[1] - first[1]);
    const tiles = `<div class="drg-tiles"><div class="drg-tile">DR now<b>${last[1]}</b></div>
      <div class="drg-tile">Start · ${fmtD(first[0])}<b>${first[1]}</b></div>
      <div class="drg-tile">Change<b class="${ch > 0 ? "up" : ""}">${ch > 0 ? "+" : ""}${ch}</b></div>
      <div class="drg-tile">Peak<b>${peak[1]} <small>${fmtD(peak[0])}</small></b></div></div>`;
    const foot = `<div class="drg-foot">${esc(v.domain || dom)} · weekly Domain Rating by Ahrefs · ${fmtD(first[0])} to ${fmtD(last[0])}${v.pulled ? " · pulled " + esc(v.pulled) : ""}</div>`;
    if (table) {
      const body = pts.slice().reverse().map((p, i, a) => { const prev = a[i + 1], d = prev ? r1(p[1] - prev[1]) : 0;
        return `<tr><td>${fmtD(p[0])}</td><td>${p[1]}</td><td class="${d > 0 ? "up" : d < 0 ? "dn" : "z"}">${d ? (d > 0 ? "+" : "") + d : "0"}</td></tr>`; }).join("");
      box.innerHTML = `<div class="drg">${head}${tiles}<div class="drg-tbl"><table><thead><tr><th>Week of</th><th>DR</th><th>Change</th></tr></thead><tbody>${body}</tbody></table></div>${foot}</div>`;
    } else {
      box.innerHTML = `<div class="drg">${head}${tiles}<div class="drg-plot"></div>${foot}</div>`;
      chart(box.querySelector(".drg-plot"), pts, peak);
    }
    box.querySelectorAll(".seg button").forEach(b => b.onclick = () => { table = b.dataset.v === "table"; draw(box); });
  }

  function chart(plot, pts, peak) {
    const W = Math.max(320, plot.clientWidth || 800), H = plot.querySelector ? (window.matchMedia("(max-width: 480px)").matches ? 200 : 250) : 250;
    const L = 34, R = 10, T = 10, B = 24, max = Math.max(10, Math.ceil(peak[1] / 10) * 10);
    const t0 = Date.parse(pts[0][0]), t1 = Math.max(t0 + 1, Date.parse(pts[pts.length - 1][0]));
    const x = d => L + (W - L - R) * ((Date.parse(d) - t0) / (t1 - t0)), y = val => T + (H - T - B) * (1 - val / max);
    let s = "";
    for (const f of [0, .25, .5, .75, 1]) { const val = Math.round(max * f), yy = y(val).toFixed(1);
      s += `<line class="${f ? "grid" : "base"}" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text class="ax" x="${L - 8}" y="${+yy + 3.5}" text-anchor="end">${val}</text>`; }
    const m = new Date(pts[0][0] + "T00:00:00"); m.setDate(1); m.setMonth(m.getMonth() + 1);
    const step = W < 520 ? 3 : 2;
    for (; m.getTime() <= t1; m.setMonth(m.getMonth() + step)) {
      const iso = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-01`;
      s += `<text class="ax" x="${x(iso).toFixed(1)}" y="${H - 6}" text-anchor="middle">${m.toLocaleDateString("en-GB", {month: "short"})}${m.getMonth() === 0 ? " " + String(m.getFullYear()).slice(2) : ""}</text>`; }
    const line = pts.map(p => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" L");
    const lx = x(pts[pts.length - 1][0]).toFixed(1), ly = y(pts[pts.length - 1][1]).toFixed(1);
    s += `<path class="ar" d="M${x(pts[0][0]).toFixed(1)},${y(0)} L${line} L${lx},${y(0)} Z"/><path class="ln" d="M${line}"/>
      <circle class="dot" cx="${lx}" cy="${ly}" r="4.5"/><line class="xh" y1="${T}" y2="${y(0)}" visibility="hidden"/><circle class="dot hov" r="4.5" visibility="hidden"/>
      <rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/>`;
    plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="Domain Rating weekly, ${pts[0][1]} to ${pts[pts.length - 1][1]}">${s}</svg><div class="drg-tip" hidden></div>`;
    const svg = plot.firstChild, tip = plot.lastChild, xh = svg.querySelector(".xh"), dot = svg.querySelector(".hov"), hit = svg.querySelector(".hit");
    const move = e => { const b = svg.getBoundingClientRect(), px = (e.clientX - b.left) * W / b.width;
      let best = pts[0]; for (const p of pts) if (Math.abs(x(p[0]) - px) < Math.abs(x(best[0]) - px)) best = p;
      const bx = x(best[0]), by = y(best[1]);
      xh.setAttribute("x1", bx); xh.setAttribute("x2", bx); xh.setAttribute("visibility", "visible");
      dot.setAttribute("cx", bx); dot.setAttribute("cy", by); dot.setAttribute("visibility", "visible");
      tip.hidden = false; tip.innerHTML = `<span>Week of ${fmtD(best[0])}</span><span>DR <b>${best[1]}</b></span>`;
      const tw = tip.offsetWidth, px2 = bx * b.width / W;
      tip.style.left = Math.min(Math.max(px2 + 12 + tw > b.width ? px2 - tw - 12 : px2 + 12, 0), Math.max(0, b.width - tw)) + "px"; };
    const out = () => { tip.hidden = true; xh.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); };
    hit.addEventListener("pointermove", move); hit.addEventListener("pointerdown", move); hit.addEventListener("pointerleave", out);
  }

  const mount = () => document.getElementById("client-dr");
  (async () => {
    for (let i = 0; i < 100 && !(window.__me && mount()); i++) await new Promise(r => setTimeout(r, 200));  // wait for Shell sign-in
    const me = window.__me || {}, box = mount();
    if (!box || me.role !== "admin") return;   // internal team only
    try { const {data, error} = await SB.from("sheet_tabs").select("rows,updated_at").eq("tab", "dr:" + key).maybeSingle(); if (error) throw error; row = data; }
    catch (e) { box.innerHTML = `<div class="drg"><div class="drg-head"><h3>Domain Rating growth</h3></div><p class="drg-none">Could not load DR history: ${esc(e.message || e)}</p></div>`; return; }
    draw(box);
    let w = innerWidth; addEventListener("resize", () => { if (Math.abs(innerWidth - w) > 40 && !table) { w = innerWidth; draw(box); } });
  })();
})();
