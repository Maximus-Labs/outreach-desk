// Prompt visibility view of the Outreach Tracker (tracker.html?v=prompts).
// Left: one compact card per priority prompt (own scroll). Right: the cited URLs of the picked prompt, each with the
// domain's outreach status from the tracker rows + the exchange rows. Read-only; everything is recomputed on each load.
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const host = u => String(u || "").toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  const norm = u => String(u || "").toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[?#]/)[0].replace(/\/+$/, "");
  const lines = s => String(s || "").split(/\n+/).map(x => x.trim()).filter(Boolean);
  const safe = u => /^https?:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "";
  const num = v => { if (v == null || v === "") return null; const n = Number(v); return isFinite(n) ? n : null; };
  const pct = v => v == null ? "–" : (Math.abs(v) >= 10 || v === 0 ? Math.round(v) : Math.round(v * 10) / 10) + "%";
  const pos = v => v == null ? "–" : (Math.round(v * 10) / 10).toFixed(1);
  const dShort = d => { if (!d) return ""; const t = new Date(String(d).length <= 10 ? d + "T00:00:00" : d); return isNaN(t) ? String(d) : t.toLocaleDateString([], {day: "numeric", month: "short"}); };
  // a partner's page counts as live with the same rule as the worker (metrics.side): ok, or unreachable after an earlier ok
  const theirLive = chk => !!chk && (chk.their === "ok" || (chk.their === "unreachable" && !!chk.their_ok_at));
  const find = (map, h) => { let x = h; while (x && x.includes(".")) { if (map[x]) return map[x]; x = x.slice(x.indexOf(".") + 1); } return null; };
  const ST = {ours: "Ours", exch: "Exchanged", agreed: "Agreed", replied: "Replied", pitched: "Pitched", none: "Not pitched"};
  const ST_HELP = {ours: "the client's own page", exch: "partner domain from a link exchange (or tracker stage Article live)", agreed: "they agreed to the exchange, nothing live yet",
    replied: "they replied (see the reply outcome on hover)", pitched: "emailed, no reply yet", none: "not emailed yet, or not in the outreach tracker"};

  // per client: tracker rows by domain + exchange rows by partner domain
  function clientCtx(trkRows, exRows) {
    const by = {};
    if (trkRows && trkRows.length > 1) {
      const h = trkRows[0], iS = h.indexOf("Stage"), iO = h.indexOf("Reply outcome"), iT = h.indexOf("Target URL (their article)");
      for (const r of trkRows.slice(1)) { const d = host(r[0]); if (!d) continue;
        by[d] = {stage: iS >= 0 ? r[iS] || "" : "", outcome: iO >= 0 ? r[iO] || "" : "", target: iT >= 0 ? lines(r[iT]).map(norm) : []}; }
    }
    const ex = {};
    for (const x of exRows || []) { const d = host(x.partner); if (!d) continue;
      const e = ex[d] = ex[d] || {live: false, checked: false, pages: new Set(), livePages: new Set(), at: ""};
      const live = theirLive(x.check); e.live = e.live || live; e.checked = e.checked || !!(x.check && x.check.their);
      if (x.check && x.check.at) e.at = String(x.check.at).slice(0, 10);
      for (const u of lines(x.their_url)) { e.pages.add(norm(u)); if (live) e.livePages.add(norm(u)); } }
    return {by, ex, hasTracker: !!(trkRows && trkRows.length > 1)};
  }
  function statusOf(u, ctx, own) {
    const d = host(u.domain || u.url), n = norm(u.url);
    if (u.ours === true || own.has(d)) return {k: "ours", label: ST.ours, why: "The client's own page", our: true};
    const e = find(ctx.ex, d), t = find(ctx.by, d);
    if (e) { const page = e.pages.has(n), our = e.livePages.has(n);
      return {k: "exch", label: e.live ? "Exchanged · live" : "Exchanged", our, page,
        why: `Link exchange partner. Their page linking us: ${e.live ? "live" : e.checked ? "link not found" : "not checked yet"}${e.at ? " (checked " + e.at + ")" : ""}.` +
          (page ? " This cited URL is that page." : " This cited URL is a different page on their site, so it is not counted as our link.")}; }
    if (t && t.stage === "Article live") { const page = t.target.includes(n);
      return {k: "exch", label: "Exchanged · live", our: page, page, why: "Tracker stage: Article live." + (page ? " This cited URL is the page we targeted." : " This cited URL is a different page on their site, so it is not counted as our link.")}; }
    if (t && (t.stage === "Accepted" || /agreed/i.test(t.outcome))) return {k: "agreed", label: ST.agreed, why: "Tracker: " + (t.outcome || t.stage)};
    if (t && t.stage === "Replied") return {k: "replied", label: ST.replied, why: "Reply outcome: " + (t.outcome || "not classified")};
    if (t && t.stage === "Outreached") return {k: "pitched", label: ST.pitched, why: "Emailed, no reply yet"};
    return {k: "none", label: ST.none, why: t ? "In the tracker, not emailed yet" : ctx.hasTracker ? "Not in the outreach tracker" : "No tracker copied for this client"};
  }

  // tabs: sheet_tabs rows of "prompts:<key>"; trk: {key: tracker rows}; ex: {key: exchange rows}; names: {key: client name}
  function build(tabs, trk, ex, names) {
    const cards = [], meta = [];
    for (const d of tabs || []) {
      const k = d.tab.slice(8), rows = d.rows || {}, ctx = clientCtx(trk[k], ex[k]);
      const own = new Set(); for (const p of rows.prompts || []) for (const u of p.urls || []) if (u.ours === true) own.add(host(u.domain || u.url));
      meta.push({k, name: names[k] || k, at: rows.at || "", urlsAt: rows.urls_at || rows.at || "", window: rows.window || "", urlsWindow: rows.urls_window || "", tag: rows.tag || "", updated: d.updated_at || ""});
      const roi = rows.roi && (rows.roi.pages || []).length ? rows.roi : null; meta[meta.length - 1].roi = roi;
      for (const p of rows.prompts || []) {
        const vis = num(p.visibility_pct) ?? (num(p.visibility) == null ? null : num(p.visibility) <= 1 ? num(p.visibility) * 100 : num(p.visibility));
        const urls = (p.urls || []).filter(u => u && u.url).map(u => ({...u, st: statusOf(u, ctx, own)}));
        const mine = urls.filter(u => u.st.our), chats = num(p.chats);
        const men = num(p.mention_count) ?? (vis == null || chats == null ? null : Math.round(vis * chats / 100));   // answers that name the brand = visibility x answers (same as MaxVisibility's mention_count)
        cards.push({id: p.id || k + ":" + cards.length, k, own: names[k] || k, text: String(p.prompt || ""), vis, sov: num(p.sov_pct), pos: num(p.avg_position) ?? num(p.position),
          chats, men, tags: (p.tags || []).filter(t => t && (t.name || t.group)).map(t => ({group: String(t.group || ""), name: String(t.name || ""), color: String(t.color || "")})),
          roi: roi ? roi.pages.filter(x => (x.prompts || {})[p.id] > 0).map(x => ({...x, n: x.prompts[p.id]})).sort((a, b) => b.n - a.n) : null,
          urls, ourN: mine.length, ourCit: mine.reduce((a, u) => a + (num(u.citations) || 0), 0)});
      }
    }
    cards.sort((a, b) => (b.vis ?? -1) - (a.vis ?? -1) || a.text.localeCompare(b.text));
    // tags every prompt shares say nothing on a card; the rest, rarest first
    const tk = t => t.group + "\u0000" + t.name, freq = {};
    for (const c of cards) for (const t of c.tags) freq[tk(t)] = (freq[tk(t)] || 0) + 1;
    const common = cards.length > 1 ? (cards[0].tags || []).filter(t => freq[tk(t)] === cards.length) : [];
    const isCommon = new Set(common.map(tk));
    for (const c of cards) c.cardTags = c.tags.filter(t => !isCommon.has(tk(t))).sort((a, b) => freq[tk(a)] - freq[tk(b)] || a.group.localeCompare(b.group));
    return {cards, meta, common};
  }

  let M = null, host$ = null, opt = {}, sel = null;
  const tagText = t => t.group + ": " + t.name;
  const cardTags = c => { const main = ["Job", "Slot"].map(g => c.tags.find(t => t.group === g)).filter(Boolean); return main.length ? main : c.cardTags.slice(0, 2); };   // topic and slot; other clients' tag groups fall back to their rarest two
  const stat = (label, val, help) => `<span class="pvc-s" title="${esc(help)}"><b>${esc(val)}</b><small>${esc(label)}</small></span>`;
  function cardHtml(c) {
    const tags = cardTags(c);
    return `<button type="button" class="pvc${c.ourN ? " has-our" : ""}" data-id="${esc(c.id)}" aria-pressed="${c.id === sel}" title="${esc(c.text)}">
      <span class="pvc-q">${opt.all ? `<b>${esc(c.own)}</b> · ` : ""}${esc(c.text)}</span>
      <span class="pvc-m">${stat("Visibility", pct(c.vis), "Share of AI answers that name the brand")}${stat("SOV", pct(c.sov), "Share of voice")}${stat("Position", pos(c.pos), "Average position when named")}${stat("Brand mentions", c.men == null ? "–" : String(c.men), c.men == null ? "Not loaded" : `Named in ${c.men} of ${c.chats ?? "–"} AI answers`)}</span>
      <span class="pvc-l"><span title="The most cited URLs for this prompt; ours = the client's own pages, or a partner's page from a live link exchange">Top ${c.urls.length} URLs</span><span class="pvc-o${c.ourN ? " on" : ""}">${c.ourN ? `${c.ourN} ours · ${c.ourCit} citation${c.ourCit === 1 ? "" : "s"}` : "none ours"}</span></span>
      ${c.roi ? `<span class="pvc-l roi-c" title="Articles with our live exchange link that AI used as a source for this prompt"><span>Exchange articles</span><span class="pvc-o${c.roi.length ? " on" : ""}">${c.roi.length ? `${c.roi.length} used · ${sum(c.roi, x => x.n)} time${sum(c.roi, x => x.n) === 1 ? "" : "s"}` : "not used"}</span></span>` : ""}
      ${tags.length ? `<span class="pvc-t" title="${esc(c.tags.map(tagText).join(" · "))}">${tags.map(t => esc(t.name)).join(" · ")}</span>` : ""}</button>`;
  }
  function visible() {
    const q = String(opt.q || "").trim().toLowerCase(); if (!q) return M.cards;
    return M.cards.filter(c => (c.text + " " + c.own + " " + c.tags.map(t => t.group + " " + t.name).join(" ")).toLowerCase().includes(q));
  }
  function renderList() {
    const list = visible(), el = host$.querySelector(".pv-cards");
    el.innerHTML = list.length ? list.map(cardHtml).join("") : `<div class="pv-none">No prompt matches “${esc(opt.q)}”.</div>`;
    host$.querySelector(".pv-n").textContent = list.length === M.cards.length ? `${M.cards.length} prompts` : `${list.length} of ${M.cards.length} prompts`;
  }
  // Exchange ROI: how often AI answers cite the partner articles that carry our live link, counted from the day the link went live
  const sum = (a, f) => a.reduce((n, x) => n + (f(x) || 0), 0), one = n => (Math.round(n * 10) / 10).toString();
  const linkTo = x => { const h = safe(x.url); return h ? `<a href="${esc(h)}" target="_blank" rel="noopener noreferrer" title="${esc(x.url)}">${esc(String(x.url).replace(/^https?:\/\/(www\.)?[^/]+/i, "") || "/")}</a>` : esc(x.url); };
  function roiAll(r, who) {
    if (!r) return "";
    const by = {}, txt = {}; for (const x of r.pages) for (const [id, n] of Object.entries(x.prompts || {})) { by[id] = (by[id] || 0) + n; txt[id] = txt[id] || (x.texts || {})[id] || ""; }
    const ids = Object.keys(by).sort((a, b) => by[b] - by[a]), tot = sum(r.pages, x => x.answers), cited = r.pages.filter(x => x.answers > 0).length, pri = new Set(M.cards.map(c => c.id));
    return `<h3 class="roi-h">${esc(who)}Exchange ROI <small>articles with our live link, counted since the link went live (last 30 days)</small></h3>
      <div class="pvp-k">${tile("Used as source", String(tot), "Times an AI answer used one of these articles as a source")}${tile("Cited in text", String(sum(r.pages, x => x.named)), "Times the answer text itself links to one of these articles")}${tile("Avg per article", one(tot / r.pages.length), `Used as source: ${tot} / ${r.pages.length} live articles`)}
        ${tile("Avg per prompt", ids.length ? one(sum(ids, i => by[i]) / ids.length) : "0", "Used as source, per prompt, over the prompts where AI used at least one of these articles")}${tile("Articles used", `${cited} of ${r.pages.length}`, "Live exchange articles that AI used at least once")}
        ${tile("Prompts reached", `${ids.length}${r.all_prompts ? " of " + r.all_prompts : ""}`, "All tracked prompts of this client where AI used at least one of these articles")}</div>
      <div class="pvp-tw"><table class="pvp-t roi-t"><colgroup><col class="k2"><col><col class="r1"><col class="r3"><col class="r2"><col class="r2"></colgroup><thead><tr><th>Partner</th><th>Article</th><th>Live since</th><th class="r">Prompts</th><th class="r">Used as source</th><th class="r">Cited in text</th></tr></thead><tbody>
      ${[...r.pages].sort((a, b) => b.answers - a.answers).map(x => `<tr><td class="d">${esc(x.partner)}</td><td class="u">${linkTo(x)}</td><td>${esc(dShort(x.live))}</td><td class="r">${Object.keys(x.prompts || {}).length}</td><td class="r"><b>${x.answers}</b></td><td class="r">${x.named ?? "–"}</td></tr>`).join("")}</tbody></table></div>
      ${ids.length ? `<h3>Prompts where AI uses our exchange articles most</h3><div class="pvp-tw"><table class="pvp-t roi-t"><colgroup><col><col class="r1"><col class="r2"></colgroup><thead><tr><th>Prompt</th><th>In this list</th><th class="r">Used as source</th></tr></thead><tbody>
      ${ids.slice(0, 10).map(i => `<tr><td class="u" title="${esc(txt[i])}">${esc(txt[i])}</td><td>${pri.has(i) ? "Yes" : "No"}</td><td class="r"><b>${by[i]}</b></td></tr>`).join("")}</tbody></table></div>` : ""}`;
  }
  function roiOne(c) {
    if (!c.roi) return "";
    const n = sum(c.roi, x => x.n);
    return `<div class="pvp-b"><b>Exchange articles AI uses for this prompt</b>${n ? `<span>used as source ${n} time${n > 1 ? "s" : ""} · average ${one(n / c.roi.length)} per article</span>` : ""}</div>
      ${n ? `<div class="pvp-tw roi-w"><table class="pvp-t roi-t"><colgroup><col class="k2"><col><col class="r1"><col class="r2"></colgroup><thead><tr><th>Partner</th><th>Article</th><th>Live since</th><th class="r">Used as source</th></tr></thead><tbody>
      ${c.roi.map(x => `<tr class="our"><td class="d">${esc(x.partner)}</td><td class="u">${linkTo(x)}</td><td>${esc(dShort(x.live))}</td><td class="r"><b>${x.n}</b></td></tr>`).join("")}</tbody></table></div><p class="roi-no">Used as source = the AI read the article for its answer. The Citations below count only links shown in the answer text.</p>` : `<p class="roi-no">AI has not used any of our live exchange articles for this prompt yet.</p>`}`;
  }
  function tile(label, val, help) { return `<div class="pvk" title="${esc(help)}"><span>${esc(label)}</span><b>${esc(val)}</b></div>`; }
  function renderPanel() {
    const p = host$.querySelector(".pv-panel"), c = M.cards.find(x => x.id === sel);
    host$.querySelectorAll(".pvc").forEach(b => b.setAttribute("aria-pressed", b.dataset.id === sel));
    host$.querySelector(".pv").classList.toggle("pv-sel", !!c);
    const m = c ? M.meta.find(x => x.k === c.k) || {} : M.meta[0] || {};
    if (!c) {
      const withOur = M.cards.filter(x => x.ourN).length, cit = M.cards.reduce((a, x) => a + x.ourCit, 0), vis = M.cards.filter(x => x.vis > 0).length;
      p.innerHTML = `<div class="pvp-empty"><b>Pick a prompt on the left</b>
        <div class="pvp-k">${tile("Prompts", String(M.cards.length), "Priority prompts loaded")}${tile("Brand visible in", `${vis} of ${M.cards.length}`, "Prompts with visibility above 0%")}
          ${tile("Brand mentions", String(M.cards.reduce((a, x) => a + (x.men || 0), 0)), "AI answers that name the brand, all prompts together")}
          ${tile("Prompts citing our links", `${withOur} of ${M.cards.length}`, "Prompts where at least one of the top cited URLs is ours or a live exchange page")}${tile("Our link citations", String(cit), "Citations of those URLs, all prompts together")}</div>${M.meta.filter(x => x.roi).map(x => roiAll(x.roi, M.meta.length > 1 ? x.name + " · " : "")).join("")}
        <h3>Status colours</h3><div class="pv-leg">${Object.keys(ST).map(k => `<span><i class="pv-st s-${k}">${esc(ST[k])}</i><small>${esc(ST_HELP[k])}</small></span>`).join("")}</div></div>`;
      return;
    }
    const cnt = {}; for (const u of c.urls) cnt[u.st.k] = (cnt[u.st.k] || 0) + 1;
    p.innerHTML = `<div class="pvp-h"><div class="pvp-top"><span>${esc(c.own)} · priority prompt</span><button type="button" class="pvp-x" aria-label="Close this prompt" title="Close (Esc)">×</button></div>
      <h2>“${esc(c.text)}”</h2>
      <div class="pvp-s">${tile("Visibility", pct(c.vis), "Share of AI answers that name the brand")}${tile("SOV", pct(c.sov), "Share of voice")}${tile("Avg position", pos(c.pos), "Average position when named; – = not named")}
        <div class="pvk" title="AI answers that name the brand, out of all answers counted"><span>Brand mentions</span><b>${c.men ?? "–"}${c.chats == null ? "" : ` <small>of ${c.chats} answers</small>`}</b></div>
        <div class="pvk" title="Top URLs that are the client's own pages, or a partner's page from a live link exchange"><span>Our links</span><b>${c.ourN} <small>of top ${c.urls.length}</small></b></div></div></div>
      ${roiOne(c)}
      <div class="pvp-b"><b>Top ${c.urls.length} URLs AI answers cite</b><span>${Object.keys(ST).filter(k => cnt[k]).map(k => `${cnt[k]} ${esc(ST[k].toLowerCase())}`).join(" · ")}</span></div>
      <div class="pvp-tw"><table class="pvp-t"><colgroup><col class="k1"><col class="k2"><col><col class="k4"><col class="k5"><col class="k6"><col class="k7"></colgroup><thead><tr><th>#</th><th>Domain</th><th>Page</th><th class="r">Citations</th><th class="r">Cited %</th><th title="Does this page name ${esc(c.own)}?">Brand mention</th><th>Outreach status</th></tr></thead><tbody>
      ${c.urls.map((u, i) => { const h = safe(u.url), path = String(u.url).replace(/^https?:\/\/(www\.)?[^/]+/i, "") || "/";
        return `<tr class="${u.st.our ? "our" : ""}"><td class="n">${i + 1}</td><td class="d">${esc(host(u.domain || u.url))}</td>
          <td class="u">${h ? `<a href="${esc(h)}" target="_blank" rel="noopener noreferrer" title="${esc(u.url)}">${esc(path)}</a>` : esc(u.url)}</td>
          <td class="r">${esc(u.citations ?? "–")}</td><td class="r">${u.cited_pct == null ? "–" : esc(u.cited_pct) + "%"}</td>
          <td>${u.brand_mentioned === true ? "Yes" : u.brand_mentioned === false ? "No" : "–"}</td>
          <td><i class="pv-st s-${u.st.k}" title="${esc(u.st.why)}">${esc(u.st.label)}</i>${u.st.our && u.st.k !== "ours" ? ' <small class="pv-ok">our link</small>' : ""}</td></tr>`; }).join("")}
      </tbody></table></div>
      <p class="pvp-note">MaxVisibility${/\d+ days/.test(m.window || "") ? " · " + esc(m.window.match(/\d+ days/)[0]) : ""}${m.at ? " · metrics " + esc(dShort(m.at)) : ""}${m.urlsAt ? " · cited URLs " + esc(dShort(m.urlsAt)) : ""}</p>
      ${c.tags.length ? `<details class="pvp-tags"><summary>Tags (${c.tags.length})</summary><p>${c.tags.map(t => esc(tagText(t))).join(" · ")}</p></details>` : ""}`;
    p.querySelector(".pvp-x").onclick = () => pick(null);
  }
  function pick(id) { sel = id; renderPanel(); if (id) { const b = host$.querySelector(`.pvc[data-id="${CSS.escape(id)}"]`); if (b) b.scrollIntoView({block: "nearest"}); } }

  window.TrackerPV = {
    build,
    mount(el, model, o) {
      M = model; host$ = el; opt = o || {};
      if (sel && !M.cards.some(c => c.id === sel)) sel = null;
      el.innerHTML = `<div class="pv"><aside class="pv-list" aria-label="Priority prompts"><div class="pv-lh"><b class="pv-n"></b>${M.meta.length === 1 && M.meta[0].tag ? ` · ${esc(M.meta[0].tag)}` : ""}</div><div class="pv-cards"></div></aside><section class="pv-panel" aria-live="polite"></section></div>`;
      renderList(); renderPanel();
      const cards = el.querySelector(".pv-cards");
      cards.onclick = e => { const b = e.target.closest(".pvc"); if (b) pick(b.dataset.id === sel ? null : b.dataset.id); };
      cards.onkeydown = e => { if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return; const all = [...cards.querySelectorAll(".pvc")], i = all.indexOf(document.activeElement);
        const nx = all[Math.max(0, Math.min(all.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]; if (nx) { e.preventDefault(); nx.focus(); pick(nx.dataset.id); } };
      el.querySelector(".pv").onkeydown = e => { if (e.key === "Escape" && sel) { pick(null); } };
      if (sel) { const b = el.querySelector(`.pvc[data-id="${CSS.escape(sel)}"]`); if (b) b.scrollIntoView({block: "nearest"}); }
    },
    filter(q) { if (!M || !host$ || !host$.isConnected) return; opt.q = q; renderList(); renderPanel(); },
  };
})();
