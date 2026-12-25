// EDIFY Clock screens. Each mount takes a root element and an api(path, body) function,
// so the live pages (fetch) and the demo (in the browser) draw exactly the same thing.
import { LIMIT_MIN, LOSS, PAYERS, ANSWERS, ASKS, STOP_REASONS, SURFACES, STANDARD, promptsFor, clockOf, fmtLeft, fmtMin, fmtDays, esc, badgeSvg } from "./core.js";

const T = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const D = (iso) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
export const liveApi = (query = "") => async (path, body) => {
  let r; try { r = await fetch(`/api/clock/${path}${query}`, body ? { method: "POST", credentials: "same-origin", headers: { "x-edify": "1", "content-type": "application/json" }, body: JSON.stringify(body) } : { credentials: "same-origin" }); }
  catch { throw new Error("No signal. Nothing was saved. Try again in a moment."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || "Something went wrong. Please try again."), { status: r.status });
  return d;
};

const TICKS = Array.from({ length: LIMIT_MIN }, (_, i) => { const a = (i * 2 * Math.PI) / LIMIT_MIN, s = Math.sin(a), c = -Math.cos(a), r1 = i % 10 ? 88 : 83; return `<line x1="${(100 + r1 * s).toFixed(2)}" y1="${(100 + r1 * c).toFixed(2)}" x2="${(100 + 97 * s).toFixed(2)}" y2="${(100 + 97 * c).toFixed(2)}"/>`; }).join("");
const dial = (small) => `<div class="dial${small ? " sm" : ""}" role="timer"><svg viewBox="0 0 200 200" aria-hidden="true">${TICKS}</svg><div><b class="big"></b><span></span></div></div>`;
function setDial(el, job, now) {
  if (!el) return;
  const k = clockOf(job, now), used = Math.min(LIMIT_MIN, Math.floor(k.minutes || 0)), done = k.state.startsWith("sent");
  if (el.dataset.u !== used + k.state) { el.dataset.u = used + k.state; el.querySelectorAll("line").forEach((l, i) => l.setAttribute("class", i < used ? (done ? "used" : "") : k.state === "stopped" ? "" : "on")); }
  el.classList.toggle("late", k.state === "late" || k.state === "sent-late");
  const small = el.classList.contains("sm");
  const [big, sub] = done ? [small ? fmtMin(k.minutes).replace(" hr", "h").replace(" min", "m") : fmtMin(k.minutes), "from arrival to sent"] : k.state === "stopped" ? ["Off", "clock stopped"] : k.state === "late" ? [small ? "Late" : `+${fmtLeft(k.left)}`, "past two hours"] : [fmtLeft(k.left), "left to send it"];
  el.querySelector(".big").textContent = big; el.querySelector("span").textContent = sub;
}
const press = (on) => `aria-pressed="${!!on}"`;
const busy = async (btn, f, box) => { if (box) box.textContent = ""; if (btn) btn.disabled = true; try { return await f(); } catch (e) { if (box) box.textContent = e.message; } finally { if (btn) btn.disabled = false; } };
const copy = async (btn, text) => { const t = btn.textContent; try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; } catch { btn.textContent = "Press and hold the text to copy"; } setTimeout(() => (btn.textContent = t), 1800); };
const loop = (root, every, f) => { const t = setInterval(() => (root.isConnected ? f() : clearInterval(t)), every); };

