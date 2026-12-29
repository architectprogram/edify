// Second Chair: the screen. The street behind it is street.js. Two pages, Job Board and Your way. A job is a few quick questions, then its file: estimate, budget, handoff. Data comes from an adapter (portal.js, or the preview page's own).
import { shapeCo, isBlank, money, needs, calls, caught, sized, budget, inkOf, KEEP, nextFor, localDay, scopeNow, corrections, fit, itemsNow, itemText, itemFixes, handoffNow, handoffWords, workHours, scorecard, GOAL, BLANK, cover, called, PLAIN, laid, rowText, known, isRare, pace, oddPrice, notices, gap, MIX, cash, macrosFor, macroLine, macroLines, clockOf, clocked, spell } from "./logic.js";
import { yourNumber, bottom, planOf, payerOf, extrasOf, runovers, moneyOut, hourOf, owed, targetOf, daysFrom } from "./money.js";
import { big, planNow, closing, live as costing, week, isLive, stampWeek, charges, payKey, costSheet } from "./jobcost.js";
import { tell, room, fillRoom, recap, laterFrom, splitOf, whoFrom, whoLine, walkMinutes, saidDeductible, guessTrade, notJob, logged } from "./quick.js";
import { readScope, budgetFrom, withParts, picks, pickText } from "./scopepdf.js";
import { moneyview } from "./moneyview.js";
import { street } from "./street.js";
import { atlas } from "./locate.js";
import { handoffPdf } from "./pdf.js";

