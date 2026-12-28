// Second Chair: the screens for a signed job's money (Job costs, Getting paid) and the week's money check. The math is jobcost.js and money.js. Clicks are handled in desk.js.
import { KEEP, localDay } from "./logic.js";
import { WHO, KINDS, bottom, planOf, owed, hourOf, doneOf, upTo, verdict, floorOf, payerOf, yourNumber } from "./money.js";
import { ALONG, JOBWIDE, live, planNow, drift, reason, week, isLive, payKey } from "./jobcost.js";

export function costview({ esc, usd, plural, nice, fold, val, pct, line, dollars }) {
  const short = (v) => { const d = new Date(v + "T12:00"); return isNaN(d) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
  const cash = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const seg = (what, now, all, act) => `<div class="seg" role="group" aria-label="${what}">${all.map(([k, t]) => `<button type="button" data-do="${act}" data-v="${k}" aria-pressed="${now === k}">${t}</button>`).join("")}</div>`;

  // ---------- one line about where a live job is headed ----------
  function said(L, j) {
    if (L.done) return verdict(bottom(j, L.co), j);
    const why = reason(L), gap = L.hoped !== null && L.left !== null ? L.hoped - L.left : 0;
    if (!L.base) return { tone: "ask", head: L.spent.all ? `${usd(L.spent.all)} spent so far` : "What did you plan on spending?", text: "Give me the budget and I'll hold every cost up against it." };
    if (L.left === null) return { tone: "ask", head: `Headed for ${usd(L.headed)} in cost`, text: `${why || `You planned on ${usd(L.planned)}.`} ${L.price ? "Put your overhead in and I'll tell you what's left." : "Put the price on it and I'll tell you what's left."}` };
    const lose = L.left < -0.5, head = lose ? `Headed to lose ${usd(-L.left)}` : `Headed to keep ${usd(L.left)}`;
    const text = !L.spent.all ? "That's the plan, after overhead. Put costs in as they land and I'll keep it honest." : why ? `${why}${gap > 0.5 ? ` You planned on ${L.hoped < 0 ? `losing ${usd(-L.hoped)}` : `keeping ${usd(L.hoped)}`}.` : ""}` : gap < -0.5 ? `That's ${usd(-gap)} better than you planned.` : "After overhead. Every trade is inside its number.";
    return { tone: lose ? "loss" : L.bad.length ? "thin" : "good", head, text };
  }
  const less = (n) => (Math.abs(n) < 0.5 ? "$0" : n < 0 ? "+" + usd(-n) : "-" + usd(n));
  const look = (j, co) => Object.assign(live(j, co), { co });
  const card = (j, co) => { const v = said(look(j, co), j); return v ? `<button class="keepline ${v.tone}" data-do="tab" data-v="costs"><b>${esc(v.head)}</b><span>${esc(v.text)}</span></button>` : ""; };
  function sums(j, co) {
    const L = look(j, co), v = said(L, j), X = L.X;
    return `<div class="verdict ${v.tone}"><h2>${esc(v.head)}</h2><p class="lead">${esc(v.text)}</p></div>
      ${L.base || L.done ? `<dl class="stats sum">${L.price ? line(X.count ? `Price, with ${plural(X.count, "extra")} they signed` : "Price, before tax", usd(L.price)) : ""}${L.done ? line("What it really cost", "-" + usd(L.headed)) : line("Spent so far", less(L.spent.all)) + line("Still to spend", less(L.togo))}${L.left !== null ? line(`Its share of overhead, ${pct(L.n.share * 100)}`, "-" + usd(L.share)) + line(L.done ? "What's left" : "What you're headed for", usd(L.left), "total") : ""}</dl>
      ${L.margin !== null && L.signedAt !== null ? `<p class="lead">${L.done ? `It came in at a ${pct(L.margin)} margin before overhead.` : `That's a ${pct(L.margin)} margin before overhead.`} ${Math.abs(L.margin - L.signedAt) >= 0.1 ? `You planned on ${pct(L.signedAt)}.` : "Right where you planned it."}</p>` : ""}${!L.done && L.extra > 0.5 ? `<p class="mute">I put ${usd(L.extra)} on it because your jobs usually run over.</p>` : ""}` : ""}
      ${X.open && !L.done ? `<p class="nosay">${usd(X.waiting)} of extra work isn't signed, so none of it is counted.</p>` : ""}`;
  }

  // ---------- job costs ----------
  const trades = (L, now) => { const mine = L.rows.map((r) => r.trade).filter((t) => t !== JOBWIDE), rest = Object.keys(KEEP).filter((t) => !mine.includes(t)), o = (t) => `<option ${t === now ? "selected" : ""}>${esc(t)}</option>`; return mine.length ? `<optgroup label="On this job">${mine.map(o).join("")}</optgroup><optgroup label="Everything else">${rest.map(o).join("")}</optgroup>` : rest.map(o).join(""); };
  function spendForm(L, co, was, c = {}) {
    const hour = hourOf(co), kind = c.kind || "material", neg = c.amount < 0;
    return `<form class="form spend" data-spend data-id="${c.id || ""}" data-kind="${kind}">${seg("What kind of cost", kind, Object.entries(KINDS), "kind")}
      <div class="row three"><label class="hrs" ${kind === "labor" && hour ? "" : "hidden"}>Crew hours<input id="s-hours" inputmode="decimal" value="${esc(val(c.hours))}" autocomplete="off"></label><label class="amt-in" ${kind === "labor" && hour && !(c.id && !c.hours) ? "hidden" : ""}>How much<input id="s-amount" inputmode="text" value="${c.id ? esc((neg ? "-" : "") + val(Math.abs(c.amount))) : ""}" placeholder="$" autocomplete="off"></label>
      ${L.whole && L.base ? "" : `<label>Trade<select id="s-trade">${trades(L, c.trade || was.trade || "")}</select></label>`}<label>${kind === "labor" ? "Who" : "Paid to"}<input id="s-who" value="${esc(c.who || "")}" maxlength="60" autocomplete="off"></label></div>
      <div class="row spend-end"><label>On<input type="date" id="s-at" value="${esc(c.at || was.at || localDay())}" max="${localDay()}"></label><label class="tick"><input type="checkbox" id="s-open" ${c.open ? "checked" : ""}><span>Not paid yet</span></label><button class="go">${c.id ? "Save it" : "Add it"}</button></div>
      ${hour ? `<p class="mute hrs" ${kind === "labor" ? "" : "hidden"}>An hour of crew costs you $${hour.toFixed(2)}, so hours are all I need.</p>` : ""}${c.id ? `<div class="acts"><button type="button" class="text" data-do="stopedit">Never mind</button><button type="button" class="text" data-do="dropspend" data-id="${c.id}">Take it off</button></div>` : ""}</form>`;
  }
  // Each trade as a bar: what's spent, against what it was planned at. The notch is the plan.
  const bar = (r) => { const top = Math.max(r.planned, r.headed, r.spent.all, 1), w = (n) => Math.max(0, Math.min(100, (n / top) * 100)).toFixed(1) + "%"; return `<i class="bar" aria-hidden="true" style="--s:${w(Math.min(r.spent.all, r.planned || r.spent.all))};--x:${w(r.spent.all)};--h:${w(r.headed)};--p:${w(r.planned)}"></i>`; };
  const tradeRow = (r, L) => { const over = L.bad.includes(r), name = r.trade === JOBWIDE ? "The whole job" : r.trade;
    return `<li class="${over ? "over" : ""}"><p><b>${esc(name)}</b><span>${r.planned ? `${usd(r.spent.all)} of ${usd(r.planned)}` : `${usd(r.spent.all)}, not in the plan`}</span></p>${bar(r)}<p>${L.done ? `<small>${over ? `${usd(r.over)} over` : r.spent.all < r.planned - 0.5 ? `${usd(r.planned - r.spent.all)} under` : ""}</small>` : `<select data-along="${esc(r.trade)}" aria-label="How far along is ${esc(name.toLowerCase())}">${ALONG.map(([k, t]) => `<option value="${k}" ${k === r.pct ? "selected" : ""}>${!k && r.spent.all ? "How far along?" : t}</option>`).join("")}</select><small>${over ? (r.pct === 100 ? `Went ${usd(r.over)} over` : `Headed ${usd(r.over)} over`) : r.pct === 100 && r.headed < r.planned - 0.5 ? `Came in ${usd(r.planned - r.headed)} under` : ""}</small>`}</p></li>`; };
  const costRow = (c, L) => `<li class="split"><button class="plain" data-do="editspend" data-id="${c.id}"><span>${esc(c.who || (c.kind === "labor" ? "Crew" : KINDS[c.kind]))}<small>${esc([short(c.at), L.whole ? "" : c.trade || "General", c.hours ? plural(c.hours, "hour") : KINDS[c.kind].toLowerCase()].filter(Boolean).join(", "))}</small></span></button><span class="amount"><b>${cash(c.amount)}</b>${c.open ? `<button class="text" data-do="paidup" data-id="${c.id}">Mark it paid</button>` : ""}</span></li>`;

  // Extra work: price it, get the yes, then it counts. The page the homeowner signs is one tap.
  const YES = { homeowner: ["They signed", "Signed", "Waiting on a signature"], insurance: ["They approved it", "Approved", "Waiting on approval"] };
  const extraForm = (j, L, x = {}) => { const from = x.from || (payerOf(j) === "insurance" ? "insurance" : "homeowner"); return `<form class="form" data-extra data-id="${x.id || ""}"><label>What's changing<textarea id="x-what" rows="2" maxlength="400" placeholder="Move the laundry outlet to the far wall">${esc(x.what || "")}</textarea></label>
      <div class="row">${dollars("x-cost", "What it costs you", Math.abs(x.cost || 0) || "")}${dollars("x-price", "What they pay", Math.abs(x.price || 0) || "")}</div><p id="x-out" class="lead" aria-live="polite"></p>
      <div class="row">${L.whole && L.base ? "" : `<label>Trade<select id="x-trade">${trades(L, x.trade || "")}</select></label>`}<label>Who says yes<select id="x-from"><option value="homeowner" ${from === "homeowner" ? "selected" : ""}>The homeowner</option><option value="insurance" ${from === "insurance" ? "selected" : ""}>The insurance company</option></select></label></div>
      <label class="tick"><input type="checkbox" id="x-less" ${x.price < 0 || x.cost < 0 ? "checked" : ""}><span>This takes work off the job</span></label>
      <div class="acts"><button class="go">${x.id ? "Save it" : "Add it"}</button><button type="button" class="text" data-do="stopedit">Never mind</button>${x.id ? `<button type="button" class="text" data-do="dropextra" data-id="${x.id}">Take it off</button>` : ""}</div></form>`; };
  // What a change leaves. The lowest safe price only shows on work the homeowner pays for, because an insurance price isn't theirs to raise.
  function tryExtra(cost, price, from, co) { const n = yourNumber(co); if (!(cost > 0) || !n) return ""; const f = floorOf(cost, n), left = price > 0 ? price - cost - price * n.share : null; return [left !== null && (left < -0.5 ? `You'd lose ${usd(-left)} on it after overhead.` : `You'd keep ${usd(left)} after overhead.`), from !== "insurance" && f && (left === null || left < -0.5) && `Don't go under ${usd(upTo(f))}.`].filter(Boolean).join(" "); }
  function extras(j, L, editing, adding) {
    const xs = j.extras || [];
    return `<section class="sect"><h2>Extra work</h2>${xs.length ? `<ul class="list extras">${xs.map((x) => editing === x.id ? `<li>${extraForm(j, L, x)}</li>` : `<li class="${x.state === "no" ? "out" : ""}"><div class="split"><span>${esc(x.what)}<small>${x.state === "yes" ? YES[x.from][1] + (x.saidAt ? " " + nice(x.saidAt) : "") : x.state === "no" ? "They said no" : YES[x.from][2]}</small></span><span class="amount"><b>${cash(x.price || 0)}</b><small>costs you ${cash(x.cost || 0)}</small></span></div>${L.done ? "" : `<div class="acts">${x.state ? `<button class="text" data-do="extrais" data-id="${x.id}" data-v="">Change that</button>` : `<button data-do="extrais" data-id="${x.id}" data-v="yes">${YES[x.from][0]}</button><button class="text" data-do="extrais" data-id="${x.id}" data-v="no">They said no</button><button class="text" data-do="edit" data-id="${x.id}">Fix it</button>`}${x.from === "homeowner" && x.state !== "no" ? `<button class="text" data-do="changeorder" data-id="${x.id}">Change order PDF</button>` : ""}</div>`}</li>`).join("")}</ul>` : adding === "extra" ? "" : '<p class="lead">They want one more thing, or you opened a wall and found something. Price it here and get the yes before you do it.</p>'}
      ${L.done ? "" : adding === "extra" ? extraForm(j, L) : '<div class="acts"><button data-do="add" data-v="extra">Add extra work</button></div>'}</section>`;
  }
  // Closing a job by hand, for one whose costs were never written down as they came in.
  function closeForm(j, co) {
    const d = j.done || {}, isDone = !!doneOf(j), P = planOf(j, co), hour = hourOf(co);
    return `<form class="form" data-done><p class="lead">Ten minutes off your receipts. Three jobs off the same way and I'll tell you.</p>
        ${hour ? `<label>Crew hours<small>At ${"$" + hour.toFixed(2)} an hour, I'll work out the labor.</small><input id="d-hours" inputmode="decimal" value="${esc(val(d.hours))}"></label>` : ""}
        <div class="row">${[["labor", "Labor"], ["material", "Material"], ["sub", "Subs"], ["other", "Everything else"]].map(([k, t]) => dollars("d-" + k, t, d[k], "$", !isDone && P[k] ? `Planned ${usd(P[k])}` : d.plan?.[k] ? `Planned ${usd(d.plan[k])}` : "")).join("")}</div>
        <div class="acts"><button class="go">${isDone ? "Save it" : "Close it out"}</button>${isDone ? '<button type="button" class="text" data-do="reopen">Open it back up</button>' : ""}</div></form>`;
  }
  function costs(j, co, at) {
    const L = look(j, co), list = [...(j.costs || [])].sort((a, b) => b.at.localeCompare(a.at) || +b.id.slice(1) - +a.id.slice(1)), D = drift(j, co), c = list.find((x) => x.id === at.editing), P = L.base ? null : planOf(j, co), unpaid = list.filter((x) => x.open), logged = list.length > 0;
    return `<div id="sums" aria-live="polite">${sums(j, co)}</div>
      ${!L.base && !L.done ? `<div class="form cost-in"><label>What you planned on it costing, all in<input id="j-plan" inputmode="decimal" placeholder="$" autocomplete="off"></label><button type="button" class="text" data-do="tab" data-v="budget">${P.open ? `Finish the budget. ${plural(P.open, "trade has", "trades have")} no number` : "Do it by trade in the budget"}</button></div>` : ""}
      ${D ? `<p class="nosay">${j.plan.from === "typed" ? `Your budget is filled in now, at ${usd(D.cost)}.` : `The budget changed since they signed. It was ${usd(j.plan.cost)}, and now it's ${usd(D.cost)}.`} <button class="text" data-do="replan">${j.plan.from === "typed" ? "Track it trade by trade" : "Measure against the new one"}</button></p>` : ""}
      ${L.done && !j.done.log ? "" : `<section class="sect"><h2>${c ? "Fix this cost" : "Add a cost"}</h2>${spendForm(L, co, at.was, c)}</section>`}
      ${L.rows.length ? `<section class="sect"><h2>${L.whole && L.base ? "How far along is it?" : "Trade by trade"}</h2><ul class="trades">${L.rows.map((r) => tradeRow(r, L)).join("")}</ul></section>` : ""}
      ${unpaid.length ? `<p class="lead tip"><b>${usd(L.spent.open)} not paid yet,</b> on ${plural(unpaid.length, "bill")}.</p>` : ""}
      ${extras(j, L, at.editing, at.adding)}
      ${logged ? fold("spent", `All ${plural(list.length, "cost")}`, `<ul class="list owed">${list.map((x) => costRow(x, L)).join("")}</ul>`) : ""}
      ${logged || j.done?.log ? `<div class="acts end">${L.done ? '<button class="text" data-do="reopen">Open it back up</button>' : `<button data-do="closeout" class="${L.finished ? "go" : ""}">Job's done. Close it out</button>`}</div>` : fold("close", L.done ? "What it really cost" : "Already done? Close it out", closeForm(j, co))}`;
  }

  // ---------- getting paid ----------
  function paid(j) {
    const O = owed(j), ins = payerOf(j) === "insurance", what = { deductible: "Deductible", held: "What they held back" };
    return `${O.due > 0.5 ? `<div class="verdict ${O.late || O.days >= 30 ? "loss" : "good"}"><h2>${usd(O.due)} still owed</h2><p class="lead">${O.late ? "The work is done and it hasn't been billed." : O.days ? `${plural(O.days, "day")} since you billed it.` : O.billed ? "Billed today." : "Not billed yet."}</p></div>` : +j.price > 0 ? '<div class="verdict good"><h2>Paid in full</h2></div>' : '<p class="lead">Put the price on it first.</p>'}
      ${ins && O.due > 0.5 && (O.deductible || O.held) ? `<dl class="stats sum">${O.first > 0.5 ? line("From the insurance company", usd(O.first)) : ""}${O.deductible > 0.5 ? line("Deductible, from the homeowner", usd(O.deductible)) : ""}${O.held > 0.5 ? line("Held back until it's done", usd(O.held)) : ""}</dl>` : ""}
      <div class="who-pays"><p class="mute">Who's paying?</p>${seg("Who's paying", payerOf(j), [["homeowner", "Homeowner"], ["insurance", "Insurance"]], "pays")}</div>
      <div class="form"><div class="row"><label>Work finished on<input type="date" id="j-finished" value="${esc(j.finishedAt || "")}" max="${localDay()}"></label><label>Billed on<input type="date" id="j-billed" value="${esc(j.billedAt || "")}" max="${localDay()}"></label></div>
        ${ins ? `<div class="row">${dollars("j-deductible", "The deductible", j.deductible, "$", "The homeowner pays you this part.")}${dollars("j-held", "Held back until it's done", j.held, "$", "Depreciation, on most papers.")}</div>` : ""}
        <label>Who owes the rest<select id="j-owes">${Object.entries(WHO).map(([k, t]) => `<option value="${k}" ${O.who === k ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
      ${O.due > 0.5 ? `<section class="sect"><h2>A check came in</h2><form class="form" data-pay><div class="row ${ins ? "three" : ""}"><label>How much<input id="p-amount" inputmode="decimal" placeholder="$" autocomplete="off"></label><label>On<input type="date" id="p-at" value="${localDay()}" max="${localDay()}"></label>${ins ? `<label>What for<select id="p-what"><option value="">Their check</option>${Object.entries(what).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label>` : ""}</div><div class="acts"><button class="go">Add it</button></div></form></section>` : ""}
      ${j.pay?.length ? `<ul class="list feed">${j.pay.map((p) => `<li class="split"><span>${cash(p.amount)}<small>${esc([what[p.what], nice(p.at)].filter(Boolean).join(", "))}</small></span><button class="text" data-do="droppay" data-id="${p.id}">Remove</button></li>`).join("")}</ul>` : ""}
      <section class="sect"><h2>The completion form</h2><p class="lead">One page the homeowner signs to say the work is done.${ins ? " Send it in with your last bill, because the money they held back waits on it." : ""}</p><div class="acts"><button data-do="completion">Completion form PDF</button></div></section>`;
  }

  // ---------- the week ----------
  function weekPage(H, jobs, bad) {
    const co = H.co, W = week(jobs, co), n = yourNumber(co), b = co.books || {}, mine = !b.closed && b.share === undefined, last = W.last, gap = W.left !== null ? W.left - W.hoped : 0, count = W.rows.length;
    const top = !count ? `<div class="number"><h1>No live jobs right now</h1><p class="lead">When somebody signs, their job shows up here and I'll watch the money on it.</p></div>` : W.left === null ? `<div class="number"><h1>${plural(count, "live job")}</h1><p class="lead">${n ? "None of them has a budget to measure against yet." : "Put your overhead in and I'll tell you what each one leaves."}</p></div>`
      : `<div class="number"><p class="when">${W.known === count ? (count === 1 ? "Your live job is" : `Your ${count} live jobs are`) : `${W.known} of your ${count} live jobs are`} headed to ${W.left < 0 ? "lose" : "keep"}</p><h1 class="huge ${W.left < 0 ? "loss" : ""}">${usd(Math.abs(W.left))}</h1><p class="lead">After overhead. ${gap < -0.5 ? `That's ${usd(-gap)} less than you planned.` : gap > 0.5 ? `That's ${usd(gap)} more than you planned.` : "Right on plan."}${W.spent ? ` ${usd(W.spent)} went out in the last seven days.` : ""}</p></div>`;
    const todo = W.todo.slice(0, 8), more = W.todo.length - todo.length, job = ({ j, L, moved }) => `<li class="${L.left < 0 && L.left !== null ? "over" : ""}"><a href="#job-${j.id}" data-tab="costs"><p><b>${esc(j.name || "No name yet")}</b><span>${L.left === null ? (L.base ? `Headed for ${usd(L.headed)}` : "No budget yet") : `${L.left < 0 ? "Loses" : "Keeps"} ${usd(Math.abs(L.left))}`}</span></p>${bar({ planned: L.planned, headed: L.headed, spent: L.spent })}<p><small>${L.base ? `${usd(L.spent.all)} of ${usd(L.planned)} spent` : `${usd(L.spent.all)} spent`}</small><small>${moved ? `${moved < 0 ? "Down" : "Up"} ${usd(Math.abs(moved))} since ${short(last.at)}` : ""}</small></p></a></li>`;
    const after = last && last.bank !== "" ? last.bank - (last.bills || 0) - W.bills : null;
    return `${top}${bad}
      ${todo.length ? `<section class="sect"><h2>${W.todo.length === 1 ? "One thing needs you" : `${W.todo.length} things need you`}</h2><ul class="list needs">${todo.map((t) => `<li><a href="#job-${t.id}" data-tab="${t.tab}"><b>${esc(t.name)}</b><span>${esc(t.head)}.</span>${t.text ? `<small>${esc(t.text)}</small>` : ""}</a></li>`).join("")}</ul>${more ? `<p class="mute">Those come first. ${more} more after that.</p>` : ""}</section>` : count ? '<p class="lead tip"><b>Nothing needs you.</b> No live job is off its plan by enough to stop for.</p>' : ""}
      ${count ? `<section class="sect"><h2>Every live job</h2><ul class="trades">${W.rows.map(job).join("")}</ul></section>` : ""}
      ${mine ? sorter(H, jobs) : ""}
      ${mine && (count || W.M.rows.length) ? `<section class="sect"><h2>Wrap up the week</h2><form class="form" data-week><p class="lead">${last ? `Last one was ${nice(last.at)}. ` : ""}Two numbers, once a week. I'll keep track of what moved.</p><div class="row">${dollars("w-bank", "In the bank today", W.since === 0 ? last.bank : "")}${dollars("w-bills", "Payroll and bills due in the next two weeks", W.since === 0 ? last.bills : "", "$", W.bills ? `Leave out the ${usd(W.bills)} of job bills in here already.` : "")}</div><div class="acts"><button class="go">That's the week</button></div></form>
        ${after !== null ? `<div class="verdict ${after < 0 ? "loss" : "good"}"><b>${after < 0 ? `${usd(-after)} short` : `${usd(after)} left`} once that's paid</b><p class="lead">${usd(last.bank)} in the bank${W.since ? ` on ${short(last.at)}` : ""}, less ${usd((last.bills || 0) + W.bills)} going out. ${W.M.total ? `${after < 0 ? "You need to collect. " : ""}${usd(W.M.total)} is owed to you.` : ""}</p></div>` : ""}</section>` : ""}`;
  }
  // Charges off a bank or card file, one at a time. Tap the job and it's a cost on that job.
  function sorter(H, jobs) {
    const pile = H.co.books?.pile || [], on = jobs.filter((j) => j.outcome === "signed" && (isLive(j) || j.done?.log)), x = pile[0], drop = `<button type="button" class="${pile.length ? "text" : ""}" data-do="bankfile">Open a bank or card file</button><input type="file" id="bank" accept=".csv,.txt,text/csv" hidden>`;
    if (!x) return `<section class="sect"><h2>Put your card charges on jobs</h2><p class="lead">Download the last month from your bank as a CSV and open it here. Then tap which job each charge was for.</p><p class="mute">The file is read on this computer. I keep the date, the store and the amount until you've sorted it, and nobody but you sees them.</p><div class="acts">${on.length ? drop : '<p class="mute">You need a signed job first.</p>'}</div></section>`;
    const m = H.co.stores?.[payKey(x.who)] || {};
    return `<section class="sect"><h2>Which job was this for?</h2><div class="deck sortit" data-charge="${x.id}"><p class="when">${plural(pile.length, "charge")} left</p><h3>${esc(x.who)}</h3><p class="amt">${cash(x.amount)}<span>${nice(x.at)}</span></p>
      <div class="opts">${on.slice(0, 8).map((j, i) => `<button data-key="${i + 1}" data-do="putcharge" data-id="${j.id}">${esc(j.name || "No name yet")}</button>`).join("")}<button class="text" data-do="nocharge">Not a job cost</button></div>
      <div class="form"><div class="row three"><label>Trade<select id="k-trade">${["", ...Object.keys(KEEP)].map((t) => `<option value="${t}" ${t === (m.trade || "") ? "selected" : ""}>${t || "General"}</option>`).join("")}</select></label><label>Kind<select id="k-kind">${["material", "sub", "other"].map((k) => `<option value="${k}" ${k === (m.kind || "material") ? "selected" : ""}>${KINDS[k]}</option>`).join("")}</select></label><label>How much of it<input id="k-amount" inputmode="decimal" value="${esc(val(x.amount))}" autocomplete="off"></label></div></div>
      <div class="acts"><button class="text" data-do="neverstore">Never ask about ${esc(x.who)}</button>${drop}</div></div></section>`;
  }
  return { costs, paid, card, sums, week: weekPage, tryExtra };
}
