// Planning (internal team only): cluster map (catmap.js, from the client's Category Map in Supabase `planning`),
// the refill log (the client's `fills` in sheet_tabs "Site", the same data Monitoring shows) and the authority sources. Admins only.
(() => {
  const CLIENTS = {  // key: [name, Monitoring slug, domain]
    luca: ["Luca", "luca", "ask-luca.com"], easywebinar: ["EasyWebinar", "easywebinar", "easywebinar.com"],
    versatile: ["Versatile Club", "versatile-club", "versatile.club"], oliv: ["Oliv AI", "oliv-ai", "oliv.ai"],
    maximuslabs: ["MaximusLabs", "maximuslabs", "maximuslabs.ai"], teamvoy: ["Teamvoy", "teamvoy", "teamvoy.com"]};
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const fmtD = d => { const t = new Date(d + "T00:00:00"); return isNaN(t) ? d : t.toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short"}); };
  const fmtT = t => t ? new Date(t).toLocaleString("en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"}) : "";
  let key = new URLSearchParams(location.search).get("c");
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
    const {data, error} = await SB.from("sheet_tabs").select("tab,rows,updated_at").in("tab", tabs);
    if (error) throw error;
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

  // ---------- refill log: read from the Apollo sequences (the worker's fills_apollo): one row per day, newest first ----------
  // a refill = contacts added to the client's sequences in one go (90-minute batches), dated by the first one (IST)
  function drawRefillApollo(c) {
    const f = c.fills_apollo.filter(x => x.date).sort((a, b) => b.date.localeCompare(a.date)), cos = f.reduce((a, x) => a + (x.companies || 0), 0), ppl = f.reduce((a, x) => a + (x.people || 0), 0);
    const names = x => (x.names || []).filter(Boolean);
    const body = f.map(x => `<tr><td>${esc(fmtD(x.date))}</td><td class="r"><b>+${x.companies || 0}</b></td><td class="r">${x.people || 0}</td>
      <td>${names(x).length ? `<details><summary>${esc(names(x).slice(0, 3).join(", "))}${names(x).length > 3 ? ` +${names(x).length - 3}` : ""}</summary><p class="small">${esc(names(x).join(", "))}</p></details>` : `<span class="muted">–</span>`}</td></tr>`).join("");
    $("refill").innerHTML = f.length ? `<table class="t"><thead><tr><th>Date</th><th class="r">Companies added</th><th class="r">People</th><th>Companies</th></tr></thead>
      <tbody>${body}</tbody><tfoot><tr><td>Total</td><td class="r">${cos}</td><td class="r">${ppl}</td><td></td></tr></tfoot></table>`
      : `<p class="empty" style="padding:14px">Nobody added to ${esc(CLIENTS[key][0])}'s sequences yet.</p>`;
    $("rfMeta").textContent = "Added to the Apollo sequences, per day" + (c.apollo_at ? ` · read from Apollo ${fmtT(c.apollo_at)}` : "");
  }
  // ---------- older form (before the worker read Apollo): one column per source (domains added) ----------
  function drawRefill() {
    const c = siteClient();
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
    const c = siteClient(), fills = ((c && c.fills) || []).filter(f => typeof f.domains === "number");
    const sum = (re, not) => { const l = fills.filter(f => re.test(f.source) && !(not && not.test(f.source)));
      return {n: l.reduce((a, f) => a + f.domains, 0), last: l.map(f => f.date).sort().pop() || "", names: [...new Set(l.map(f => f.source))]}; };
    const comp = /backlink|competit/i;
    const short = d => d ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", {day: "numeric", month: "short"}) : "";
    const pill = (k, t) => `<span class="pill ${k}">${t}</span>`;
    const row = (name, sub, s) => `<tr><td><b>${name} ${s.n ? pill("on", "In use") : pill("off", "Not used")}</b><small>${esc(s.names.join(" · ") || sub)}</small></td>
      <td class="r">${s.n || `<span class="muted">0</span>`}</td><td class="r">${s.last ? short(s.last) : `<span class="muted">–</span>`}</td></tr>`;
    // Apollo: companies in the tracker with an Apollo account; emailed / replied from the tracker, or the report when the sheet has no such columns
    const t = st.trackers[key]; let apo = 0, sent = 0, rep = 0;
    if (t && t.rows && t.rows.length) { const [h, ...rows] = t.rows, ix = n => h.findIndex(x => String(x).toLowerCase().startsWith(n));
      const iA = ix("apollo account"), iE = ix("email sent"), iR = ix("replied"), g = (r, i) => i < 0 ? "" : String(r[i] ?? "").trim();
      rows.forEach(r => { if (g(r, iA)) apo++; if (/^y/i.test(g(r, iE))) sent++; if (/^y/i.test(g(r, iR))) rep++; }); }
    const site = (st.sites[CLIENTS[key][1]] || {}).rows || {};
    if (!sent && !rep) { sent = site.companies_reached ?? 0; rep = site.replies ?? 0; }
    const rows = [
      row("Ahrefs", "Backlink and keyword exports", sum(/ahrefs/i, comp)),
      row("Ahrefs competitive analysis", "Competitor backlinks", sum(comp)),
      row("Directory submissions", "G2, Capterra, niche directories", sum(/director|review site|g2|capterra/i)),
      row("PR network", "Outlets and journalists", sum(/\bpr\b|press|journalist/i)),
      `<tr><td><b>Apollo ${apo ? pill("on", "Connected") : pill("part", "No accounts")}</b><small>${sent} emailed · ${rep} replied</small></td><td class="r">${apo || `<span class="muted">0</span>`}</td><td class="r"><span class="muted">–</span></td></tr>`,
    ];
    $("sources").innerHTML = `<table class="st"><thead><tr><th>Source</th><th class="r">Domains</th><th class="r">Last added</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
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
    if (me.role !== "admin") { if (me.role === "client") location.replace("client.html"); return; }  // internal page: admins only
    try { await loadShared(); } catch (e) { $("banner").hidden = false; $("banner").textContent = "Could not load data: " + (e.message || e); }
    show();
  })();
})();
