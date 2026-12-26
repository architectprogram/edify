// Second Chair: the screen. One home, one job at a time, one next thing. Data comes from an adapter (portal.js, or the preview page's own).
import { nextFor, dueToday, lessons, hoursToSend, localDay, RHYTHM } from "./logic.js";

const TOPIC = { quantity: "Measurements", photo: "Photo or proof", cause: "Cause of the damage", method: "Why this repair", contingency: "Protection, contents, access", duplicate: "Looks counted twice", price: "Unusual price", missing: "Missing work", selection: "Materials and choices", schedule: "Schedule", other: "Other" };
const HABIT = { story: "Let them tell the story first", permission: "Asked before recording", narrate: "Measured out loud", timeline: "Gave a real start date", scope: "Said what isn't included", next: "Left a clear next step" };
const STEP = [["walk", "Walk"], ["check", "Check"], ["send", "Send"], ["follow", "Follow up"]];
const THINK = {
  walk: ["Listening to the walkthrough", "Finding what matters to them", "Writing down every promise", "Going room by room, ceiling to floor", "Looking for what nobody said out loud"],
  read: ["Reading it as the adjuster", "Reading it as the homeowner", "Reading it as the crew leader", "Writing the answers before they ask"],
  send: ["Writing to the adjuster", "Writing to the homeowner", "Writing the handoff for your project manager"],
  reply: ["Reading their message", "Finding the answers in this job", "Writing your reply"], nudge: ["Finding something worth saying"],
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const $ = (s) => document.querySelector(s);
const nowLocal = () => { const d = new Date(); return localDay(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
const nice = (v) => { const d = new Date(String(v).length <= 10 ? v + "T12:00" : v); return isNaN(d) ? "" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); };
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const said = (x) => (x.quote ? (x.verified ? `<p class="said">${esc(x.quote)}</p>` : `<p class="nosay">I couldn't find those words in the walkthrough. Check this one.</p>`) : "");

export function start(io) {
  const app = $("#app");
  let H = null, J = null, tab = "walk", mailTab = "adjuster", busy = null, error = "", replying = false, tick = 0, mic = null;
  const edits = new Map(); // drafts typed over, kept until sent
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 3000); };
  const fail = (e) => { error = e.message || "That didn't work. Try again."; draw(); };
  const save = async (patch) => { const r = await io.save(J.id, patch); if (J && r.job.id === J.id) J = r.job; if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}. Second Chair never reads Xactimate content.`); return r; };

  // ---------- home ----------
  const status = (j) => j.outcome === "signed" ? ["Signed", "signed"] : j.outcome === "lost" ? ["Lost", "lost"] : j.sentAt ? ["Sent " + nice(j.sentAt), ""] : j.scope ? ["Not sent yet", ""] : ["New", ""];
  const VERB = { reply: "Answer", send: "Send it", read: "Read it", check: "Check it", listen: "Open", nudge: "See the message", decide: "Decide" };
  function home() {
    const due = dueToday(H.jobs), L = lessons(H.jobs), hot = H.jobs.length === 0;
    const access = H.admin ? `<section class="sect"><details ${H.open ? "" : "open"}><summary>EDIFY only: who can use this</summary><p class="mute">${H.open ? `On for ${esc(H.company || "this client")}${H.desk.until ? " through " + nice(H.desk.until) : ""}, ${H.desk.plan === "monthly" ? "paid monthly" : "part of the 30 days"}.` : `Off for ${esc(H.company || "this client")}. They see nothing until you turn it on.`} ${H.use ? `${H.use.runs} of ${H.use.of} reads used this month.` : ""}</p>
      <div class="acts"><button data-do="access" data-v="program">Turn on for 30 days</button><button data-do="access" data-v="monthly">Turn on monthly</button>${H.open ? '<button class="text" data-do="access" data-v="off">Turn off</button>' : ""}</div></details></section>` : "";
    if (!H.open && !H.admin) return `<header class="top"><div class="in"><h1>Second Chair isn't on yet</h1><p class="sub">Message EDIFY and we'll turn it on for your team.</p></div></header>`;
    const most = L.asked[0]?.n || 1;
    return `<header class="top"><div class="in"><h1>${hot ? "Walk the next one with me" : due.length ? `${plural(due.length, "job needs", "jobs need")} you today` : "Nothing's waiting on you"}</h1>
      <p class="sub">${hot ? "Bring me the walkthrough. I'll hand back what matters to the homeowner, what the scope is missing, and the questions the adjuster will ask." : due.length ? "Top to bottom, one tap each." : "Every estimate is where it should be."}</p>
      ${H.ready ? "" : '<p class="sub"><b>Second Chair isn\'t connected yet.</b> You can add walkthroughs now and read them once it is.</p>'}
      ${due.length ? `<ul class="today">${due.slice(0, 6).map(({ job, next }, i) => `<li><div><b>${esc(job.name || "Untitled job")}</b><span>${esc(next.text)}</span></div><a class="btn ${i ? "" : "go"}" href="#job-${job.id}">${VERB[next.kind]}</a></li>`).join("")}</ul>` : ""}
      <div class="acts"><button class="btn ${due.length ? "" : "go"}" data-do="new">New walkthrough</button></div></div></header>
      <div class="body"><div class="in">
      ${L.walks ? `<section class="sect"><h2>What it's done for you</h2><div class="nums">
        <div><b>${L.caught}</b><span>items you'd missed, added before sending</span></div>
        <div><b>${L.avgHours === null ? "–" : L.avgHours < 10 ? L.avgHours.toFixed(1) : Math.round(L.avgHours)}</b><span>average hours from walkthrough to sent</span></div>
        <div><b>${L.asks ? `${L.predicted} of ${L.asks}` : "–"}</b><span>adjuster questions we saw coming</span></div>
        <div><b>${L.signed + L.lost ? `${L.signed} of ${L.signed + L.lost}` : "–"}</b><span>decided jobs signed</span></div></div></section>` : ""}
      ${H.jobs.length ? `<section class="sect"><h2>Every job</h2><ul class="jobs">${H.jobs.map((j) => { const [s, c] = status(j), n = nextFor(j); return `<li><a href="#job-${j.id}"><b>${esc(j.name || "Untitled job")}</b><span class="st ${c}">${esc(s)}</span><span>${esc(n ? (n.due > localDay() ? `${n.text}, ${nice(n.due)}` : n.text) : j.outcomeWhy || "")}</span></a></li>`; }).join("")}</ul></section>` : ""}
      ${L.asks || L.walks > 1 ? `<div class="two sect">
        ${L.asks ? `<section class="sect"><h2>What your adjusters really ask</h2><p class="mute" style="margin-top:8px">From ${plural(L.replies, "reply", "replies")}. Second Chair reads your next estimate with these in mind.</p>${L.asked.slice(0, 5).map((a, i) => `<div class="bar ${i ? "" : "hot"}"><div><span>${TOPIC[a.topic]}</span><span>${a.n}</span></div><i style="--w:${(a.n / most) * 100}%"></i><p>${esc(a.last[0])}</p></div>`).join("")}</section>` : ""}
        ${L.walks > 1 ? `<section class="sect"><h2>How the team walks a house</h2><p class="mute" style="margin-top:8px">Last ${Math.min(10, L.walks)} walkthroughs. Counted only when the words are there.</p>${Object.entries(L.habits).map(([id, h]) => ({ id, y: h.run.filter(Boolean).length, of: h.run.length })).sort((a, b) => a.y / a.of - b.y / b.of).map((h, i) => `<div class="bar ${i ? "" : "hot"}"><div><span>${HABIT[h.id]}</span><span>${h.y} of ${h.of}</span></div><i style="--w:${(h.y / h.of) * 100}%"></i></div>`).join("")}</section>` : ""}</div>` : ""}
      ${access}</div></div>`;
  }

  // ---------- job ----------
  const done = (t) => ({ walk: !!J.scope, check: !!J.scope && ![...J.scope.lines, ...J.scope.missing].some((l) => !J.marks[l.id]), send: !!J.sentAt, follow: !!J.outcome })[t];
  const can = (t) => ({ walk: true, check: !!J.scope, send: !!J.scope, follow: !!J.sentAt })[t];
  const best = () => (J.outcome || J.sentAt ? "follow" : !J.scope ? "walk" : !done("check") ? "check" : "send");
  const thinking = (k) => `<div class="think"><div class="pulse" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><h2 id="think">${THINK[k][Math.min(THINK[k].length - 1, Math.floor(tick / 7))]}…</h2><p class="mute">Usually a minute or two. You can leave this screen. Your work is saved.</p></div>`;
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
    return `${oops()}${p ? `<section class="sect"><p class="story">${esc(p.story)}</p></section>
      <div class="two sect"><section class="sect"><h2>What matters to ${esc(p.homeowner || "them")}</h2><ul class="list">${p.cares.map((c) => `<li><b>${esc(c.what)}</b>${said(c)}</li>`).join("") || '<li class="mute">Nothing personal came up. Ask what they\'re most worried about.</li>'}</ul></section>
      <section class="sect"><h2>What you promised</h2><ul class="list">${p.promises.map((c) => `<li><b>${esc(c.what)}</b>${c.due ? ` <span class="mute">${esc(c.due)}</span>` : ""}${said(c)}</li>`).join("") || '<li class="mute">No promises were made.</li>'}</ul></section></div>
      <section class="sect coach"><h2>${p.lastFocus.applies && p.lastFocus.did ? "You did what we worked on. Next one:" : "One thing for the next house"}</h2><p>${esc(p.focus.moment)} ${esc(p.focus.why)}</p><p class="say">“${esc(p.focus.say)}”</p></section>
      <section class="sect"><h2>What went well</h2><p style="margin-top:10px">${esc(p.best.what)}</p>${said(p.best)}<ul class="hab">${p.habits.map((h) => `<li class="${h.did ? "y" : ""}">${HABIT[h.id]}</li>`).join("")}</ul></section>` : `<p>The people part didn't come back. <button class="text" data-do="again" data-step="people">Try again</button></p>`}
      <div class="acts">${J.scope ? '<button class="go" data-do="tab" data-v="check">Check the scope</button>' : '<button class="go" data-do="again" data-step="scope">Read the scope</button>'}</div>
      <details><summary>The walkthrough itself</summary>${J.transcript ? `<div class="pre">${esc(J.transcript)}</div><div class="acts"><button class="text" data-do="redo">Change it and read again</button><button class="text" data-do="forget">Erase the walkthrough text</button></div>` : '<p class="mute">Erased. What Second Chair learned from it is still here.</p>'}</details>`;
  }

  const OPT = { s: [["in", "In my estimate", ""], ["caught", "Missed it, adding", "c"], ["no", "Not needed", ""]] };
  const pick = (l) => `<div class="pick" role="group" aria-label="${esc(l.work)}">${OPT.s.map(([v, t, c]) => `<button class="${c}" data-do="mark" data-id="${l.id}" data-v="${v}" aria-pressed="${J.marks[l.id] === v}">${t}</button>`).join("")}</div>`;
  const note = (id, text, label) => `<div class="note"><div><span>${label}</span><button data-do="copynote" data-id="${id}">Copy</button></div><textarea rows="2" data-note="${id}" aria-label="${label}">${esc(text)}</textarea></div>`;
  function checkTab() {
    if (busy === "walk") return thinking("walk");
    const s = J.scope, open = s.lines.filter((l) => !J.marks[l.id]).length, rooms = [...new Set(s.lines.map((l) => l.room || "Whole home"))];
    return `${oops()}${s.unknown.length ? `<section class="alert"><h2 class="h2">Get these before you send</h2><ul>${s.unknown.map((u) => `<li><b>${esc(u.what)}</b><br><span class="mute">${esc(u.how)}</span></li>`).join("")}</ul></section>` : ""}
      ${s.missing.length ? `<section class="sect"><h2>Nobody said these out loud</h2><p class="mute" style="margin-top:8px">This house probably needs them. Is each one in your estimate?</p>${s.missing.map((l) => `<div class="item ${J.marks[l.id] ? "set" : ""}"><div><b>${esc(l.work)}</b> <span class="size">${esc(l.room)}</span><p style="margin-top:4px">${esc(l.why)}</p>${said(l)}</div>${pick(l)}</div>`).join("")}</section>` : ""}
      <section class="sect"><h2>What you said, room by room</h2>${open > 1 ? '<div class="acts"><button data-do="allin">They\'re all in my estimate</button></div>' : ""}
      ${rooms.map((r) => `<h3 class="room">${esc(r)}</h3>${s.lines.filter((l) => (l.room || "Whole home") === r).map((l) => `<div class="item ${J.marks[l.id] ? "set" : ""}"><div><b>${esc(l.work)}</b> ${l.size ? `<span class="size ${l.sizeUnsure ? "odd" : ""}">${esc(l.size)}${l.sizeUnsure ? " (check this size)" : ""}</span>` : ""}${said(l)}</div>${pick(l)}${l.unusual && l.note && J.marks[l.id] !== "no" ? note(l.id, J.notesFor[l.id] ?? l.note, "Put this note under it") + checks(l.checks, J.notesFor[l.id] ?? l.note) : ""}</div>`).join("")}`).join("")}</section>
      <div class="acts"><button class="go" data-do="read">Read it before they do</button><span class="mute">${done("check") ? "" : "You can go on with some left open."}</span></div>`;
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
    const WHO = { adjuster: "The adjuster will ask", homeowner: "The homeowner will ask", crew: "Your crew will ask" };
    const qs = q.map((x) => `<article class="q ${F[x.id] ? "ok" : ""}"><p class="who">${WHO[x.who]}${x.risk === "high" ? ' <em>and it could come back for this</em>' : ""}</p><h3>${esc(x.question)}</h3><p><b>Do this:</b> ${esc(x.fix)}</p>${said(x)}${x.note ? note(x.id, J.notesFor[x.id] ?? x.note, "Paste this under " + (x.about || "the item").replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())) + checks(x.checks, J.notesFor[x.id] ?? x.note) : ""}<label class="tick"><input type="checkbox" data-fix="${x.id}" ${F[x.id] ? "checked" : ""}><span>Handled</span></label></article>`).join("");
    if (!J.send) return `${oops()}<section class="sect"><p class="story">${esc(J.read.summary)}</p></section><section class="sect"><h2>${left ? plural(left, "question") + " they'll ask" : "Every question handled"}</h2><div style="margin-top:16px">${qs}</div></section>
      <div class="acts"><button class="go" data-do="write">Write the messages</button><button class="text" data-do="read">Read it again</button></div>`;
    const T = { adjuster: "Adjuster", homeowner: "Homeowner", handoff: "Project manager" };
    return `${oops()}<section class="sect"><h2>Three messages, ready to read</h2><p class="mute" style="margin-top:8px">Nothing goes out from here. Read each one, change what you like, and send it yourself.</p>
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

  function job() {
    const h = hoursToSend(J);
    return `<header class="top"><div class="in"><input class="name" id="f-name" aria-label="Job name" placeholder="Name this job" value="${esc(J.name)}"><p class="sub">${J.sentAt ? `Sent ${nice(J.sentAt)}${h !== null ? `, ${h < 10 ? h.toFixed(1) : Math.round(h)} hours after the walkthrough` : ""}` : J.walkedAt ? "Walked " + nice(J.walkedAt) : "Start with the walkthrough"}</p>
      <div class="steps">${STEP.map(([k, t]) => `<button data-do="tab" data-v="${k}" class="${done(k) ? "done" : ""}" ${tab === k ? 'aria-current="step"' : ""} ${can(k) ? "" : "disabled"}>${t}</button>`).join("")}</div></div></header>
      <div class="body"><div class="in">${{ walk: walkTab, check: checkTab, send: sendTab, follow: followTab }[tab]()}<div class="acts" style="margin-top:56px"><a class="text btn" href="#home">All jobs</a><button class="text" data-do="del">Delete this job</button></div></div></div>`;
  }

  // ---------- wiring ----------
  function draw(top) { app.innerHTML = J ? job() : home(); if (top) scrollTo(0, 0); }
  const draftOf = (id) => { try { return JSON.parse(localStorage.getItem(io.draftKey + id) || "{}"); } catch { return {}; } };
  const keepDraft = () => { if (!J || !$("#f-transcript")) return; try { localStorage.setItem(io.draftKey + J.id, JSON.stringify(form())); } catch {} };
  const form = () => ({ transcript: $("#f-transcript").value, notes: $("#f-notes").value, walkedAt: $("#f-walkedAt").value, estimator: $("#f-estimator").value, consent: $("#f-consent").checked });
  async function think(kind, fn) {
    if (busy) return; const id = J.id; busy = kind; error = ""; tick = 0; draw(true);
    const t = setInterval(() => { tick++; const el = $("#think"); if (el && THINK[kind]) el.textContent = THINK[kind][Math.min(THINK[kind].length - 1, Math.floor(tick / 7))] + "…"; }, 1000);
    try { await fn(id); busy = null; } catch (e) { busy = null; if (J?.id === id) error = e.message; else toast(e.message); }
    clearInterval(t); if (J?.id === id) draw(true); else if (!J) { H = { ...(await io.home()), last: H.last }; draw(); toast("Second Chair finished reading."); }
  }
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
    async mark(b) { const { id, v } = b.dataset, nv = J.marks[id] === v ? "" : v; J.marks[id] = nv; if (!nv) delete J.marks[id]; const y = scrollY; draw(); scrollTo(0, y); await save({ mark: { [id]: nv } }); if (nv === "caught") toast("Good catch. Add it to the estimate."); },
    async allin() { const m = Object.fromEntries(J.scope.lines.filter((l) => !J.marks[l.id]).map((l) => [l.id, "in"])); await save({ mark: m }); draw(); },
    async copynote(b) { const t = document.querySelector(`[data-note="${b.dataset.id}"]`); await copy(t.value); },
    read: () => { tab = "send"; return think("read", async (id) => land(id, await io.ask(id, "read"))); },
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
  const keepErr = (m) => { keepDraft(); return new Error(m); };
  const sure = (b, m) => { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = m; return false; };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast("Copied"); } catch { toast("Couldn't copy. Select the words and copy them."); } };

  app.addEventListener("click", async (e) => { const b = e.target.closest("[data-do]"); if (!b || b.disabled) return; if (b.dataset.do === "listen") keepDraft(); try { await DO[b.dataset.do](b); } catch (x) { fail(x); } });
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
      else if (t.dataset.fix) { (J.fixed ||= {})[t.dataset.fix] = t.checked; await save({ fixed: { [t.dataset.fix]: t.checked } }); draw(); }
      else if (t.closest(".mail") && t.closest(".mail").querySelector(".stop")) draw(); // clears a stop once the words are gone
    } catch (x) { fail(x); }
  });
  async function route() {
    const id = location.hash.match(/^#job-(\w+)$/)?.[1]; error = "";
    try {
      if (id) { if (J?.id !== id) J = await io.get(id); if (!J) throw new Error("gone"); tab = best(); mailTab = "adjuster"; }
      else { J = null; H = { ...(await io.home()), last: H?.last }; }
      draw(true);
    } catch (e) { J = null; app.innerHTML = `<p class="wait">${esc(e.message === "gone" ? "That job isn't here anymore." : e.message)}<br><br><a href="#home">Go to all jobs</a></p>`; }
  }
  addEventListener("hashchange", route);
  (async () => { try { H = await io.home(); await route(); } catch (e) { app.innerHTML = `<p class="wait">${esc(e.message)}</p>`; } })();
  return { refresh: route };
}
