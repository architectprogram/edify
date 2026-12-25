// EDIFY Open Wall screens. Each mount takes a root element and an api(path, body) function,
// so the live pages (fetch) and the demo (in the browser) draw exactly the same thing.
import { ROOMS, OPENED, WISHES, ITEM, FEE_PCT, CANCEL_DAYS, lineTotal, total, costOf, feeOn, blocks, usd, esc } from "./core.js";

export const liveApi = (query = "") => async (path, body) => {
  let r; try { r = await fetch(`/api/open/${path}${query}`, body ? { method: "POST", credentials: "same-origin", headers: { "x-edify": "1", "content-type": "application/json" }, body: JSON.stringify(body) } : { credentials: "same-origin" }); }
  catch { throw new Error("No signal. Nothing was saved. Try again in a moment."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || "Something went wrong. Please try again."), { status: r.status });
  return d;
};
const press = (on) => `aria-pressed="${!!on}"`;
const day = (d) => new Date(d + "T12:00:00").toLocaleDateString([], { month: "long", day: "numeric" });
const amount = (l) => (l.qty === 1 ? "" : `${l.qty} ${ITEM[l.item].unit === "each" ? "of them" : ITEM[l.item].unit}`);
const roomName = (rooms, id) => ROOMS[rooms.find((r) => r.id === id)?.type] || "";
const STATE = { draft: "Not sent", sent: "Waiting on them", passed: "No thanks", picked: "Ready to sign", signed: "Signed", collected: "Paid", cancelled: "Cancelled" };

// A cutaway of the open room. Each part turns red when a choice in it is on.
const cutaway = (on) => { const g = (p, d, extra = "") => `<g class="${on.has(p) ? "on" : ""}">${extra}<path d="${d}"/></g>`;
  return `<svg class="cut" viewBox="0 0 400 190" role="img" aria-label="Drawing of the open room"><path class="skin" d="M8 34h104v112H8zM8 34"/>
  ${g("ceiling", "M8 12h384M8 32h384M40 12v20M88 12v20M136 12v20M184 12v20M232 12v20M280 12v20M328 12v20M368 12v20M160 32v5h14v-5M252 32v5h14v-5")}
  ${g("wall", "M112 34v112M120 34v112M156 34v112M164 34v112M200 34v112M208 34v112M244 34v112M252 34v112M8 146h384M8 38h384")}
  ${g("electric", "M112 62c30 0 30 12 52 12s22-10 44-10 26 20 84 20M176 92h16v20h-16zM181 98v5M187 98v5M184 74v18")}
  ${g("plumbing", "M226 146V104h30M232 146v-36h24M256 98v18M222 126h14M229 121v10")}
  ${g("cabinets", "M284 44h100v36H284zM334 44v36M276 100h116v7H276zM284 107h100v39H284zM334 107v39M284 120h100")}
  ${g("floor", "M8 154h384M8 164h384M8 178h384M60 154v10M130 154v10M200 154v10M270 154v10M340 154v10M40 164v14M110 164v14M180 164v14M250 164v14M320 164v14")}</svg>`; };
const parts = (lines) => new Set(lines.map((l) => ITEM[l.item].part));

