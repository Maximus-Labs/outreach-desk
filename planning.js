// Planning (internal team only): cluster map (catmap.js, from the client's Category Map in Supabase `planning`),
// the refill log (Apollo additions, by the tracker's source) and the authority sources. Admins only.
(() => {
  const CLIENTS = {  // key: [name, Monitoring slug, domain]
    luca: ["Luca", "luca", "ask-luca.com"], easywebinar: ["EasyWebinar", "easywebinar", "easywebinar.com"],
    versatile: ["Versatile Club", "versatile-club", "versatile.club"], oliv: ["Oliv AI", "oliv-ai", "oliv.ai"],
    maximuslabs: ["MaximusLabs", "maximuslabs", "maximuslabs.ai"], teamvoy: ["Teamvoy", "teamvoy", "teamvoy.com"],
    fundwell: ["Fundwell", "fundwell", "fundwell.com"]};
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const fmtD = d => { const t = new Date(d + "T00:00:00"); return isNaN(t) ? d : t.toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short"}); };
  const fmtT = t => t ? new Date(t).toLocaleString("en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"}) : "";
  let key = Shell.keyOf(new URLSearchParams(location.search).get("c") || "luca");   // ?c=oliv and ?c=oliv-ai
  if (!CLIENTS[key]) key = "luca";
  const st = {plan: {}, store: "unknown", trackers: {}, sites: {}, site: null};

  // ---------- data ----------
  // Site data may come parsed ({updated, clients}) or as raw sheet cells (the JSON split over A1..An), as on Monitoring
  const unq = l => l.startsWith('"') && l.endsWith('"') ? l.slice(1, -1).replace(/""/g, '"') : l;
  const asSite = rows => {
    if (rows && !Array.isArray(rows) && rows.clients) return rows;
    if (Array.isArray(rows)) { const j = rows.map(r => Array.isArray(r) ? (r[0] || "") : String(r || "")).join("");
      const d = JSON.parse(j.replace(/^﻿/, "").split(/\r?\n/).filter(l => l.length).map(unq).join("")); if (d && d.clients) return d; }
    return null;
  };
  async function loadShared() {
    const tabs = ["Site", ...Object.keys(CLIENTS).map(k => "tracker:" + k), ...Object.values(CLIENTS).map(c => "site:" + c[1])];
    const [{data, error}, em] = await Promise.all([SB.from("sheet_tabs").select("tab,rows,updated_at").in("tab", tabs),
      SB.from("desk_state").select("value").eq("key", "emailed").maybeSingle()]);
    if (error) throw error;
    st.emailed = (em && em.data && em.data.value) || null;   // companies emailed, with the first email date (refill log queue)
    for (const r of data || []) {
      if (r.tab === "Site") { try { st.site = asSite(r.rows); } catch (e) { st.site = null; } }
      else if (r.tab.startsWith("tracker:")) st.trackers[r.tab.slice(8)] = r;
      else if (r.tab.startsWith("site:")) st.sites[r.tab.slice(5)] = r;
    }
    const at = (data || []).map(r => r.updated_at).sort().pop();
    $("copied").textContent = at ? "Data copied " + fmtT(at) : "";
  }
  async function loadPlan() {
    st.plan = {};
    const {data, error} = await SB.from("planning").select("data,updated_at").eq("client", key).maybeSingle();
    if (error) { st.store = /does not exist|schema cache|PGRST205|42P01/i.test(error.message + error.code) ? "missing" : "error"; st.storeErr = error.message; }
    else { st.store = "ok"; st.plan = (data && data.data) || {}; }
  }
  const siteClient = () => ((st.site && st.site.clients) || []).find(c => c.slug === CLIENTS[key][1]) || null;

  // ---------- refill log: the old Monitoring layout (one column per source + the queue before / after each day), 21 Dec 2026 ----------
  // Days and companies come from Apollo (fills_apollo), each company once, on the first day it was added; its source comes from
  // the client's tracker. Queue = companies added and not yet emailed (first email date: desk_state "emailed"); a company that
  // left the sequence before any email never counts as waiting, so the last "after" equals Apollo's queue today.
  const SRC_SITE = {maxvisibility: "maximuslabs.ai", peec: "peec.ai", ahrefs: "ahrefs.com", "triple whale backlinks": "triplewhale.com", "web search": "google.com", apollo: "apollo.io"};
  const NOSRC = "Added in Apollo";
  const srcName = v => { const t = String(v || "").trim();
    return !t || /^(mailbox|exchange)\b/i.test(t) ? NOSRC : t.replace(/\s*\(.*\)$/, ""); };   // "Mailbox (Apollo sequence)" = the tracker only knows it from the sent email
  const srcLabel = n => { const w = SRC_SITE[n === NOSRC ? "apollo" : n.toLowerCase()];
    return (w ? `<img class="logo" src="https://www.google.com/s2/favicons?domain=${w}&sz=64" alt="" width="16" height="16" loading="lazy">` : `<span class="logo none" aria-hidden="true">✎</span>`) + esc(n); };
  const nrm = v => String(v || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const dayAfter = d => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
  function refillData(c) {
    const f = c.fills_apollo.filter(x => x.date).sort((a, b) => a.date.localeCompare(b.date));
    const byName = {}, byDom = {}, byStem = {}, onDay = {}, t = (st.trackers[key] || {}).rows || [];
    if (t.length) { const [h, ...rows] = t, iD = h.indexOf("Domain"), iN = h.indexOf("Parent name"), iS = h.indexOf("Source"), iA = h.indexOf("Date added");
      for (const r of rows) { const d = String(r[iD] || "").toLowerCase(), v = srcName(r[iS]);
        byDom[d] = v; byStem[nrm(d)] = v; const stem = nrm(d.split(".")[0]); byStem[stem] = v;
        if (stem.length > 4) (onDay[String(r[iA] || "").slice(0, 10)] = onDay[String(r[iA] || "").slice(0, 10)] || []).push([stem, v]);
        if (nrm(r[iN])) byName[nrm(r[iN])] = v; } }
    const em = {}, mine = (st.emailed || {})[key];
    for (const [d, v] of Object.entries(mine || {})) if (v.name) em[nrm(v.name)] = {d, first: v.first};
    // last try ("Devico Solutions" = devico.io): the one tracker company added that same day whose domain starts like the name
    const near = (k, day) => { const l = (onDay[day] || []).filter(([q]) => k.startsWith(q) || (k.length > 4 && q.startsWith(k))); return l.length === 1 ? l[0][1] : ""; };
    const waiting = new Set((c.queue_names || []).map(nrm)), seen = {}, cos = [], again = {};
    for (const x of f) for (const n of x.names || []) { const k = nrm(n) || n;
      if (seen[k]) { again[x.date] = (again[x.date] || 0) + 1; continue; }
      seen[k] = 1; const e = em[k];
      cos.push({n, date: x.date, src: byName[k] || (e && byDom[e.d]) || byStem[k] || near(k, x.date) || NOSRC, first: e && e.first && (e.first < x.date ? x.date : e.first), wait: waiting.has(k)}); }
    const src = {}; for (const o of cos) { const s = src[o.src] = src[o.src] || {name: o.src, n: 0, last: ""}; s.n++; if (o.date > s.last) s.last = o.date; }
    const srcs = Object.values(src).sort((a, b) => (a.name === NOSRC) - (b.name === NOSRC) || b.n - a.n);
    const days = [], end = c.apollo_at ? new Date(Date.parse(c.apollo_at) + 198e5).toISOString().slice(0, 10) : (f.length ? f[f.length - 1].date : "");   // IST day of the Apollo read
    let run = 0;
    for (let d = f.length ? f[0].date : "", i = 0; d && d <= end && i < 1500; d = dayAfter(d), i++) {
      const add = cos.filter(o => o.date === d), before = run;
      run += add.filter(o => o.first || o.wait).length - cos.filter(o => o.first === d).length;
      days.push({d, add, before: mine ? before : null, after: mine ? run : null, again: again[d] || 0}); }
    return {srcs, days: days.reverse(), cos, again: Object.entries(again), left: mine ? cos.filter(o => !o.first && !o.wait) : []};
  }
  let rfAll = true;
  function drawRefillApollo(c) {
    const r = refillData(c), dash = `<td class="gs z">–</td>`, num = v => v == null ? "–" : v;
    $("rfMeta").textContent = c.apollo_at ? `Read from Apollo ${fmtT(c.apollo_at)} IST` : "";
    if (!r.cos.length) { $("rfSum").innerHTML = ""; $("rfNote").textContent = ""; $("refill").innerHTML = `<p class="empty" style="padding:14px">Nobody added to ${esc(CLIENTS[key][0])}'s sequences yet.</p>`; return; }
    $("rfSum").innerHTML = r.srcs.map(s => `<div class="src-chip"${s.name === NOSRC ? ` title="Added straight in Apollo; the tracker has no source for them"` : ""}><b>${s.n}</b><span>${srcLabel(s.name)}<small> companies · last ${esc(fmtD(s.last).replace(/^\w+,? /, ""))}</small></span></div>`).join("")
      + `<div class="rf-tg" role="group" aria-label="Days shown"><button type="button" aria-pressed="${rfAll}" data-a="1">Every day</button><button type="button" aria-pressed="${!rfAll}" data-a="">Refill days</button></div>`;
    $("rfSum").querySelectorAll(".rf-tg button").forEach(b => b.onclick = () => { rfAll = !!b.dataset.a; drawRefillApollo(c); });
    const rows = r.days.filter(x => rfAll || x.add.length);
    $("refill").innerHTML = `<table class="t led"><thead><tr><th rowspan="2">Date</th>${r.srcs.map(s => `<th class="grp gs">${srcLabel(s.name)}</th>`).join("")}<th colspan="2" class="grp gs">Companies queued</th></tr>
      <tr>${r.srcs.map(() => `<th class="gs">Added</th>`).join("")}<th class="gs">Before</th><th>After</th></tr></thead>
      <tbody>${rows.map(x => `<tr${x.add.length ? ` class="rf"` : ""}><td>${esc(fmtD(x.d))}</td>${r.srcs.map(s => { const l = x.add.filter(o => o.src === s.name);
        return l.length ? `<td class="gs" title="${esc(l.map(o => o.n).join(", "))}"><b>+${l.length}</b></td>` : dash; }).join("")}<td class="gs">${num(x.before)}</td><td><b>${num(x.after)}</b></td></tr>`).join("")}</tbody></table>`;
    const w = $("refill"), tr = [...w.querySelectorAll("tbody tr")];   // the header and ten rows; scroll for the rest
    w.scrollTop = 0; w.style.maxHeight = tr.length > 10 ? w.querySelector("thead").offsetHeight + tr.slice(0, 10).reduce((a, x) => a + x.offsetHeight, 0) + 2 + "px" : "";
    const cnt = (n, a, b) => `${n} ${n === 1 ? a : b}`;
    $("rfNote").textContent = [...r.again.map(([d, n]) => `${fmtD(d)}: ${cnt(n, "company was", "companies were")} added again, counted once.`),
      r.left.length ? `${cnt(r.left.length, "company", "companies")} left the sequence before any email, so not in the queue: ${r.left.map(o => o.n).join(", ")}.` : ""].filter(Boolean).join(" ");
  }
  // ---------- older form (before the worker read Apollo): one column per source (domains added) ----------
  function drawRefill() {
    const c = siteClient();
    $("rfSum").innerHTML = ""; $("rfNote").textContent = ""; $("refill").style.maxHeight = "";
    if (c && Array.isArray(c.fills_apollo)) return drawRefillApollo(c);
    const fills = ((c && c.fills) || []).filter(f => typeof f.domains === "number" && f.date);
    if (!fills.length) { $("refill").innerHTML = `<p class="empty" style="padding:14px">No domains added for ${esc(CLIENTS[key][0])} yet.</p>`; $("rfMeta").textContent = ""; return; }
    const tot = {}; fills.forEach(f => tot[f.source] = (tot[f.source] || 0) + f.domains);
    const srcs = Object.keys(tot).sort((a, b) => tot[b] - tot[a]);
    const by = {}; fills.forEach(f => { const k = f.date + "|" + f.source; by[k] = (by[k] || 0) + f.domains; });
    const days = [...new Set(fills.map(f => f.date))].sort().reverse();
    const num = v => v ? "+" + v : `<span class="z">–</span>`;
    const body = days.map(d => { let sum = 0; const cells = srcs.map(s => { const v = by[d + "|" + s] || 0; sum += v; return `<td>${num(v)}</td>`; }).join("");
      return `<tr><td>${esc(fmtD(d))}</td>${cells}<td><b>${sum}</b></td></tr>`; }).join("");
    const all = srcs.reduce((a, s) => a + tot[s], 0);
    $("refill").innerHTML = `<table class="t"><thead><tr><th>Date</th>${srcs.map(s => `<th>${esc(s)}</th>`).join("")}<th>Total</th></tr></thead>
      <tbody>${body}</tbody><tfoot><tr><td>Total</td>${srcs.map(s => `<td>${tot[s]}</td>`).join("")}<td>${all}</td></tr></tfoot></table>`;
    $("rfMeta").textContent = "Domains added to the sequence per source" + (st.site && st.site.updated ? ` · refreshed ${st.site.updated} IST` : "");
  }

  // ---------- authority sources: fixed rows; counts from the refill log, Apollo from the Outreach Tracker ----------
  function drawSources() {
    const c = siteClient(), fills = c && Array.isArray(c.fills_apollo) ? refillData(c).cos.map(o => ({source: o.src, date: o.date, domains: 1}))   // same companies as the refill log
      : ((c && c.fills) || []).filter(f => typeof f.domains === "number");
    const sum = (re, not) => { const l = fills.filter(f => re.test(f.source) && !(not && not.test(f.source)));
      return {n: l.reduce((a, f) => a + f.domains, 0), last: l.map(f => f.date).sort().pop() || "", names: [...new Set(l.map(f => f.source))]}; };
    const comp = /backlink|competit/i;
    const short = d => d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", {day: "numeric", month: "short"}) : "";
    const pill = (k, t) => `<span class="pill ${k}">${t}</span>`;
    const cell = (name, p, sub, n, unit, last) => `<div><h3>${name} ${p}</h3><p><b${n ? "" : ` class="z"`}>${n}</b>${unit}${last ? ` · last added ${last}` : ""}</p><small>${esc(sub)}</small></div>`;
    const row = (name, sub, s) => cell(name, s.n ? pill("on", "In use") : pill("off", "Not used"), s.names.join(" · ") || sub, s.n, "domains", s.last ? short(s.last) : "");
    // Apollo: companies in the tracker with an Apollo account; emailed / replied from the tracker, or the report when the sheet has no such columns
    const t = st.trackers[key]; let apo = 0, sent = 0, rep = 0;
    if (t && t.rows && t.rows.length) { const [h, ...rows] = t.rows, ix = n => h.findIndex(x => String(x).toLowerCase().startsWith(n));
      const iA = ix("apollo account"), iE = ix("email sent"), iR = ix("replied"), g = (r, i) => i < 0 ? "" : String(r[i] ?? "").trim();
      rows.forEach(r => { if (g(r, iA)) apo++; if (/^y/i.test(g(r, iE))) sent++; if (/^y/i.test(g(r, iR))) rep++; }); }
    const site = (st.sites[CLIENTS[key][1]] || {}).rows || {};
    if (site.companies_reached != null) { sent = site.companies_reached; rep = site.replies ?? rep; }   // the same numbers as Monitoring
    const rows = [
      row("Ahrefs", "Backlink and keyword exports", sum(/ahrefs/i, comp)),
      row("Ahrefs competitive analysis", "Competitor backlinks", sum(comp)),
      row("Directory submissions", "G2, Capterra, niche directories", sum(/director|review site|g2|capterra/i)),
      row("PR network", "Outlets and journalists", sum(/\bpr\b|press|journalist/i)),
      cell("Apollo", apo ? pill("on", "Connected") : pill("part", "No accounts"), `${sent} emailed · ${rep} replied`, apo, "domains", ""),
    ];
    $("sources").innerHTML = `<div class="srcs">${rows.join("")}</div>`;
  }

  // ---------- page ----------
  function banner() {
    const b = $("banner");
    if (st.store === "missing") { b.hidden = false; b.innerHTML = `The <code>planning</code> table isn't in Supabase yet. Run <code>supabase/planning.sql</code> once in the Supabase SQL editor.`; }
    else if (st.store === "error") { b.hidden = false; b.textContent = "Could not read the saved planning data: " + st.storeErr; }
    else b.hidden = true;
  }
  async function show() {
    document.title = `${CLIENTS[key][0]} · Planning · Outreach Desk`; $("title").textContent = CLIENTS[key][0] + " planning";
    await loadPlan(); banner(); drawRefill(); drawSources();
    CatMap.show(key, st.plan, st.trackers[key], st.sites[CLIENTS[key][1]]);
  }
  (async () => {
    await Shell.mount("planning", key, k => { if (!CLIENTS[k]) return; key = k; history.replaceState(null, "", "?c=" + k); show(); });
    const me = window.__me || {};
    if (me.role !== "admin") { if (me.role === "client") location.replace("client.html");
      else { $("banner").hidden = false; $("banner").textContent = "Only admins can open Planning. Ask an admin to change your access under Settings."; } return; }  // internal page: admins only
    try { await loadShared(); } catch (e) { $("banner").hidden = false; $("banner").textContent = "Could not load data: " + (e.message || e); }
    show();
  })();
})();
