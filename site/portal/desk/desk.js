// Second Chair: the screen. One home, one job at a time, one next thing. Data comes from an adapter (portal.js, or the preview page's own).
import { nextFor, dueToday, lessons, hoursToSend, localDay, scopeNow, corrections, fit, area } from "./logic.js";
import { room } from "./room.js";

const TOPIC = { quantity: "Measurements", photo: "Photo or proof", cause: "Cause of the damage", method: "Why this repair", contingency: "Protection, contents, access", duplicate: "Looks counted twice", price: "Unusual price", missing: "Missing work", selection: "Materials and choices", schedule: "Schedule", other: "Other" };
const HABIT = { story: "Let them tell the story first", permission: "Asked before recording", narrate: "Measured out loud", timeline: "Gave a real start date", scope: "Said what isn't included", next: "Left a clear next step" };
const SECTIONS = ["Ceiling", "Walls", "Floor", "Millwork & trim", "Cabinetry & countertops", "Plumbing", "Electrical", "HVAC", "Tile", "Whole job", "Misc"];
const KIND = { walk: "Walking the house", scope: "Writing the scope", note: "Explaining it", send: "Sending it" };
const STEP = [["walk", "Walk"], ["check", "Check"], ["send", "Send"], ["follow", "Follow up"]];
const THINK = {
  walk: ["Listening to the walkthrough", "Finding what matters to them", "Writing down every promise", "Going room by room, ceiling to floor", "Looking for what nobody said out loud"],
  read: ["Reading it as the adjuster", "Reading it as the homeowner", "Reading it as the crew leader", "Writing the answers before they ask"],
  send: ["Writing to the adjuster", "Writing to the homeowner", "Writing the handoff for your project manager"],
  reply: ["Reading their message", "Finding the answers in this job", "Writing your reply"], nudge: ["Finding something worth saying"],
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
  let H = null, J = null, tab = "walk", mailTab = "adjuster", busy = null, error = "", tick = 0, mic = null, R = null;
  let editing = "", adding = "", openQ = null, own = false, teaching = false; // what is open on the screen right now
  const edits = new Map(); // drafts typed over, kept until sent
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 3000); };
  const fail = (e) => { error = e.message || "That didn't work. Try again."; draw(); };
  const save = async (patch) => { const r = await io.save(J.id, patch); if (J && r.job.id === J.id) J = r.job; if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}. Second Chair never reads Xactimate content.`); return r; };

  // ---------- home ----------
  const status = (j) => j.outcome === "signed" ? ["Signed", "signed"] : j.outcome === "lost" ? ["Lost", "lost"] : j.sentAt ? ["Sent " + nice(j.sentAt), ""] : j.scope ? ["Not sent yet", ""] : ["New", ""];
  const VERB = { reply: "Answer", send: "Send it", read: "Read it", check: "Check it", listen: "Start here", nudge: "See the message", decide: "Decide" };
  function home() {
    const due = dueToday(H.jobs), L = lessons(H.jobs), hot = H.jobs.length === 0, first = due[0], rest = due.slice(1, 6), shown = new Set(due.slice(0, 6).map((d) => d.job.id)), others = H.jobs.filter((j) => !shown.has(j.id));
    const access = H.admin ? `<section class="sect"><details ${H.open ? "" : "open"}><summary>EDIFY only: who can use this</summary><p class="mute">${H.open ? `On for ${esc(H.company || "this client")}${H.desk.until ? " through " + nice(H.desk.until) : ""}, ${H.desk.plan === "monthly" ? "paid monthly" : "part of the 30 days"}.` : `Off for ${esc(H.company || "this client")}. They see nothing until you turn it on.`} ${H.use ? `${H.use.runs} of ${H.use.of} reads used this month.` : ""}</p>
      <div class="acts"><button data-do="access" data-v="program">Turn on for 30 days</button><button data-do="access" data-v="monthly">Turn on monthly</button>${H.open ? '<button class="text" data-do="access" data-v="off">Turn off</button>' : ""}</div></details></section>` : "";
    if (!H.open && !H.admin) return `<header class="top"><div class="in"><h1>Second Chair isn't on yet</h1><p class="sub">Message EDIFY and we'll turn it on for your team.</p></div></header>`;
    const most = L.asked[0]?.n || 1, left = R ? R.questions.filter((q) => !q.done).length : 0, knows = R ? R.base.filter((b) => !b.off).length + R.rules.length : 0;
    return `<header class="top hero"><div class="in"><div>
      <p class="when">${hot ? "Second Chair" : first ? (due.length > 1 ? `${plural(due.length, "job needs", "jobs need")} you today` : "One job needs you today") : "All caught up"}</p>
      <h1>${hot ? "Walk the next one with me" : first ? esc(first.job.name || "Untitled job") : "Nothing's waiting on you"}</h1>
      <p class="sub">${hot ? "Bring me the walkthrough. I'll hand back the scope, what's missing from it, and what the adjuster will ask." : first ? esc(first.next.text) + "." : "Every estimate is where it should be."}</p>
      ${H.ready ? "" : '<p class="sub"><b>Second Chair isn\'t connected yet.</b> You can add walkthroughs now and read them once it is.</p>'}
      <div class="acts">${first ? `<a class="btn go" href="#job-${first.job.id}">${VERB[first.next.kind]}</a>` : ""}<button class="${first ? "" : "go"}" data-do="new">New walkthrough</button></div></div>${room(["Floor", "Cabinetry & countertops", "Millwork & trim"], { name: "kitchen" })}
      ${rest.length ? `<ul class="today">${rest.map(({ job, next }) => `<li><a href="#job-${job.id}"><b>${esc(job.name || "Untitled job")}</b><span>${esc(next.text)}</span><em aria-hidden="true"></em></a></li>`).join("")}</ul>` : ""}</div></header>
      <div class="body"><div class="in">
      ${R ? `<section class="learn"><div><h2>${R.proposed.length ? `I noticed ${plural(R.proposed.length, "thing")} about how you work` : `I know ${knows} things about how you work`}</h2><p>${R.proposed.length ? "Tell me if I got it right, and I'll do it that way from now on." : left ? `${plural(left, "quick question")} would teach me how you'd call the close ones.` : "Every scope you fix teaches me a little more."}</p></div><a class="btn" href="#rhythm">${R.proposed.length ? "Take a look" : left ? "Teach me" : "See my rhythm"}</a></section>` : ""}
      ${others.length ? `<section class="sect"><h2>${due.length ? "Everything else" : "Every job"}</h2><ul class="jobs">${others.map((j) => { const [t, c] = status(j), n = nextFor(j); return `<li><a href="#job-${j.id}"><b>${esc(j.name || "Untitled job")}</b><span class="st ${c}">${esc(t)}</span><span>${esc(n ? (n.due > localDay() ? `${n.text}, ${nice(n.due)}` : n.text) : j.outcomeWhy || "")}</span></a></li>`; }).join("")}</ul></section>` : ""}
      ${L.walks ? `<section class="sect"><h2>What it's done for you</h2><div class="nums">
        <div><b>${L.caught}</b><span>items you'd missed, added before sending</span></div>
        <div><b>${L.avgHours === null ? "–" : L.avgHours < 10 ? L.avgHours.toFixed(1) : Math.round(L.avgHours)}</b><span>average hours from walkthrough to sent</span></div>
        <div><b>${L.asks ? `${L.predicted}<i> of ${L.asks}</i>` : "–"}</b><span>adjuster questions we saw coming</span></div>
        <div><b>${L.signed + L.lost ? `${L.signed}<i> of ${L.signed + L.lost}</i>` : "–"}</b><span>decided jobs signed</span></div></div></section>` : ""}
      ${L.asks || L.walks > 1 ? `<div class="home2">
        ${L.asks ? `<section class="sect"><h2>What your adjusters really ask</h2>${L.asked.slice(0, 4).map((a, i) => `<div class="bar ${i ? "" : "hot"}"><div><span>${TOPIC[a.topic]}</span><span>${a.n}</span></div><i style="--w:${(a.n / most) * 100}%"></i><p>${esc(a.last[0])}</p></div>`).join("")}</section>` : ""}
        ${L.walks > 1 ? `<section class="sect"><h2>What to work on at the house</h2>${Object.entries(L.habits).map(([id, h]) => ({ id, y: h.run.filter(Boolean).length, of: h.run.length })).sort((a, b) => a.y / a.of - b.y / b.of).slice(0, 3).map((h, i) => `<div class="bar ${i ? "" : "hot"}"><div><span>${HABIT[h.id]}</span><span>${h.y} of ${h.of} walks</span></div><i style="--w:${(h.y / h.of) * 100}%"></i></div>`).join("")}</section>` : ""}</div>` : ""}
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
  const done = (t) => ({ walk: !!J.scope, check: !!J.agreedAt || (!!J.scope && ![...J.scope.lines, ...J.scope.missing].some((l) => !J.marks[l.id])), send: !!J.sentAt, follow: !!J.outcome })[t];
  const can = (t) => ({ walk: true, check: !!J.scope, send: !!J.scope, follow: !!J.sentAt })[t];
  const best = () => (J.outcome || J.sentAt ? "follow" : !J.scope ? "walk" : !done("check") ? "check" : "send");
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
      <section class="sect cares"><h2>What matters to ${esc(p.homeowner || "them")}</h2>${p.cares.length ? `<div class="two">${p.cares.map((c) => `<div><p class="big">${esc(c.what)}</p></div>`).join("")}</div>${heard(p.cares)}` : '<p class="lead">Nothing personal came up. Ask what they\'re most worried about.</p>'}</section>
      <section class="sect"><h2>What you promised</h2><ul class="list">${p.promises.map((c) => `<li class="split"><span><b>${esc(c.what)}</b></span>${c.due ? `<span class="due">${esc(c.due)}</span>` : ""}</li>`).join("") || '<li class="mute">No promises were made.</li>'}</ul>${heard(p.promises)}</section>
      <section class="sect coach"><h2>${p.lastFocus.applies && p.lastFocus.did ? "You did what we worked on. Next one:" : "One thing for the next house"}</h2><p>${esc(p.focus.moment)} ${esc(p.focus.why)}</p><p class="say">“${esc(p.focus.say)}”</p></section>
      <section class="sect"><h2>What went well</h2><p class="lead">${esc(p.best.what)}</p><ul class="hab">${p.habits.map((h) => `<li class="${h.did ? "y" : ""}">${HABIT[h.id]}</li>`).join("")}</ul></section>` : `<p>The people part didn't come back. <button class="text" data-do="again" data-step="people">Try again</button></p>`}
      <details><summary>The walkthrough itself</summary>${J.transcript ? `<div class="pre">${esc(J.transcript)}</div><div class="acts"><button class="text" data-do="redo">Change it and read again</button><button class="text" data-do="forget">Erase the walkthrough text</button></div>` : '<p class="mute">Erased. What Second Chair learned from it is still here.</p>'}</details>`;
  }

  const note = (id, text, label) => `<div class="note"><div><span>${label}</span><button data-do="copynote" data-id="${id}">Copy</button></div><textarea rows="2" data-note="${id}" aria-label="${label}">${esc(text)}</textarea></div>`;
  const editor = (l, rm) => `<div class="edit form">${l.quote && l.verified ? `<p class="heard">${esc(l.quote)}</p>` : ""}<label>The work<textarea rows="2" id="e-work">${esc(l.work || "")}</textarea></label><div class="row"><label>Size<input id="e-size" value="${esc(l.size || "")}" placeholder="14 x 12"></label><label>Section<select id="e-section">${SECTIONS.map((x) => `<option ${x === l.section ? "selected" : ""}>${x}</option>`).join("")}</select></label></div><div class="acts" style="margin:0"><button class="go" data-do="saveline" data-id="${l.id || ""}" data-room="${esc(rm)}">Save</button>${l.id ? `<button data-do="cutline" data-id="${l.id}">Take it out</button>` : ""}<button class="text" data-do="stopedit">Never mind</button></div></div>`;
  function checkTab() {
    if (busy === "walk") return thinking("walk");
    const s = scopeNow(J), miss = s.missing, at = miss.find((l) => !J.marks[l.id]), k = miss.indexOf(at), n = (v) => miss.filter((l) => J.marks[l.id] === v).length;
    const added = miss.filter((l) => ["caught"].includes(J.marks[l.id])), W = "Whole home", rooms = [...new Set([...s.lines, ...added].map((l) => l.room || W))];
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
      <div class="acts end"><button class="go" data-do="agree">${J.agreedAt ? "Read it again" : "That's my scope"}</button><span class="mute">${J.agreedAt ? "" : "Next I read it as the adjuster, the homeowner and your crew."}</span></div>`;
  }

  // A stop stays until the words that caused it are gone.
  const flat = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const live = (list, text) => (list || []).filter((c) => c.level !== "stop" || flat(text).includes(flat(c.text)));
  const checks = (list, text) => { const l = live(list, text); return l.length ? `<ul class="chk note" style="padding:0;overflow:hidden">${l.map((c) => `<li class="${c.level}"><b>${c.level === "stop" ? "Change this before you copy it" : "Double-check"}</b>${esc(c.why)}${c.text ? ` <em>${esc(c.text)}</em>` : ""}</li>`).join("")}</ul>` : ""; };
  const draftFor = (k, d) => edits.get(J.id + k) || { subject: d.subject || "", body: d.body || "" };
  function mailBox(k, d, to) {
    const e = draftFor(k, d), l = live(d.checks, e.subject + " " + e.body), stop = l.some((c) => c.level === "stop");
    return `<div class="mail" data-k="${k}">${"subject" in d ? `<input data-f="subject" aria-label="Subject" value="${esc(e.subject)}">` : ""}<textarea data-f="body" aria-label="Message" rows="${Math.min(22, e.body.split("\n").length + Math.ceil(e.body.length / 90) + 1)}">${esc(e.body)}</textarea>${l.length ? `<ul class="chk">${l.map((c) => `<li class="${c.level}"><b>${c.level === "stop" ? "Change this before you copy it" : "Double-check"}</b>${esc(c.why)}${c.text ? ` <em>${esc(c.text)}</em>` : ""}</li>`).join("")}</ul>` : ""}</div>
      <div class="acts"><button class="dark" data-do="copy" data-k="${k}" ${stop ? "disabled" : ""}>Copy ${to}</button>${io.mail && "subject" in d && !stop ? `<button data-do="mailto" data-k="${k}">Open in my email</button>` : ""}</div>`;
  }
  const source = (k) => (k === "reply" ? J.replies.find((r) => !r.handled)?.draft : k === "nudge" ? J.nudge : J.send?.[k]) || {};

  function sendTab() {
    if (busy === "read" || busy === "send") return thinking(busy);
    if (!J.read) return `${oops()}<section class="sect"><h2>Read it before they do</h2><p style="margin-top:10px">I'll read this estimate as the adjuster, then as the homeowner, then as the crew leader who has to build it. You get their questions while you can still answer them.</p><div class="acts"><button class="go" data-do="read">Read it now</button></div></section>`;
    const q = J.read.questions, F = J.fixed || {}, left = q.filter((x) => !F[x.id]).length;
    const WHO = { adjuster: "Adjuster", homeowner: "Homeowner", crew: "Crew" };
    const open = openQ && q.some((x) => x.id === openQ) ? openQ : openQ === "" ? "" : q.find((x) => !F[x.id])?.id;
    const qs = `<ol class="qs">${q.map((x) => `<li class="${F[x.id] ? "ok" : ""} ${x.id === open ? "open" : ""}"><button class="qh" data-do="openq" data-id="${x.id}" aria-expanded="${x.id === open}"><span class="who">${WHO[x.who]}${x.risk === "high" && !F[x.id] ? " <em>Could come back</em>" : ""}${F[x.id] ? " <em class='y'>Handled</em>" : ""}</span><span class="qt">${esc(x.question)}</span></button>${x.id === open ? `<div class="qb"><p>${esc(x.fix)}</p>${x.note ? note(x.id, J.notesFor[x.id] ?? x.note, "Paste this under " + (x.about || "the item").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())) + checks(x.checks, J.notesFor[x.id] ?? x.note) : ""}${said(x)}<div class="acts"><button class="${F[x.id] ? "" : "dark"}" data-do="fixed" data-id="${x.id}">${F[x.id] ? "Not handled yet" : "Handled"}</button></div></div>` : ""}</li>`).join("")}</ol>`;
    if (!J.send) return `${oops()}<section class="lede"><p class="story">${esc(J.read.summary)}</p></section>${proposals()}<section class="sect"><h2>${left ? plural(left, "question") + " they'll ask" : "Every question handled"}</h2>${qs}</section>
      <div class="acts"><button class="go" data-do="write">Write the messages</button><button class="text" data-do="read">Read it again</button></div>`;
    const T = { adjuster: "Adjuster", homeowner: "Homeowner", handoff: "Project manager" };
    return `${oops()}${proposals()}<section class="sect"><h2>Three messages, ready to read</h2><p class="lead">Nothing goes out from here. Read each one, change what you like, and send it yourself.</p>
      <div class="pills" role="group" aria-label="Which message">${Object.entries(T).map(([k, t]) => `<button data-do="mail" data-v="${k}" aria-pressed="${mailTab === k}">${t}</button>`).join("")}</div>${mailBox(mailTab, J.send[mailTab], "it")}</section>
      ${J.sentAt ? "" : `<section class="sect"><h2>Sent it?</h2><div class="form" style="margin-top:14px"><div class="row"><label>When it went out<input type="datetime-local" id="f-sentAt" value="${nowLocal()}"></label><label>Estimate total<input id="f-price" inputmode="decimal" placeholder="$" value="${esc(J.price)}"></label></div><div><button class="go" data-do="sent">The estimate went out</button></div></div></section>`}
      <details><summary>The questions you got ahead of</summary>${qs}</details>`;
  }

  function followTab() {
    if (busy === "reply" || busy === "nudge") return thinking(busy);
    if (J.outcome) return `<section class="sect"><h2>${J.outcome === "signed" ? "Signed" : "Lost"}</h2><p style="margin-top:10px">${esc(J.outcomeWhy || (J.outcome === "signed" ? "Hand your project manager the note from the Send step." : ""))}</p><div class="acts"><button class="text" data-do="reopen">Reopen this job</button></div></section>${history()}`;
    const n = nextFor(J), r = J.replies.find((x) => !x.handled);
    let top;
    if (r) top = `<section class="sect"><p class="story">${esc(r.summary)}</p>${r.outOfBounds ? `<p class="alert" style="margin-top:18px">${esc(r.outOfBounds)}</p>` : ""}<ul class="list">${r.asks.map((a) => `<li><b>${esc(a.ask)}</b>${a.predictedId ? ' <span class="mute">We saw this one coming.</span>' : ""}${a.answer ? `<p>${esc(a.answer)}</p>${said(a)}` : ""}${a.needsYou ? `<p class="nosay">You: ${esc(a.needsYou)}</p>` : ""}</li>`).join("")}</ul></section><section class="sect"><h2>Your reply</h2><div style="margin-top:14px">${mailBox("reply", r.draft, "it")}</div><div class="acts"><button class="go" data-do="replied">I sent it</button></div></section>`;
    else if (n.kind === "decide") top = `<section class="sect"><h2>Is this one still alive?</h2><p style="margin-top:10px">Every check-in has gone out. Call them, then mark it below.</p></section>`;
    else if (J.nudge) top = `<section class="sect"><h2>To the ${n.to}</h2><p style="margin:10px 0 14px">${esc(J.nudge.reason)}</p>${mailBox("nudge", J.nudge, "it")}<div class="acts"><button class="go" data-do="nudged">I sent it</button></div></section>`;
    else { const early = n.due > localDay(); top = `<section class="sect"><h2>${early ? `Next: ${nice(n.due)}` : `Message the ${n.to} today`}</h2><p style="margin-top:10px">${esc(n.text)}.</p><div class="acts"><button class="${early ? "" : "go"}" data-do="nudge">${early ? "Write it now anyway" : "Write the message"}</button><button class="text" data-do="skip">Skip this one</button></div></section>`; }
    return `${oops()}${top}
      ${r ? "" : `<section class="sect"><h2>Did they write back?</h2><div class="form" style="margin-top:14px"><label>Paste just their message<textarea id="f-reply" rows="4"></textarea></label><div><button data-do="reply">Answer it from this job</button>${io.exampleReply?.(J.id) ? ' <button class="text" data-do="usereply">Use the example reply</button>' : ""}</div></div></section>`}
      <section class="sect"><h2>Decided?</h2><div class="acts"><button data-do="out" data-v="signed">They signed</button><button data-do="out" data-v="lost">We lost it</button></div><div id="lost" class="form" style="margin-top:14px" hidden><label>Why, in their words<input id="f-why"></label><div><button class="dark" data-do="lost">Save it</button></div></div></section>${history()}`;
  }
  const history = () => { const rows = [...J.touches.filter((t) => t.text).map((t) => ({ at: t.at, w: "You wrote to the " + t.to, t: t.text })), ...J.replies.map((r) => ({ at: r.at, w: `The ${r.from === "other" ? "other side" : r.from} wrote`, t: r.text }))].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return rows.length ? `<details><summary>${plural(rows.length, "message")} so far</summary><ul class="list">${rows.map((r) => `<li><b>${esc(r.w)}</b> <span class="mute">${nice(r.at)}</span><p style="white-space:pre-wrap">${esc(r.t)}</p></li>`).join("")}</ul></details>` : ""; };

  const at = (t) => STEP.findIndex(([k]) => k === t);
  function job() {
    const h = hoursToSend(J);
    return `<header class="top slim"><div class="in"><p class="when"><a href="#home">All jobs</a></p><textarea class="name" rows="1" id="f-name" aria-label="Job name" placeholder="Name this job">${esc(J.name)}</textarea><p class="sub">${J.sentAt ? `Sent ${nice(J.sentAt)}${h !== null ? `, ${h < 10 ? h.toFixed(1) : Math.round(h)} hours after the walkthrough` : ""}` : J.walkedAt ? "Walked " + nice(J.walkedAt) : "Start with the walkthrough"}</p>
      <div class="steps" style="--n:${STEP.length};--i:${at(tab)};--from:${at(was || tab)}">${STEP.map(([k, t]) => `<button data-do="tab" data-v="${k}" class="${done(k) ? "done" : ""}" ${tab === k ? 'aria-current="step"' : ""} ${can(k) ? "" : "disabled"}>${t}</button>`).join("")}</div></div></header>
      <div class="body"><div class="in">${{ walk: walkTab, check: checkTab, send: sendTab, follow: followTab }[tab]()}<div class="acts" style="margin-top:56px"><button class="text" data-do="del">Delete this job</button></div></div></div>`;
  }

  // ---------- wiring ----------
  // Movement plays when you arrive somewhere (top) or when something was just added (fresh), never on a plain redraw.
  let was = "", fresh = "";
  function draw(top) { app.className = top ? "enter" : ""; app.innerHTML = J ? job() : location.hash === "#rhythm" && R ? rhythm() : home(); was = J ? tab : ""; fresh = ""; if (top) scrollTo(0, 0); }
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
  const learnFrom = (id) => io.ask(id, "learn").then(async () => { const h = await io.home(); R = h.rhythm; if (!busy && J?.id === id && !/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) { const y = scrollY; draw(); scrollTo(0, y); } }).catch(() => {});
  const land = (id, r) => { if (J?.id === id && r.job) J = { ...r.job, nudge: J.nudge }; if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}. Second Chair never reads Xactimate content.`); };
  // Both halves run at once. If one fails the other still lands, and the page offers that half again.
  const listen = (steps) => think("walk", async (id) => {
    const rs = await Promise.allSettled(steps.map((s) => io.ask(id, s)));
    const ok = rs.some((r) => r.status === "fulfilled"), bad = rs.find((r) => r.status === "rejected");
    if (ok) land(id, { job: await io.get(id) });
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
    edit(b) { editing = b.dataset.id; adding = ""; keepY(draw); $("#e-work")?.focus({ preventScroll: true }); },
    stopedit() { editing = adding = ""; keepY(draw); },
    add(b) { adding = b.dataset.v; editing = ""; keepY(draw); ($("#e-work") || $("#f-rule"))?.focus({ preventScroll: true }); },
    async saveline(b) { const l = { work: $("#e-work").value, size: $("#e-size").value, section: $("#e-section").value }; if (!l.work.trim()) return toast("Say what the work is."); const { id } = b.dataset; await save(id ? { line: { id, ...l } } : { addLine: { ...l, room: b.dataset.room === "Whole home" ? "" : b.dataset.room } }); editing = adding = ""; fresh = id || J.added?.at(-1)?.id || ""; keepY(draw); toast(id ? "Got it. I'll remember how you said it." : "Added"); },
    async cutline(b) { const { id } = b.dataset; await save(id[0] === "a" ? { dropLine: id } : { mark: { [id]: "no" } }); editing = ""; keepY(draw); },
    async agree() { const id = J.id, changed = corrections(J); await save({ agree: true }); if (changed) learnFrom(id); return DO.read(); },
    openq(b) { const { id } = b.dataset; openQ = b.getAttribute("aria-expanded") === "true" ? "" : id; keepY(draw); },
    async fixed(b) { const { id } = b.dataset, v = !(J.fixed || {})[id]; (J.fixed ||= {})[id] = v; openQ = v ? null : id; keepY(draw); await save({ fixed: { [id]: v } }); },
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
    read: () => { tab = "send"; openQ = null; return think("read", async (id) => land(id, await io.ask(id, "read"))); },
    write: () => think("send", async (id) => { land(id, await io.ask(id, "send")); for (const k of ["adjuster", "homeowner", "handoff"]) edits.delete(id + k); mailTab = "adjuster"; }),
    mail(b) { mailTab = b.dataset.v; draw(); },
    async copy(b) { const k = b.dataset.k, e = draftFor(k, source(k)); await copy(e.body); if (["adjuster", "homeowner"].includes(k)) J._last = k; },
    mailto(b) { const e = draftFor(b.dataset.k, source(b.dataset.k)); location.href = `mailto:?subject=${encodeURIComponent(e.subject)}&body=${encodeURIComponent(e.body)}`; },
    async sent() { const at = $("#f-sentAt").value; if (!at) return fail(new Error("Add when it went out."));
      await save({ sentAt: at, price: $("#f-price").value }); for (const to of ["adjuster", "homeowner"]) await save({ touch: { to, at, text: draftFor(to, J.send[to]).body } }); tab = "follow"; draw(true); toast(io.mail ? "Logged to your scorecard" : "Logged"); },
    nudge() { const n = nextFor(J); return think("nudge", async (id) => { const r = await io.ask(id, "nudge", { to: n.to, why: n.text }); edits.delete(id + "nudge"); if (J?.id === id) J.nudge = r.result; }); },
    async nudged() { const n = nextFor(J), t = draftFor("nudge", J.nudge).body; delete J.nudge; edits.delete(J.id + "nudge"); await save({ touch: { to: n.to, at: nowLocal(), step: n.step, text: t } }); draw(true); toast("Logged"); },
    async skip() { const n = nextFor(J); await save({ touch: { to: n.to, at: nowLocal(), step: n.step, text: "" } }); draw(); },
    reply() { const t = $("#f-reply").value; if (!t.trim()) return fail(new Error("Paste their message first.")); return think("reply", async (id) => { land(id, await io.ask(id, "reply", { reply: t })); edits.delete(id + "reply"); }); },
    usereply() { $("#f-reply").value = io.exampleReply(J.id); },
    async replied() { const i = J.replies.findIndex((r) => !r.handled), r = J.replies[i], t = draftFor("reply", r.draft).body; edits.delete(J.id + "reply"); await save({ handled: { i }, touch: { to: r.from === "other" ? "adjuster" : r.from, at: nowLocal(), text: t } }); draw(true); toast("Logged"); },
    async out(b) { if (b.dataset.v === "lost") { $("#lost").hidden = false; $("#f-why").focus(); return; } await save({ outcome: "signed" }); draw(true); toast("Signed. Nice work."); },
    async lost() { await save({ outcome: "lost", outcomeWhy: $("#f-why").value }); draw(true); },
    async reopen() { await save({ outcome: "" }); draw(true); },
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
    const m = e.target.closest(".mail"); if (m) { const k = m.dataset.k, d = draftFor(k, source(k)); edits.set(J.id + k, { ...d, [e.target.dataset.f]: e.target.value }); return; }
    if (/^f-(transcript|notes|walkedAt|estimator|consent)$/.test(e.target.id)) keepDraft();
  });
  app.addEventListener("change", async (e) => {
    const t = e.target;
    try {
      if (t.id === "f-name") await save({ name: t.value });
      else if (t.id === "file" && t.files[0]) { const raw = await t.files[0].text(); $("#f-transcript").value = raw.replace(/^WEBVTT.*$/m, "").replace(/^\d+\s*$/gm, "").replace(/^[\d:.,]+\s*-->\s*[\d:.,]+.*$/gm, "").replace(/\n{2,}/g, "\n").trim(); keepDraft(); toast("Got it"); }
      else if (t.dataset.note) { J.notesFor[t.dataset.note] = t.value; await save({ noteFor: { [t.dataset.note]: t.value } }); }
      else if (t.closest(".mail") && t.closest(".mail").querySelector(".stop")) draw(); // clears a stop once the words are gone
    } catch (x) { fail(x); }
  });
  async function route() {
    const id = location.hash.match(/^#job-(\w+)$/)?.[1], from = J?.id; error = editing = adding = ""; openQ = null; own = teaching = false;
    try {
      if (id) { if (J?.id !== id) J = await io.get(id); if (!J) throw new Error("gone"); tab = best(); mailTab = "adjuster"; }
      else { J = null; H = { ...(await io.home()), last: H?.last }; R = H.rhythm; }
      await glide(id || from);
    } catch (e) { J = null; app.innerHTML = `<p class="wait">${esc(e.message === "gone" ? "That job isn't here anymore." : e.message)}<br><br><a href="#home">Go to all jobs</a></p>`; }
  }
  addEventListener("hashchange", route);
  (async () => { try { H = await io.home(); R = H.rhythm; await route(); } catch (e) { app.innerHTML = `<p class="wait">${esc(e.message)}</p>`; } })();
  return { refresh: route };
}
