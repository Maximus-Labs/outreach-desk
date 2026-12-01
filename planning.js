// Planning (internal team only): cluster map (catmap.js, from the client's Category Map in Supabase `planning`), refill by day,
// and what each outreach source covers (DR growth moved to Monitoring, drgrowth.js). Admins only.
(() => {
  const CLIENTS = {  // key: [name, Monitoring slug, domain, Status-tab name]
    luca: ["Luca", "luca", "ask-luca.com", "Luca"], easywebinar: ["EasyWebinar", "easywebinar", "easywebinar.com", "EasyWebinar"],
    versatile: ["Versatile Club", "versatile-club", "versatile.club", "Versatile Club"], oliv: ["Oliv AI", "oliv-ai", "oliv.ai", "Oliv AI"],
    maximuslabs: ["MaximusLabs", "maximuslabs", "maximuslabs.ai", "MaximusLabs"], teamvoy: ["Teamvoy", "teamvoy", "teamvoy.com", "Teamvoy"]};
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const fmtD = d => { const t = new Date(d + "T00:00:00"); return isNaN(t) ? d : t.toLocaleDateString("en-GB", {day: "numeric", month: "short", year: "numeric"}); };
  const fmtT = t => t ? new Date(t).toLocaleString("en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"}) : "";
  let key = new URLSearchParams(location.search).get("c");
  if (!CLIENTS[key]) key = "luca";
  const st = {editing: false, plan: null, planAt: null, planBy: "", store: "unknown", status: null, trackers: {}, sites: {}};
  const blank = () => ({nodes: [], nonpr: [], pr: []});
  const draftKey = () => "planning-draft:" + key;
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  // ---------- data ----------
  async function loadShared() {
    const tabs = ["Status", "Dashboard runs", ...Object.keys(CLIENTS).map(k => "tracker:" + k), ...Object.values(CLIENTS).map(c => "site:" + c[1])];
    const {data, error} = await SB.from("sheet_tabs").select("tab,rows,updated_at").in("tab", tabs);
    if (error) throw error;
    for (const r of data || []) {
      if (r.tab === "Status") st.status = r;
      else if (r.tab === "Dashboard runs") st.runs = r;
      else if (r.tab.startsWith("tracker:")) st.trackers[r.tab.slice(8)] = r;
      else if (r.tab.startsWith("site:")) st.sites[r.tab.slice(5)] = r;
    }
    const at = (data || []).map(r => r.updated_at).sort().pop();
    $("copied").textContent = at ? "Data copied " + fmtT(at) : "";
  }
  async function loadPlan() {
    st.plan = null; st.planAt = null; st.planBy = "";
    const {data, error} = await SB.from("planning").select("data,updated_at,updated_by").eq("client", key).maybeSingle();
    if (error) { st.store = /does not exist|schema cache|PGRST205|42P01/i.test(error.message + error.code) ? "missing" : "error"; st.storeErr = error.message; }
    else { st.store = "ok"; if (data) { st.plan = {...blank(), ...data.data}; st.planAt = data.updated_at; st.planBy = data.updated_by || ""; } }
    st.saved = (data && data.data) || {};
    const draft = lsGet(draftKey());
    if (draft && draft.plan && (!st.planAt || draft.at > st.planAt)) { st.plan = {...(st.plan || blank()), nonpr: draft.plan.nonpr || [], pr: draft.plan.pr || []}; st.hasDraft = true; } else st.hasDraft = false;
    if (!st.plan) st.plan = blank();
  }

  // ---------- 1. cluster map (catmap.js) + the two hand-kept lists (non-PR sources, PR) ----------
  function drawLists() {
    const ed = st.editing;
    $("mmEdit").textContent = ed ? "Done" : "Edit lists"; $("mmEdit").setAttribute("aria-pressed", ed);
    $("mmSave").hidden = !ed; $("mmSave").disabled = st.store !== "ok";
    $("mmMeta").textContent = (st.planAt ? `Saved ${fmtT(st.planAt)}${st.planBy ? " by " + st.planBy.split("@")[0] : ""}` : "Not saved yet")
      + (st.hasDraft ? " · unsaved draft on this browser" : "");
    drawList("nonpr", "Add source"); drawList("pr", "Add PR outlet");
  }
  function drawList(f, ph) {
    const list = st.plan[f] || [], ed = st.editing;
    $(f).innerHTML = `<div class="items">${ed
      ? list.map((x, i) => `<div class="row-e" data-i="${i}"><input data-f="name" value="${esc(x.name)}" placeholder="Name or URL" aria-label="Name"><input data-f="note" value="${esc(x.note)}" placeholder="Note (optional)" aria-label="Note"><button class="ibtn" data-act="del" aria-label="Remove">×</button></div>`).join("")
        + `<button class="add" data-act="add">+ ${esc(ph)}</button>`
      : list.length ? list.map(x => { const n = String(x.name || ""), u = /^https?:\/\//.test(n) ? n : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(n) ? "https://" + n : "";
          return `<div class="item"><span class="t">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>` : esc(n)}</span>${x.note ? `<span class="n">${esc(x.note)}</span>` : ""}</div>`; }).join("")
        : `<p class="empty">None yet.</p>`}</div>`;
  }
  function touched() { st.hasDraft = true; lsSet(draftKey(), {at: new Date().toISOString(), plan: {nonpr: st.plan.nonpr, pr: st.plan.pr}}); }
  function bindLists() {
    for (const f of ["nonpr", "pr"]) {
      $(f).addEventListener("input", e => { const i = e.target.closest("[data-i]")?.dataset.i; if (i == null) return; st.plan[f][i][e.target.dataset.f] = e.target.value; touched(); });
      $(f).addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (!b) return;
        if (b.dataset.act === "add") { (st.plan[f] = st.plan[f] || []).push({name: "", note: ""}); touched(); drawList(f, f === "pr" ? "Add PR outlet" : "Add source");
          $(f).querySelector(".row-e:last-of-type input")?.focus(); }
        if (b.dataset.act === "del") { st.plan[f].splice(+b.closest("[data-i]").dataset.i, 1); touched(); drawLists(); } });
    }
    $("mmEdit").onclick = () => { st.editing = !st.editing; drawLists(); };
    $("mmSave").onclick = save;
  }
  async function save() {  // saves only the two lists; the cluster map and its hand placements in the same row are kept
    const b = $("mmSave"); b.disabled = true; b.textContent = "Saving…";
    try {
      const {data: cur, error: e1} = await SB.from("planning").select("data,updated_at,updated_by").eq("client", key).maybeSingle();
      if (e1) throw e1;
      if (cur && st.planAt && cur.updated_at > st.planAt && !confirm(`${(cur.updated_by || "Someone").split("@")[0]} saved this page at ${fmtT(cur.updated_at)}, after you opened it. Save your lists anyway?`)) throw new Error("cancelled");
      const lists = {nonpr: (st.plan.nonpr || []).filter(x => x.name), pr: (st.plan.pr || []).filter(x => x.name)};
      const data = {...((cur && cur.data) || {}), ...lists};
      const now = new Date().toISOString(), email = (window.__me || {}).email || "";
      const {error} = await SB.from("planning").upsert({client: key, data, updated_at: now, updated_by: email}, {onConflict: "client"});
      if (error) throw error;
      st.saved = data; st.plan = {...st.plan, ...lists}; st.planAt = now; st.planBy = email; st.hasDraft = false; lsSet(draftKey(), null); st.editing = false; drawLists();
    } catch (e) { if (e.message !== "cancelled") alert("Not saved: " + (e.message || e)); }
    b.textContent = "Save"; b.disabled = st.store !== "ok";
  }

  // ---------- 2. refill by day: Dates | Stock | one column per source | Total ----------
  const MON = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};
  const isoDay = s => { s = String(s || "").trim(); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
    m = s.match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -,]*(\d{4})/); if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${String(MON[m[2].toLowerCase()]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; return ""; };
  function trackerStats() {
    const t = st.trackers[key]; if (!t) return null;
    const [h, ...rows] = t.rows, ix = n => h.findIndex(x => String(x).toLowerCase().startsWith(n));
    const iS = ix("source"), iD = ix("date added"), iSent = ix("email sent"), iRep = ix("replied"), iApo = ix("apollo account"), iSeq = ix("sequence"), iStat = ix("status");
    const rowsAll = rows.filter(r => r.some(Boolean)).map(r => ({src: String(r[iS] || "").trim() || "(no source)", day: isoDay(r[iD]), sent: /^y/i.test(r[iSent] || ""),
      rep: /^y/i.test(r[iRep] || ""), apollo: !!String(r[iApo] || "").trim(), seq: String(r[iSeq] || "").trim(), status: String(r[iStat] || "").trim()}));
    // only rows that went into outreach count as "added": the tracker also keeps every candidate it checked and did not use
    // ("Not sent": rejected, no people, not searched yet), with no Date added and Email sent? = No
    const recs = rowsAll.filter(r => r.sent || r.day), skipped = rowsAll.length - recs.length;
    const by = {};
    recs.forEach(r => { const s = by[r.src] = by[r.src] || {n: 0, last: "", sent: 0, rep: 0}; s.n++; s.sent += r.sent; s.rep += r.rep; if (r.day > s.last) s.last = r.day; });
    return {recs, by, skipped, at: t.updated_at};
  }
  function drawRefill() {
    const ts = trackerStats(), name = CLIENTS[key][3];
    // Stock = "Bank companies" (companies waiting in the sequence, not emailed yet) from the first dashboard run of each day
    const stat = {}; let lastRun = null;
    if (st.runs) { const [h, ...rows] = st.runs.rows, i = n => h.findIndex(x => String(x).toLowerCase().startsWith(n));
      const iT = i("run at"), iC = i("client"), iB = i("bank companies");
      rows.filter(r => r[iC] === name && /^\d+$/.test(String(r[iB] ?? "").trim())).sort((a, b) => String(a[iT]).localeCompare(String(b[iT]))).forEach(r => {
        const d = isoDay(r[iT]); if (!d) return; if (!stat[d]) stat[d] = {bank: r[iB], at: r[iT]}; lastRun = {bank: r[iB], at: r[iT]}; }); }
    const firstRun = Object.keys(stat).sort()[0] || "";
    const noStock = d => !d ? "These rows have no Date added, so there is no day to show stock for"
      : !firstRun ? `No dashboard run has logged ${CLIENTS[key][0]}'s bank yet, so stock that day is not known`
      : d < firstRun ? `Dashboard runs only log ${CLIENTS[key][0]}'s bank from ${fmtD(firstRun)}, so stock that day is not known`
      : "No dashboard run was logged that day, so stock is not known";
    if (!ts && !Object.keys(stat).length) { $("refill").innerHTML = `<p class="empty" style="padding:14px">No Outreach Tracker copied for ${esc(CLIENTS[key][0])} yet.</p>`; $("rfMeta").textContent = ""; return; }
    const srcs = ts ? Object.keys(ts.by).sort((a, b) => ts.by[b].n - ts.by[a].n) : [];
    const days = new Set(Object.keys(stat)); (ts ? ts.recs : []).forEach(r => days.add(r.day));
    const list = [...days].sort((a, b) => (b || "0").localeCompare(a || "0"));  // newest first, "before dates" last
    const cnt = {}; (ts ? ts.recs : []).forEach(r => { const k = r.day + "|" + r.src; cnt[k] = (cnt[k] || 0) + 1; });
    const num = v => v ? String(v) : `<span class="z">–</span>`, tot = {};
    const body = list.map(d => { let sum = 0; const cells = srcs.map(s => { const v = cnt[d + "|" + s] || 0; sum += v; tot[s] = (tot[s] || 0) + v; return `<td>${num(v)}</td>`; }).join("");
      const b = stat[d]; return `<tr${d ? "" : ' class="undated"'}><td>${d ? fmtD(d) : "Before dates were kept"}</td><td title="${esc(b ? `Companies waiting, not emailed yet (dashboard run ${b.at})` : noStock(d))}">${b ? esc(b.bank) : `<span class="z">–</span>`}</td>${cells}<td><b>${num(sum)}</b></td></tr>`; }).join("");
    const all = srcs.reduce((a, s) => a + tot[s], 0);
    $("refill").innerHTML = `<table class="t"><thead><tr><th>Date</th><th title="Companies waiting in the sequence, not emailed yet, at the first dashboard run of the day">Stock</th>${srcs.map(s => `<th>${esc(s)}</th>`).join("")}<th>Total added</th></tr></thead>
      <tbody>${body}</tbody><tfoot><tr><td>Total</td><td title="${esc(lastRun ? `Companies waiting, not emailed yet (latest dashboard run ${lastRun.at})` : noStock("x"))}">${lastRun ? esc(lastRun.bank) + " now" : "–"}</td>${srcs.map(s => `<td>${tot[s]}</td>`).join("")}<td>${all}</td></tr></tfoot></table>`;
    $("rfMeta").textContent = (ts ? "Companies added to outreach per source, by 'Date added' in the Outreach Tracker" : `No Outreach Tracker is copied for ${CLIENTS[key][0]} (no tracker sheet set in the worker), so only stock is shown`)
      + (ts && ts.skipped ? ` · ${ts.skipped} more tracker rows were checked but never added (rejected, no people, not searched yet) and are not counted` : "");
  }

  // ---------- 4. sources: one simple table, rows in the sketch's order ----------
  function drawSources() {
    const ts = trackerStats(), by = ts ? ts.by : {}, recs = ts ? ts.recs : [];
    const sum = re => { const l = Object.entries(by).filter(([s]) => re.test(s)); return {n: l.reduce((a, [, v]) => a + v.n, 0), last: l.map(([, v]) => v.last).sort().pop() || "", names: l.map(([s]) => s)}; };
    const pill = (k, t) => `<span class="pill ${k}">${t}</span>`;
    const ai = sum(/peec|maxvisibility|visibility|citation/i), ah = sum(/ahrefs|backlink/i), dir = sum(/directory|review|g2|capterra/i), prn = sum(/\bpr\b|press|journalist/i);
    const known = /peec|maxvisibility|visibility|citation|ahrefs|backlink|directory|review|g2|capterra|\bpr\b|press|journalist/i;
    const other = Object.entries(by).filter(([s]) => !known.test(s)).sort((a, b) => b[1].n - a[1].n);
    const apo = recs.filter(r => r.apollo).length;
    // Teamvoy / MaximusLabs: their prospect sheet has no Email sent? / Replied? values, so those two come from the report
    // (site:<slug> companies reached / replies) instead of showing 0
    const site = (st.sites[CLIENTS[key][1]] || {}).rows || {}, noMail = ts && recs.length && !recs.some(r => r.sent || r.rep);
    const sent = noMail ? (site.companies_reached ?? 0) : recs.filter(r => r.sent).length, rep = noMail ? (site.replies ?? 0) : recs.filter(r => r.rep).length;
    const row = (name, sub, s, status) => `<tr><td><b>${name} ${status}</b><small>${sub}</small></td><td class="r">${s.n || `<span class="muted">0</span>`}</td><td class="r">${s.last ? new Date(s.last + "T00:00:00").toLocaleDateString("en-GB", {day: "numeric", month: "short"}) : `<span class="muted">–</span>`}</td></tr>`;
    const rows = [
      row("AI Visibility", ai.names.join(" · ") || "Peec · MaxVisibility", ai, ai.n ? pill("on", "In use") : pill("part", "Not used")),
      row("Ahrefs Competitive Analysis", ah.names.join(" · ") || "Competitor backlinks", ah, ah.n ? pill("part", "On request") : pill("off", "Not used")),
      row("Directory Submission and Review Sites", "G2, Capterra, niche directories", dir, dir.n ? pill("on", "In use") : pill("off", "No feed")),
      ...other.map(([s, v]) => row(esc(s), "Other tracker source", v, pill("on", "In use"))),
      ...(other.length ? [] : [`<tr class="blank"><td colspan="3"></td></tr>`]),
      row("PR Network", "Outlets and journalists", prn, prn.n ? pill("on", "In use") : pill("off", "No feed")),
      `<tr><td><b>Apollo ${apo ? pill("on", "Connected") : pill("part", "No accounts")}</b><small>${sent} emailed · ${rep} replied</small></td><td class="r">${apo || `<span class="muted">0</span>`}</td><td class="r"><span class="muted">–</span></td></tr>`,
    ];
    $("sources").innerHTML = `<table class="st"><thead><tr><th>Source</th><th class="r">Companies</th><th class="r">Last added</th></tr></thead><tbody>${rows.join("")}</tbody></table>`
      + (ts ? "" : `<p class="empty">No Outreach Tracker copied for ${esc(CLIENTS[key][0])}, so counts are 0.</p>`);
  }

  // ---------- page ----------
  function banner() {
    const b = $("banner");
    if (st.store === "missing") { b.hidden = false; b.innerHTML = `Saving is off: the <code>planning</code> table isn't in Supabase yet. Run <code>supabase/planning.sql</code> once in the Supabase SQL editor. Until then you can draft here; the draft stays in this browser only.`; }
    else if (st.store === "error") { b.hidden = false; b.textContent = "Could not read the saved planning data: " + st.storeErr; }
    else b.hidden = true;
  }
  async function show() {
    document.title = `${CLIENTS[key][0]} · Planning · Outreach Desk`; $("title").textContent = CLIENTS[key][0] + " planning";
    st.editing = false; await loadPlan(); banner(); drawLists(); drawRefill(); drawSources();
    CatMap.show(key, st.saved, st.trackers[key], st.sites[CLIENTS[key][1]]);
  }
  bindLists();
  (async () => {
    await Shell.mount("planning", key, k => { if (!CLIENTS[k]) return; if (st.hasDraft && st.editing && !confirm("Leave without saving? Your draft stays in this browser.")) return; key = k; history.replaceState(null, "", "?c=" + k); show(); });
    const me = window.__me || {};
    if (me.role !== "admin") { if (me.role === "client") location.replace("client.html"); return; }  // internal page: admins only
    try { await loadShared(); } catch (e) { $("banner").hidden = false; $("banner").textContent = "Could not load data: " + (e.message || e); }
    show();
  })();
})();
