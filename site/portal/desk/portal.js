// Second Chair inside the client portal: talks to /api/desk.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export function portal(client) {
  const admin = !!client, door = admin ? "/portal/admin/" : "/second-chair/in/";
  const api = async (path, body) => {
    const u = "/api/desk/" + path + (client ? (path.includes("?") ? "&" : "?") + "client=" + encodeURIComponent(client) : "");
    let r; try { r = await fetch(u, { credentials: "same-origin", method: body ? "POST" : "GET", headers: { "x-edify": "1", ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); }
    catch { throw new Error("You're offline. Nothing was lost on this screen. Try again when you have signal."); }
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { location.replace(door); throw new Error("Please sign in."); }
    if (!r.ok) throw Object.assign(new Error(d.error || "That didn't work. Try again."), { status: r.status, clash: d.clash, job: d.job });
    return d;
  };
  return {
    mail: true, draftKey: "second-chair-draft-" + (client || "me"),
    home: () => api("home"),
    get: async (id) => (await api("job?id=" + encodeURIComponent(id))).job,
    create: async () => (await api("new", {})).job,
    save: (id, patch, from) => api("save", { id, patch, from }), // from: how new the job on this screen is, so nobody's words get replaced without them seeing
    pulse: (id) => api("pulse" + (id ? "?job=" + encodeURIComponent(id) : "")),
    people: (b) => api("people", b),
    del: (id) => api("delete", { id }),
    door, signOut: () => fetch("/api/portal/logout", { method: "POST", credentials: "same-origin", headers: { "x-edify": "1", "content-type": "application/json" }, body: "{}" }),
    billing: async () => { const r = await fetch("/api/chair/billing", { method: "POST", credentials: "same-origin", headers: { "x-edify": "1", "content-type": "application/json" }, body: "{}" }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "The billing page didn't open. Try again."); return d.go; },
    access: (b) => api("access", b),
    rhythm: async (patch) => (await api("rhythm", { patch })).rhythm,
    qc: (id) => api("qc?id=" + encodeURIComponent(id)),
    find: async (q) => (await api("find?q=" + encodeURIComponent(q))).hits,
    company: async (patch) => (await api("company", { patch })).co,
    async download(filename, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); return true; },
    ask(id, step, extra = {}) { return this.wait("ask", { id, step, ...extra }); },
    async wait(path, body) {
      const { run, removed } = await api(path, body);
      for (let ms = 1500, lost = 0; ; ms = Math.min(ms + 300, 4000)) {
        await wait(ms);
        let r; try { r = await api("run?id=" + run); lost = 0; } catch (e) { if (++lost > 5) throw e; continue; }
        if (r.status === "failed") throw new Error(r.error);
        if (r.status === "done") return { job: r.job, result: r.result, removed };
      }
    },
    // Phone and laptop dictation where the browser has it. For a full walkthrough people use a recorder and paste or upload its text.
    mic() {
      const R = window.SpeechRecognition || window.webkitSpeechRecognition; if (!R) return null;
      let rec = null;
      return { start(onText, onEnd) { rec = new R(); rec.continuous = true; rec.interimResults = false; rec.lang = "en-US";
        rec.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim()); };
        rec.onend = () => onEnd(); rec.onerror = (e) => onEnd(e.error === "not-allowed" ? "Your browser blocked the microphone." : ""); rec.start(); }, stop() { rec?.stop(); } };
    },
  };
}
