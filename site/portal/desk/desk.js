// Second Chair: the screen. Every job on one page, and five steps in each: walk, scope, items, handoff, numbers. Data comes from an adapter (portal.js, or the preview page's own).
import { nextFor, lessons, localDay, scopeNow, corrections, fit, area, itemsNow, itemText, itemFixes, workHours, scorecard, GOAL } from "./logic.js";
import { room } from "./room.js";

const SECTIONS = ["Ceiling", "Walls", "Floor", "Millwork & trim", "Cabinetry & countertops", "Plumbing", "Electrical", "HVAC", "Tile", "Whole job", "Misc"];
const ACTIONS = ["Take out", "Replace", "Take out and replace", "Detach and reset", "Install", "Repair", "Clean", "Seal", "Paint", "Move and store", "Protect", "Labor"];
const LOSS = ["Water", "Fire", "Storm", "Mold", "Other"];
const KIND = { walk: "Walking the house", scope: "Writing the scope", note: "Explaining it", send: "Sending it" };
const STEP = [["walk", "Walk"], ["check", "Scope"], ["items", "Items"], ["handoff", "Handoff"], ["numbers", "Numbers"]];
const THINK = {
  walk: ["Listening to the walkthrough", "Finding what matters to them", "Writing down every promise", "Going room by room, ceiling to floor", "Looking for what nobody said out loud"],
  build: ["Breaking the scope into items", "Working out the sizes you gave", "Writing the handoff for your project manager"],
  teach: ["Writing this scope myself, without looking at yours", "Comparing mine with yours", "Working out what you do that I didn't"],
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const $ = (s) => document.querySelector(s);
const nowLocal = () => { const d = new Date(); return localDay(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
const nice = (v) => { const d = new Date(String(v).length <= 10 ? v + "T12:00" : v); return isNaN(d) ? "" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); };
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
// The words behind a claim stay one tap away. A claim with no real words behind it says so out loud.
const said = (x) => (x.quote ? (x.verified ? `<details class="ev"><summary>Where I heard it</summary><p>${esc(x.quote)}</p></details>` : `<p class="nosay">I couldn't find those words in the walkthrough. Check this one.</p>`) : "");
const heard = (list) => (list.some((x) => x.quote) ? `<details class="ev"><summary>Where I heard this</summary>${list.filter((x) => x.quote).map((x) => `<p>${esc(x.quote)}</p>`).join("")}</details>` : "");

export function start(io) {
  const app = $("#app");
  let H = null, J = null, tab = "walk", busy = null, error = "", tick = 0, mic = null, R = null;
  let editing = "", adding = "", own = false, teaching = false; // what is open on the screen right now
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 3000); };
  const fail = (e) => { error = e.message || "That didn't work. Try again."; draw(); };
  const save = async (patch) => { const r = await io.save(J.id, patch); if (J && r.job.id === J.id) J = r.job; if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}. Second Chair never reads Xactimate content.`); return r; };

  // ---------- home: every job, the scorecard, and what it has learned ----------
  const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const hrs = (h) => (h < 10 ? h.toFixed(1) : String(Math.round(h)));
  const result = (j) => (j.outcome === "signed" ? ["Signed", "signed"] : j.outcome === "lost" ? ["Lost", "lost"] : j.sentAt ? ["Waiting", ""] : ["", ""]);
  const pips = (j) => `<i class="pips" aria-hidden="true">${STEP.map(([k]) => `<u class="${doneOf(j)[k] ? "on" : ""}"></u>`).join("")}</i>`;
  function home() {
    const jobs = H.jobs, hot = !jobs.length, S = scorecard(jobs), first = jobs.map((j) => ({ j, n: nextFor(j) })).find((x) => x.n && !x.n.idle);
    const access = H.admin ? `<section class="sect"><details ${H.open ? "" : "open"}><summary>EDIFY only: who can use this</summary><p class="mute">${H.open ? `On for ${esc(H.company || "this client")}${H.desk.until ? " through " + nice(H.desk.until) : ""}, ${H.desk.plan === "monthly" ? "paid monthly" : "part of the 30 days"}.` : `Off for ${esc(H.company || "this client")}. They see nothing until you turn it on.`} ${H.use ? `${H.use.runs} of ${H.use.of} reads used this month.` : ""}</p>
      <div class="acts"><button data-do="access" data-v="program">Turn on for 30 days</button><button data-do="access" data-v="monthly">Turn on monthly</button>${H.open ? '<button class="text" data-do="access" data-v="off">Turn off</button>' : ""}</div></details></section>` : "";
    if (!H.open && !H.admin) return `<header class="top"><div class="in"><h1>Second Chair isn't on yet</h1><p class="sub">Message EDIFY and we'll turn it on for your team.</p></div></header>`;
    const left = R ? R.questions.filter((q) => !q.done).length : 0, knows = R ? R.base.filter((b) => !b.off).length + R.rules.length : 0, P = R?.proposed.length || 0;
    const lit = first?.j.scope ? [...new Set(scopeNow(first.j).lines.map((l) => l.section))] : ["Floor", "Cabinetry & countertops", "Millwork & trim"];
    return `<header class="top hero"><div class="in"><div>
      <p class="when">${hot ? "Second Chair" : first ? "Pick up where you left off" : "Nothing left to do"}</p>
      <h1>${hot ? "Start with a walkthrough" : first ? esc(first.j.name || "Untitled job") : "Every job is up to date"}</h1>
      <p class="sub">${hot ? "Bring the transcript. You get the scope, the items to enter, and the handoff for your project manager." : first ? esc(first.n.text) + "." : "Add the next walkthrough when you have one."}</p>
      ${H.ready ? "" : '<p class="sub"><b>Second Chair isn\'t connected yet.</b> You can add walkthroughs now and read them once it is.</p>'}
      <div class="acts">${first ? `<a class="btn go" href="#job-${first.j.id}">Open it</a>` : ""}<button class="${first ? "" : "go"}" data-do="new">New walkthrough</button></div></div>${room(lit, { name: "kitchen" })}</div></header>
      <div class="body"><div class="in">
      ${hot ? "" : `<section class="sect wide"><h2>Jobs</h2><ul class="jobs">${jobs.map((j) => { const [t, c] = result(j), n = nextFor(j), h = workHours(j); return `<li><a href="#job-${j.id}"><b>${esc(j.name || "Untitled job")}</b><span class="nx">${esc(n ? n.text : j.outcomeWhy || "Done")}</span>${pips(j)}<span class="fig">${j.price ? usd(j.price) : ""}</span><span class="fig">${h ? hrs(h) + " hr" : ""}</span><span class="st ${c}">${t}</span></a></li>`; }).join("")}</ul></section>`}
      <section class="sect wide"><h2>Scorecard</h2>${S.sent ? `<div class="nums">
        <div class="lead1"><b>${S.perHour === null ? "–" : usd(S.perHour)}</b><span>${S.perHour === null ? "sales per estimating hour. Needs a price, both times and one signed or lost job." : "sales for every hour spent estimating"}</span></div>
        <div><b>${S.hours === null ? "–" : hrs(S.hours)}<i> hr</i></b><span>per estimate. Goal: ${GOAL.hours}</span></div>
        <div><b>${S.close === null ? "–" : Math.round(S.close * 100)}<i>%</i></b><span>${S.decided ? `signed, ${S.won} of ${S.decided}` : "signed"}. Goal: ${GOAL.close * 100}%</span></div>
        <div><b>${S.size === null ? "–" : usd(S.size)}</b><span>average job</span></div></div>` : '<p class="lead">Fills in after your first estimate goes out.</p>'}</section>
      ${R ? `<section class="sect wide learn"><div><h2>${P ? `I noticed ${plural(P, "thing")} about how you work` : "What I know about how you work"}</h2><p>${P ? "Tell me if I got it right, and I'll do it that way from now on." : `${knows} things so far. ${left ? `${plural(left, "quick question")} would teach me how you'd call the close ones.` : "Every fix you make teaches me a little more."}`}</p></div><a class="btn" href="#rhythm">${P ? "Take a look" : left ? "Teach me" : "See it all"}</a></section>` : ""}
      ${access}</div></div>`;
  }

  // ---------- my rhythm: what it knows, and how to teach it ----------
  const proposals = () => (R?.proposed.length ? `<section class="sect wide prop"><h2>Did I get this right?</h2><p class="lead">I noticed this from how you work. Say yes and I'll do it on every job.</p><div class="cards">${R.proposed.map((x) => `<div class="card"><textarea rows="2" data-prop="${x.id}" aria-label="What I noticed">${esc(x.text)}</textarea><p class="mute">${esc(x.why)} From ${esc(x.from)}.</p><div class="acts"><button class="go" data-do="keep" data-id="${x.id}">Yes, always</button><button data-do="pass" data-id="${x.id}">No, just that once</button></div></div>`).join("")}</div></section>` : "");
  function rhythm() {
    if (busy === "teach") return `<header class="top slim"><div class="in"><h1>Your rhythm</h1></div></header><div class="body"><div class="in">${thinking("teach")}</div></div>`;
    const q = R.questions.find((x) => !x.done), n = R.questions.filter((x) => x.done).length, fits = [...H.jobs].reverse().map((j) => ({ name: j.name, f: fit(j) })).filter((x) => x.f).slice(-6), ex = R.examples.at(-1);
    return `<header class="top slim"><div class="in"><p class="when"><a href="#home">All jobs</a></p><h1>Your rhythm</h1><p class="sub">How you walk a house and write a scope. I follow this on every job, so fix anything that isn't you.</p></div></header>
      <div class="body"><div class="in">${oops()}${proposals()}
      ${q ? `<section class="sect wide ask"><div class="cnt"><b>${n + 1}</b>of ${R.questions.length}</div><div><p class="when">How would you call it?</p><h2>${esc(q.q)}</h2><div class="opts">${q.a.map((a, i) => `<button data-key="${i + 1}" data-do="answer" data-q="${q.id}" data-i="${i}">${esc(a)}</button>`).join("")}${own ? "" : `<button data-key="${q.a.length + 1}" data-do="own">It depends. Let me say it</button>`}</div>${own ? `<div class="form" style="margin-top:14px"><label>Say how you call it<textarea id="f-own" rows="3"></textarea></label><div class="acts" style="margin:0"><button class="go" data-do="answer" data-q="${q.id}">Save it</button></div></div>` : ""}<button class="text" data-do="answer" data-q="${q.id}" data-i="-1">Skip this one</button></div></section>` : ""}
      <section class="sect"><h2>Teach me with a job you know</h2><p class="lead">Give me a walkthrough and the scope you'd write for it. I write mine first without looking, then learn from the difference. This is the fastest way to get me sounding like you.</p>
        ${ex ? `<div class="score"><b>${ex.got.length} of ${ex.got.length + ex.missed.length}</b><div><p>of your lines on ${esc(ex.name)}, written without seeing yours.</p>${ex.missed.length ? `<p class="mute">I didn't have: ${esc(ex.missed.slice(0, 5).join("; "))}.</p>` : ""}</div></div>` : ""}
        ${teaching ? `<div class="form"><label>Call it something<input id="t-name" placeholder="Kitchen and hall bath, water" autocomplete="off"></label><label>The walkthrough<textarea id="t-walk" rows="8" placeholder="The recording's text, or just tell it: what you saw, room by room"></textarea></label><label>The scope you'd write<textarea id="t-mine" rows="8" placeholder="In your own words, one line each. Never paste Xactimate pages."></textarea></label><label class="tick"><input type="checkbox" id="t-consent"><span>Everyone in the room knew about the recording and said yes, or there wasn't a recording.</span></label><p class="mute">Leave out last names and addresses. I keep the last three jobs you teach me until you remove them.</p><div class="acts" style="margin:0"><button class="go" data-do="teach">Learn from this</button></div></div>` : `<div class="acts"><button class="${q ? "" : "go"}" data-do="openteach">Teach me with a job</button></div>`}
        ${R.examples.length ? `<ul class="list">${R.examples.map((e) => `<li class="split"><span><b>${esc(e.name)}</b><br><span class="mute">Had ${e.got.length} of your ${e.got.length + e.missed.length} lines</span></span><button class="text" data-do="unteach" data-id="${e.id}">Remove</button></li>`).join("")}</ul>` : ""}</section>
      ${fits.length ? `<section class="sect"><h2>How close my scopes are to yours</h2><p class="lead">Lines you left alone, out of everything in your final scope.</p>${fits.map((x, i) => `<div class="bar ${i === fits.length - 1 ? "hot" : ""}"><div><span>${esc(x.name || "Untitled job")}</span><span>${x.f.right} of ${x.f.of}</span></div><i style="--w:${(x.f.right / x.f.of) * 100}%"></i></div>`).join("")}</section>` : ""}
      <section class="sect"><h2>What I know</h2>${Object.entries(KIND).map(([k, t]) => `<h3 class="kind ${k === "walk" ? "know0" : ""}">${t}</h3><ul class="know">${R.rules.filter((x) => x.kind === k).map((x) => `<li class="own">${editing === x.id ? `<textarea rows="2" id="f-rule" aria-label="Change this">${esc(x.text)}</textarea><div class="acts"><button class="go" data-do="saverule" data-id="${x.id}">Save</button><button class="text" data-do="droprule" data-id="${x.id}">Forget it</button></div>` : `<span>${esc(x.text)}<small>${esc(x.from)}</small></span><button class="text" data-do="editrule" data-id="${x.id}">Change</button>`}</li>`).join("")}${R.base.filter((b) => b.kind === k).map((b) => `<li class="${b.off ? "off" : ""}"><span>${esc(b.text)}</span><button class="text" data-do="off" data-id="${b.id}" data-v="${b.off ? "" : 1}">${b.off ? "Use it again" : "Not me"}</button></li>`).join("")}</ul>${adding === "k-" + k ? `<div class="form addrule"><textarea rows="2" id="f-rule" aria-label="Something I should always do" placeholder="Something you always do"></textarea><div class="acts" style="margin:0"><button class="go" data-do="addrule" data-k="${k}">Save it</button></div></div>` : `<button class="text" data-do="add" data-v="k-${k}">Add one</button>`}`).join("")}</section></div></div>`;
  }

  // ---------- job ----------
  const doneOf = (j) => { const n = j.numbers || {}; return { walk: !!j.scope, check: !!j.agreedAt, items: !!j.items && (!!j.sentAt || itemsNow(j).every((x) => x.mark)), handoff: !!j.handoff, numbers: !!(j.sentAt && j.price && n.siteMin > 0 && n.writeMin > 0) }; };
  const can = (t) => t === "walk" || (t === "check" ? !!J.scope : !!J.agreedAt);
  const best = () => nextFor(J)?.step || "numbers";
  const thinking = (k) => `<div class="think"><div class="scan" aria-hidden="true">${room([], { name: "kitchen" })}${room([], { name: "kitchen" })}</div><h2 id="think">${THINK[k][Math.min(THINK[k].length - 1, Math.floor(tick / 7))]}…</h2><p class="mute">Usually a minute or two. You can leave this screen. Your work is saved.</p></div>`;
  const oops = () => (error ? `<p class="err" role="alert" style="margin-bottom:18px">${esc(error)}</p>` : "");

  function walkTab() {
    if (busy === "walk") return thinking("walk");
    if (!J.people && !J.scope) {
      const d = J.transcript ? J : { ...J, ...draftOf(J.id) };
      return `${oops()}<div class="form">
        <label>The walkthrough<textarea id="f-transcript" rows="11" placeholder="Paste the text from your recorder, or talk it in">${esc(d.transcript)}</textarea></label>
        <div class="acts" style="margin-top:-8px"><button data-do="file">Choose a text file</button><input type="file" id="file" accept=".txt,.md,.vtt,.srt,text/plain" hidden>${(mic = mic || io.mic?.()) ? '<button data-do="mic" id="mic">Talk it in</button>' : ""}<span class="mute">Never paste Xactimate pages. I leave those lines out.</span></div>
        <div class="row"><label>When you walked it<input type="datetime-local" id="f-walkedAt" value="${esc((d.walkedAt || nowLocal()).slice(0, 16))}"></label><label>Estimator<input id="f-estimator" value="${esc(d.estimator || H.last || "")}" placeholder="First name" autocomplete="off"></label></div>
        <label>Anything they didn't say out loud<textarea id="f-notes" rows="2" placeholder="Optional. What you saw but didn't mention.">${esc(d.notes)}</textarea></label>
        <label class="tick"><input type="checkbox" id="f-consent" ${d.consent ? "checked" : ""}><span>Everyone in the room knew about the recording and said yes, or there wasn't a recording.</span></label>
        <div class="acts" style="margin-top:0"><button class="go" data-do="listen">Read the walkthrough</button></div></div>`;
    }
    const p = J.people;
    return `${oops()}${p ? `<section class="lede"><p class="story">${esc(p.story)}</p><div class="acts">${J.scope ? '<button class="go" data-do="tab" data-v="check">See the scope</button>' : '<button class="go" data-do="again" data-step="scope">Read the scope</button>'}</div></section>
      <section class="sect"><h2>What matters to ${esc(p.homeowner || "them")}</h2>${p.cares.length ? `<ul class="list">${p.cares.map((c) => `<li><b>${esc(c.what)}</b></li>`).join("")}</ul>${heard(p.cares)}` : '<p class="lead">Nothing personal came up. Ask what they\'re most worried about.</p>'}</section>
      <section class="sect"><h2>What you promised</h2><ul class="list">${p.promises.map((c) => `<li class="split"><span><b>${esc(c.what)}</b></span>${c.due ? `<span class="due">${esc(c.due)}</span>` : ""}</li>`).join("") || '<li class="mute">No promises were made.</li>'}</ul>${heard(p.promises)}</section>
      <section class="sect coach"><h2>One thing for the next house</h2><p>${esc(p.focus.moment)} ${esc(p.focus.why)}</p><p class="say">“${esc(p.focus.say)}”</p></section>` : `<p>The people part didn't come back. <button class="text" data-do="again" data-step="people">Try again</button></p>`}
      <details><summary>The walkthrough itself</summary>${J.transcript ? `<div class="pre">${esc(J.transcript)}</div><div class="acts"><button class="text" data-do="redo">Change it and read again</button><button class="text" data-do="forget">Erase the walkthrough text</button></div>` : '<p class="mute">Erased. What Second Chair learned from it is still here.</p>'}</details>`;
  }

  const note = (id, text, label) => `<div class="note"><div><span>${label}</span><button data-do="copynote" data-id="${id}">Copy</button></div><textarea rows="2" data-note="${id}" aria-label="${label}">${esc(text)}</textarea></div>`;
  const editor = (l, rm) => `<div class="edit form">${l.quote && l.verified ? `<p class="heard">${esc(l.quote)}</p>` : ""}<label>The work<textarea rows="2" id="e-work">${esc(l.work || "")}</textarea></label><div class="row"><label>Size<input id="e-size" value="${esc(l.size || "")}" placeholder="14 x 12"></label><label>Section<select id="e-section">${SECTIONS.map((x) => `<option ${x === l.section ? "selected" : ""}>${x}</option>`).join("")}</select></label></div><div class="acts" style="margin:0"><button class="go" data-do="saveline" data-id="${l.id || ""}" data-room="${esc(rm)}">Save</button>${l.id ? `<button data-do="cutline" data-id="${l.id}">Take it out</button>` : ""}<button class="text" data-do="stopedit">Never mind</button></div></div>`;
  function checkTab() {
    if (busy === "walk") return thinking("walk");
    const s = scopeNow(J), miss = s.missing, at = miss.find((l) => !J.marks[l.id]), k = miss.indexOf(at), n = (v) => miss.filter((l) => J.marks[l.id] === v).length;
    const added = miss.filter((l) => ["caught"].includes(J.marks[l.id])), rooms = [...new Set([...s.lines, ...added].map((l) => l.room || W))];
    let no = 0; const num = {};
    const row = (l, prev) => { const head = l.section === prev ? "" : `<li class="sec">${esc(l.section)}</li>`; if (editing === l.id) return `${head}<li>${editor(l, l.room)}</li>`; const out = J.marks[l.id] === "no", a = area(l);
      return `${head}<li class="ln ${out ? "out" : ""} ${l.id === fresh ? "fresh" : ""}" data-sec="${esc(l.section)}"><span class="no">${num[l.id] || ""}</span><div><button class="line" data-do="edit" data-id="${l.id}" aria-label="Change: ${esc(l.work)}">${esc(l.work)}</button>${l.mine && !out ? '<small class="yours">Your words</small>' : ""}${l.sizeUnsure ? `<p class="nosay">Nobody said ${esc(l.size)}. Check this size.</p>` : ""}${l.quote && !l.verified && !l.mine ? said(l) : ""}${l.unusual && l.note && !out ? `<details class="ev"><summary>Note to put under it</summary>${note(l.id, J.notesFor[l.id] ?? l.note, "Say why it's here")}${checks(l.checks, J.notesFor[l.id] ?? l.note)}</details>` : ""}</div>
        <span class="sz">${out ? `<button class="text" data-do="mark" data-id="${l.id}" data-v="no">Put it back</button>` : `${esc(l.size || "")}${a ? `<small>${a}</small>` : ""}`}</span></li>`; };
    return `${oops()}
      ${at ? `<section class="deck ${fresh ? "next" : ""}"><div class="cnt"><b>${k + 1}</b>of ${miss.length}</div><div><p class="when">${esc(at.room || "Whole home")}. Nobody said this out loud</p><h2>${esc(at.work)}</h2><p class="lead">${esc(at.why)}</p>${said(at)}<div class="opts"><button data-key="1" class="go" data-do="mark" data-id="${at.id}" data-v="caught">Missed it. Add it</button><button data-key="2" data-do="mark" data-id="${at.id}" data-v="in">Already have it</button><button data-key="3" data-do="mark" data-id="${at.id}" data-v="no">Not needed</button></div></div></section>` : miss.length ? `<section class="deck done"><h2>${n("caught") ? `${plural(n("caught"), "missed item")} added` : "Nothing slipped through"}</h2><p class="lead">${n("in")} you already had, ${n("no")} not needed</p><button class="text" data-do="redeck">Go through them again</button></section>` : ""}
      <section class="sect wide"><h2>Your scope, ceiling to floor</h2><p class="lead">Tap any line to fix it. I learn from every change.</p>
      ${rooms.map((r) => { const ls = [...s.lines, ...added].filter((l) => (l.room || W) === r).sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section)), live = ls.filter((l) => J.marks[l.id] !== "no"), size = live.find((l) => area(l))?.size || ""; for (const l of live) num[l.id] = ++no;
        return `<article class="rmx"><div class="pic">${room(live.map((l) => ({ section: l.section, n: num[l.id], fresh: l.id === fresh })), { name: r, size, label: `${esc(r)}, with the parts being worked on hatched in blue` })}<p class="cap">Numbers match the list. Not to scale.</p></div><div><h3>${esc(r)}</h3><ul class="lines">${ls.map((l, i) => row(l, ls[i - 1]?.section)).join("")}</ul>${adding === r ? editor({ section: "Misc" }, r) : `<button class="text" data-do="add" data-v="${esc(r)}">Add a line</button>`}</div></article>`; }).join("")}</section>
      ${s.lines.length && J.scope.unknown.length ? `<section class="sect"><h2>Get these before you send</h2><ul class="list">${J.scope.unknown.map((u) => `<li><b>${esc(u.what)}</b><p>${esc(u.how)}</p></li>`).join("")}</ul></section>` : ""}
      <div class="acts end"><button class="go" data-do="agree">${J.items ? "Make the items again" : "That's my scope"}</button><span class="mute">Next I turn it into items to enter, and the handoff.</span></div>`;
  }

  // A stop stays until the words that caused it are gone.
  const flat = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const live = (list, text) => (list || []).filter((c) => c.level !== "stop" || flat(text).includes(flat(c.text)));
  const checks = (list, text) => { const l = live(list, text); return l.length ? `<ul class="chk note" style="padding:0;overflow:hidden">${l.map((c) => `<li class="${c.level}"><b>${c.level === "stop" ? "Change this before you copy it" : "Double-check"}</b>${esc(c.why)}${c.text ? ` <em>${esc(c.text)}</em>` : ""}</li>`).join("")}</ul>` : ""; };
  const missing = (step, what) => `${oops()}<section class="sect"><h2>${what} didn't come back</h2><p>Your scope is saved.</p><div class="acts"><button class="go" data-do="build" data-step="${step}">Try again</button></div></section>`;

  // ---------- items: worked through beside Xactimate, ticked off as they go in ----------
  const W = "Whole home";
  const byRoom = () => { const all = itemsNow(J), rooms = [...new Set(all.map((x) => x.room || W))]; let n = 0; return rooms.map((r) => ({ r, rows: all.filter((x) => (x.room || W) === r).map((x) => ({ ...x, n: x.mark === "no" ? "" : ++n })) })); };
  const itemForm = (x, rm) => `<div class="edit form"><label>The item<textarea rows="2" id="i-item">${esc(x.item || "")}</textarea></label><div class="row three"><label>Do what<select id="i-action">${ACTIONS.map((a) => `<option ${a === x.action ? "selected" : ""}>${a}</option>`).join("")}</select></label><label>How much<input id="i-qty" inputmode="decimal" value="${esc(x.qty ?? "")}"></label><label>Unit<select id="i-unit">${["", "SF", "LF", "SY", "EA", "HR"].map((u) => `<option ${u === (x.unit || "") ? "selected" : ""}>${u}</option>`).join("")}</select></label></div><div class="acts" style="margin:0"><button class="go" data-do="saveitem" data-id="${x.id || ""}" data-room="${esc(rm)}">Save</button>${x.id ? `<button data-do="markitem" data-id="${x.id}" data-v="no">Take it out</button>` : ""}<button class="text" data-do="stopedit">Never mind</button></div></div>`;
  function itemsTab() {
    if (busy === "build") return thinking("build");
    if (!J.items) return missing("items", "The items");
    const G = byRoom(), all = G.flatMap((g) => g.rows).filter((x) => x.mark !== "no"), inn = all.filter((x) => x.mark === "in").length;
    const row = (x) => { if (editing === x.id) return `<li>${itemForm(x, x.room)}</li>`; const out = x.mark === "no";
      return `<li class="ln it ${out ? "out" : ""} ${x.mark === "in" ? "in" : ""} ${x.id === fresh ? "fresh" : ""}">${out ? "<span></span>" : `<button class="box" role="checkbox" aria-checked="${x.mark === "in"}" data-do="markitem" data-id="${x.id}" data-v="in" aria-label="Entered: ${esc(x.item)}"></button>`}<div><span class="act">${esc(x.action)}</span><button class="line" data-do="edit" data-id="${x.id}" aria-label="Change: ${esc(x.item)}">${esc(x.item)}</button>${x.mine && !out ? '<small class="yours">Your words</small>' : ""}${x.get && !out ? `<p class="nosay">${esc(x.get)}</p>` : ""}</div>
        <span class="sz">${out ? `<button class="text" data-do="markitem" data-id="${x.id}" data-v="no">Put it back</button>` : x.qty === "" ? "" : `<b>${x.qty.toLocaleString("en-US")}</b> ${esc(x.unit)}${x.how ? `<small>${esc(x.how)}</small>` : ""}`}</span></li>`; };
    return `${oops()}<section class="sect wide"><div class="bar2"><div><h2>Items to enter</h2><p class="lead">Tick each one as it goes into Xactimate. Tap the words to fix them.</p></div><p class="tally" aria-live="polite"><b>${inn}</b> of ${all.length} in</p></div><i class="run" style="--w:${all.length ? (inn / all.length) * 100 : 0}%"></i>
      ${G.map((g) => `<article class="rm2"><h3>${esc(g.r)}</h3><div><ul class="lines">${g.rows.map(row).join("")}</ul>${adding === "i-" + g.r ? itemForm({ action: "Replace" }, g.r) : `<button class="text" data-do="add" data-v="i-${esc(g.r)}">Add an item</button>`}</div></article>`).join("")}</section>
      <div class="acts end"><button class="go" data-do="itemsdone">On to the handoff</button><button data-do="copyitems">Copy the list</button><span class="mute">Plain words and sizes. You pick the matching item and price.</span></div>`;
  }

  // ---------- handoff: one page for the project manager ----------
  function handoffTab() {
    if (busy === "build") return thinking("build");
    if (!J.handoff) return missing("handoff", "The handoff");
    const text = J.handoff.body, stop = live(J.handoff.checks, text).some((c) => c.level === "stop"), blocks = text.split(/\n\s*\n/).map((b) => b.split("\n").filter(Boolean)).filter((b) => b.length);
    return `${oops()}${editing === "handoff" ? `<section class="form"><label>The handoff<textarea id="h-body" rows="22">${esc(text)}</textarea></label><div class="acts" style="margin:0"><button class="go" data-do="savehandoff">Save</button><button class="text" data-do="stopedit">Never mind</button></div></section>` : `<article class="sheet"><header><p class="when">Project manager handoff</p><h2>${esc(J.name || "Untitled job")}</h2><p class="mute">${[J.estimator && "From " + esc(J.estimator), J.walkedAt && "walked " + nice(J.walkedAt)].filter(Boolean).join(", ")}</p></header>
      ${blocks.map(([h, ...rows]) => { const ol = /^order of work/i.test(h), li = rows.map((x) => `<li>${esc(x.replace(/^[-•]\s*/, ""))}</li>`).join(""); return `<section class="${/^scope/i.test(h) ? "half" : ""}"><h3>${esc(h)}</h3>${ol ? `<ol>${li}</ol>` : `<ul>${li}</ul>`}</section>`; }).join("")}</article>${checks(J.handoff.checks, text)}
      <div class="acts end"><button class="go" data-do="copyhandoff" ${stop ? "disabled" : ""}>Copy the handoff</button><button data-do="edit" data-id="handoff">Change the words</button><button class="text" data-do="build" data-step="handoff">Write it again</button></div>`}`;
  }

  // ---------- numbers: what the scorecard needs from this job ----------
  function numbersTab() {
    const n = J.numbers || {}, s = scopeNow(J), live = [...s.lines, ...s.missing.filter((l) => ["in", "caught"].includes(J.marks[l.id]))].filter((l) => J.marks[l.id] !== "no"), h = workHours(J);
    const v = { lossType: n.lossType || (LOSS.includes(J.people?.lossType) ? J.people.lossType : "Water"), rooms: n.rooms || new Set(live.map((l) => l.room).filter((x) => x && x !== W)).size, trades: n.trades || new Set(live.map((l) => l.section).filter((x) => !/^(Whole job|Misc)$/.test(x))).size, budget: n.pmBudget }, res = J.outcome || "";
    const f = (id, label, val, extra = "") => `<label>${label}<input id="n-${id}" value="${esc(val ?? "")}" ${extra}></label>`;
    return `${oops()}<section class="sect"><h2>${doneOf(J).numbers ? "This job's numbers" : "Log it once it's sent"}</h2><div class="form numbers">
        <div class="row"><label>When it went out<input type="datetime-local" id="n-sentAt" value="${esc((J.sentAt || nowLocal()).slice(0, 16))}"></label>${f("price", "Estimate total", J.price, 'inputmode="decimal" placeholder="$"')}</div>
        <div class="row">${f("siteMin", "Minutes on site", n.siteMin, 'inputmode="numeric"')}${f("writeMin", "Minutes writing it", n.writeMin, 'inputmode="numeric"')}</div>
        ${h ? `<p class="mono hr">${hrs(h)} hours in all. Goal: ${GOAL.hours}</p>` : ""}
        <fieldset><legend>Where it stands</legend><div class="pills">${[["", "Waiting"], ["signed", "Signed"], ["lost", "Lost"]].map(([k, t]) => `<label><input type="radio" name="n-out" value="${k}" ${k === res ? "checked" : ""}><span>${t}</span></label>`).join("")}</div></fieldset>
        <label class="tick"><input type="checkbox" id="n-usedQC" ${n.usedQC ? "checked" : ""}><span>I ran the QC checklist before it went out</span></label>
        <label class="tick"><input type="checkbox" id="n-pmBudget" ${v.budget ? "checked" : ""}><span>The project manager has a budget</span></label>
        <details><summary>Filled in from your walkthrough</summary><div class="form" style="margin-top:12px"><div class="row"><label>Type of job<select id="n-lossType">${LOSS.map((x) => `<option ${x === v.lossType ? "selected" : ""}>${x}</option>`).join("")}</select></label>${f("location", "City", n.location, 'autocomplete="off"')}</div><div class="row">${f("rooms", "Rooms", v.rooms, 'inputmode="numeric"')}${f("trades", "Trades", v.trades, 'inputmode="numeric"')}</div></div></details>
        <div class="acts" style="margin:0"><button class="go" data-do="savenumbers">Save the numbers</button></div></div></section>`;
  }

  const at = (t) => STEP.findIndex(([k]) => k === t);
  function job() {
    return `<header class="top slim"><div class="in"><p class="when"><a href="#home">All jobs</a></p><textarea class="name" rows="1" id="f-name" aria-label="Job name" placeholder="Name this job">${esc(J.name)}</textarea><p class="sub">${J.sentAt ? "Sent " + nice(J.sentAt) : J.walkedAt ? "Walked " + nice(J.walkedAt) : "Start with the walkthrough"}</p>
      <div class="steps" style="--n:${STEP.length};--i:${at(tab)};--from:${at(was || tab)}">${STEP.map(([k, t]) => `<button data-do="tab" data-v="${k}" class="${doneOf(J)[k] ? "done" : ""}" ${tab === k ? 'aria-current="step"' : ""} ${can(k) ? "" : "disabled"}>${t}</button>`).join("")}</div></div></header>
      <div class="body"><div class="in">${{ walk: walkTab, check: checkTab, items: itemsTab, handoff: handoffTab, numbers: numbersTab }[tab]()}<div class="acts" style="margin-top:56px"><button class="text" data-do="del">Delete this job</button></div></div></div>`;
  }

  // ---------- wiring ----------
  // Movement plays when you arrive somewhere (top) or when something was just added (fresh), never on a plain redraw.
  let settle = 0, was = "", fresh = "", learned = "";
  function draw(top) { app.className = top ? "enter" : ""; app.innerHTML = J ? job() : location.hash === "#rhythm" && R ? rhythm() : home(); was = J ? tab : ""; fresh = ""; if (top) { scrollTo(0, 0); clearTimeout(settle); settle = setTimeout(() => (app.className = ""), 1500); } }
  // Between screens, the job's name travels from the list to the panel and back. Browsers that can't do this just switch.
  const carry = (id) => { const a = id && app.querySelector(`[href="#job-${id}"]`), el = a && (a.closest(".hero .acts") ? app.querySelector(".hero h1") : a.querySelector("b")); if (el) el.style.viewTransitionName = "job"; };
  const glide = (id) => { if (!document.startViewTransition || !app.firstElementChild?.matches(".top") || matchMedia("(prefers-reduced-motion:reduce)").matches) return draw(true); carry(id); return document.startViewTransition(() => { draw(true); if (!J) carry(id); }).updateCallbackDone; };
  const draftOf = (id) => { try { return JSON.parse(localStorage.getItem(io.draftKey + id) || "{}"); } catch { return {}; } };
  const keepDraft = () => { if (!J || !$("#f-transcript")) return; try { localStorage.setItem(io.draftKey + J.id, JSON.stringify(form())); } catch {} };
  const form = () => ({ transcript: $("#f-transcript").value, notes: $("#f-notes").value, walkedAt: $("#f-walkedAt").value, estimator: $("#f-estimator").value, consent: $("#f-consent").checked });
  async function think(kind, fn) {
    if (busy) return; const id = J.id; busy = kind; error = ""; tick = 0; draw(true);
    const t = setInterval(() => { tick++; const el = $("#think"); if (el && THINK[kind]) el.textContent = THINK[kind][Math.min(THINK[kind].length - 1, Math.floor(tick / 7))] + "…"; }, 1000);
    try { await fn(id); busy = null; } catch (e) { busy = null; if (J?.id === id) error = e.message; else toast(e.message); }
    clearInterval(t); if (J?.id === id) draw(true); else if (!J) { H = { ...(await io.home()), last: H.last }; draw(); toast("Second Chair finished reading."); }
  }
  const keepRhythm = async (patch) => { R = await io.rhythm(patch); };
  // After a scope is agreed, look at what they changed. Quiet: if it fails, nothing is lost and nobody is bothered.
  const learnFrom = (id, extra) => io.ask(id, "learn", extra).then(async () => { const h = await io.home(); R = h.rhythm; if (!busy && J?.id === id && !/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) { const y = scrollY; draw(); scrollTo(0, y); } }).catch(() => {});
  const land = (id, r) => { if (J?.id === id && r.job) J = r.job; if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}. Second Chair never reads Xactimate content.`); };
  // Both halves run at once. If one fails the other still lands, and the page offers that half again.
  const listen = (steps) => think("walk", async (id) => {
    const rs = await Promise.allSettled(steps.map((s) => io.ask(id, s)));
    const ok = rs.some((r) => r.status === "fulfilled"), bad = rs.find((r) => r.status === "rejected");
    if (ok) land(id, { job: await io.get(id) });
    if (ok && J?.id === id && J.scope && steps.includes("scope")) tab = "check";
    if (bad) throw bad.reason;
  });
  const build = (steps) => think("build", async (id) => {
    const rs = await Promise.allSettled(steps.map((s) => io.ask(id, s))), bad = rs.find((r) => r.status === "rejected");
    if (rs.some((r) => r.status === "fulfilled")) land(id, { job: await io.get(id) });
    if (bad) throw bad.reason;
  });

  const DO = {
    async new() { const last = H.jobs[0]?.estimator; J = await io.create(); H.last = last; location.hash = "job-" + J.id; },
    async access(b) { const v = b.dataset.v, d = new Date(); d.setDate(d.getDate() + 30); await io.access({ on: v !== "off", plan: v === "monthly" ? "monthly" : "program", until: v === "program" ? localDay(d) : null }); H = await io.home(); draw(); toast("Saved"); },
    tab(b) { tab = b.dataset.v; error = ""; draw(true); },
    file() { $("#file").click(); },
    mic(b) {
      if (b.classList.contains("live")) return mic.stop();
      b.classList.add("live"); b.textContent = "Listening. Tap to stop";
      mic.start((t) => { const f = $("#f-transcript"); if (f && t) { f.value += (f.value && !/\s$/.test(f.value) ? "\n" : "") + t; keepDraft(); } }, (why) => { const m = $("#mic"); if (m) { m.classList.remove("live"); m.textContent = "Talk it in"; } if (why) toast(why); });
    },
    async listen() {
      const f = form(); error = "";
      if (f.transcript.trim().length < 40) return fail(new Error("Add the walkthrough first. Even two minutes of talking helps."));
      if (!f.consent) return fail(keepErr("Check the box about the recording first."));
      mic && mic.stop?.();
      await save(f); if (!J.transcript) return fail(new Error("That was all estimate lines, which I can't read. Paste what people said."));
      try { localStorage.removeItem(io.draftKey + J.id); } catch {}
      await listen(["people", "scope"]);
    },
    again: (b) => listen([b.dataset.step]),
    async redo() { const d = { transcript: J.transcript, notes: J.notes, walkedAt: J.walkedAt, estimator: J.estimator, consent: J.consent }; await save({ transcript: "" }); try { localStorage.setItem(io.draftKey + J.id, JSON.stringify(d)); } catch {} J = { ...J, ...d, transcript: "" }; draw(true); },
    async forget(b) { if (!sure(b, "Tap again to erase it for good")) return; await save({ forget: true }); draw(); toast("Erased"); },
    async mark(b) { const { id, v } = b.dataset, nv = J.marks[id] === v ? "" : v; J.marks[id] = nv; fresh = nv ? id : ""; if (!nv) delete J.marks[id]; const y = scrollY; draw(); scrollTo(0, y); await save({ mark: { [id]: nv } }); if (nv === "caught") toast("Added to your scope"); },
    async redeck() { await save({ mark: Object.fromEntries(J.scope.missing.map((l) => [l.id, ""])) }); draw(true); },
    edit(b) { editing = b.dataset.id; adding = ""; keepY(draw); ($("#e-work") || $("#i-item") || $("#h-body"))?.focus({ preventScroll: true }); },
    stopedit() { editing = adding = ""; keepY(draw); },
    add(b) { adding = b.dataset.v; editing = ""; keepY(draw); ($("#e-work") || $("#i-item") || $("#f-rule"))?.focus({ preventScroll: true }); },
    async saveline(b) { const l = { work: $("#e-work").value, size: $("#e-size").value, section: $("#e-section").value }; if (!l.work.trim()) return toast("Say what the work is."); const { id } = b.dataset; await save(id ? { line: { id, ...l } } : { addLine: { ...l, room: b.dataset.room === "Whole home" ? "" : b.dataset.room } }); editing = adding = ""; fresh = id || J.added?.at(-1)?.id || ""; keepY(draw); toast(id ? "Got it. I'll remember how you said it." : "Added"); },
    async cutline(b) { const { id } = b.dataset; await save(id[0] === "a" ? { dropLine: id } : { mark: { [id]: "no" } }); editing = ""; keepY(draw); },
    async agree(b) { if (J.items && !sure(b, "Tap again. Your item list starts over")) return; const id = J.id, changed = corrections(J); await save({ agree: true }); if (changed) learnFrom(id); tab = "items"; return build(["items", "handoff"]); },
    build: (b) => build([b.dataset.step]),
    async markitem(b) { const { id, v } = b.dataset, M = (J.itemMarks ||= {}), nv = M[id] === v ? "" : v; if (nv) M[id] = nv; else delete M[id]; if (id[0] === "x" && nv === "no") J.itemsAdded = J.itemsAdded.filter((x) => x.id !== id); editing = ""; keepY(draw); if (v === "in") app.querySelector(`.box[data-id="${id}"]`)?.focus({ preventScroll: true }); await save({ itemMark: { [id]: nv } }); },
    async saveitem(b) { const { id } = b.dataset, x = { item: $("#i-item").value, action: $("#i-action").value, qty: $("#i-qty").value, unit: $("#i-unit").value }; if (!x.item.trim()) return toast("Say what the item is."); await save(id ? { item: { id, ...x } } : { addItem: { ...x, room: b.dataset.room } }); editing = adding = ""; fresh = id || J.itemsAdded?.at(-1)?.id || ""; keepY(draw); toast(id ? "Got it. I'll remember how you said it." : "Added"); },
    copyitems: () => copy(byRoom().map((g) => [g.r, ...g.rows.filter((x) => x.mark !== "no").map((x) => `${x.n}. ${itemText(x)}${x.how ? ` (${x.how})` : ""}${x.qty === "" ? " (needs a size)" : ""}`)].join("\n")).join("\n\n")),
    itemsdone() { const f = itemFixes(J), key = JSON.stringify(f); if (f && learned !== J.id + key) { learned = J.id + key; learnFrom(J.id, { part: "items" }); } tab = "handoff"; draw(true); },
    copyhandoff: () => copy(`${J.name || "Job"}\n\n${J.handoff.body}`),
    async savehandoff() { const v = $("#h-body").value; if (!v.trim()) return toast("The handoff can't be empty."); await save({ handoff: v }); editing = ""; draw(true); },
    async savenumbers() {
      const g = (k) => $("#n-" + k).value, at = g("sentAt"), out = document.querySelector("[name=n-out]:checked")?.value || ""; if (!at) return toast("Add when it went out.");
      const p = { sentAt: at, price: g("price"), numbers: { siteMin: g("siteMin"), writeMin: g("writeMin"), lossType: g("lossType"), location: g("location"), rooms: g("rooms"), trades: g("trades"), usedQC: $("#n-usedQC").checked, pmBudget: $("#n-pmBudget").checked } };
      if (out !== (J.outcome || "")) p.outcome = out;
      await save(p); keepY(draw); toast(workHours(J) && J.price ? "Saved to your scorecard" : "Saved. Add the price and both times to count it.");
    },
    async keep(b) { await keepRhythm({ keep: { id: b.dataset.id, text: document.querySelector(`[data-prop="${b.dataset.id}"]`).value } }); keepY(draw); toast("Got it. Every job from now on."); },
    async pass(b) { await keepRhythm({ pass: b.dataset.id }); keepY(draw); },
    own() { own = true; keepY(draw); $("#f-own").focus({ preventScroll: true }); },
    async answer(b) { const i = b.dataset.i === undefined ? -1 : +b.dataset.i, text = b.dataset.i === undefined ? $("#f-own").value : ""; if (b.dataset.i === undefined && !text.trim()) return toast("Say how you call it, or skip it."); await keepRhythm({ answer: { q: b.dataset.q, i, text } }); own = false; keepY(draw); },
    openteach() { teaching = true; keepY(draw); $("#t-name").focus({ preventScroll: true }); },
    async teach() {
      const f = { name: $("#t-name").value, walk: $("#t-walk").value, mine: $("#t-mine").value, consent: $("#t-consent").checked };
      if (f.walk.trim().length < 40 || f.mine.trim().length < 20) return toast("Add the walkthrough and the scope you'd write.");
      if (!f.consent) return toast("Check the box about the recording first.");
      busy = "teach"; error = ""; tick = 0; draw(true); const t = setInterval(() => { tick++; const el = $("#think"); if (el) el.textContent = THINK.teach[Math.min(2, Math.floor(tick / 25))] + "…"; }, 1000);
      try { const r = await io.teach(f); if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}.`); H = { ...(await io.home()), last: H.last }; R = H.rhythm; teaching = false; } catch (e) { error = e.message; }
      clearInterval(t); busy = null; draw(true);
      if (error && !J) for (const [k, v] of Object.entries(f)) { const el = $("#t-" + k); if (el) el.type === "checkbox" ? (el.checked = v) : (el.value = v); }
    },
    async unteach(b) { if (!sure(b, "Tap again to remove it")) return; await keepRhythm({ forget: b.dataset.id }); keepY(draw); },
    async off(b) { await keepRhythm({ off: { id: b.dataset.id, v: !!b.dataset.v } }); keepY(draw); },
    editrule(b) { editing = b.dataset.id; adding = ""; keepY(draw); },
    async saverule(b) { await keepRhythm({ edit: { id: b.dataset.id, text: $("#f-rule").value } }); editing = ""; keepY(draw); },
    async droprule(b) { await keepRhythm({ drop: b.dataset.id }); editing = ""; keepY(draw); },
    async addrule(b) { await keepRhythm({ add: { kind: b.dataset.k, text: $("#f-rule").value } }); adding = ""; keepY(draw); toast("Got it"); },
    async copynote(b) { const t = document.querySelector(`[data-note="${b.dataset.id}"]`); await copy(t.value); },
    async del(b) { if (!sure(b, "Tap again to delete it")) return; await io.del(J.id); location.hash = "home"; toast("Deleted"); },
  };
  const keepY = (f) => { const y = scrollY; f(); scrollTo(0, y); };
  const keepErr = (m) => { keepDraft(); return new Error(m); };
  const sure = (b, m) => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = m; return false; };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast("Copied"); } catch { toast("Couldn't copy. Select the words and copy them."); } };

  app.addEventListener("click", async (e) => { const b = e.target.closest("[data-do]"); if (!b || b.disabled) return; if (b.dataset.do === "listen") keepDraft(); try { await DO[b.dataset.do](b); } catch (x) { fail(x); } });
  const lit = (e, v) => { const l = e.target.closest?.(".ln"), rm = l?.closest(".rmx"); if (rm) rm.querySelectorAll(".mk").forEach((g) => g.classList.toggle("hot", v && g.dataset.s === l.dataset.sec)); };
  // Number keys answer the question on the screen. Enter in the job's name saves it.
  addEventListener("keydown", (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; if (e.key === "Enter" && e.target.id === "f-name") { e.preventDefault(); return e.target.blur(); } if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || !/^[1-9]$/.test(e.key)) return; app.querySelector(`.opts [data-key="${e.key}"]`)?.click(); });
  app.addEventListener("pointerover", (e) => lit(e, true)); app.addEventListener("pointerout", (e) => lit(e, false));
  app.addEventListener("input", (e) => {
    if (/^f-(transcript|notes|walkedAt|estimator|consent)$/.test(e.target.id)) keepDraft();
  });
  app.addEventListener("change", async (e) => {
    const t = e.target;
    try {
      if (t.id === "f-name") await save({ name: t.value });
      else if (t.id === "file" && t.files[0]) { const raw = await t.files[0].text(); $("#f-transcript").value = raw.replace(/^WEBVTT.*$/m, "").replace(/^\d+\s*$/gm, "").replace(/^[\d:.,]+\s*-->\s*[\d:.,]+.*$/gm, "").replace(/\n{2,}/g, "\n").trim(); keepDraft(); toast("Got it"); }
      else if (t.dataset.note) { J.notesFor[t.dataset.note] = t.value; await save({ noteFor: { [t.dataset.note]: t.value } }); }
    } catch (x) { fail(x); }
  });
  async function route() {
    const id = location.hash.match(/^#job-(\w+)$/)?.[1], from = J?.id; error = editing = adding = ""; own = teaching = false;
    try {
      if (id) { if (J?.id !== id) J = await io.get(id); if (!J) throw new Error("gone"); tab = best(); }
      else { J = null; H = { ...(await io.home()), last: H?.last }; R = H.rhythm; }
      await glide(id || from);
    } catch (e) { J = null; app.innerHTML = `<p class="wait">${esc(e.message === "gone" ? "That job isn't here anymore." : e.message)}<br><br><a href="#home">Go to all jobs</a></p>`; }
  }
  addEventListener("hashchange", route);
  (async () => { try { H = await io.home(); R = H.rhythm; await route(); } catch (e) { app.innerHTML = `<p class="wait">${esc(e.message)}</p>`; } })();
  return { refresh: route };
}