// ---------------- contractor ----------------
export async function mountShop(root, api, opts = {}) {
  root.classList.add("ow");
  const link = opts.link || ((t) => `${location.origin}/u/#${t}`);
  let me = await api("me"), screen = "list", id = null, draft = fresh();
  function fresh() { return { first: "", label: "", from: opts.from || "", closes: "", note: "", approved: false, wishes: [], rooms: [{ type: "bath", opened: [] }] }; }
  const job = () => me.jobs.find((j) => j.id === id);
  const put = (j) => { const i = me.jobs.findIndex((x) => x.id === j.id); if (i < 0) me.jobs.unshift(j); else me.jobs[i] = j; };
  const fail = (e) => { const b = root.querySelector(".err"); if (b) { b.textContent = e.message; b.scrollIntoView({ block: "nearest" }); } };

  const list = () => { const r = me.results, need = me.jobs.filter((j) => j.state === "picked");
    return `<div class="top"><div class="pad"><h1>${need.length ? `${esc(need[0].first)} picked ${usd(need[0].picked)} of upgrades` : "What's open this week?"}</h1>
      <p class="m">${need.length ? "Bring your own agreement, sign it with them, then record it here." : "Tap what's open. You get a short menu to text the homeowner."}</p>
      ${need.length ? `<button class="go wide" data-open="${need[0].id}">Open ${esc(need[0].first)}'s job</button>` : ""}<button class="${need.length ? "" : "go "}wide" data-act="${me.ready ? "new" : "prices"}">${me.ready ? "New menu" : "Set your prices first"}</button></div></div>
      <div class="pad"><div class="err" role="alert"></div>
      <div class="stats"><div><b class="big">${usd(r.collected)}</b><span>collected</span></div><div><b class="big">${usd(r.kept)}</b><span>you kept, after costs and our fee</span></div><div><b class="big">${r.sent ? `${r.bought} of ${r.sent}` : "0"}</b><span>homeowners bought</span></div></div>
      ${me.jobs.length ? `<div><h2>Menus</h2><div class="list" style="margin-top:10px">${me.jobs.map((j) => `<button class="item" data-open="${j.id}"><span><b>${esc(j.first)}${j.label ? `, ${esc(j.label)}` : ""}</b><span class="m">${STATE[j.state]}</span></span><span class="tag ${["signed", "collected"].includes(j.state) ? "ok" : ""}">${["passed", "cancelled"].includes(j.state) ? "" : usd(j.signed || j.picked || j.total)}</span></button>`).join("")}</div></div>` : ""}
      <div class="row"><button data-act="prices">Your prices</button></div></div>`; };

  const form = () => `<div class="bar"><h2>New menu</h2><button data-act="list">Back</button></div><div class="pad"><div class="err" role="alert"></div>
      <label>Homeowner's first name<input data-f="first" maxlength="40" autocomplete="off" value="${esc(draft.first)}"></label>
      <label>Job name <small>Just for you</small><input data-f="label" maxlength="60" autocomplete="off" value="${esc(draft.label)}"></label>
      <label>Your name <small>They see who it's from</small><input data-f="from" maxlength="60" value="${esc(draft.from)}"></label>
      ${draft.rooms.map((r, n) => `<div class="room"><label>Room<select data-room="${n}">${Object.entries(ROOMS).map(([k, v]) => `<option value="${k}"${k === r.type ? " selected" : ""}>${v}</option>`).join("")}</select></label>
        <div><h3>What's open?</h3><div class="row chips" style="margin-top:8px">${Object.entries(OPENED).map(([k, v]) => `<button data-opened="${n}.${k}" ${press(r.opened.includes(k))}>${v}</button>`).join("")}</div></div>
        ${draft.rooms.length > 1 ? `<div><button data-drop="${n}">Remove room</button></div>` : ""}</div>`).join("")}
      <div><button data-act="room">Add a room</button></div>
      <div><h3>What did they wish for?</h3><p class="m">You heard it on the walkthrough. These go first.</p><div class="row chips" style="margin-top:10px">${Object.entries(WISHES).map(([k, v]) => `<button data-wish="${k}" ${press(draft.wishes.includes(k))}>${v}</button>`).join("")}</div></div>
      <label>One line from you <small>In your own words. They read it first.</small><textarea data-f="note" rows="2" maxlength="240">${esc(draft.note)}</textarea></label>
      <label>When does it close back up?<input type="date" data-f="closes" value="${esc(draft.closes)}"></label>
      <button class="go wide" data-act="create">Build the menu</button></div>`;

  const detail = () => { const j = job(), head = `<div class="bar"><div><h2>${esc(j.first)}</h2><span class="m">${esc(j.label || STATE[j.state])}</span></div><button data-act="list">Back</button></div>`;
    if (j.state === "draft") { const why = blocks(j), sum = total(j.lines);
      return `${head}<div class="pad"><div class="err" role="alert"></div><div><h1>${j.lines.length} choices, ${usd(sum)} in all</h1><p class="m">If they took everything, you'd keep about ${usd(Math.round(sum - costOf(j.lines) - feeOn(sum)))} after costs and our ${FEE_PCT}%.</p></div>
      <div style="border-top:1px solid var(--ln)">${j.lines.map((l) => { const i = ITEM[l.item]; return `<div class="line" data-line="${l.id}"><div class="hd"><div><b>${esc(i.name)}</b><div class="fine">${roomName(j.rooms, l.room)}${l.wish ? ". They asked for this" : ""}${i.swap ? ". They pay the difference only" : ""}</div></div><b>${usd(lineTotal(l))}</b></div>
        <div class="nums"><label>How many <small>${i.unit}</small><input type="number" min="0" step="any" data-n="qty" value="${l.qty}"></label><label>Price each <small>to them</small><input type="number" min="0" step="any" data-n="price" value="${l.price}"></label><button data-cut="${l.id}">Remove</button></div>
        ${i.claim ? `<div class="flag"><label class="ck1"><input type="checkbox" data-clear="${l.id}"${l.cleared ? " checked" : ""}><span>I checked. The claim doesn't owe this, and code doesn't require it. If either might be true, the insurer gets asked first.</span></label></div>` : ""}</div>`; }).join("")}</div>
      <label class="ck1"><input type="checkbox" data-approved${j.approved ? " checked" : ""}><span>The claim is approved and ${esc(j.first)} has signed for the rebuild.</span></label>
      ${why.length ? `<p class="m" style="margin:0">Before it can go out: ${esc(why.join(". "))}.</p>` : ""}
      <button class="go wide" data-act="send" ${why.length ? "disabled" : ""}>Send ${esc(j.first)} the menu</button></div>`; }
    const picks = j.choice ? j.lines.filter((l) => j.choice.picks.includes(l.id)) : [], url = link(j.tok);
    const text = `Hi ${j.first}, while your walls are open there are a few things that are easier to do now than later. No pressure, "no thanks" is fine: ${url}`;
    return `${head}<div class="pad"><div class="err" role="alert"></div>
      ${j.state === "sent" ? `<div class="call"><h2>Text this to ${esc(j.first)}</h2><p style="margin:0;overflow-wrap:anywhere" id="ow-msg">${esc(text)}</p><div class="row"><a class="b go grow" href="sms:?&body=${encodeURIComponent(text)}" data-act="text">Text it</a><button class="grow" data-act="copy">Copy</button></div></div>` : ""}
      ${j.state === "passed" ? `<div><h1>${esc(j.first)} said no thanks</h1><p class="m">That's a good answer too. Don't ask twice.</p></div>` : ""}
      ${picks.length ? `<div><h1>${usd(j.signed || total(picks))} ${j.state === "picked" ? "picked" : STATE[j.state].toLowerCase()}</h1></div><table><tbody>${picks.map((l) => `<tr><td>${esc(ITEM[l.item].name)}<div class="fine">${roomName(j.rooms, l.room)}${amount(l) ? `, ${amount(l)}` : ""}</div></td><td style="text-align:right">${usd(lineTotal(l))}</td></tr>`).join("")}</tbody></table>` : ""}
      ${j.choice?.question ? `<div class="call"><h3>${esc(j.first)} asked</h3><p style="margin:0">${esc(j.choice.question)}</p></div>` : ""}
      ${j.state === "picked" ? `<div class="call"><h2>Sign it on your own agreement</h2><p style="margin:0">Keep it apart from the insurance contract and give ${esc(j.first)} ${CANCEL_DAYS} business days to cancel. Then record it.</p><label>Signed amount<input type="number" min="0" step="any" id="ow-amt" value="${total(picks)}"></label><button class="go" data-act="signed">Record it as signed</button></div>` : ""}
      ${["signed", "collected"].includes(j.state) ? `<div class="call"><h2>${j.collected ? `${usd(j.collected)} collected` : "Paid yet?"}</h2><p style="margin:0">${j.collected ? `Our fee on this job is ${usd(feeOn(j.collected))}.` : `You owe us nothing until ${esc(j.first)} pays you.`}</p><label>Collected so far<input type="number" min="0" step="any" id="ow-amt" value="${j.collected || j.signed}"></label><div class="row"><button class="go grow" data-act="collected">Save</button>${j.collected ? "" : `<button class="grow" data-act="cancel">They cancelled</button>`}</div></div>` : ""}</div>`; };

  const priceList = () => `<div class="bar"><h2>Your prices</h2><button data-act="list">Back</button></div><div class="pad"><div class="err" role="alert"></div>
      <p style="margin:0">${me.ready ? "Change these any time. Menus already sent don't change." : "These are examples, not real prices for your area. Put in yours once and you're set."}</p>
      <table><thead><tr><th>Offer it</th><th>They pay</th><th>Costs you</th></tr></thead><tbody>${me.prices.map((p) => `<tr data-p="${p.id}"><td><label><input type="checkbox"${p.on ? " checked" : ""} aria-label="Offer ${esc(p.name)}"><span>${esc(p.name)}<span class="fine" style="display:block">${p.unit === "each" ? "each" : `per ${p.unit}`}${p.swap ? ", difference only" : ""}${p.pct === null ? "" : `. ${p.pct}% of homeowners pick it`}</span></span></label></td><td><input type="number" min="0" step="any" value="${p.price}" aria-label="Price of ${esc(p.name)}"></td><td><input type="number" min="0" step="any" value="${p.cost}" aria-label="Your cost for ${esc(p.name)}"></td></tr>`).join("")}</tbody></table>
      <button class="go wide" data-act="saveprices">These are my prices</button></div>`;

  const draw = (top = true) => { root.innerHTML = { list, new: form, job: detail, prices: priceList }[screen](); if (top) (opts.scroller || window).scrollTo?.(0, 0); };
  const run = async (btn, f) => { const e = root.querySelector(".err"); if (e) e.textContent = ""; if (btn) btn.disabled = true; try { await f(); } catch (x) { if (btn) btn.disabled = false; fail(x); } };
  const edit = async (change) => { const j = job(); change(j); put(await api("save", { id: j.id, approved: j.approved, lines: j.lines })); draw(false); };
  const act = {
    list: async () => { me = await api("me"); screen = "list"; draw(); }, new: () => { draft = fresh(); screen = "new"; draw(); }, prices: () => { screen = "prices"; draw(); },
    room: () => { draft.rooms.push({ type: "kitchen", opened: [] }); draw(false); },
    create: async () => { const j = await api("create", draft); put(j); id = j.id; screen = "job"; draw(); },
    send: async () => { put(await api("send", { id })); draw(); },
    signed: async () => { put(await api("signed", { id, amount: root.querySelector("#ow-amt").value })); draw(); },
    collected: async () => { put(await api("collected", { id, amount: root.querySelector("#ow-amt").value })); draw(); },
    cancel: async () => { put(await api("cancel", { id })); draw(); },
    copy: async (b) => { try { await navigator.clipboard.writeText(root.querySelector("#ow-msg").textContent); b.textContent = "Copied"; } catch { b.textContent = "Press and hold the text"; } b.disabled = false; },
    saveprices: async () => { me = await api("prices", { prices: [...root.querySelectorAll("[data-p]")].map((r) => { const [on, price, cost] = r.querySelectorAll("input"); return { id: r.dataset.p, on: on.checked, price: price.value, cost: cost.value }; }) }); screen = "list"; draw(); },
  };
  root.onclick = (e) => { const b = e.target.closest("button,a"); if (!b) return; const d = b.dataset;
    if (d.act === "text") { if (opts.onText) { e.preventDefault(); opts.onText(); } }
    else if (d.act) run(b, () => act[d.act](b));
    else if (d.open) { id = d.open; screen = "job"; draw(); }
    else if (d.opened) { const [n, k] = d.opened.split("."), o = draft.rooms[n].opened; o.includes(k) ? o.splice(o.indexOf(k), 1) : o.push(k); b.setAttribute("aria-pressed", o.includes(k)); }
    else if (d.wish) { const w = draft.wishes; w.includes(d.wish) ? w.splice(w.indexOf(d.wish), 1) : w.push(d.wish); b.setAttribute("aria-pressed", w.includes(d.wish)); }
    else if (d.drop) { draft.rooms.splice(+d.drop, 1); draw(false); }
    else if (d.cut) run(b, () => edit((j) => (j.lines = j.lines.filter((l) => l.id !== d.cut)))); };
  root.onchange = (e) => { const t = e.target, d = t.dataset;
    if (d.f) draft[d.f] = t.value; else if (d.room) draft.rooms[d.room].type = t.value;
    else if (d.n) run(null, () => edit((j) => (j.lines.find((l) => l.id === t.closest("[data-line]").dataset.line)[d.n] = t.value)));
    else if (d.clear) run(null, () => edit((j) => (j.lines.find((l) => l.id === d.clear).cleared = t.checked)));
    else if ("approved" in d) run(null, () => edit((j) => (j.approved = t.checked))); };
  root.oninput = (e) => { if (e.target.dataset.f) draft[e.target.dataset.f] = e.target.value; };
  draw();
  opts.onReady?.({ open: (j) => { id = j; screen = "job"; draw(); }, sync: async () => { me = await api("me"); if (screen === "list" || screen === "job") draw(false); } });
}

// ---------------- homeowner ----------------
export async function mountHome(root, api, tok, opts = {}) {
  root.classList.add("ow");
  let v = await api(`menu/${tok}`), on = new Set(v.choice?.picks || []), editing = !v.choice, q = "";
  const chosen = () => v.lines.filter((l) => on.has(l.id));
  const draw = () => { const sum = total(chosen());
    const head = (h, p) => `<div class="top"><div class="pad"><h1>${h}</h1><p style="margin:0">${p}</p>${cutaway(parts(editing || v.choice?.picks.length ? chosen() : []))}</div></div>`;
    if (!editing) { const none = v.choice.none;
      root.innerHTML = `${head(none ? "No thanks it is." : v.signed ? "You're all set." : `Got it, ${esc(v.first)}.`, none ? "Nothing changes. Your rebuild goes ahead just as planned." : v.signed ? `You signed for ${usd(v.signed)} of upgrades with ${esc(v.company)}.` : `${esc(v.from || v.company)} will bring you a written agreement. Nothing is bought until you sign it.`)}
      <div class="pad"><div class="err" role="alert"></div>${none ? "" : `<table><tbody>${chosen().map((l) => `<tr><td>${esc(ITEM[l.item].name)}</td><td style="text-align:right">${usd(lineTotal(l))}</td></tr>`).join("")}</tbody></table>`}
      ${v.signed ? `<p class="m" style="margin:0">You can cancel within ${CANCEL_DAYS} business days of signing. Your agreement says how.</p>` : `<button data-act="edit">Change my answer</button>`}</div>`; opts.onDraw?.(); return; }
    root.innerHTML = `${head("While it's open", v.closes ? `Your home closes back up around ${day(v.closes)}. A few things are easier to do before then.` : "A few things are easier to do before the walls close back up.")}
      <div class="pad">${v.note ? `<div><p style="margin:0;font-size:18px">${esc(v.note)}</p><p class="m">${esc(v.from || v.company)}</p></div>` : ""}
      <div class="call"><h3>This is extra, and it's up to you</h3><p style="margin:0">Your insurance pays to put things back. It doesn't pay for these. Skipping them won't slow your repair or change your claim.</p></div>
      <div style="display:grid;gap:10px">${v.lines.map((l) => { const i = ITEM[l.item], yes = on.has(l.id); return `<button class="pickr" data-pick="${l.id}" ${press(yes)}><b>${esc(i.name)}</b><span class="pr">${usd(lineTotal(l))}</span><span class="why">${esc(i.why)} ${roomName(v.rooms, l.room)}${amount(l) ? `, ${amount(l)}` : ""}.${l.wish ? " You mentioned this." : ""}</span><span class="st">${yes ? "Added. Tap to take it off" : "Add this"}</span></button>`; }).join("")}</div>
      <div class="sum"><b>You'd pay</b><b class="big" aria-live="polite">${usd(sum)}</b></div>
      <label>Any questions?<textarea rows="2" maxlength="300" id="ow-q">${esc(q)}</textarea></label><div class="err" role="alert"></div>
      <div style="display:grid;gap:10px"><button class="wide go" data-act="send" ${on.size ? "" : "disabled"}>Send my picks</button><button class="wide" data-act="none">No thanks</button></div>
      <p class="fine" style="margin:0">Sending your picks isn't a contract. You'll see it in writing first, and you can cancel within ${CANCEL_DAYS} business days of signing. If you think your claim should cover something here, ask your insurance company before you pay for it. ${esc(v.company)} pays EDIFY, who made this page, a fee when you buy an upgrade.</p></div>`; opts.onDraw?.(); };
  root.onclick = async (e) => { const b = e.target.closest("button"); if (!b) return; q = root.querySelector("#ow-q")?.value || "";
    if (b.dataset.pick) { const k = b.dataset.pick; on.has(k) ? on.delete(k) : on.add(k); draw(); root.querySelector(`[data-pick="${k}"]`).focus({ preventScroll: true }); return; }
    if (b.dataset.act === "edit") { editing = true; draw(); return; }
    b.disabled = true;
    try { const none = b.dataset.act === "none"; v = await api(`menu/${tok}`, { picks: none ? [] : [...on], none, question: q }); on = new Set(v.choice.picks); editing = false; draw(); (opts.scroller || window).scrollTo?.(0, 0); }
    catch (x) { b.disabled = false; root.querySelector(".err").textContent = x.message; } };
  draw();
  opts.onReady?.({ sync: async () => { v = await api(`menu/${tok}`); if (v.choice) { on = new Set(v.choice.picks); editing = false; } draw(); } });
}