// ---------------- estimator ----------------
export async function mountApp(root, api, opts = {}) {
  root.classList.add("ck");
  const links = opts.links || ((kind, tok) => `${location.origin}/${kind === "home" ? "c" : "a"}/#${tok}`);
  let me = await api("me"), skew = Date.parse(me.now) - Date.now(), screen = "list", id = null, tab = "walk", room = null, sure = false, asks = [], logging = false, last = "";
  let draft = { payer: "insurance", loss: "Water" }; try { draft.estimator = localStorage.getItem("ck-name") || ""; } catch {}
  if (opts.estimator) draft.estimator = opts.estimator;
  const now = () => Date.now() + skew, job = () => me.jobs.find((j) => j.id === id);
  const refresh = async () => { me = await api("me"); skew = Date.parse(me.now) - Date.now(); };
  const put = (j) => { const i = me.jobs.findIndex((x) => x.id === j.id); if (i < 0) me.jobs.unshift(j); else me.jobs[i] = j; };
  const errBox = () => root.querySelector(".err");
  // Answers save in the background, one at a time, always the newest version.
  let saving = null, dirty = false;
  const autosave = () => { dirty = true; saving ||= (async () => { while (dirty) { dirty = false; const j = job(); if (!j) break; try { await api("save", { id: j.id, rooms: j.rooms, checks: j.checks }); } catch (e) { const b = errBox(); if (b) b.textContent = e.message; } } saving = null; })(); return saving; };

  const list = () => {
    const live = me.jobs.filter((j) => ["running", "late"].includes(clockOf(j, now()).state)), out = me.jobs.filter((j) => j.sentAt && j.outcome === "open"), r = me.record;
    const past = me.jobs.filter((j) => j.stoppedAt || (j.sentAt && j.outcome !== "open")).slice(0, 12);
    const state = (j) => j.stoppedAt ? "Stopped" : j.outcome === "signed" ? "Signed" : j.outcome === "lost" ? "Lost" : "";
    const wait = (j) => { const a = j.replies.at(-1); if (j.sentTo === "homeowner") return "With the homeowner"; if (!a || a.type === "review") return `With ${esc(j.carrier)}, ${fmtDays((now() - Date.parse(j.sentAt)) / 864e5)}`; return a.type === "approved" ? "Adjuster approved it" : `Adjuster asked: ${esc(a.asks.map((x) => ASKS[x]).join(", ").toLowerCase())}`; };
    return `<div class="top"><div class="pad" style="justify-items:stretch;text-align:left"><h1>${live.length ? "On the clock" : "Walking up to the door?"}</h1>
      ${live.map((j) => `<button class="item" data-open="${j.id}" style="background:none;color:#fff;border-color:#4a4e57">${dial(true).replace("<div class", `<div data-dial="${j.id}" style="flex:none" class`)}<span><b>${esc(j.first)}</b><span class="m">${esc(j.label || j.loss)}. Arrived ${T(j.startedAt)}</span></span></button>`).join("")}
      <button class="go wide" data-act="new">Start the clock</button></div></div>
      <div class="pad"><div class="err" role="alert"></div>
      <div><h2>Your record</h2><p class="m">Last 90 days. Every clock you start counts.</p></div>
      <div class="stats"><div><b class="big">${r.jobs ? r.onTimePct + "%" : "0"}</b><span>${r.jobs ? "sent within 2 hours" : "jobs timed"}</span></div><div><b class="big">${r.medianMin === null ? "0:00" : fmtLeft(r.medianMin).slice(0, -3)}</b><span>typical time, arrival to sent</span></div><div><b class="big">${r.heardAll ? `${r.heardYes}/${r.heardAll}` : "0"}</b><span>homeowners felt listened to</span></div></div>
      <div class="call">${r.earned ? `<h3>You hold the two-hour badge</h3>` : `<h3>To earn the two-hour badge</h3><p class="m" style="margin:0">${esc(r.needs.join(". "))}.</p>`}<div class="row"><button data-act="record">${me.settings.published ? "Public record" : "Set up public record"}</button></div></div>
      ${out.length ? `<div><h2>Sent, not signed yet</h2><div class="list" style="margin-top:10px">${out.map((j) => `<button class="item" data-open="${j.id}"><span><b>${esc(j.first)}${j.label ? `, ${esc(j.label)}` : ""}</b><span class="m">${wait(j)}</span></span><span class="tag ${j.clock.state === "sent" ? "ok" : "no"}">${fmtMin(j.clock.minutes)}</span></button>`).join("")}</div></div>` : ""}
      ${carriersHtml()}
      ${past.length ? `<div><h2>Closed</h2><div class="list" style="margin-top:10px">${past.map((j) => `<button class="item" data-open="${j.id}"><span><b>${esc(j.first)}${j.label ? `, ${esc(j.label)}` : ""}</b><span class="m">${D(j.startedAt)}. ${state(j)}</span></span><span class="tag">${j.sentAt ? fmtMin(j.clock.minutes) : ""}</span></button>`).join("")}</div></div>` : ""}</div>`;
  };
  const carriersHtml = () => { const cs = me.carriers.filter((c) => c.answered); if (!cs.length) return "";
    return `<div><h2>How each carrier answers you</h2><table style="margin-top:6px"><thead><tr><th>Carrier</th><th>First answer</th><th>Approved as sent</th></tr></thead><tbody>${cs.map((c) => { const n = me.network.find((x) => x.carrier === c.carrier); return `<tr><td><b>${esc(c.carrier)}</b><br><span class="fine">${c.answered} job${c.answered > 1 ? "s" : ""}</span></td><td>${fmtDays(c.medianDays)}${n ? `<br><span class="fine">${fmtDays(n.medianDays)} across ${n.companies} companies</span>` : ""}</td><td>${c.asSentPct}%${n ? `<br><span class="fine">${n.asSentPct}% across ${n.companies} companies</span>` : ""}</td></tr>`; }).join("")}</tbody></table></div>`; };

  const startForm = () => `<div class="bar"><div class="t"><h2>New job</h2></div><button data-act="list">Back</button></div><form class="pad" id="ck-start" novalidate>
      <label>Homeowner's first name<input name="first" autocomplete="off" maxlength="40" value="${esc(draft.first)}"></label>
      <label>Job name <small>Street or room, just for you and the adjuster</small><input name="label" autocomplete="off" maxlength="60" value="${esc(draft.label)}"></label>
      <div><h3 style="margin-bottom:8px">Type of job</h3><div class="row chips">${LOSS.map((l) => `<button type="button" data-set="loss" data-v="${l}" ${press(draft.loss === l)}>${l}</button>`).join("")}</div></div>
      <div><h3 style="margin-bottom:8px">Who pays?</h3><div class="seg">${Object.entries(PAYERS).map(([k, v]) => `<button type="button" data-set="payer" data-v="${k}" ${press(draft.payer === k)}>${v}</button>`).join("")}</div></div>
      ${draft.payer === "insurance" ? `<label>Insurance company<select name="carrier"><option value="">Pick one</option>${me.carrierList.map((c) => `<option${draft.carrier === c ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>` : ""}
      <label>Your name <small>The homeowner sees this</small><input name="estimator" autocomplete="name" maxlength="60" value="${esc(draft.estimator)}"></label>
      <div class="err" role="alert"></div><button class="go wide" type="submit">I'm at the door. Start.</button></form>`;

  const bar = (j) => `<div class="bar">${dial(true).replace("<div class", `<div data-dial="${j.id}" class`)}<div><h2>${esc(j.first)}</h2><span class="m">${esc([j.label, j.carrier].filter(Boolean).join(", ") || j.loss)}</span></div><button data-act="list">All jobs</button></div>`;
  const ask = (p) => `<div class="item"><span>${esc(p.text)}</span><span class="yn" role="group" aria-label="${esc(p.text)}"><button class="y" data-chk="${p.id}" data-scope="${p.scope}" data-v="in" ${press(p.state === "in")}>In</button><button data-chk="${p.id}" data-scope="${p.scope}" data-v="no" ${press(p.state === "no")}>No</button></span></div>`;
  const walk = (j) => { const r = j.rooms.find((x) => x.id === room) || j.rooms.at(-1), all = promptsFor(j); room = r?.id;
    return `<div class="pad"><div><h2>${j.rooms.length ? "Rooms" : "Listen first. Then add the first room."}</h2><div class="row chips" style="margin-top:10px">${j.rooms.map((x) => `<button data-room="${x.id}" ${press(x.id === room)}>${esc(x.name)}</button>`).join("")}</div>
      <div class="row chips" style="margin-top:8px">${["Kitchen", "Bathroom", "Living room", "Bedroom", "Hall", "Basement"].map((n) => `<button data-add="${n}">+ ${n}</button>`).join("")}<button data-add="">+ Other</button></div></div>
      ${r ? `<div><h2>${esc(r.name)}: what's affected?</h2><p class="m">Ceiling to floor.</p><div class="row chips" style="margin-top:10px">${Object.entries(SURFACES).map(([k, [n]]) => `<button data-surf="${k}" ${press(r.surfaces.includes(k))}>${n}</button>`).join("")}</div></div>
      ${Object.entries(SURFACES).filter(([k]) => r.surfaces.includes(k)).map(([k, [n]]) => `<div><h3>${n}: easy to miss</h3><div class="list" style="margin-top:6px">${all.filter((p) => p.scope === r.id && p.id.startsWith(k + ".")).map(ask).join("")}</div></div>`).join("")}
      <button class="txt" data-act="rmroom">Remove ${esc(r.name)}</button>` : ""}<div class="err" role="alert"></div></div>`; };
  const send = (j) => { const all = promptsFor(j), open = all.filter((p) => !p.state), whole = all.filter((p) => p.scope === "job"), mem = me.carriers.find((c) => c.carrier === j.carrier), net = me.network.find((c) => c.carrier === j.carrier), top = mem?.asks.length ? mem.asks.slice(0, 3).map((a) => `${a.text} (${a.n} of ${mem.sent} jobs)`) : net?.asks.slice(0, 3).map((a) => `${a.text} (${a.n} of ${net.answered} jobs across ${net.companies} companies)`);
    const rooms = [...new Set(open.filter((p) => p.scope !== "job").map((p) => p.room))];
    return `<div class="pad">${top?.length ? `<div class="call"><h3>${esc(j.carrier)} usually asks for</h3><ul style="margin:0;padding-left:20px">${top.map((t) => `<li>${esc(t)}</li>`).join("")}</ul><p class="m" style="margin:0">Put it in now and save the back and forth.</p></div>` : ""}
      ${whole.length ? `<div><h2>Whole job</h2><div class="list" style="margin-top:8px">${whole.map(ask).join("")}</div></div>` : ""}
      ${rooms.length ? `<p><b>${open.filter((p) => p.scope !== "job").length} questions still open</b> in ${esc(rooms.join(", "))}.</p>` : ""}
      <div><h2>Before you hit send</h2><p class="m">Step away for five minutes. Then read it top to bottom as if you were ${esc(j.first)}.</p></div>
      ${j.payer === "insurance" ? `<details><summary>Email for the adjuster</summary><pre id="ck-msg">${esc(adjMsg(j))}</pre><button data-act="copymsg" style="margin-top:8px">Copy email</button></details>` : ""}
      <div class="err" role="alert"></div>
      ${sure ? `<div class="call"><h3>Is it really in their inbox?</h3><p class="m" style="margin:0">This stops the clock and tells ${esc(j.first)}. It can't be undone.</p><div class="row">${j.payer === "insurance" ? `<button class="go grow" data-sent="adjuster">Yes, adjuster has it</button><button class="grow" data-sent="homeowner">Yes, ${esc(j.first)} has it</button>` : `<button class="go grow" data-sent="homeowner">Yes, it's sent</button>`}<button data-act="unsure">Not yet</button></div></div>` : `<button class="go wide" data-act="sure">I sent it. Stop the clock.</button>`}
      <details><summary>This job isn't happening</summary><p class="m">Stopped clocks show on your record.</p><div class="row" style="margin-top:8px">${STOP_REASONS.map((r) => `<button data-stop="${esc(r)}">${esc(r)}</button>`).join("")}</div></details></div>`; };
  const adjMsg = (j) => `Hi, this is ${j.estimator} with ${me.company}. The estimate for ${j.label || j.first} is attached as a PDF and an ESX. I was in the home today at ${T(j.startedAt)}.\n\nItems you may have questions on:\n- \n\nOne tap here tells me you have it, or what else you need:\n${links("adj", j.adjTok)}\n\nThank you,\n${j.estimator}`;
  const homeMsg = (j) => j.sentAt ? `Hi ${j.first}, it's ${j.estimator}. Your estimate went out at ${T(j.sentAt)}. Follow it here: ${links("home", j.homeTok)}` : `Hi ${j.first}, it's ${j.estimator} with ${me.company}. Here's the clock on your estimate: ${links("home", j.homeTok)}`;
  const share = (j) => `<div class="call"><h3>${j.sentAt ? `Tell ${esc(j.first)} it's sent` : `Show ${esc(j.first)} the clock`}</h3><p class="m" style="margin:0">${j.sentAt ? "They can confirm the times and follow the adjuster's answer." : "Text it before you start measuring. They watch it count down with you."}</p><div class="row"><a class="b go grow" data-act="text" href="sms:?&body=${encodeURIComponent(homeMsg(j))}">Text the link</a><button class="grow" data-act="copyhome">Copy link</button></div></div>`;
  const after = (j) => { const k = j.clock, a = j.replies.at(-1);
    return `<div class="top"><div class="pad">${dial().replace("<div class", `<div data-dial="${j.id}" class`)}<h1>${j.stoppedAt ? "Clock stopped" : k.state === "sent" ? `${fmtMin(k.left)} to spare` : "Sent late"}</h1><p class="m">${j.stoppedAt ? esc(j.stopReason) : `Arrived ${T(j.startedAt)}. Sent to the ${j.sentTo} ${T(j.sentAt)}.`}</p></div></div>
      ${j.stoppedAt ? `<div class="pad"><button data-act="list">All jobs</button></div>` : `<div class="pad">${share(j)}
      <ol class="steps2"><li class="d"><b>Sent ${D(j.sentAt)}, ${T(j.sentAt)}</b>${j.scope?.added ? `<span class="m">${j.scope.added} easy-to-miss item${j.scope.added > 1 ? "s" : ""} checked in</span>` : ""}</li>
      <li class="${j.home?.confirmedAt ? "d" : ""}"><b>${j.home?.confirmedAt ? (j.home.timesRight ? `${esc(j.first)} confirmed the times` : `${esc(j.first)} said the times are wrong`) : `${esc(j.first)} hasn't confirmed yet`}</b>${j.home?.heard === true ? `<span class="m">Felt listened to</span>` : j.home?.heard === false ? `<span class="m">Didn't feel listened to. Worth a call.</span>` : ""}</li>
      ${j.sentTo === "adjuster" ? `<li class="${j.adj?.receivedAt ? "d" : ""}"><b>${j.adj?.receivedAt ? `Adjuster has it, ${D(j.adj.receivedAt)}` : "Adjuster hasn't tapped yet"}</b></li>` : ""}
      ${j.payer === "insurance" ? j.replies.map((x) => `<li class="${x.type === "approved" ? "d" : "n"}"><b>${ANSWERS[x.type]}</b><span class="m">${x.asks.length ? esc(x.asks.map((q) => ASKS[q]).join(", ")) + ". " : ""}${D(x.at)}, ${x.from === "adjuster" ? "from the adjuster" : "logged by you"}</span></li>`).join("") : ""}
      <li class="${j.outcome === "signed" ? "d" : j.outcome === "lost" ? "n" : ""}"><b>${j.outcome === "open" ? "Waiting on a signature" : j.outcome === "signed" ? "Signed" : "Lost"}</b></li></ol>
      ${j.payer === "insurance" && a?.type !== "approved" ? (logging ? `<div class="call"><h3>What did the adjuster say?</h3>${answerForm()}</div>` : `<button data-act="log">Log the adjuster's answer</button>`) : ""}
      <div class="err" role="alert"></div><div class="row">${j.outcome === "open" ? `<button class="go grow" data-out="signed">They signed</button><button class="grow" data-out="lost">We lost it</button>` : `<button class="txt" data-out="open">Change the result</button>`}</div>
      <form id="ck-note"><label>Note on ${esc(j.first)}'s page <small>One friendly line</small><input name="note" maxlength="240" value="${esc(j.note)}"></label><button style="margin-top:8px">Save note</button></form></div>`}`; };
  const answerForm = () => `<div class="row"><button class="go grow" data-ans="approved">${ANSWERS.approved}</button><button class="grow" data-ans="review">${ANSWERS.review}</button></div><h3>Or they need</h3><div class="row chips">${Object.entries(ASKS).map(([k, v]) => `<button data-ask="${k}" ${press(asks.includes(k))}>${v}</button>`).join("")}</div>${asks.length ? `<button class="go" data-ans="changes">Save</button>` : ""}`;
  const recordView = () => { const s = me.settings, r = me.record, url = `${opts.origin || location.origin}/verified/${s.slug}`;
    return `<div class="bar"><div class="t"><h2>Public record</h2></div><button data-act="list">Back</button></div><div class="pad"><p style="margin:0">A page anyone can open, with your real numbers. The server keeps the times, and no screen lets anyone change one.</p>
      <form id="ck-pub" style="display:grid;gap:14px"><label>Company name<input name="name" maxlength="80" value="${esc(s.name || me.company)}"></label><label>Web address <small>${esc((opts.origin || location.origin).replace(/^https?:\/\//, ""))}/verified/</small><input name="slug" maxlength="48" autocapitalize="none" value="${esc(s.slug)}" placeholder="your-company"></label><div class="err" role="alert"></div><div class="row"><button class="go grow" name="p" value="1">${s.published ? "Save" : "Make it public"}</button>${s.published ? `<button name="p" value="0">Take it down</button>` : ""}</div></form>
      ${s.published ? `<div class="call"><h3>Your live badge</h3>${badgeSvg(s.name, r).replace("<svg ", '<svg class="badge" ')}<p class="m" style="margin:0">It updates itself, and it goes back to "in progress" if the numbers slip.</p><pre id="ck-embed">${esc(`<a href="${url}"><img src="${opts.origin || location.origin}/api/clock/badge/${s.slug}.svg" width="320" height="84" alt="Two-hour estimates, timed by EDIFY"></a>`)}</pre><div class="row"><button data-act="copyembed">Copy badge code</button><a class="b" data-act="openrec" href="${url}" target="_blank" rel="noopener">See the page</a></div></div>` : ""}</div>`; };

  function draw() {
    const j = job(), focus = document.activeElement, sel = root.contains(focus) && focus.dataset ? Object.entries(focus.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join("") : "";
    root.innerHTML = screen === "new" ? startForm() : screen === "record" ? recordView() : screen === "job" && j ? (j.sentAt || j.stoppedAt ? after(j) : bar(j) + (j.rooms.length || tab === "send" ? "" : `<div class="pad" style="padding-bottom:0">${share(j)}</div>`) + `<div class="tabs2"><button data-tab="walk" ${press(tab === "walk")}>Walk</button><button data-tab="send" ${press(tab === "send")}>Send</button></div>` + (tab === "walk" ? walk(j) : send(j))) : list();
    const key = screen + id + tab + !!j?.sentAt; if (key !== last) { last = key; (opts.scroller || window).scrollTo(0, 0); } else if (sel) root.querySelector(sel)?.focus({ preventScroll: true });
    beat();
  }
  const beat = () => root.querySelectorAll("[data-dial]").forEach((el) => { const j = me.jobs.find((x) => x.id === el.dataset.dial); if (j) setDial(el, j, now()); });
  const keepForm = () => { const f = root.querySelector("#ck-start"); if (f) for (const [k, v] of new FormData(f)) draft[k] = v; };
  const mutate = (btn, path, body, then) => busy(btn, async () => { await saving; put(await api(path, { id, ...body })); then?.(); const fresh = await api("me").catch(() => null); if (fresh) me = fresh; draw(); }, errBox());

  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button,a.b"); if (!b || !root.contains(b)) return; const d = b.dataset, j = job();
    if (d.open) { id = d.open; screen = "job"; tab = "walk"; room = null; sure = logging = false; asks = []; return draw(); }
    if (d.set) { keepForm(); draft[d.set] = d.v; return draw(); }
    if (d.tab) { tab = d.tab; sure = false; return draw(); }
    if (d.room) { room = d.room; return draw(); }
    if ("add" in d) { const n = d.add || "Room", same = j.rooms.filter((r) => r.name === n || r.name.startsWith(n + " ")).length; const r = { id: Math.random().toString(36).slice(2, 10), name: same || !d.add ? `${n} ${same + 1}` : n, surfaces: [], checks: {} }; j.rooms.push(r); room = r.id; draw(); return autosave(); }
    if (d.surf) { const r = j.rooms.find((x) => x.id === room); r.surfaces = r.surfaces.includes(d.surf) ? r.surfaces.filter((x) => x !== d.surf) : [...r.surfaces, d.surf]; draw(); return autosave(); }
    if (d.chk) { const o = d.scope === "job" ? (j.checks ||= {}) : (j.rooms.find((r) => r.id === d.scope).checks ||= {}); if (o[d.chk] === d.v) delete o[d.chk]; else o[d.chk] = d.v; draw(); return autosave(); }
    if (d.sent) return mutate(b, "sent", { to: d.sent }, () => (sure = false));
    if (d.stop) return mutate(b, "stop", { reason: d.stop });
    if (d.out) return mutate(b, "outcome", { outcome: d.out });
    if (d.ask) { asks = asks.includes(d.ask) ? asks.filter((x) => x !== d.ask) : [...asks, d.ask]; return draw(); }
    if (d.ans) return mutate(b, "answer", { type: d.ans, asks }, () => { asks = []; logging = false; });
    switch (d.act) {
      case "new": screen = "new"; return draw();
      case "list": await saving; screen = "list"; id = null; await busy(b, refresh, errBox()); return draw();
      case "record": screen = "record"; return draw();
      case "sure": sure = true; return draw();
      case "unsure": sure = false; return draw();
      case "log": logging = true; return draw();
      case "rmroom": j.rooms = j.rooms.filter((r) => r.id !== room); room = null; draw(); return autosave();
      case "copymsg": return copy(b, root.querySelector("#ck-msg").textContent);
      case "copyembed": return copy(b, root.querySelector("#ck-embed").textContent);
      case "copyhome": return copy(b, links("home", j.homeTok));
      case "text": if (opts.onText) { e.preventDefault(); opts.onText(j); } return;
      case "openrec": if (opts.onRecord) { e.preventDefault(); opts.onRecord(); } return;
    }
  });
  root.addEventListener("submit", (e) => {
    e.preventDefault(); const f = e.target, btn = e.submitter;
    if (f.id === "ck-start") return busy(btn, async () => { keepForm(); const j = await api("start", draft); try { localStorage.setItem("ck-name", draft.estimator); } catch {} put(j); draft = { payer: "insurance", loss: "Water", estimator: draft.estimator }; id = j.id; screen = "job"; tab = "walk"; room = null; sure = false; draw(); }, errBox());
    if (f.id === "ck-note") return mutate(btn, "save", { note: f.note.value });
    if (f.id === "ck-pub") return busy(btn, async () => { me.settings = await api("publish", { name: f.elements.name.value, slug: f.elements.slug.value, published: btn?.value !== "0" }); draw(); }, errBox());
  });
  draw(); loop(root, 1000, beat);
  const typing = () => root.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  const sync = async () => { if (saving || typing() || screen === "new" || screen === "record") return; try { await refresh(); if (!saving && !typing()) draw(); } catch {} };
  loop(root, 30000, () => { if (screen === "list" || job()?.sentAt) sync(); });
  opts.onReady?.({ sync: async () => { await saving; await refresh(); draw(); }, open: (x) => { id = x; screen = "job"; draw(); } });
}

// ---------------- homeowner ----------------
export async function mountHome(root, api, tok, opts = {}) {
  root.classList.add("ck"); let v = null, skew = 0;
  const load = async (body) => { v = await api(`home/${tok}`, body); skew = Date.parse(v.now) - Date.now(); draw(); };
  function draw() {
    const k = v.clock.state, ins = v.payer === "insurance", who = ins ? (v.carrier || "your insurance company") : "", c = v.confirmed;
    const due = new Date(Date.parse(v.startedAt) + LIMIT_MIN * 60000).toISOString();
    const head = v.stoppedAt ? ["This visit was stopped.", `Call ${esc(v.company)} with any questions.`] : v.sentAt ? [`Your estimate is out, ${esc(v.first)}.`, `${esc(v.estimator)} sent it to ${v.sentTo === "adjuster" ? "your adjuster" : "you"} at ${T(v.sentAt)}.`] : k === "late" ? ["We're running late.", `${esc(v.estimator)} promised your estimate by ${T(due)} and is still on it.`] : [`Your estimate goes out by ${T(due)}.`, `${esc(v.estimator)} from ${esc(v.company)} arrived at ${T(v.startedAt)}.`];
    const step = (cls, b, m = "") => `<li class="${cls}"><b>${b}</b>${m ? `<span class="m">${m}</span>` : ""}</li>`;
    root.innerHTML = `<div class="top"><div class="pad"><span class="m">${esc(v.company)}</span>${dial()}<h1>${head[0]}</h1><p class="m">${head[1]}</p></div></div><div class="pad">
      ${v.note ? `<div class="call"><p style="margin:0">"${esc(v.note)}"</p><span class="m">${esc(v.estimator)}</span></div>` : ""}
      ${v.sentAt && !c ? `<div class="call"><h2>Are these times right?</h2><p style="margin:0">Arrived about <b>${T(v.startedAt)}</b>. Sent by <b>${T(v.sentAt)}</b>.</p><div class="row"><button class="go grow" data-ok="1">Yes, that's right</button><button class="grow" data-ok="0">No</button></div></div>` : ""}
      ${c && c.heard === undefined ? `<div class="call"><h2>Did ${esc(v.estimator)} listen to you?</h2><div class="row"><button class="go grow" data-heard="1">Yes</button><button class="grow" data-heard="0">Not really</button></div></div>` : ""}
      ${c && c.heard !== undefined ? `<p><b>Thank you.</b> <span class="m">Your answers are part of ${esc(v.company)}'s record.</span></p>` : ""}<div class="err" role="alert"></div>
      ${v.stoppedAt ? "" : `<ol class="steps2">${step("d", "Your home was walked", T(v.startedAt))}${step(v.sentAt ? "d" : "n", v.sentAt ? "Estimate written and sent" : "Your estimate is being written", v.sentAt ? `${T(v.sentAt)}, ${fmtMin(v.clock.minutes)} after arrival` : "Every room, ceiling to floor")}
      ${ins && v.sentTo !== "homeowner" ? step(v.adjuster || v.received ? "d" : v.sentAt ? "n" : "", v.adjuster || v.received ? "Your adjuster has it" : "Your adjuster reviews it", !v.adjuster && !v.received && v.sentAt ? `Waiting on ${esc(who)} since ${D(v.sentAt)}` : "") + step(v.adjuster?.type === "approved" ? "d" : v.adjuster ? "n" : "", v.adjuster?.type === "approved" ? `Approved ${D(v.adjuster.at)}` : v.adjuster ? "Your adjuster asked for something" : `${esc(who[0].toUpperCase() + who.slice(1))} answers`, v.adjuster?.type === "changes" ? `${esc(v.adjuster.asks.join(", "))}. ${esc(v.estimator)} is on it.` : "") : ""}
      ${step("", "You decide", "Ask anything first. There's no rush.")}</ol>`}
      ${v.record?.jobs ? `<p class="m">${esc(v.company)} has sent ${v.record.onTimePct}% of its last ${v.record.jobs} estimates within two hours. <a href="/verified/${v.record.slug}" data-rec>See the record</a></p>` : ""}
      <p class="fine">${ins ? "Your insurance company decides what your policy covers. " : ""}Timed by EDIFY, which ${esc(v.company)} pays to run this clock. We keep your first name and these times, nothing else about you.</p></div>`;
    beat();
  }
  const beat = () => v && setDial(root.querySelector(".dial"), v, Date.now() + skew);
  root.addEventListener("click", (e) => { const b = e.target.closest("button"); if (e.target.closest("[data-rec]") && opts.onRecord) { e.preventDefault(); return opts.onRecord(); } if (!b) return; if (b.dataset.ok) busy(b, () => load({ timesRight: b.dataset.ok === "1" }), root.querySelector(".err")); if (b.dataset.heard) busy(b, () => load({ heard: b.dataset.heard === "1" }), root.querySelector(".err")); });
  await load(); loop(root, 1000, beat); loop(root, 20000, () => { if (!document.hidden) load().catch(() => {}); });
  opts.onReady?.({ sync: () => load() });
}

// ---------------- adjuster ----------------
export async function mountAdjuster(root, api, tok, opts = {}) {
  root.classList.add("ck"); let v = null, asks = [];
  const load = async (body) => { v = await api(`adjuster/${tok}`, body); draw(); };
  function draw() {
    const a = v.answers?.at(-1);
    root.innerHTML = v.waiting ? `<div class="pad"><h1>Not sent yet</h1><p class="m">${esc(v.estimator)} from ${esc(v.company)} is still writing this one. This page opens up when it goes out.</p></div>` : `<div class="pad"><div><span class="m">${esc(v.company)}</span><h1>${esc(v.label)}</h1><p class="m">${esc(v.estimator)} arrived ${T(v.startedAt)} and sent the estimate ${T(v.sentAt)}, ${D(v.sentAt)}. The PDF and ESX are in the email.</p></div>
      ${v.receivedAt ? `<p><b class="tag ok">You have it.</b> <span class="m">${esc(v.estimator)} knows. No need to call.</span></p>` : `<button class="go wide" data-got>I have it</button>`}
      ${a ? `<div class="call"><h3>You said: ${ANSWERS[a.type].toLowerCase()}</h3>${a.asks.length ? `<p class="m" style="margin:0">${esc(a.asks.map((x) => ASKS[x]).join(", "))}</p>` : ""}</div>` : ""}
      ${a?.type === "approved" ? "" : `<div><h2>${a ? "Anything new?" : "When you've looked at it"}</h2><div class="row" style="margin-top:10px"><button class="grow" data-ans="approved">${ANSWERS.approved}</button><button class="grow" data-ans="review">${ANSWERS.review}</button></div></div>
      <div><h3>Need something? Tap it.</h3><div class="row chips" style="margin-top:10px">${Object.entries(ASKS).map(([k, t]) => `<button data-ask="${k}" ${press(asks.includes(k))}>${t}</button>`).join("")}</div></div>${asks.length ? `<button class="go wide" data-ans="changes">Ask ${esc(v.estimator)}</button>` : ""}`}
      <div class="err" role="alert"></div><p class="fine">No login. Tapping here is a courtesy note to the contractor, not a coverage decision. Timed by EDIFY. We save the time and the answer by insurance company, never your name. The contractor pays for this service.</p></div>`;
  }
  root.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset, box = root.querySelector(".err");
    if (d.ask) { asks = asks.includes(d.ask) ? asks.filter((x) => x !== d.ask) : [...asks, d.ask]; draw(); root.querySelector(`[data-ask="${d.ask}"]`)?.focus(); }
    else if ("got" in d) busy(b, () => load({}), box); else if (d.ans) busy(b, () => load({ type: d.ans, asks }).then(() => { asks = []; draw(); }), box); });
  await load(); opts.onReady?.({ sync: () => load() });
}

// ---------------- public record ----------------
export function recordHtml(v) {
  const r = v.record, s = v.standard || STANDARD;
  return `<div class="top"><div class="pad"><span class="m">Two-hour record</span><h1>${esc(v.name)}</h1><div class="big" style="font-size:clamp(64px,22cqi,104px)">${r.jobs ? r.onTimePct + "%" : "New"}</div><p class="m">${r.jobs ? `${r.onTime} of ${r.jobs} estimates sent within two hours of arriving, last ${v.windowDays} days` : "No finished jobs on the clock yet."}</p></div></div>
    <div class="pad"><p style="margin:0">${r.earned ? `<b class="tag ok">Holds the two-hour badge.</b>` : `<b>Still building the badge.</b> <span class="m">Needs ${esc(r.needs.join(", "))}.</span>`}</p>
    <div class="stats"><div><b class="big">${r.medianMin === null ? "0:00" : fmtLeft(r.medianMin).slice(0, -3)}</b><span>typical time, arrival to sent</span></div><div><b class="big">${r.backed}</b><span>confirmed by the homeowner or adjuster</span></div><div><b class="big">${r.heardAll ? `${r.heardYes}/${r.heardAll}` : "0"}</b><span>homeowners felt listened to</span></div></div>
    <div><h2>The misses are here too</h2><div class="list" style="margin-top:8px"><div class="item"><span>Late</span><b>${r.jobs - r.onTime - r.disputed}</b></div><div class="item"><span>Homeowner said the times were wrong</span><b>${r.disputed}</b></div><div class="item"><span>Clocks stopped before sending</span><b>${r.stopped}</b></div></div></div>
    <div><h2>How it's measured</h2><p>The clock starts when the estimator arrives and stops when the estimate is sent. Our server keeps the time. Every started clock counts, none can be deleted, and the homeowner gets the same clock on their own phone.</p><p>The badge takes ${s.jobs} jobs in ${v.windowDays} days, ${s.onTime}% on time, ${s.backed}% confirmed from outside the company, and no more than ${s.stopped}% stopped. It drops off when the numbers do.</p></div>
    <p class="fine">${esc(v.name)} is a paying EDIFY client. Paying doesn't change the numbers. This record covers speed and listening only. EDIFY does not check licenses, insurance, prices or workmanship, so check those yourself.</p></div>`;
}
