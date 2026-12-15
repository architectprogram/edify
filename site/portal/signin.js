// Sign-in box shared by the client portal and the admin view: email + password,
// with "First time or forgot password?" sending a set-password link.
(() => {
  const $ = (s) => document.querySelector(s);
  const call = async (path, body) => {
    const r = await fetch('/api/portal/' + path, { method: 'POST', credentials: 'same-origin', headers: { 'x-edify': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let d = {}; try { d = await r.json(); } catch {}
    if (!r.ok) throw new Error(d.error || 'Something went wrong. Please try again.');
    return d;
  };
  const busy = (b, on) => { b.disabled = on; b.dataset.t ||= b.textContent; b.textContent = on ? 'One moment…' : b.dataset.t; };
  const form = $('#loginForm'), forgot = $('#forgotForm');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); $('#loginErr').textContent = '';
    const b = form.querySelector('button[type=submit]'); busy(b, true);
    try { const r = await call('login', { email: $('#loginEmail').value, password: $('#loginPw').value }); location.href = r.go; }
    catch (x) { $('#loginErr').textContent = x.message; busy(b, false); }
  });
  $('#showPw')?.addEventListener('click', () => { const i = $('#loginPw'); const on = i.type === 'password'; i.type = on ? 'text' : 'password'; $('#showPw').textContent = on ? 'Hide' : 'Show'; });
  $('#forgotLink').addEventListener('click', () => {
    forgot.hidden = !forgot.hidden;
    if (!forgot.hidden) { $('#forgotEmail').value ||= $('#loginEmail').value; $('#forgotEmail').focus(); }
  });
  forgot.addEventListener('submit', async (e) => {
    e.preventDefault(); $('#forgotErr').textContent = ''; $('#forgotOk').hidden = true;
    const b = forgot.querySelector('button[type=submit]'); busy(b, true);
    try { await call('password/forgot', { email: $('#forgotEmail').value, admin: location.pathname.startsWith('/portal/admin') }); $('#forgotOk').hidden = false; }
    catch (x) { $('#forgotErr').textContent = x.message; }
    busy(b, false);
  });
})();
