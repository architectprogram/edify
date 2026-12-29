// Second Chair: the company's number. A job's money is costview.js. The math is money.js. Clicks are handled in desk.js.
import { HIDES, WHO, yourNumber, runovers, finished, moneyOut, hourOf, upTo, floorOf, targetOf, leftOf, markupOf, marginOf, lossType } from "./money.js";
import { costview } from "./costview.js";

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
  const owedList = (M) => (!M.rows.length ? "" : fold("owed", "Owed to you", `<ul class="list owed">${M.rows.map((x) => `<li class="split"><span><a href="#job-${x.j.id}" data-tab="paid">${esc(x.j.name || "No name yet")}</a><small>${esc(WHO[x.who])}</small></span><span class="amount"><b>${usd(x.due)}</b><small class="${x.late || x.days >= 30 ? "warm" : ""}">${x.late ? "Finished, not billed" : x.days ? plural(x.days, "day") : "Billed today"}</small></span></li>`).join("")}</ul>`, usd(M.total)));
  const doneList = (xs) => { const known = xs.filter((x) => x.left !== null).slice(0, 8), sum = known.reduce((a, x) => a + x.left, 0); return !xs.length ? "" : fold("finished", "What finished jobs left you", `<ul class="list owed">${xs.slice(0, 8).map((x) => `<li class="split"><span><a href="#job-${x.j.id}" data-tab="costs">${esc(x.j.name || "No name yet")}</a><small>${esc([lossType(x.j) === "Other" ? "Remodel" : lossType(x.j), x.price ? usd(x.price) : "No price"].filter(Boolean).join(", "))}</small></span><span class="amount"><b class="${x.left !== null && x.left < 0 ? "warm" : ""}">${x.left === null ? `${usd(x.cost)} cost` : usd(x.left)}</b><small>${x.left === null || !x.price ? "" : pct((x.left / x.price) * 100)}</small></span></li>`).join("")}</ul>`, known.length ? usd(sum) : ""); };
  const learned = (r) => `<section class="deck"><p class="when">Your last three jobs say the same thing</p><h2>You're landing about ${Math.abs(r.pct)}% ${r.pct > 0 ? "over" : "under"} budget</h2><p class="lead">${r.jobs.map((x) => `${esc(x.name || "One job")} ${x.v === 0 ? "came in on budget" : `went ${Math.abs(x.v)}% ${x.v > 0 ? "over" : "under"}`}`).join(". ")}.</p><div class="opts"><button class="go" data-key="1" data-do="notyet" data-k="${r.k}" data-n="${r.n}">Got it</button></div></section>`;

  const C = costview({ esc, usd, plural, nice, fold, val, pct, line, dollars });
  // Two halves: how the live jobs are doing this week, and the number every price is checked against.
  function company(H, jobs, bad, at, on = {}) {
    const M = moneyOut(jobs), D = finished(jobs, H.co), any = jobs.some((j) => j.outcome === "signed"), now = at || (any ? "week" : "number"), n = yourNumber(H.co), run = runovers(jobs, H.co)[0];
    return now === "week" ? `${C.week(H, jobs, bad + (run ? learned(run) : ""), on, owedList(M) + doneList(D))}<div class="acts end"><button class="text" data-do="mpage" data-v="number">${n ? "What a job has to sell for" : "Find your number"}</button>${jobs.some((j) => j.costs?.length) ? '<button class="text" data-do="costsheet">Spreadsheet for your bookkeeper</button>' : ""}</div>`
      : `${any ? '<div class="who"><p class="when"><button class="text" data-do="mpage" data-v="week">Your jobs</button></p></div>' : ""}${number(H, jobs, bad, !any)}`;
  }
  function number(H, jobs, bad, alone) {
    const co = H.co, b = co.books || {}, n = yourNumber(co), M = moneyOut(jobs), D = finished(jobs, co), R = runovers(jobs, co)[0], hour = hourOf(co), mine = !b.closed && b.share === undefined, kept = D.filter((x) => x.left !== null);
    const lists = alone ? `<div class="folds">${owedList(M)}${doneList(D)}</div>` : "";
    if (!n) return mine ? `<div class="head"><div><h1>What does a job have to sell for?</h1><p class="lead">Most contractors price off a markup that never paid for the overhead. Three numbers from last year and I'll catch it on every job.</p></div></div>${bad}${three(b, "Show me my number")}${lists}` : `<h1>Money</h1><p class="lead">The owner hasn't put the company's numbers in yet. Once they do, I'll check every price.</p>${lists}`;
    const lost = n.left !== undefined && n.left !== null && n.left < 0;
    const head = n.floorPer ? `<div class="number"><p class="when">Every $1.00 a job costs you has to sell for</p><h1 class="huge">${cents(n.floorPer)}</h1><p class="lead">That only breaks even. ${n.targetPer ? (n.want ? `To keep ${pct(n.want * 100)}, it's ${cents(n.targetPer)}.` : "") : `Your overhead and the ${pct(n.want * 100)} you want add up to the whole price, so no price gets you there. Bring one of them down.`} Overhead takes ${Math.round(n.share * 1000) / 10} cents of every dollar you bill.</p></div>` : `<div class="number"><h1>Your overhead is bigger than your sales</h1><p class="lead">No price fixes that, so check the numbers below first. If they're right, that's the thing to work on.</p></div>`;
    const todo = mine && (n.ask.length || n.blank.length);
    return `${head}${bad}${R && alone ? learned(R) : ""}${n.left !== undefined && n.left !== null ? `<p class="lead tip">${lost ? `<b>Last year came up ${usd(-n.left)} short.</b> Sales didn't cover the job costs and the overhead.` : `<b>Last year left you ${usd(n.left)},</b> or ${pct((n.left / n.sales) * 100)} of what you billed.`}</p>` : ""}
      ${n.floorPer ? `<section class="sect"><h2>Try a price</h2><div class="form try"><div class="row">${dollars("t-cost", "The job costs you", "")}${dollars("t-price", "You'd charge", "")}</div><div id="t-out" aria-live="polite"></div></div></section>` : ""}
      ${lists}
      ${mine ? `<div class="folds">${fold("books", "The numbers behind it", three(b, "Save"))}${fold("hides", todo ? "Get it exact" : "What's counted where", hides(b, n), todo ? `${n.ask.length + n.blank.length} to answer` : "")}${fold("hour", "An hour of crew", `<form class="form" data-hour><p class="lead">The wage is only part of it. Leave out anyone who writes estimates.</p><div class="row">${dollars("m-wage", "Average crew wage, an hour", b.wage)}<label>Taxes, workers' comp and benefits on top<span class="pc"><input id="m-burden" inputmode="decimal" value="${esc(b.burden ?? "")}"></span></label></div>${hour ? `<p class="verdict good"><b>${"$" + hour.toFixed(2)} an hour</b></p><p class="mute">Your team sees this one number so they can log hours. They never see what's behind it.</p>` : ""}<div class="acts"><button class="go">Save</button></div></form>`, hour ? "$" + hour.toFixed(2) : "")}</div>` : ""}
      ${kept.length || M.days !== null ? `<dl class="stats">${kept.length ? line(`Finished jobs left you, last ${kept.slice(0, 5).length}`, pct((kept.slice(0, 5).reduce((a, x) => a + x.left, 0) / kept.slice(0, 5).reduce((a, x) => a + x.price, 0)) * 100)) : ""}${M.days !== null ? line("Days from bill to paid", M.days) : ""}</dl>` : ""}`;
  }

  return { company, tryIt, card: C.card, budget: C.budget, budgetTop: C.budgetTop, costs: C.costs, paid: C.paid, later: C.later, tryExtra: C.tryExtra };
}