const ACTIONS = ["Take out", "Replace", "Take out and replace", "Detach and reset", "Install", "Repair", "Clean", "Seal", "Paint", "Move and store", "Protect", "Labor"];
// What the welcome asks, with the room that lights up behind each one. Every answer changes something later, or it isn't asked (see QUESTIONS in rhythm.mjs).
const ASK = [["mix", "Living room"], ["reader", "Dining room"], ["style", "Bedroom"], ["talk", "Kitchen"], ["numbers", ""]];
const STEPS = ["open", "meet", "look", ...ASK.map(([id]) => id), "goal", "city", "ready"];
const LOSS = ["Water", "Fire", "Storm", "Mold", "Other"];
const KIND = { walk: "Walking the house", scope: "Writing the scope", note: "Explaining it", send: "Sending it" };
const TITLE = { estimate: "Estimate", check: "QC check", final: "Final scope", later: "Bill later", budget: "Budget", bottom: "Bottom line", costs: "Job costs", paid: "Getting paid", handoff: "PM handoff", walk: "Job walk", compare: "Yours and mine" };
const W = "Whole home";
const THINK = {
  walk: ["Hearing their story out", "Writing down what you promised", "Going room by room, ceiling to floor", "Looking for what gets left on the table"],
  build: ["Breaking the scope down", "Running your sizes", "Writing it up for your PM"],
  compare: ["Putting yours next to mine", "Working out what you do that I missed"],
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const $ = (s) => document.querySelector(s);
const nowLocal = () => { const d = new Date(); return localDay(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
const nice = (v) => { const d = new Date(String(v).length <= 10 ? v + "T12:00" : v); return isNaN(d) ? "" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); };
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
// The words behind a claim stay one tap away. A claim with no real words behind it says so out loud.
const heard = (x) => (!x?.quote ? "" : x.verified ? `<p class="heard">${esc(x.quote)}</p>` : `<p class="nosay">Can't find those words on the job walk. Double-check this one.</p>`);

export function start(io) {
  const app = $("#app");
  let H = null, J = null, tab = "file", busy = null, error = "", tick = 0, mic = null, R = null;
  let note = null, editing = "", adding = "", focus = "", copied = "", jump = "", open = new Set(); // what is open on the screen right now
  let mpage = "", dropped = null, was = {}, bank = null, said1 = { hush: new Set() }; // which half of Money is open, what the last cost went on, the bank file being read, and what the one-line box is waiting on
  let here = [], board = "", dirty = false; // who else is in, which version of the board this is, and whether something typed isn't saved yet
  const nick = (e) => { const n = String(e || "").split("@")[0].split(/[._+-]/)[0]; return n.length < 2 || /^(info|office|admin|sales|hello|contact)$/i.test(n) ? String(e || "Someone") : n[0].toUpperCase() + n.slice(1); };
  const toast = (m, ms = 3000) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), ms); };
  // Someone else on the team saved the same thing first. Theirs is on the job now. Anything long this person typed stays in its box, and saving again uses it.
  const beaten = (e) => {
    const mine = J?.id === e.job?.id, typing = editing || adding || S.open || ($("#f-transcript") && !e.job?.transcript); if (mine) J = e.job; const by = nick(e.clash.by);
    if (typing) { const m = `${by} just changed the ${e.clash.name}. Yours is still here. Save again to use yours.`; if (S.open) $("#s-err").textContent = m; else toast(m, 7000); }
    else { keepY(draw); toast(`${by} just changed the ${e.clash.name}. This is theirs. Change it again if yours is right.`, 7000); }
  };
  const fail = (e) => { if (e.clash) return beaten(e); error = e.message || "That didn't work. Try again."; if (S.open) { $("#s-err").textContent = error; error = ""; } else draw(); };
  const save = async (patch) => { const r = await io.save(J.id, patch, J.rev); dirty = false; if (J && r.job.id === J.id) J = r.job; if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}. Xactimate pages stay in Xactimate.`); return r; };

  const usd = (n) => (n < 0 ? "-" : "") + "$" + Math.abs(Math.round(n)).toLocaleString("en-US");
  const hrs = (h) => (h < 10 ? h.toFixed(1) : String(Math.round(h)));
  const oops = () => (error ? `<p class="err" role="alert">${esc(error)}</p>` : "");
  const real = () => H.jobs.filter((j) => !isBlank(j));

  // ---------- the job board: every job, one line each ----------
  const priceOf = (j) => { const b = j.price ? null : budget(j, H.co); return j.price || (b?.set ? Math.round(b.price) : 0); };
  let sort = "", order = [], lead = "";
  function home() {
    if (H.open && H.seat === false) return `<div class="body"><div class="in"><h1>All the seats are taken</h1><p class="lead">Your company's other people are using them. Ask ${esc(H.owner)} to add one for you.</p></div></div>`;
    if (!H.open && !H.admin && H.desk?.held) return `<div class="body"><div class="in"><h1>Second Chair is off</h1><p class="lead">EDIFY turned it off for your company. Your jobs are saved. Email edifyconstructionservices@gmail.com to sort it out.</p></div></div>`;
    if (!H.open && !H.admin && !H.plan && H.desk?.on && H.desk.from > localDay()) return `<div class="body"><div class="in"><h1>Yours opens ${nice(H.desk.from)}</h1><p class="lead">We're teaching it how you talk and which macros you use. It's ready on your first day of training.</p></div></div>`;
    if (!H.open && !H.admin && !H.plan && H.desk?.on && H.desk.until) return `<div class="body"><div class="in"><h1>Your 30 days are up</h1><p class="lead">Your jobs, your macros and everything it learned about you are saved. Keep it for ${usd(H.price)} a month, which covers three people.</p><div class="acts">${H.sale ? '<a class="btn go" href="/second-chair/#start">Keep Second Chair</a>' : `<a class="btn go" href="mailto:edifyconstructionservices@gmail.com?subject=${encodeURIComponent("Keep Second Chair on")}">Email EDIFY to keep it</a>`}</div></div></div>`;
    if (!H.open && !H.admin && H.plan) return `<div class="body"><div class="in"><h1>${H.plan.on ? "Your card didn't go through" : "Second Chair is off"}</h1><p class="lead">${H.plan.on ? "Fix the card and everything opens right back up. Your jobs are safe." : "Your jobs are saved. Start your plan again and they'll be right where you left them."}</p>${oops()}<div class="acts">${H.plan.mine ? (H.plan.on ? '<button class="go" data-do="billing">Update my card</button>' : '<a class="btn go" href="/second-chair/#start">Start again</a><button class="text" data-do="billing">See past receipts</button>') : '<p class="mute">Ask the owner to open the plan from their sign-in.</p>'}</div></div></div>`;
    if (!H.open && !H.admin) return `<div class="body"><div class="in"><h1>Second Chair isn't on yet</h1><p class="lead">Message EDIFY and we'll turn it on for your team.</p></div></div>`;
    const jobs = real(), left = gap(jobs), M = money(jobs), C = scorecard(jobs), n = caught(jobs), goal = +H.co?.goal || 0, quiet = needs(jobs).filter((x) => x.kind === "call");
    const rows = sort === "name" ? [...jobs].sort((a, b) => (a.name || "~").localeCompare(b.name || "~")) : sort === "price" ? [...jobs].sort((a, b) => priceOf(b) - priceOf(a)) : jobs;
    const row = (j) => { const p = priceOf(j); return `<li><a href="#job-${j.id}" data-house="${j.id}"><b>${esc(j.name || "No name yet")}</b><em>${p ? usd(p) : "Not priced"}</em><span>${esc(j.owner?.address || "No address yet")}</span>${quiet.some((x) => x.id === j.id) ? "<i>Time to call</i>" : isLive(j) && over(j) ? `<i class="hot">${over(j)}</i>` : ""}</a></li>`; };
    const by = (k, t) => `<button class="text" data-do="sort" data-v="${k}" aria-pressed="${sort === k}">${t}</button>`;
    const stat = (label, value, small = "") => `<div><dt>${label}</dt><dd><b>${value}</b>${small ? ` <span>${small}</span>` : ""}</dd></div>`;
    const stats = [goal || M.signed ? stat("Signed this month", usd(M.signed), goal ? `of ${usd(goal)}` : "") : "", M.open ? stat("Out there waiting on a yes", usd(M.open)) : "", n ? stat("Left off, then caught", plural(n, "item")) : "", C.size !== null ? stat("Average job", usd(C.size), H.co.size ? `you started at ${usd(H.co.size)}` : "") : "", C.hours !== null ? stat("Time per estimate", `${hrs(C.hours)} hr`, H.co.hours ? `you started at ${H.co.hours}` : `goal ${GOAL.hours}`) : "", C.close !== null ? stat("Jobs won", `${C.won} of ${C.decided}`, H.co.close ? `you started at ${H.co.close} of 10` : `goal ${GOAL.close * 100}%`) : "", C.found ? stat("Found by the QC check", usd(C.found)) : "", C.perHour !== null ? stat("Sales per estimating hour", usd(C.perHour)) : ""].join("");
    order = rows.map((j) => j.id); lead = quiet[0]?.id || order[0] || "";
    return `<div class="body"><div class="in"><div class="head"><div><h1>Job Board</h1>${where()}</div><button class="go" data-do="new">New job walk</button></div>${nudge(jobs) || (left ? `<p class="lead tip"><b>Next walk, don't leave without this: ${esc(left.what)}.</b> It got left behind on ${left.n} of your last ${left.of}.</p>` : "")}${ending()}${H.ready ? "" : '<p class="lead">Not hooked up yet. Add your job walks now and build the scopes once it is.</p>'}${oops()}
      ${!jobs.length ? `<ol class="how">${[["Walk the job", "Their story first. Then measure and talk it out loud, ceiling to floor."], ["Answer a few questions", "The little stuff that gets left on the table."], ["Get your scope, budget and PM handoff", "Your logo on it, ready for your crew."]].map(([a, b]) => `<li><b>${a}</b><p>${b}</p></li>`).join("")}</ol>` : `
      ${jobs.length > 6 ? `<div class="heads">${by("name", "By name")}${by("price", "By price")}</div>` : ""}<ul class="board ${rows.length > 12 ? "many" : rows.length > 6 ? "some" : ""}">${rows.map(row).join("")}</ul>
      ${stats ? fold("numbers", "Your numbers", `<dl class="stats">${stats}</dl>`) : ""}`}
      ${H.admin ? access() : ""}${CREDIT()}</div></div>`;
  }
  // The last week of the program, said plainly, so nobody finds out by getting locked out.
  const ending = () => { const u = !H.admin && H.desk?.plan === "program" && H.desk.until, n = u ? daysTo(u) : 99; return n > 7 || n < 0 ? "" : `<p class="lead tip"><b>${n ? `Your last day with Second Chair is ${nice(u)}.` : "Today's your last day with Second Chair."}</b> It ends by itself and nothing is charged. Keep it for ${usd(H.price)} a month${H.sale ? ' <a href="/second-chair/#start">right here</a>' : ". Just tell EDIFY"}.</p>`; };
  const daysTo = (d) => Math.round((Date.parse(d) - Date.parse(localDay())) / 864e5);
  const V = moneyview({ esc, usd, plural, nice, fold: (...a) => fold(...a) });
  // One line on the board when there's money to talk about: what's owed first, or how to find their number.
  const over = (j) => { const L = costing(j, H.co); return L.left !== null && L.left < -0.5 ? "Headed for a loss" : L.bad.some(big) ? "Running over" : ""; };
  const nudge = (jobs) => { const O = moneyOut(jobs); return O.rows.length ? `<p class="lead tip"><a href="#money" data-week><b>${usd(O.total)} owed to you.</b></a></p>` : !yourNumber(H.co) && !H.co.books?.closed ? '<p class="lead tip"><a href="#money"><b>Is your markup covering your overhead?</b></a></p>' : ""; };
  const now1 = () => ({ editing, adding, was, ...said1, mic: !!(mic = mic || io.mic?.()), lastJob: H.jobs.find((j) => j.id === said1.on) });
  const moneyPage = () => `<div class="body"><div class="in">${V.company(H, real(), oops(), mpage, now1())}</div></div>`;
  const CREDIT = () => (onMap ? '<p class="credit">Map from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> and <a href="https://overturemaps.org">Overture Maps</a></p>' : "");
  // Their zip code puts their real city behind the board, with a house on it for every job.
  const where = () => (editing === "zip" || !H.co?.zip ? `<form class="zip" data-zip><input id="c-zip" value="${esc(H.co?.zip || "")}" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="Your zip code" aria-label="Your zip code" autocomplete="postal-code" required><button>Show my city</button></form>` : `<p class="lead">${town ? `${esc(town.city)}, ${esc(town.state)}` : esc(H.co.zip)}</p>`);
  const fold = (id, title, inside, side = "", force = false) => `<details class="fold" data-fold="${id}" ${open.has(id) || force ? "open" : ""} ${force ? "data-force" : ""}><summary><span>${title}</span>${side ? `<em>${side}</em>` : ""}</summary><div>${inside}</div></details>`;
  const access = () => `<section class="sect"><h2>EDIFY only</h2><p class="mute">${H.open ? `On for ${esc(H.company || "this client")}${H.desk.until ? " through " + nice(H.desk.until) : ""}, ${H.desk.plan === "monthly" ? "paid monthly" : "part of the 30 days"}.` : `Off for ${esc(H.company || "this client")}. They see nothing until you turn it on.`} ${H.use ? `${H.use.runs} of ${H.use.of} reads used this month.` : ""}</p>
      <div class="acts"><button data-do="access" data-v="program">Turn on for 30 days</button><button data-do="access" data-v="monthly">Turn on monthly</button>${H.open ? '<button class="text" data-do="access" data-v="off">Turn off</button>' : ""}</div></section>`;

  // ---------- the welcome: the first time anyone sits down. The house behind it goes up as they answer (street.js). ----------
  let boot = null, first = 0, solo = false; // which step, or null once they're in. first: where Back stops. solo: changing one answer from Your way.
  const Q = (id) => R.questions.find((x) => x.id === id), layout = () => (Q("style").pick === 2 ? "crew" : "room");
  const said = (look) => (Array.isArray(look) ? `<span class="look">${look.map((x, i) => (i && !/^(Drywall|Tear-out)$/.test(x) ? `<i>${esc(x)}</i>` : `<em>${esc(x)}</em>`)).join("")}</span>` : `<span class="look">${esc(look)}</span>`);
  const math = (goal, size, close) => { const p = pace(goal, size, close); return p ? `That's ${plural(p.sign, "signed job")} a month at ${usd(size)} each.${p.send ? ` You'd send about ${p.send} to get there.` : ""}` : ""; };
  function welcome() {
    const s = STEPS[boot], c = H.co, K = known(real(), c), back = solo ? '<button type="button" class="text" data-do="bootout">Never mind</button>' : boot > first ? '<button type="button" class="text" data-do="bootback">Back</button>' : first ? '<button type="button" class="text" data-do="bootskip">Not now</button>' : "", hi = c.first ? `, ${esc(c.first)}` : "", n = ASK.findIndex(([id]) => id === s) + 1, when = solo ? "" : `${n} of ${ASK.length}`;
    const page = (when, title, lead, inside, go) => `<form class="boot" data-boot>${when ? `<p class="when">${when}</p>` : ""}<h1>${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}${inside}${go ? `<div class="acts"><button class="go big">${solo ? "Save it" : go}</button>${back}</div>` : ""}</form>`;
    const num = (id, label, v, hint, unit = "") => `<label>${label}<input id="c-${id}" inputmode="decimal" value="${esc(v)}" placeholder="${hint}">${unit}</label>`;
    const body = {
      open: () => page("", "Pull up a chair.", "You take care of the people. I'll take the desk work. Give me two minutes so I know who I'm working for.", `<div class="acts"><button class="go big">Turn the lights on</button><button type="button" class="text" data-do="bootskip">Skip this for now</button></div>`),
      meet: () => page("", "Who am I working with?", "", `<div class="form"><label>Your first name<input id="c-first" value="${esc(c.first)}" autocomplete="given-name" maxlength="40"></label><label>Your company<input id="c-name" value="${esc(c.name)}" autocomplete="organization" maxlength="80"></label></div>`, "That's me"),
      look: () => page(c.first ? `Good to meet you${hi}.` : "", "Make it look like yours.", "It goes on every PDF you send. Your sign goes up in front of every house you win, too.", company("welcome"), "Looks good"),
      mix: () => page(first ? "I threw out the old questions. These five change how I work." : when, "What kind of work do you do?", "Pick every one you do a lot of. I'll ask you less on those, and look harder when something different comes in.", `<div class="opts picks">${MIX.map((t, i) => `<button type="button" data-key="${i + 1}" data-do="bootmix" data-v="${t}" aria-pressed="${K.mix.includes(t)}">${t}</button>`).join("")}</div>`, "That's us"),
      numbers: () => page(when, "Where are you starting from?", "Ballpark it off your 20 best jobs. After five jobs in here, I'll use the real numbers.", `<div class="form"><label>Average job<input id="c-size" inputmode="decimal" value="${c.size ? (+c.size).toLocaleString("en-US") : ""}" placeholder="$"></label><div class="row">${num("close", "Out of 10 you send, how many sign?", c.close, "0 to 10")}${num("hours", "Hours of work in each one", c.hours, "On site and writing")}</div></div>`, "That's about right"),
      goal: () => page(`That's how I'll write it${hi}.`, "What are we shooting for?", "I'll keep score so you don't have to.", `<div class="form"><div class="row"><label>Signed work each month<input id="c-goal" inputmode="decimal" value="${c.goal ? (+c.goal).toLocaleString("en-US") : ""}" placeholder="$"></label><label>Margin you want, before overhead<span class="pc"><input id="c-target" inputmode="decimal" value="${c.target}"></span></label></div></div><p class="lead" id="pace" aria-live="polite">${math(+c.goal, K.size?.v, K.close?.v)}</p>`, "Let's go get it"),
      city: () => page("Last one.", "Where's home?", "Every job you walk goes up on your own map.", `<div class="form"><label>Your zip code<input id="c-zip" value="${esc(c.zip)}" inputmode="numeric" maxlength="5" autocomplete="postal-code"></label></div>`, "Show me my city"),
      ready: () => page(`The lights are on${hi}.`, onMap && town ? `${esc(town.city)}, ${esc(town.state)}` : "You're all set.", real().length ? "Your jobs are right where you left them." : "Every job you walk puts a house on this map. Let's go get the first one.", `<div class="acts"><button type="button" class="go big" data-do="bootjob">Walk my ${real().length ? "next" : "first"} job</button><button type="button" class="text" data-do="bootdone">Go to the Job Board</button></div>${CREDIT()}`),
    }[s] || (() => { const q = Q(s); return page(when, esc(q.q), "", `<div class="opts tall ${s}">${q.a.map(({ t, look }, i) => `<button type="button" data-key="${i + 1}" data-do="bootpick" data-i="${i}" ${q.pick === i ? 'aria-pressed="true"' : ""}><span><b>${esc(t)}</b>${said(look)}</span></button>`).join("")}</div><div class="acts">${solo ? "" : `<button type="button" class="text" data-do="bootnext">${q.done ? "Keep what I said" : "Skip it"}</button>`}${back}</div>`); });
    return `<div class="body"><div class="in">${oops()}${body()}</div></div>`;
  }
  function step(n) {
    if (solo) { boot = null; solo = false; error = ""; return draw(true); }
    if (first && STEPS[n] === "city" && H.co.zip) n++; // they told us where home is the first time
    boot = Math.max(first, Math.min(STEPS.length - 1, n)); error = ""; draw(true); if (matchMedia("(pointer:fine)").matches) app.querySelector(".boot input:not([type=file]):not([type=color])")?.focus({ preventScroll: true });
  }
  // What each step does when they move on. Everything is saved as they go.
  const BOOT = {
    async meet() { H.co = await io.company({ first: $("#c-first").value, name: $("#c-name").value }); },
    async look() { H.co = await io.company({ phone: $("#c-phone").value, line: $("#c-line").value, color: $("#c-color").value }); },
    async mix() { H.co = await io.company({ mix: [...app.querySelectorAll(".picks [aria-pressed=true]")].map((b) => b.dataset.v) }); },
    async numbers() { const v = $("#c-close").value.trim(); if (v && !(+v >= 0 && +v <= 10)) { toast("Out of 10, so 0 to 10."); return false; } H.co = await io.company({ size: $("#c-size").value, close: v, hours: $("#c-hours").value, met: true }); },
    async goal() { H.co = await io.company({ goal: $("#c-goal").value, target: $("#c-target").value }); },
    async city() {
      const zip = $("#c-zip").value.trim(), b = app.querySelector(".boot .go"); if (!/^\d{5}$/.test(zip)) { toast("That needs five numbers."); return false; }
      b.textContent = "Finding it"; b.disabled = true; const at = await map.home(zip).catch(() => undefined);
      if (at === null) { b.textContent = "Show me my city"; b.disabled = false; toast("I can't find that zip code."); return false; }
      H.co = await io.company({ zip, welcomed: true, met: true }); await locate().catch(() => {});
    },
  };
  const onward = async () => { const now = boot; if ((await BOOT[STEPS[now]]?.()) !== false && boot === now) step(now + 1); };
  const bootScene = () => { const s = STEPS[boot], n = ASK.findIndex(([id]) => id === s), rooms = ASK.map(([, r]) => r).filter(Boolean), i = STEPS.indexOf(s), done = i >= STEPS.indexOf("goal"); return { jobs: [{ id: "porch", rooms, state: done ? "signed" : "new" }], focus: "porch", open: !done, marks: n < 0 ? {} : Object.fromEntries(rooms.map((r, k) => [r, k < n ? "done" : k === n ? "now" : ""])), city: s === "ready" && onMap, slow: 5, boot: { dark: s === "open", walls: i > 1, sign: i > 0, cam: s === "open" ? "table" : s === "meet" || s === "look" ? "sign" : "" } }; };
  const brandOf = (c) => ({ name: c.name, logo: c.logo, phone: c.phone, color: c.color, ink: inkOf(c.color) === c.color ? "#fff" : "#10161B" });

  // ---------- your way: the paper, the shares, and how they write ----------
  const letter = (c) => `<div class="lh" style="--co:${c.color};--ci:${inkOf(c.color)}"><div class="id">${c.logo ? `<img src="${c.logo}" alt="${esc(c.name || "Your logo")}">` : `<b>${esc(c.name || "Your company")}</b>`}</div><p>${[c.logo && c.name, c.phone, c.line].filter(Boolean).map(esc).join("<br>")}</p></div>`;
  const company = (at) => { const c = H.co, first = at === "welcome"; return `<div class="form"><div class="paper mini" id="mini">${letter(c)}</div>
        <div class="acts"><button type="button" data-do="picklogo">${c.logo ? "Change the logo" : "Add your logo"}</button><input type="file" id="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>${c.logo ? '<button type="button" class="text" data-do="nologo">Remove it</button>' : ""}<label class="sw2"><input type="color" id="c-color" data-co="color" value="${esc(c.color)}"><span>Your color</span></label></div>
        ${first ? "" : `<div class="row"><label>Your first name<input id="c-first" data-co="first" value="${esc(c.first)}" autocomplete="given-name"></label><label>Company name<input id="c-name" data-co="name" value="${esc(c.name)}" autocomplete="organization"></label></div>`}
        <div class="row"><label>Phone<input id="c-phone" data-co="phone" value="${esc(c.phone)}" inputmode="tel" autocomplete="tel"></label><label>License or website<input id="c-line" data-co="line" value="${esc(c.line)}"></label></div>${first ? "" : `<label>Signed work you want each month<input id="c-goal" data-co="goal" inputmode="decimal" value="${c.goal ? (+c.goal).toLocaleString("en-US") : ""}" placeholder="$"></label>`}</div>`; };
  const shares = () => { const c = H.co, pc = (k, v, label) => `<label>${label}<span class="pc"><input inputmode="decimal" data-co="${k}" id="c-${k.replace(/\W/g, "")}" value="${v}"></span></label>`;
    return `<p class="lead">The share of each trade's labor you keep. The rest is the most you pay the trade. Insulation, cleaning and general are guesses until you set them.</p><div class="form pcs">${Object.keys(KEEP).map((t) => pc("keep." + t, c.keep[t], t)).join("")}${pc("material", c.material, "Material")}${pc("op", c.op, "Overhead and profit")}${pc("sub", c.sub, "Markup on a sub")}${pc("target", c.target, "Margin you want on a job, before overhead")}${pc("least", c.least, "Lowest margin you'll take")}</div>`; };
  const teach = () => { const done = H.jobs.filter((j) => j.blind), n = done.reduce((a, j) => a + j.blind.got, 0), of = done.reduce((a, j) => a + j.blind.of, 0), kept = new Set(R.examples.map((e) => e.job || e.id)), gone = R.examples.filter((e) => !done.some((j) => j.id === e.job));
    return `${of ? `<p class="score"><b>${n} of ${of}</b> of your lines, first try, across ${plural(done.length, "job")}.</p>` : `<p class="lead">On a new job walk, paste the scope you wrote for it too. I'll write mine without looking, then learn from what I missed.</p>`}
        ${done.length || gone.length ? `<ul class="list">${done.map((j) => `<li class="split"><a href="#job-${j.id}">${esc(j.name || "No name yet")}</a><span>${j.blind.got} of ${j.blind.of}</span>${kept.has(j.id) ? `<button class="text" data-do="unteach" data-id="${j.id}">Forget it</button>` : ""}</li>`).join("")}${gone.map((e) => `<li class="split"><span>${esc(e.name || "A job that's gone")}</span><button class="text" data-do="unteach" data-id="${e.id}">Forget it</button></li>`).join("")}</ul><p class="mute">I keep your last seven scopes to learn from, without the name or address.</p>` : ""}`; };
  const rules = () => Object.entries(KIND).map(([k, t]) => `<h3 class="kind">${t}</h3><ul class="know">${R.rules.filter((x) => x.kind === k).map((x) => `<li class="own">${editing === x.id ? `<textarea rows="2" id="f-rule" aria-label="Change this">${esc(x.text)}</textarea><div class="acts"><button class="go" data-do="saverule" data-id="${x.id}">Save</button><button class="text" data-do="droprule" data-id="${x.id}">Forget it</button></div>` : `<span>${esc(x.text)}</span><button class="text" data-do="editrule" data-id="${x.id}">Change</button>`}</li>`).join("")}${R.base.filter((b) => b.kind === k).map((b) => `<li class="${b.off ? "off" : ""}"><span>${esc(b.text)}</span><button class="text" data-do="off" data-id="${b.id}" data-v="${b.off ? "" : 1}">${b.off ? "Use it again" : "Not me"}</button></li>`).join("")}</ul>${adding === "k-" + k ? `<div class="form addrule"><textarea rows="2" id="f-rule" aria-label="Something I should always do" placeholder="Something you always do"></textarea><div class="acts"><button class="go" data-do="addrule" data-k="${k}">Save it</button></div></div>` : `<button class="text" data-do="add" data-v="k-${k}">Add one</button>`}`).join("");
  // Their macros: the name in their estimating software, and what they say on a job that needs it.
  const macroBox = () => `<p class="lead">${R.macros?.length ? "When I hear these on a job walk, I'll tell you which macro to run." : "Add your macros and what you say when a job needs one. When I hear it on a job walk, I'll tell you which macro to run."}</p>
      <ul class="know">${(R.macros || []).map((m) => `<li class="own">${editing === m.id ? `<textarea rows="3" id="f-macro" aria-label="Change this macro">${esc(macroLine(m))}</textarea><div class="acts"><button class="go" data-do="savemacro" data-id="${m.id}">Save</button><button class="text" data-do="dropmacro" data-id="${m.id}">Remove it</button></div>` : `<span><b>${esc(m.name)}</b><small>${esc(m.cues.join(", "))}</small>${m.covers?.length ? `<small class="puts">Puts in ${esc(m.covers.join(", "))}</small>` : ""}</span><button class="text" data-do="editmacro" data-id="${m.id}" aria-label="Change ${esc(m.name)}">Change</button>`}</li>`).join("")}</ul>
      ${adding === "macros" || !R.macros?.length ? `<div class="form addrule"><label>One macro to a line. The name, a colon, then what you say. After a | you can add what it puts in.<textarea rows="5" id="f-macros" placeholder="Flood cut: flood cut, cut it two feet up | drywall, insulation, texture&#10;Popcorn ceiling: popcorn, scrape the ceiling"></textarea></label><div class="acts"><button class="go" data-do="addmacros">Add them</button></div></div>` : '<button class="text" data-do="add" data-v="macros">Add more</button>'}`;
  // The macros this job calls for, over the list. Run these, then check off what they put in.
  const macs = () => macrosFor(J, R.macros || []);
  function macroCard() {
    if (!R.macros?.length) return ""; const all = macs(), on = all.filter((m) => m.mark !== "no"), left = on.filter((m) => !m.mark), rest = R.macros.filter((m) => !on.some((x) => x.id === m.id));
    const row = (m) => `<li class="${m.mark ? "done" : ""}"><div><b>${esc(m.name)}</b>${m.rooms.length ? `<span>${esc(m.rooms.join(", "))}</span>` : ""}${m.mark || !m.quote ? "" : `<p class="heard">${esc(m.quote)}</p>`}</div><div class="macts">${m.mark ? `<button class="text" data-do="macro" data-id="${m.id}" data-v="">Undo</button>` : `<button data-do="macro" data-id="${m.id}" data-v="in">I ran it</button><button class="text" data-do="copymacro" data-id="${m.id}">Copy name</button><button class="text" data-do="macro" data-id="${m.id}" data-v="no">Not this job</button>`}</div></li>`;
    return `<section class="macs"><h2>${left.length ? `Run ${left.length === 1 ? "this macro" : `these ${left.length} macros`} first` : on.length ? "Macros are in" : "I didn't hear any of your macros"}</h2>${left.length ? '<p class="mute">Then check off what they put in as you go down the list.</p>' : ""}${on.length ? `<ul>${on.map(row).join("")}</ul>` : ""}${!rest.length ? "" : adding === "cue" ? `<div class="form cue"><div class="row"><label>Which one?<select id="q-id">${rest.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select></label><label>What did you say for it?<input id="q-say" maxlength="60" placeholder="cut it two feet up" autocomplete="off"></label></div><div class="acts"><button class="go" data-do="addcue">Add it</button><button class="text" data-do="stopedit">Never mind</button></div></div>` : '<button class="text" data-do="add" data-v="cue">You missed one</button>'}</section>`;
  }
  // Something it noticed. Nothing is used until they say yes. Some of it comes from reading their fixes, some from counting their answers.
  const count = () => (R?.proposed.length || 0) + (H?.jobs ? notices(H.jobs, R).length : 0);
  const noticed = (p) => `<section class="deck"><p class="when">Is this how you do it?</p><textarea rows="2" class="qh" data-prop="${p.id || p.key}" aria-label="What I noticed">${esc(p.text)}</textarea><p class="lead">${esc(p.why)}${p.was ? ` Right now I go by this: \u201c${esc(p.was)}\u201d` : ""}</p><div class="opts">${p.key ? `<button class="go" data-key="1" data-do="notice" data-id="${p.key}" data-v="1">Yes, every job</button><button data-key="2" data-do="notice" data-id="${p.key}">No, keep asking</button>` : `<button class="go" data-key="1" data-do="keep" data-id="${p.id}">${p.was ? "Yes, change it" : "Yes, every job"}</button><button data-key="2" data-do="pass" data-id="${p.id}">Just that once</button>`}</div></section>`;
  // Who it thinks they are, one line each, and where that came from. Anything wrong is one tap from right.
  function portrait() {
    const c = H.co, K = known(real(), c), ans = (id) => { const q = Q(id); return q.pick >= 0 ? q.a[q.pick].t : ""; };
    const row = (id, label, value, from = "") => `<div><dt>${label}</dt><dd>${value ? `<b>${value}</b>${from ? ` <span>${from}</span>` : ""}` : ""}<button class="text" data-do="bootone" data-v="${id}" aria-label="${value ? "Change" : "Answer"}: ${label}">${value ? "Change" : "Tell me"}</button></dd></div>`;
    const nums = [K.size && `${usd(K.size.v)} a job`, K.close && `${Math.round(K.close.v * 10) / 10} of 10 sign`, K.hours && `${hrs(K.hours.v)} hr each`].filter(Boolean).join(", "), live = [K.size, K.close, K.hours].filter((x) => x?.jobs);
    const told = [K.mix.length, ans("reader"), ans("style"), ans("talk"), nums].filter(Boolean).length; return fold("told", "What you told me", `<dl class="stats who-am">${row("mix", "Your work", K.mix.join(", "), K.mixJobs ? `from ${K.mixJobs} jobs` : "")}${row("reader", "First to read it", ans("reader"))}${row("style", "Laid out", ans("style"))}${row("talk", "You sound", ans("talk"))}${row("numbers", "Your numbers", nums, nums ? (live.length ? `real, from ${Math.max(...live.map((x) => x.jobs))} jobs` : "your ballpark") : "")}</dl>`, told < 5 ? `${told} of 5` : "");
  }
  const picked = () => { const xs = R.rules.filter((x) => !["You answered", "You told me"].includes(x.from)).slice(-4).reverse(); return xs.length ? `<section class="sect"><h2>Picked up from your jobs</h2><ul class="list">${xs.map((x) => `<li class="split"><span>${esc(x.text)}<small class="mono">${esc([x.from, x.at && nice(x.at)].filter(Boolean).join(", "))}</small></span><button class="text" data-do="droprule" data-id="${x.id}">Forget it</button></li>`).join("")}</ul></section>` : ""; };
  const planBox = () => { const p = H.plan, on = (v) => new Date(v).toLocaleDateString("en-US", { month: "long", day: "numeric" }); return `<p class="lead">${p.status === "past_due" ? `Your card didn't go through. Second Chair stays on through ${nice(H.desk.until)} while you fix it.` : p.ending ? `Canceled. It stays on through ${on(p.endsAt || p.paidThrough)}, and you won't be charged again.` : `${usd(monthly())} a month for ${plural(H.seats.of, "seat")}.${p.paidThrough ? ` The next charge is ${on(p.paidThrough)}.` : ""}`}</p><div class="acts"><button ${p.status === "past_due" ? 'class="go"' : ""} data-do="billing">${p.status === "past_due" ? "Update my card" : "Change card, get receipts or cancel"}</button></div>`; };
  // Their people: one seat each, their own sign-in. Taking someone off signs them out everywhere, right then.
  const monthly = (n = H.seats.of) => H.seats.base + Math.max(0, n - H.seats.included) * H.seats.each;
  const lastIn = (p) => { if (!p.seen) return p.ready ? "Signed out" : "Hasn't signed in yet"; const m = (Date.now() - Date.parse(p.seen)) / 6e4; return m < 15 ? "On now" : m < 1440 && new Date(p.seen).getDate() === new Date().getDate() ? "In today" : "Last in " + nice(p.seen); };
  const people = () => { const s = H.seats, used = s.people.length, full = used >= s.of, next = s.of + 1;
    return `<p class="lead">${used} of ${plural(s.of, "seat")} used. Everyone works off the same jobs at the same time, each on their own sign-in. They never see your company totals.</p>
      <ul class="list team">${s.people.map((p) => `<li class="split"><span>${esc(p.email)}<small>${p.owner ? "Owner. " : ""}${p.seat ? lastIn(p) : "No seat left for them"}</small></span>${p.owner ? "" : `<button class="text" data-do="unseat" data-v="${esc(p.email)}">Remove</button>`}</li>`).join("")}</ul>
      ${full ? (s.paid && s.of < s.most ? `<div class="acts"><button data-do="seats" data-v="${next}">Add a seat for ${usd(s.each)} a month</button></div>` : '<p class="mute">Message EDIFY if you need more seats.</p>') : `<form class="form" data-seat><label>Their email<input id="p-seat" type="email" autocomplete="off" placeholder="name@yourcompany.com"></label><div class="acts"><button class="go">Send them their sign-in</button>${s.paid && s.of > s.included && s.of > s.given ? `<button type="button" class="text" data-do="seats" data-v="${s.of - 1}">Drop a seat</button>` : ""}</div></form>`}`; };
  function setup() {
    const p = R.proposed[0] || notices(H.jobs, R)[0], f = [...H.jobs].map(fit).find(Boolean);
    return `<div class="body"><div class="in"><div class="head"><div><h1>Your way</h1><p class="lead">${f ? `Last job, you left ${f.right} of ${f.of} lines alone. ` : ""}Every job you send and every line you fix, I get closer to how you do it.</p></div></div>${oops()}
      ${p ? noticed(p) : ""}${picked()}
      <div class="folds">${portrait()}${fold("paper", "Your name and logo", company())}${H.co?.zip ? fold("town", "Your city", `<form class="zip" data-zip><input id="c-zip" value="${esc(H.co.zip)}" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" aria-label="Your zip code" autocomplete="postal-code" required><button>Move the map</button></form>`, town ? esc(town.city) : esc(H.co.zip)) : ""}${fold("shares", "What you keep from each trade", shares())}${fold("macros", "Your macros", macroBox(), R.macros?.length ? String(R.macros.length) : "")}${fold("teach", "Scopes you've taught me with", teach())}${fold("rules", R.base.length ? "Everything I go by" : "Your rules", rules())}${H.seats && !H.admin ? fold("team", "Your team", people()) : ""}${H.plan?.mine ? fold("plan", "Your plan", planBox()) : ""}</div><button class="text" data-do="bootagain">Run through the welcome again</button></div></div>`;
  }

  // ---------- a job ----------
  const thinking = (k) => `<div class="think"><h2 id="think">${THINK[k][Math.min(THINK[k].length - 1, Math.floor(tick / 7))]}…</h2><p class="mute">${io.stay ? "Takes a few minutes. Keep this page open." : "Takes a minute or two. Go grab a coffee, it'll be here."}</p></div>`;
  const checks = (list, text) => { const l = live(list, text); return l.length ? `<ul class="chk">${l.map((c) => `<li class="${c.level}"><b>${c.level === "stop" ? "Change this before you use it" : "Double-check"}</b>${esc(c.why)}${c.text ? ` <em>${esc(c.text)}</em>` : ""}</li>`).join("")}</ul>` : ""; };
  // A stop stays until the words that caused it are gone.
  const flat = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const live = (list, text) => (list || []).filter((c) => c.level !== "stop" || flat(text).includes(flat(c.text)));

  // Last name, first name, address. Typed here, kept on the job, taken out of anything that gets read.
  const reach = (p, o) => `<label>Phone<input id="${p}-phone" type="tel" value="${esc(o.phone || "")}" maxlength="40" autocomplete="off"></label><label>Email<input id="${p}-email" type="email" value="${esc(o.email || "")}" maxlength="120" autocomplete="off"></label>`;
  const who = (p, o) => `<div class="owner"><label>Last name<input id="${p}-last" value="${esc(o.last || "")}" autocomplete="off"></label><label>First name<input id="${p}-first" value="${esc(o.first || "")}" autocomplete="off"></label><label class="ad">Address<input id="${p}-address" value="${esc(o.address || "")}" placeholder="Street, city, state, zip" autocomplete="off"></label>${reach(p, o)}</div>`;
  const whoIs = (p) => ({ last: $(`#${p}-last`).value, first: $(`#${p}-first`).value, address: $(`#${p}-address`).value, phone: $(`#${p}-phone`).value.trim(), email: $(`#${p}-email`).value.trim() });
  function intake() {
    const d = J.transcript ? J : { ...J, ...draftOf(J.id) };
    if (d.mine) open.add("mine");
    const at = d.owner || whoFrom(d.who);
    return `<div class="form intake"><label>Homeowner<input id="f-who" value="${esc(whoLine({ ...at, address: "" }))}" placeholder="Pat Nguyen" autocomplete="off" maxlength="240"></label>
        <label>Address<input id="f-address" value="${esc(at.address || "")}" placeholder="208 Practice Rd, Saint Paul, MN 55104" autocomplete="off" maxlength="160"></label>
        <label>The job walk<textarea id="f-transcript" rows="9" placeholder="Paste it, drop the file here, or tell it like you'd tell me.">${esc(d.transcript)}</textarea></label>
        <div class="acts">${(mic = mic || io.mic?.()) ? '<button data-do="mic" id="mic">Talk it in</button>' : ""}<button class="text" data-do="file">Pick a file</button><input type="file" id="file" accept=".txt,.md,.vtt,.srt,text/plain" hidden></div>
        <label class="tick"><input type="checkbox" id="f-consent" ${d.consent ? "checked" : ""}><span>Everyone there said yes to the note taker, or I didn't run one.</span></label>
        <div class="acts"><button class="go big" data-do="listen">Build the scope</button></div>
        <div class="folds">${fold("gotit", "Already have the final scope?", `<p class="lead">Skip the job walk. Pick the Final Draft and the Internal TAM together. The Final Draft is the scope. The TAM has the real labor and material.</p>${dropScope()}`)}${fold("mine", "Already wrote this one?", `<div class="form"><label>The scope you wrote<textarea id="f-mine" rows="8" placeholder="In your own words, one line each. Never paste Xactimate pages.">${esc(d.mine)}</textarea></label><p class="mute">I'll write mine without looking at yours, then show you what I missed.</p></div>`)}
        ${fold("walkmore", "Add details", `<div class="form"><div class="row">${reach("f", d.owner || {})}</div><label>What you saw but didn't say<textarea id="f-notes" rows="2">${esc(d.notes)}</textarea></label><div class="row"><label>When you walked it<input type="datetime-local" id="f-walkedAt" value="${esc((d.walkedAt || nowLocal()).slice(0, 16))}"></label><label>Estimator<input id="f-estimator" value="${esc(d.estimator || H.last || (H.me && !H.seats ? "" : H.co?.first) || "")}" placeholder="First name" autocomplete="off"></label></div><p class="mute">Their name, address, phone and email stay out of what the AI reads. <button class="text in-line" data-do="peek">See what it reads</button></p><div id="peek" class="pre" hidden></div></div>`)}</div></div>`;
  }
  // A whole "name, address" pasted into the first box still works. The address moves over to its own.
  const ownerIn = () => { const o = whoFrom($("#f-who").value); return { ...o, address: $("#f-address").value.trim() || o.address, phone: $("#f-phone").value.trim(), email: $("#f-email").value.trim() }; };

  // The few things nobody said out loud, one at a time. The last answer starts the list and the handoff.
  function questions() {
    const miss = J.scope.missing, up = calls(J), at = up[0], need = J.scope.unknown || [];
    if (!at) return `<section class="deck"><h2>${J.scope.lines.length ? "Your scope isn't built yet" : "I didn't hear any work on this one"}</h2><p class="lead">${J.scope.lines.length ? "Your answers are saved." : "Tell it room by room and we'll run it again."}</p><div class="opts">${J.scope.lines.length ? '<button class="go" data-do="agree">Build it</button>' : '<button class="go" data-do="redo">Add to the job walk</button>'}</div></section>`;
    return `<section class="deck ${fresh ? "next" : ""}"><p class="when">${miss.length - up.length + 1} of ${miss.length}. Don't leave this on the table</p><h2>${esc(at.work)}</h2><p class="lead">${esc(at.room || W)}. ${esc(at.why)}</p>${isRare(J, known(real(), H.co)) && up.length === miss.length ? `<p class="mute">You don't see much ${esc(String(J.people?.lossType).toLowerCase().replace("other", "of this"))} work, so I looked harder.</p>` : ""}${heard(at)}${at.twice ? `<p class="twice"><b>Heads up</b> ${esc(at.twice)}</p>` : ""}<div class="opts"><button data-key="1" class="go" data-do="mark" data-id="${at.id}" data-v="caught">Bake it in</button><button data-key="2" data-do="mark" data-id="${at.id}" data-v="in">Already had it</button><button data-key="3" data-do="mark" data-id="${at.id}" data-v="no">Don't need it</button>${up.length > 1 ? `<button class="text" data-do="markall">Bake in all ${up.length}</button>` : ""}</div></section>
      ${need.length ? fold("need", `Still need to get ${plural(need.length, "thing")}`, `<ul class="list">${need.map((u) => `<li><b>${esc(u.what)}</b><p>${esc(u.how)}</p></li>`).join("")}</ul>`) : ""}<button class="text" data-do="tab" data-v="walk">Their story and your notes</button>`;
  }

  // ---------- the job file: every deliverable, one tap each ----------
  function fileTab() {
    const on = liveRows(), inn = on.filter((x) => x.mark === "in").length, blank = on.filter((x) => x.qty === "").length, b = budget(J, H.co), need = J.sentAt ? [] : J.scope?.unknown || [], p = priceOf(J);
    const row = (k, line, pdf) => `<li><button class="open" data-do="tab" data-v="${k}"><b>${TITLE[k]}</b><span>${line}</span></button>${pdf ? `<button class="text" data-do="pdf" data-v="${k}" aria-label="${TITLE[k]} as a PDF">PDF</button>` : ""}</li>`;
    const quiet = needs([J]).find((x) => x.kind === "call"), sent = J.sentAt, st = J.outcome;
    const rowsOf = { estimate: () => row("estimate", blank ? `${blank} ${blank === 1 ? "needs" : "need"} a size` : inn && inn === on.length ? "All in" : inn ? `${inn} of ${on.length} in` : plural(on.length, "item"), on.length), check: () => row("check", J.numbers?.usedQC ? ["Done", added().length && `${added().length} added`].filter(Boolean).join(", ") : "Not run yet"), budget: () => row("budget", b.set ? `Up to ${usd(b.cost)}` : "", b.set), costs: () => row("costs", spentLine()), final: () => row("final", J.final ? usd(J.final.got) : "Drop the PDF in", J.final), later: () => { const X = extrasOf(J); return row("later", X.open ? `${usd((J.extras || []).filter((x) => x.price > 0 && !["yes", "no"].includes(x.state)).reduce((a, x) => a + x.price, 0))} to bill` : X.count ? `${usd(X.price)} approved` : ""); }, paid: () => row("paid", owed(J).due > 0.5 ? `${usd(owed(J).due)} owed` : +J.price > 0 ? "Paid in full" : ""), handoff: () => row("handoff", J.handoff ? "" : "Not written yet", J.handoff), walk: () => row("walk", J.people?.promises.length ? plural(J.people.promises.length, "promise") : ""), compare: () => row("compare", J.compare ? `${J.compare.got.length} of ${J.compare.got.length + J.compare.missed.length}` : "Not compared yet") };
    // Two halves of a job: before the estimate goes out, and after. The half it's in stays out. The other one is one tap down.
    const early = [J.items && "estimate", J.items && "check", J.people && "walk", J.mine && "compare"].filter(Boolean), late = ["final", "budget", J.items && "handoff", st === "signed" && "costs", (sent || st || J.final) && "later", st === "signed" && "paid"].filter(Boolean), after = !!(sent || st || J.final);
    const files = (ks, small) => `<ul class="files ${small ? "small" : ""}">${ks.map((k) => rowsOf[k]()).join("")}</ul>`;
    const n = J.numbers || {}, clock = sent && !st && Date.now() - Date.parse(sent) < 3 * 864e5 && !said1.hush.has("time") ? (n.siteMin ? (n.writeMin ? "" : "writeMin") : "siteMin") : "";
    return `<div class="price"><label class="sr" for="f-price">Scope price</label><span>$</span><input id="f-price" inputmode="decimal" value="${p ? p.toLocaleString("en-US") : ""}" placeholder="Not priced"><p>${st === "signed" ? "Signed" : st === "lost" ? "Lost" : sent ? "Sent " + nice(sent) : ""}</p></div>
      ${quiet ? `<div class="squeak"><b>Quiet for ${plural(quiet.days, "workday")}.</b> ${quiet.about ? `Call and ask about this: ${esc(quiet.about.replace(/\.$/, ""))}.` : "Give them a call."} <button class="text" data-do="called" data-id="${J.id}">I called</button></div>` : ""}
      ${st === "lost" ? "" : V.card(bottom(J, H.co), J, H.co)}
      ${note?.id === J.id ? `<div class="form text-it"><label>A text for ${esc(J.owner?.first || J.people?.homeowner || "the homeowner")}<textarea id="t-body" rows="4">${esc(note.body)}</textarea></label>${checks(note.checks, note.body)}<div class="acts"><button class="go" data-do="copytext">Copy it</button><button class="text" data-do="notext">Never mind</button></div></div>` : ""}
      ${clock ? `<section class="ask"><h3>${clock === "siteMin" ? "How long were you on site?" : "And writing it up?"}</h3><div class="opts">${[[30, "30 min"], [60, "1 hour"], [90, "1½"], [120, "2"], [180, "3"], [240, "4"]].map(([m, t]) => `<button data-do="took" data-k="${clock}" data-v="${m}">${t}</button>`).join("")}<button class="text" data-do="hush" data-v="time">Skip</button></div></section>` : ""}
      <h2 class="half">${after ? "After the estimate" : "Before the estimate"}</h2>${files(after ? late : early)}
      <div class="acts">${sent ? (st ? "" : `<button class="go" data-do="outcome" data-v="signed">They signed</button><button class="text" data-do="outcome" data-v="lost">Lost it</button>${J.transcript && note?.id !== J.id ? '<button class="text" data-do="text">Write them a text</button>' : ""}`) : J.final ? '<button class="go" data-do="approved">It\'s approved, start the job</button><button class="text" data-do="sent">Still waiting on a yes</button>' : J.items && !J.numbers?.usedQC ? '<button class="go" data-do="tab" data-v="check">Check it before it goes</button><button class="text" data-do="sent">I sent it</button>' : '<button class="go" data-do="sent">I sent it</button>'}</div>
      <div class="folds">${(after ? early : late).length ? fold("rest", after ? "Before the estimate" : "After the estimate", files(after ? early : late, true)) : ""}${fold("sheet", "Price, time and type of job", '<div class="acts"><button data-do="sheet">Open it</button></div>')}${need.length ? fold("need", "Still need to get", `<ul class="list">${need.map((u) => `<li><b>${esc(u.what)}</b><p>${esc(u.how)}</p></li>`).join("")}</ul>`, String(need.length)) : ""}</div>`;
  }

  // ---------- the final scope: what got approved, read off their PDF and kept with the job ----------
  const dropScope = (again) => `<div class="acts"><button class="${again ? "" : "go"}" data-do="pickscope">${again ? "Drop in another PDF" : "Pick the PDFs"}</button><input type="file" id="scope" accept="application/pdf,.pdf" multiple hidden></div><p class="mute">Read right here on this computer. The PDFs aren't saved, and nothing in it goes to the AI.</p>`;
  function finalTab() {
    const F = J.final; if (dropped) return `<section class="ask"><h3>What's this one?</h3><p class="lead">${plural(dropped.lines.length, "line")}, ${usd(dropped.got)}.</p><div class="opts"><button class="go" data-key="1" data-do="usescope" data-v="new">A newer version of the whole scope</button><button data-key="2" data-do="usescope" data-v="own">The homeowner's change order</button><button class="text" data-do="usescope" data-v="">Never mind</button></div></section>`;
    if (!F) return `<div class="ans"><h2>Drop in the approved scope</h2><p class="lead">Pick the Final Draft and the Internal TAM together. The Final Draft is the scope. The TAM has the real labor and material, so the budget comes out right.</p></div>${dropScope()}`;
    const rooms = laid(F.lines.map((l, i) => ({ ...l, i })), "room"), one = F.lines.filter((l) => l.doc !== 2), own = F.lines.filter((l) => l.own), pick = pickText(one), c2 = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const asks = !F.asked && !own.length && payerOf(J) !== "homeowner", marks = `<form class="tell" data-own><input id="o-lines" value="${esc(pick)}" placeholder="Line numbers, like 120 on" aria-label="Which line numbers are the change order?" autocomplete="off"><button class="go">Mark them</button></form>`;
    const li = (l) => `<li><div class="split"><span>${esc(l.what)}<small>${esc([`Line ${l.n}`, `${l.qty.toLocaleString("en-US")} ${l.unit}`, l.own && "Change order"].filter(Boolean).join(", "))}</small>${l.note ? `<small>${esc(l.note)}</small>` : ""}</span><span class="amount"><b>${c2(l.total)}</b>${editing === "l" + l.i ? `<select data-ftrade="${l.i}" aria-label="Which trade">${Object.keys(KEEP).map((t) => `<option ${t === l.trade ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>` : `<button class="text" data-do="edit" data-id="l${l.i}">${esc(l.trade)}</button>`}</span></div></li>`;
    return `<div class="ans"><h2>${c2(F.got)} approved</h2><p class="lead">${plural(F.lines.length, "line")} in ${plural(rooms.length, "room")}. ${F.ok ? "I added up every line, and it matches the PDF." : `<span class="warm">${F.said ? `The PDF says ${c2(F.said)}, so I missed something.` : "I couldn't find the PDF's own total to check it against."}</span> Look it over before you trust the budget.`}${own.length ? ` ${plural(own.length, "line")} on the change order.` : ""}</p></div>
      ${asks ? `<section class="ask"><h3>Is any of this a change order?</h3><p class="lead">Give me the line numbers the homeowner pays for.</p>${marks}<div class="opts"><button data-do="noown">No, insurance pays for all of it</button></div></section>` : ""}
      <div class="acts"><button class="go" data-do="tab" data-v="budget">See the budget</button><button class="text" data-do="pdf" data-v="final">Scope for the PM, no prices</button></div>
      <div class="folds">${rooms.map(([r, xs]) => fold("f-" + r, esc(r), `<ul class="list owed">${xs.map(li).join("")}</ul>`, usd(xs.reduce((a, l) => a + l.total, 0)), xs.some((l) => editing === "l" + l.i))).join("")}</div>
      <div class="folds">${asks || !one.length || payerOf(J) === "homeowner" ? "" : fold("own", "Change order lines", `${marks}<p class="mute">Clear the box to take them all off.</p>`, own.length ? String(own.length) : "None")}${fold("newer", F.parts ? "Newer version or change order" : "Newer version, change order, or exact labor and material", `${F.parts ? "" : '<p class="lead">Lines don\'t say how much is labor and how much is material, so I split them the way you usually do. Drop in the Internal TAM report and I\'ll use the real split.</p>'}${dropScope(true)}<div class="acts"><button class="text" data-do="nofinal">Take this scope off the job</button></div>`)}</div>`;
  }
  // The PDF reader is big, so it only loads when somebody drops a PDF in.
  let reader = null;
  async function pagesOf(file) {
    reader ||= Promise.all([import("./pdfjs.min.js"), import("./pdfjs.worker.min.js")]).then(([lib, worker]) => { globalThis.pdfjsWorker = worker; return lib; }).catch((e) => { reader = null; throw new Error("The PDF reader didn't load. Check your connection and try again."); });
    const lib = await reader; let doc; try { doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0, isEvalSupported: false }).promise; } catch (e) { throw new Error(/password/i.test(e?.name + e?.message) ? "That PDF has a password on it. Save it without one and try again." : "I couldn't open that PDF. Save it again and try once more."); }
    const out = []; for (let i = 1; i <= Math.min(doc.numPages, 400); i++) { const t = await (await doc.getPage(i)).getTextContent(); out.push(t.items.filter((x) => x.str?.trim()).map((x) => ({ s: x.str, x: x.transform[4], y: x.transform[5], w: x.width }))); } doc.destroy?.(); return out;
  }
  async function takeScope(files) { try { await readIn(files); } catch (e) { $("#toast").classList.remove("on"); $("#toast").textContent = ""; throw e; } }
  async function readIn(files) {
    const id = J.id, got = { scopes: [], parts: null }; toast("Reading it", 60000);
    for (const f of files) { if (f.size > 4e7) throw new Error("That PDF is too big. Save just the estimate, without photos."); const pages = await pagesOf(f), r = readScope(pages); if (r?.type === "scope") got.scopes.push(r); else if (r?.type === "parts") got.parts = r.parts; else throw new Error(pages.some((p) => p.length) ? "I couldn't find estimate lines in that. Use the final draft, the one with a quantity and a total on every line." : "That PDF is a picture, so there are no words to read. Save it as a PDF from your estimating program."); }
    if (J?.id !== id) return; if (got.scopes.length > 1) throw new Error("One scope at a time. Drop the main one in first, then the change order.");
    if (got.scopes[0] && J.final) { dropped = { ...got.scopes[0], more: got.parts }; tab = "final"; toast(""); $("#toast").classList.remove("on"); return draw(true); }
    if (got.scopes[0]) return keepScope(got.scopes[0], got.parts);
    if (!J.final) throw new Error("That's the labor and material report. Drop the final draft in too, then I can put them together.");
    const w = withParts(J.final, got.parts); if (!w.n) throw new Error("Those lines don't match this scope. Is it for the same estimate?"); await keepScope({ ...J.final, lines: w.lines, parts: true }, null, `The real labor and material is on ${w.n} of ${J.final.lines.length} lines.`);
  }
  // Puts the scope on the job and works the budget out again. A sub's bid stays where they put it.
  async function keepScope(f, parts, say = "") {
    const w = parts ? withParts(f, parts) : null, final = w?.n ? { ...f, lines: w.lines, parts: true } : f, b = budgetFrom(final, splitOf(real())), had = J.budget?.rows || {}, rows = {};
    for (const t of Object.keys(had)) if (!b.rows[t]) rows[t] = had[t].sub && had[t].bid ? { ...had[t], labor: "", material: "", home: null } : null;
    for (const [t, r] of Object.entries(b.rows)) rows[t] = { ...r, sub: !!had[t]?.sub, bid: had[t]?.bid || "" };
    const fresh = f.price !== undefined, settled = extrasOf(J).count > 0 && J.price; // once extras are approved, the price already has a history
    if (J.id && !J.owner?.last && ($("#f-who")?.value.trim() || $("#f-address")?.value.trim())) await save({ owner: ownerIn() });
    await save({ final, budget: { rows, ...(fresh && f.rate > 0 ? { op: f.rate } : {}) }, ...(fresh && !settled ? { price: f.price, tax: f.tax } : {}), ...(fresh && f.deductible && !J.deductible ? { deductible: f.deductible } : {}), ...(fresh && f.held && !J.held ? { held: f.held } : {}) });
    dropped = null; editing = ""; tab = "final"; draw(true); toast(say || (final.ok ? (final.parts ? "It's on the job, and the budget has the real labor and material." : "It's on the job. Add the Internal TAM to get the real labor and material.") : "It's on the job, but the total is off. Look it over."), 5000);
  }
  const rescope = async (lines, more = {}) => { const y = scrollY, at = tab; await keepScope({ ...J.final, ...more, lines }, null, "Saved. The budget moved with it."); tab = at; draw(); scrollTo(0, y); };

  const spentLine = () => { const L = costing(J, H.co); return L.planned ? `${usd(L.spent.all || (L.done ? L.done.cost : 0))} of ${usd(L.planned)}` : L.spent.all ? usd(L.spent.all) : ""; };

  // ---------- yours and mine: the scope they wrote beside the one it wrote blind ----------
  function compareTab() {
    const c = J.compare, p = R?.proposed.find((x) => x.job === J.id), list = (t, xs) => (xs.length ? `<section class="sect"><h2>${t}</h2><ul class="list">${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : "");
    if (!c) return `<section class="deck"><h2>${J.mine ? "These two haven't been compared yet" : "Paste the scope you wrote"}</h2><div class="form"><label>The scope you wrote<textarea id="c-mine" rows="10" placeholder="In your own words, one line each. Never paste Xactimate pages.">${esc(J.mine)}</textarea></label></div><div class="opts"><button class="go" data-do="compare">Compare them</button></div></section>`;
    const of = c.got.length + c.missed.length;
    return `<h2 class="tally"><b>${c.got.length} of ${of}</b> of your lines</h2><p class="lead">I wrote mine without seeing yours. Things I asked you about count as mine.</p>
      ${p ? noticed(p) : ""}${list("What I missed", c.missed)}${list("What I had that you didn't", c.extra)}${c.got.length ? fold("got", "What we both had", `<ul class="list">${c.got.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`) : ""}`;
  }

  // ---------- the estimate: one list, worked top to bottom beside Xactimate ----------
  const from = (x) => { const s = scopeNow(J); return [...s.lines, ...s.missing].find((l) => l.id === x.line); };
  const rows = () => laid(itemsNow(J), layout()).flatMap(([, xs]) => xs), liveRows = () => rows().filter((x) => x.mark !== "no");
  const current = () => { const all = rows(), i = all.findIndex((x) => x.id === focus); return (i >= 0 && all[i]) || all.find((x) => !x.mark) || null; };
  const amount = (x) => (x.qty === "" ? "" : `<b>${x.qty.toLocaleString("en-US")}</b> ${esc(x.unit)}`);
  const itemForm = (x, rm) => `<div class="edit form"><label>The item<textarea rows="2" id="i-item">${esc(x.item || "")}</textarea></label><div class="row three"><label>Do what<select id="i-action">${ACTIONS.map((a) => `<option ${a === x.action ? "selected" : ""}>${a}</option>`).join("")}</select></label><label>How much<input id="i-qty" value="${esc(x.how || (x.qty ?? ""))}" placeholder="22 x 8"></label><label>Unit<select id="i-unit">${["", "SF", "LF", "SY", "EA", "HR"].map((u) => `<option ${u === (x.unit || "") ? "selected" : ""}>${u}</option>`).join("")}</select></label></div><div class="acts"><button class="go" data-do="saveitem" data-id="${x.id || ""}" data-room="${esc(rm)}">Save</button><button class="text" data-do="stopedit">Never mind</button></div></div>`;
  // The note that goes under an item. A fact nobody gave is asked for right there, and the note can't be copied without it.
  const noteText = (l) => [J.notesFor[l.id] ?? l.note, l.photo && `Photo: ${l.photo.replace(/\.$/, "")}.`].filter(Boolean).join(" ");
  const noteBox = (l, n) => { const gap = n.match(BLANK), t = noteText(l);
    return `<div class="under"><p><span>Note to put under it</span>${esc(t).replace(BLANK, "<mark>$1</mark>")}</p>${gap ? `<div class="measure wide"><input data-blank="${l.id}" maxlength="80" placeholder="${esc(gap[1])}" aria-label="Fill in: ${esc(gap[1])}" autocomplete="off"><button data-do="fillnote" data-id="${l.id}">Add it</button></div>` : `<button class="text" data-do="copynote" data-id="${l.id}">Copy the note</button>`}</div>${checks(l.checks, n)}`; };
  // The item being entered, on the page and in the floating window.
  const now = (x, small) => { const l = from(x) || {}, n = J.notesFor[l.id] ?? l.note, out = x.mark === "no", inn = x.mark === "in";
    return `<div class="now ${fresh ? "next" : ""}"><p class="when">${small || layout() === "crew" ? esc(x.room || W) + ". " : ""}${esc(x.action)}</p><h2>${esc(x.item)}</h2>
      ${x.qty !== "" ? `<p class="amt">${amount(x)}${x.how && x.how !== "as said" ? `<span>${esc(x.how)}</span>` : ""}</p>` : out ? "" : `<p class="nosay">${esc(x.get || "Get this size.")}</p><div class="measure"><input data-size placeholder="22 x 8" aria-label="Size of ${esc(x.item)}" autocomplete="off"><select data-unit aria-label="Unit">${["SF", "LF", "SY", "EA", "HR"].map((u) => `<option ${u === (x.unit || "SF") ? "selected" : ""}>${u}</option>`).join("")}</select><button data-do="size" data-id="${x.id}">Add it</button></div>`}
      ${small ? "" : heard(l)}${!small && !out && (l.unusual || l.photo || Q("reader").pick === 1) && n && rows().find((y) => y.line === x.line && y.mark !== "no")?.id === x.id ? noteBox(l, n) : ""}
      <div class="opts">${out ? `<button data-do="markitem" data-id="${x.id}" data-v="no">Put it back</button>` : inn ? `<button data-do="markitem" data-id="${x.id}" data-v="in">It isn't in yet</button>` : copied === x.id ? `<button class="go" data-key="1" data-do="nextitem" data-id="${x.id}">It's in. Next</button>` : `<button class="go" data-key="1" data-do="copyitem" data-id="${x.id}">Copy it</button>`}${small ? `<button data-do="later" data-id="${x.id}">Skip</button>` : out ? "" : `<button class="text" data-do="edit" data-id="${x.id}">Fix it</button><button class="text" data-do="markitem" data-id="${x.id}" data-v="no">Leave it out</button>`}</div></div>`; };
  function estimateTab() {
    const all = rows(), on = liveRows(), inn = on.filter((x) => x.mark === "in").length, cur = current(), blank = on.filter((x) => x.qty === "" && !x.mark).length, by = laid(all, layout()), crew = layout() === "crew";
    const row = (x) => { if (editing === x.id) return `<li>${itemForm(x, x.room)}</li>`; if (x.id === cur?.id) return `<li class="cur">${now(x)}</li>`;
      return `<li class="it ${x.mark ? "is-" + x.mark : ""}"><button data-do="pick" data-id="${x.id}"><span class="ck" aria-hidden="true"></span><span class="tx">${esc(x.item)}<small>${crew ? esc(x.room || W) + ". " : ""}${esc(x.action)}${J.marks[x.line] === "caught" ? '<i>Baked in</i>' : ""}</small></span><span class="sz">${x.mark === "no" ? "Left out" : amount(x) || (x.mark ? "" : '<i class="need">No size</i>')}</span></button></li>`; };
    const more = (r) => (adding === "i-" + r ? itemForm({ action: "Replace" }, r) : `<button class="text" data-do="add" data-v="i-${esc(r)}">Add an item</button>`);
    const finished = on.length && inn === on.length, sizeless = (r) => on.filter((x) => (x.room || W) === r && x.qty === "" && !x.mark), full = { l: 10, w: 11, h: 8 }, at = cur?.room || W, can = cur && at !== W ? Object.keys(fillRoom(sizeless(at).map(withSaid), full)).length : 0;
    const ask = can > 1 ? `<form class="ask" data-room="${esc(at)}"><h3>How big is the ${esc(at.toLowerCase())}?</h3><div class="tell"><input id="r-size" placeholder="14 x 12, 8 foot ceiling" aria-label="Size of the ${esc(at.toLowerCase())}" autocomplete="off"><button class="go" aria-label="Fill in ${can} sizes">Fill in ${can}</button></div></form>` : "";
    const open1 = (r, xs) => xs.some((x) => x.id === cur?.id) || adding === "i-" + r || xs.some((x) => x.id === editing), side = (xs) => { const a = xs.filter((x) => x.mark !== "no"), d = a.filter((x) => x.mark === "in").length; return a.length && d === a.length ? "All in" : d ? `${d} of ${a.length} in` : plural(a.length, "item"); };
    return `<div class="bar2"><p><b class="mono">${inn}</b> of ${on.length} in${blank ? `, ${blank} ${blank === 1 ? "needs" : "need"} a size` : ""}</p><div>${canFloat && inn < on.length ? '<button data-do="float">Float over Xactimate</button>' : ""}<button class="text" data-do="copyitems">Copy the list</button></div></div>${macroCard()}<i class="run" style="--w:${on.length ? (inn / on.length) * 100 : 0}%"></i>
      ${finished && !J.sentAt ? '<section class="deck"><h2>Boom. Every item is in.</h2><p class="lead">Step away for five minutes. Then read it top to bottom like you&rsquo;re the homeowner.</p><div class="opts">' + (J.numbers?.usedQC ? '<button class="go" data-do="sent">I sent it</button>' : '<button class="go" data-do="tab" data-v="check">Check it before it goes</button><button class="text" data-do="sent">I sent it</button>') + "</div></section>" : ""}${ask}
      <div class="rooms">${by.map(([r, xs]) => fold("r-" + r, esc(r), `<ul class="rm">${xs.map(row).join("")}</ul>${crew ? "" : more(r)}`, side(xs), open1(r, xs))).join("")}</div>${crew ? more(W) : ""}`;
  }
  // ---------- the check before it goes out: what commonly sits outside their macros, asked only when this job calls for it ----------
  let QC = null; // { job, asks, done }
  const added = () => (J.itemsAdded || []).filter((x) => x.qc), list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] || "");
  async function loadQC() {
    const id = J.id; try { const q = await io.qc(id); if (J?.id !== id) return; QC = { job: id, last: QC?.job === id ? QC.last : "", ...q }; if (!q.asks.length && !J.numbers?.usedQC) await save({ numbers: { usedQC: true } }); } catch (e) { if (J?.id !== id) return; QC = { job: id, bad: e.message }; }
    if (tab === "check") keepY(draw);
  }
  function checkTab() {
    if (QC?.job !== J.id) { QC = { job: J.id, wait: true }; loadQC(); } if (QC.wait) return '<p class="lead">Going over your list.</p>'; if (QC.bad) return `<p class="err" role="alert">${esc(QC.bad)}</p><div class="acts"><button data-do="tab" data-v="check">Try again</button></div>`;
    const at = QC.asks[0], put = added(), back = QC.last ? '<button class="text" data-do="qcback">Go back one</button>' : "";
    if (!at) return `<section class="deck"><h2>${put.length ? `${plural(put.length, "item")} you'd have left off` : QC.rest?.length ? "Almost there" : "You're covered"}</h2><p class="lead">${put.length ? `Put ${put.length === 1 ? "it" : "them"} in, then send it.` : QC.rest?.length ? "" : "I didn't find anything missing."}</p>${QC.rest?.length ? `<p class="twice"><b>Give these a look too</b> ${esc(list(QC.rest))}.</p>` : ""}${put.length ? `<ul class="list">${put.map((x) => `<li class="split"><span>${esc(x.item)}<small>${esc([x.room || W, x.action].join(". "))}</small></span></li>`).join("")}</ul><div class="form"><label>What did ${put.length === 1 ? "that" : "those"} add to the price?<input id="q-worth" inputmode="decimal" value="${J.numbers?.qcAdded ? usd(J.numbers.qcAdded) : ""}" placeholder="$0" autocomplete="off"></label></div>` : ""}<div class="opts">${J.sentAt ? "" : '<button class="go" data-do="sent">I sent it</button>'}<button class="${J.sentAt ? "go" : ""}" data-do="tab" data-v="estimate">Back to the list</button>${back}</div></section>`;
    const m = at.macros, one = (v, key, t, cls = "", id = "") => `<button data-key="${key}" class="${cls}" data-do="qc" data-v="${v}"${id ? ` data-id="${id}"` : ""}>${t}</button>`;
    return `<section class="deck ${fresh ? "next" : ""}"><p class="when">${QC.done + 1} of ${QC.done + QC.asks.length}${at.rooms.length ? `. ${esc(list(at.rooms))}` : ""}</p><h2>${esc(at.name)}</h2><p class="lead">${esc(at.why)}</p>${m.length ? `<p class="mute">You're running ${esc(list(m.map((x) => x.name)))}. As far as I know, that doesn't put this in.</p>` : ""}${at.watch ? `<p class="twice"><b>Heads up</b> ${esc(at.watch)}</p>` : ""}<div class="opts">${at.look ? one("in", 1, "Checked it", "go") + one("fixed", 2, "Fixed it") + one("no", 3, "Doesn't apply") : one("add", 1, "Add it", "go") + one("in", 2, "Already in") + one("no", 3, "Doesn't apply") + m.map((x, i) => one("macro", 4 + i, `${esc(x.name)} puts it in`, "", x.id)).join("")}${back}</div></section>`;
  }
  // The words behind an item decide if a whole room's size can answer it.
  const withSaid = (x) => ({ ...x, quote: from(x)?.quote || "" });

  // ---------- the budget: type totals, see what each trade can cost ----------
  const answer = (b) => {
    if (b.margin === null) return `<h2>What can each trade cost?</h2><p class="lead">Give me the totals and I'll tell you the most you can pay.</p>`;
    const n = yourNumber(H.co), P = planOf({ ...J, cost: "" }, H.co), m = (Math.round(b.margin * 10) / 10).toFixed(b.margin % 1 ? 1 : 0), left = n && !P.open ? b.price - b.cost - b.price * n.share : null;
    return `<h2>${left === null ? `${usd(b.profit)} left before overhead` : left < -0.5 ? `You'd lose ${usd(-left)} after overhead` : `You keep ${usd(left)} after overhead`}</h2><p class="lead">${usd(b.price)} price, up to ${usd(b.cost)} in cost.${+J.price > 0 && Math.abs(J.price - (+J.tax || 0) - b.price) > b.price * 0.03 ? ` <span class="warm">${J.sentAt ? "But you sent it at" : "But the job's price is"} ${usd(J.price)}${b.split && Math.abs(J.price - b.split.ins.price) <= b.split.ins.price * 0.03 ? ", which leaves out the change order" : ""}.</span>` : ""} That's a ${m}% margin${b.short > 0.5 ? `, ${b.low ? `<span class="warm">under your ${b.least}% floor</span>. Take ${usd(b.short)} out of the cost to get to ${b.target}%` : `${usd(b.short)} short of your ${b.target}%`}` : `, and it clears your ${b.target}%`}.${n ? (P.open ? ` ${P.open} ${P.open === 1 ? "trade still needs" : "trades still need"} a number, or a 0.` : "") : ` It still has to pay for the rent, the trucks and you.`}</p>${b.split ? payers(b) : ""}`;
  };
  // Each payer on its own. When the whole job is short, the change order shows the price that would fix it. Insurance never does, because that price isn't theirs to raise.
  const payers = (b) => { const bid = b.rows.some((r) => !r.set && r.home.labor + r.home.material > 0), one = (t, s, own) => own && bid ? `<li class="split"><span>${t}<small>Put the sub's bid in and I'll price it.</small></span></li>` : `<li class="split"><span>${t}<small>${s.margin === null ? (s.price < -0.5 ? "The credits come to more than the new work." : "Nothing left to charge.") : `Up to ${usd(Math.max(0, s.cost))} in cost.${own && b.short > 0.5 && s.price > 0 ? ` At ${usd(Math.ceil(s.price + b.needs - b.price))} the whole job clears ${b.target}%.` : ""}`}</small></span><span class="amount"><b>${usd(s.price)}</b>${s.margin === null ? "" : s.margin < 0 ? `<small class="warm">loses ${usd(s.cost - s.price)}</small>` : `<small>${Math.round(s.margin * 10) / 10}% margin</small>`}</span></li>`; return `<ul class="list owed payers">${one("Insurance", b.split.ins)}${one("Change order", b.split.own, true)}</ul>`; };
  const limits = (r) => (r.over ? '<span class="warm">Credit is more than insurance pays</span>' : r.gone ? "Not doing it" : !r.set ? (["labor", "material", "bid"].some((k) => J.budget?.rows?.[r.trade]?.[k] === 0) ? "Nothing" : r.sub && r.sold ? `Get a bid under <b>${usd(Math.floor(r.most))}</b>` : "Needs a number") : r.sub ? `Pay <b>${usd(r.pay)}</b>${r.sold && r.pay > r.most + 0.5 ? `, <span class="warm">${usd(r.pay - r.most)} over</span>` : ""}` : [r.pay > 0.5 && `Labor <b>${usd(r.pay)}</b>`, r.buy > 0.5 && `${r.pay > 0.5 ? "material" : "Material"} <b>${usd(r.buy)}</b>`].filter(Boolean).join(", "));
  // The boxes hold what the estimate has. The number beside the trade is what's left to spend after their share.
  const keeps = (r) => (r.sub || r.gone || !(r.pay + r.buy > 0.5) ? "" : `You keep ${[r.pay > 0.5 && `${Math.round(r.keep)}% of labor`, r.buy > 0.5 && `${Math.round(shapeCo(H.co).material)}% of material`].filter(Boolean).join(" and ")}. The rest is what you can spend.`);
  function budgetTab() {
    const b = budget(J, H.co), v = (n) => (n ? n.toLocaleString("en-US") : ""), rest = Object.keys(KEEP).filter((t) => !b.rows.some((r) => r.trade === t)), nil = (r) => ["labor", "material", "bid"].some((k) => J.budget?.rows?.[r.trade]?.[k] === 0), next = b.set ? b.rows.find((r) => !r.set && !nil(r))?.trade : "";
    const box = (r, k, label) => `<label><span>${label}</span><input inputmode="decimal" id="b-${r.trade.replace(/\W/g, "")}-${k}" data-b="${k}" data-t="${esc(r.trade)}" value="${J.budget?.rows?.[r.trade]?.[k] === 0 ? 0 : v(r[k])}" placeholder="$" aria-label="${esc(r.trade)}, ${label.toLowerCase()}"></label>`;
    const row = (r) => `<li data-r="${esc(r.trade)}"><details class="fold" data-fold="b-${esc(r.trade)}" ${open.has("b-" + r.trade) ? "open" : r.trade === next ? "open data-force" : ""}><summary><span>${esc(r.trade)}</span><em class="lim">${limits(r)}</em></summary><div class="boxes">${r.sub ? box(r, "bid", "Their bid") : mine(r)}<button class="text" data-do="sub" data-t="${esc(r.trade)}">${r.sub ? "My crew does this" : "A sub does this"}</button></div><p class="mute share">${keeps(r)}</p></details></li>`;
    // The homeowner's part only shows on a job insurance could be paying for, and its boxes only once there is one.
    const owns = !!b.split || payerOf(J) !== "homeowner", hbox = (r, k, label) => `<label><span>${label}</span><input inputmode="decimal" id="h-${r.trade.replace(/\W/g, "")}-${k}" data-b="${k}" data-home data-t="${esc(r.trade)}" value="${v(r.home[k])}" placeholder="$" aria-label="${esc(r.trade)}, ${label.toLowerCase()}"></label>`;
    // Only the boxes that have something in them: a trade the homeowner pays for doesn't ask about insurance.
    const mine = (r) => { const h = r.home, own = h.labor + h.material > 0, in1 = r.labor + r.material > 0 || !(own || h.credit); return `${in1 ? box(r, "labor", b.split ? "Insurance labor" : "Labor in the estimate") + box(r, "material", b.split ? "Insurance material" : "Material in the estimate") : ""}${own ? hbox(r, "labor", "Change order labor") + hbox(r, "material", "Change order material") : ""}${h.credit ? hbox(r, "credit", "Credit back") : ""}`; };
    const change = `<form class="form" data-change><label>What's the homeowner paying for, by trade?<textarea id="b-change" rows="4" placeholder="Tile 4,200&#10;Plumbing 1,850&#10;Credit flooring 2,150">${esc(b.rows.flatMap((r) => [r.home.labor + r.home.material && `${r.trade} ${r.home.labor.toLocaleString("en-US")} ${r.home.material.toLocaleString("en-US")}`, r.home.credit && `Credit ${r.trade.toLowerCase()} ${r.home.credit.toLocaleString("en-US")}`]).filter(Boolean).join("\n"))}</textarea></label><p class="mute">Totals before overhead and profit. A credit is work insurance pays for that you won't be doing. It gives back the line, and you keep the O&P.</p><div class="acts"><button class="go">${b.split ? "Save it" : "Add the change order"}</button>${b.split ? '<button type="button" class="text" data-do="nochange">No change order on this one</button>' : ""}</div></form>`;
    const paste = `<form class="form" data-recap><label>Paste your totals by trade<textarea id="b-paste" rows="${b.set ? 4 : 6}" placeholder="Drywall 3,224&#10;Paint 1,860&#10;Flooring 5,400"></textarea></label><div class="acts"><button class="go">Fill in the budget</button></div><p class="mute">Read on this computer. I keep the totals, and none of it goes to the AI.</p></form>`;
    return `<div class="ans" id="ans" aria-live="polite">${answer(b)}</div>${b.set ? "" : paste}
      ${b.set ? `<p class="most"><span>Trade</span><span>Most you can spend</span></p><ul class="bud">${b.rows.map(row).join("")}</ul>` : `<div class="folds">${fold("byhand", "Or type it by trade", `<ul class="bud">${b.rows.map(row).join("")}</ul>`)}</div>`}
      <div class="folds">${b.set && owns ? fold("change", b.split ? "Change order" : "Is the homeowner paying for part of it?", change) : ""}${b.set ? fold("repaste", "Paste new totals", paste) : ""}${fold("op", "Overhead and profit", `<div class="budx"><label>On top of every trade<span class="pc"><input id="b-op" inputmode="decimal" value="${+(+b.op).toFixed(1)}"></span></label>${rest.length ? `<label>Add a trade<select id="b-add"><option value="">Pick one</option>${rest.map((t) => `<option>${esc(t)}</option>`).join("")}</select></label>` : ""}</div>`, `${+(+b.op).toFixed(1)}%`)}</div>`;
  }

  // ---------- the handoff: one page for the project manager ----------
  function handoffTab() {
    if (!J.handoff) return `<section class="deck"><h2>The handoff didn't come through</h2><p class="lead">Everything else is saved.</p><div class="opts"><button class="go" data-do="build" data-step="handoff">Try again</button></div></section>`;
    const text = handoffWords(J), stop = live(J.handoff.checks, text).some((c) => c.level === "stop"), blocks = handoffNow(J, layout()), c = H.co, B = costs();
    if (editing === "handoff") return `<section class="form"><label>The handoff<textarea id="h-body" rows="22">${esc(text)}</textarea></label><div class="acts"><button class="go" data-do="savehandoff">Save</button><button data-do="build" data-step="handoff">Write it again</button><button class="text" data-do="stopedit">Never mind</button></div></section>`;
    return `<div class="bar2"><div><button class="go" data-do="pdf" ${stop ? "disabled" : ""}>Save as PDF</button><button class="text" data-do="copyhandoff" ${stop ? "disabled" : ""}>Copy</button><button class="text" data-do="edit" data-id="handoff">Change the words</button></div>${c.logo || c.name ? "" : '<a class="text" href="#setup" data-open="paper">Add your logo</a>'}</div>${checks(J.handoff.checks, text)}
      <article class="paper" style="--co:${c.color};--ci:${inkOf(c.color)}">${letter(c)}<header><p>PM handoff</p><h2>${esc(J.name || "No name yet")}</h2><p>${esc(metaOf())}</p></header>
      ${blocks.map(([h, ...rs]) => { const ol = /^order of work/i.test(h), li = rs.map((x) => `<li>${esc(x)}</li>`).join(""); return `<section><h3>${esc(h)}</h3>${ol ? `<ol>${li}</ol>` : `<ul>${li}</ul>`}</section>`; }).join("")}
      ${B ? `<section class="cost"><h3>What each trade can cost</h3><table><thead><tr>${B.head.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${B.rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody><tfoot><tr>${B.total.map((x) => `<td>${esc(x)}</td>`).join("")}</tr></tfoot></table></section>` : ""}</article>
      <p class="mute after">${B ? "Your price and margin stay off this page." : "Fill in the budget and your PM gets what each trade can cost, too."}</p>`;
  }
  const metaOf = () => [J.owner?.address, J.estimator && "From " + J.estimator, J.walkedAt && "walked " + nice(J.walkedAt)].filter(Boolean).join(". ").replace(/\bwalked/, "Walked");
  const costs = () => { const b = budget(J, H.co), rs = b.rows.filter((r) => r.set && r.cost > 0.5); return rs.length ? { head: ["Trade", "Labor, up to", "Material, up to", "In all"], rows: rs.map((r) => (r.sub ? [r.trade, "Sub's bid", "", usd(r.cost)] : [r.trade, usd(r.pay), usd(r.buy), usd(r.cost)])), total: ["The whole job", "", "", usd(b.cost)] } : null; };

  // ---------- their story: what was said, and anything since ----------
  const feed = () => [...(J.log || []), ...(J.touches || []).filter((t) => t.to === "homeowner").map((t) => ({ at: t.at, text: t.text }))].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  function walkTab() {
    const p = J.people, li = (c) => `<li class="split"><span>${esc(c.what)}</span>${c.due ? `<span class="due">${esc(c.due)}</span>` : ""}</li>`;
    return `${p ? `<p class="story">${esc(p.story)}</p>` : `<p>Their story didn't come through. <button class="text" data-do="again" data-step="people">Try again</button></p>`}
      ${p?.cares.length ? `<section class="sect"><h2>What matters to them</h2><ul class="list">${p.cares.map(li).join("")}</ul></section>` : ""}${p?.promises.length ? `<section class="sect"><h2>What you promised</h2><ul class="list">${p.promises.map(li).join("")}</ul></section>` : ""}
      <section class="sect"><form class="tell" data-note><input id="f-log" aria-label="Add a note" placeholder="Add a note. Karin called, the kids are back upstairs." autocomplete="off" maxlength="4000"><button>Save</button></form>
        ${feed().length ? `<ul class="list feed">${feed().map((x) => `<li class="split"><span>${esc(x.text)}<small class="mono">${nice(x.at)}</small></span>${x.id ? `<button class="text" data-do="droplog" data-id="${x.id}">Remove</button>` : ""}</li>`).join("")}</ul>` : ""}</section>
      <div class="folds">${p ? fold("next", "One thing for next time", `<p class="lead">${esc(p.focus.moment)} ${esc(p.focus.why)}</p><p class="say">“${esc(p.focus.say)}”</p>`) : ""}
      ${fold("words", "The whole job walk", J.transcript ? `<div class="pre">${esc(J.transcript)}</div><div class="acts"><button class="text" data-do="redo">Change it and run it again</button><button class="text" data-do="forget">Erase these words</button></div>` : '<p class="mute">Erased. The scope and the rest are still here.</p>')}
      ${fold("change", "Change or delete this job", `<div class="acts">${J.items && !J.mine ? '<button class="text" data-do="tab" data-v="compare">Compare it with the scope you wrote</button>' : ""}<button class="text" data-do="del">Delete this job</button></div>`)}</div>`;
  }

  // The homeowner, right under the name: where, how to reach them, and one tap to change any of it.
  function person() {
    const o = J.owner || {}; if (editing === "owner") return `<div class="form owned">${who("o", o)}<div class="acts"><button class="go" data-do="saveowner">Save</button><button class="text" data-do="stopedit">Never mind</button></div></div>`;
    const reachAt = [o.phone && `<a href="tel:${esc(o.phone.replace(/[^\d+]/g, ""))}">${esc(o.phone)}</a>`, o.email && `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>`].filter(Boolean), short = [!o.last && !o.first && "name", !o.address && "address", !o.phone && "phone", !o.email && "email"].filter(Boolean);
    return `${o.address ? `<p class="addr">${esc(o.address)}</p>` : ""}<p class="reach">${reachAt.join("")}<button class="text" data-do="edit" data-id="owner">${short.length ? `Add ${short.length > 1 ? `${short.slice(0, -1).join(", ")} and ${short.at(-1)}` : short[0]}` : "Edit"}</button></p>`;
  }

  // The top of a job. On its file the name is as big as it gets. Inside a deliverable it steps back so the work has the room.
  // The two-hour clock. One tap when they walk in, and it runs until the estimate is out.
  const timeLeft = () => { const c = clockOf(J); return c ? (c.left >= 0 ? `<b class="mono">${spell(c.left)}</b> left` : `<b class="mono">${spell(-c.left)}</b> over two hours`) : ""; };
  const timer = (blank) => (busy ? "" : clockOf(J) ? `<p class="clock"><span id="left">${timeLeft()}</span><button class="text" data-do="unhere">Stop the clock</button></p>` : blank && !J.hereAt ? '<p class="clock"><button data-do="here">I\'m here, start the clock</button></p>' : "");
  setInterval(() => { const el = $("#left"); if (el && J) el.innerHTML = timeLeft(); }, 15000);
  function head() {
    const deep = TITLE[tab] && (J.items || J.final || tab === "walk" || tab === "final") && !busy, blank = !busy && !J.scope && !J.people && !J.final && tab !== "final", asking = !busy && !blank && J.scope && !J.items && !J.final; // while it asks, the question is the biggest thing on the screen
    return `<div class="who">${deep ? `<p class="when"><button class="text" data-do="tab" data-v="file">${esc(J.name || "Back to the job")}</button></p><h1 class="part">${TITLE[tab]}</h1>` : `<p class="when"><a href="#home">Job Board</a></p>${asking ? `<p class="when small">${esc(J.name)}</p>` : `<h1 class="name">${blank ? "New job walk" : esc(J.name || "New job")}</h1>`}${asking || blank ? "" : person()}`}${timer(blank)}</div>`;
  }
  function job() {
    const main = busy ? thinking(busy) : tab === "final" ? finalTab() : J.final && !J.items && tab !== "walk" ? doc() : !J.scope && !J.people ? intake() : tab === "walk" ? walkTab() : !J.scope ? `<section class="deck"><h2>The scope didn't come through</h2><p class="lead">Your job walk is saved.</p><div class="opts"><button class="go" data-do="again" data-step="scope">Run it again</button></div></section>` : !J.items ? questions() : doc();
    return `<div class="body ${(J.items || J.final) && tab === "file" && !busy ? "" : "work"}"><div class="in">${head()}${oops()}${main}</div></div>`;
  }
  const doc = () => ({ file: fileTab, estimate: estimateTab, check: checkTab, budget: budgetTab, bottom: () => (J.outcome === "signed" ? V.costs(J, H.co, now1()) : V.job(J, H.co, real())), costs: () => V.costs(J, H.co, now1()), paid: () => V.paid(J, now1()), later: () => V.later(J, H.co, now1()), handoff: handoffTab, compare: compareTab }[tab] || fileTab)();

  // ---------- sent: the four things the scorecard can't work out for itself ----------
  const S = document.createElement("dialog"); S.id = "sheet"; S.setAttribute("aria-label", "This estimate went out"); document.body.append(S);
  // What it can already tell about the job, so nobody has to type it.
  const guessed = () => {
    const n = J.numbers || {}, s = scopeNow(J), on = [...s.lines, ...s.missing.filter((l) => ["in", "caught"].includes(J.marks[l.id]))].filter((l) => J.marks[l.id] !== "no");
    const v = { lossType: n.lossType || (LOSS.includes(J.people?.lossType) ? J.people.lossType : "Water"), rooms: n.rooms || new Set(on.map((l) => l.room).filter((x) => x && x !== W)).size, trades: n.trades || new Set(on.map((l) => l.section).filter((x) => !/^(Whole job|Misc)$/.test(x))).size }; return v;
  };
  function sheet() {
    const n = J.numbers || {}, v = guessed(), B = Math.round(budget(J, H.co).price), first = !J.sentAt, T = clocked(J, Date.now(), walkMinutes(J.transcript)) || {};
    const f = (id, label, val, extra = "") => `<label>${label}<input id="n-${id}" value="${esc(val ?? "")}" ${extra}></label>`;
    S.innerHTML = `<form method="dialog"><h2>${first ? "What was the price?" : "This estimate"}</h2><p id="s-err" class="nosay" role="alert"></p>${f("price", "Estimate total", J.price ? J.price.toLocaleString("en-US") : B ? B.toLocaleString("en-US") : "", 'inputmode="decimal" placeholder="$"')}
      <details class="more" ${first ? "" : "open"}><summary>Filled in for you</summary><div class="form"><div class="row">${f("siteMin", "Minutes on site", n.siteMin || T.siteMin || walkMinutes(J.transcript), 'inputmode="numeric"')}${f("writeMin", "Minutes writing", n.writeMin || T.writeMin, 'inputmode="numeric"')}</div>
      <label class="tick"><input type="checkbox" id="n-usedQC" ${n.usedQC ? "checked" : ""}><span>I ran the QC checklist first</span></label>
      <label>When it went out<input type="datetime-local" id="n-sentAt" value="${esc((J.sentAt || nowLocal()).slice(0, 16))}"></label><div class="row"><label>Type of job<select id="n-lossType">${LOSS.map((x) => `<option ${x === v.lossType ? "selected" : ""}>${x}</option>`).join("")}</select></label>${f("location", "City", n.location, 'autocomplete="off"')}</div><div class="row">${f("rooms", "Rooms", v.rooms, 'inputmode="numeric"')}${f("trades", "Trades", v.trades, 'inputmode="numeric"')}</div>
        ${J.sentAt ? `<label>Where it stands<select id="n-out">${[["", "Waiting"], ["signed", "Signed"], ["lost", "Lost"]].map(([k, t]) => `<option value="${k}" ${k === (J.outcome || "") ? "selected" : ""}>${t}</option>`).join("")}</select></label>` : ""}</div></details>
      <div class="acts"><button type="button" class="go" data-do="savenumbers">Save</button><button class="text">Not yet</button></div></form>`;
    S.showModal(); $("#n-price").focus();
  }

  // ---------- the floating window: the next item stays on top of Xactimate. Only browsers that can do it show the button. ----------
  const canFloat = "documentPictureInPicture" in window && window.top === window && matchMedia("(pointer:fine) and (min-width:861px)").matches;
  let pip = null;
  const drawFloat = () => { if (!pip) return; const x = J?.items && current(), on = J?.items ? liveRows() : []; pip.document.body.innerHTML = `<main class="float">${x && x.mark !== "in" ? `<p class="cnt mono">${on.filter((y) => y.mark === "in").length} of ${on.length} in</p>${now(x, true)}` : `<h2>${J?.items ? "Boom. Every item is in." : "Open a job to keep going"}</h2>`}</main>`; };

  // ---------- wiring ----------
  // Movement plays when you arrive somewhere (top) or when something was just added (fresh), never on a plain redraw.
  let settle = 0, fresh = "", learned = "";
  const view = () => (J ? "home" : boot !== null ? "boot" : R && /^#(setup|rhythm|company)$/.test(location.hash) && (H.open || H.admin) ? "setup" : R && location.hash === "#money" && (H.open || H.admin) ? "money" : "home");
  function places() { const el = $("#places"); if (!el) return; el.innerHTML = H && (H.open || H.admin) && view() !== "boot" ? `${[["home", "Job Board"], ["money", "Money"], ["setup", "Your way"]].map(([k, t]) => `<a href="#${k}" ${view() === k ? 'aria-current="page"' : ""}>${t}${(k === "setup" && count()) || (k === "money" && (runovers(real(), H.co).length || week(real(), H.co).todo.some((x) => x.rank <= 3))) ? '<i class="dot" title="Something to check"></i>' : ""}</a>`).join("")}<button data-find aria-label="Find anything on any job">Find<kbd>/</kbd></button>` : ""; }
  // The house behind the page: which one, whether the roof is off, and which rooms are lit.
  let view3 = null, held = "", town = null, onMap = false; const map = atlas((path) => fetch(new URL("./map/" + path, import.meta.url)).then((r) => { if (!r.ok) throw new Error(path); return r.json(); })), found = new Map();
  const pins = document.createElement("div"); pins.id = "pins"; app.before(pins);
  const HOUSE = '<svg viewBox="0 0 30 36" width="30" height="36" aria-hidden="true"><path d="M15 1 1 12v15h9l5 8 5-8h9V12z"/><rect x="11" y="13" width="8" height="8"/></svg>';
  // Where each marker is on the screen right now. The street tells us after every frame.
  const spots = (list) => { const edge = matchMedia("(max-width:860px)").matches ? 0 : (app.querySelector(".body")?.getBoundingClientRect().right || 0) - 24; for (const b of pins.children) { const p = list.find((x) => x.id === b.dataset.pin), on = !!p && p.on && p.x > edge && p.x < innerWidth - 8 && p.y > 60; b.hidden = !on; if (on) b.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`; } };
  // Look up the home zip and every address, all in this browser, then put the houses on the map.
  let turn = 0;
  async function locate() {
    if (!view3 || !H) return; const zip = H.co?.zip || "", me = ++turn;
    if (zip !== (town?.zip || "")) { onMap = false; town = zip ? await map.home(zip) : null; if (me !== turn) return; const ok = town ? await view3.town(town, spots) : false; if (me !== turn) return; onMap = ok; if (zip && !town) toast("I can't find that zip code."); else if (zip && !ok) toast("I don't have a map there yet."); if (!J && view() === "home") keepY(draw); }
    if (!onMap) return; const jobs = real().filter((j) => j.owner?.address);
    for (const j of jobs) { const a = j.owner.address, k = town.zip + a; if (!found.has(k)) found.set(k, await map.find(a, town).catch(() => null)); } if (me !== turn) return;
    const on = jobs.map((j) => ({ ...found.get(town.zip + j.owner.address), id: j.id, j })).filter((p) => p.lat);
    const mark = !on.length && H.co.name ? `<button hidden disabled data-pin="porch" class="lit home">${HOUSE}<span>${esc(H.co.name)}</span></button>` : "";
    pins.innerHTML = mark + on.map(({ id, j, exact }) => `<button hidden data-pin="${id}" class="${j.outcome === "signed" ? "lit" : ""} ${exact ? "" : "about"} ${id === held ? "on" : ""}" title="${exact ? esc(j.owner.address) : "My best guess. Add the full address with the zip to put it on the exact spot."}" aria-label="Open ${esc(j.name)}">${HOUSE}<span>${esc(j.owner.last || j.name)}</span></button>`).join(""); pins.className = on.length > 9 ? "many" : "";
    view3.pins([{ id: "porch", lat: town.lat, lon: town.lon }, ...on.map(({ id, lat, lon }) => ({ id, lat, lon }))]);
  }
  const hold = (id) => { held = id; view3?.focus(id); for (const x of app.querySelectorAll(".board a")) x.classList.toggle("on", x.dataset.house === id); for (const b of pins.children) b.classList.toggle("on", b.dataset.pin === id); };
  // Drag the map to move it. Pinch or scroll to get closer.
  const touch = new Map(); let moved = 0;
  pins.addEventListener("pointerdown", (e) => { moved = touch.size ? 9 : 0; touch.set(e.pointerId, [e.clientX, e.clientY]); });
  addEventListener("pointermove", (e) => { const a = touch.get(e.pointerId); if (!a) return; const b = [e.clientX, e.clientY], n = touch.size, other = n > 1 && [...touch].find(([k]) => k !== e.pointerId)[1], gap = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1; moved += Math.hypot(b[0] - a[0], b[1] - a[1]); touch.set(e.pointerId, b); if (moved > 6) { if (held) hold(""); view3?.push((b[0] - a[0]) / n, (b[1] - a[1]) / n, other ? gap(a) / gap(b) : 1); } });
  for (const kind of ["pointerup", "pointercancel"]) addEventListener(kind, (e) => touch.delete(e.pointerId));
  pins.addEventListener("wheel", (e) => { e.preventDefault(); view3?.push(0, 0, Math.exp(Math.max(-60, Math.min(60, e.deltaY)) / 400)); }, { passive: false });
  pins.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b && moved < 7) location.hash = "job-" + b.dataset.pin; });
  for (const kind of ["pointerover", "focusin"]) pins.addEventListener(kind, (e) => { const b = e.target.closest("button"); if (b && b.dataset.pin !== held && e.pointerType !== "touch") hold(b.dataset.pin); });
  const roomsOf = (j) => [...new Set((j.items ? itemsNow(j) : [...(j.scope?.lines || []), ...(j.scope?.missing || [])]).map((x) => x.room).filter((x) => x && x !== W))];
  const houseOf = (j) => ({ id: j.id, rooms: roomsOf(j), state: j.outcome === "signed" ? "signed" : j.sentAt && !j.outcome ? "out" : "new" });
  function scene() {
    if (!view3 || !H) return; const brand = brandOf(H.co); if (!J && boot !== null) return view3.set({ ...bootScene(), brand }); const by = new Map(H.jobs.filter((j) => !isBlank(j)).map((j) => [j.id, j])); if (J) by.set(J.id, J);
    const ids = [...order.filter((id) => by.has(id)), ...[...by.keys()].filter((id) => !order.includes(id))], marks = {}, up = J?.scope && !J.items ? calls(J)[0] : null;
    if (J?.items) { const list = liveRows(), cur = tab === "estimate" ? current() : null; for (const r of roomsOf(J)) marks[r] = list.filter((x) => x.room === r).every((x) => x.mark === "in") ? "done" : "todo"; if (cur?.room && marks[cur.room]) marks[cur.room] = "now"; } else if (J?.scope) { for (const r of roomsOf(J)) marks[r] = "todo"; if (up?.room) marks[up.room] = "now"; }
    view3.set({ brand, jobs: ids.map((id) => houseOf(by.get(id))), focus: J ? J.id : held && ids.includes(held) ? held : lead, open: !!J && !!(J.scope || busy), marks, walking: !!busy && !!J, view: J || !["setup", "money"].includes(view()) ? "" : "wide", city: onMap && !J && view() === "home" });
  }
  const near = (e) => { const a = e.target.closest?.("[data-house]"); if (!a || J || a.dataset.house === held) return; hold(a.dataset.house); };
  app.addEventListener("pointerover", (e) => e.pointerType === "mouse" && near(e)); app.addEventListener("focusin", near);
  const sky = document.createElement("canvas"); sky.id = "street"; sky.setAttribute("aria-hidden", "true"); document.body.prepend(sky); street(sky).then((v) => { view3 = v; sky.className = "on"; scene(); locate(); }).catch(() => sky.remove());
  function draw(top) { document.body.dataset.map = onMap && !J && (view() === "home" || (boot !== null && STEPS[boot] === "ready")) ? "on" : ""; document.body.dataset.bootAt = !J && boot !== null ? STEPS[boot] : ""; document.body.dataset.at = J ? ((J.items || J.final) && tab === "file" && !busy ? "file" : "work") : view(); dirty = false; app.className = top ? "enter" : ""; app.innerHTML = J ? job() : boot !== null ? welcome() : view() === "setup" ? setup() : view() === "money" ? moneyPage() : home(); places(); drawFloat(); showHere(); scene(); fresh = ""; if (top) { scrollTo(0, 0); clearTimeout(settle); settle = setTimeout(() => (app.className = ""), boot !== null ? 5200 : 1500); } }
  // Between screens, the job's name travels from the list to the panel and back. Browsers that can't do this just switch.
  const carry = (id) => { for (const b of app.querySelectorAll(".board b")) b.style.viewTransitionName = ""; const a = id && app.querySelector(`[href="#job-${id}"]`), el = a && a.querySelector("b"); if (el) el.style.viewTransitionName = "job"; };
  const glide = (id) => { if (!document.startViewTransition || !app.firstElementChild?.matches(".body") || matchMedia("(prefers-reduced-motion:reduce)").matches) return draw(true); carry(id); return document.startViewTransition(() => { draw(true); if (!J) carry(id); }).updateCallbackDone; };
  const draftOf = (id) => { try { return JSON.parse(localStorage.getItem(io.draftKey + id) || "{}"); } catch { return {}; } };
  const keepDraft = () => { if (!J || !$("#f-transcript")) return; try { localStorage.setItem(io.draftKey + J.id, JSON.stringify(form())); } catch {} };
  const form = () => ({ owner: ownerIn(), transcript: $("#f-transcript").value, mine: $("#f-mine").value, notes: $("#f-notes").value, walkedAt: $("#f-walkedAt").value, estimator: $("#f-estimator").value, consent: $("#f-consent").checked });
  async function think(kind, fn) {
    if (busy) return; const id = J.id; busy = kind; error = ""; tick = 0; draw(true);
    const t = setInterval(() => { tick++; const el = $("#think"); if (el && THINK[kind]) el.textContent = THINK[kind][Math.min(THINK[kind].length - 1, Math.floor(tick / 7))] + "…"; }, 1000);
    try { await fn(id); busy = null; } catch (e) { busy = null; if (J?.id === id) error = e.message; else toast(e.message); }
    clearInterval(t); if (J?.id === id) draw(true); else if (!J) { H = { ...(await io.home()), last: H.last }; draw(); toast("That scope is ready."); }
  }
  const keepRhythm = async (patch) => { R = await io.rhythm(patch); };
  // After a scope is agreed, look at what they changed. Quiet: if it fails, nothing is lost and nobody is bothered.
  const learnFrom = (id, extra) => io.ask(id, "learn", extra).then(async () => { const h = await io.home(); R = h.rhythm; if (!busy && J?.id === id && !/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) { const y = scrollY; draw(); scrollTo(0, y); } }).catch(() => {});
  const land = (id, r) => { if (J?.id === id && r.job) J = r.job; if (r.removed) toast(`Left out ${plural(r.removed, "estimate line")}. Xactimate pages stay in Xactimate.`); };
  // Both halves run at once. If one fails the other still lands, and the page offers that half again.
  const listen = (steps) => think("walk", async (id) => {
    const rs = await Promise.allSettled(steps.map((s) => io.ask(id, s)));
    const ok = rs.some((r) => r.status === "fulfilled"), bad = rs.find((r) => r.status === "rejected");
    if (ok) land(id, { job: await io.get(id) });
    tab = "file";
    if (bad) throw bad.reason;
  }).then(() => { if (!error && J?.scope?.lines.length && !J.items && !calls(J).length) return DO.agree(); });
  const build = (steps) => think(steps[0] === "teach" ? "compare" : "build", async (id) => {
    const rs = await Promise.allSettled(steps.map((s) => io.ask(id, s))), bad = rs.find((r) => r.status === "rejected");
    if (rs.some((r) => r.status === "fulfilled")) land(id, { job: await io.get(id) });
    if (steps.includes("teach")) R = (await io.home()).rhythm;
    if (bad) throw bad.reason;
  });

  // A change order goes in whole: what isn't in the new one comes off. null means the paste didn't have one, so it's left alone.
  const homeIn = (home, rows = {}) => { const all = { ...rows }; if (!home) return all; for (const t of new Set([...Object.keys(home), ...Object.entries(J.budget?.rows || {}).filter(([, r]) => r.home).map(([t]) => t)])) all[t] = { ...(J.budget?.rows?.[t] || {}), ...all[t], home: home[t] || null }; return all; };
  // The budget as it stands the day they sign is what every cost gets measured against.
  const freeze = (j = J) => { const p = !j.plan && planNow(j, H.co); return p ? { plan: p } : {}; }, signing = () => { const d = J.deductible === undefined && saidDeductible(J.transcript); const B = budget(J, H.co), own = B.split && J.change === undefined && payerOf(J) !== "homeowner" && Math.abs(J.price - (+J.tax || 0) - B.price) <= B.price * 0.03 ? Math.round(J.final?.lines.some((l) => l.own) ? J.final.lines.reduce((a, l) => a + (l.own ? l.total : 0), 0) : B.split.own.price) : 0; return { outcome: "signed", ...freeze(), ...(d ? { deductible: d } : {}), ...(own > 0 ? { change: own } : {}) }; };
  const paper = async (name, d) => { const c = H.co; if (await io.download(`${`${J.name || "Job"} ${name}`.replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "-")}.pdf`, new Blob([handoffPdf({ company: c.name, contact: [c.phone, c.line], color: c.color, ink: inkOf(c.color), title: J.name || "Job", meta: J.owner?.address || "", logo: c.logo ? await jpeg(c.logo) : null, ...d })], { type: "application/pdf" }))) toast("Saved"); };
  const cents = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const put = (r) => { H.jobs = H.jobs.map((j) => (j.id === r.job.id ? { ...j, ...r.job } : j)); }; // a job changed from the Money page
  const read = (flip) => { const r = charges(bank, flip); if (!r.rows.length) throw new Error("I didn't find any charges in that file."); return r; };
  const nextCharge = async (patch, say) => { H.co = await io.company(patch); keepY(draw); app.querySelector(".sortit [data-key]")?.focus({ preventScroll: true }); toast(say); };

  // One line, said the way they'd say it. It saves right away, shows what it did, and one tap undoes it.
  const crewCost = () => hourOf(H.co), blankSay = (o = {}) => { said1 = { hush: said1.hush, ...o }; };
  async function log1(j, c) {
    if (c.hours) { const h = crewCost(); if (!h) { if (H.co.books?.share !== undefined || H.co.books?.closed) throw new Error("The owner has to put in what an hour of crew costs first."); said1 = { ...said1, whose: null, wage: true, job: j.id, cost: c }; keepY(draw); $("#t-wage")?.focus({ preventScroll: true }); return; } c = { ...c, amount: Math.round(c.hours * h * 100) / 100 }; }
    const r = J?.id === j.id ? await save({ spend: c, ...freeze() }) : await io.save(j.id, { spend: c, ...freeze(j) }); put(r); blankSay({ last: r.job.costs.at(-1).id, on: j.id }); was = { trade: c.trade, at: c.at }; const k = payKey(c.who || ""); if (k && c.trade && c.kind !== "labor" && !H.co.stores?.[k]) H.co = await io.company({ store: { k, kind: c.kind, trade: c.trade } }).catch(() => H.co); keepY(draw); if (matchMedia("(pointer:fine)").matches) $("#t-say")?.focus({ preventScroll: true });
  }
  async function hear(line, only = null) {
    const live1 = real().filter((j) => j.outcome === "signed" && isLive(j)), t = tell(line, { jobs: live1, here: only || J, stores: H.co.stores || {} }); said1 = { hush: said1.hush, saying: line }; if (!t) return;
    if (!t.type) throw new Error("Tell me who, how much and what it was for. Like Lowe's 412 drywall.");
    if (!t.job) { said1 = { ...said1, whose: t.maybe }; return keepY(draw); }
    if (t.type === "cost") return log1(t.job, t.cost);
    if (t.type === "finished") { blankSay(); return step1(t.job, "finished"); }
    const L = costing(t.job, H.co), k = L.whole && L.base ? "Whole job" : t.trade; await along1(t.job, k, t.pct);
  }
  const along1 = async (j, t, v) => { put(J?.id === j.id ? await save({ along: { [t]: v }, ...freeze() }) : await io.save(j.id, { along: { [t]: v }, ...freeze(j) })); blankSay(); keepY(draw); toast(v === 100 ? `${t === "Whole job" ? "The job" : t} is done` : "Got it"); };
  const step1 = async (j, k) => { put(J?.id === j.id ? await save({ [k === "finished" ? "finishedAt" : "billedAt"]: localDay() }) : await io.save(j.id, { [k === "finished" ? "finishedAt" : "billedAt"]: localDay() })); keepY(draw); toast(k === "finished" ? "Nice. Send the bill." : "I'll tell you when it's been too long."); };

  const DO = {
    async sent() {
      const p = priceOf(J); if (!p) return sheet(); const s = guessed(), walk = walkMinutes(J.transcript), T = clocked(J, Date.now(), walk), min = J.numbers?.siteMin || walk, took = clockOf(J)?.min, worth = $("#q-worth")?.value.trim();
      study(); await save({ sentAt: nowLocal(), price: p, numbers: { lossType: s.lossType, rooms: s.rooms, trades: s.trades, ...(min ? { siteMin: min } : {}), ...(T || {}), ...(worth ? { qcAdded: worth } : {}) } }); tab = "file"; draw(true); toast(oddPrice(J.price, known(real().filter((j) => j.id !== J.id), H.co)) ? "It's out. That price is a long way from your usual job. Right number?" : took >= 0 ? `Boom, it's out. ${spell(took)} from the front door.` : "Boom, it's out. I'll tell you when to call.", 5000);
    },
    async took(b) { await save({ numbers: { [b.dataset.k]: +b.dataset.v } }); keepY(draw); },
    hush(b) { said1.hush.add(b.dataset.v); keepY(draw); },
    along: (b) => along1(J, b.dataset.t, +b.dataset.v),
    step: (b) => step1(J, b.dataset.v),
    async gotit(b) { const n = +b.dataset.n; if (!sure(b, `Tap again for ${usd(n)}`)) return; await save({ payment: { amount: n, at: localDay(), what: b.dataset.v } }); keepY(draw); toast(owed(J).due > 0.5 ? "Got it" : "Paid in full"); },
    async whose(b) { const j = H.jobs.find((x) => x.id === b.dataset.id), t = tell(said1.saying, { here: j, stores: H.co.stores || {} }); if (t?.type === "cost") return log1(j, t.cost); return hear(said1.saying, j); },
    async undo(b) { const { id, job } = b.dataset; put(J?.id === job ? await save({ dropSpend: id }) : await io.save(job, { dropSpend: id })); blankSay(); keepY(draw); toast("Taken off"); },
    ear(b) { if (b.classList.contains("live")) return mic.stop(); b.classList.add("live"); mic.start((t) => { const f = $("#t-say"); if (f && t) { f.value = t; mic.stop(); } }, (why) => { const m = app.querySelector(".ear"); m?.classList.remove("live"); if (why) toast(why); $("#t-say")?.focus({ preventScroll: true }); }); },
    skipjunk: () => nextCharge({ books: { sorted: H.co.books.pile.filter((x) => notJob(x.who)).map((x) => x.id) } }, "Skipped"),
    mpage(b) { mpage = b.dataset.v; draw(true); },
    kind(b) { const f = b.closest("form"), k = b.dataset.v, h = k === "labor" && !!hourOf(H.co); f.dataset.kind = k; for (const x of b.parentElement.children) x.setAttribute("aria-pressed", x === b); for (const x of f.querySelectorAll(".hrs")) x.hidden = !h; f.querySelector(".amt-in").hidden = h; f.querySelector("#s-who").previousSibling.textContent = k === "labor" ? "Who" : "Paid to"; f.querySelector(h ? "#s-hours" : "#s-amount").focus({ preventScroll: true }); },
    editspend(b) { editing = b.dataset.id; adding = ""; draw(); app.querySelector(".spend")?.scrollIntoView({ block: "center" }); },
    async dropspend(b) { if (!sure(b, "Tap again to take it off")) return; await save({ dropSpend: b.dataset.id }); editing = ""; keepY(draw); toast("Taken off"); },
    async paidup(b) { await save({ paidUp: b.dataset.id }); keepY(draw); toast("Paid"); },
    async replan() { await save({ plan: planNow(J, H.co, true) }); keepY(draw); toast("Got it. That's the plan now."); },
    async extrais(b) { await save({ extraIs: { id: b.dataset.id, state: b.dataset.v }, ...freeze() }); keepY(draw); toast(b.dataset.v === "yes" ? "Nice. It counts now." : "Saved"); },
    async dropextra(b) { if (!sure(b, "Tap again to take it off")) return; await save({ dropExtra: b.dataset.id }); editing = ""; keepY(draw); },
    async closeout(b) {
      if (!J.costs?.length) return toast("Put in what it cost first."); const L = costing(J, H.co), bare = L.rows.filter((r) => r.planned > 0 && !r.costs.length), loose = [bare.length && L.rows.length > 1 && (bare.length > 2 ? `${bare.length} trades have no costs` : `${bare.map((r) => r.trade).join(" and ")} ${bare.length === 1 ? "has" : "have"} no costs`), L.spent.open && `${usd(L.spent.open)} isn't paid yet`, L.X.open && `${usd(L.X.waiting)} of extra work isn't signed`].filter(Boolean).join(" and ");
      if (!sure(b, loose ? `${loose}. Tap again to close it anyway` : "Every bill in? Tap again to close it")) return; await save({ done: { log: true, plan: closing(J, H.co) } }); draw(true); toast("Closed out. That one's in the books.");
    },
    changeorder(b) {
      const x = J.extras.find((e) => e.id === b.dataset.id), other = (J.extras || []).filter((e) => e.state === "yes" && e.id !== x.id).reduce((a, e) => a + (+e.price || 0), 0); if (!(+J.price > 0)) return toast("Put the job's price on it first."); const was = +J.price + other;
      return paper(`change order ${x.n}`, { kind: `Change order ${x.n}`, blocks: [["What's changing", x.what], ["The price", `${x.price < 0 ? "Comes off the price" : "Adds"}: ${cents(Math.abs(x.price || 0))}`, `The job was: ${cents(was)}`, `The job is now: ${cents(was + (+x.price || 0))}`, "All before sales tax."], ["Before the work starts", "This change starts once both of us have signed below.", "Everything else we agreed to stays the same."]], sign: [J.owner?.last ? `${[J.owner.first, J.owner.last].filter(Boolean).join(" ")}, homeowner` : "Homeowner", H.co.name || "Contractor"] });
    },
    completion() {
      const on = liveRows(), rooms = laid(on, "room").map(([r, xs]) => `${r}: ${[...new Set(xs.map((x) => x.action === "Take out" ? "tear-out" : x.item.toLowerCase()))].slice(0, 6).join(", ")}`), yes = (J.extras || []).filter((x) => x.state === "yes" && x.price > 0).map((x) => x.what);
      return paper("completion form", { kind: "Certificate of completion", blocks: [["What got done", ...(rooms.length ? rooms : ["All of the work we agreed to"])], ...(yes.length ? [["Added along the way", ...yes]] : []), ["Finished on", J.finishedAt ? nice(J.finishedAt) + ", " + J.finishedAt.slice(0, 4) : "______________________"], ["Claim number, if there is one", "______________________"], ["What this says", "The work listed here is finished and I've looked it over.", "Signing this doesn't give up any warranty I was promised."]], sign: [J.owner?.last ? `${[J.owner.first, J.owner.last].filter(Boolean).join(" ")}, homeowner` : "Homeowner", H.co.name || "Contractor"] });
    },
    bankfile() { $("#bank").click(); },
    async putcharge(b) {
      const x = H.co.books.pile[0], v = $("#k-amount").value, n = v.trim() === "" ? x.amount : cash(v), kind = $("#k-kind").value, trade = $("#k-trade").value, src = x.id + (x.part ? "." + x.part : ""), j = H.jobs.find((y) => y.id === b.dataset.id); if (!(n > 0) || n > x.amount) return toast(`That charge was ${cents(x.amount)}. Put in that much or less.`, 5000);
      for (const y of app.querySelectorAll(".sortit button")) y.disabled = true; open.delete("split");
      try { put(await io.save(j.id, { spend: { at: x.at, who: x.who, amount: n, kind, trade, src }, ...freeze(j) })); await nextCharge({ books: n < x.amount ? { split: { id: x.id, amount: x.amount - n } } : { sorted: [x.id] }, store: { k: payKey(x.who), kind, trade } }, n < x.amount ? `Got it. ${cents(x.amount - n)} left to place.` : `On ${j.name || "that job"}`); } catch (e) { for (const y of app.querySelectorAll(".sortit button")) y.disabled = false; toast(e.message, 5000); }
    },
    nocharge: () => nextCharge({ books: { sorted: [H.co.books.pile[0].id] } }, "Skipped"),
    async neverstore(b) { if (!sure(b, "Tap again and I'll always skip them")) return; const k = payKey(H.co.books.pile[0].who); await nextCharge({ books: { sorted: H.co.books.pile.filter((x) => payKey(x.who) === k).map((x) => x.id) }, store: { k, skip: true } }, "Okay. I'll always skip them."); },
    async costsheet() { const r = costSheet(real()); if (await io.download(`job-costs-${localDay()}.csv`, new Blob(["\ufeff" + r.text], { type: "text/csv" }))) toast(`${plural(r.n, "cost")} in the file`); },
    bootnext: () => step(boot + 1), bootback: () => step(boot - 1), bootagain() { first = 0; step(0); }, bootout() { boot = null; solo = false; draw(true); }, bootone(b) { solo = false; first = 0; step(STEPS.indexOf(b.dataset.v)); solo = true; draw(true); },
    bootmix(b) { b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); },
    async bootpick(b) { const now = boot; for (const x of b.parentElement.children) x.setAttribute("aria-pressed", x === b); await keepRhythm({ answer: { q: STEPS[now], i: +b.dataset.i } }); if (boot === now) step(now + 1); },
    async bootskip() { H.co = await io.company({ welcomed: true, met: true }); boot = null; first = 0; draw(true); },
    bootdone() { boot = null; first = 0; H.co.welcomed = true; if (location.hash && location.hash !== "#home") location.hash = "home"; else draw(true); },
    bootjob() { boot = null; first = 0; return DO.new(); },
    async new() { const mine = (j) => !H.me || j.createdBy === H.me, last = real().find(mine)?.estimator, empty = H.jobs.find((j) => isBlank(j) && mine(j)); J = empty ? await io.get(empty.id) : await io.create(); H.last = last; location.hash = "job-" + J.id; },
    async access(b) { const v = b.dataset.v, d = new Date(); d.setDate(d.getDate() + 29); await io.access({ on: v !== "off", plan: v === "monthly" ? "monthly" : "program", until: v === "program" ? localDay(d) : null }); H = await io.home(); draw(); toast("Saved"); },
    async qc(b) {
      const at = QC.asks[0], v = b.dataset.v; if (v === "macro") await keepRhythm({ cover: { id: b.dataset.id, text: at.name } });
      await save({ qc: { id: at.id, v, ...(v === "add" ? { items: at.add } : {}) } }); QC.last = { id: at.id, ...(v === "macro" ? { macro: b.dataset.id, text: at.name } : {}) }; fresh = "next"; if (v === "macro") toast("Got it. I won't ask again when that one runs."); await loadQC();
    },
    async qcback() { const l = QC.last; QC.last = ""; if (l.macro) await keepRhythm({ cover: { id: l.macro, text: l.text, off: true } }); await save({ qc: { id: l.id, v: "" } }); await loadQC(); },
    async here() { keepDraft(); await save({ here: true, walkedAt: nowLocal() }); keepY(draw); },
    async unhere(b) { if (!sure(b, "Tap again to stop it")) return; await save({ here: false }); keepY(draw); },
    tab(b) { QC = null; if (tab === "estimate" && J.items) study(); tab = b.dataset.v; error = editing = adding = ""; blankSay(); draw(true); },
    async notice(b) { const x = notices(H.jobs, R).find((y) => y.key === b.dataset.id); if (!x) return; await keepRhythm({ notice: { ...x, text: document.querySelector(`[data-prop="${x.key}"]`).value, yes: !!b.dataset.v } }); keepY(draw); toast(b.dataset.v ? "Got it. Every job from now on." : "Okay. I'll keep asking."); },
    async text(b) { const id = J.id, x = needs([J]).find((y) => y.kind === "call"); b.disabled = true; b.textContent = "Writing it"; try { const { result: r } = await io.ask(id, "nudge", { to: "homeowner", why: x ? `It has been quiet for ${plural(x.days, "workday")} since the estimate went out.` : "The estimate went out. Let them know where it stands and what happens next." }); if (J?.id !== id) return; note = { id, body: r.body, checks: r.checks }; keepY(draw); } finally { b.disabled = false; b.textContent = "Write them a text"; } },
    async copytext() { const t = $("#t-body").value.trim(); if (!t) return; if (live(note.checks, t).some((c) => c.level === "stop")) { note.body = t; keepY(draw); return toast("Fix the part I flagged first."); } if (!(await copy(t, "Copied. Send it from your phone."))) return $("#t-body").select(); note = null; await save({ touch: { to: "homeowner", text: t } }); keepY(draw); },
    notext() { note = null; keepY(draw); },
    sort(b) { sort = sort === b.dataset.v ? "" : b.dataset.v; keepY(draw); },
    async saveowner() { const o = whoIs("o"); if (o.email && !/^\S+@\S+\.\S+$/.test(o.email)) return toast("That email doesn't look right."); await save({ owner: o }); editing = ""; keepY(draw); toast("Saved"); },
    peek() { const p = $("#peek"), t = $("#f-transcript").value; if (!p.hidden) return void (p.hidden = true); if (!t.trim()) return toast("Paste the job walk first."); p.innerHTML = esc(cover(ownerIn()).text(t)).replace(/(OWNERFIRST|OWNERLAST)\d?|JOBADDRESS|JOBCITY/g, (m) => `<mark>${m.startsWith("OWNER") ? "name" : "address"}</mark>`); p.hidden = false; },
    async called(b) { b.disabled = true; await io.save(b.dataset.id, { touch: { to: "homeowner", text: "Called" } }); J = await io.get(b.dataset.id); keepY(draw); toast("Logged. I'll bug you again in a couple of days."); },
    async approved() { await save({ sentAt: nowLocal(), ...signing() }); tab = "file"; draw(true); view3?.signed(J.id); toast("The job's on. Lights are on."); },
    async outcome(b) { const v = b.dataset.v; if (!sure(b, v === "signed" ? "Tap again if they signed" : "Tap again if you lost it")) return; await save(v === "signed" ? signing() : { outcome: v }); tab = "file"; draw(true); if (v === "signed") view3?.signed(J.id); toast(v === "signed" ? "Boom. They signed. Lights are on." : "Saved to your scorecard"); },
    async addlog() { const t = $("#f-log").value; if (!t.trim()) return toast("Write the note first."); await save({ log: { text: t } }); keepY(draw); toast("Saved"); },
    async droplog(b) { if (!sure(b, "Tap again to remove it")) return; await save({ dropLog: b.dataset.id }); keepY(draw); },
    pick(b) { focus = focus === b.dataset.id ? "" : b.dataset.id; editing = adding = ""; keepY(draw); },
    async copyitem(b) { const { id } = b.dataset; copied = focus = id; keepY(draw); again1("nextitem"); await copy(itemsNow(J).find((x) => x.id === id).item, "Copied. Paste it into the search."); },
    async nextitem(b) {
      const { id } = b.dataset, all = rows(), i = all.findIndex((x) => x.id === id); (J.itemMarks ||= {})[id] = "in";
      const x = [...all.slice(i + 1), ...all.slice(0, i)].find((y) => !y.mark); focus = copied = x?.id || ""; fresh = "next"; keepY(draw); again1("nextitem");
      if (x) { app.querySelector(".cur")?.scrollIntoView({ block: "nearest" }); await copy(x.item, "Next one is copied"); } else toast("Boom. Every item is in.");
      await save({ itemMark: { [id]: "in" } });
    },
    later(b) { const all = rows(), i = all.findIndex((x) => x.id === b.dataset.id); focus = [...all.slice(i + 1), ...all.slice(0, i)].find((y) => !y.mark)?.id || ""; copied = ""; fresh = "next"; keepY(draw); },
    async size(b) { const box = b.closest(".now"), z = sized(box.querySelector("[data-size]").value), x = itemsNow(J).find((y) => y.id === b.dataset.id); if (!z) return toast("Type a size, like 22 x 8 or 44."); await save({ item: { id: x.id, item: x.item, action: x.action, qty: z.qty, how: z.how, unit: box.querySelector("[data-unit]").value } }); focus = x.id; keepY(draw); },
    async float() { if (pip) return pip.close(); const w = await documentPictureInPicture.requestWindow({ width: 420, height: 330 }); for (const l of document.querySelectorAll('link[rel="stylesheet"]')) w.document.head.append(l.cloneNode()); w.document.title = "Second Chair"; w.document.addEventListener("click", press); w.document.addEventListener("keydown", sizeKey); w.addEventListener("pagehide", () => { pip = null; }); pip = w; drawFloat(); },
    sheet: () => sheet(),
    async sub(b) { const t = b.dataset.t, r = J.budget?.rows?.[t] || {}; await save({ budget: { rows: { [t]: { ...r, sub: !r.sub } } } }); keepY(draw); },
    async nochange(b) { if (!sure(b, "Tap again to take it off")) return; await save({ budget: { rows: homeIn({}) } }); open.delete("change"); keepY(draw); },
    number() { mpage = "number"; location.hash = "money"; },
    async billing(b) { b.disabled = true; try { location.href = await io.billing(); } catch (e) { b.disabled = false; toast(e.message); } },
    async unseat(b) { if (!sure(b, "Tap again to take them off")) return; const e = b.dataset.v; H.seats = { ...H.seats, ...(await io.people({ remove: e })).seats }; keepY(draw); toast(`${e} is off, and signed out everywhere.`, 5000); },
    async seats(b) { const n = +b.dataset.v, up = n > H.seats.of; if (!sure(b, up ? `Tap again to pay ${usd(monthly(n))} a month from now on` : `Tap again. Your next bill drops to ${usd(monthly(n))}`)) return; b.disabled = true; try { H.seats = { ...H.seats, ...(await io.people({ seats: n })).seats }; keepY(draw); toast(up ? "Seat added. Your card was charged for the rest of this month." : "Done. Your next bill is lower.", 5000); } catch (e) { keepY(draw); toast(e.message, 7000); } },
    async pays(b) { await save({ pays: b.dataset.v }); keepY(draw); },
    async hide(b) { H.co = await io.company({ books: { sort: { [b.dataset.k]: { in: b.dataset.v } } } }); open.add("hides"); keepY(draw); $(`#m-hide-${b.dataset.k}`)?.focus({ preventScroll: true }); },
    async planon(b) { H.co = await io.company({ run: { k: b.dataset.k, pct: +b.dataset.v } }); keepY(draw); toast(+b.dataset.v ? "Got it. Every job from now on." : "Okay. Back to your plan."); },
    async notyet(b) { H.co = await io.company({ runPass: { k: b.dataset.k, n: +b.dataset.n } }); keepY(draw); toast("Okay. I'll keep watching it."); },
    async droppay(b) { if (!sure(b, "Tap again to remove it")) return; await save({ dropPay: b.dataset.id }); keepY(draw); },
    async reopen(b) { if (!sure(b, "Tap again to clear what it cost")) return; await save({ done: null }); keepY(draw); },
    picklogo() { $("#logo").click(); },
    async nologo() { H.co = await io.company({ logo: "" }); keepY(draw); },
    async pdf(b) {
      const c = H.co, text = b.textContent, k = b.dataset.v || "handoff", on = liveRows(), B = budget(J, c); b.disabled = true; b.textContent = "Making it";
      const [kind, blocks, table] = k === "estimate" ? ["Scope of work", laid(on, layout()).map(([r, xs]) => [r, ...xs.map((x) => rowText(x, layout()) + (x.qty === "" ? " (needs a size)" : ""))]), null]
        : k === "final" ? ["Scope of work", laid(J.final.lines, "room").map(([r, xs]) => [r, ...xs.map((l) => `${l.what}, ${l.qty.toLocaleString("en-US")} ${l.unit}${l.own ? " (change order)" : ""}${l.note ? `. ${l.note}` : ""}`)]), null]
        : k === "budget" ? ["Job budget. Not for the crew.", [["The numbers", `Price before tax: ${usd(B.price)}`, `The job can cost up to: ${usd(B.cost)}`, `Left before overhead: ${usd(B.profit)}, ${(Math.round(B.margin * 10) / 10)}%`], ...(B.split ? [["Who pays", ...[["Insurance", B.split.ins], ["Change order", B.split.own]].map(([t, s]) => `${t}: ${usd(s.price)} price, up to ${usd(Math.max(0, s.cost))} in cost${s.margin === null ? "" : `, ${Math.round(s.margin * 10) / 10}% margin`}`)]] : [])], costs()] : ["PM handoff", handoffNow(J, layout()), costs()];
      try {
        const data = handoffPdf({ kind, company: c.name, contact: [c.phone, c.line], color: c.color, ink: inkOf(c.color), title: J.name || "Job", meta: metaOf(), blocks, budget: table, logo: c.logo ? await jpeg(c.logo) : null });
        if (await io.download(`${(J.name || "Job").replace(/[^\w ]+/g, "").trim().replace(/\s+/g, "-") || "Job"}-${k}.pdf`, new Blob([data], { type: "application/pdf" }))) toast("Saved");
      } finally { b.disabled = false; b.textContent = text; }
    },
    file() { $("#file").click(); },
    pickscope() { $("#scope").click(); },
    async usescope(b) {
      const f = dropped, v = b.dataset.v; dropped = null; if (!v) return draw(true); if (v === "new") return keepScope(f, f.more);
      const w = f.more ? withParts(f, f.more).lines : f.lines, was1 = J.final.lines.filter((l) => l.doc !== 2), all = [...was1, ...w.map((l) => ({ ...l, own: true, doc: 2 }))], first = was1.reduce((a, l) => a + l.total, 0), price = +J.price > 0 ? +J.price + f.price - J.final.lines.filter((l) => l.doc === 2).reduce((a, l) => a + l.total, 0) : first + f.price;
      await keepScope({ ...J.final, lines: all, got: first + f.got, said: J.final.said === null || f.said === null ? null : J.final.said + f.said, ok: J.final.ok && f.ok, asked: true, price, tax: (+J.tax || 0) + f.tax, rate: J.budget?.op ?? f.rate });
    },
    async noown() { if (!payerOf(J)) await save({ pays: "insurance" }); await rescope(J.final.lines, { asked: true }); },
    async nofinal(b) { if (!sure(b, "Tap again to take it off")) return; await save({ final: null }); tab = "file"; draw(true); toast("Taken off. The budget and price stayed."); },
    async billit(b) { const c = J.costs.find((x) => x.id === b.dataset.id), ins = payerOf(J) === "insurance", op = 1 + budget(J, H.co).op / 100; await save({ extra: { what: [c.note || (c.trade ? `Extra ${c.trade.toLowerCase()}` : "Extra work"), c.who].filter(Boolean).join(", "), price: Math.round(c.amount * op), cost: c.amount, trade: c.trade, from: ins ? "insurance" : "homeowner", src: c.id } }); tab = "later"; draw(true); toast("On the list. I put your overhead and profit on top.", 5000); },
    mic(b) {
      if (b.classList.contains("live")) return mic.stop();
      b.classList.add("live"); b.textContent = "Listening. Tap to stop";
      mic.start((t) => { const f = $("#f-transcript"); if (f && t) { f.value += (f.value && !/\s$/.test(f.value) ? "\n" : "") + t; keepDraft(); } }, (why) => { const m = $("#mic"); if (m) { m.classList.remove("live"); m.textContent = "Talk it in"; } if (why) toast(why); });
    },
    async listen() {
      const f = form(); error = "";
      if (f.transcript.trim().length < 40) return fail(new Error("Add the job walk first. Even two minutes of talking helps."));
      for (const [k, max, what] of [["transcript", 120000, "job walk"], ["mine", 20000, "scope you wrote"]]) if (f[k].length > max) return fail(keepErr(`That ${what} is ${Math.round((f[k].length / max - 1) * 100) || 1}% too long to read in one go. Cut some small talk and try again.`));
      if (!f.consent) return fail(keepErr("Check the box about the note taker first."));
      if (!f.owner.last.trim() && !f.owner.first.trim()) return fail(keepErr("Add their name first, so it can be kept out of what gets read."));
      mic?.stop?.();
      const { who: _line, ...sent } = f; await save(sent); if (!J.transcript) return fail(new Error("That was all estimate lines, and those stay in Xactimate. Paste what people said."));
      try { localStorage.removeItem(io.draftKey + J.id); } catch {}
      await listen(["people", "scope"]);
    },
    again: (b) => listen([b.dataset.step]),
    async redo() { const d = { transcript: J.transcript, mine: J.mine || "", notes: J.notes, walkedAt: J.walkedAt, estimator: J.estimator, consent: J.consent }; await save({ transcript: "" }); try { localStorage.setItem(io.draftKey + J.id, JSON.stringify(d)); } catch {} J = { ...J, ...d, transcript: "" }; draw(true); },
    async forget(b) { if (!sure(b, "Tap again to erase it for good")) return; await save({ forget: true }); await keepRhythm({ forget: J.id }); draw(); toast("Erased"); },
    async mark(b) { const { id, v } = b.dataset; J.marks[id] = v; fresh = "next"; const done = !calls(J).length; if (!done) keepY(draw); await save({ mark: { [id]: v } }); if (done) return DO.agree(); },
    async markall() { const m = Object.fromEntries(calls(J).map((l) => [l.id, "caught"])); await save({ mark: m }); return DO.agree(); },
    edit(b) { editing = b.dataset.id; adding = ""; keepY(draw); ($("#i-item") || $("#h-body") || $("#c-zip") || ["last", "address", "phone", "email"].map((k) => $("#o-" + k)).find((x) => x && !x.value) || $("#o-last"))?.focus({ preventScroll: true }); },
    stopedit() { editing = adding = ""; keepY(draw); },
    add(b) { adding = b.dataset.v; editing = ""; keepY(draw); ($("#i-item") || $("#f-rule") || $("#f-macros") || $("#q-id"))?.focus({ preventScroll: true }); },
    async agree() { const id = J.id, changed = corrections(J); await save({ agree: true }); if (changed) learnFrom(id); tab = "file"; focus = copied = ""; return build(["items", "handoff", ...(J.mine && !J.compare ? ["teach"] : [])]); },
    build: (b) => build([b.dataset.step]),
    async compare() { const v = $("#c-mine").value; if (v.trim().length < 20) return toast("Paste the scope you wrote first."); if (v.length > 20000) return toast("That's too long to read in one go."); await save({ mine: v }); if (!J.mine) return toast("That was all estimate lines. Write it in your own words."); tab = "compare"; return build(["teach"]); },
    async markitem(b) { const { id, v } = b.dataset, M = (J.itemMarks ||= {}), nv = M[id] === v ? "" : v; if (nv) M[id] = nv; else delete M[id]; if (id[0] === "x" && nv === "no") J.itemsAdded = J.itemsAdded.filter((x) => x.id !== id); focus = nv === "no" ? "" : id; copied = editing = ""; keepY(draw); await save({ itemMark: { [id]: nv } }); },
    async saveitem(b) { const { id } = b.dataset, raw = $("#i-qty").value, z = sized(raw); if (!$("#i-item").value.trim()) return toast("What's the item?"); if (raw.trim() && !z) return toast("Type a size, like 22 x 8 or 44."); const x = { item: $("#i-item").value, action: $("#i-action").value, qty: z?.qty ?? "", how: z?.how || "", unit: $("#i-unit").value }; await save(id ? { item: { id, ...x } } : { addItem: { ...x, room: b.dataset.room } }); editing = adding = ""; focus = id || J.itemsAdded?.at(-1)?.id || ""; copied = ""; keepY(draw); toast(id ? "Got it. I'll remember that." : "Added"); },
    copyitems: () => copy(laid(liveRows(), layout()).map(([r, xs]) => [r, ...xs.map((x) => `- ${rowText(x, layout())}${x.how ? ` (${x.how})` : ""}${x.qty === "" ? " (needs a size)" : ""}`)].join("\n")).join("\n\n")),
    copyhandoff: () => { const B = costs(); return copy([H.co.name, J.name || "Job", handoffNow(J, layout()).map(([h, ...l]) => [h, ...l.map((x) => "- " + x)].join("\n")).join("\n\n"), B && `What each trade can cost\n${B.rows.map((r) => `- ${r[0]}: ${r[1] === "Sub's bid" ? `sub's bid, ${r[3]}` : `labor up to ${r[1]}, material up to ${r[2]}`}`).join("\n")}`].filter(Boolean).join("\n\n")); },
    async savehandoff() { const v = $("#h-body").value; if (!v.trim()) return toast("The handoff can't be empty."); await save({ handoff: v }); editing = ""; draw(true); },
    async savenumbers() {
      const g = (k) => $("#n-" + k).value, at = g("sentAt"), first = !J.sentAt, took = clockOf(J)?.min; if (!at) return fail(new Error("Add when it went out."));
      const p = { sentAt: at, price: g("price"), numbers: { siteMin: g("siteMin"), writeMin: g("writeMin"), lossType: g("lossType"), location: g("location"), rooms: g("rooms"), trades: g("trades"), usedQC: $("#n-usedQC").checked } };
      if ($("#n-out") && g("out") !== (J.outcome || "")) Object.assign(p, g("out") === "signed" ? signing() : { outcome: g("out") });
      study(); await save(p); S.close(); if (first && tab === "check") { tab = "file"; draw(true); } else keepY(draw); toast(oddPrice(J.price, known(real().filter((j) => j.id !== J.id), H.co)) ? "Saved. That's a long way from your usual job. Right number?" : first ? (took >= 0 ? `Boom, it's out. ${spell(took)} from the front door.` : "Boom, it's out. I'll tell you when to call.") : "Saved");
    },
    async keep(b) { await keepRhythm({ keep: { id: b.dataset.id, text: document.querySelector(`[data-prop="${b.dataset.id}"]`).value } }); keepY(draw); toast("Got it. Every job from now on."); },
    async pass(b) { await keepRhythm({ pass: b.dataset.id }); keepY(draw); },
    async unteach(b) { if (!sure(b, "Tap again to remove it")) return; await keepRhythm({ forget: b.dataset.id }); keepY(draw); },
    async off(b) { await keepRhythm({ off: { id: b.dataset.id, v: !!b.dataset.v } }); keepY(draw); },
    async macro(b) { const { id, v } = b.dataset; await save({ macroMark: { [id]: v } }); keepY(draw); },
    copymacro: (b) => copy(R.macros.find((m) => m.id === b.dataset.id).name),
    async addcue() { const id = $("#q-id").value, text = $("#q-say").value.trim(); if (text) await keepRhythm({ cue: { id, text } }); await save({ macroMark: { [id]: "add" } }); adding = ""; keepY(draw); toast(text ? "Got it. I'll listen for that from now on." : "Added to this job"); },
    async addmacros() { const v = $("#f-macros").value, n = macroLines(v).length; if (!n) return toast("Type one to a line, like Flood cut: flood cut, cut it two feet up"); await keepRhythm({ macros: v }); adding = ""; open.add("macros"); keepY(draw); toast(plural(n, "macro") + " saved"); },
    editmacro(b) { editing = b.dataset.id; adding = ""; keepY(draw); $("#f-macro")?.focus({ preventScroll: true }); },
    async savemacro(b) { if (!macroLines($("#f-macro").value).length) return toast("It needs a name."); await keepRhythm({ macro: { id: b.dataset.id, text: $("#f-macro").value } }); editing = ""; keepY(draw); toast("Saved"); },
    async dropmacro(b) { if (!sure(b, "Tap again to remove it")) return; await keepRhythm({ dropMacro: b.dataset.id }); editing = ""; keepY(draw); },
    editrule(b) { editing = b.dataset.id; adding = ""; keepY(draw); },
    async saverule(b) { await keepRhythm({ edit: { id: b.dataset.id, text: $("#f-rule").value } }); editing = ""; keepY(draw); },
    async droprule(b) { await keepRhythm({ drop: b.dataset.id }); editing = ""; keepY(draw); },
    async addrule(b) { await keepRhythm({ add: { kind: b.dataset.k, text: $("#f-rule").value } }); adding = ""; keepY(draw); toast("Got it"); },
    copynote(b) { const l = from({ line: b.dataset.id }); return copy(noteText(l)); },
    async fillnote(b) { const l = from({ line: b.dataset.id }), v = $(`[data-blank="${l.id}"]`).value.trim().replace(/[[\]]/g, ""); if (!v) return toast("Type the missing part first."); await save({ noteFor: { [l.id]: (J.notesFor[l.id] ?? l.note).replace(BLANK, () => v) } }); keepY(draw); toast("Added to the note"); },
    async del(b) { if (!sure(b, "Tap again to delete it")) return; await io.del(J.id); await keepRhythm({ forget: J.id }); location.hash = "home"; toast("Deleted"); },
  };
  // Once the list has settled, look at what they changed about it. Each set of fixes is only sent once.
  const study = () => { const f = J.items && itemFixes(J), key = J.id + JSON.stringify(f); if (f && learned !== key) { learned = key; learnFrom(J.id, { part: "items" }); } };
  const again1 = (k) => (pip ? pip.document : app).querySelector(`[data-do=${k}]`)?.focus({ preventScroll: true });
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
  const copy = async (t, say = "Copied") => { try { await (pip?.document.hasFocus() ? pip : window).navigator.clipboard.writeText(t); toast(say); return true; } catch { toast("Couldn't copy. Select the words and copy them."); return false; } };

  app.addEventListener("click", (e) => { const a = e.target.closest("a[data-open]"), b = e.target.closest("a[data-tab]"); if (a) open.add(a.dataset.open); if (b) jump = b.dataset.tab; if (e.target.closest("a[data-week]")) mpage = "week"; });
  app.addEventListener("toggle", (e) => { const k = e.target.dataset?.fold; if (k && !("force" in e.target.dataset)) e.target.open ? open.add(k) : open.delete(k); }, true);
  const press = async (e) => { const b = e.target.closest("[data-do]"); if (!b || b.disabled) return; if (b.dataset.do === "listen") keepDraft(); try { await DO[b.dataset.do](b); } catch (x) { fail(x); } };
  const sizeKey = (e) => { if (e.key === "Enter" && e.target.matches("[data-size],[data-blank]")) { e.preventDefault(); e.target.closest(".measure").querySelector("button").click(); } };
  app.addEventListener("click", press); app.addEventListener("keydown", sizeKey); S.addEventListener("click", press); S.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); S.querySelector(".go").click(); } });
  // Number keys answer the question on the screen. Enter in the price saves it.
  addEventListener("keydown", (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || D.open || S.open) return; if (e.key === "Enter" && e.target.id === "f-price") return e.target.blur(); if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || !/^[1-9]$/.test(e.key)) return; app.querySelector(`.opts [data-key="${e.key}"]`)?.click(); });
  app.addEventListener("input", (e) => {
    dirty = true;
    if (/^f-(transcript|mine|notes|walkedAt|estimator|consent|who|address|phone|email)$/.test(e.target.id)) keepDraft();
    // Their name and color go on the sign while they type.
    if (e.target.id === "x-price") e.target.dataset.own = 1;
    if (e.target.id === "x-cost" && !$("#x-price").dataset.own && !app.querySelector("[data-extra]").dataset.id && $("#x-from").value === "homeowner") { const n = yourNumber(H.co), c = cash(e.target.value), t = c > 0 && n && targetOf(c, n); $("#x-price").value = t ? (Math.ceil(t / 5) * 5).toLocaleString("en-US") : ""; }
    if (/^x-(cost|price)$/.test(e.target.id)) $("#x-out").textContent = $("#x-less").checked ? "" : V.tryExtra(cash($("#x-cost").value), cash($("#x-price").value), $("#x-from").value, H.co, costing(J, H.co));
    if (/^t-(cost|price)$/.test(e.target.id)) $("#t-out").innerHTML = V.tryIt(cash($("#t-price").value), cash($("#t-cost").value), yourNumber(H.co));
    if (boot !== null && e.target.id === "c-goal") { const K = known(real(), H.co); $("#pace").textContent = math(+e.target.value.replace(/[$,\s]/g, ""), K.size?.v, K.close?.v); }
    if (boot !== null && /^c-(name|phone|color)$/.test(e.target.id)) { const c = { ...H.co, [e.target.id.slice(2)]: e.target.value }; view3?.set({ ...bootScene(), brand: brandOf(c) }); const m = $("#mini .lh"); if (m) m.outerHTML = letter(c); }
  });
  // An amount someone typed. Anything that isn't one is said out loud, never saved as a guess.
  const typed = (id, name) => { const v = $(id)?.value ?? "", n = cash(v); if (n === null) { $(id).focus(); throw new Error(`I can't read ${name} as an amount. Type it like 24,000.`); } return n; };
  const MONEY = {
    async books() {
      const sales = typed("#m-sales", "your sales"), direct = typed("#m-direct", "your job costs"), over = typed("#m-over", "your overhead"), want = $("#m-want").value.replace(/[%\s]/g, "") || "0";
      if (!(sales > 0) || over === "") throw new Error("I need your sales and your overhead to work it out."); if (!(+want >= 0 && +want <= 60)) throw new Error("The profit you want has to be between 0 and 60%.");
      const was = !!yourNumber(H.co); H.co = await io.company({ books: { sales, direct, over, want } }); was ? keepY(draw) : draw(true); toast("Saved");
    },
    async hour() { const wage = typed("#m-wage", "that wage"), burden = $("#m-burden").value.replace(/[%\s]/g, ""); if (burden && !(+burden >= 0 && +burden <= 150)) throw new Error("What goes on top of the wage has to be between 0 and 150%."); H.co = await io.company({ books: { wage, burden } }); keepY(draw); toast("Saved"); },
    async seat() { const e = $("#p-seat").value.trim(); if (!e) return $("#p-seat").focus(); const r = await io.people({ add: e }); H.seats = { ...H.seats, ...r.seats }; keepY(draw); toast(r.sent ? `Sent. ${e} picks a password and they're in.` : `${e} has a seat. The email didn't go out, so have them tap "First time or forgot password?"`, 7000); },
    async pay() { const n = typed("#p-amount", "that check"); if (!(n > 0)) throw new Error("How much was the check?"); await save({ payment: { amount: n, at: $("#p-at").value, what: $("#p-what")?.value || "" } }); keepY(draw); toast("Got it"); },
    async spend() {
      const f = app.querySelector(".spend"), kind = f.dataset.kind, hour = hourOf(H.co), h = kind === "labor" && !$("#s-hours").closest("label").hidden ? typed("#s-hours", "those hours") : "", raw = $("#s-amount").value.trim(), back = raw[0] === "-"; let n = back ? cash(raw.slice(1)) : raw && !(h > 0) ? typed("#s-amount", "that") : "";
      if (h > 0) n = Math.round(h * hour * 100) / 100; if (!(n > 0)) { (kind === "labor" && hour ? $("#s-hours") : $("#s-amount")).focus(); throw new Error(kind === "labor" && hour ? "How many hours?" : "How much was it?"); }
      const trade = $("#s-trade")?.value || "", at = $("#s-at").value, id = f.dataset.id; await save({ spend: { ...(id ? { id } : {}), kind, trade, at, amount: back ? -n : n, hours: h, who: $("#s-who").value, open: $("#s-open").checked }, ...freeze() });
      was = { trade, at }; editing = ""; keepY(draw); toast(id ? "Saved" : `${cents(back ? -n : n)}${trade ? ` on ${trade.toLowerCase()}` : ""}`); if (!id) { DO.kind(app.querySelector(`.spend [data-v="${kind}"]`)); }
    },
    async extra() {
      const less = $("#x-less").checked ? -1 : 1, cost = typed("#x-cost", "what it costs"), price = typed("#x-price", "the price"), what = $("#x-what").value.trim(), id = app.querySelector("[data-extra]").dataset.id; if (!what) { $("#x-what").focus(); throw new Error("What's changing?"); } if (price === "") { $("#x-price").focus(); throw new Error("What are they paying for it? Put a 0 if it's on you."); }
      await save({ extra: { ...(id ? { id } : {}), what, price: price ? price * less : "", cost: cost ? cost * less : "", trade: $("#x-trade")?.value || guessTrade(what), from: $("#x-from").value } }); editing = adding = ""; keepY(draw); open.add("extras"); if (!id) said1.hush.add(J.extras.at(-1).id); keepY(draw); toast(id ? "Saved" : "Added. It counts once they say yes.");
    },
    async week() {
      const bal = typed("#w-bank", "the bank balance"), bills = typed("#w-bills", "those bills"); if (bal === "") throw new Error("What's in the bank today?"); const last = (H.co.weeks || []).at(-1), W = week(real(), H.co), S1 = last && daysFrom(last.at) < 7 ? { ...last } : stampWeek(W, "", "");
      H.co = await io.company({ week: { ...S1, bank: bal, bills, counted: localDay() } }); open.add("cash"); keepY(draw); toast("Got it");
    },
    async own() { const one = J.final.lines.filter((l) => l.doc !== 2), p = picks($("#o-lines").value, one); if (!p) throw new Error("Type them like 120 on, or 12, 15-20."); if (!p.size && $("#o-lines").value.trim()) throw new Error("There aren't any lines with those numbers."); if (!p.size && !J.final.asked) throw new Error("Type the line numbers first, like 120 on."); open.delete("own"); if (p.size && !payerOf(J)) await save({ pays: "insurance" }); await rescope(J.final.lines.map((l) => (l.doc === 2 ? l : { ...l, own: p.has(l.n) })), { asked: true }); },
    async later() { const x = laterFrom($("#l-say").value, payerOf(J) === "insurance" ? "insurance" : "homeowner"); if (!x) throw new Error("Tell me what it is and how much. Like rotted subfloor, 850."); await save({ extra: { ...x, cost: "", trade: guessTrade(x.what) } }); keepY(draw); $("#l-say")?.focus({ preventScroll: true }); toast(x.price < 0 ? "Got it. That's a credit back to them." : "Got it. It stays here until it's billed."); },
    tell: () => hear($("#t-say").value),
    async wage() { const w = typed("#t-wage", "that"); if (!(w > 0)) return $("#t-wage").focus(); const { job: id, cost } = said1; H.co = await io.company({ books: { wage: w, burden: 0 } }); await log1(J?.id === id ? J : H.jobs.find((j) => j.id === id), cost); },
    async recap() {
      const before = splitOf(real()), r = recap($("#b-paste").value, before), n = new Set([...Object.keys(r.rows), ...Object.keys(r.home || {})]).size; if (!n) throw new Error("I couldn't find a trade and a total in that. One trade on a line, then its total.");
      for (const [t, x] of Object.entries(r.rows)) { const was = J.budget?.rows?.[t]; if (was?.sub) Object.assign(x, { sub: true, bid: was.bid }); } await save({ budget: { rows: homeIn(r.home, r.rows) } }); open.delete("repaste"); draw(true); const guess = r.split.filter((t) => before(t) === null);
      toast([`${plural(n, "trade")} filled in.`, guess.length ? "I split labor and material down the middle. Tap a trade to fix it." : "", r.lost.length ? `I couldn't place ${r.lost.slice(0, 3).join(", ")}.` : ""].filter(Boolean).join(" "), 9000);
    },
    async change() {
      const before = splitOf(real()), r = recap($("#b-change").value, before, true), n = Object.keys(r.home).length; if (!n) throw new Error("I couldn't find a trade and a total in that. One trade on a line, then its total.");
      await save({ budget: { rows: homeIn(r.home) } }); open.delete("change"); draw(true); toast(r.lost.length ? `I couldn't place ${r.lost.slice(0, 3).join(", ")}.` : "Change order's in. Each one has its own margin now.", 6000);
    },
    async room() { const at = app.querySelector("[data-room].ask").dataset.room, d = room($("#r-size").value); if (!d) throw new Error("Type it like 14 x 12."); const z = fillRoom(liveRows().filter((x) => (x.room || W) === at && x.qty === "" && !x.mark).map(withSaid), d); await save({ sizes: z }); keepY(draw); toast(`${plural(Object.keys(z).length, "size")} in. Doors and windows aren't taken out.`, 5000); },
    note: () => DO.addlog(),
    async done() {
      const d = Object.fromEntries(["hours", "labor", "material", "sub", "other"].map((k) => [k, $("#d-" + k) ? typed("#d-" + k, "that") : J.done?.[k] ?? ""])), hour = hourOf(H.co);
      if (d.labor === "" && d.hours > 0 && hour) d.labor = Math.round(d.hours * hour); if (!["labor", "material", "sub", "other"].some((k) => d[k] > 0)) throw new Error("Put in what it cost first.");
      const p = planOf(J, H.co), first = !J.done; await save({ done: { ...d, ...(first && (p.cost || p.labor || p.material || p.sub) ? { plan: p } : {}) } }); keepY(draw); scrollTo(0, 0); toast(first ? "Closed out. That one's in the books." : "Saved");
    },
  };
  app.addEventListener("submit", async (e) => { const m = Object.keys(MONEY).find((k) => k in e.target.dataset); if (m) { e.preventDefault(); try { await MONEY[m](); } catch (x) { x.clash ? fail(x) : toast(x.message, 5000); } return; } if (e.target.matches("[data-boot]")) { e.preventDefault(); try { await onward(); } catch (x) { fail(x); } return; } if (!e.target.matches("[data-zip]")) return; e.preventDefault(); try { const zip = $("#c-zip").value.trim(); if (!/^\d{5}$/.test(zip)) return toast("That needs five numbers."); H.co = await io.company({ zip }); editing = ""; $("#c-zip").blur(); await locate(); keepY(draw); } catch (x) { fail(x); } });
  app.addEventListener("change", async (e) => {
    if (e.target.id === "q-worth") return void save({ numbers: { qcAdded: e.target.value.trim() } });
    const t = e.target;
    try {
      if (t.id === "f-price") { await save({ price: t.value }); const y = V.card(bottom(J, H.co), J, H.co), was = app.querySelector(".keepline"); if (was) was.outerHTML = y; else if (y && J.outcome !== "lost") app.querySelector(".price").insertAdjacentHTML("afterend", y); t.value = J.price ? J.price.toLocaleString("en-US") : ""; toast(oddPrice(J.price, known(real().filter((j) => j.id !== J.id), H.co)) ? "Saved. That's a long way from your usual job. Right number?" : "Saved"); }
      else if (t.id === "j-cost") { const n = cash(t.value); if (n === null) return toast("Type it like 24,000."); await save({ cost: n }); t.value = J.cost ? J.cost.toLocaleString("en-US") : ""; $("#sums").innerHTML = V.sums(J, H.co, real()); toast("Saved"); }
      else if (t.id === "j-finished") { await save({ finishedAt: t.value }); keepY(draw); toast("Saved"); }
      else if (["j-deductible", "j-held", "j-change"].includes(t.id)) { const n = cash(t.value); if (n === null) return toast("Type it like 2,500."); await save({ [t.id.slice(2)]: n }); keepY(draw); toast("Saved"); }
      else if (t.id === "j-plan") { const n = cash(t.value); if (!(n > 0)) return toast("Type it like 24,000."); await save({ plan: { from: "typed", cost: n, rows: {} } }); keepY(draw); toast("Got it. That's the plan."); }
      else if (t.dataset.fixtrade) { const { fixtrade: id, job } = t.dataset, j = J?.id === job ? J : H.jobs.find((x) => x.id === job), { src, note: _n, ...c } = j.costs.find((x) => x.id === id), patch = { spend: { ...c, trade: t.value } }; put(J?.id === job ? await save(patch) : await io.save(job, patch)); if (c.who && c.kind !== "labor") H.co = await io.company({ store: { k: payKey(c.who), kind: c.kind, trade: t.value } }); keepY(draw); toast(c.who && c.kind !== "labor" ? `Got it. ${c.who} goes on ${t.value.toLowerCase()} from now on.` : "Got it"); }
      else if (t.dataset.along) { await save({ along: { [t.dataset.along]: +t.value }, ...freeze() }); keepY(draw); }
      else if (t.id === "bank" && t.files[0]) await takeBank(t.files[0]);
      else if (t.id === "j-billed") { await save({ billedAt: t.value }); keepY(draw); toast("Saved"); }
      else if (t.id === "j-owes") { await save({ owes: t.value }); toast("Saved"); }
      else if (t.dataset.hide) { const n = cash(t.value); if (n === null) return toast("Type it like 85,000."); H.co = await io.company({ books: { sort: { [t.dataset.hide]: { in: "none", amt: n } } } }); keepY(draw); toast("Saved"); }
      else if (t.dataset.b) { const k = t.dataset.t, li = t.closest("li"), row = { ...(J.budget?.rows?.[k] || {}) }; for (const i of li.querySelectorAll("[data-b]")) if ("home" in i.dataset) (row.home = { ...row.home })[i.dataset.b] = i.value; else row[i.dataset.b] = i.value; await save({ budget: { rows: { [k]: row } } }); tally(); }
      else if (t.id === "b-op") { await save({ budget: { op: t.value } }); t.value = budget(J, H.co).op; tally(); }
      else if (t.id === "b-add" && t.value) { await save({ budget: { rows: { [t.value]: {} } } }); keepY(draw); }
      else if (t.id === "logo" && t.files[0]) { H.co = await io.company({ logo: await shrink(t.files[0]) }); keepY(draw); toast("Looks good"); }
      else if (t.dataset.co) { const [k, sub] = t.dataset.co.split("."); H.co = await io.company(sub ? { keep: { [sub]: t.value } } : { [k]: t.value }); if (k === "goal") t.value = H.co.goal ? (+H.co.goal).toLocaleString("en-US") : ""; else t.value = sub ? H.co.keep[sub] : H.co[k]; const m = $("#mini .lh"); if (m && k !== "goal") m.outerHTML = letter(H.co); toast("Saved"); }
      else if (t.id === "file" && t.files[0]) await takeWalk(t.files[0]);
      else if (t.id === "f-who") { const o = whoFrom(t.value); if (o.address && !$("#f-address").value.trim()) { $("#f-address").value = o.address; t.value = whoLine({ ...o, address: "" }); } }
      else if (t.id === "scope" && t.files.length) { const fs = [...t.files]; t.value = ""; await takeScope(fs); }
      else if (t.dataset.ftrade) { const i = +t.dataset.ftrade; await rescope(J.final.lines.map((l, k) => (k === i ? { ...l, trade: t.value } : l))); }
    } catch (x) { fail(x); }
  });
  const takeBank = async (f) => { if (f.size > 5e6) throw new Error("That file is too big. Pick a shorter stretch of dates."); bank = await f.text(); await load(false); };
  const takeWalk = async (f) => { const raw = await f.text(); $("#f-transcript").value = raw.replace(/^WEBVTT.*$/m, "").replace(/^\d+\s*$/gm, "").replace(/^[\d:.,]+\s*-->\s*[\d:.,]+.*$/gm, "").replace(/\n{2,}/g, "\n").trim(); keepDraft(); toast("Got it"); };
  // A file dropped anywhere on the page goes where it belongs: a bank file on Money, a recording's words on a new job walk.
  addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) e.preventDefault(); });
  addEventListener("drop", async (e) => { const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); try { if ($("#f-transcript") && /\.(txt|md|vtt|srt)$/i.test(f.name)) await takeWalk(f); else if (!J && view() === "money" && H.co.books?.share === undefined && !H.co.books?.closed && /\.(csv|txt)$/i.test(f.name)) await takeBank(f); else if (J && [...e.dataTransfer.files].every((x) => /\.pdf$/i.test(x.name))) await takeScope([...e.dataTransfer.files]); else toast(/\.pdf$/i.test(f.name) ? "Open the job it goes with first, then drop it in." : view() === "money" ? "I need the CSV file from your bank." : "I can read a text file here."); } catch (x) { fail(x); } });
  // The file stays on this computer. What's kept is the date, the store and the amount of each charge that could belong to a job.
  async function load(flip) {
    const r = read(flip), skip = H.co.stores || {}, before = (H.co.books.pile || []).length, seen = new Set(H.co.books.seen || []), fresh = r.rows.filter((x) => !seen.has(x.id)), have = new Set(logged(fresh, H.jobs)); H.co = await io.company({ books: { pile: r.rows.filter((x) => !skip[payKey(x.who)]?.skip ), ...(have.size ? { sorted: [...have] } : {}) } });
    keepY(draw); const n = H.co.books.pile.length - before; toast(n ? `${plural(n, "charge")} to sort${have.size ? `. ${have.size} already on a job` : ""}` : have.size ? "Those are all on a job already." : fresh.length ? "Nothing new. Those are all stores you skip." : "You've already sorted everything in that file.", 5000);
  }
  // Only the answers change while someone types, so the boxes keep their place.
  const tally = () => { if (tab !== "budget" || !$("#ans")) return; const b = budget(J, H.co); $("#ans").innerHTML = answer(b); for (const r of b.rows) { const li = [...app.querySelectorAll("[data-r]")].find((x) => x.dataset.r === r.trade); if (li) { li.querySelector(".share").innerHTML = keeps(r); li.querySelector(".lim").innerHTML = limits(r); for (const i of li.querySelectorAll("[data-b]")) if (i !== document.activeElement) i.value = "home" in i.dataset ? (r.home[i.dataset.b] ? r.home[i.dataset.b].toLocaleString("en-US") : "") : r[i.dataset.b] ? r[i.dataset.b].toLocaleString("en-US") : J.budget?.rows?.[r.trade]?.[i.dataset.b] === 0 ? 0 : ""; } } };

  // ---------- find: every word said on every job ----------
  const D = document.createElement("dialog"); D.id = "find"; D.setAttribute("aria-label", "Find anything"); D.innerHTML = '<form method="dialog"><input id="q" type="search" placeholder="A name, a street, something they said" autocomplete="off" aria-label="Find anything"><button aria-label="Close">Close</button></form><div id="hits" aria-live="polite"></div>'; document.body.append(D);
  let asked = 0, wait = 0;
  const hits = (list, q) => { let last = ""; $("#hits").innerHTML = list.length ? `<ul>${list.map((h) => { const head = h.id === last ? "" : `<b>${esc(h.name)}</b>`; last = h.id; return `<li><a href="#job-${h.id}" data-step="${h.step}">${head}${h.text ? `<span><i>${esc(h.where)}</i>${esc(h.text)}</span>` : ""}</a></li>`; }).join("")}</ul>` : `<p class="mute">${q ? "Nobody said that on any job." : ""}</p>`; };
  const openFind = () => { if (D.open || !H || !(H.open || H.admin)) return; $("#q").value = ""; hits([], ""); D.showModal(); $("#q").focus(); };
  D.addEventListener("input", () => { clearTimeout(wait); const q = $("#q").value.trim(), me = ++asked; wait = setTimeout(async () => { try { const r = q ? await io.find(q) : []; if (me === asked) hits(r, q); } catch (e) { if (me === asked) $("#hits").innerHTML = `<p class="mute">${esc(e.message)}</p>`; } }, 160); });
  D.addEventListener("click", (e) => { const a = e.target.closest("a"); if (e.target === D) D.close(); if (!a) return; jump = a.dataset.step; D.close(); if (a.getAttribute("href") === location.hash) { e.preventDefault(); if (jump) { tab = jump; draw(true); } jump = ""; } });
  D.addEventListener("keydown", (e) => { const all = [...D.querySelectorAll("#hits a")], i = all.indexOf(document.activeElement); if (e.key === "ArrowDown") { e.preventDefault(); (all[i + 1] || all[0])?.focus(); } else if (e.key === "ArrowUp") { e.preventDefault(); (i > 0 ? all[i - 1] : $("#q")).focus(); } else if (e.key === "Enter" && e.target.id === "q") { e.preventDefault(); all[0]?.click(); } });
  document.addEventListener("click", (e) => { if (e.target.closest("[data-find]")) openFind(); });
  addEventListener("keydown", (e) => { if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) { e.preventDefault(); openFind(); } });

  // Once a week it remembers where every live job stood, so it can say what moved. Nobody has to press anything.
  const snap = () => { const b = H?.co?.books || {}; if (!H.open || H.admin || b.closed || b.share !== undefined || boot !== null) return; const W = week(real(), H.co); const was1 = (H.co.weeks || []).at(-1); if (!W.known || (was1 && daysFrom(was1.at) < 7)) return; io.company({ week: stampWeek(W, "", "") }).then((co) => { const seen = H.co.weeks; H.co = { ...co, weeks: seen?.length ? seen : co.weeks }; }).catch(() => {}); };

  async function route() {
    const id = location.hash.match(/^#job-(\w+)$/)?.[1], from = J?.id; error = editing = adding = focus = copied = ""; blankSay(); if (S.open) S.close();
    try {
      if (id) { if (J?.id !== id) J = await io.get(id); H ||= await io.home(); if (!J) throw new Error("gone"); tab = jump || "file"; jump = ""; }
      else { J = null; H = { ...(await io.home()), last: H?.last }; R = H.rhythm; board = H.board; if (boot === null && H.open && H.seat !== false && !H.admin) { if (!H.co.welcomed) boot = first = 0; else if (!H.co.met) boot = first = STEPS.indexOf("mix"); } }
      await glide(id || from); if (!id) { locate(); snap(); }
    } catch (e) { J = null; app.innerHTML = `<p class="wait">${esc(e.message === "gone" ? "That job isn't here anymore." : e.message)}<br><br><a href="#home">Back to the Job Board</a></p>`; }
  }
  addEventListener("hashchange", () => { route(); beat(900); });

  // ---------- the rest of the team: who else is in, and what they've changed, without reloading ----------
  function showHere() {
    if (!io.pulse) return; for (const x of app.querySelectorAll(".here")) x.remove();
    const say = (l, at) => { const s = document.createElement("span"); s.className = "here"; s.textContent = l.map((x) => nick(x.who)).join(" and ") + (l.length > 1 ? " are" : " is") + at; return s; };
    if (J) { const l = here.filter((x) => x.job === J.id); if (l.length) app.querySelector(".who")?.append(say(l, " in this job too")); return; }
    for (const a of app.querySelectorAll("[data-house]")) { const l = here.filter((x) => x.job === a.dataset.house); if (l.length) a.append(say(l, " in here")); }
  }
  const still = () => !busy && !dirty && !S.open && !D.open && boot === null && !editing && !adding && !note && !app.querySelector("[data-sure],button:disabled,.live") && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  let clock = 0, beating = false;
  function beat(ms) { if (!io.pulse) return; clearTimeout(clock); clock = setTimeout(async () => {
    if (document.hidden) return; if (beating) return beat(1500); beating = true; const id = J?.id || "";
    try {
      const r = await io.pulse(id); if ((J?.id || "") !== id) return; here = r.here; const quiet = still();
      if (id && r.job === null) { toast("Someone deleted this job.", 6000); location.hash = "home"; return; }
      if (id && r.job > (J.rev || 0) && quiet) { const j = await io.get(id); if (J?.id === id && still() && j.rev > (J.rev || 0)) { J = j; keepY(draw); } }
      if (!id && r.board !== board && quiet) { const h = await io.home(); if (!J && still()) { H = { ...h, last: H.last }; R = H.rhythm; board = h.board; keepY(draw); } }
      showHere();
    } catch (e) { if (e.status === 403 && H?.open) { J = null; toast("Your access changed.", 6000); if (location.hash && location.hash !== "#home") location.hash = "home"; else route(); } }
    finally { beating = false; beat(here.length ? 8000 : 30000); }
  }, ms); }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) beat(300); });
  (async () => { try { H = await io.home(); R = H.rhythm; const out = $("#back");
    if (H.only && !H.admin && out) { out.textContent = "Sign out"; out.onclick = async (e) => { e.preventDefault(); await io.signOut().catch(() => {}); location.href = io.door; }; } // nothing else in the portal is theirs
    board = H.board; await route(); beat(1200); } catch (e) { app.innerHTML = `<p class="wait">${esc(e.message)}</p>`; } })();
  return { refresh: route };
}
