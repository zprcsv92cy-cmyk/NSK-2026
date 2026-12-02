// Hide protected pages until the auth service validates a personal session.
// Only server-side authorization protects API data; this is the UI entry gate.
(() => {
  const root = document.documentElement;
  root.style.visibility = 'hidden';
  const loginUrl = new URL('./startsida/login/', document.currentScript.src);
  const original = location.pathname + location.search;
  loginUrl.searchParams.set('next', original);
  function redirect() { location.replace(loginUrl.href); }
  const token = sessionStorage.getItem('nsk_user_token');
  const authBase = String(window.APP_CONFIG?.AUTH_URL || '').replace(/\/$/, '');
  if (!token || !authBase || !/^https:\/\//.test(authBase)) { redirect(); return; }
  const pending = fetch(authBase + '/api/auth/me', {
    headers: { Authorization: 'Bearer ' + token },
    credentials: 'omit', cache: 'no-store',
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined
  }).then(async response => ({ok:response.ok, data:response.ok ? await response.json() : null}));
  // Share only the current, in-flight check with auth.js in this document.
  const share = (base, current) => base === authBase && current === token &&
    sessionStorage.getItem('nsk_user_token') === token ? pending : null;
  window.NSKPendingPageIdentity = share;
  const clearPending = () => {
    if (window.NSKPendingPageIdentity === share) delete window.NSKPendingPageIdentity;
  };
  pending.then(clearPending,clearPending);
  pending.then(({ok,data:identity}) => {
    if (!ok || sessionStorage.getItem('nsk_user_token') !== token ||
        !identity?.user || !Array.isArray(identity.memberships) || !Array.isArray(identity.permissions)) {
      redirect(); return;
    }
    root.style.visibility = '';
  }).catch(redirect);
})();
