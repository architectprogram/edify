// Second Chair: the screens for a signed job's money (Job costs, Getting paid) and the week's money check. The math is jobcost.js and money.js. Clicks are handled in desk.js.
import { KEEP, localDay } from "./logic.js";
import { WHO, KINDS, owed, hourOf, doneOf, payerOf, marginOf, budgetOf, offersOf, bucketsOf } from "./money.js";
import { ALONG, JOBWIDE, live, reason, week, isLive, payKey } from "./jobcost.js";
import { guessStore, notJob } from "./quick.js";

export function costview({ esc, usd, plural, nice, fold, val, pct, line, dollars }) {
  const short = (v) => { const d = new Date(v + "T12:00"); return isNaN(d) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
  const cash = (n) => (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const seg = (what, now, all, act) => `<div class="seg" role="group" aria-label="${what}">${all.map(([k, t]) => `<button type="button" data-do="${act}" data-v="${k}" aria-pressed="${now === k}">${t}</button>`).join("")}</div>`;

  // ---------- the budget: one number, and what's been spent of it ----------
  const deg = (n) => `${Math.round(n * 10) / 10}%`;
  const from = (B) => `${deg(B.pct)} of the ${usd(B.total)} estimate`;
  function said(L) {
    if (!L.budget) return { tone: "ask", head: L.used ? `${usd(L.used)} spent so far` : "What's the estimate total?", text: "Put it in and you've got your budget." };
    const low = L.margin < L.least - 0.05, m = `That leaves a ${deg(L.margin)} margin${low ? `, under your ${L.least}% floor` : ` against your ${deg(L.goal)}`}.`;
    if (L.done || L.finished) return { tone: L.over > 0.5 ? "loss" : "good", head: L.over > 0.5 ? `Went ${usd(L.over)} over budget` : L.left > 0.5 ? `Came in ${usd(L.left)} under budget` : "Came in right on budget", text: `${usd(L.used)} spent of ${usd(L.budget)}. ${m}` };
    if (L.over > 0.5) return { tone: "loss", head: `${usd(L.over)} over budget`, text: `${usd(L.used)} spent of ${usd(L.budget)}. ${m}` };
    return { tone: L.behind ? "thin" : "good", head: L.used ? `${usd(L.left)} left to spend` : `${usd(L.budget)} to spend`, text: L.used ? `${usd(L.used)} spent of your ${usd(L.budget)} budget. ${reason(L)}`.trim() : `${from(L)}.` };
  }
  const look = (j, co) => Object.assign(live(j, co), { later: new Set((j.extras || []).map((x) => x.src).filter(Boolean)) });
  // What's spent, against the budget. The notch is the budget.
  const bar = (L) => { const top = Math.max(L.budget, L.used, 1), w = (n) => Math.max(0, Math.min(100, (n / top) * 100)).toFixed(1) + "%"; return `<div class="whole ${L.over > 0.5 ? "over" : ""}"><i class="bar" aria-hidden="true" style="--s:${w(Math.min(L.used, L.budget))};--x:${w(L.used)};--h:${w(L.headed)};--p:${w(L.budget)}"></i><p><span>${usd(L.used)} spent</span><span>${usd(L.budget)} budget</span></p></div>`; };
  const card = (j, co) => { const v = said(live(j, co)); return `<button class="keepline main ${v.tone}" data-do="tab" data-v="costs"><b>${esc(v.head)}</b><span>${esc(v.text)}</span></button>`; };
  const answer = (L) => { const v = said(L); return `<div class="verdict ${v.tone}"><h2>${esc(v.head)}</h2><p class="lead">${esc(v.text)}</p></div>`; };
  // The two things that make the budget. In front until there's a budget, then folded away.
  const setup = (j, co) => { const B = budgetOf(j, co); return `<div class="form"><div class="row">${dollars("b-total", "Estimate total", j.price || (B.total ? Math.round(B.total) : ""), "$")}<label>Margin you want on this job<span class="pc"><input id="b-goal" inputmode="decimal" value="${B.goal}" autocomplete="off"></span></label></div>${j.tax ? '<p class="mute">Sales tax is in the total, because it\'s on your material receipts too.</p>' : ""}<div class="acts"><a class="text" href="#setup" data-open="shares">Change your trade percentages</a>${B.budget ? '<button type="button" class="text" data-do="pdf" data-v="budget">Budget as a PDF</button>' : ""}</div></div>`; };
  // Budgeted, spent, left: a row for every trade, labor first, then material.
  function tracker(j, co, L) {
    const K = bucketsOf(j, co), n = (x) => cash(Math.round(x)).replace("-$0", "$0"), left = (b, s) => { const x = Math.round(b) - Math.round(s); return !L.budget ? "" : x < 0 ? `<b class="warm">${n(-x)} over</b>` : `<b>${n(x)}</b>`; };
    const row = (t, b, s, cls = "", on = b) => `<tr class="${cls}"><th scope="row">${t}</th><td>${on || L.budget ? n(b) : ""}</td><td>${n(s)}</td><td>${left(b, s)}</td></tr>`;
    const part = (title, g) => (g.rows.length ? `<tbody><tr class="cap"><th colspan="4" scope="rowgroup">${title}</th></tr>${g.rows.map((r) => row(esc(r.trade || "No trade picked"), r.budget, r.spent)).join("")}${row(`All ${title.toLowerCase()}`, g.budget, g.spent, "sub")}</tbody>` : "");
    if (!K.set && !K.spent) return L.budget ? '<p class="mute">Drop in the approved scope and every trade gets its own budget here.</p>' : "";
    return `<section class="sect buckets"><table><thead><tr><th scope="col"><span class="sr">Trade</span></th><th scope="col">Budgeted</th><th scope="col">Spent</th><th scope="col">Left</th></tr></thead>${part("Labor", K.labor)}${part("Material", K.material)}<tbody>${K.other || K.spare > 0.5 ? row(K.set ? "Sales tax and surprises" : "Everything else", Math.max(0, K.spare), K.other, "sub") : ""}${row("The whole job", L.budget, L.used, "total")}</tbody></table>
      ${K.spare < -0.5 && L.budget ? `<p class="nosay">The trade budgets add up to ${usd(-K.spare)} more than this job can cost at ${deg(L.goal)}. Offer a little less somewhere.</p>` : ""}${K.set && j.final && !j.final.parts ? '<p class="mute">Your scope doesn\'t say how much is labor, so I guessed. Drop in the report with labor and material on the Final scope tab and these are exact.</p>' : ""}</section>`;
  }
  // The one box. They say it the way they'd say it out loud.
  const tellBox = (at, hint) => `<form class="tell" data-tell><input id="t-say" value="${esc(at.saying || "")}" placeholder="${esc(hint)}" aria-label="What did you spend, and on what?" autocomplete="off" enterkeyhint="done" maxlength="200">${at.mic ? `<button type="button" class="ear" data-do="ear" aria-label="Say it out loud"><svg viewBox="0 0 20 24" width="18" height="22" aria-hidden="true"><path d="M10 1a4 4 0 0 0-4 4v6a4 4 0 0 0 8 0V5a4 4 0 0 0-4-4zM2.5 10v1a7.5 7.5 0 0 0 15 0v-1M10 18.5V23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>` : ""}<button class="go">Add</button></form>${at.whose?.length ? `<div class="opts whose"><p class="lead">Which job?</p>${at.whose.slice(0, 8).map((j, i) => `<button data-key="${i + 1}" data-do="whose" data-id="${j.id}">${esc(j.name || "No name yet")}</button>`).join("")}</div>` : ""}${at.wage ? `<form class="tell wage" data-wage><label for="t-wage">What does an hour of crew cost you, with taxes and comp on top? I only ask once.</label><input id="t-wage" inputmode="decimal" placeholder="$" autocomplete="off"><button class="go">Save it</button></form>` : ""}`;
  // What it just did with that line.
  const receipt = (c, j, L, named) => (!c ? "" : `<div class="did" role="status"><p><b>${cash(c.amount)}</b> ${esc([c.hours ? plural(c.hours, "hour") : "", c.who].filter(Boolean).join(", ") || KINDS[c.kind])}${c.trade ? ` for ${esc(c.trade.toLowerCase().replace("hvac", "HVAC"))}` : ""}${named ? `, on ${esc(j.name)}` : ""}</p><button class="text" data-do="undo" data-id="${c.id}" data-job="${j.id}">Undo</button></div>`);

  // ---------- the job's money ----------
  const tradeAsk = (k) => (k === "material" ? "Material for" : k === "labor" ? "Labor for" : "For");
  // Labor or material, which trade, how much. Everything else about it can wait.
  function spendForm(j, co, was, c = {}) {
    const kind = c.kind || was.kind || "labor", now = c.id ? c.trade || "" : "", mine = offersOf(j, co).rows.map((r) => r.trade), all = [...mine, ...Object.keys(KEEP).filter((t) => !mine.includes(t))], kinds = [["labor", "Labor"], ["material", "Material"], ...(["sub", "other"].includes(c.kind) ? [[c.kind, KINDS[c.kind]]] : [])], opt = (v, t, on) => `<option value="${esc(v)}" ${on ? "selected" : ""}>${esc(t)}</option>`;
    return `<form class="form spend" data-spend data-id="${c.id || ""}"><div class="row three"><label>What was it<select id="s-kind">${kinds.map(([k, t]) => opt(k, t, k === kind)).join("")}</select></label>
      <label><span id="s-for">${tradeAsk(kind)}</span><select id="s-trade">${opt("", c.id ? "No trade" : "Pick a trade", !now)}${all.map((t) => opt(t, t, t === now)).join("")}</select></label>
      <label>How much<input id="s-amount" inputmode="decimal" value="${c.id ? esc((c.amount < 0 ? "-" : "") + val(Math.abs(c.amount))) : ""}" placeholder="$" autocomplete="off"></label></div>
      ${fold(c.id ? "s-fix" : "s-more", "Who, when and paid or not", `<div class="form"><div class="row"><label>Paid to<input id="s-who" value="${esc(c.who || "")}" maxlength="60" autocomplete="off"></label><label>On<input type="date" id="s-at" value="${esc(c.at || localDay())}" max="${localDay()}"></label></div><label class="tick"><input type="checkbox" id="s-open" ${c.open ? "checked" : ""}><span>Not paid yet</span></label></div>`)}
      <div class="acts"><button class="go">${c.id ? "Save it" : "Add expense"}</button>${c.id ? `<button type="button" class="text" data-do="stopedit">Never mind</button><button type="button" class="text" data-do="dropspend" data-id="${c.id}">Take it off</button>` : ""}</div></form>`;
  }
  const costRow = (c, L) => `<li class="split"><button class="plain" data-do="editspend" data-id="${c.id}"><span>${esc(c.who || (c.kind === "labor" ? "Crew" : KINDS[c.kind]))}<small>${esc([c.trade, c.hours ? plural(c.hours, "hour") : c.kind === "labor" ? "labor" : KINDS[c.kind].toLowerCase(), short(c.at)].filter(Boolean).join(", "))}</small></span></button><span class="amount"><b>${cash(c.amount)}</b>${c.open ? `<button class="text" data-do="paidup" data-id="${c.id}">Mark it paid</button>` : ""}${L.done || c.amount < 0 || L.later.has(c.id) ? "" : `<button class="text" data-do="billit" data-id="${c.id}">Bill it later</button>`}</span></li>`;

  // Extra work: price it, get the yes, then it counts. The page the homeowner signs is one tap.
  const YES = { homeowner: ["They signed", "Signed", "Not sent yet", "Sent, waiting on a signature"], insurance: ["They approved it", "Approved", "Not sent yet", "Sent, waiting on approval"] };
  const extraForm = (j, L, x = {}) => { const from = x.from || (payerOf(j) === "insurance" ? "insurance" : "homeowner"); return `<form class="form" data-extra data-id="${x.id || ""}"><label>What's changing<input id="x-what" maxlength="400" placeholder="Move the laundry outlet to the far wall" value="${esc(x.what || "")}" autocomplete="off"></label>
      <div class="row">${dollars("x-cost", "What it costs you", Math.abs(x.cost || 0) || "")}${dollars("x-price", "What they pay", Math.abs(x.price || 0) || "")}</div><p id="x-out" class="lead" aria-live="polite"></p>
      ${fold("x-more", "More", `<div class="form"><div class="row"><label>Who says yes<select id="x-from"><option value="homeowner" ${from === "homeowner" ? "selected" : ""}>The homeowner</option><option value="insurance" ${from === "insurance" ? "selected" : ""}>The insurance company</option></select></label></div>
      <label class="tick"><input type="checkbox" id="x-less" ${x.price < 0 || x.cost < 0 ? "checked" : ""}><span>This takes work off the job</span></label></div>`)}
      <div class="acts"><button class="go">${x.id ? "Save it" : "Add it"}</button><button type="button" class="text" data-do="stopedit">Never mind</button>${x.id ? `<button type="button" class="text" data-do="dropextra" data-id="${x.id}">Take it off</button>` : ""}</div></form>`; };
  // Extra work is budgeted at the job's own percentage. One that comes in light is fine, as long as the whole job still holds.
  function tryExtra(cost, price, from, co, L) {
    const add = price > 0 ? Math.round((price * (100 - L.goal)) / 100) : 0; if (!add) return "";
    const short = cost > 0 ? cost - add : 0, all = L.budget && cost > 0 ? marginOf(L.total + price, L.headed + cost) : null;
    return [`Adds ${usd(add)} to the budget.`, short > 0.5 && `It costs ${usd(short)} more than that, so the rest of the job has to cover it.`, all !== null && all < L.least - 0.05 && `The whole job would be at ${deg(all)}, under your ${L.least}% floor.`].filter(Boolean).join(" ");
  }
  const extraRow = (x, j, L, editing) => (editing === x.id ? `<li>${extraForm(j, L, x)}</li>` : `<li class="${x.state === "no" ? "out" : ""}"><div class="split"><span>${esc(x.what)}<small>${x.state === "yes" ? YES[x.from][1] + (x.saidAt ? " " + nice(x.saidAt) : "") : x.state === "no" ? "They said no" : YES[x.from][x.state === "sent" ? 3 : 2]}${x.state !== "no" && !x.cost && x.price > 0 ? ". No cost on it yet" : ""}</small></span><span class="amount"><b>${cash(x.price || 0)}</b></span></div>${L.done ? "" : `<div class="acts">${x.state && x.state !== "sent" ? `<button class="text" data-do="extrais" data-id="${x.id}" data-v="">Change that</button>` : `${x.state ? "" : `<button class="text" data-do="extrais" data-id="${x.id}" data-v="sent">I sent it</button>`}<button class="text" data-do="extrais" data-id="${x.id}" data-v="yes">${YES[x.from][0]}</button><button class="text" data-do="extrais" data-id="${x.id}" data-v="no">They said no</button><button class="text" data-do="edit" data-id="${x.id}">Fix it</button>`}${x.from === "homeowner" && x.state !== "no" ? `<button class="text" data-do="changeorder" data-id="${x.id}">Change order PDF</button>` : ""}</div>`}</li>`);
  const extras = (j, L, at) => `${j.extras?.length ? `<ul class="list extras">${j.extras.map((x) => extraRow(x, j, L, at.editing)).join("")}</ul>` : ""}${L.done ? "" : at.adding === "extra" ? extraForm(j, L) : `<div class="acts"><button data-do="add" data-v="extra">${j.extras?.length ? "Add another" : "Price some extra work"}</button></div>`}`;
  // The one thing it needs to know right now. Never two at once.
  function askNow(j, co, L, hush = new Set()) {
    if (L.done) return ""; const q = (h, opts, more = "") => `<section class="ask"><h3>${h}</h3>${more ? `<p class="lead">${more}</p>` : ""}<div class="opts">${opts}</div></section>`, b = (i, t, act, attrs, cls = "") => `<button data-key="${i}" class="${cls}" data-do="${act}" ${attrs}>${t}</button>`;
    const x = (j.extras || []).find((e) => e.state === "sent" && !hush.has(e.id)); if (x) return q(x.from === "insurance" ? "Did they approve the extra work?" : "Did they sign for the extra work?", b(1, "Yes", "extrais", `data-id="${x.id}" data-v="yes"`, "go") + b(2, "They said no", "extrais", `data-id="${x.id}" data-v="no"`) + `<button class="text" data-do="hush" data-v="${x.id}">Not yet</button>${x.from === "homeowner" ? `<button class="text" data-do="changeorder" data-id="${x.id}">Change order PDF</button>` : ""}`, `${esc(x.what)}, ${cash(x.price || 0)}. It isn't counted until they say yes.`);
    if (L.used > 0 && !L.along && !hush.has(JOBWIDE)) return q("How far along is the job?", [[25, "Just started"], [50, "Half"], [75, "Almost"], [100, "Done"]].map(([k, t], i) => b(i + 1, t, "along", `data-t="${JOBWIDE}" data-v="${k}"`)).join(""));
    if (L.along > 0 && L.along < 100 && L.budget && L.used >= L.budget * 0.95 && !hush.has("near")) return q("Is the job done now?", b(1, "It's done", "along", `data-t="${JOBWIDE}" data-v="100"`, "go") + b(2, "Not yet", "hush", 'data-v="near"'));
    if (L.finished && !hush.has("close")) return q("Everything's done. Close this job out?", b(1, "Close it out", "closeout", "", "go") + b(2, "Bills are still coming", "hush", 'data-v="close"'));
    return "";
  }
  // Closing a job by hand, for one whose costs were never written down as they came in.
  function closeForm(j, co) {
    const d = j.done || {}, isDone = !!doneOf(j), hour = hourOf(co);
    return `<form class="form" data-done><p class="lead">Ten minutes off your receipts.</p>
        ${hour ? `<label>Crew hours<small>At ${"$" + hour.toFixed(2)} an hour, I'll work out the labor.</small><input id="d-hours" inputmode="decimal" value="${esc(val(d.hours))}"></label>` : ""}
        <div class="row">${[["labor", "Labor"], ["material", "Material"], ["sub", "Subs"], ["other", "Everything else"]].map(([k, t]) => dollars("d-" + k, t, d[k])).join("")}</div>
        <div class="acts"><button class="go">${isDone ? "Save it" : "Close it out"}</button>${isDone ? '<button type="button" class="text" data-do="reopen">Open it back up</button>' : ""}</div></form>`;
  }
  function costs(j, co, at) {
    const L = look(j, co), list = [...(j.costs || [])].sort((a, b) => b.at.localeCompare(a.at) || +b.id.slice(1) - +a.id.slice(1)), c = list.find((x) => x.id === at.editing), logged = list.length > 0;
    const shut = L.done && !j.done.log, busy = c || at.whose || at.wage;
    return `<div id="sums" aria-live="polite">${answer(L)}</div>
      ${L.budget ? bar(L) : L.done ? "" : setup(j, co)}
      ${shut ? "" : c ? `<section class="ask"><h3>Fix this expense</h3>${spendForm(j, co, at.was, c)}</section>` : `<section class="ask add"><h3>Add an expense</h3>${spendForm(j, co, at.was)}${receipt(list.find((x) => x.id === at.last), j, L)}</section>`}
      ${tracker(j, co, L)}
      ${busy ? "" : askNow(j, co, L, at.hush)}
      <div class="folds">${logged ? fold("spent", "Every expense", `<ul class="list owed">${list.map((x) => costRow(x, L)).join("")}</ul>`, L.spent.open ? `${usd(L.spent.open)} not paid yet` : String(list.length)) : ""}
      ${L.budget ? fold("setup", "Estimate total and margin", setup(j, co), `${usd(L.total)} at ${deg(L.goal)}`) : ""}
      ${shut || c ? "" : fold("say", "Say it or type it in one line", tellBox(at, "Lowe's 412 drywall"))}
      ${L.done || !L.along ? "" : fold("along", "How far along it is", `<div class="form"><label>The whole job<select data-along="${JOBWIDE}">${ALONG.map(([k, t]) => `<option value="${k}" ${k === L.along ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>`, ALONG.find(([k]) => k === L.along)?.[1] || "")}
      ${logged || j.done?.log ? "" : fold("close", L.done ? "What it really cost" : "Already done? Close it out", closeForm(j, co))}</div>
      ${logged || j.done?.log ? `<div class="acts end">${L.done ? '<button class="text" data-do="reopen">Open it back up</button>' : `<button class="text" data-do="closeout">Close this job out</button>`}</div>` : ""}`;
  }

  // ---------- getting paid: what's owed, and the next thing to do about it ----------
  function paid(j, at) {
    const O = owed(j), ins = payerOf(j) === "insurance", what = { change: "Change order", deductible: "Deductible", held: "What they held back" }, over = !!(j.finishedAt || doneOf(j)), got = (j.pay || []).length;
    const next = O.due <= 0.5 ? "" : !over ? ["The work's finished", "finished"] : !j.billedAt ? ["I sent the bill", "billed"] : "", due = [[ins && (O.change || O.deductible || O.held) ? "Insurance check" : ins ? "Insurance money" : "What they owe", ins ? O.first : O.due, ""], ...(ins ? [["Change order, from the homeowner", O.change, "change"], ["Deductible, from the homeowner", O.deductible, "deductible"], ["Held back until it's done", O.held, "held"]] : [])].filter(([, n]) => n > 0.5);
    return `${O.due > 0.5 ? `<div class="verdict ${O.late || O.days >= 30 ? "loss" : "good"}"><h2>${usd(O.due)} still owed</h2><p class="lead">${O.late ? "The work is done and it hasn't been billed." : O.days ? `${plural(O.days, "day")} since you billed it.` : O.billed ? "Billed today." : "Tell me when the work's finished and I'll keep after the money."}</p></div>` : +j.price > 0 ? '<div class="verdict good"><h2>Paid in full</h2></div>' : '<p class="lead">Put the price on it first.</p>'}
      ${next ? `<div class="acts"><button class="go big" data-do="step" data-v="${next[1]}">${next[0]}</button>${over && O.due > 0.5 ? '<button class="text" data-do="completion">Completion form PDF</button>' : ""}</div>` : over && O.due > 0.5 ? '<div class="acts"><button data-do="completion">Completion form PDF</button></div>' : ""}
      ${due.length ? `<ul class="list owed got">${due.map(([t, n, k]) => `<li class="split"><span>${t}<small>${usd(n)}</small></span><button data-do="gotit" data-v="${k}" data-n="${n}">It came in</button></li>`).join("")}</ul>${at?.adding === "check" ? `<form class="form" data-pay><div class="row ${ins ? "three" : ""}"><label>How much<input id="p-amount" inputmode="decimal" placeholder="$" autocomplete="off"></label><label>On<input type="date" id="p-at" value="${localDay()}" max="${localDay()}"></label>${ins ? `<label>What for<select id="p-what"><option value="">Their check</option>${Object.entries(what).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label>` : ""}</div><div class="acts"><button class="go">Add it</button><button type="button" class="text" data-do="stopedit">Never mind</button></div></form>` : '<button class="text" data-do="add" data-v="check">A different amount came in</button>'}` : ""}
      <div class="folds">${got ? fold("pay", "What's come in", `<ul class="list feed">${j.pay.map((p) => `<li class="split"><span>${cash(p.amount)}<small>${esc([what[p.what], nice(p.at)].filter(Boolean).join(", "))}</small></span><button class="text" data-do="droppay" data-id="${p.id}">Remove</button></li>`).join("")}</ul>`, usd(O.got)) : ""}
      ${fold("terms", ins ? "Deductible, dates and who pays" : "Dates and who pays", `<div class="form"><div class="who-pays"><p class="mute">Who's paying?</p>${seg("Who's paying", payerOf(j), [["homeowner", "Homeowner"], ["insurance", "Insurance"]], "pays")}</div>
        ${ins ? `<div class="row">${dollars("j-deductible", "The deductible", j.deductible, "$", "The homeowner pays you this part.")}${dollars("j-held", "Held back until it's done", j.held, "$", "Depreciation, on most papers.")}</div>${dollars("j-change", "The change order", j.change, "$", "What the homeowner pays you on top of the claim.")}` : ""}
        <div class="row"><label>Work finished on<input type="date" id="j-finished" value="${esc(j.finishedAt || "")}" max="${localDay()}"></label><label>Billed on<input type="date" id="j-billed" value="${esc(j.billedAt || "")}" max="${localDay()}"></label></div>
        <label>Who owes the rest<select id="j-owes">${Object.entries(WHO).map(([k, t]) => `<option value="${k}" ${O.who === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>${over ? "" : '<div class="acts"><button class="text" data-do="completion">Completion form PDF</button></div>'}</div>`, ins ? "Insurance" : "Homeowner")}</div>`;
  }

  // ---------- to bill later: supplements and changes, from the minute somebody thinks of one until it's approved ----------
  function later(j, co, at) {
    const L = look(j, co), X = L.X, all = j.extras || [], over = !!(j.finishedAt || L.done), ins = payerOf(j) === "insurance", un = all.filter((x) => !x.state), sent = all.filter((x) => x.state === "sent"), rest = all.filter((x) => ["yes", "no"].includes(x.state)), sum = (xs) => xs.reduce((a, x) => a + (+x.price || 0), 0), list = (xs) => `<ul class="list extras">${xs.map((x) => extraRow(x, j, L, at.editing)).join("")}</ul>`;
    const up = (xs) => sum(xs.filter((x) => x.price > 0)), wait = [...un, ...sent], back = up(wait) - sum(wait), wb = up(un), sb = up(sent);
    const head = X.open ? `<div class="verdict ${un.length && over ? "loss" : "good"}"><h2>${up(wait) ? `${cash(Math.round(up(wait)))} to bill` : `${cash(Math.round(back))} to credit back`}</h2><p class="lead">${[wb > 0 && `${cash(Math.round(wb))} not sent yet${over ? ", and the work is done. Send it before the final bill" : ""}.`, sb > 0 && `${cash(Math.round(sb))} waiting on an answer.`, back > 0 && up(wait) > 0 && `${cash(Math.round(back))} to credit back.`].filter(Boolean).join(" ")}</p></div>` : `<h2>${X.count ? `${cash(Math.round(X.price))} approved` : "Nothing waiting to be billed"}</h2><p class="lead">${X.count ? "It's in the price now." : "When something comes up that isn't in the price, put it here before you forget it."}</p>`;
    return `<div class="ans">${head}</div>${L.done ? "" : at.adding === "extra" ? extraForm(j, L) : `<form class="tell" data-later><input id="l-say" placeholder="${ins ? "Rotted subfloor, 850 supplement" : "Extra outlet in the hall, 240"}" aria-label="What do you need to bill for, and how much?" autocomplete="off" enterkeyhint="done" maxlength="300"><button class="go">Add</button></form>`}
      ${un.length ? list(un) : ""}${sent.length ? `<h3 class="kind">Waiting on an answer</h3>${list(sent)}` : ""}
      <div class="folds">${rest.length ? fold("later-done", "Answered", list(rest), X.count ? `${cash(Math.round(X.price))} approved` : "") : ""}</div>${L.done || at.adding === "extra" ? "" : '<button class="text" data-do="add" data-v="extra">Work out the price first</button>'}`;
  }

  // ---------- the week ----------
  function weekPage(H, jobs, bad, at, rest) {
    const co = H.co, W = week(jobs, co), b = co.books || {}, mine = !b.closed && b.share === undefined, count = W.rows.length, pile = b.pile?.length || 0;
    const top = !count ? `<div class="number"><h1>No live jobs right now</h1><p class="lead">When somebody signs, I'll watch the money on it here.</p></div>` : W.left === null ? `<div class="number"><h1>${plural(count, "live job")}</h1><p class="lead">Put an estimate total on one and I'll give you its budget.</p></div>`
      : `<div class="number"><p class="when">${W.known === count ? (count === 1 ? "Your live job has" : `Your ${count} live jobs have`) : `${W.known} of your ${count} live jobs have`}</p><h1 class="huge ${W.left < -0.5 ? "loss" : ""}">${usd(Math.abs(W.left))}</h1><p class="lead">${W.left < -0.5 ? "over budget" : "left to spend"}, out of ${usd(W.budget)}.</p></div>`;
    // Each live job once, tightest first, with the one thing it needs. A job that needs nothing stays quiet.
    const needs = new Map(); for (const t of W.todo) if (!needs.has(t.id)) needs.set(t.id, t);
    const row = ({ j, L }) => { const t = needs.get(j.id), more = W.todo.filter((x) => x.id === j.id).length - 1; return `<li><a href="#job-${j.id}" data-tab="${t?.tab || "costs"}"><b>${esc(j.name || "No name yet")}</b><em class="${L.over > 0.5 ? "warm" : ""}">${!L.budget ? "No total yet" : L.over > 0.5 ? `${usd(L.over)} over` : `${usd(L.left)} left`}</em>${t ? `<span><i>${esc(/over budget$/.test(t.head) ? t.text : t.head + ".")}</i>${more > 0 ? ` And ${more} more.` : ""}</span>` : ""}</a></li>`; };
    const old = W.todo.filter((t) => !W.rows.some((x) => x.j.id === t.id)), money = [...(co.weeks || [])].reverse().find((x) => x.bank !== "" && x.bank !== undefined), when = money && (money.counted || money.at), after = money ? money.bank - (money.bills || 0) - W.bills : null;
    return `${top}${bad}${count ? `<div>${tellBox(at, `${W.rows[0].j.owner?.last || "Smith"} Lowe's 412 drywall`)}${at.last && at.lastJob ? receipt((at.lastJob.costs || []).find((x) => x.id === at.last), at.lastJob, look(at.lastJob, co), true) : ""}</div>` : ""}
      ${count ? `<ul class="board money">${W.rows.map(row).join("")}</ul>` : ""}
      ${old.length ? `<ul class="list needs">${old.slice(0, 3).map((t) => `<li><a href="#job-${t.id}" data-tab="${t.tab}"><b>${esc(t.name)}</b><span>${esc(t.head)}.</span></a></li>`).join("")}</ul>` : ""}
      ${pile && mine ? sorter(H, jobs) : ""}
      <div class="folds">${mine && !pile ? fold("bank", "Card charges", sorter(H, jobs), "") : ""}
      ${mine && (count || W.M.rows.length) ? fold("cash", "Cash for the next two weeks", `<form class="form" data-week><div class="row">${dollars("w-bank", "In the bank today", "")}${dollars("w-bills", "Payroll and bills coming up", "", "$", W.bills ? `Leave out the ${usd(W.bills)} of job bills in here already.` : "")}</div><div class="acts"><button class="go">Tell me where that leaves me</button></div></form>${after !== null ? `<p class="lead">${usd(money.bank)} in the bank on ${short(when)}, less ${usd((money.bills || 0) + W.bills)} going out.${W.M.total ? ` ${usd(W.M.total)} is owed to you.` : ""}</p>` : ""}`, after !== null ? `<b class="${after < 0 ? "warm" : ""}">${after < 0 ? `${usd(-after)} short` : `${usd(after)} left`}</b>` : "") : ""}${rest}</div>`;
  }
  // Charges off a bank or card file, one at a time. The likeliest job comes first, and one tap is all it takes.
  function sorter(H, jobs) {
    const pile = H.co.books?.pile || [], x = pile[0], on = jobs.filter((j) => j.outcome === "signed" && (isLive(j) || j.done?.log)), drop = `<button type="button" class="${pile.length ? "text" : ""}" data-do="bankfile">Open a bank or card file</button><input type="file" id="bank" accept=".csv,.txt,text/csv" hidden>`;
    if (!x) return `<p class="lead">Drop the CSV from your bank anywhere on this page. Then tap which job each charge was for. It's read on this computer, and nobody but you sees it.</p><div class="acts">${on.length ? drop : '<p class="mute">You need a signed job first.</p>'}</div>`;
    const k = payKey(x.who), m = H.co.stores?.[k] || guessStore(x.who), seen = (j) => (j.costs || []).filter((c) => payKey(c.who || "") === k).map((c) => c.at).sort().at(-1) || "", last = (j) => (j.costs || []).map((c) => c.at).sort().at(-1) || "", junk = pile.filter((c) => notJob(c.who));
    const best = [...on].sort((a, b) => seen(b).localeCompare(seen(a)) || last(b).localeCompare(last(a))), sure = best.length === 1 || (best[0] && seen(best[0]) && !seen(best[1] || {}));
    return `<section class="sect"><div class="deck sortit" data-charge="${x.id}"><p class="when">Which job was this for? ${plural(pile.length, "charge")} left</p><h3>${esc(x.who)}</h3><p class="amt">${cash(x.amount)}<span>${nice(x.at)}</span></p>
      <div class="opts">${best.slice(0, 8).map((j, i) => `<button class="${!i && sure ? "go" : ""}" data-key="${i + 1}" data-do="putcharge" data-id="${j.id}">${esc(j.name || "No name yet")}</button>`).join("")}<button class="text" data-do="nocharge">Not a job cost</button></div>
      ${junk.length > 1 ? `<button class="text" data-do="skipjunk">Skip all ${junk.length} that look like gas, food and office</button>` : ""}
      ${fold("split", "Split it, or change the trade", `<div class="form"><div class="row three"><label>Trade<select id="k-trade">${["", ...Object.keys(KEEP)].map((t) => `<option value="${t}" ${t === (m.trade || "") ? "selected" : ""}>${t || "General"}</option>`).join("")}</select></label><label>Kind<select id="k-kind">${["material", "sub", "other"].map((k) => `<option value="${k}" ${k === (m.kind || "material") ? "selected" : ""}>${KINDS[k]}</option>`).join("")}</select></label><label>How much of it<input id="k-amount" inputmode="decimal" value="${esc(val(x.amount))}" autocomplete="off"></label></div><div class="acts"><button class="text" data-do="neverstore">Never ask about ${esc(x.who)}</button>${drop}</div></div>`)}</div></section>`;
  }
  return { costs, tradeAsk, paid, later, card, week: weekPage, tryExtra };
}
