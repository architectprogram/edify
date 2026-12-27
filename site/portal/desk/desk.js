// Second Chair: the screen. Today, Jobs, How I work and Company, and six steps in each job: walk, scope, items, budget, handoff, numbers. Data comes from an adapter (portal.js, or the preview page's own).
import { isBlank, stageOf, money, needs, finished, budget, inkOf, KEEP, nextFor, localDay, scopeNow, corrections, fit, area, itemsNow, itemText, itemFixes, workHours, scorecard, GOAL } from "./logic.js";
import { room } from "./room.js";
import { handoffPdf } from "./pdf.js";

const SECTIONS = ["Ceiling", "Walls", "Floor", "Millwork & trim", "Cabinetry & countertops", "Plumbing", "Electrical", "HVAC", "Tile", "Whole job", "Misc"];
const ACTIONS = ["Take out", "Replace", "Take out and replace", "Detach and reset", "Install", "Repair", "Clean", "Seal", "Paint", "Move and store", "Protect", "Labor"];
const LOSS = ["Water", "Fire", "Storm", "Mold", "Other"];
const KIND = { walk: "Walking the house", scope: "Writing the scope", note: "Explaining it", send: "Sending it" };
const STEP = [["walk", "Walk"], ["check", "Scope"], ["items", "Items"], ["budget", "Budget"], ["handoff", "Handoff"], ["numbers", "Numbers"]];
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
  let editing = "", adding = "", own = false, teaching = false, later = [], jump = ""; // what is open on the screen right now
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 3000); };
  const fail = (e) => { error = e.message || "That didn't work. Try again."; draw(); };
  const save = async (patch) => { const r = await io.save(J.id, patch); if (J && r.job.id === J.id) J = r.job; if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}. Second Chair never reads Xactimate content.`); return r; };

  // ---------- home: every job, the scorecard, and what it has learned ----------
  const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const hrs = (h) => (h < 10 ? h.toFixed(1) : String(Math.round(h)));
  const usd2 = (n) => (n < 0 ? "-" : "") + usd(Math.abs(n));
  const pips = (j) => `<i class="pips" aria-hidden="true">${STEP.map(([k]) => `<u class="${doneOf(j)[k] ? "on" : ""}"></u>`).join("")}</i>`;
  const lit = (j) => (j.scope ? [...new Set(scopeNow(j).lines.map((l) => l.section))] : []);
  const roomName = (j) => scopeNow(j).lines[0]?.room || j.name || "";
  const real = () => H.jobs.filter((j) => !isBlank(j));
  const sorted = (jobs) => [...jobs].sort((a, b) => (+b.price || 0) - (+a.price || 0));
  function today() {
    if (!H.open && !H.admin) return `<header class="top"><div class="in"><h1>Second Chair isn't on yet</h1><p class="sub">Message EDIFY and we'll turn it on for your team.</p></div></header>`;
    const jobs = real(), hot = !jobs.length, S = scorecard(jobs), M = money(jobs), all = needs(jobs), pick = all.find((x) => x.kind === "do"), pj = pick && jobs.find((j) => j.id === pick.id), list = all.filter((x) => x !== pick), P = R?.proposed.length || 0, did = finished(jobs).slice(0, 5), goal = +H.co?.goal || 0;
    const access = H.admin ? `<section class="sect"><details ${H.open ? "" : "open"}><summary>EDIFY only: who can use this</summary><p class="mute">${H.open ? `On for ${esc(H.company || "this client")}${H.desk.until ? " through " + nice(H.desk.until) : ""}, ${H.desk.plan === "monthly" ? "paid monthly" : "part of the 30 days"}.` : `Off for ${esc(H.company || "this client")}. They see nothing until you turn it on.`} ${H.use ? `${H.use.runs} of ${H.use.of} reads used this month.` : ""}</p>
      <div class="acts"><button data-do="access" data-v="program">Turn on for 30 days</button><button data-do="access" data-v="monthly">Turn on monthly</button>${H.open ? '<button class="text" data-do="access" data-v="off">Turn off</button>' : ""}</div></details></section>` : "";
    const waiting = list.length + (P ? 1 : 0), call = (x) => `<li class="need"><div><b>Check in with ${esc(x.who)}</b><p>${x.price ? `<span class="mono">${usd(x.price)}</span>, quiet` : "Quiet"} for ${plural(x.days, "workday")}.${x.about ? ` Ask about this: ${esc(x.about.replace(/\.$/, ""))}.` : ""}</p></div><div class="do"><button data-do="called" data-id="${x.id}">I called</button><button data-do="signed" data-id="${x.id}">They signed</button><a class="text" href="#job-${x.id}">Open</a></div></li>`;
    const todo = (x) => `<li class="need"><div><b>${esc(x.text)}</b><p>${esc(x.job)}</p></div><div class="do"><a class="btn" href="#job-${x.id}">Open</a></div></li>`;
    return `<header class="top hero"><div class="in"><div>
      <p class="when">${hot ? "Second Chair" : new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
      <h1>${hot ? "Start with a walkthrough" : M.open ? `${usd(M.open)} is waiting on a yes` : M.writing ? `${plural(M.writing, "job")} to write` : "Every job is up to date"}</h1>
      <p class="sub">${hot ? "Bring the recording's text, or just talk it in. You get the scope, the items to enter, a budget and the handoff for your project manager." : waiting ? `${plural(waiting, "thing")} ${waiting === 1 ? "needs" : "need"} you. The rest is written and filed.` : pick ? "Nobody is waiting on you. Good time to write." : "Go see somebody. I'll be here when you're back."}</p>
      ${H.ready ? "" : '<p class="sub"><b>Second Chair isn\'t connected yet.</b> You can add walkthroughs now and read them once it is.</p>'}</div>
      ${pj ? `<a class="pick" href="#job-${pj.id}">${room(lit(pj), { name: roomName(pj) })}<span><b>${esc(pj.name || "Untitled job")}</b><i>${esc(pick.text)}</i></span></a>` : hot ? room(["Floor", "Cabinetry & countertops", "Millwork & trim"], { name: "kitchen" }) : ""}
      <div class="acts"><button class="go" data-do="new">New walkthrough</button></div>
      ${hot ? "" : `<div class="goal"><p><span>Signed this month</span><span class="mono"><b>${usd(M.signed)}</b>${goal ? ` of ${usd(goal)}` : ""}</span></p>${goal ? `<i class="run" style="--w:${Math.min(100, (M.signed / goal) * 100)}%"></i>` : '<a class="text" href="#company">Set a monthly goal</a>'}</div>`}</div></header>
      <div class="body"><div class="in">${oops()}
      ${hot ? `<section class="sect wide"><h2>How a job goes</h2><ol class="how">${[["Walk", "Bring the transcript or your notes. I pull out their story, what they care about and every promise you made."], ["Scope", "Every room, ceiling to floor, plus what nobody said out loud. You fix it, and I learn from the fix."], ["Items", "Plain words and sizes, one at a time, to enter in Xactimate. The words are copied for you."], ["Budget", "Type your totals by trade. See what each trade can cost and still make your margin."], ["Handoff", "One page for your project manager, with your logo and color on it."]].map(([a, b]) => `<li><b>${a}</b><p>${b}</p></li>`).join("")}</ol></section>` : `<section class="sect wide"><h2>Needs you</h2>${waiting ? `<ul class="needs">${list.slice(0, 5).map((x) => (x.kind === "call" ? call(x) : todo(x))).join("")}${P ? `<li class="need"><div><b>Did I get this right?</b><p>I noticed ${plural(P, "thing")} about how you work.</p></div><div class="do"><a class="btn" href="#rhythm">Take a look</a></div></li>` : ""}</ul>${list.length > 5 ? `<p class="mute" style="margin-top:12px"><a href="#jobs">${list.length - 5} more on the Jobs page</a></p>` : ""}` : '<p class="lead">Nothing right now.</p>'}</section>
      <section class="sect wide"><h2>Scorecard</h2>${S.sent ? `<div class="nums">
        <div class="lead1"><b>${S.perHour === null ? "–" : usd(S.perHour)}</b><span>${S.perHour === null ? "sales per estimating hour. Needs a price, both times and one signed or lost job." : "sales for every hour spent estimating"}</span></div>
        <div><b>${S.hours === null ? "–" : hrs(S.hours)}<i>hr</i></b><span>per estimate. Goal: ${GOAL.hours}</span></div>
        <div><b>${S.close === null ? "–" : Math.round(S.close * 100)}<i>%</i></b><span>${S.decided ? `signed, ${S.won} of ${S.decided}` : "signed"}. Goal: ${GOAL.close * 100}%</span></div>
        <div><b>${S.size === null ? "–" : usd(S.size)}</b><span>average job</span></div></div>` : '<p class="lead">Fills in after your first estimate goes out.</p>'}</section>
      ${did.length ? `<section class="sect wide"><h2>Done for you</h2><ul class="did">${did.map((d) => `<li><a href="#job-${d.id}" data-step="${d.step}"><span>${esc(d.text)}</span><small>${esc(d.job)}</small></a></li>`).join("")}</ul></section>` : ""}`}
      ${access}</div></div>`;
  }

  // ---------- jobs: every one, by where it stands ----------
  function board() {
    const jobs = real(), M = money(jobs), C = [["writing", "To write"], ["waiting", "Waiting on a yes"], ["signed", "Signed"], ["lost", "Lost"]].map(([k, t]) => { const js = jobs.filter((j) => stageOf(j) === k); return { k, t, js: k === "waiting" ? sorted(js) : js, sum: js.reduce((a, j) => a + (+j.price || 0), 0) }; });
    const card = (j, i, k) => { const n = nextFor(j), h = workHours(j), sub = k === "lost" ? j.outcomeWhy || "" : k === "waiting" ? `Sent ${nice(j.sentAt)}` : n ? n.text : "Budget and handoff done"; return `<li><a class="card2" href="#job-${j.id}">${i < 12 ? room(lit(j), { name: roomName(j) }) : ""}<span class="tx"><b>${esc(j.name || "Untitled job")}</b><i>${esc(sub)}</i>${k === "writing" ? pips(j) : ""}<span class="mono fg">${[j.price ? usd(j.price) : "", h ? hrs(h) + " hr" : ""].filter(Boolean).map((x) => `<span>${x}</span>`).join("")}</span></span></a></li>`; };
    return `<header class="band"><div><h1>${jobs.length ? [M.writing ? `${M.writing} to write` : "", M.openCount ? `${M.openCount} waiting on a yes` : ""].filter(Boolean).join(", ") || "Every job is decided" : "No jobs yet"}</h1><p class="sub">${jobs.length ? "Each drawing is the room from that walkthrough. Blue is the work." : "Your first walkthrough will show up here."}</p></div><button class="go" data-do="new">New walkthrough</button></header>
      ${jobs.length ? `<div class="board">${C.map((c) => `<section class="${c.js.length ? "" : "none"}"><h2>${c.t}<span class="mono">${c.js.length}</span></h2><p class="mono sum">${c.sum ? usd(c.sum) : ""}</p><ul>${c.js.map((j, i) => card(j, i, c.k)).join("")}</ul></section>`).join("")}</div>` : ""}`;
  }

  // ---------- company: what goes on the paper, the goal, and what they keep from each trade ----------
  const letter = (c) => `<div class="lh" style="--co:${c.color};--ci:${inkOf(c.color)}"><div class="id">${c.logo ? `<img src="${c.logo}" alt="${esc(c.name || "Your logo")}">` : `<b>${esc(c.name || "Your company")}</b>`}</div><p>${[c.logo && c.name, c.phone, c.line].filter(Boolean).map(esc).join("<br>")}</p></div>`;
  function company() {
    const c = H.co, pc = (k, v, label) => `<label>${label}<span class="pc"><input inputmode="decimal" data-co="${k}" id="c-${k.replace(/\W/g, "")}" value="${v}"></span></label>`;
    return `<header class="top slim"><div class="in"><h1>Your company</h1><p class="sub">What goes on every handoff, what you're aiming for, and what you keep from each trade.</p><div class="paper mini" id="mini">${letter(c)}<h2>Maria, kitchen</h2><p>Project manager handoff</p></div></div></header>
      <div class="body"><div class="in">${oops()}<section class="sect"><h2>On your paper</h2><div class="form">
        <div class="row"><label>Company name<input id="c-name" data-co="name" value="${esc(c.name)}" autocomplete="organization"></label><label>Phone<input id="c-phone" data-co="phone" value="${esc(c.phone)}" inputmode="tel" autocomplete="tel"></label></div>
        <label>One more line<input id="c-line" data-co="line" value="${esc(c.line)}" placeholder="License number or website"></label>
        <div class="acts" style="margin:0"><button data-do="picklogo">${c.logo ? "Change the logo" : "Add your logo"}</button><input type="file" id="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>${c.logo ? '<button class="text" data-do="nologo">Remove it</button>' : ""}<label class="sw2"><input type="color" id="c-color" data-co="color" value="${esc(c.color)}"><span>Your color</span></label></div></div></section>
      <section class="sect"><h2>Your goal</h2><div class="form"><label>Signed work each month<input id="c-goal" data-co="goal" inputmode="decimal" value="${c.goal ? (+c.goal).toLocaleString("en-US") : ""}" placeholder="$"></label></div></section>
      <section class="sect"><h2>What you keep</h2><p class="lead">The share of each trade's labor that stays with you. The rest is the most you pay the trade. These start from EDIFY's method. Insulation, cleaning and general are guesses until you set them.</p><div class="form pcs">${Object.keys(KEEP).map((t) => pc("keep." + t, c.keep[t], t)).join("")}</div>
        <div class="form pcs" style="margin-top:28px">${pc("material", c.material, "Kept from material")}${pc("op", c.op, "Overhead and profit")}${pc("sub", c.sub, "Markup on a sub's bid")}${pc("target", c.target, "Margin you want")}</div></section></div></div>`;
  }

  // ---------- my rhythm: what it knows, and how to teach it ----------
  const proposals = () => (R?.proposed.length ? `<section class="sect wide prop"><h2>Did I get this right?</h2><p class="lead">I noticed this from how you work. Say yes and I'll do it on every job.</p><div class="cards">${R.proposed.map((x) => `<div class="card"><textarea rows="2" data-prop="${x.id}" aria-label="What I noticed">${esc(x.text)}</textarea><p class="mute">${esc(x.why)} From ${esc(x.from)}.</p><div class="acts"><button class="go" data-do="keep" data-id="${x.id}">Yes, always</button><button data-do="pass" data-id="${x.id}">No, just that once</button></div></div>`).join("")}</div></section>` : "");
  function rhythm() {
    if (busy === "teach") return `<header class="top slim"><div class="in"><h1>How you work</h1></div></header><div class="body"><div class="in">${thinking("teach")}</div></div>`;
    const q = R.questions.find((x) => !x.done), n = R.questions.filter((x) => x.done).length, fits = [...H.jobs].reverse().map((j) => ({ name: j.name, f: fit(j) })).filter((x) => x.f).slice(-6), ex = R.examples.at(-1);
    return `<header class="top slim"><div class="in"><h1>How you work</h1><p class="sub">How you walk a house and write a scope. I follow this on every job, so fix anything that isn't you.</p></div></header>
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
  const doneOf = (j) => { const n = j.numbers || {}; return { walk: !!j.scope, check: !!j.agreedAt, items: !!j.items && (!!j.sentAt || itemsNow(j).every((x) => x.mark)), budget: !!n.pmBudget, handoff: !!j.handoff, numbers: !!(j.sentAt && j.price && n.siteMin > 0 && n.writeMin > 0) }; };
  const can = (t) => t === "walk" || (t === "check" ? !!J.scope : !!J.agreedAt);
  const best = () => nextFor(J)?.step || "numbers";
  const thinking = (k) => `<div class="think"><div class="scan" aria-hidden="true">${room([], { name: "kitchen" })}${room([], { name: "kitchen" })}</div><h2 id="think">${THINK[k][Math.min(THINK[k].length - 1, Math.floor(tick / 7))]}…</h2><p class="mute">Usually a minute or two. You can leave this screen. Your work is saved.</p></div>`;
  const oops = () => (error ? `<p class="err" role="alert" style="margin-bottom:18px">${esc(error)}</p>` : "");

  const feed = () => [...(J.log || []), ...(J.touches || []).filter((t) => t.to === "homeowner").map((t) => ({ at: t.at, text: t.text }))].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  function walkTab() {
    if (busy === "walk") return thinking("walk");
    if (!J.people && !J.scope) {
      const d = J.transcript ? J : { ...J, ...draftOf(J.id) };
      return `${oops()}<div class="form">
        <label>The walkthrough<textarea id="f-transcript" rows="11" placeholder="Paste the text from your recorder, or tell it in your own words: what happened, each room from ceiling to floor with sizes, and what you promised">${esc(d.transcript)}</textarea></label>
        <div class="acts" style="margin-top:-8px"><button data-do="file">Choose a text file</button><input type="file" id="file" accept=".txt,.md,.vtt,.srt,text/plain" hidden>${(mic = mic || io.mic?.()) ? '<button data-do="mic" id="mic">Talk it in</button>' : ""}${io.sample ? '<button class="text" data-do="sample">Try it with a sample</button>' : ""}</div><p class="mute" style="margin-top:-8px">Never paste Xactimate pages. I leave those lines out.</p>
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
      <section class="sect"><h2>Notes since then</h2><p class="lead">Calls, second visits, anything you'd hate to forget. The handoff reads these too, so write it again after a big one.</p><div class="form addnote"><textarea id="f-log" rows="2" aria-label="Add a note" placeholder="Karin called. The kids are back upstairs."></textarea><div class="acts" style="margin:0"><button data-do="addlog">Save the note</button></div></div>
        ${feed().length ? `<ul class="list feed">${feed().map((x) => `<li class="split"><span>${esc(x.text)}<small class="mono">${nice(x.at)}</small></span>${x.id ? `<button class="text" data-do="droplog" data-id="${x.id}">Remove</button>` : ""}</li>`).join("")}</ul>` : ""}</section>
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
      <div class="acts end"><button class="go" data-do="agree">${J.items ? "Make the items again" : "That's my scope"}</button><span class="mute">Next I turn it into items to enter, and write the handoff.</span></div>`;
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
    const up = all.filter((x) => !x.mark), x = up.find((y) => !later.includes(y.id)) || up[0];
    const next = x ? `<section class="deck ${fresh ? "next" : ""}"><div class="cnt"><b>${x.n}</b>of ${all.length}</div><div><p class="when">${esc(x.room || W)}. ${esc(x.action)}</p><h2>${esc(x.item)}</h2>${x.qty === "" ? `<p class="nosay" style="margin-top:12px">${esc(x.get || "Get this size.")}</p>` : `<p class="amt"><b>${x.qty.toLocaleString("en-US")}</b> ${esc(x.unit)}${x.how ? `<span>${esc(x.how)}</span>` : ""}</p>`}<div class="opts"><button data-key="1" class="go" data-do="nextitem" data-id="${x.id}">It's in. Copy the next one</button><button data-key="2" data-do="copyitem" data-id="${x.id}">Copy these words</button>${up.length > 1 ? `<button data-key="3" data-do="lateritem" data-id="${x.id}">Come back to it</button>` : ""}</div></div></section>` : `<section class="deck done"><h2>Every item is in</h2><button class="text" data-do="tab" data-v="budget">On to the budget</button></section>`;
    return `${oops()}${next}<section class="sect wide"><div class="bar2"><div><h2>The whole list</h2><p class="lead">Keep this beside Xactimate. Tap any words to fix them.</p></div><p class="tally" aria-live="polite"><b>${inn}</b> of ${all.length} in</p></div><i class="run" style="--w:${all.length ? (inn / all.length) * 100 : 0}%"></i>
      ${G.map((g) => `<article class="rm2"><h3>${esc(g.r)}</h3><div><ul class="lines">${g.rows.map(row).join("")}</ul>${adding === "i-" + g.r ? itemForm({ action: "Replace" }, g.r) : `<button class="text" data-do="add" data-v="i-${esc(g.r)}">Add an item</button>`}</div></article>`).join("")}</section>
      <div class="acts end"><button class="go" data-do="itemsdone">On to the budget</button><button data-do="copyitems">Copy the list</button><span class="mute">Plain words and sizes. You pick the matching item and price.</span></div>`;
  }

  // ---------- handoff: one page for the project manager ----------
  function handoffTab() {
    if (busy === "build") return thinking("build");
    if (!J.handoff) return missing("handoff", "The handoff");
    const text = J.handoff.body, stop = live(J.handoff.checks, text).some((c) => c.level === "stop"), blocks = blocksOf(text), c = H.co, B = costs();
    return `${oops()}${editing === "handoff" ? `<section class="form"><label>The handoff<textarea id="h-body" rows="22">${esc(text)}</textarea></label><div class="acts" style="margin:0"><button class="go" data-do="savehandoff">Save</button><button class="text" data-do="stopedit">Never mind</button></div></section>` : `${c.logo || c.name ? "" : `<section class="deck done"><h2>Put your name on it</h2><p class="lead">Add your logo and color once. Every handoff uses them.</p><a class="btn" href="#company">Set it up</a></section>`}<article class="paper" style="--co:${c.color};--ci:${inkOf(c.color)}">${letter(c)}<header><p>Project manager handoff</p><h2>${esc(J.name || "Untitled job")}</h2><p>${esc(metaOf())}</p></header>
      ${blocks.map(([h, ...rows]) => { const ol = /^order of work/i.test(h), li = rows.map((x) => `<li>${esc(x)}</li>`).join(""); return `<section><h3>${esc(h)}</h3>${ol ? `<ol>${li}</ol>` : `<ul>${li}</ul>`}</section>`; }).join("")}
      ${B ? `<section class="cost"><h3>What each trade can cost</h3><table><thead><tr>${B.head.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${B.rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody><tfoot><tr>${B.total.map((x) => `<td>${esc(x)}</td>`).join("")}</tr></tfoot></table></section>` : ""}</article>${checks(J.handoff.checks, text)}
      <div class="acts end"><button class="go" data-do="pdf" ${stop ? "disabled" : ""}>Save as PDF</button><button data-do="copyhandoff" ${stop ? "disabled" : ""}>Copy the words</button><button data-do="edit" data-id="handoff">Change the words</button><button class="text" data-do="build" data-step="handoff">Write it again</button></div>${B ? '<p class="mute" style="margin-top:14px">Your price and margin stay off this page.</p>' : `<p class="mute" style="margin-top:14px">Fill in the <button class="text in-line" data-do="tab" data-v="budget">budget</button> and what each trade can cost goes on this page too.</p>`}`}`;
  }
  const blocksOf = (text) => text.split(/\n\s*\n/).map((b) => b.split("\n").filter((x) => x.trim()).map((x) => x.replace(/^[-•]\s*/, ""))).filter((b) => b.length);
  const metaOf = () => [J.estimator && "From " + J.estimator, J.walkedAt && "walked " + nice(J.walkedAt)].filter(Boolean).join(", ").replace(/^w/, "W");
  const costs = () => { const b = budget(J, H.co), rows = b.rows.filter((r) => r.set); return rows.length ? { head: ["Trade", "Labor, up to", "Material, up to", "In all"], rows: rows.map((r) => (r.sub ? [r.trade, "Sub's bid", "", usd(r.cost)] : [r.trade, usd(r.pay), usd(r.buy), usd(r.cost)])), total: ["The whole job", "", "", usd(b.cost)] } : null; };

  // ---------- budget: type totals, see what each trade can cost ----------
  const answer = (b) => `<div class="lead1"><b>${b.margin === null ? "–" : (Math.round(b.margin * 10) / 10).toFixed(b.margin % 1 ? 1 : 0)}<i>%</i></b><span>${b.margin === null ? `margin. You want ${b.target}%` : b.short > 0.5 ? `margin. ${usd(b.short)} short of ${b.target}%` : `margin. That clears your ${b.target}%`}</span></div><div><b>${b.price ? usd(b.price) : "–"}</b><span>price before tax</span></div><div><b>${b.price ? usd(b.cost) : "–"}</b><span>most it can cost</span></div><div><b>${b.price ? usd2(b.profit) : "–"}</b><span>stays with you</span></div>`;
  const limits = (r) => (!r.set ? '<span class="mute">Fill in to see the limit</span>' : r.sub ? `Pay <b>${usd(r.pay)}</b>` : `${r.labor ? `Pay up to <b>${usd(r.pay)}</b>` : ""}${r.labor && r.material ? "<br>" : ""}${r.material ? `Buy for up to <b>${usd(r.buy)}</b>` : ""}`);
  function budgetTab() {
    const b = budget(J, H.co), v = (n) => (n ? n.toLocaleString("en-US") : ""), rest = Object.keys(KEEP).filter((t) => !b.rows.some((r) => r.trade === t)), ex = !b.set && io.exampleBudget?.(J.id);
    const box = (r, k, label) => `<label><span>${label}</span><input inputmode="decimal" id="b-${r.trade.replace(/\W/g, "")}-${k}" data-b="${k}" data-t="${esc(r.trade)}" value="${v(r[k])}" placeholder="$" aria-label="${esc(r.trade)}, ${label.toLowerCase()}"></label>`;
    return `${oops()}<div class="nums ans" id="ans" aria-live="polite">${answer(b)}</div>
      <section class="sect wide"><h2>Your totals by trade</h2><p class="lead">What you're charging, before overhead, profit and tax. The trades come from your items. This is plain math on this page. The AI never sees your prices.</p>${ex ? '<div class="acts"><button data-do="examplebudget">Fill in made-up totals</button></div>' : ""}
      <ul class="bud">${b.rows.map((r) => `<li data-r="${esc(r.trade)}"><div><b>${esc(r.trade)}</b><button class="text" data-do="sub" data-t="${esc(r.trade)}">${r.sub ? "My crew does it" : "A sub is bidding it"}</button></div>${r.sub ? box(r, "bid", "Their bid") : box(r, "labor", "Labor") + box(r, "material", "Material")}<p class="lim">${limits(r)}</p></li>`).join("")}</ul>
      <div class="budx">${rest.length ? `<label class="mute">Add a trade<select id="b-add"><option value="">Pick one</option>${rest.map((t) => `<option>${esc(t)}</option>`).join("")}</select></label>` : ""}<label class="mute">Overhead and profit on this job<span class="pc"><input id="b-op" inputmode="decimal" value="${b.op}"></span></label></div></section>
      <div class="acts end"><button class="go" data-do="tab" data-v="handoff">On to the handoff</button><a class="text" href="#company">Change what you keep from each trade</a></div>`;
  }

  // ---------- numbers: what the scorecard needs from this job ----------
  function numbersTab() {
    const n = J.numbers || {}, s = scopeNow(J), live = [...s.lines, ...s.missing.filter((l) => ["in", "caught"].includes(J.marks[l.id]))].filter((l) => J.marks[l.id] !== "no"), h = workHours(J);
    const v = { lossType: n.lossType || (LOSS.includes(J.people?.lossType) ? J.people.lossType : "Water"), rooms: n.rooms || new Set(live.map((l) => l.room).filter((x) => x && x !== W)).size, trades: n.trades || new Set(live.map((l) => l.section).filter((x) => !/^(Whole job|Misc)$/.test(x))).size, budget: n.pmBudget }, B = Math.round(budget(J, H.co).price), res = J.outcome || "";
    const f = (id, label, val, extra = "") => `<label>${label}<input id="n-${id}" value="${esc(val ?? "")}" ${extra}></label>`;
    return `${oops()}<section class="sect"><h2>${doneOf(J).numbers ? "This job's numbers" : "Log it once it's sent"}</h2><div class="form numbers">
        <div class="row"><label>When it went out<input type="datetime-local" id="n-sentAt" value="${esc((J.sentAt || nowLocal()).slice(0, 16))}"></label>${f("price", "Estimate total", J.price || B || "", 'inputmode="decimal" placeholder="$"')}</div>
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
    return `<header class="top slim"><div class="in"><p class="when"><a href="#jobs">All jobs</a></p><textarea class="name" rows="1" id="f-name" aria-label="Job name" placeholder="Name this job">${esc(J.name)}</textarea><p class="sub">${J.sentAt ? "Sent " + nice(J.sentAt) : J.walkedAt ? "Walked " + nice(J.walkedAt) : "Start with the walkthrough"}</p>
      <div class="steps" style="--n:${STEP.length};--i:${at(tab)};--from:${at(was || tab)}">${STEP.map(([k, t]) => `<button data-do="tab" data-v="${k}" class="${doneOf(J)[k] ? "done" : ""}" ${tab === k ? 'aria-current="step"' : ""} ${can(k) ? "" : "disabled"}>${t}</button>`).join("")}</div></div></header>
      <div class="body"><div class="in">${{ walk: walkTab, check: checkTab, items: itemsTab, budget: budgetTab, handoff: handoffTab, numbers: numbersTab }[tab]()}<div class="acts" style="margin-top:56px"><button class="text" data-do="del">Delete this job</button></div></div></div>`;
  }

  // ---------- wiring ----------
  // Movement plays when you arrive somewhere (top) or when something was just added (fresh), never on a plain redraw.
  let settle = 0, was = "", fresh = "", learned = "";
  const view = () => (J ? "jobs" : { "#rhythm": R && "rhythm", "#jobs": "jobs", "#company": "company" }[location.hash] && (H.open || H.admin) ? location.hash.slice(1) : "home");
  const PLACE = [["home", "Today"], ["jobs", "Jobs"], ["rhythm", "How I work"], ["company", "Company"]];
  function places() { const el = $("#places"); if (!el) return; el.innerHTML = H && (H.open || H.admin) ? `${PLACE.map(([k, t]) => `<a href="#${k}" ${view() === k ? 'aria-current="page"' : ""}>${t}${k === "rhythm" && R?.proposed.length ? '<i class="dot" title="Something to check"></i>' : ""}</a>`).join("")}<button data-find aria-label="Find anything on any job">Find<kbd>/</kbd></button>` : ""; }
  function draw(top) { app.className = top ? "enter" : ""; app.innerHTML = J ? job() : view() === "rhythm" ? rhythm() : view() === "jobs" ? board() : view() === "company" ? company() : today(); places(); was = J ? tab : ""; fresh = ""; if (top) { scrollTo(0, 0); clearTimeout(settle); settle = setTimeout(() => (app.className = ""), 1500); } }
  // Between screens, the job's name travels from the list to the panel and back. Browsers that can't do this just switch.
  const carry = (id) => { const a = id && app.querySelector(`[href="#job-${id}"]`), el = a && (a.querySelector("b") || a.closest(".need")?.querySelector("b")); if (el) el.style.viewTransitionName = "job"; };
  const glide = (id) => { if (!document.startViewTransition || !app.firstElementChild?.matches(".top,.band") || matchMedia("(prefers-reduced-motion:reduce)").matches) return draw(true); carry(id); return document.startViewTransition(() => { draw(true); if (!J) carry(id); }).updateCallbackDone; };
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
    async new() { const last = real()[0]?.estimator, empty = H.jobs.find(isBlank); J = empty ? await io.get(empty.id) : await io.create(); H.last = last; location.hash = "job-" + J.id; },
    async access(b) { const v = b.dataset.v, d = new Date(); d.setDate(d.getDate() + 30); await io.access({ on: v !== "off", plan: v === "monthly" ? "monthly" : "program", until: v === "program" ? localDay(d) : null }); H = await io.home(); draw(); toast("Saved"); },
    tab(b) { tab = b.dataset.v; error = ""; draw(true); },
    async called(b) { b.disabled = true; await io.save(b.dataset.id, { touch: { to: "homeowner", text: "Called" } }); await refresh(); toast("Logged. I'll bring them back up in a couple of days."); },
    async signed(b) { if (!sure(b, "Tap again if they signed")) return; await io.save(b.dataset.id, { outcome: "signed" }); await refresh(); toast("Nice work. It's on your scorecard."); },
    sample() { $("#f-transcript").value = io.sample; $("#f-consent").checked = true; keepDraft(); $("[data-do=listen]").focus(); toast("A made-up walkthrough. Read it to see what comes back."); },
    async addlog() { const t = $("#f-log").value; if (!t.trim()) return toast("Write the note first."); await save({ log: { text: t } }); keepY(draw); toast("Saved"); },
    async droplog(b) { if (!sure(b, "Tap again to remove it")) return; await save({ dropLog: b.dataset.id }); keepY(draw); },
    copyitem: (b) => copy(itemsNow(J).find((x) => x.id === b.dataset.id).item),
    lateritem(b) { later = [...later.filter((x) => x !== b.dataset.id), b.dataset.id]; const up = itemsNow(J).filter((x) => !x.mark); if (up.every((x) => later.includes(x.id))) later = [b.dataset.id]; fresh = "next"; keepY(draw); },
    async nextitem(b) { const { id } = b.dataset; (J.itemMarks ||= {})[id] = "in"; later = later.filter((x) => x !== id); fresh = "next"; keepY(draw); const n = app.querySelector("[data-do=copyitem]"); app.querySelector("[data-do=nextitem]")?.focus({ preventScroll: true }); if (n) await copy(itemsNow(J).find((x) => x.id === n.dataset.id).item, "Next one is copied. Paste it into the search."); await save({ itemMark: { [id]: "in" } }); },
    async sub(b) { const t = b.dataset.t, r = J.budget?.rows?.[t] || {}; await save({ budget: { rows: { [t]: { ...r, sub: !r.sub } } } }); keepY(draw); },
    async examplebudget() { await save({ budget: { rows: io.exampleBudget(J.id) } }); keepY(draw); },
    picklogo() { $("#logo").click(); },
    async nologo() { H.co = await io.company({ logo: "" }); keepY(draw); },
    async pdf(b) {
      const c = H.co, text = b.textContent; b.disabled = true; b.textContent = "Making it";
      try {
        const data = handoffPdf({ company: c.name, contact: [c.phone, c.line], color: c.color, ink: inkOf(c.color), title: J.name || "Untitled job", meta: metaOf(), blocks: blocksOf(J.handoff.body), budget: costs(), logo: c.logo ? await jpeg(c.logo) : null });
        if (await io.download(`${(J.name || "Job").replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "-") || "Job"}-handoff.pdf`, new Blob([data], { type: "application/pdf" }))) toast("Saved");
      } finally { b.disabled = false; b.textContent = text; }
    },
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
    itemsdone() { const f = itemFixes(J), key = JSON.stringify(f); if (f && learned !== J.id + key) { learned = J.id + key; learnFrom(J.id, { part: "items" }); } tab = "budget"; draw(true); },
    copyhandoff: () => { const B = costs(); return copy([H.co.name, J.name || "Job", J.handoff.body, B && `What each trade can cost\n${B.rows.map((r) => `- ${r[0]}: ${r[1] === "Sub's bid" ? `sub's bid, ${r[3]}` : `labor up to ${r[1]}, material up to ${r[2]}`}`).join("\n")}`].filter(Boolean).join("\n\n")); },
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
  const refresh = async () => { H = { ...(await io.home()), last: H.last }; R = H.rhythm; keepY(draw); };
  const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("That picture didn't open. Try a PNG or JPG.")); i.src = src; });
  const paint = (i, w, h, white) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); if (white) { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); } x.drawImage(i, 0, 0, w, h); return c; };
  const jpeg = async (src) => { const i = await image(src), w = i.naturalWidth, h = i.naturalHeight; return { w, h, data: atob(paint(i, w, h, true).toDataURL("image/jpeg", 0.92).split(",")[1]) }; };
  // Small enough to sit in the company's record: a PNG, or a JPG on white when the PNG is too big.
  async function shrink(file) {
    const i = await image(await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); })), nw = i.naturalWidth || 480, nh = i.naturalHeight || 160;
    for (const max of [640, 480, 360, 260]) { const k = Math.min(1, max / nw, max / 2 / nh), w = Math.max(1, Math.round(nw * k)), h = Math.max(1, Math.round(nh * k)); for (const u of [paint(i, w, h).toDataURL("image/png"), paint(i, w, h, true).toDataURL("image/jpeg", 0.85)]) if (u.length < 88000) return u; }
    throw new Error("That logo is too detailed to store. Try a simpler version.");
  }
  const copy = async (t, say = "Copied") => { try { await navigator.clipboard.writeText(t); toast(say); } catch { toast("Couldn't copy. Select the words and copy them."); } };

  app.addEventListener("click", (e) => { const a = e.target.closest("a[data-step]"); if (a) jump = a.dataset.step; });
  app.addEventListener("click", async (e) => { const b = e.target.closest("[data-do]"); if (!b || b.disabled) return; if (b.dataset.do === "listen") keepDraft(); try { await DO[b.dataset.do](b); } catch (x) { fail(x); } });
  const hover = (e, v) => { const l = e.target.closest?.(".ln"), rm = l?.closest(".rmx"); if (rm) rm.querySelectorAll(".mk").forEach((g) => g.classList.toggle("hot", v && g.dataset.s === l.dataset.sec)); };
  // Number keys answer the question on the screen. Enter in the job's name saves it.
  addEventListener("keydown", (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || D.open) return; if (e.key === "Enter" && e.target.id === "f-name") { e.preventDefault(); return e.target.blur(); } if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || !/^[1-9]$/.test(e.key)) return; app.querySelector(`.opts [data-key="${e.key}"]`)?.click(); });
  app.addEventListener("pointerover", (e) => hover(e, true)); app.addEventListener("pointerout", (e) => hover(e, false));
  app.addEventListener("input", (e) => {
    if (/^f-(transcript|notes|walkedAt|estimator|consent)$/.test(e.target.id)) keepDraft();
  });
  app.addEventListener("change", async (e) => {
    const t = e.target;
    try {
      if (t.id === "f-name") await save({ name: t.value });
      else if (t.dataset.b) { const k = t.dataset.t, li = t.closest("li"), row = { ...(J.budget?.rows?.[k] || {}) }; for (const i of li.querySelectorAll("[data-b]")) row[i.dataset.b] = i.value; await save({ budget: { rows: { [k]: row } } }); tally(); }
      else if (t.id === "b-op") { await save({ budget: { op: t.value } }); t.value = budget(J, H.co).op; tally(); }
      else if (t.id === "b-add" && t.value) { await save({ budget: { rows: { [t.value]: {} } } }); keepY(draw); }
      else if (t.id === "logo" && t.files[0]) { H.co = await io.company({ logo: await shrink(t.files[0]) }); keepY(draw); toast("Looks good"); }
      else if (t.dataset.co) { const [k, sub] = t.dataset.co.split("."); H.co = await io.company(sub ? { keep: { [sub]: t.value } } : { [k]: t.value }); if (k === "goal") t.value = H.co.goal ? (+H.co.goal).toLocaleString("en-US") : ""; else t.value = sub ? H.co.keep[sub] : H.co[k]; const m = $("#mini .lh"); if (m) m.outerHTML = letter(H.co); toast("Saved"); }
      else if (t.id === "file" && t.files[0]) { const raw = await t.files[0].text(); $("#f-transcript").value = raw.replace(/^WEBVTT.*$/m, "").replace(/^\d+\s*$/gm, "").replace(/^[\d:.,]+\s*-->\s*[\d:.,]+.*$/gm, "").replace(/\n{2,}/g, "\n").trim(); keepDraft(); toast("Got it"); }
      else if (t.dataset.note) { J.notesFor[t.dataset.note] = t.value; await save({ noteFor: { [t.dataset.note]: t.value } }); }
    } catch (x) { fail(x); }
  });
  // Only the answers change while someone types, so the boxes keep their place.
  const tally = () => { if (tab !== "budget" || !$("#ans")) return; const b = budget(J, H.co); $("#ans").innerHTML = answer(b); for (const r of b.rows) { const li = [...app.querySelectorAll("[data-r]")].find((x) => x.dataset.r === r.trade); if (li) { li.querySelector(".lim").innerHTML = limits(r); for (const i of li.querySelectorAll("[data-b]")) if (i !== document.activeElement) i.value = r[i.dataset.b] ? r[i.dataset.b].toLocaleString("en-US") : ""; } } };

  // ---------- find: every word said on every job ----------
  const D = document.createElement("dialog"); D.id = "find"; D.setAttribute("aria-label", "Find anything"); D.innerHTML = '<form method="dialog"><input id="q" type="search" placeholder="A name, a room, something they said" autocomplete="off" aria-label="Find anything"><button aria-label="Close">Close</button></form><div id="hits" aria-live="polite"></div>'; document.body.append(D);
  let asked = 0, wait = 0;
  const hits = (list, q) => { let last = ""; $("#hits").innerHTML = list.length ? `<ul>${list.map((h) => { const head = h.id === last ? "" : `<b>${esc(h.name)}</b>`; last = h.id; return `<li><a href="#job-${h.id}" data-step="${h.step}">${head}${h.text ? `<span><i>${esc(h.where)}</i>${esc(h.text)}</span>` : ""}</a></li>`; }).join("")}</ul>` : `<p class="mute">${q ? "Nobody said that on any job." : "Search every walkthrough, note, scope, item and handoff."}</p>`; };
  const openFind = () => { if (D.open || !H || !(H.open || H.admin)) return; $("#q").value = ""; hits([], ""); D.showModal(); $("#q").focus(); };
  D.addEventListener("input", () => { clearTimeout(wait); const q = $("#q").value.trim(), me = ++asked; wait = setTimeout(async () => { try { const r = q ? await io.find(q) : []; if (me === asked) hits(r, q); } catch (e) { if (me === asked) $("#hits").innerHTML = `<p class="mute">${esc(e.message)}</p>`; } }, 160); });
  D.addEventListener("click", (e) => { const a = e.target.closest("a"); if (e.target === D) D.close(); if (!a) return; jump = a.dataset.step; D.close(); if (a.getAttribute("href") === location.hash) { e.preventDefault(); if (jump && can(jump)) { tab = jump; draw(true); } jump = ""; } });
  D.addEventListener("keydown", (e) => { const all = [...D.querySelectorAll("#hits a")], i = all.indexOf(document.activeElement); if (e.key === "ArrowDown") { e.preventDefault(); (all[i + 1] || all[0])?.focus(); } else if (e.key === "ArrowUp") { e.preventDefault(); (i > 0 ? all[i - 1] : $("#q")).focus(); } else if (e.key === "Enter" && e.target.id === "q") { e.preventDefault(); all[0]?.click(); } });
  document.addEventListener("click", (e) => { if (e.target.closest("[data-find]")) openFind(); });
  addEventListener("keydown", (e) => { if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) { e.preventDefault(); openFind(); } });

  async function route() {
    const id = location.hash.match(/^#job-(\w+)$/)?.[1], from = J?.id; error = editing = adding = ""; own = teaching = false;
    try {
      if (id) { if (J?.id !== id) J = await io.get(id); H ||= await io.home(); if (!J) throw new Error("gone"); tab = jump && can(jump) ? jump : best(); jump = ""; later = []; }
      else { J = null; H = { ...(await io.home()), last: H?.last }; R = H.rhythm; }
      await glide(id || from);
    } catch (e) { J = null; app.innerHTML = `<p class="wait">${esc(e.message === "gone" ? "That job isn't here anymore." : e.message)}<br><br><a href="#home">Back to today</a></p>`; }
  }
  addEventListener("hashchange", route);
  (async () => { try { H = await io.home(); R = H.rhythm; await route(); } catch (e) { app.innerHTML = `<p class="wait">${esc(e.message)}</p>`; } })();
  return { refresh: route };
}
