// Second Chair: the two money screens. "Money" is the whole company, "Bottom line" is one job. The math is money.js. Clicks are handled in desk.js.
import { HIDES, WHO, yourNumber, bottom, planOf, runovers, finished, likeIt, moneyOut, owed, hourOf, doneOf, upTo, verdict, floorOf, targetOf, leftOf, markupOf, marginOf, lossType } from "./money.js";
import { localDay } from "./logic.js";

export function moneyview({ esc, usd, plural, nice, fold }) {
  const pct = (n) => `${Math.round(n * 10) / 10}%`, cents = (n) => "$" + (Math.ceil(n * 100 - 1e-6) / 100).toFixed(2), val = (n) => (n || n === 0 ? Number(n).toLocaleString("en-US") : "");
  const line = (label, value, cls = "") => `<div class="${cls}"><dt>${label}</dt><dd><b>${value}</b></dd></div>`;
  const dollars = (id, label, v, hint = "$", more = "") => `<label>${label}${more ? `<small>${more}</small>` : ""}<input id="${id}" inputmode="decimal" value="${esc(val(v))}" placeholder="${hint}" autocomplete="off"></label>`;

  // ---------- the company ----------
  // Three totals, all on one page of last year's books. Nothing here is needed to use the rest.
  const three = (b, go) => `<form class="form" data-books><p class="lead">All three are on last year's profit and loss, or your tax return. Ballpark is fine to start.</p>
      ${dollars("m-sales", "Sales", b.sales, "$", "Called total income. Everything you billed, before any costs.")}
      ${dollars("m-direct", "Job costs", b.direct, "$", "Called cost of goods sold. Crews, subs, material, dump fees, rentals.")}
      ${dollars("m-over", "Overhead", b.over, "$", "Called expenses. Rent, office pay, insurance, software, ads, phones. What you'd pay with no jobs going.")}
      <label class="short">Profit you want on top<span class="pc"><input id="m-want" inputmode="decimal" value="${esc(b.want ?? 10)}"></span></label>
      <div class="acts"><button class="go">${go}</button></div><p class="mute">Only the owner's sign-in sees these. They never go to the AI.</p></form>`;
  const hides = (b, n) => `<div class="hides"><p class="lead">These hide in the books, and the number's off until each one is counted once. Where are yours?</p>${HIDES.map(([k, t]) => { const x = b.sort?.[k] || {}; return `<div role="group" aria-label="${esc(t)}"><b>${esc(t)}</b><div class="seg">${[["job", "Job costs"], ["over", "Overhead"], ["none", "Neither"]].map(([v, l]) => `<button type="button" data-do="hide" data-k="${k}" data-v="${v}" aria-pressed="${x.in === v}">${l}</button>`).join("")}</div>${x.in === "none" ? `<label class="missed">What does it run you a year?<input data-hide="${k}" id="m-hide-${k}" inputmode="decimal" value="${esc(val(x.amt))}" placeholder="$"></label>` : ""}</div>`; }).join("")}${n?.extra ? `<p class="mute">I added ${usd(n.extra)} to your overhead for what wasn't counted.</p>` : ""}</div>`;
  // A price and a cost, and what's really left. Nothing here is saved.
  function tryIt(price, cost, n) {
    if (!(price > 0 && cost > 0) || !n) return "";
    const left = leftOf(price, cost, n), floor = floorOf(cost, n), goal = targetOf(cost, n), mk = markupOf(price, cost);
    return `<p class="verdict ${left < -0.5 ? "loss" : "good"}"><b>${left < -0.5 ? `You'd lose ${usd(left).replace("-", "")}` : `You'd keep ${usd(left)}`}</b></p><p class="lead">${mk >= 0 ? `That's a ${pct(mk)} markup, which is a ${pct(marginOf(price, cost))} margin.` : "That price doesn't even cover the job."} Your overhead takes ${usd(price * n.share)} of it. ${floor ? `Break even is ${usd(upTo(floor))}.` : ""}${goal && n.want ? ` To keep ${pct(n.want * 100)}, it's ${usd(upTo(goal))}.` : ""}</p>`;
  }
  function owedList(M) {
    if (!M.rows.length) return "";
    return `<section class="sect"><h2>${usd(M.total)} owed to you</h2><ul class="list owed">${M.rows.map((x) => `<li class="split"><span><a href="#job-${x.j.id}" data-tab="bottom">${esc(x.j.name || "No name yet")}</a><small>${esc(WHO[x.who])}</small></span><span class="amount"><b>${usd(x.due)}</b><small class="${x.late || x.days >= 30 ? "warm" : ""}">${x.late ? "Finished, not billed" : x.days ? plural(x.days, "day") : "Billed today"}</small></span></li>`).join("")}</ul></section>`;
  }
  const doneList = (xs) => (xs.length ? `<section class="sect"><h2>What finished jobs really left you</h2><ul class="list owed">${xs.slice(0, 8).map((x) => `<li class="split"><span><a href="#job-${x.j.id}" data-tab="bottom">${esc(x.j.name || "No name yet")}</a><small>${esc([lossType(x.j) === "Other" ? "Remodel" : lossType(x.j), x.price ? usd(x.price) : "No price"].filter(Boolean).join(", "))}</small></span><span class="amount"><b class="${x.left !== null && x.left < 0 ? "warm" : ""}">${x.left === null ? `${usd(x.cost)} cost` : usd(x.left)}</b><small>${x.left === null || !x.price ? "" : pct((x.left / x.price) * 100)}</small></span></li>`).join("")}</ul></section>` : "");
  const learned = (r) => { const up = r.pct > 0, what = { labor: "Labor", material: "Material", sub: "Subs", all: "The whole job" }[r.k]; return `<section class="deck"><p class="when">Your last three jobs say the same thing</p><h2>${r.k === "sub" ? "Subs run" : what + " runs"} ${Math.abs(r.pct)}% ${up ? "over" : "under"} what you planned</h2><p class="lead">${r.jobs.map((x) => `${esc(x.name || "One job")} ${x.v === 0 ? "came in on plan" : `went ${Math.abs(x.v)}% ${x.v > 0 ? "over" : "under"}`}`).join(". ")}. Want me to plan on that from now on?</p><div class="opts"><button class="go" data-key="1" data-do="planon" data-k="${r.k}" data-v="${r.pct}">Yes, plan on it</button><button data-key="2" data-do="notyet" data-k="${r.k}" data-n="${r.n}">Leave it alone</button></div></section>`; };

  function company(H, jobs, bad) {
    const co = H.co, b = co.books || {}, n = yourNumber(co), M = moneyOut(jobs), D = finished(jobs, co), R = runovers(jobs, co)[0], hour = hourOf(co), mine = !b.closed && b.share === undefined, kept = D.filter((x) => x.left !== null);
    const lists = `${owedList(M)}${doneList(D)}`;
    if (!n) return mine ? `<div class="head"><div><h1>What does a job have to sell for?</h1><p class="lead">Most contractors price off a markup that never paid for the overhead. Three numbers from last year and I'll catch it on every job.</p></div></div>${bad}${three(b, "Show me my number")}${lists}` : `<h1>Money</h1><p class="lead">The owner hasn't put the company's numbers in yet. Once they do, I'll check every price.</p>${lists}`;
    const lost = n.left !== undefined && n.left !== null && n.left < 0;
    const head = n.floorPer ? `<div class="number"><p class="when">Every $1.00 a job costs you has to sell for</p><h1 class="huge">${cents(n.floorPer)}</h1><p class="lead">That only breaks even. ${n.targetPer ? (n.want ? `To keep ${pct(n.want * 100)}, it's ${cents(n.targetPer)}.` : "") : `Your overhead and the ${pct(n.want * 100)} you want add up to the whole price, so no price gets you there. Bring one of them down.`} Overhead takes ${Math.round(n.share * 1000) / 10} cents of every dollar you bill.</p></div>` : `<div class="number"><h1>Your overhead is bigger than your sales</h1><p class="lead">No price fixes that, so check the numbers below first. If they're right, that's the thing to work on.</p></div>`;
    const todo = mine && (n.ask.length || n.blank.length);
    return `${head}${bad}${R ? learned(R) : ""}${n.left !== undefined && n.left !== null ? `<p class="lead tip">${lost ? `<b>Last year came up ${usd(-n.left)} short.</b> Sales didn't cover the job costs and the overhead.` : `<b>Last year left you ${usd(n.left)},</b> or ${pct((n.left / n.sales) * 100)} of what you billed.`}</p>` : ""}
      ${todo ? `<section class="sect"><h2>Get it exact</h2>${hides(b, n)}</section>` : ""}
      ${n.floorPer ? `<section class="sect"><h2>Try a price</h2><div class="form try"><div class="row">${dollars("t-cost", "The job costs you", "")}${dollars("t-price", "You'd charge", "")}</div><div id="t-out" aria-live="polite"></div></div></section>` : ""}
      ${lists}
      ${mine ? `<div class="folds">${fold("books", "The numbers behind it", three(b, "Save"))}${todo ? "" : fold("hides", "What's counted where", hides(b, n))}${fold("hour", "What an hour of crew costs", `<form class="form" data-hour><p class="lead">The wage is only part of it. Leave out anyone who writes estimates.</p><div class="row">${dollars("m-wage", "Average crew wage, an hour", b.wage)}<label>Taxes, workers' comp and benefits on top<span class="pc"><input id="m-burden" inputmode="decimal" value="${esc(b.burden ?? "")}"></span></label></div>${hour ? `<p class="verdict good"><b>${"$" + hour.toFixed(2)} an hour</b></p>` : ""}<div class="acts"><button class="go">Save</button></div></form>`)}</div>` : ""}
      ${kept.length || M.days !== null || hour ? `<dl class="stats">${kept.length ? line(`Finished jobs left you, last ${kept.slice(0, 5).length}`, pct((kept.slice(0, 5).reduce((a, x) => a + x.left, 0) / kept.slice(0, 5).reduce((a, x) => a + x.price, 0)) * 100)) : ""}${M.days !== null ? line("Days from bill to paid", M.days) : ""}${hour ? line("An hour of crew", "$" + hour.toFixed(2)) : ""}${Object.entries(co.run || {}).filter(([, v]) => v).map(([k, v]) => `<div><dt>I plan ${{ labor: "labor", material: "material", sub: "subs", all: "the whole job" }[k]} ${Math.abs(v)}% ${v > 0 ? "over" : "under"}</dt><dd><button class="text" data-do="planon" data-k="${k}" data-v="0">Stop</button></dd></div>`).join("")}</dl>` : ""}`;
  }

  // ---------- one job ----------
  const card = (B, j) => { const v = verdict(B, j); return v ? `<button class="keepline ${v.tone}" data-do="${B.state === "number" ? "number" : "tab"}" data-v="bottom"><b>${esc(v.head)}</b><span>${esc(v.text)}</span></button>` : ""; };
  function sums(J, co, jobs) {
    const B = bottom(J, co), n = B.n, v = verdict(B, J), P = B.plan, like = likeIt(jobs, J), share = B.price && B.cost ? B.cost / B.price : null;
    const from = B.done ? "What it really cost" : P.from === "typed" ? "Job cost" : "Job cost, off your budget";
    return `${v ? `<div class="verdict ${v.tone}"><h2>${esc(v.head)}</h2><p class="lead">${esc(v.text)}</p></div>` : `<p class="lead">Put a price on it and I'll show you what's left.</p>`}
      ${n && B.left !== null ? `<dl class="stats sum">${line("Price, before tax", usd(B.price))}${line(from, "-" + usd(P.from && !B.done ? P.cost : B.cost))}${Math.abs(B.extra) > 0.5 ? line("What your jobs usually run over by", (B.extra > 0 ? "-" : "+") + usd(Math.abs(B.extra))) : ""}${line(`Its share of overhead, ${pct(n.share * 100)}`, "-" + usd(B.overhead))}${line("What's left", usd(B.left), "total")}</dl>
      <dl class="stats">${B.floor ? line("Lowest safe price", usd(upTo(B.floor))) : ""}${B.target && n.want ? line(`Price that keeps ${pct(n.want * 100)}`, usd(upTo(B.target))) : ""}${B.markup >= 0 ? `<div><dt>Markup on your cost</dt><dd><b>${pct(B.markup)}</b> <span>or a ${pct(B.margin)} margin, before overhead</span></dd></div>` : ""}</dl>` : ""}
      ${B.off ? `<p class="nosay">Your budget adds up to ${usd(B.off)}, and the price says ${usd(+J.price)}. One of them is off.</p>` : ""}
      ${like && !B.done ? `<p class="lead">${like.type ? `Your last ${like.n} ${like.type === "Other" ? "remodels" : like.type.toLowerCase() + " jobs"}` : `Your last ${like.n} finished jobs`} cost you ${Math.round(like.share * 100)} cents of every dollar you charged.${share !== null ? ` This one is planned at ${Math.round(share * 100)}.` : ""}</p>` : ""}`;
  }
  function job(J, co, jobs) {
    const n = yourNumber(co), P = planOf(J, co), B = bottom(J, co), pay = B.payer, d = J.done || {}, isDone = !!doneOf(J), O = owed(J), signed = J.outcome === "signed", hour = hourOf(co), inJob = n?.inJob || [];
    return `<div id="sums" aria-live="polite">${sums(J, co, jobs)}</div>
      ${n ? "" : `<div class="acts"><button class="go" data-do="number">Get my number</button></div>`}
      ${isDone ? "" : `<div class="form cost-in"><label>What it'll cost you, all in<small>${inJob.length ? `Count ${esc(inJob.join(", ").toLowerCase())} in it. Your overhead doesn't.` : "Crews, subs, material, dump fees, rentals."}</small><input id="j-cost" inputmode="decimal" value="${esc(val(J.cost))}" placeholder="${P.from === "budget" && P.cost ? `${usd(P.cost)} off your budget` : "$"}" autocomplete="off"></label>${P.from === "budget" || J.items ? `<button type="button" class="text" data-do="tab" data-v="budget">${P.open ? "Finish the budget instead" : "Open the budget"}</button>` : ""}</div>`}
      <div class="who-pays"><p class="mute">Who's paying?</p><div class="seg">${[["homeowner", "Homeowner"], ["insurance", "Insurance"]].map(([k, t]) => `<button data-do="pays" data-v="${k}" aria-pressed="${pay === k}">${t}</button>`).join("")}</div></div>
      ${pay === "insurance" ? '<p class="mute">On insurance work this is for your eyes. Don\'t send it to the adjuster. Some overhead may already be in the estimate\'s prices.</p>' : ""}
      ${signed ? `<section class="sect"><h2>Getting paid</h2>${+J.price > 0 ? `<p class="lead">${O.due > 0.5 ? `${usd(O.due)} still owed${O.days ? `, ${plural(O.days, "day")} since you billed it` : ""}.` : "Paid in full."}</p>` : '<p class="lead">Put the price on it first.</p>'}
        <div class="form"><div class="row"><label>Billed on<input type="date" id="j-billed" value="${esc(J.billedAt || "")}" max="${localDay()}"></label><label>Who owes it<select id="j-owes">${Object.entries(WHO).map(([k, t]) => `<option value="${k}" ${O.who === k ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
        ${O.due > 0.5 ? `<form class="row pay" data-pay><label>A check came in<input id="p-amount" inputmode="decimal" placeholder="$" autocomplete="off"></label><label>On<input type="date" id="p-at" value="${localDay()}" max="${localDay()}"></label><button>Add it</button></form>` : ""}</div>
        ${J.pay?.length ? `<ul class="list feed">${J.pay.map((p) => `<li class="split"><span>${usd(p.amount)}<small>${nice(p.at)}</small></span><button class="text" data-do="droppay" data-id="${p.id}">Remove</button></li>`).join("")}</ul>` : ""}</section>
      ${fold("close", isDone ? "What it really cost" : "Job's done? Close it out", `<form class="form" data-done><p class="lead">Ten minutes off your receipts. Three jobs off the same way and I'll tell you.</p>
        ${hour ? `<label>Crew hours<small>At ${"$" + hour.toFixed(2)} an hour, I'll work out the labor.</small><input id="d-hours" inputmode="decimal" value="${esc(val(d.hours))}"></label>` : ""}
        <div class="row">${[["labor", "Labor"], ["material", "Material"], ["sub", "Subs"], ["other", "Everything else"]].map(([k, t]) => dollars("d-" + k, t, d[k], "$", !isDone && P[k] ? `Planned ${usd(P[k])}` : d.plan?.[k] ? `Planned ${usd(d.plan[k])}` : "")).join("")}</div>
        <div class="acts"><button class="go">${isDone ? "Save it" : "Close it out"}</button>${isDone ? '<button type="button" class="text" data-do="reopen">Open it back up</button>' : ""}</div></form>`)}` : ""}`;
  }
  return { company, job, sums, card, tryIt };
}
