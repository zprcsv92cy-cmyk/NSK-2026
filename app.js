// Uppdateringar visas för användaren och installeras bara efter godkännande.
const NSK_UPDATE_INTERVAL_MS = 5 * 60 * 1000;
let nskPendingVersion = "";
let nskDismissedVersion = "";

function nskPoolGathering(times) {
  const minutes=times.map(value=>String(value||'').trim().match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/))
    .filter(match=>match&&match[0].slice(0,5)!=='00:00').map(match=>Number(match[1])*60+Number(match[2]));
  if(!minutes.length)return '';
  const gathering=(Math.min(...minutes)+1440-60)%1440;
  return 'Samling kl '+String(Math.floor(gathering/60)).padStart(2,'0')+':'+String(gathering%60).padStart(2,'0');
}

function nskPoolWeekday(date){
  const iso=String(date||'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
  const day=new Date(iso+'T12:00:00Z');
  if(Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==iso)return '';
  const name=day.toLocaleDateString('sv-SE',{weekday:'long',timeZone:'Europe/Stockholm'});
  return name.charAt(0).toLocaleUpperCase('sv-SE')+name.slice(1);
}

function nskVersionRoot() {
  const src = document.querySelector('script[src*="app.js"]')?.src;
  return new URL("./", src || new URL("../", location.href));
}

function nskDisplayVersion() { return String(window.NSK_APP_VERSION || "1.0"); }

function showNskVersion() {
  if (!document.body.classList.contains("home-page") || document.getElementById("nsk-current-version")) return;
  const label = document.createElement("div");
  label.id = "nsk-current-version";
  label.className = "nsk-current-version";
  label.textContent = "NSK-2026 · version " + nskDisplayVersion();
  document.querySelector(".wrap")?.appendChild(label);
}

function showNskUpdate(version, appVersion) {
  if (nskPendingVersion === version && document.getElementById("nsk-update-notice")) return;
  if (nskDismissedVersion === version) return;
  nskPendingVersion = version;
  let notice = document.getElementById("nsk-update-notice");
  if (!notice) {
    notice = document.createElement("aside");
    notice.id = "nsk-update-notice";
    notice.className = "nsk-update-notice";
    notice.setAttribute("role", "status");
    notice.innerHTML = '<span id="nsk-update-message"></span><button type="button" id="nsk-update-now">Uppdatera nu</button><button type="button" id="nsk-update-later">Senare</button>';
    document.body.appendChild(notice);
    notice.querySelector("#nsk-update-now").addEventListener("click", async () => {
      const next = new URL(location.href);
      next.searchParams.set("nsk_v", nskPendingVersion);
      const button = notice.querySelector("#nsk-update-now");
      button.disabled = true;
      button.textContent = "Uppdaterar…";
      // Ta bort gamla offline-cacher först efter användarens uttryckliga val.
      // En installerad iPhone-app kan annars fortsätta starta från en gammal shell.
      try {
        if ("serviceWorker" in navigator) {
          const registrations = await navigator.serviceWorker.getRegistrations();
          const scope = new URL(nskVersionRoot()).href;
          await Promise.all(registrations.filter(reg => reg.scope === scope).map(reg => reg.unregister()));
        }
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter(key => key.startsWith("nsk-team18-")).map(key => caches.delete(key)));
        }
      } catch (err) {
        console.warn("Kunde inte rensa äldre appcache", err);
      }
      if(window.NSKNavigate)window.NSKNavigate(next.href,{reloadApp:true});else location.replace(next.href);
    });
    notice.querySelector("#nsk-update-later").addEventListener("click", () => {
      nskDismissedVersion = nskPendingVersion;
      notice.hidden = true;
    });
  }
  notice.querySelector("#nsk-update-message").textContent = appVersion && appVersion !== nskDisplayVersion() ? "Ny version " + appVersion + " finns tillgänglig." : "En uppdatering finns tillgänglig.";
  notice.hidden = false;
}

let nskVersionCheckPending = null;
function checkAppVersion() {
  if(window.NSKShellActive===false)return Promise.resolve();
  if(nskVersionCheckPending)return nskVersionCheckPending;
  const pending = readPublishedNskVersion();
  nskVersionCheckPending = pending;
  const clear = () => { if(nskVersionCheckPending===pending)nskVersionCheckPending=null; };
  pending.then(clear,clear);
  return pending;
}
async function readPublishedNskVersion() {
  try {
    const res = await fetch(new URL("deploy.json?ts=" + Date.now(), nskVersionRoot()), { cache: "no-store" });
    if (!res.ok) throw new Error("Versionsfilen kunde inte hämtas");
    const data = await res.json();
    const published = String(data?.version || "");
    const loaded = String(window.NSK_VERSION || "");
    // Compare internal build numbers for cache updates; display only the manually selected release.
    if (!/^[1-9]\d*$/.test(published)) throw new Error("Ogiltig publicerad version");
    if (/^[1-9]\d*$/.test(published)) {
      const label = document.getElementById("nsk-current-version");
      if (label) label.textContent = "NSK-2026 · version " + nskDisplayVersion();
    }
    if (!published || !loaded || published === loaded) {
      if (published === loaded) {
        nskPendingVersion = "";
        nskDismissedVersion = "";
        document.getElementById("nsk-update-notice")?.remove();
      }
      return;
    }
    const appVersion = /^\d+\.\d+(?:\.\d+)?$/.test(String(data.appVersion || "")) ? String(data.appVersion) : nskDisplayVersion();
    showNskUpdate(published, appVersion);
  } catch (err) {
    const label = document.getElementById("nsk-current-version");
    if (label) label.textContent = "NSK-2026 · version " + nskDisplayVersion();
    console.warn("Versionskontroll misslyckades", err);
  }
}

// Installerad app: samma nätverksprioriterade service worker på dator och mobil.
function registerNskServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const script = new URL("sw.js", document.querySelector('script[src*="app.js"]')?.src || new URL("../", location.href));
  navigator.serviceWorker.register(script.href, { updateViaCache: "none" })
    .then((reg) => reg.update().catch(() => {}))
    .catch((err) => console.warn("Service worker kunde inte registreras", err));
}

window.NSK2App = (() => {
  function byId(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"]/g, (m) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]
    ));
  }

  function setText(id, text) {
    const el = byId(id);
    if (el) el.textContent = text || "";
  }

  function setHtml(id, html) {
    const el = byId(id);
    if (el) el.innerHTML = html || "";
  }

  function shortName(fullName) {
    const name = String(fullName || "").trim();
    if (!name || name === "—") return name || "";
    const parts = name.split(/\s+/);
    const first = parts[0] || "";
    const lastInitial = parts.length > 1 ? (parts[parts.length - 1][0] + ".") : "";
    return lastInitial ? `${first} ${lastInitial}` : first;
  }

  function normalizeCoachMapName(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function safeInt(value, fallback) {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
  }

  function cleanUUID(value) {
    if (value === null || value === undefined) return null;
    const s = String(value).trim();
    if (!s || s === "null" || s === "undefined") return null;
    return s;
  }

  function cleanUUIDList(values) {
    const out = [];
    for (const value of Array.isArray(values) ? values : []) {
      const clean = cleanUUID(value);
      if (clean && !out.includes(clean)) out.push(clean);
    }
    return out;
  }

  const saveTimers = {};
  let truppenRealtime = null;
  let globalClicksBound = false;
  let matchCurrentShiftIndex = 0;
  const matchShiftKey = (poolId, lagNo, matchNo) =>
    `nsk2_current_shift_${poolId}_${lagNo}_${matchNo}`;
  function rememberMatchShift() {
    if (!matchvyCache) return;
    sessionStorage.setItem(matchShiftKey(matchvyCache.poolId, matchvyCache.lagNo, matchvyCache.matchNo), String(matchCurrentShiftIndex));
  }

  const rosterCache = {
    players: null,
    coaches: null,
    playerCoachMap: null,
    playersPromise: null,
    coachesPromise: null,
    mapPromise: null
  };

  function clearRosterCache() {
    rosterCache.players = null;
    rosterCache.coaches = null;
    rosterCache.playerCoachMap = null;
    rosterCache.playersPromise = null;
    rosterCache.coachesPromise = null;
    rosterCache.mapPromise = null;
  }

  async function getPlayersCached(force = false) {
    if (force) {
      rosterCache.players = null;
      rosterCache.playersPromise = null;
    }

    if (rosterCache.players) return rosterCache.players;
    if (rosterCache.playersPromise) return rosterCache.playersPromise;

    rosterCache.playersPromise = DB.listPlayers().then((data) => {
      rosterCache.players = Array.isArray(data) ? data : [];
      rosterCache.playersPromise = null;
      return rosterCache.players;
    }).catch((err) => {
      rosterCache.playersPromise = null;
      throw err;
    });

    return rosterCache.playersPromise;
  }

  async function getCoachesCached(force = false) {
    if (force) {
      rosterCache.coaches = null;
      rosterCache.coachesPromise = null;
    }

    if (rosterCache.coaches) return rosterCache.coaches;
    if (rosterCache.coachesPromise) return rosterCache.coachesPromise;

    rosterCache.coachesPromise = DB.listCoaches().then((data) => {
      rosterCache.coaches = Array.isArray(data) ? data : [];
      rosterCache.coachesPromise = null;
      return rosterCache.coaches;
    }).catch((err) => {
      rosterCache.coachesPromise = null;
      throw err;
    });

    return rosterCache.coachesPromise;
  }

  async function getPlayerCoachMapCached(force = false) {
    if (force) {
      rosterCache.playerCoachMap = null;
      rosterCache.mapPromise = null;
    }

    if (rosterCache.playerCoachMap) return rosterCache.playerCoachMap;
    if (rosterCache.mapPromise) return rosterCache.mapPromise;

    rosterCache.mapPromise = DB.listPlayerCoachMap().then((data) => {
      rosterCache.playerCoachMap = Array.isArray(data) ? data : [];
      rosterCache.mapPromise = null;
      return rosterCache.playerCoachMap;
    }).catch((err) => {
      rosterCache.mapPromise = null;
      throw err;
    });

    return rosterCache.mapPromise;
  }

  async function init() {
    // The shared DOMContentLoaded handler checks the version in the background.

    if (window.Auth?.init) {
      try {
        await Auth.init();
      } catch (err) {
        console.warn("Auth init failed", err);
      }
    }

    bindGlobalClicks();

    const pages = [
      initStartsidaPage,
      initSkapaPoolspelPage,
      initLaguppstallningPage,
      initBytesschemaPage,
      initTruppenPage,
      initGoalieStatsPage,
      initLagPage,
      initMatchvyPage
    ];

    for (const fn of pages) {
      try {
        await fn();
      } catch (err) {
        console.warn("Page init failed:", fn.name, err);
        setText("appError", err?.message || String(err));
      }
    }
  }

  function bindGlobalClicks() {
    if (globalClicksBound) return;
    globalClicksBound = true;

    document.addEventListener("click", async (e) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const t = target.closest("button,[data-shift-toggle],a") || target;

      try {
        if (t.dataset.editPool) {
          sessionStorage.setItem("nsk2_edit_pool_id", t.dataset.editPool);
          (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))("../skapapoolspel/");
          return;
        }

        if (t.dataset.poolStatusId && t.dataset.poolStatusNext) {
          const poolId = t.dataset.poolStatusId;
          const nextStatus = t.dataset.poolStatusNext;
          if (!["Aktiv", "Avslutad"].includes(nextStatus)) return;
          if(t.disabled)return;
          t.disabled = true;
          try {
            const current = await DB.getPool(poolId);
            if (!current) throw new Error("Poolspelet hittades inte. Ladda om sidan.");
            const currentlyClosed = current.active === false;
            if (currentlyClosed === (nextStatus === "Avslutad")) {
              (window.NSKNavigate?window.NSKNavigate(location.href,{reload:true,replace:true}):window.location.reload());
              return;
            }
            const accepted=nextStatus==='Avslutad'?await confirmPoolCloseReview(poolId):
              window.confirm("Återöppna poolspelet? All sparad matchhistorik behålls.");
            if(!accepted)return;
            await DB.updatePoolActive(poolId, nextStatus === "Aktiv");
            (window.NSKNavigate?window.NSKNavigate(location.href,{reload:true,replace:true}):window.location.reload());
          } finally {
            t.disabled = false;
          }
          return;
        }

        if(t.dataset.restorePool){
          const pool=await DB.getPool(t.dataset.restorePool);if(!pool)return;
          t.disabled=true;try{await window.NSKCalendarPools.setSavedPoolRemoved(pool,false);}finally{t.disabled=false;}
          (window.NSKNavigate?window.NSKNavigate(location.href,{reload:true,replace:true}):window.location.reload());return;
        }
        if (t.dataset.deletePool) {
          const pool=await DB.getPool(t.dataset.deletePool);if(!pool)return;
          const permanent=pool.removed||pool.deleting;
          if(!window.confirm(permanent?'Ta bort poolspelet permanent? Detta kan inte ångras.':'Flytta poolspelet till Avslutade och markera det som Borttagen?'))return;
          t.disabled=true;
          try{
            if(!window.NSKCalendarPools)throw Error('Kalendern är inte klar. Ladda om och försök igen.');
            if(permanent){const finish=await window.NSKCalendarPools.preparePermanentSavedPool(pool);await DB.deletePool(pool.id);await finish();}
            else await window.NSKCalendarPools.setSavedPoolRemoved(pool,true);
          }finally{t.disabled=false;}
          for(const key of ["nsk2_pool_id","nsk2_edit_pool_id"])if(sessionStorage.getItem(key)===String(pool.id))sessionStorage.removeItem(key);
          (window.NSKNavigate?window.NSKNavigate(location.href,{reload:true,replace:true}):window.location.reload());return;
        }

        const flowLink=t.closest('.pool-flow-actions a');
        if(t.closest('a[href]')&&byId('lineupMatch')&&!flowLink){e.preventDefault();if(await flushLineupChanges())(window.NSKNavigate||((url)=>{location.href=url;}))(t.closest('a[href]').href);return;}
        if(flowLink&&byId('lineupMatch')){
          e.preventDefault();
          if(!await flushLineupChanges())return;
          (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))(flowLink.href);return;
        }
        if(flowLink&&(matchvySaving||shiftToggleSaving)){e.preventDefault();setText("shiftMsg","Vänta tills bytet har sparats.");return;}
        const teamChoice = t.closest("[data-pool-team-choice]");
        if (teamChoice) {
          const panel = teamChoice.closest(".nsk-pool-content");
          if (!panel) return;
          const selected = teamChoice.dataset.poolTeamChoice || "1";
          panel.dataset.selectedLag = selected;
          panel.querySelectorAll("[data-pool-team-choice]").forEach((btn) => {
            const active = btn.dataset.poolTeamChoice === selected;
            btn.classList.toggle("is-selected", active);
            btn.setAttribute("aria-pressed", String(active));
          });
          return;
        }

        const poolAction = t.closest("[data-pool-team-action]");
        if (poolAction) {
          const panel = poolAction.closest(".nsk-pool-content");
          const lagNo = panel?.dataset.selectedLag || "1";
          const poolId = poolAction.dataset.poolActionId || "";
          if (!poolId) return;
          sessionStorage.setItem("nsk2_pool_id", poolId);
          sessionStorage.setItem("nsk2_lag_nr", lagNo);
          (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))(poolAction.dataset.poolTeamAction === "shift"
            ? "../bytesschema/" : "../laguppstallning/index.html");
          return;
        }

        if (t.dataset.poolId && t.dataset.lagNo) {
          sessionStorage.setItem("nsk2_pool_id", t.dataset.poolId || "");
          sessionStorage.setItem("nsk2_lag_nr", t.dataset.lagNo || "1");
          (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))("../laguppstallning/index.html");
          return;
        }

        if (t.dataset.poolShifts && t.dataset.lagNo) {
          sessionStorage.setItem("nsk2_pool_id", t.dataset.poolShifts || "");
          sessionStorage.setItem("nsk2_lag_nr", t.dataset.lagNo || "1");
          (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))("../bytesschema/");
          return;
        }

        if (t.dataset.startPoolId) {
          sessionStorage.setItem("nsk2_pool_id", t.dataset.startPoolId || "");
          sessionStorage.setItem("nsk2_match_no", "1");
          (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))("../lag/");
          return;
        }

        if (t.dataset.activeLag && t.dataset.activePool) {
          sessionStorage.setItem("nsk2_pool_id", t.dataset.activePool || "");
          sessionStorage.setItem("nsk2_lag_nr", t.dataset.activeLag || "1");
          sessionStorage.setItem("nsk2_match_no", sessionStorage.getItem(`nsk2_team_match_${t.dataset.activePool}_${t.dataset.activeLag}`)||"1");
          (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))("../bytesschema/");
          return;
        }

        if (t.dataset.shiftMatchCard) {
          if(shiftToggleSaving){
            setText("shiftMsg","Vänta tills bytet har sparats innan du byter match.");
            return;
          }
          const sel = byId("shiftMatch");
          if (sel) sel.value = String(t.dataset.shiftMatchCard);
          sessionStorage.setItem("nsk2_match_no", String(t.dataset.shiftMatchCard));
          setActiveShiftMatchButton(String(t.dataset.shiftMatchCard));
          await renderShiftSchema(true);
          return;
        }

        if (t.dataset.lagTeam || t.dataset.matchNo) {
          // Serialize navigation: a second tap must not change the active
          // team/match while the previous lineup is still being saved.
          if(window.__nskLineupSwitching)return;
          window.__nskLineupSwitching=true;
          try {
            if(!await flushLineupChanges())return;
            if(t.dataset.lagTeam) {
              const team=String(t.dataset.lagTeam);
              sessionStorage.setItem("nsk2_lag_nr",team);
              setActiveLagButton(team);
              if(!syncFlowMatchChoices('lineup',sessionStorage.getItem('nsk2_lineup_match_'+sessionStorage.getItem('nsk2_pool_id')+'_'+team)||'1'))return;
            } else {
              const sel=byId("lineupMatch");
              if(sel)sel.value=String(t.dataset.matchNo);
              setActiveMatchButton(String(t.dataset.matchNo));
            }
            await fillLaguppstallningFormFromSelection();
          } finally {
            window.__nskLineupSwitching=false;
          }
          return;
        }

        if (t.dataset.editPlayer || t.dataset.editCoach) {
          if (!document.body.classList.contains('nsk-roster-admin')) return;
          const input=t.closest('.person-row')?.querySelector('.inline-name-input');
          if(input&&!input.readOnly){input.focus();input.select();}
          return;
        }
        if (t.dataset.deletePlayer) {
          await deletePlayer(t.dataset.deletePlayer);
          return;
        }

        if (t.dataset.deleteCoach) {
          await deleteCoach(t.dataset.deleteCoach);
          return;
        }

        if (t.dataset.randomGoalie) {
          await randomizeGoalie();
          return;
        }

        if (t.dataset.shiftToggle) {
          await toggleShiftDone(t.dataset.shiftToggle);
          return;
        }
      } catch (err) {
        setText("appError", err?.message || String(err));
      }
    });

    document.addEventListener("input", (e) => {
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;

      if (t.dataset.inlinePlayer) {
        queueInlinePlayerSave(t.dataset.inlinePlayer, t.value);
      }
      if (t.dataset.inlineCoach) {
        queueInlineCoachSave(t.dataset.inlineCoach, t.value);
      }
    });

    document.addEventListener("blur", async (e) => {
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;

      try {
        if (t.dataset.inlinePlayer) {
          await flushInlinePlayerSave(t.dataset.inlinePlayer, t.value);
        }
        if (t.dataset.inlineCoach) {
          await flushInlineCoachSave(t.dataset.inlineCoach, t.value);
        }
      } catch (err) {
        setText("appError", err?.message || String(err));
      }
    }, true);
  }

  async function initStartsidaPage(viewData = null) {
    const box = byId("savedPoolsList");
    if (!box) return;
    if(!viewData && window.NSKViewCache){
      const view=await NSKViewCache.open('calendar-pools');
      if(view.data)await initStartsidaPage(view.data);
      try{
        const pools=await DB.listPools();
        let summaries;
        try{summaries=typeof DB.listPoolMatchSummaries==='function'
          ? await DB.listPoolMatchSummaries(pools.map(p=>p.id))
          : new Map(await Promise.all(pools.map(async p=>[String(p.id),await DB.listPoolTeamMatchConfigs(p.id)])));}
        catch(error){if(NSKViewCache.denied(error))throw error;summaries=new Map(pools.map(p=>[String(p.id),null]));}
        if(!view.current())return;
        const data={pools,summaries:[...summaries]};view.save(data);
        window.NSKCalendarActiveMatch?.setPools(pools);
        if(JSON.stringify(view.data)!==JSON.stringify(data))await initStartsidaPage(data);
      }catch(error){
        if(!view.current())return;
        window.NSKCalendarActiveMatch?.setPools([]);
        if(NSKViewCache.denied(error)){NSKViewCache.clear();document.querySelectorAll('#activityList > details[data-pool-date]:not([data-svenskalag-pool])').forEach(n=>n.remove());box.replaceChildren();}
        setText('appError',view.data&&!NSKViewCache.denied(error)?'Visar senast hämtade uppgifter. Kunde inte uppdatera kalendern.':error.message);
      }
      return;
    }
    try {
      const pools = viewData?.pools || await DB.listPools();
      if(!viewData)window.NSKCalendarActiveMatch?.setPools(pools);

      const today = new Date();
      const localToday = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
      const isArchived = (p) => p.active === false || p.removed === true;
      // Normalize Baserow date values before sorting; keep every pool, including cancelled titles.
      const poolDay = p => {
        const raw = String(p.pool_date || '').trim();
        const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (iso) return iso[1] + iso[2] + iso[3];
        const local = raw.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
        if (local) return local[3] + local[2].padStart(2,'0') + local[1].padStart(2,'0');
        return '99999999';
      };
      const byDate = (a,b) => poolDay(a).localeCompare(poolDay(b)) || String(a.id).localeCompare(String(b.id));
      const upcoming = pools.filter(p => !p.removedPermanent&&!isArchived(p)).sort(byDate);
      const archived = pools.filter(p=>!p.removedPermanent&&isArchived(p)).sort((a,b) => -byDate(a,b));
      let matchSummaries;
      if(viewData){matchSummaries=new Map(viewData.summaries);}
      else if(typeof DB.listPoolMatchSummaries==='function'){
        try { matchSummaries=await DB.listPoolMatchSummaries(pools.map(p=>p.id)); }
        catch { matchSummaries=new Map(pools.map(p=>[String(p.id),null])); }
      }else{
        matchSummaries = new Map(await Promise.all(pools.map(async p => {
          try { return [String(p.id), await DB.listPoolTeamMatchConfigs(p.id)]; }
          catch { return [String(p.id), null]; }
        })));
      }
      const renderPools = (items) => items.map((p) => {
        const teams = safeInt(p.teams || "2", 2);
        const poolId = Number(p.id);
        const gathering=nskPoolGathering((matchSummaries.get(String(p.id))||[]).map(match=>match.start_time));
        const teamChoices = teams > 1 ? `
          <div class="nsk-pool-team-selector">
            <div class="nsk-pool-team-label">Välj lag</div>
            <div class="nsk-pool-team-options">${Array.from({ length: teams }, (_, i) => {
              const lagNo = i + 1;
              return `<button type="button" class="nsk-pool-team-choice${i === 0 ? " is-selected" : ""}" data-pool-team-choice="${lagNo}" aria-pressed="${i === 0 ? "true" : "false"}">Lag ${lagNo}</button>`;
            }).join("")}</div>
          </div>` : "";

        return `
          <details class="nsk-pool-row" data-view-key="pool:${poolId}" data-readiness-pool="${poolId}" data-view-revision="${esc(JSON.stringify([p,matchSummaries.get(String(p.id))]))}" data-pool-date="${esc(poolDay(p))}" data-pool-finished="${isArchived(p)}">
            <summary class="nsk-pool-summary">
              <span class="nsk-pool-name">${esc([nskPoolWeekday(poolDay(p)),p.place || "Ort",p.pool_date || "Datum"].filter(Boolean).join(" • "))}${p.removed?'<small class="small" data-pool-removed> · Borttagen</small>':''}</span>
              <span class="nsk-pool-hall" data-pool-hall-id="${poolId}" data-gathering="${esc(gathering)}">${esc([p.hall,gathering].filter(Boolean).join(" • "))}</span>
              <span class="nsk-pool-chevron" aria-hidden="true">⌄</span>
            </summary>
            <div class="nsk-pool-content" data-selected-lag="1">
              ${teamChoices}
                ${isArchived(p)||p.deleting?'':`<div class="nsk-pool-actions nsk-calendar-primary"><button class="start-pool-btn nsk-action nsk-action--primary nsk-action--wide" type="button" data-start-pool-id="${poolId}">Påbörja poolspel</button></div>`}
              ${(() => {
                let matches=matchSummaries.get(String(p.id));const heading=`<div class="nsk-pool-match-heading"><strong>Matcher</strong>${isArchived(p)||p.deleting?'':`<button type="button" class="row-btn nsk-schedule-edit-button" data-edit-match-schedule="${poolId}" aria-label="Redigera matchschema">Redigera</button>`}</div>`;
                if(!matches)return '<div class="nsk-pool-match-summary">'+heading+'<p class="small">Matchuppgifter kunde inte hämtas.</p></div>';
                matches=matches.filter(m=>m.lag_no<=teams&&m.match_no<=Number(p.matches));
                return `<div class="nsk-pool-match-summary">${heading}${matches.length?[...new Set(matches.map(m=>Number(m.lag_no)||1))].sort((a,b)=>a-b).map(lagNo=>
                  `<div class="nsk-pool-match-team"><strong>Lag ${esc(lagNo)}</strong>${matches.filter(m=>(Number(m.lag_no)||1)===lagNo).map(m=>
                    `<div class="small nsk-pool-match-line"><span class="nsk-pool-match-number">Match ${esc(m.match_no)}</span> <span class="nsk-pool-match-time">${esc(!m.start_time||String(m.start_time).slice(0,5)==='00:00'?'Tid ej angiven':String(m.start_time).slice(0,5))}</span> <span class="nsk-pool-match-opponent">${esc(m.opponent||'Motståndare saknas')}</span><span class="nsk-match-readiness" data-readiness-lag="${esc(lagNo)}" data-readiness-match="${esc(m.match_no)}" hidden></span></div>`
                  ).join('')}</div>`
                ).join(''):'<p class="small">Inga matchuppgifter sparade ännu.</p>'}</div>`;
              })()}
              <div class="nsk-pool-grid">
                <button class="nsk-pool-function" type="button" data-pool-team-action="lineup" data-pool-action-id="${poolId}">
                  <span class="nsk-pool-function-icon" aria-hidden="true">♙</span>
                  <span>Laguppställning</span>
                </button>
                <button class="nsk-pool-function" type="button" data-pool-team-action="shift" data-pool-action-id="${poolId}">
                  <span class="nsk-pool-function-icon" aria-hidden="true">↻</span>
                  <span>Bytesschema</span>
                </button>
              </div>
              <div class="nsk-pool-actions">
                <div class="nsk-pool-secondary-actions">
                  ${isArchived(p)||p.deleting?'':`<button class="row-btn nsk-action nsk-action--edit" type="button" data-edit-pool="${poolId}">Redigera</button>`}<button class="row-btn nsk-action" type="button" data-delete-pool="${poolId}">${p.deleting?'Fortsätt radering':p.removed?'Ta bort permanent':'Ta bort'}</button>
                  ${p.removed?`<button class="row-btn nsk-action" type="button" data-restore-pool="${poolId}">Återställ</button>`:`<button class="row-btn nsk-action ${isArchived(p) ? "nsk-action--neutral" : "nsk-action--finish"}" type="button" data-pool-status-id="${poolId}" data-pool-status-next="${isArchived(p) ? "Aktiv" : "Avslutad"}">${isArchived(p) ? "Återöppna" : "Avsluta"}</button>`}
                </div>
              </div>
            </div>
          </details>
        `;
      }).join("");
      const oldRows=[...document.querySelectorAll('#activityList > details[data-pool-date]:not([data-svenskalag-pool])')];
      const scroller=document.querySelector('.arena-scroll')||document.scrollingElement,scrollTop=scroller?.scrollTop;
      const html = `
        <section class="pool-overview-section">
          <h2>Kommande poolspel (${upcoming.length})</h2>
          ${upcoming.length ? renderPools(upcoming) : '<div class="listrow">Inga kommande poolspel.</div>'}
        </section>
        <section class="pool-overview-section">
          <h2>Avslutade poolspel (${archived.length})</h2>
          ${archived.length ? renderPools(archived) : '<div class="listrow">Inga avslutade poolspel ännu.</div>'}
        </section>`;
      if(window.NSKViewCache)NSKViewCache.patch(box,html,oldRows);else{oldRows.forEach(row=>row.remove());box.innerHTML=html;}
      box.querySelectorAll('[data-selected-lag]').forEach(content=>{if(!content.querySelector('[data-pool-team-choice="'+content.dataset.selectedLag+'"]'))content.dataset.selectedLag='1';});
      window.dispatchEvent(new Event('nsk:saved-pools-rendered'));
      if(scroller&&Number.isFinite(scrollTop))scroller.scrollTop=scrollTop;
    } catch (err) {
      setText("appError", err?.message || String(err));
    }
  }

  async function initSkapaPoolspelPage() {
    if(new URLSearchParams(typeof window==='undefined'?'':window.location?.search||'').get("new")==="1"){sessionStorage.removeItem("nsk2_edit_pool_id");sessionStorage.removeItem("nsk2_pool_id");}
    const saveBtn = byId("savePool");
    const teamsSel = byId("teams");
    if (!saveBtn || !teamsSel) return;
    const interruptedImport=sessionStorage.getItem('nsk2_calendar_match_import_errors');
    const unconfirmedPoolKey=sessionStorage.getItem('nsk2_calendar_pool_import_key');
    const unconfirmedPoolPayload=sessionStorage.getItem('nsk2_calendar_pool_import_payload');
    if(unconfirmedPoolKey){
      if(!unconfirmedPoolPayload){
        setText('appError','En kalenderimport saknar sparat underlag. Inget nytt poolspel får skapas.');
      }else{
        try {
          const previous=JSON.parse(unconfirmedPoolPayload);
          const fields={poolPlace:previous.place,poolHall:previous.hall,poolDate:previous.pool_date,
            teams:previous.teams,matches:previous.matches,players:previous.players_on_field,
            periods:previous.periods,periodTime:previous.period_time,subTime:previous.sub_time};
          for(const [field,value] of Object.entries(fields)){
            const input=byId(field);
            if(!input || value==null)continue;
            if(input.tagName==='SELECT' && !Array.from(input.options).some(option=>String(option.value)===String(value)))
              input.add(new Option(String(value),String(value)));
            input.value=String(value);
          }
          setText('appError','Tidigare kalenderimport återupptas med samma importnyckel och poolspelsuppgifter.');
        }catch{
          setText('appError','Sparade uppgifter för en avbruten kalenderimport är ogiltiga. Inget nytt poolspel får skapas.');
        }
      }
    }
    if(interruptedImport){
      let poolId='';
      try {poolId=String(JSON.parse(interruptedImport)?.poolId||'');}catch{}
      setText('appError','En tidigare kalenderimport till poolspel '+(poolId||'(okänt ID)')+' är inte klar. Tryck Spara för att återuppta i samma poolspel; inget nytt poolspel skapas.');
    }

    const editId = sessionStorage.getItem("nsk2_edit_pool_id");

    if (!editId && !unconfirmedPoolKey) {
      if (byId("poolPlace")) byId("poolPlace").value = "";
      if (byId("poolHall")) byId("poolHall").value = "";
      if (byId("poolDate")) byId("poolDate").value = "";
    }

    if (!editId) {
      const draft=sessionStorage.getItem('nsk2_svenskalag_pool_draft');
      if(draft && (interruptedImport || unconfirmedPoolKey)){
        // Kassera det nyare utkastet så att det inte startas oavsiktligt vid nästa besök.
        // Den avbrutna importens matchunderlag behålls däremot oförändrat.
        sessionStorage.removeItem('nsk2_svenskalag_pool_draft');
        setText('appError','Slutför först den avbrutna kalenderimporten. Nytt kalenderutkast ignorerades.');
      } else if(draft){
        sessionStorage.removeItem('nsk2_svenskalag_pool_draft');
        try{
          const imported=JSON.parse(draft);
          if(/^20\d{2}-\d{2}-\d{2}$/.test(imported.date)){
            if(byId('poolDate'))byId('poolDate').value=imported.date;
            if(byId('poolPlace'))byId('poolPlace').value=String(imported.place||'').slice(0,120);
            if(byId('poolHall'))byId('poolHall').value=String(imported.hall||'').slice(0,120);
             // Samma testade matchfördelning används i kalenderförhandsvisningen.
             const {planCalendarMatches}=await import(new URL('calendar-match-plan.mjs',nskVersionRoot()).href);
             const plan=planCalendarMatches(imported.matches||[]);
             const calendarMatches=plan.schedule.map(m=>({startTime:m.start_time || '',opponent:m.opponent,plan:m.plan}));
             const count=calendarMatches.length;
             if(count)sessionStorage.setItem('nsk2_calendar_match_pending',JSON.stringify(calendarMatches));
             else sessionStorage.removeItem('nsk2_calendar_match_pending');
             const teamCount=plan.teams||1;
             const teamSelect=byId('teams');
             if(teamSelect){
               for(let n=teamSelect.options.length+1;n<=teamCount;n++)teamSelect.add(new Option(String(n),String(n)));
               teamSelect.value=String(teamCount);
             }
             const perTeamMatches=plan.matchesPerTeam;
             const matchesSelect=byId('matches');
             if(matchesSelect&&count){
               if(!Array.from(matchesSelect.options).some(option=>Number(option.value)===perTeamMatches)){
                 matchesSelect.add(new Option(String(perTeamMatches),String(perTeamMatches)));
               }
               matchesSelect.value=String(perTeamMatches);
             }
             const preview=byId('calendarPoolMatches');
             if(preview){
               preview.hidden=false;
               const heading=document.createElement('strong');
               heading.textContent=calendarMatches.length?'Matcher från SvenskaLag ('+calendarMatches.length+')':'Inga matchtider eller motståndare finns angivna i kalendern.';
               preview.append(heading);
               calendarMatches.forEach((match,index)=>{
                 const row=document.createElement('div');
                 const team=plan.schedule[index].lag_no;
                 row.textContent='Lag '+team+' • Match '+plan.schedule[index].match_no+' • '+(match.startTime || 'Tid ej angiven')+' – '+match.opponent;
                 preview.append(row);
               });
               const note=document.createElement('p');
               note.className='small';
               note.textContent='Högst två NSK-lag: 1–4 matcher ger ett lag, fler än fyra ger två. Matcherna fördelas i starttidsordning så jämnt som möjligt. Matchernas starttider och motståndare sparas när poolspelet skapas. Målvakt och spelare kan väljas senare.';
               preview.append(note);
             }
          }
        }catch{}
      }
    }
    if (editId) {
      try {
        const pool = await DB.getPool(editId);
        if (byId("poolPlace")) byId("poolPlace").value = pool.place || "";
        if (byId("poolHall")) byId("poolHall").value = pool.hall || "";
        if (byId("poolDate")) byId("poolDate").value = pool.pool_date || "";
        if (byId("teams")) byId("teams").value = String(pool.teams || 2);
        if (byId("matches")) byId("matches").value = String(pool.matches || 4);
        if (byId("players")) byId("players").value = String(pool.players_on_field || 3);
        if (byId("periods")) byId("periods").value = String(pool.periods || 1);
        if (byId("periodTime")) byId("periodTime").value = String(pool.period_time || 15);
        if (byId("subTime")) byId("subTime").value = String(pool.sub_time || 60);
      } catch (err) {
        setText("appError", err?.message || String(err));
      }
    }

    renderLaguppstallningButtons();
    teamsSel.addEventListener("change", () => renderLaguppstallningButtons());
    saveBtn.addEventListener("click", savePool);
    // En uttrycklig kalenderknapp får starta samma behörighetsstyrda, återupptagbara sparflöde.
    // Konsumera markören innan anropet så omladdning aldrig utlöser ett nytt försök.
    if(sessionStorage.getItem('nsk2_calendar_auto_save_once')==='1'){
      sessionStorage.removeItem('nsk2_calendar_auto_save_once');
      if(!editId && !interruptedImport && !unconfirmedPoolKey && sessionStorage.getItem('nsk2_calendar_match_pending')){
        await savePool();
      }else{
        setText('appError','Automatisk sparning avbröts. Kontrollera kalenderimporten och tryck Spara för att återuppta.');
      }
    }
  }

  function renderLaguppstallningButtons() {
    const teams = safeInt(byId("teams")?.value || "2", 2);
    const box = byId("lagButtons");
    if (!box) return;

    box.innerHTML = "";
    for (let i = 1; i <= teams; i++) {
      const btn = document.createElement("button");
      btn.className = "team-btn";
      btn.type = "button";
      btn.textContent = `Lag ${i}`;
      btn.addEventListener("click", () => {
        const saved=sessionStorage.getItem("nsk2_pool_id");
        if(!saved){setText("appError","Spara poolspelet innan du väljer lag.");return;}
        sessionStorage.setItem("nsk2_lag_nr", String(i));
        sessionStorage.removeItem("nsk2_lineup_from_create");
        (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))("../laguppstallning/index.html");
      });
      box.appendChild(btn);
    }
  }

  // Vid ändring av spelregler måste lagrade bytesscheman ersättas.
  // Varje ersättning använder db.js batchrensning (flera Worker-anrop).
  async function updateAffectedShiftSchemas(poolId, pool, preserveDone = false) {
    const configs = await DB.listPoolTeamMatchConfigs(poolId);
    const targets = new Map();
    for (const c of configs) {
      if (Number(c.lag_no) <= Number(pool.teams) && Number(c.match_no) <= Number(pool.matches)) {
        targets.set(`${c.lag_no}:${c.match_no}`, [c.lag_no, c.match_no]);
      }
    }
    // Befintliga scheman kan även finnas för matcher som använder Match 1:s uppställning.
    // Regenerera bara sådana matcher där en uppställning faktiskt finns.
    const errors = [];
    for (const [lagNo, matchNo] of targets.values()) {
      try {
        if(preserveDone){await DB.retimeShiftSchema(poolId,lagNo,matchNo);continue;}
        const config = await DB.getPoolTeamMatchConfig(poolId, lagNo, matchNo);
        const source = config || (Number(matchNo) !== 1 ? await DB.getPoolTeamMatchConfig(poolId, lagNo, 1) : null);
        const lineup = source?.id ? await DB.getLineup(source.id) : [];
        if (!lineup.some(p => p.person_type === "player")) continue;
        await regenerateShiftSchemaFor(poolId, lagNo, matchNo);
      } catch (err) {
        errors.push(`Lag ${lagNo}, Match ${matchNo}: ${err?.message || String(err)}`);
      }
    }
    return errors;
  }

  async function savePool() {
    const saveButton = byId("savePool");
    if (saveButton?.disabled) return;
    try {
      const payload = {
        title: "Poolspel",
        place: byId("poolPlace")?.value?.trim() || "",
        hall: byId("poolHall")?.value?.trim() || "",
        pool_date: byId("poolDate")?.value || null,
        status: "Aktiv",
        teams: safeInt(byId("teams")?.value || "1", 1),
        matches: safeInt(byId("matches")?.value || "4", 4),
        players_on_field: safeInt(byId("players")?.value || "3", 3),
        periods: safeInt(byId("periods")?.value || "1", 1),
        period_time: safeInt(byId("periodTime")?.value || "15", 15),
        sub_time: safeInt(byId("subTime")?.value || "60", 60)
      };
      const editId = sessionStorage.getItem("nsk2_edit_pool_id");
      if(editId && sessionStorage.getItem('nsk2_calendar_match_import_errors'))
        throw new Error('Slutför den avbrutna kalenderimporten innan ett poolspel redigeras.');
      let changedRules = false, lockedRulesChanged = false;
      if (editId) {
        const previous = await DB.getPool(editId);
        if (!previous) throw new Error("Poolspelet kunde inte hittas. Ladda om sidan.");
        // Redigering av plats, datum eller spelregler får inte återaktivera ett avslutat poolspel.
        payload.status = "Aktiv"; // PATCH preserves stored status; closing/reopening has a separate endpoint.
        const rules = ["players_on_field", "periods", "period_time", "sub_time"];
        changedRules = rules.some(k => Number(previous[k]) !== Number(payload[k]));
        lockedRulesChanged = rules.filter(k=>k!=="sub_time").some(k=>Number(previous[k])!==Number(payload[k]));
        // Kontrollera samtliga tidigare matcher innan några pooluppgifter sparas.
        // Även minskat antal lag/matcher får inte dölja redan genomförda byten.
        const changedStructure = ["teams", "matches"].some(k => Number(previous[k]) !== Number(payload[k]));
        if (lockedRulesChanged || changedStructure) {
          if (typeof DB?.listShiftSchema !== "function") {
            throw new Error("Kan inte kontrollera genomförda byten. Inga ändringar sparades.");
          }
          for (let lagNo = 1; lagNo <= Number(previous.teams); lagNo++) {
            for (let matchNo = 1; matchNo <= Number(previous.matches); matchNo++) {
              const shifts = await DB.listShiftSchema(editId, lagNo, matchNo);
              if (shifts.some(shift => shift.done === true)) {
                throw new Error(
                  `Lag ${lagNo}, match ${matchNo} har genomförda byten. ` +
                  "Spelregler och antal lag/matcher kan därför inte ändras. " +
                  "Plats, ishall och datum kan fortfarande ändras. Inga ändringar sparades."
                );
              }
            }
          }
        }
      }
      if (saveButton) saveButton.disabled = true;
      try {
        if (editId) {
          if(changedRules)sessionStorage.setItem("nsk2_retime_pool_id",editId);
          await DB.updatePool(editId, payload);
          sessionStorage.setItem("nsk2_pool_id", editId);
          if (changedRules || sessionStorage.getItem("nsk2_retime_pool_id")===editId) {
            setText("poolMsg", "Poolspel sparat. Uppdaterar bytesscheman – vänta...");
            const errors = await updateAffectedShiftSchemas(editId, payload, !lockedRulesChanged);
            if (errors.length) {
              throw new Error("Poolspel sparat, men vissa bytesscheman kunde inte uppdateras: " + errors.join("; ") + ". Försök inte ändra spelregler igen innan detta är åtgärdat.");
            }
          }
          sessionStorage.removeItem("nsk2_retime_pool_id");
          sessionStorage.removeItem("nsk2_edit_pool_id");
        } else {
          const pending=sessionStorage.getItem('nsk2_calendar_match_pending');
          if(!pending && (sessionStorage.getItem('nsk2_calendar_pool_import_key') ||
              sessionStorage.getItem('nsk2_calendar_pool_import_payload')))
            throw new Error('Matchunderlaget för den pågående kalenderimporten saknas. Inget nytt poolspel skapas.');
          const retryRaw=sessionStorage.getItem('nsk2_calendar_match_import_errors');
          let retry=null, schedule=null, pool=null;
          if(retryRaw){
            try { retry=JSON.parse(retryRaw); } catch {}
            if(!retry || !Number.isSafeInteger(Number(retry.poolId)) || Number(retry.poolId)<=0)
              throw new Error('En äldre kalenderimport är ofullständig. Kontrollera den innan du skapar ett nytt poolspel.');
          }
          if(pending){
            try {
              const {planCalendarMatches}=await import(new URL('calendar-match-plan.mjs',nskVersionRoot()).href);
              schedule=planCalendarMatches(JSON.parse(pending));
            } catch {throw new Error('Kalenderimporten kunde inte läsas. Öppna poolspelet från kalendern igen.');}
            if(!schedule.schedule.length)
              throw new Error('Kalenderimporten saknar giltiga matcher. Öppna poolspelet från kalendern igen.');
            if(window.APP_CONFIG?.REQUIRE_PERSONAL_MATCH_WRITES!==true)
              throw new Error('Kalenderimporten är ännu inte aktiverad i produktionskonfigurationen. Inget poolspel har skapats.');
          }
          if(retry){
            // Ett sparat poolspel får aldrig skapas igen efter ett delvis misslyckat försök.
            if(!schedule)throw new Error('Matchunderlaget saknas för den tidigare importen. Skapa inte ett nytt poolspel.');
            pool=await DB.getPool(retry.poolId);
            if(!pool)throw new Error('Det tidigare poolspelet kunde inte verifieras. Ingen ny import utfördes.');
            if(schedule.teams!==Number(pool.teams) || schedule.matchesPerTeam>Number(pool.matches))
              throw new Error('Det befintliga poolspelet stämmer inte med kalendern. Ingen ändring gjordes.');
          } else {
            if(schedule && (schedule.teams!==payload.teams || schedule.matchesPerTeam>payload.matches))
              throw new Error('Antal lag eller matcher stämmer inte med kalenderimporten. Inget poolspel skapades.');
            let poolPayload=payload;
            if(schedule){
              let importKey=sessionStorage.getItem('nsk2_calendar_pool_import_key');
              const savedPayload=sessionStorage.getItem('nsk2_calendar_pool_import_payload');
              if(importKey && savedPayload){
                try {poolPayload=JSON.parse(savedPayload);} catch {throw new Error('Sparat poolspelsunderlag kan inte läsas. Ingen ny import gjordes.');}
                if(JSON.stringify(poolPayload)!==JSON.stringify(payload))
                  throw new Error('Poolspeluppgifterna har ändrats under avbruten import. Återställ de sparade uppgifterna innan nytt försök.');
              } else if(importKey || savedPayload) {
                throw new Error('Kalenderimportens återhämtningsuppgifter är ofullständiga. Skapa inte ett nytt poolspel.');
              } else {
                importKey=crypto.randomUUID();
                sessionStorage.setItem('nsk2_calendar_pool_import_key',importKey);
                sessionStorage.setItem('nsk2_calendar_pool_import_payload',JSON.stringify(payload));
              }
              poolPayload={...poolPayload,calendar_import_key:importKey};
            }
            pool=await DB.addPool(poolPayload);
            sessionStorage.setItem("nsk2_pool_id",pool.id);
            if(schedule){
              sessionStorage.setItem('nsk2_calendar_match_import_errors',JSON.stringify({poolId:String(pool.id),errors:['Importen pågår']}));
              sessionStorage.setItem('nsk2_calendar_match_schedule',JSON.stringify({poolId:String(pool.id),matches:JSON.parse(pending),teams:payload.teams}));
            }
          }
          sessionStorage.setItem("nsk2_pool_id",String(pool.id));
          if(schedule){
            const errors=[];
            const existing=await DB.listPoolTeamMatchConfigs(pool.id);
            for(const match of schedule.schedule){
              const saved=existing.filter(row=>Number(row.lag_no)===match.lag_no && Number(row.match_no)===match.match_no);
              if(saved.length>1){errors.push('Dubbletter finns för lag '+match.lag_no+', match '+match.match_no);continue;}
              if(saved.length===1){
                // Ett tidigare lyckat skrivsteg ska inte skrivas över eller skickas igen.
                const row=saved[0];
                if((String(row.start_time||'').slice(0,5)||null)===match.start_time &&
                   String(row.opponent||'').trim()===match.opponent.trim() &&
                   String(row.plan||'Plan 1')===String(match.plan||'Plan 1'))continue;
                errors.push('Befintlig match skiljer sig från kalendern för lag '+match.lag_no+', match '+match.match_no);
                continue;
              }
              try {
                await DB.saveCalendarMatchSchedule({pool_id:Number(pool.id),...match});
              } catch(error) {
                errors.push('Lag '+match.lag_no+', match '+match.match_no+': '+(error?.message||'Kunde inte spara'));
              }
            }
            if(errors.length){
              sessionStorage.setItem('nsk2_calendar_match_import_errors',JSON.stringify({poolId:String(pool.id),errors}));
              throw new Error('Poolspel '+pool.id+' finns redan. '+errors.join('; ')+'. Rätta felet och tryck Spara igen för att återuppta importen, utan att skapa nytt poolspel.');
            }
            sessionStorage.removeItem('nsk2_calendar_match_pending');
            sessionStorage.removeItem('nsk2_calendar_match_schedule');
            sessionStorage.removeItem('nsk2_calendar_match_import_errors');
            sessionStorage.removeItem('nsk2_calendar_pool_import_key');
            sessionStorage.removeItem('nsk2_calendar_pool_import_payload');
          }
        }
        setText("poolMsg", "Poolspel och berörda scheman sparade");
        const calendarParams=new URLSearchParams(window.location.search);
        const calendarAction=calendarParams.get('calendar_date')===payload.pool_date&&calendarParams.get('calendar_place')===payload.place?calendarParams.get('calendar_action'):null;
        const savedPoolId=sessionStorage.getItem('nsk2_pool_id');
        if(calendarAction==='finish'){
          sessionStorage.setItem('nsk2_edit_pool_id',savedPoolId);
          if(!await confirmPoolCloseReview(savedPoolId)){
            sessionStorage.removeItem('nsk2_edit_pool_id');
            (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))("../startsida/");
            return;
          }
          await DB.updatePoolActive(savedPoolId,false);
          sessionStorage.removeItem('nsk2_edit_pool_id');
        }
        if(['start','lineup','shift'].includes(calendarAction)){
          sessionStorage.setItem('nsk2_pool_id',savedPoolId);
          sessionStorage.setItem('nsk2_lag_nr','1');sessionStorage.setItem('nsk2_match_no','1');
          (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))(calendarAction==='shift'?'../bytesschema/':calendarAction==='lineup'?'../laguppstallning/index.html':'../lag/');
        }else (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))("../startsida/");
      } finally {
        if (saveButton) saveButton.disabled = false;
      }
    } catch (err) {
      setText("appError", err?.message || String(err));
    }
  }

  function renderLaguppstallningTeamButtons(teams) {
    const box = byId("laguppstallningTeamButtons");
    if (!box) return;
    box.innerHTML = "";

    for (let i = 1; i <= teams; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "team-btn lag-team-btn";
      btn.textContent = `Lag ${i}`;
      btn.dataset.lagTeam = String(i);
      box.appendChild(btn);
    }
  }

  let flowMatchPlan=null,flowDefaultMatchCount=4;
  const matchNumbers=matches=>Array.isArray(matches)?[...new Set(matches.map(Number))].filter(n=>Number.isSafeInteger(n)&&n>0).sort((a,b)=>a-b):Array.from({length:Number(matches)||0},(_,i)=>i+1);
  function syncFlowMatchChoices(mode,preferred){
    const lag=sessionStorage.getItem('nsk2_lag_nr')||'1';
    const matches=flowMatchPlan?matchNumbers(flowMatchPlan.filter(r=>String(r.lag_no)===lag).map(r=>r.match_no)):matchNumbers(flowDefaultMatchCount);
    const selector=byId(mode==='lineup'?'lineupMatch':'shiftMatch');
    if(mode==='lineup'){renderLaguppstallningMatchOptions(matches);renderMatchButtons(matches);}else{renderShiftMatchOptions(matches);renderShiftMatchList(matches);}
    selector.value=matches.includes(Number(preferred))?String(preferred):String(matches[0]||'');
    return matches.length>0;
  }

  function renderLaguppstallningMatchOptions(matches) {
    const sel = byId("lineupMatch");
    if (!sel) return;
    sel.innerHTML = "";
    for (const i of matchNumbers(matches)) {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = `Match ${i}`;
      sel.appendChild(opt);
    }
  }

  function renderMatchButtons(matches) {
    const box = byId("matchButtons");
    const hiddenSelect = byId("lineupMatch");
    if (!box || !hiddenSelect) return;

    box.innerHTML = "";
    for (const i of matchNumbers(matches)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "team-btn match-btn";
      btn.textContent = `Match ${i}`;
      btn.dataset.matchNo = String(i);
      box.appendChild(btn);
    }
  }

  function setActiveLagButton(lagNo) {
    document.querySelectorAll(".lag-team-btn").forEach((btn) => {
      if (btn.dataset.lagTeam === String(lagNo)) btn.classList.add("active-team-btn");
      else btn.classList.remove("active-team-btn");
    });
  }

  function setActiveMatchButton(matchNo) {
    sessionStorage.setItem('nsk2_match_no',String(matchNo));
    sessionStorage.setItem('nsk2_lineup_match_'+sessionStorage.getItem('nsk2_pool_id')+'_'+(sessionStorage.getItem('nsk2_lag_nr')||'1'),String(matchNo));
    document.querySelectorAll(".match-btn").forEach((btn) => {
      const selected=btn.dataset.matchNo===String(matchNo);
      btn.classList.toggle("active-team-btn",selected);
      btn.setAttribute("aria-pressed",String(selected));
    });
  }

  function renderPlayerCountOptions(defaultCount) {
    const sel = byId("lineupPlayerCount");
    if (!sel) return;

    const current = safeInt(defaultCount || sel.value || "3", 3);
    sel.innerHTML = "";
    for (let i = 1; i <= 25; i++) {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = String(i);
      if (i === current) opt.selected = true;
      sel.appendChild(opt);
    }
  }

  async function renderCoachOptions() {
    const coachSelect = byId("lineupCoach");
    if (!coachSelect) return;

    const coaches = typeof DB?.listCoaches === "function"
      ? await getCoachesCached()
      : [];

    coachSelect.innerHTML = "";

    if (!coaches.length) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Inga tränare";
      coachSelect.appendChild(opt);
      coachSelect.disabled = true;
      return;
    }

    coachSelect.disabled = false;
    coaches.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = String(c.id);
      opt.textContent = c.full_name;
      coachSelect.appendChild(opt);
    });
    coachSelect.dispatchEvent(new Event("lineup-coaches-refresh"));
  }

  async function getUsedPlayersInSameMatch(poolId, currentLagNo, matchNo, matchConfigs) {
    const used = new Set();
    if (!poolId) return used;

    const rows = matchConfigs ?? await DB.listPoolTeamMatchConfigs?.(poolId) ?? [];

    const otherTeams = rows.filter(row =>
      String(row.match_no) === String(matchNo) &&
      String(row.lag_no) !== String(currentLagNo)
    );
    const lineups = await Promise.all(otherTeams.map(row =>
      row.id && typeof DB?.getLineup === "function" ? DB.getLineup(row.id) : Promise.resolve([])
    ));
    otherTeams.forEach((row, index) => {
      const rowGoalieId = cleanUUID(row.goalie_player_id);
      if (rowGoalieId) used.add(String(rowGoalieId));
      (lineups[index] || [])
        .filter(x => x.person_type === "player")
        .forEach(x => used.add(String(x.person_id)));
    });

    return used;
  }

  async function renderLineupSelectors(matchRow, matchConfigs) {
    const box = byId("lineupSelectors");
    if (!box) return;

    try {
      const poolId = sessionStorage.getItem("nsk2_pool_id");
      const lagNo = sessionStorage.getItem("nsk2_lag_nr") || "1";
      const currentMatchNo = byId("lineupMatch")?.value || "1";

      // All squad members must remain available in every match. The match-specific
      // list may be stale/incomplete and otherwise makes a saved ID unselectable.
      const [players,usedSameMatchSet] = await Promise.all([
        typeof DB?.listPlayers === "function" ? getPlayersCached() : Promise.resolve([]),
        getUsedPlayersInSameMatch(poolId, lagNo, currentMatchNo, matchConfigs)
      ]);

      if(sessionStorage.getItem('nsk2_pool_id')!==poolId||(sessionStorage.getItem('nsk2_lag_nr')||'1')!==lagNo||(byId('lineupMatch')?.value||'1')!==currentMatchNo)return;
      // Selection data is loaded once in fillLaguppstallningFormFromSelection.
      // Do not paint a corrupt saved lineup during selector construction.
      const lineup = [];

      const ownSet = new Set();
      const matchGoalieId = cleanUUID(matchRow?.goalie_player_id);
      if (matchGoalieId) ownSet.add(String(matchGoalieId));
      (lineup || [])
        .filter((x) => x.person_type === "player")
        .forEach((x) => ownSet.add(String(x.person_id)));

      const allowedPlayers = (players || []).filter((p) => {
        const pid = String(p.id);
        return !usedSameMatchSet.has(pid) || ownSet.has(pid);
      });

      const playerOptions = ['<option value="">Välj spelare</option>']
        .concat(allowedPlayers.map((p) => `<option value="${p.id}">${esc(p.full_name)}</option>`))
        .join("");

      let html = `
        <div class="goalie-row">
          <div class="goalie-col">
            <label for="lineupGoalie">Målvakt</label>
            <select id="lineupGoalie">${playerOptions}</select>
          </div>
          <div class="goalie-col goalie-random-col">
            <label>&nbsp;</label>
            <button type="button" class="row-btn nsk-action nsk-action--neutral" data-random-goalie="1">Slumpa</button>
          </div>
        </div>
      `;

      html += '<h3 class="lineup-player-heading">Spelare</h3>';
      for (let i = 1; i <= 25; i++) {
        html += `
          <label for="lineupPlayer${i}" data-player-label="${i}">Spelare ${i}</label>
          <select id="lineupPlayer${i}" data-player-select="${i}">${playerOptions}</select>
        `;
      }

      box.innerHTML = html;

      const goalieEl = byId("lineupGoalie");
      if (goalieEl) goalieEl.value = cleanUUID(matchRow?.goalie_player_id) || "";

      if (Array.isArray(lineup) && lineup.length) {
        const playerIds = lineup
          .filter((x) => x.person_type === "player")
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
          .map((x) => String(x.person_id));

        const coachIds = lineup
          .filter((x) => x.person_type === "coach")
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
          .map((x) => String(x.person_id));

        for (let i = 1; i <= 25; i++) {
          const el = byId(`lineupPlayer${i}`);
          if (el) el.value = playerIds[i - 1] || "";
        }

        const coachSelect = byId("lineupCoach");
        if (coachSelect) {
          Array.from(coachSelect.options).forEach((opt) => {
            opt.selected = coachIds.includes(String(opt.value));
          });
          coachSelect.dispatchEvent(new Event("lineup-coaches-refresh"));
        }
      }

      for(const field of box.querySelectorAll("select"))field.disabled=true;
      attachLineupHandlers();
      updateVisiblePlayers();
      syncGoalieAgainstPlayers();
      syncSelectedPlayersAcrossLineup();
      updateCoachEnabledState();
    } catch (err) {
      setText("appError", err?.message || String(err));
    }
  }

  function updateVisiblePlayers() {
    const countSel = byId("lineupPlayerCount");
    const count = safeInt(countSel?.value || "3", 3);

    for (let i = 1; i <= count; i++) {
      const label = document.querySelector(`[data-player-label="${i}"]`);
      const field = byId(`lineupPlayer${i}`);
      if (!field) continue;
      field.style.display = "";
      if (label) label.style.display = "";
    }

    for (let i = count + 1; i <= 25; i++) {
      const label = document.querySelector(`[data-player-label="${i}"]`);
      const field = byId(`lineupPlayer${i}`);
      if (!field) continue;
      field.style.display = "none";
      field.value = "";
      if (label) label.style.display = "none";
    }

    updateCoachEnabledState();
    syncGoalieAgainstPlayers();
    syncSelectedPlayersAcrossLineup();
  }

  let lineupPendingSnapshot=null,lineupSaveFailed=false,lineupIncomplete=false;
  const lineupBases=new Map();
  const lineupBaseKey=(pool,lag,match)=>[pool,lag,match].join(":");
  function queueAutoSaveLineup() {
    clearTimeout(window.__nskLineupSaveTimer);
    lineupPendingSnapshot=captureLineupSnapshot();
    if(byId('lineupEditButton')){setText('lineupMsg','Osparade ändringar för Match '+lineupPendingSnapshot.matchNo+'. Tryck Spara laguppställning.');window.NSKShellHost?.dirty?.(window);return;}
    setText('lineupMsg','Ändringar väntar på att sparas…');
    window.__nskLineupSaveTimer=setTimeout(()=>{void flushLineupChanges();},350);
  }
  async function flushLineupChanges(){
    clearTimeout(window.__nskLineupSaveTimer);
    if(lineupPendingSnapshot){const snapshot=lineupPendingSnapshot;lineupPendingSnapshot=null;try{await saveLaguppstallningMatchConfig(false,snapshot);}catch(error){lineupSaveFailed=true;setText('appError',error.message);}}
    await Promise.all([lineupSaveChain,coachSaveChain]);
    const saved=!lineupSaveFailed&&!lineupIncomplete&&!coachSaveFailed&&!lineupPendingSnapshot;
    if(saved)window.NSKShellHost?.clean?.(window);
    return saved;
  }
  // Spara varje tränarändring omedelbart, oberoende av laguppställningens status.
  let coachSaveChain = Promise.resolve(),coachSaveFailed=false;
  function saveCoachSelectionImmediately() {
    const poolId = sessionStorage.getItem('nsk2_pool_id') || '';
    const lagNo = sessionStorage.getItem('nsk2_lag_nr') || '1';
    const matchNo = byId('lineupMatch')?.value || '1';
    const coachIds = Array.from(byId('lineupCoach')?.selectedOptions || []).map(o => Number(o.value)).filter(Number.isSafeInteger);
    if (!poolId) { setText('appError','Välj poolspel innan tränare sparas.'); return Promise.resolve(); }
    const stillSelected = () => sessionStorage.getItem('nsk2_pool_id') === poolId &&
      (sessionStorage.getItem('nsk2_lag_nr') || '1') === lagNo && (byId('lineupMatch')?.value || '1') === matchNo;
    const next = coachSaveChain.catch(() => {}).then(async () => {
      try {
        await DB.saveCoachSelection(poolId,lagNo,matchNo,coachIds);coachSaveFailed=false;
        if(stillSelected()) { setText('appError',''); setText('lineupMsg','Tränarval sparat för Match '+matchNo+'.'); }
      } catch(err) {
        coachSaveFailed=true;if(stillSelected()) setText('appError','Tränarval kunde inte sparas: '+(err?.message || String(err)));
      }
    });
    coachSaveChain = next;
    return next;
  }
  async function loadCoachSelectionFromKV(poolId,lagNo,matchNo,loaded) {
    if (!poolId || typeof DB?.getCoachSelection !== 'function') return;
    const result = loaded || await DB.getCoachSelection(poolId,lagNo,matchNo);
    // Äldre Baserow-val behålls tills något uttryckligen sparats i KV.
    if (!result.saved) return;
    if(sessionStorage.getItem('nsk2_pool_id') !== poolId ||
      (sessionStorage.getItem('nsk2_lag_nr') || '1') !== lagNo ||
      (byId('lineupMatch')?.value || '1') !== matchNo) return;
    const selected = new Set(result.coach_ids.map(String));
    const coachSelect=byId('lineupCoach');
    if (!coachSelect) return;
    Array.from(coachSelect.options).forEach(o => { o.selected=selected.has(String(o.value)); });
    coachSelect.dispatchEvent(new Event('lineup-coaches-refresh'));
  }

  function updateCoachEnabledState() {
    const coachSelect = byId("lineupCoach");
    if (!coachSelect) return;

    const goalie = cleanUUID(byId("lineupGoalie")?.value) || "";
    const count = safeInt(byId("lineupPlayerCount")?.value || "3", 3);

    let selectedPlayers = 0;
    for (let i = 1; i <= count; i++) {
      const v = cleanUUID(byId(`lineupPlayer${i}`)?.value);
      if (v) selectedPlayers++;
    }

    const enabled = !!goalie && selectedPlayers === count;
    coachSelect.disabled = false; // Tränare kan väljas även innan alla spelare är ifyllda.

    // Rensa inte tränarvalen vid tillfälligt ofullständig uppställning.
  }

  function getSelectedLineupPlayerIds() {
    const count = safeInt(byId("lineupPlayerCount")?.value || "3", 3);
    const ids = [];

    for (let i = 1; i <= count; i++) {
      const v = cleanUUID(byId(`lineupPlayer${i}`)?.value);
      if (v) ids.push(String(v));
    }

    return ids;
  }

  function syncSelectedPlayersAcrossLineup() {
    const goalieId = cleanUUID(byId("lineupGoalie")?.value) || "";
    const count = safeInt(byId("lineupPlayerCount")?.value || "3", 3);

    const selectedIds = new Set();
    if (goalieId) selectedIds.add(String(goalieId));

    for (let i = 1; i <= count; i++) {
      const v = cleanUUID(byId(`lineupPlayer${i}`)?.value);
      if (v) selectedIds.add(String(v));
    }

    for (let i = 1; i <= count; i++) {
      const sel = byId(`lineupPlayer${i}`);
      if (!sel) continue;

      const currentValue = sel.value;
      Array.from(sel.options).forEach((opt) => {
        if (!opt.value) {
          opt.hidden = false;
          opt.disabled = false;
          return;
        }

        const isOwnValue = String(opt.value) === String(currentValue);
        const isTaken = selectedIds.has(String(opt.value)) && !isOwnValue;
        opt.hidden = false;
        opt.disabled = isTaken;
      });
    }

    const goalieSel = byId("lineupGoalie");
    if (goalieSel) {
      const currentGoalie = goalieSel.value;

      Array.from(goalieSel.options).forEach((opt) => {
        if (!opt.value) {
          opt.hidden = false;
          opt.disabled = false;
          return;
        }

        let usedAsPlayer = false;
        for (let i = 1; i <= count; i++) {
          const v = cleanUUID(byId(`lineupPlayer${i}`)?.value);
          if (String(v || "") === String(opt.value)) {
            usedAsPlayer = true;
            break;
          }
        }

        const isOwnValue = String(opt.value) === String(currentGoalie);
        const isTaken = usedAsPlayer && !isOwnValue;
        opt.hidden = false;
        opt.disabled = isTaken;
      });
    }
  }

  function attachLineupHandlers() {
    const goalie = byId("lineupGoalie");
    if (goalie && !goalie.dataset.bound) {
      goalie.dataset.bound = "1";
      goalie.addEventListener("change", async () => {
        // The former goalie must be selectable as an outfield player.
        // Never automatically assign that player to the emptied position.
        const previousGoalieId = goalie.dataset.previousGoalieId || "";
        const nextGoalieId = goalie.value || "";
        const count = safeInt(byId("lineupPlayerCount")?.value || "3", 3);
        for (let i = 1; i <= count; i++) {
          const field = byId(`lineupPlayer${i}`);
          if (field && field.value === nextGoalieId) field.value = "";
        }
        if (previousGoalieId && previousGoalieId !== nextGoalieId) {
          const previousOption = Array.from(goalie.options).find(o => o.value === previousGoalieId);
          for (let i = 1; i <= count; i++) {
            const field = byId(`lineupPlayer${i}`);
            if (!field) continue;
            if (!Array.from(field.options).some(o => o.value === previousGoalieId) && previousOption) {
              field.add(new Option(previousOption.textContent, previousGoalieId));
            }
            const option = Array.from(field.options).find(o => o.value === previousGoalieId);
            if (option) { option.disabled = false; option.hidden = false; }
          }
        }
        goalie.dataset.previousGoalieId = nextGoalieId;
        syncGoalieAgainstPlayers();
        syncSelectedPlayersAcrossLineup();
        updateCoachEnabledState();
        queueAutoSaveLineup();
      });
    }

    for (let i = 1; i <= 25; i++) {
      const el = byId(`lineupPlayer${i}`);
      if (el && !el.dataset.bound) {
        el.dataset.bound = "1";
        el.addEventListener("change", async () => {
          syncGoalieAgainstPlayers();
          syncSelectedPlayersAcrossLineup();
          updateCoachEnabledState();
          queueAutoSaveLineup();
        });
      }
    }

    const coachSelect = byId("lineupCoach");
    if (coachSelect && !coachSelect.dataset.bound) {
      coachSelect.dataset.bound = "1";
      coachSelect.addEventListener("change", () => saveCoachSelectionImmediately());
    }

    const startTime = byId("lineupStartTime");
    if (startTime && !startTime.dataset.bound) {
      startTime.dataset.bound = "1";
      startTime.addEventListener("change", () => {
        const lag=sessionStorage.getItem('nsk2_lag_nr')||'1',match=byId('lineupMatch')?.value||'1';
        setText('activeMatchContext',`Lag ${lag} · Match ${match} · ${startTime.value||'Ingen starttid'}`);
        queueAutoSaveLineup();
      });
    }

    const opponent = byId("lineupOpponent");
    if (opponent && !opponent.dataset.bound) {
      opponent.dataset.bound = "1";
      opponent.addEventListener("input", () => queueAutoSaveLineup());
    }

    const plan = byId("lineupPlan");
    if (plan && !plan.dataset.bound) {
      plan.dataset.bound = "1";
      plan.addEventListener("change", () => queueAutoSaveLineup());
    }

    const countSel = byId("lineupPlayerCount");
    if (countSel && !countSel.dataset.bound) {
      countSel.dataset.bound = "1";
      countSel.addEventListener("change", () => {
        updateVisiblePlayers();
        syncSelectedPlayersAcrossLineup();
        queueAutoSaveLineup();
      });
    }
  }

  function syncGoalieAgainstPlayers() {
    const goalieId = cleanUUID(byId("lineupGoalie")?.value) || "";
    const count = safeInt(byId("lineupPlayerCount")?.value || "3", 3);

    for (let i = 1; i <= count; i++) {
      const sel = byId(`lineupPlayer${i}`);
      if (!sel) continue;
      if (sel.value && String(sel.value) === String(goalieId)) {
        sel.value = "";
      }
    }

    syncSelectedPlayersAcrossLineup();
  }

  async function applyAutoCoach(playerIds) {
    if (typeof DB?.listPlayers !== "function" || typeof DB?.listCoaches !== "function" || typeof DB?.listPlayerCoachMap !== "function") {
      return;
    }

    const players = await getPlayersCached();
    const coaches = await getCoachesCached();
    const mappings = await getPlayerCoachMapCached();

    const playerMap = {};
    players.forEach((p) => { playerMap[String(p.id)] = p.full_name; });

    const coachMap = {};
    coaches.forEach((c) => { coachMap[normalizeCoachMapName(c.full_name)] = String(c.id); });

    const playerCoachMap = {};
    (mappings || []).forEach((m) => {
      const playerKey = normalizeCoachMapName(m.player_name);
      const coachKey = normalizeCoachMapName(m.coach_name);
      if (playerKey && coachKey) playerCoachMap[playerKey] = coachKey;
    });

    const autoCoachIds = new Set();
    (playerIds || []).forEach((pid) => {
      const playerName = normalizeCoachMapName(playerMap[String(pid)]);
      const coachName = playerCoachMap[playerName];
      if (coachName && coachMap[coachName]) {
        autoCoachIds.add(coachMap[coachName]);
      }
    });

    const coachSelect = byId("lineupCoach");
    if (!coachSelect) return;

    Array.from(coachSelect.options).forEach((opt) => {
      opt.selected = autoCoachIds.has(String(opt.value));
    });
  }

  async function applyAutoCoachFromCurrentSelection() {
    const count = safeInt(byId("lineupPlayerCount")?.value || "3", 3);
    const ids = [];

    const goalie = cleanUUID(byId("lineupGoalie")?.value) || "";
    if (goalie) ids.push(goalie);

    for (let i = 1; i <= count; i++) {
      const v = cleanUUID(byId(`lineupPlayer${i}`)?.value);
      if (v) ids.push(v);
    }

    await applyAutoCoach(ids);
    updateCoachEnabledState();
  }

  async function randomizeGoalie() {
    if (window.__nskLineupClosed===true || typeof DB?.listPlayers !== "function" || typeof DB?.listGoalieStats !== "function") return;

    const selectedPlayerIds = getSelectedLineupPlayerIds();
    const players = await getPlayersCached();
    const goalieStats = await DB.listGoalieStats();

    const statCount = {};
    players.forEach((p) => { statCount[p.full_name] = 0; });
    goalieStats.forEach((g) => {
      const n = String(g.goalie_name || "");
      statCount[n] = (statCount[n] || 0) + 1;
    });

    const candidates = players.filter((p) => !selectedPlayerIds.includes(String(p.id)));
    if (!candidates.length) {
      setText("lineupMsg", "Ingen spelare finns kvar att slumpa som målvakt.");
      return;
    }

    let min = Infinity;
    candidates.forEach((p) => {
      const c = statCount[p.full_name] ?? 0;
      if (c < min) min = c;
    });

    const lowest = candidates.filter((p) => (statCount[p.full_name] ?? 0) === min);
    const chosen = lowest.length === 1 ? lowest[0] : lowest[Math.floor(Math.random() * lowest.length)];

    const goalieSel = byId("lineupGoalie");
    if (goalieSel) goalieSel.value = String(chosen.id);

    syncGoalieAgainstPlayers();
    queueAutoSaveLineup();
    setText("lineupMsg", `Målvakt slumpad: ${chosen.full_name}`);
  }

  function renderPoolMaterial(data,poolId){
    const root=byId('poolEquipment');if(!root)return;root.replaceChildren();
    const chosen=new Set(data.staff_ids||[]),options=data.options||[];
    const names=options.filter(p=>chosen.has(p.id)).map(p=>p.name);
    setText('poolEquipmentNames',names.length?'Valda materialförvaltare: '+names.join(', '):data.legacy_name?'Tidigare val: '+data.legacy_name+'. Välj bland registrerade materialförvaltare.':'Inga materialförvaltare valda');
    if(!options.length){root.textContent='Inga materialförvaltare registrerade i Truppen.';return;}
    for(const person of options){const button=document.createElement('button');button.type='button';button.className='coach-choice'+(chosen.has(person.id)?' selected':'');button.textContent=person.name;button.dataset.materialStaff=person.id;button.setAttribute('aria-pressed',String(chosen.has(person.id)));button.disabled=window.__nskLineupClosed===true;
      button.onclick=()=>{const next=new Set(chosen);if(next.has(person.id))next.delete(person.id);else next.add(person.id);for(const item of root.querySelectorAll('button'))item.disabled=true;setText('poolEquipmentMsg','Sparar materialval…');coachSaveChain=coachSaveChain.catch(()=>{}).then(async()=>{try{const saved=await DB.savePoolMaterial(poolId,[...next],data.revision);coachSaveFailed=false;renderPoolMaterial({...data,...saved,legacy_name:''},poolId);byId('poolEquipmentReload').hidden=true;setText('poolEquipmentMsg','Materialval sparat för hela poolspelet.');}catch(error){coachSaveFailed=true;renderPoolMaterial(data,poolId);byId('poolEquipmentReload').hidden=false;setText('poolEquipmentMsg',error.message);}});};root.append(button);}
  }
  async function fillLaguppstallningFormFromSelection() {
    return DB.withReadSnapshot?DB.withReadSnapshot(fillLineupData):fillLineupData();
  }
  async function fillLineupData() {
    const loadGeneration=(window.__nskLineupLoadGeneration||0)+1;window.__nskLineupLoadGeneration=loadGeneration;
    const selectedNow=()=>loadGeneration===window.__nskLineupLoadGeneration;
    const loading=disabled=>{byId('lineupSelectors')?.setAttribute?.('aria-busy',String(disabled));for(const field of (typeof document==='undefined'?null:document.querySelectorAll?.("#lineupSelectors select,#lineupCoach,#lineupStartTime,#lineupOpponent,#lineupPlan,#lineupPlayerCount,#lineupSaveButton,#poolEquipment,.coach-choice,[data-random-goalie]"))||[])field.disabled=disabled||window.__nskLineupClosed===true;};
    window.__nskLineupLoading=true;window.__nskLineupLoadFailed=false;window.__nskLineupEditing=false;
    updateLineupEditControls();
    setText("appError","");
    setText("lineupMsg","");
    if(byId('lineupCompareButton')){byId('lineupCompareButton').hidden=true;byId('lineupCompareButton').disabled=false;}
    if(byId('lineupConflictComparison')){byId('lineupConflictComparison').hidden=true;byId('lineupConflictComparison').textContent='';}
    loading(true);
    clearTimeout(window.__nskLineupSaveTimer);
    const lagNo = sessionStorage.getItem("nsk2_lag_nr") || "1";
    const matchNo = byId("lineupMatch")?.value || "1";
    const poolId = sessionStorage.getItem("nsk2_pool_id") || "";

    const title = byId("laguppstallningTitle");
    if (title) title.textContent = `Lag ${lagNo} • Match ${matchNo}`;
    setText('activeMatchContext',poolId?`Lag ${lagNo} · Match ${matchNo} · Hämtar starttid…`:'');


    const fromCreate = sessionStorage.getItem("nsk2_lineup_from_create") === "1";
    if(fromCreate)sessionStorage.removeItem('nsk2_lineup_from_create');

    if (!poolId) return;

    try {
      const capture=promise=>Promise.resolve(promise).then(data=>({data}),error=>({error}));
      const coachLoad=capture(DB.getCoachSelection?DB.getCoachSelection(poolId,lagNo,matchNo):null);
      const materialRoot=byId('poolEquipment');
      let materialLoad;
      if(materialRoot&&DB.getPoolMaterial){
        materialRoot.textContent='';
        byId('poolEquipmentReload').hidden=true;
        setText('poolEquipmentNames','');
        setText('poolEquipmentMsg','Hämtar materialval…');
        materialLoad=capture(DB.getPoolMaterial(poolId));
      }
      const [rowCurrent,row1,played,matchConfigs]=DB.getMatchViewSnapshot
        ? await DB.getMatchViewSnapshot(poolId,lagNo,matchNo,{includePool:false}).then(({config,configs,shifts})=>[
          config,
          String(matchNo)!=='1' ? configs.find(row=>String(row.lag_no)===String(lagNo)&&String(row.match_no)==='1') : null,
          shifts,configs
        ])
        : await Promise.all([
        typeof DB?.getPoolTeamMatchConfig==='function'?DB.getPoolTeamMatchConfig(poolId,lagNo,matchNo):null,
        String(matchNo)!=='1'&&typeof DB?.getPoolTeamMatchConfig==='function'?DB.getPoolTeamMatchConfig(poolId,lagNo,1):null,
        DB.listShiftSchema?DB.listShiftSchema(poolId,lagNo,matchNo):[]
      ]);

      if(!selectedNow())return;
      // Start lineup reads while the selector controls are being rendered.
      // Capture failures immediately so an early navigation cannot leave an unhandled rejection.
      const currentLineupLoad=rowCurrent?.id&&typeof DB?.getLineup==='function'
        ? capture(DB.getLineup(rowCurrent.id)):Promise.resolve({data:[]});
      const firstLineupLoad=String(matchNo)!=='1'&&row1?.id&&typeof DB?.getLineup==='function'
        ? capture(DB.getLineup(row1.id)):Promise.resolve({data:[]});
      const sourceRow = rowCurrent?.goalie_player_id ? rowCurrent : (row1 || rowCurrent);

      await renderCoachOptions();
      if(!selectedNow())return;loading(true);
      await renderLineupSelectors(rowCurrent || row1, matchConfigs);
      if(!selectedNow())return;

      let importedMatch=null;
      try{
        const schedule=JSON.parse(sessionStorage.getItem('nsk2_calendar_match_schedule')||'null');
        if(schedule&&String(schedule.poolId)===String(poolId)&&Array.isArray(schedule.matches)){
          const perTeam=Math.ceil(schedule.matches.length/Math.max(1,Math.min(2,Number(schedule.teams)||1)));
          const index=(Number(lagNo)-1)*perTeam+Number(matchNo)-1;
          importedMatch=schedule.matches[index]||null;
        }
      }catch{}
      const start=rowCurrent?.start_time||importedMatch?.startTime||'';
      if(byId("lineupStartTime"))byId("lineupStartTime").value=start;
      setText('activeMatchContext',`Lag ${lagNo} · Match ${matchNo} · ${start?String(start).slice(0,5):'Ingen starttid'}`);
      if (byId("lineupOpponent")) byId("lineupOpponent").value = rowCurrent?.opponent || importedMatch?.opponent || "";
      if (byId("lineupPlan")) byId("lineupPlan").value = rowCurrent?.plan || "Plan 1";
      if (byId("lineupPlayerCount")) {
        byId("lineupPlayerCount").value = String(
          rowCurrent?.player_count || sourceRow?.player_count || byId("lineupPlayerCount")?.value || "3"
        );
      }

      updateVisiblePlayers();
      setActiveMatchButton(matchNo);

      if (byId("lineupGoalie")) {
        byId("lineupGoalie").value = cleanUUID(rowCurrent?.goalie_player_id) || cleanUUID(sourceRow?.goalie_player_id) || "";
      }

      let lineup = [];
      if (rowCurrent?.id && typeof DB?.getLineup === "function") {
        const loaded=await currentLineupLoad;
        if(loaded.error)throw loaded.error;
        lineup = loaded.data;
        // Older failed saves left duplicate rows. The Worker now updates the
        // oldest row per position; ignore surplus rows when displaying.
        const byPosition = new Map();
        for (const entry of [...lineup].sort((a, b) => Number(a.id) - Number(b.id))) {
          const key = `${entry.person_type}:${entry.sort_order}`;
          if (!byPosition.has(key)) byPosition.set(key, entry);
        }
        lineup = [...byPosition.values()];
      }

      if(DB.lineupBase)lineupBases.set(lineupBaseKey(poolId,lagNo,matchNo),await DB.lineupBase(rowCurrent,lineup));

      // A saved lineup is valid only if all requested positions have distinct IDs.
      // Old failed writes can leave 7 identical entries (or only one entry).
      const expectedCount = safeInt(byId("lineupPlayerCount")?.value || "3", 3);
      const isValidLineup = (entries) => {
        const ids = (entries || []).filter(x => x.person_type === "player")
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
          .map(x => String(x.person_id));
        return ids.length === expectedCount && new Set(ids).size === expectedCount &&
          ids.every(id => id && id !== "0");
      };
      if(!selectedNow())return;
      const savedEmptyDraft = false;
      if (String(matchNo) !== "1" && !savedEmptyDraft && !isValidLineup(lineup)) {
        const baseLineup = row1?.id && typeof DB?.getLineup === "function"
          ? await firstLineupLoad.then(result=>{if(result.error)throw result.error;return result.data;}) : [];
        if(!selectedNow())return;
        if (isValidLineup(baseLineup)) {
          if(!selectedNow())return;
          lineup = baseLineup;
          setText("lineupMsg", "Uppställning hämtad från Match 1. Tryck Spara för att använda den i Match " + matchNo + ".");
        } else {
          lineup = [];
          setText("appError", "Fyll i och spara alla spelarplatser i Match 1 för att kunna kopiera uppställningen.");
        }
      }

      if (lineup?.length) {
        const playerIds = lineup
          .filter((x) => x.person_type === "player")
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
          .map((x) => String(x.person_id));

        const coachIds = lineup
          .filter((x) => x.person_type === "coach")
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
          .map((x) => String(x.person_id));

        const coachSelect = byId("lineupCoach");
        if (coachSelect) {
          Array.from(coachSelect.options).forEach((opt) => {
            opt.selected = coachIds.includes(String(opt.value));
          });
          coachSelect.dispatchEvent(new Event("lineup-coaches-refresh"));
        }

        for (let i = 1; i <= 25; i++) {
          const el = byId(`lineupPlayer${i}`);
          if (el) el.value = playerIds[i - 1] || "";
        }
      } else {
        const coachSelect = byId("lineupCoach");
        if (coachSelect) {
          Array.from(coachSelect.options).forEach((opt) => {
            opt.selected = false;
          });
          coachSelect.dispatchEvent(new Event("lineup-coaches-refresh"));
        }

        for (let i = 1; i <= 25; i++) {
          const el = byId(`lineupPlayer${i}`);
          if (el) el.value = "";
        }
      }

      syncGoalieAgainstPlayers();
      syncSelectedPlayersAcrossLineup();
      if (byId("lineupGoalie")) {
        byId("lineupGoalie").dataset.previousGoalieId = byId("lineupGoalie").value || "";
      }
      // KV är primär källa för tränarval; Baserow är fallback för äldre matcher.
      try { const loaded=await coachLoad;if(loaded.error)throw loaded.error;await loadCoachSelectionFromKV(poolId,lagNo,matchNo,loaded.data); }
      catch(err) { setText('appError','Kunde inte hämta tränarval: '+(err?.message || String(err))); }
      updateCoachEnabledState();

      if(!selectedNow())return;
      window.__nskLineupStarted=played.some(row=>row.done);
      window.__nskLineupEditing=!rowCurrent?.goalie_player_id&&!window.__nskLineupStarted;
      window.__nskLineupLoading=false;
      loading(false);updateLineupEditControls();
      // Remember the match whose data actually loaded, so a failed save
      // cannot leave the selector pointing at another match.
      if(byId('lineupMatch'))byId('lineupMatch').dataset.loadedMatch=String(matchNo);
      void materialLoad?.then(result=>{
        if(!selectedNow()||sessionStorage.getItem('nsk2_pool_id')!==poolId)return;
        if(!result.error){
          renderPoolMaterial(result.data,poolId);
          setText('poolEquipmentMsg','');
        }else{
          setText('poolEquipmentMsg','Materialvalet kunde inte hämtas.');
          byId('poolEquipmentReload').hidden=false;
        }
      });
      // Do not auto-save when merely opening another match. Save on user changes.

    } catch (err) {
      if(selectedNow()){setText('activeMatchContext',`Lag ${lagNo} · Match ${matchNo} · Matchinfo kunde inte hämtas`);window.__nskLineupLoading=false;window.__nskLineupLoadFailed=true;loading(false);updateLineupEditControls();setText("appError", err?.message || String(err));}
    }
  }

  async function validateUniquePlayersPerMatch(poolId, lagNo, matchNo, goalieId, playerIds, knownConfigs) {
    if (!knownConfigs && typeof DB?.listPoolTeamMatchConfigs !== "function") return "";

    const rows = knownConfigs ?? await DB.listPoolTeamMatchConfigs(poolId);
    const otherTeams = rows.filter(row =>
      String(row.match_no) === String(matchNo) &&
      String(row.lag_no) !== String(lagNo)
    );
    // Read independent opposing-team lineups concurrently, but validate all
    // of them before allowing a save to prevent duplicate player assignments.
    const lineups = await Promise.all(otherTeams.map(row =>
      row.id && typeof DB?.getLineup === "function" ? DB.getLineup(row.id) : Promise.resolve([])
    ));

    for (let index = 0; index < otherTeams.length; index++) {
      const row = otherTeams[index];
      const taken = new Set();
      const rowGoalieId = cleanUUID(row.goalie_player_id);
      if (rowGoalieId) taken.add(String(rowGoalieId));

      (lineups[index] || [])
        .filter(x => x.person_type === "player")
        .forEach(x => taken.add(String(x.person_id)));

      if (goalieId && taken.has(String(goalieId))) {
        return "Vald målvakt används redan i ett annat lag i samma match.";
      }
      for (const pid of playerIds) {
        if (taken.has(String(pid))) {
          return "En vald spelare används redan i ett annat lag i samma match.";
        }
      }
    }

    return "";
  }

  function buildShiftSchedule({ matchNo, playerIds, playersOnField, periods, periodTime, subTime }) {
    const shifts = [];
    if (!playerIds || !playerIds.length) return shifts;

    const totalSeconds = periodTime * 60;
    const shiftCountPerPeriod = Math.max(1, Math.ceil(totalSeconds / subTime));
    const totalShifts = periods * shiftCountPerPeriod;

    const ids = [...playerIds];
    const playerCount = ids.length;
    const onField = Math.min(safeInt(playersOnField, 0), playerCount);
    if (onField <= 0) return shifts;

    let startIndex = ((Math.max(1, safeInt(matchNo, 1)) - 1) * onField) % playerCount;

    const appearances = {};
    ids.forEach((id) => { appearances[String(id)] = 0; });

    let previousLine = [];

    function sameLine(a, b) {
      if (!Array.isArray(a) || !Array.isArray(b)) return false;
      if (a.length !== b.length) return false;
      const aa = [...a].map(String).sort();
      const bb = [...b].map(String).sort();
      for (let i = 0; i < aa.length; i++) {
        if (aa[i] !== bb[i]) return false;
      }
      return true;
    }

    for (let shiftIndex = 0; shiftIndex < totalShifts; shiftIndex++) {
      const periodNo = Math.floor(shiftIndex / shiftCountPerPeriod) + 1;
      const shiftInPeriod = shiftIndex % shiftCountPerPeriod;
      const elapsed = shiftInPeriod * subTime;
      const left = Math.max(0, totalSeconds - elapsed);
      const mm = String(Math.floor(left / 60)).padStart(2, "0");
      const ss = String(left % 60).padStart(2, "0");

      const rotated = [];
      for (let i = 0; i < playerCount; i++) {
        rotated.push(ids[(startIndex + i) % playerCount]);
      }

      rotated.sort((a, b) => {
        const diff = appearances[String(a)] - appearances[String(b)];
        if (diff !== 0) return diff;
        return 0;
      });

      let line = rotated.slice(0, onField);

      if (sameLine(line, previousLine)) {
        const bench = rotated.slice(onField);
        if (bench.length > 0) {
          let replaceIndex = 0;
          let maxAppearances = -1;
          for (let i = 0; i < line.length; i++) {
            const count = appearances[String(line[i])] || 0;
            if (count > maxAppearances) {
              maxAppearances = count;
              replaceIndex = i;
            }
          }
          line[replaceIndex] = bench[0];
        } else if (line.length > 1) {
          const first = line.shift();
          line.push(first);
        }
      }

      line.forEach((id) => { appearances[String(id)] += 1; });

      shifts.push({
        period_no: periodNo,
        time_left: `${mm}:${ss}`,
        players: [...line]
      });

      previousLine = [...line];
      startIndex = (startIndex + onField) % playerCount;
    }

    return shifts;
  }

  async function regenerateShiftSchemaFor(poolId, lagNo, matchNo, knownShifts, knownPool, { preserveExisting = false, source = null } = {}) {
    if (!source && !knownPool && typeof DB?.getPool !== "function") return [];
    const readSource=async()=>{
      const [pool,row]=await Promise.all([
        knownPool ? Promise.resolve(knownPool).then(pool=>pool??DB.getPool(poolId)) : DB.getPool(poolId),
        typeof DB?.getPoolTeamMatchConfig==='function'?DB.getPoolTeamMatchConfig(poolId,lagNo,matchNo):null
      ]);
      let sourceRow=row;
      if(!sourceRow&&String(matchNo)!=="1"&&typeof DB?.getPoolTeamMatchConfig==="function"){
        sourceRow=await DB.getPoolTeamMatchConfig(poolId,lagNo,1);
      }
      const lineup=sourceRow?.id&&typeof DB?.getLineup==="function"?await DB.getLineup(sourceRow.id):[];
      return {pool,sourceRow,lineup};
    };
    // These are fresh post-save reads. Share the team lookup only while
    // reading this source; close the snapshot before any schedule write.
    const {pool,sourceRow,lineup}=source??await (DB.withReadSnapshot?DB.withReadSnapshot(readSource):readSource());
    if(!sourceRow?.id)return [];

    // En spelare får bara förekomma en gång i ett byte.
    // Dubbla laguppställningsrader får inte skapa [7, 7, 7].
    const playerIds = [...new Set(lineup
      .filter((x) => x.person_type === "player")
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      .map((x) => String(x.person_id))
      .filter((id) => /^\d+$/.test(id) && Number(id) > 0))];

    if (playerIds.length < Math.max(1, safeInt(pool?.players_on_field || 3, 3))) {
      throw new Error(`Laguppställningen innehåller bara ${playerIds.length} unika spelare, men ${safeInt(pool?.players_on_field || 3, 3)} krävs på planen. Kontrollera laguppställningen innan du återskapar. Inga byten har ändrats.`);
    }

    if (!playerIds.length) {
      if (typeof DB?.deleteShiftSchema === "function") {
        await DB.deleteShiftSchema(poolId, lagNo, matchNo);
      }
      return [];
    }

    const shifts = buildShiftSchedule({
      matchNo: safeInt(matchNo, 1),
      playerIds,
      playersOnField: safeInt(pool?.players_on_field || 3, 3),
      periods: safeInt(pool?.periods || 1, 1),
      periodTime: safeInt(pool?.period_time || 15, 15),
      subTime: safeInt(pool?.sub_time || 60, 60)
    });

    const existing=knownShifts||(DB.listShiftSchema?await DB.listShiftSchema(poolId,lagNo,matchNo):[]);
    // Match-info and coach edits do not affect player slots. A valid saved
    // schedule may include intentional swaps and need not equal the default.
    const sameStructure=existing.length===shifts.length&&existing.every((row,i)=>
      Number(row.shift_no)===i+1&&Number(row.period_no)===shifts[i].period_no&&row.time_left===shifts[i].time_left);
    if(preserveExisting&&sameStructure){
      const onRoster=new Set(playerIds);
      const saved=existing.map((row,i)=>({...shifts[i],players:Array.isArray(row.players_json)?row.players_json.map(String):[]}));
      if(saved.every((row,i)=>row.players.length===shifts[i].players.length&&
        new Set(row.players).size===row.players.length&&row.players.every(id=>onRoster.has(id))))return saved;
    }
    const unchanged=sameStructure&&existing.every((row,i)=>JSON.stringify((row.players_json||[]).map(String))===JSON.stringify(shifts[i].players.map(String)));
    if (!unchanged&&typeof DB?.saveShiftSchema === "function") {
      await DB.saveShiftSchema(poolId, lagNo, matchNo, shifts);
    }
    return shifts;
  }

  // Capture the selected match and fields before entering the write queue.
  // Never read another match's controls from a delayed queued save.
  let lineupSaveChain = Promise.resolve();
  const pendingLineupShiftBuilds = new Set();
  function captureLineupSnapshot() {
    const snapshot = {
      poolId: sessionStorage.getItem("nsk2_pool_id") || "",
      lagNo: sessionStorage.getItem("nsk2_lag_nr") || "1",
      matchNo: byId("lineupMatch")?.value || "1",
      goalie: cleanUUID(byId("lineupGoalie")?.value),
      playerCount: safeInt(byId("lineupPlayerCount")?.value || "3", 3),
      players: [],
      coachIds: Array.from(byId("lineupCoach")?.selectedOptions || []).map(o => String(o.value)).filter(Boolean),
      startTime: byId("lineupStartTime")?.value || null,
      opponent: byId("lineupOpponent")?.value?.trim() || "",
      plan: byId("lineupPlan")?.value || "Plan 1"
    };
    for (let i = 1; i <= snapshot.playerCount; i++) {
      snapshot.players.push(cleanUUID(byId(`lineupPlayer${i}`)?.value));
    }
    return snapshot;
  }
  function saveLaguppstallningMatchConfig(silent = false, snapshot=captureLineupSnapshot()) {
    const next = lineupSaveChain.catch(() => {}).then(() =>
      saveLaguppstallningMatchConfigInternal(silent, snapshot)
    );
    lineupSaveChain = next.catch(() => {});
    return next;
  }

  async function saveLaguppstallningMatchConfigInternal(silent = false, snapshot) {
    const {poolId, lagNo, matchNo, goalie, playerCount} = snapshot;
    const baseKey=lineupBaseKey(poolId,lagNo,matchNo),expected=lineupBases.get(baseKey);
    const stillSelected = () =>
      sessionStorage.getItem("nsk2_pool_id") === poolId &&
      (sessionStorage.getItem("nsk2_lag_nr") || "1") === lagNo &&
      (byId("lineupMatch")?.value || "1") === matchNo;
    const message = (id, value) => { if (stillSelected()) setText(id, value); };
    lineupIncomplete=false;
    if (!poolId) { lineupIncomplete=true;if (!silent) message("appError", "Saknar valt poolspel."); return; }
    const selectedPlayers = snapshot.players.filter(Boolean);
    const emptyDraft = !goalie && selectedPlayers.length === 0;

    if (selectedPlayers.includes(goalie)) { lineupIncomplete=true;message("lineupMsg", "Målvakt kan inte vara samma som spelare."); return; }
    if (new Set(selectedPlayers).size !== selectedPlayers.length) {
      lineupIncomplete=true;message("lineupMsg", "En spelare kan bara väljas en gång."); return;
    }
    if (!emptyDraft && (!goalie||selectedPlayers.length !== playerCount)) {
      lineupIncomplete=true;
      try{const saved=await DB.saveMatchInfo({pool_id:Number(poolId),lag_no:Number(lagNo),match_no:Number(matchNo),start_time:snapshot.startTime,opponent:snapshot.opponent,plan:snapshot.plan,base:expected});if(saved?.base)lineupBases.set(baseKey,saved.base);message('appError','');}catch(error){lineupSaveFailed=true;message('appError',error.message);}
      message("lineupMsg", "Matchinfo sparas separat. Fyll alla spelarplatser innan du går vidare."); return;
    }
    try {
      // Reuse the fresh, authorized match snapshot; never reuse an editor's
      // stale base as validation input. The Worker still compares the original
      // edit base before writing, independently of these display/preflight reads.
      const fastLater=String(matchNo)!=='1'&&!emptyDraft&&DB.saveFullLineup&&DB.getSavedLineupShiftSource;
      const latest=DB.getMatchViewSnapshot ? await DB.getMatchViewSnapshot(poolId,lagNo,matchNo,
        fastLater?{includePoolState:false}:{includePool:false}) : null;
      const [poolConflict, played] = await Promise.all([
        validateUniquePlayersPerMatch(poolId, lagNo, matchNo, goalie, selectedPlayers, latest?.configs),
        latest ? latest.shifts : DB.listShiftSchema ? DB.listShiftSchema(poolId,lagNo,matchNo) : Promise.resolve([])
      ]);
      if (poolConflict) { lineupIncomplete=true;message("lineupMsg", poolConflict); return; }
      // Do not update controls after an asynchronous wait: another match may be open.
      // Spara de tränare som faktiskt markerats, inte en ny automatisk beräkning.
      const coachIds = [...new Set(snapshot.coachIds)];
      if(played.some(r=>r.done)){
        const current=latest ? latest.config : await DB.getPoolTeamMatchConfig(poolId,lagNo,matchNo),entries=current?.id?await DB.getLineup(current.id):[];
        const ids=entries.filter(r=>r.person_type==='player').sort((a,b)=>a.sort_order-b.sort_order).map(r=>String(r.person_id));
        if(String(current?.goalie_player_id)!==String(goalie)||JSON.stringify(ids)!==JSON.stringify(selectedPlayers))throw Error('Matchen har genomförda byten. Uppställningen är låst.');
        const saved=await DB.saveMatchInfo({pool_id:Number(poolId),lag_no:Number(lagNo),match_no:Number(matchNo),start_time:snapshot.startTime,opponent:snapshot.opponent,plan:snapshot.plan,base:expected});if(saved?.base)lineupBases.set(baseKey,saved.base);lineupSaveFailed=false;message('appError','');message('lineupMsg','Matchinfo sparad. Spelarna är låsta efter matchstart.');return;
      }
      const matchConfig = {
        pool_id: Number(poolId), lag_no: Number(lagNo), match_no: Number(matchNo),
        start_time: snapshot.startTime, opponent: snapshot.opponent, plan: snapshot.plan,
        player_count: emptyDraft ? null : playerCount, goalie_player_id: emptyDraft ? null : Number(goalie),
        players_on_field: emptyDraft ? [] : [goalie, ...selectedPlayers].map(Number)
      };
      let recovered=false,savedConfigId;
      if(DB.saveFullLineup){const saved=await DB.saveFullLineup(matchConfig,selectedPlayers.map(Number),coachIds.map(Number),expected);if(saved?.base)lineupBases.set(baseKey,saved.base);recovered=!!saved?.recovered;savedConfigId=saved?.id;}
      else{const matchRow=await DB.savePoolTeamMatchConfig(matchConfig);await DB.saveLineup(matchRow.id,selectedPlayers.map(Number),coachIds.map(Number));}
      // The confirmed edit base, not the current shift lines, tells us
      // whether a coach actually changed the order of the outfield slots.
      const priorSlots=expected?.entries?.filter(r=>r.type==='player').map(r=>String(r.person));
      const identicalSlots=expected?.config&&Number(expected.config.player_count)===playerCount&&
        String(expected.config.goalie_player_id)===String(goalie)&&
        priorSlots?.length===selectedPlayers.length&&priorSlots.every((id,i)=>id===selectedPlayers[i]);
      if(!identicalSlots)pendingLineupShiftBuilds.add(baseKey);
      // A retry after saving a changed lineup must still finish its rebuild.
      const preserveExisting=identicalSlots&&!pendingLineupShiftBuilds.has(baseKey);
      // Match 1 needs pool settings both for shift regeneration and for
      // inheriting the lineup. Reuse the same read instead of fetching twice.
      const firstMatchPool = String(matchNo)==='1'&&!emptyDraft ? DB.getPool(poolId) : null;
      // For matches 2+, one fresh scoped read gives the settings,
      // match config and shifts without loading the calendar or team list.
      const source=fastLater?await DB.getSavedLineupShiftSource(poolId,lagNo,matchNo,
        {configId:savedConfigId,team:latest?.pool?.team_id}):null;
      const latestShifts=source?.shifts??(recovered?await DB.listShiftSchema(poolId,lagNo,matchNo,{fresh:true,timeoutMs:10000}):played);
      if((source||recovered)&&latestShifts.some(r=>r.done))throw Error('Laguppställningen är sparad, men matchen har startat. Bytesschemat ändrades inte.');
      if(!emptyDraft)await regenerateShiftSchemaFor(poolId,lagNo,matchNo,latestShifts,firstMatchPool,{preserveExisting,source});else if(latestShifts.length&&DB.deleteShiftSchema)await DB.deleteShiftSchema(poolId,lagNo,matchNo);
      pendingLineupShiftBuilds.delete(baseKey);
      lineupSaveFailed=false;
      if(firstMatchPool){
        const batchSize=3;
        const read=fn=>DB.withReadSnapshot?DB.withReadSnapshot(fn):fn();
        const prepare=batch=>Promise.all(batch.map(async item=>{
          const n=Number(item.match_no);
          const [target,shifts]=await Promise.all([
            DB.getPoolTeamMatchConfig(poolId,lagNo,n),
            DB.listShiftSchema(poolId,lagNo,n)
          ]);
          if(shifts.some(x=>x.done))return {n,shifts,skip:true};
          const existing=target?.id?await DB.getLineup(target.id):[];
          return {n,target,shifts,existing};
        }));
        // Keep the post-write refresh. The plan and the first batch can share
        // their fresh team/config reads because no write happens between them.
        const {pool,remainingMatches,firstBatch}=await read(async()=>{
          const [pool,savedPlan]=await Promise.all([
            firstMatchPool,
            DB.listPoolMatchPlan?DB.listPoolMatchPlan(poolId):Promise.resolve(null)
          ]);
          const plan=savedPlan||Array.from({length:Number(pool.matches)},(_,i)=>({lag_no:Number(lagNo),match_no:i+1}));
          const remainingMatches=plan.filter(r=>Number(r.lag_no)===Number(lagNo)&&Number(r.match_no)>1);
          return {pool,remainingMatches,firstBatch:await prepare(remainingMatches.slice(0,batchSize))};
        });
        const inherited=[],incomplete=[];
        const firstPlayers=selectedPlayers.map(Number);
        const copyConfigFor=(n,target)=>({
          pool_id:Number(poolId),lag_no:Number(lagNo),match_no:n,
          start_time:target?.start_time||null,opponent:target?.opponent||'',plan:target?.plan||'Plan 1',
          player_count:playerCount,goalie_player_id:Number(goalie),players_on_field:[Number(goalie),...firstPlayers]
        });
        // Keep writes ordered and later batches fresh; close the read scope
        // before any lineup/coach/shift write. A failed later match must not
        // prevent the others from inheriting their lineup.
        for(let offset=0;offset<remainingMatches.length;offset+=batchSize){
          const prepared=offset===0?firstBatch:await read(()=>prepare(remainingMatches.slice(offset,offset+batchSize)));
          for(const {n,target,shifts,existing,skip} of prepared){
            if(skip)continue;
            try{
              const copyConfig=copyConfigFor(n,target);
              const pending=pool?.pending_matches?.some(r=>Number(r.lag_no)===Number(lagNo)&&Number(r.match_no)===n);
              if(existing.some(x=>x.person_type==='player')||target?.goalie_player_id){
                const targetPlayers=existing.filter(x=>x.person_type==='player').sort((a,b)=>a.sort_order-b.sort_order).map(x=>String(x.person_id));
                const samePlayers=String(target?.goalie_player_id)===String(goalie)&&Number(target?.player_count)===playerCount&&JSON.stringify(targetPlayers)===JSON.stringify(selectedPlayers);
                if(pending){
                  // The saved snapshot is the authority for previously chosen
                  // coaches, times and lineup. Never replace different players
                  // or rewrite any saved shift arrangement during recovery.
                  if(!samePlayers||!DB.saveFullLineup||!DB.lineupBase)throw Error('En egen uppställning behöver kontrolleras.');
                  const savedCoaches=existing.filter(x=>x.person_type==='coach').sort((a,b)=>a.sort_order-b.sort_order).map(x=>Number(x.person_id));
                  const conflict=await validateUniquePlayersPerMatch(poolId,lagNo,String(n),goalie,selectedPlayers);if(conflict)throw Error(conflict);
                  await DB.saveFullLineup(copyConfig,firstPlayers,savedCoaches,await DB.lineupBase(target,existing));
                }
                if(!shifts.length&&samePlayers){
                  message('lineupMsg','Slutför bytesschemat för Match '+n+'…');
                  await regenerateShiftSchemaFor(poolId,lagNo,String(n),shifts,pool);
                  inherited.push(n);
                }
                continue;
              }
              const conflict=await validateUniquePlayersPerMatch(poolId,lagNo,String(n),goalie,selectedPlayers);if(conflict)throw Error(conflict);
              message('lineupMsg','Sparar samma uppställning i Match '+n+'…');
              if(DB.saveFullLineup)await DB.saveFullLineup(copyConfig,firstPlayers,coachIds.map(Number),DB.lineupBase?await DB.lineupBase(target,existing):undefined);
              else{const copied=await DB.savePoolTeamMatchConfig(copyConfig);await DB.saveLineup(copied.id,firstPlayers,coachIds.map(Number));}
              await DB.saveCoachSelection(poolId,lagNo,String(n),coachIds.map(Number));
              await regenerateShiftSchemaFor(poolId,lagNo,String(n),shifts,pool);
              inherited.push(n);
            }catch(error){incomplete.push({n,reason:error?.message||String(error)});}
          }
        }
        if(incomplete.length){
          lineupSaveFailed=true;
          message('lineupMsg','Laguppställning sparad för Match 1'+(inherited.length?' och överförd till Match '+inherited.join(', '):'')+'.');
          message('appError',incomplete.map(({n,reason})=>'Match '+n+': '+reason).join(' ')+' Kontrollera de matcherna eller tryck Spara Match 1 igen för att slutföra.');
          return;
        }
      }
      message("appError", "");
      message("lineupMsg", "Laguppställning sparad för Match " + matchNo + ".");
    } catch (err) {
      lineupSaveFailed=true;
      if(err?.lineupUnconfirmed){
        message('lineupMsg',err.message);message('appError','');return;
      }
      const conflict=err?.status===409||/konflikt|ändrats av (en )?annan|läs om innan du sparar/i.test(err?.message||'');if(conflict){if(stillSelected()){const button=byId('lineupCompareButton');if(button)button.hidden=false;const output=byId('lineupConflictComparison');if(output){output.hidden=true;output.textContent='';}}message('lineupMsg',err.lineupVerifiedConflict?'Dina val finns kvar. Den sparade versionen skiljer sig från dina val.':'En annan ledare har ändrat matchen. Dina val finns kvar här, men är inte sparade.');message('appError',(err.lineupVerifiedConflict?'Sparningen stoppades för att inte skriva över det som finns på servern. ':'Sparningen stoppades för att undvika att skriva över en annan ledares ändringar. ')+'Kopiera dina val innan du laddar om matchen och jämför med den senaste versionen. '+(err?.message||''));}else{message('lineupMsg','Sparningen är inte klar. Dina val finns kvar. Tryck Spara laguppställning igen.');message('appError','Sparningen blev inte klar. Dina val finns kvar. Tryck Spara igen. '+(err?.message||String(err)));}
    }
  }

  async function compareConflictedLineup() {
    const draft=captureLineupSnapshot(),button=byId('lineupCompareButton'),output=byId('lineupConflictComparison');
    if(!button||!output||!draft.poolId)return;
    const generation=window.__nskLineupLoadGeneration;
    const stillCurrent=()=>generation===window.__nskLineupLoadGeneration&&sessionStorage.getItem('nsk2_pool_id')===draft.poolId&&(sessionStorage.getItem('nsk2_lag_nr')||'1')===draft.lagNo&&(byId('lineupMatch')?.value||'1')===draft.matchNo;
    button.disabled=true;output.hidden=false;output.textContent='Hämtar senast sparade laguppställning…';
    try{
      const config=await DB.getPoolTeamMatchConfig(draft.poolId,draft.lagNo,draft.matchNo);
      const entries=config?.id?await DB.getLineup(config.id):[];
      if(!stillCurrent())return;
      if(JSON.stringify(captureLineupSnapshot())!==JSON.stringify(draft)){
        output.textContent='Dina val har ändrats under hämtningen. Tryck Jämför med senast sparat igen för en aktuell jämförelse.';
        return;
      }
      const currentPlayers=(entries||[]).filter(e=>e.person_type==='player').sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)).map(e=>String(e.person_id));
      const name=id=>{const options=byId('lineupGoalie')?.options||[];for(const o of options)if(String(o.value)===String(id))return o.textContent.trim();return id?('Spelare '+id):'Ingen';};
      const lines=[
        ['Målvakt',name(config?.goalie_player_id),name(draft.goalie)],
        ['Antal spelare',String(config?.player_count??''),String(draft.playerCount)],
        ...Array.from({length:Math.max(currentPlayers.length,draft.players.length)},(_,i)=>['Spelare '+(i+1),name(currentPlayers[i]),name(draft.players[i])]),
        ['Starttid',config?.start_time||'',draft.startTime||''],
        ['Motståndare',config?.opponent||'',draft.opponent||''],
        ['Plan',config?.plan||'',draft.plan||'']
      ];
      output.textContent='';
      const heading=document.createElement('strong');heading.textContent='Senast sparat jämfört med dina osparade val';output.append(heading);
      const differences=lines.filter(([,saved,mine])=>saved!==mine).length;
      const summary=document.createElement('p');summary.textContent=differences===0?'Inga skillnader hittades.':differences+' skillnad'+(differences===1?'':'er')+' hittades.';output.append(summary);
      for(const [label,saved,mine] of lines){
        if(saved===mine)continue;
        const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:8px 0;';
        const detail=document.createElement('span');detail.textContent=label+': sparat '+(saved||'–')+' | dina val '+(mine||'–');detail.style.fontWeight='bold';row.append(detail);
        const useSaved=document.createElement('button');useSaved.type='button';useSaved.textContent='Använd sparat';
        useSaved.addEventListener('click',()=>{
          if(!stillCurrent())return;
          let target=null,value=null;
          if(label==='Målvakt'){target=byId('lineupGoalie');value=config?.goalie_player_id??'';}
          else if(label==='Antal spelare'){target=byId('lineupPlayerCount');value=config?.player_count??'';}
          else if(/^Spelare \d+$/.test(label)){target=byId('lineupPlayer'+label.slice(8));value=currentPlayers[Number(label.slice(8))-1]??'';}
          else if(label==='Starttid'){target=byId('lineupStartTime');value=config?.start_time||'';}
          else if(label==='Motståndare'){target=byId('lineupOpponent');value=config?.opponent||'';}
          else if(label==='Plan'){target=byId('lineupPlan');value=config?.plan||'';}
          if(!target||target.disabled)return;
          target.value=String(value);target.dispatchEvent(new Event('change',{bubbles:true}));
          useSaved.disabled=true;useSaved.textContent='Sparat värde valt';
          detail.textContent=label+': sparat värde valt';
        });
        row.append(useSaved);output.append(row);
      }
      const warning=document.createElement('p');warning.textContent='Jämförelsen är endast för läsning. Inga ändringar har sparats. Kopiera dina val innan du laddar om.';output.append(warning);
    }catch(error){if(stillCurrent())output.textContent='Kunde inte hämta senaste versionen: '+(error?.message||String(error));}
    finally{if(stillCurrent())button.disabled=false;}
  }
  async function initLaguppstallningPage() {
    return DB.withReadSnapshot?DB.withReadSnapshot(()=>initLineupPageData()):initLineupPageData();
  }
  function updateLineupEditControls(){
    if(!byId('lineupEditButton'))return;
    const unavailable=window.__nskLineupLoading||window.__nskLineupSaving||window.__nskLineupLoadFailed||window.__nskLineupClosed||!sessionStorage.getItem('nsk2_pool_id');
    const editing=window.__nskLineupEditing===true;
    for(const field of document.querySelectorAll('#lineupSelectors select,#lineupCoach,#lineupStartTime,#lineupOpponent,#lineupPlan,#lineupPlayerCount,[data-random-goalie]')){
      const playerField=field.closest('#lineupSelectors')||field.id==='lineupPlayerCount';
      field.disabled=!!unavailable||!editing||!!(playerField&&window.__nskLineupStarted);
    }
    for(const button of document.querySelectorAll('#lineupCoachChoices button'))button.disabled=byId('lineupCoach')?.disabled===true;
    byId('lineupEditButton').disabled=!!unavailable||editing;
    byId('lineupSaveButton').disabled=!!unavailable||!editing;
    const match=byId('lineupMatch')?.value||'1',lag=sessionStorage.getItem('nsk2_lag_nr')||'1';
    setText('lineupEditStatus',window.__nskLineupLoading?'Hämtar laguppställning…':window.__nskLineupSaving?'Sparar Lag '+lag+' · Match '+match+'…':window.__nskLineupClosed?'Poolspelet är avslutat. Återöppna det i kalendern för att ändra.':window.__nskLineupLoadFailed?'Laguppställningen kunde inte läsas. Ladda om sidan.':window.__nskLineupStarted?'Lag '+lag+' · Match '+match+': spelarna är låsta efter matchstart. Matchinfo kan redigeras.':editing?'Redigerar Lag '+lag+' · Match '+match+'. Spara när du är klar.':'Lag '+lag+' · Match '+match+'. Tryck Redigera för att ändra.');
  }
  async function saveSelectedLineup(){
    if(window.__nskLineupSaving||window.__nskLineupLoading||window.__nskLineupClosed||!window.__nskLineupEditing)return;
    const snapshot=captureLineupSnapshot(),generation=window.__nskLineupLoadGeneration;
    window.__nskLineupSaving=true;updateLineupEditControls();
    setText('lineupMsg','Sparar laguppställning för Match '+snapshot.matchNo+'…');setText('appError','');
    lineupPendingSnapshot=snapshot;
    try{if(await flushLineupChanges()&&generation===window.__nskLineupLoadGeneration)window.__nskLineupEditing=false;}
    finally{window.__nskLineupSaving=false;updateLineupEditControls();}
  }
  async function initLineupPageData() {
    const teamButtonsBox = byId("laguppstallningTeamButtons");
    const matchSelect = byId("lineupMatch");
    const lineupBox = byId("lineupSelectors");
    const coachSelect = byId("lineupCoach");

    if (!teamButtonsBox || !matchSelect || !lineupBox || !coachSelect) return;

    byId('poolEquipmentReload')?.addEventListener('click',async()=>{try{const poolId=sessionStorage.getItem('nsk2_pool_id'),data=await DB.getPoolMaterial(poolId);renderPoolMaterial(data,poolId);coachSaveFailed=false;byId('poolEquipmentReload').hidden=true;setText('poolEquipmentMsg','Materialval hämtat.');}catch(error){setText('poolEquipmentMsg',error.message);}});
    byId('lineupCompareButton')?.addEventListener('click',compareConflictedLineup);
    byId('lineupEditButton')?.addEventListener('click',()=>{if(byId('lineupEditButton').disabled)return;window.__nskLineupEditing=true;setText('appError','');updateLineupEditControls();});
    byId("lineupSaveButton")?.addEventListener("click",saveSelectedLineup);
    try {
      const poolId = sessionStorage.getItem("nsk2_pool_id");
      let teams = 2;
      let matches = 4;
      let playersOnField = 3;

      if (poolId && typeof DB?.getPool === "function") {
        const [pool,matchPlan] = await Promise.all([
          DB.getPool(poolId),
          DB.listPoolMatchPlan ? DB.listPoolMatchPlan(poolId) : Promise.resolve(null)
        ]);
        teams = safeInt(pool?.teams || "2", 2);
        matches = safeInt(pool?.matches || "4", 4);
        flowMatchPlan=matchPlan;flowDefaultMatchCount=matches;
        setText("poolFlowContext",`${pool?.place||pool?.title||"Poolspel"} · ${pool?.pool_date||""}`);
        playersOnField = safeInt(pool?.players_on_field || "3", 3);
        window.__nskLineupClosed=pool?.active===false;
      }

      await Promise.all([
        typeof DB?.listPlayers === "function" ? getPlayersCached() : Promise.resolve([]),
        typeof DB?.listCoaches === "function" ? getCoachesCached() : Promise.resolve([]),
        typeof DB?.listPlayerCoachMap === "function" ? getPlayerCoachMapCached() : Promise.resolve([])
      ]);

      renderLaguppstallningTeamButtons(teams);
      renderLaguppstallningMatchOptions(matches);
      const rememberedMatch=sessionStorage.getItem('nsk2_lineup_match_'+poolId+'_'+(sessionStorage.getItem('nsk2_lag_nr')||'1'))||sessionStorage.getItem('nsk2_match_no')||'1';
      if(Number(rememberedMatch)>=1&&Number(rememberedMatch)<=matches)matchSelect.value=rememberedMatch;
      if(!syncFlowMatchChoices('lineup',rememberedMatch)){setText('lineupMsg','Inga matcher planerade för valt lag.');return;}
      renderPlayerCountOptions(playersOnField);

      const savedLag = sessionStorage.getItem("nsk2_lag_nr") || "1";
      setActiveLagButton(savedLag);
      const currentMatch = byId("lineupMatch")?.value || "1";
      setActiveMatchButton(currentMatch);

      updateVisiblePlayers();
      attachLineupHandlers();
      updateCoachEnabledState();
      await fillLaguppstallningFormFromSelection();
      if(window.__nskLineupClosed)setText("lineupMsg","Poolspelet är avslutat. Återöppna det i kalendern för att ändra.");

      if (!matchSelect.dataset.bound) {
        matchSelect.dataset.bound = "1";
        matchSelect.addEventListener("change", async () => {
          // A select change updates its value before the event fires. Restore
          // the loaded match while flushing so pending edits and save status
          // still belong to the match being left, not the requested match.
          // Share the navigation lock with the team/match buttons: dropdown
          // changes must not race a button-triggered save or data load.
          if(window.__nskLineupSwitching || matchSelect.dataset.switching==='1'){
            matchSelect.value=matchSelect.dataset.loadedMatch || '1';
            return;
          }
          const requestedMatch=matchSelect.value || "1";
          const previousMatch=matchSelect.dataset.loadedMatch || requestedMatch;
          if(requestedMatch===previousMatch)return;
          window.__nskLineupSwitching=true;
          matchSelect.dataset.switching='1';
          matchSelect.value=previousMatch;
          try{
            if(!await flushLineupChanges()){
              setActiveMatchButton(previousMatch);
              return;
            }
            matchSelect.value=requestedMatch;
            setActiveMatchButton(requestedMatch);
            await fillLaguppstallningFormFromSelection();
          }finally{
            delete matchSelect.dataset.switching;
            window.__nskLineupSwitching=false;
          }
        });
      }
    } catch (err) {
      setText("appError", err?.message || String(err));
    }
  }

  function renderShiftTeamButtons(teams) {
    const box = byId("shiftTeamButtons");
    if (!box) return;
    box.innerHTML = "";

    for (let i = 1; i <= teams; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "team-btn lag-team-btn";
      btn.textContent = `Lag ${i}`;
      btn.dataset.shiftLag = String(i);
      btn.addEventListener("click", async () => {
        if(shiftToggleSaving){
          setText("shiftMsg","Vänta tills bytet har sparats innan du byter lag.");
          return;
        }
        sessionStorage.setItem("nsk2_lag_nr", String(i));
        const saved=sessionStorage.getItem(`nsk2_team_match_${sessionStorage.getItem('nsk2_pool_id')}_${i}`)||'1';
        if(!syncFlowMatchChoices('shift',saved))return;
        setActiveShiftTeamButton(String(i));
        await renderShiftSchema(true);
      });
      box.appendChild(btn);
    }
  }

  function setActiveShiftTeamButton(lagNo) {
    document.querySelectorAll("[data-shift-lag]").forEach((btn) => {
      if (btn.dataset.shiftLag === String(lagNo)) btn.classList.add("active-team-btn");
      else btn.classList.remove("active-team-btn");
    });
  }

  function renderShiftMatchList(matches) {
    const box = byId("shiftMatchList");
    if (!box) return;
    box.innerHTML = "";

    for (const i of matchNumbers(matches)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "match-list-item";
      btn.dataset.shiftMatchCard = String(i);
      btn.innerHTML = `<div class="match-list-title">Match ${i}</div><div class="match-list-sub">Visa bytesschema</div>`;
      box.appendChild(btn);
    }
  }

  function renderShiftMatchOptions(matches) {
    const sel = byId("shiftMatch");
    if (!sel) return;
    sel.innerHTML = "";
    for (const i of matchNumbers(matches)) {
      const opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = `Match ${i}`;
      sel.appendChild(opt);
    }
  }

  function setActiveShiftMatchButton(matchNo) {
    document.querySelectorAll("[data-shift-match-card]").forEach((btn) => {
      const selected = btn.dataset.shiftMatchCard === String(matchNo);
      btn.classList.toggle("active-team-btn", selected);
      btn.setAttribute("aria-pressed", String(selected));
      const subtitle = btn.querySelector(".match-list-sub");
      if (subtitle) subtitle.textContent = selected ? "✓ Vald match" : "Visa bytesschema";
    });
  }

  let shiftToggleSaving = false;
  const shiftPending=new Set();
  let shiftUndo=null,shiftLastConfirmationVersion=0,shiftRepairing=false;
  let shiftRefreshBusy = false;
  let shiftLoadsInFlight = 0;
  let shiftViewGeneration = 0,shiftDoneVersion=0;
  let shiftStructure=null,shiftBackgroundRefresh=false;
  const shiftStructureOf=rows=>JSON.stringify(rows.map(r=>[r.id,r.shift_no,r.period_no,r.time_left,r.players_json]));

  const shiftUnconfirmed=new Map();
  const shiftContext=()=>({
    poolId:sessionStorage.getItem("nsk2_pool_id"),
    lagNo:sessionStorage.getItem("nsk2_lag_nr")||"1",
    matchNo:byId("shiftMatch")?.value||"1",
    token:window.Auth?.getToken?.(), team:window.Auth?.activeTeam?.()
  });
  const sameShiftContext=(a,b)=>a.poolId===b.poolId&&a.lagNo===b.lagNo&&a.matchNo===b.matchNo&&a.token===b.token&&a.team===b.team;
  const shiftRowKey=(context,shiftNo)=>JSON.stringify([context.poolId,context.lagNo,context.matchNo,shiftNo]);
  const pendingShiftChecks=context=>[...shiftUnconfirmed.values()].filter(op=>sameShiftContext(op,context));
  const readFreshShiftChecks=({poolId,lagNo,matchNo})=>DB.listShiftSchema(poolId,lagNo,matchNo,{fresh:true,timeoutMs:10000});
  function paintShiftCheck(el,done){
    el.classList.toggle("done",done);el.setAttribute("aria-pressed",String(done));el.textContent=done?"✓":"";
  }
  function showPendingShiftChecks(context){
    const checks=pendingShiftChecks(context);
    for(const op of checks){
      const el=document.querySelector(`[data-shift-toggle="${op.shiftNo}"]`);
      if(el?.dataset.shiftId===op.id){el.disabled=true;el.setAttribute("aria-busy","true");}
    }
    const undo=byId("shiftUndoButton");
    if(undo){undo.hidden=!shiftUndo;undo.disabled=shiftToggleSaving||checks.length>0;}
    if(checks.length)setText("shiftMsg","Kan inte bekräfta byte "+checks.map(op=>op.shiftNo).join(", ")+". Kontrollerar igen när anslutningen fungerar.");
  }
  function confirmShiftCheck(op){
    // A delayed confirmation must not replace the undo for a newer action.
    if(op.version>=shiftLastConfirmationVersion){
      shiftLastConfirmationVersion=op.version;
      shiftUndo=op.undo?null:op;
    }
    setText("appError","");
    setText("shiftMsg",op.done?"Byte "+op.shiftNo+" markerat som genomfört.":"Byte "+op.shiftNo+" urbockat. Markeringen är borttagen.");
  }
  function reconcileShiftChecks(context,rows){
    for(const op of pendingShiftChecks(context)){
      const row=rows.find(r=>String(r.id)===op.id&&String(r.shift_no)===op.shiftNo);
      shiftUnconfirmed.delete(op.key);
      const el=document.querySelector(`[data-shift-toggle="${op.shiftNo}"]`);
      if(el?.dataset.shiftId===op.id){
        if(row)paintShiftCheck(el,row.done);
        el.disabled=!row;
        el.removeAttribute("aria-busy");
      }
      if(row?.done===op.done)confirmShiftCheck(op);
      else {
        if(op.undo&&shiftUndo===op.undo&&(!row||row.done!==op.undo.done))shiftUndo=null;
        setText("shiftMsg",row?"Byte "+op.shiftNo+" har inte den begärda markeringen. Aktuell status visas.":"Byte "+op.shiftNo+" kunde inte bekräftas eftersom schemat ändrades.");
      }
    }
    showPendingShiftChecks(context);
  }

  async function toggleShiftDone(shiftNo,undo=null) {
    const context=shiftContext(),{poolId,lagNo,matchNo}=context;
    const el=document.querySelector(`[data-shift-toggle="${shiftNo}"]`);
    const id=el?.dataset.shiftId, key=shiftRowKey(context,shiftNo);
    if(!el||el.disabled||!poolId||!id||shiftLoadsInFlight||shiftRepairing||(shiftToggleSaving&&!shiftPending.size)||shiftPending.has(key)||
        pendingShiftChecks(context).some(op=>op.key===key)||undo&&undo.id!==id)return;
    const generation=shiftViewGeneration;
    const selectedNow=()=>generation===shiftViewGeneration&&sameShiftContext(context,shiftContext());
    const op={...context,id,key,shiftNo,undo,done:undo?!undo.done:!el.classList.contains("done"),version:++shiftDoneVersion};
    shiftPending.add(key);shiftToggleSaving=true;
    el.disabled=true;el.setAttribute("aria-busy","true");
    const undoButton=byId("shiftUndoButton");
    if(undoButton)undoButton.disabled=true;
    setText("appError","");setText("shiftMsg","Sparar byte "+shiftNo+"…");

    try {
      await DB.setShiftDone(poolId,lagNo,matchNo,shiftNo,op.done,id,{timeoutMs:15000});
      if(selectedNow()){
        paintShiftCheck(el,op.done);
        confirmShiftCheck(op);
      }
    } catch (err) {
      if(!selectedNow())return;
      const status=Number(err?.status);
      if(!status||status===408||status>=500||status>=200&&status<300){
        // The server might already have applied this write. Read back; never replay.
        shiftUnconfirmed.set(key,op);
      }else{
        setText("shiftMsg","Bytet kunde inte sparas. Försök igen.");
        setText("appError",err?.message||String(err));
      }
    } finally {
      shiftPending.delete(key);shiftToggleSaving=shiftPending.size>0;
      if(selectedNow()){
        el.disabled=false;el.removeAttribute("aria-busy");
        showPendingShiftChecks(context);
        if(pendingShiftChecks(context).length)void refreshShiftDoneMarks();
      }
    }
  }

  // Synkronisera enbart avbockningarna. Bygg inte om tabellen under match.
  async function refreshShiftDoneMarks() {
    if (document.hidden || window.NSKShellActive===false || shiftRefreshBusy || shiftLoadsInFlight > 0 || shiftToggleSaving || !byId("shiftTableWrap")) return;
    const context=shiftContext();
    if(!context.poolId)return;
    const generation=shiftViewGeneration,doneVersion=shiftDoneVersion;
    shiftRefreshBusy=true;
    try {
      const rows=await readFreshShiftChecks(context);
      if(shiftToggleSaving||doneVersion!==shiftDoneVersion||generation!==shiftViewGeneration||!sameShiftContext(context,shiftContext()))return;
      reconcileShiftChecks(context,rows);
      const checks = [...document.querySelectorAll("#shiftTableWrap [data-shift-toggle]")];
      if(checks.length!==rows.length||shiftStructure!==null&&shiftStructureOf(rows)!==shiftStructure){
        setText('dataFreshness','Hämtar uppdaterat bytesschema…');shiftBackgroundRefresh=true;
        try{await renderShiftSchema();}finally{shiftBackgroundRefresh=false;}return;
      }
      setText('dataFreshness','Uppdaterat '+new Date().toLocaleTimeString('sv-SE',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit'}));
      const byNumber=new Map(rows.map(row=>[String(row.shift_no),row]));
      for(const check of checks){
        const row=byNumber.get(check.dataset.shiftToggle);
        if(row&&String(row.id)===check.dataset.shiftId)paintShiftCheck(check,row.done);
      }
    } catch (err) {
      setText('dataFreshness','Kan vara inaktuellt · Uppdateringen misslyckades');
      console.warn("Kunde inte synkronisera bytesschema", err);
    } finally {
      shiftRefreshBusy = false;
    }
  }

  if (!window.__nskShiftSyncBound) {
    window.__nskShiftSyncBound = true;
    window.addEventListener("focus", refreshShiftDoneMarks);
    window.addEventListener("online", refreshShiftDoneMarks);
    document.addEventListener("visibilitychange", refreshShiftDoneMarks);
    window.setInterval(refreshShiftDoneMarks, 5000);
  }

  function wireShiftSwap(poolId, lagNo, pool, playerMap) {
    const button=byId('shiftSwapButton'),panel=byId('shiftSwapPanel');
    if(!button||!panel)return;
    const context=poolId+':'+lagNo;
    if(button.dataset.context!==context){
      panel.hidden=true; button.hidden=true; button.setAttribute('aria-expanded','false'); button.dataset.context=context;
    }
    if(!(pool?.active&&DB.poolShiftSwap&&window.Auth?.can?.('lineup'))){button.hidden=true;panel.hidden=true;return;}
    const current=()=>button.isConnected&&button.dataset.context===context&&
      poolId===sessionStorage.getItem('nsk2_pool_id')&&lagNo===(sessionStorage.getItem('nsk2_lag_nr')||'1');
    const renderToken={};button.shiftSwapRenderToken=renderToken;
    void DB.hasPoolShiftSwap?.().then(enabled=>{
      if(current()&&button.shiftSwapRenderToken===renderToken){button.hidden=!enabled;if(!enabled)panel.hidden=true;}
    });
    button.onclick=async()=>{
      if(!panel.hidden){byId('shiftSwapCancel').click();return;}
      const first=byId('shiftSwapFirst'), second=byId('shiftSwapSecond'),
        choices=byId('shiftSwapMatches'), preview=byId('shiftSwapPreview'), save=byId('shiftSwapSave'),
        cancel=byId('shiftSwapCancel'), totals=byId('shiftSwapTotals');
      const status=text=>setText('shiftSwapStatus',text);
      let inspection=null, draft=null, busy=false;
      const active=()=>current()&&!panel.hidden;
      const reset=()=>{draft=null;save.disabled=true;totals.hidden=true;totals.replaceChildren();};
      const controls=()=>{
        first.disabled=second.disabled=busy||!inspection;
        for(const box of choices.querySelectorAll('input'))box.disabled=busy||box.dataset.locked==='1';
        preview.disabled=busy||!inspection||!choices.querySelector('input:not([data-locked="1"])');
        cancel.disabled=busy; save.disabled=busy||!draft;
      };
      panel.hidden=false;button.setAttribute('aria-expanded','true');
      first.replaceChildren();second.replaceChildren();choices.replaceChildren();reset();
      busy=true;controls();status('Kontrollerar vilka matcher som går att ändra…');
      cancel.onclick=()=>{if(busy)return;panel.hidden=true;button.setAttribute('aria-expanded','false');button.focus();};
      const selected=()=>({revision:inspection.revision,players:[Number(first.value),Number(second.value)],matches:[...choices.querySelectorAll('input:checked')].map(x=>Number(x.value))});
      for(const field of [first,second,choices])field.onchange=()=>{reset();status('');};
      const name=id=>playerMap[String(id)]||'Spelare '+id;
      preview.onclick=async()=>{
        if(!active()||busy||!inspection)return;
        const change=selected();reset();
        if(!change.players.every(Boolean)||change.players[0]===change.players[1]||!change.matches.length){
          status('Välj två olika utespelare och minst en match.');return;
        }
        busy=true;controls();status('Räknar planerad speltid…');
        try {
          const result=await DB.poolShiftSwap(poolId,lagNo,{mode:'preview',...change});
          if(!active())return;
          for(const [id,seconds] of result.seconds) {
            const item=document.createElement('li');
            item.textContent=name(id)+': '+Math.floor(seconds/60)+' min '+String(seconds%60).padStart(2,'0')+' s';
            totals.append(item);
          }
          totals.hidden=false;
          if(!result.changes)status('De två spelarna har samma byten i de valda matcherna.');
          else if(result.equal){draft=change;status('Alla får lika lång planerad speltid. Du kan spara bytet.');}
          else if(result.compensation?.length)status('Speltiden blir ojämn. Markera även '+result.compensation.map(n=>'match '+n).join(' och ')+' för att jämna ut den.');
          else status('Speltiden blir ojämn med de här valen. Inget har sparats.');
        }catch(error){if(active())status(error.message);}
        finally{busy=false;if(active())controls();}
      };
      save.onclick=async()=>{
        if(!active()||busy||!draft)return;
        const change=draft;busy=true;reset();controls();status('Sparar valda matcher…');
        try {
          await DB.poolShiftSwap(poolId,lagNo,{mode:'save',...change});
          if(!active())return;
          busy=false;controls();cancel.click();await renderShiftSchema(true);
          if(current())setText('shiftMsg','Bytet är sparat för '+change.matches.map(n=>'match '+n).join(' och ')+'.');
        }catch(error){if(active())status(error.message);}
        finally{busy=false;if(active())controls();}
      };
      try {
        inspection=await DB.poolShiftSwap(poolId,lagNo,{mode:'inspect'});
        if(!active())return;
        for(const select of [first,second]){
          select.append(new Option('Välj spelare',''));
          for(const id of inspection.players)select.append(new Option(name(id),String(id)));
        }
        for(const match of inspection.matches){
          const label=document.createElement('label'), box=document.createElement('input');
          label.className='shift-swap-match';box.type='checkbox';box.value=match.no;
          if(match.lock)box.dataset.locked='1';
          label.append(box,document.createTextNode('Match '+match.no+(match.lock?' · '+match.lock:'')));
          choices.append(label);
        }
        status(inspection.matches.some(m=>!m.lock)?'':'Ingen kommande match går att ändra.');
      }catch(error){if(active())status(error.message);}
      finally{busy=false;if(active())controls();}
    };
  }

  async function initBytesschemaPage() {
    return DB.withReadSnapshot?DB.withReadSnapshot(()=>initShiftPageData()):initShiftPageData();
  }
  async function initShiftPageData() {
    const teamBox = byId("shiftTeamButtons");
    const matchSelect = byId("shiftMatch");
    if (!teamBox || !matchSelect) return;

    try {
      const poolId = sessionStorage.getItem("nsk2_pool_id");
      if (!poolId) {
        setText("shiftMsg", "Välj först ett poolspel från startsidan.");
        return;
      }

      const pool = await DB.getPool(poolId);
      const teams = safeInt(pool?.teams || "2", 2);
      const matches = safeInt(pool?.matches || "4", 4);

      flowMatchPlan=DB.listPoolMatchPlan?await DB.listPoolMatchPlan(poolId):null;flowDefaultMatchCount=matches;
      renderShiftTeamButtons(teams);
      renderShiftMatchOptions(matches);
      renderShiftMatchList(matches);
      const savedMatch = sessionStorage.getItem("nsk2_match_no") || "1";
      if(!syncFlowMatchChoices('shift',savedMatch)){setText('shiftMsg','Inga matcher planerade för valt lag.');return;}

      const lagNo = sessionStorage.getItem("nsk2_lag_nr") || "1";
      setActiveShiftTeamButton(lagNo);
      setActiveShiftMatchButton(matchSelect.value || "1");

      if (!matchSelect.dataset.bound) {
        matchSelect.dataset.bound = "1";
        matchSelect.addEventListener("change", async () => {
          if(shiftToggleSaving){
            const previous=sessionStorage.getItem("nsk2_match_no") || "1";
            matchSelect.value=previous;
            setActiveShiftMatchButton(previous);
            setText("shiftMsg","Vänta tills bytet har sparats innan du byter match.");
            return;
          }
          sessionStorage.setItem("nsk2_match_no", matchSelect.value || "1");
          setActiveShiftMatchButton(matchSelect.value || "1");
          await renderShiftSchema(true);
        });
      }

      if(byId('shiftUndoButton'))byId('shiftUndoButton').onclick=async()=>{
        const last=shiftUndo,context=shiftContext(),button=byId('shiftUndoButton');
        if(!last||button.disabled||shiftToggleSaving||shiftLoadsInFlight||shiftRepairing||
            !sameShiftContext(last,context)||pendingShiftChecks(context).length)return;
        const generation=shiftViewGeneration;
        const current=()=>sameShiftContext(context,shiftContext())&&generation===shiftViewGeneration&&shiftUndo===last;
        // Hold navigation and other undo attempts until the preflight read completes.
        shiftToggleSaving=true;button.disabled=true;shiftDoneVersion++;
        setText("shiftMsg","Kontrollerar byte "+last.shiftNo+" innan det ångras…");
        let verified=false;
        try{
          const rows=await readFreshShiftChecks(context);
          if(!current())return;
          const row=rows.find(r=>String(r.id)===last.id&&String(r.shift_no)===last.shiftNo);
          if(row?.done!==last.done){
            shiftUndo=null;
            setText("shiftMsg","Markeringen har ändrats. Ingen ändring gjordes.");
            return;
          }
          verified=true;
        }catch{
          if(current())setText("shiftMsg","Kunde inte kontrollera bytet. Ingen ändring gjordes.");
        }finally{
          shiftToggleSaving=shiftPending.size>0;showPendingShiftChecks(shiftContext());
        }
        if(verified&&current())await toggleShiftDone(last.shiftNo,last);
      };
      await renderShiftSchema();
    } catch (err) {
      setText("appError", err?.message || String(err));
    }
  }

  async function renderShiftSchema(preferBundled = false) {
    shiftLoadsInFlight++;
    const render=()=>renderShiftSchemaData(preferBundled);
    try {
      return await (DB.withReadSnapshot?DB.withReadSnapshot(render):render());
    } finally {
      shiftLoadsInFlight--;
    }
  }
  async function readShiftView(poolId, lagNo, matchNo, preferBundled) {
    if(preferBundled&&DB.getMatchViewSnapshot)return DB.getMatchViewSnapshot(poolId,lagNo,matchNo);
    const [pool,configs,shifts]=await Promise.all([
      DB.getPool(poolId), DB.listPoolTeamMatchConfigs(poolId), DB.listShiftSchema(poolId,lagNo,matchNo)
    ]);
    const config=configs.find(r=>String(r.lag_no)===String(lagNo)&&String(r.match_no)===String(matchNo))||null;
    return {pool,config,shifts,configs};
  }
  async function renderShiftSchemaData(preferBundled = false) {
    const generation=++shiftViewGeneration;
    if(!shiftBackgroundRefresh)setText("shiftMsg","");
    shiftUndo=null;if(byId('shiftUndoButton'))byId('shiftUndoButton').hidden=true;
    const isCurrent=()=>generation===shiftViewGeneration;
    const poolId = sessionStorage.getItem("nsk2_pool_id");
    const lagNo = sessionStorage.getItem("nsk2_lag_nr") || "1";
    const matchNo = byId("shiftMatch")?.value || "1";
    sessionStorage.setItem("nsk2_match_no", matchNo);
    sessionStorage.setItem(`nsk2_team_match_${poolId}_${lagNo}`,matchNo);
    if (!poolId) return;

    const matchLink=byId('openMatchView');if(matchLink){matchLink.setAttribute('aria-disabled','true');matchLink.onclick=event=>{event.preventDefault();setText('shiftMsg','Vänta tills matchens byten har laddats.');};}
    const wrap = byId('shiftTableWrap');
    wrap?.setAttribute('aria-busy','true');
    if(wrap&&!shiftBackgroundRefresh)wrap.innerHTML='<p role="status">Hämtar byten…</p>';
    setText('appError','');
    setActiveShiftMatchButton(matchNo);
    setText('bytesschemaTitle', `Match ${matchNo} • Lag ${lagNo}`);
    setText('shiftHeaderMain', `Match ${matchNo} • Lag ${lagNo}`);
    if(!shiftBackgroundRefresh)setText('activeMatchContext',`Lag ${lagNo} · Match ${matchNo} · Hämtar starttid…`);
    if(!shiftBackgroundRefresh){
    for (const field of ['shiftStart','shiftDate','shiftOpponent','shiftPlan','shiftGoalieName','shiftCoachNames','shiftEquipmentName']) setText(field,'—');
    setText('matchReadiness','Hämtar matchens uppgifter…');
    }
    const shiftViewLoad=readShiftView(poolId,lagNo,matchNo,preferBundled);
    const coachLoad=getCoachNamesForLag(poolId,lagNo,matchNo,async()=>(await shiftViewLoad).configs).then(data=>({data}),error=>({error}));
    const materialLoad=DB.getPoolMaterial?DB.getPoolMaterial(poolId).then(data=>({data}),error=>({error})):Promise.resolve({data:{name:'—'}});
    let loaded;
    try{loaded=await Promise.all([shiftViewLoad,getPlayersCached()]);}
    catch(error){if(isCurrent()){setText('activeMatchContext',`Lag ${lagNo} · Match ${matchNo} · Matchinfo kunde inte hämtas`);wrap?.setAttribute('aria-busy','false');if(wrap)wrap.innerHTML='<p>Bytena kunde inte hämtas.</p><button type="button" id="retryShiftLoad">Försök igen</button>';byId('retryShiftLoad')?.addEventListener('click',()=>void renderShiftSchema());setText('appError',error.message==='Failed to fetch'?'Anslutningen till servern misslyckades. Försök igen.':error.message);}return;}
    if(!isCurrent())return;
    const [{pool,config:row,shifts:rows},players]=loaded;
    shiftStructure=shiftStructureOf(rows);
    const outfield=(row?.players_on_field||[]).filter(id=>String(id)!==String(row?.goalie_player_id));
    const expected=new Set(outfield.map(String));
    const valid=!!row?.goalie_player_id&&expected.size===Number(row.player_count)&&rows.length>0&&rows.every(r=>r.players_json.length===Number(pool?.players_on_field)&&r.players_json.every(id=>expected.has(String(id))))&&!pool?.pending_matches?.some(r=>Number(r.lag_no)===Number(lagNo)&&Number(r.match_no)===Number(matchNo));
    const seconds=Number(pool?.period_time)*60,interval=Number(pool?.sub_time),periods=Number(pool?.periods);
    const expectedCount=seconds>0&&interval>0&&periods>0?Math.ceil(seconds/interval)*periods:null;
    const perPeriod=seconds>0&&interval>0?Math.ceil(seconds/interval):0;
    const outdated=rows.length>0&&expectedCount!==null&&(rows.length!==expectedCount||rows.some((r,i)=>{
      const left=seconds-(i%perPeriod)*interval;
      const time=`${String(Math.floor(left/60)).padStart(2,'0')}:${String(left%60).padStart(2,'0')}`;
      return Number(r.shift_no)!==i+1||Number(r.period_no)!==Math.floor(i/perPeriod)+1||String(r.time_left||'').trim()!==time;
    }));
    const readiness=pool?.active===false?'Avslutat poolspel · Läs- och utskriftsvy':!row?.goalie_player_id?'Laguppställningen saknar målvakt. Öppna Laguppställning för denna match.':expected.size!==Number(row.player_count)?'Laguppställningen saknar spelarval. Öppna Laguppställning för denna match.':outdated?'Bytesschemat behöver räknas om enligt aktuell bytestid.':valid?'Matchen är förberedd · Målvakt, spelare och bytesschema finns.':'Kontrollera matchens spelarval och bytesschema. De sparade uppgifterna stämmer inte överens.';
    setText('matchReadiness',readiness);
    const playerMap=Object.fromEntries(players.map(p=>[String(p.id),p.full_name]));
    if(byId('shiftSwapButton'))wireShiftSwap(poolId,lagNo,pool,playerMap);
    setText('poolFlowContext',`${pool?.place||pool?.title||'Poolspel'} · ${pool?.pool_date||''} · Lag ${lagNo} · Match ${matchNo}`);
    materialLoad.then(result=>{if(!isCurrent())return;setText('shiftEquipmentName',result.error?'Kunde inte hämtas':result.data.name||'—');});
    wrap?.setAttribute('aria-busy','false');
    setText('dataFreshness','Uppdaterat '+new Date().toLocaleTimeString('sv-SE',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit'}));
    const title = `Match ${matchNo} • Lag ${lagNo}`;
    setText("bytesschemaTitle", title);
    setText("shiftHeaderMain", title);
    setText("shiftStart", row?.start_time || "—");
    setText('activeMatchContext',`Lag ${lagNo} · Match ${matchNo} · ${row?.start_time?String(row.start_time).slice(0,5):'Ingen starttid'}`);
    setText("shiftDate", pool?.pool_date || "—");
    setText("shiftOpponent", row?.opponent || "—");
    setText("shiftPlan", row?.plan || "—");

    const goalieName = row?.goalie_player_id ? shortName(playerMap[String(row.goalie_player_id)] || "—") : "—";
    setText("shiftGoalieName", goalieName);

    coachLoad.then(result=>{if(isCurrent())setText("shiftCoachNames",result.error?"Kunde inte hämtas":result.data);});
    setActiveShiftTeamButton(lagNo);
    setActiveShiftMatchButton(matchNo);
    const openMatch=byId('openMatchView');
    if(openMatch){openMatch.textContent=pool?.active===false?'Visa matchvy':rows.some(r=>r.done)?'Återgå till matchvy':'Starta match '+matchNo;openMatch.setAttribute('aria-disabled',String(!rows.length));openMatch.onclick=async event=>{event.preventDefault();if(shiftToggleSaving||pendingShiftChecks(shiftContext()).length)return;try{if(!rows.length)throw Error('Spara laguppställning och skapa bytesschema först.');if(pool?.active!==false&&!rows.some(r=>r.done)&&DB.assertMatchReady){
      await DB.assertMatchReady(poolId,lagNo,matchNo);
      if(Number(matchNo)>1&&Number(matchNo)<=4&&window.Auth?.can?.('shifts')&&DB.markPoolMatchStarted&&await DB.hasPoolShiftSwap?.()){
        try{await DB.markPoolMatchStarted(poolId,lagNo,matchNo);}
        catch(error){if(error.status!==404&&error.status!==405)throw error;}
      }
    }(window.NSKNavigate||((url)=>{location.href=url;}))('../matchvy/');}catch(error){setText('shiftMsg',error.message);}};}
    if(!wrap)return;
    if (!rows.length) {
      // Saknat schema: återskapa bara den valda matchen, aldrig andra matcher.
      const source = row;
      const lineup = source?.id ? await DB.getLineup(source.id) : [];
      if(!isCurrent())return;
      const hasPlayers = pool?.active!==false&&lineup.some(x => x.person_type === "player");
      wrap.innerHTML = hasPlayers
        ? `<div class="small" style="margin-bottom:12px">Bytesschemat saknas för Match ${esc(matchNo)}, Lag ${esc(lagNo)}, men laguppställningen finns kvar.</div><button type="button" class="row-btn nsk-action nsk-action--neutral" id="restoreMissingShift">Återskapa bytesschema för Match ${esc(matchNo)}</button>`
        : '<div class="small">Inget bytesschema ännu. Spara laguppställning först.</div>';
      const restore = byId("restoreMissingShift");
      if (restore) restore.addEventListener("click", async () => {
        if (!window.confirm(`Återskapa endast Match ${matchNo}, Lag ${lagNo} enligt aktuella poolspelsinställningar?`)) return;
        restore.disabled = true;
        try {
          // Kontrollera igen före skrivning för att undvika att ersätta schema som just skapats på annan enhet.
          const existing = await DB.listShiftSchema(poolId, lagNo, matchNo);
          if (existing.length) throw new Error("Schemat finns redan. Uppdatera sidan i stället.");
          const result = await regenerateShiftSchemaFor(poolId, lagNo, matchNo);
          if (!result.length) throw new Error("Kunde inte skapa schema från laguppställningen.");
          setText("appError", "");
          await renderShiftSchema();
        } catch (err) {
          setText("appError", err?.message || String(err));
          restore.disabled = false;
        }
      });
      return;
    }

    // Alla matcher: upptäck även scheman med rätt antal rader men fel periodtid.
    let repairHtml = "";
    if (pool?.active!==false) {
      const seconds = Number(pool.period_time) * 60;
      const interval = Number(pool.sub_time);
      const periods = Number(pool.periods);
      if (seconds > 0 && interval > 0 && periods > 0) {
        const expected = Math.ceil(seconds / interval) * periods;
        const expectedStart = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
        const actualStart = String(rows[0]?.time_left || "").trim();
        if (outdated) {
          repairHtml = `<div class="small" style="margin-bottom:12px">Match ${esc(matchNo)} har ett bytesschema som inte stämmer med poolspelsinställningarna. Sparat: ${rows.length} byten, start ${esc(actualStart || "—")}. Aktuellt: ${expected} byten, start ${expectedStart}. Aktuell bytestid: ${esc(interval)} sekunder. Omräkning ändrar schemat, inte vilka byten som är markerade som genomförda.</div>`;
          if (rows.some(r => r.done)) repairHtml += `<div class="small" style="margin-bottom:8px">Hela schemat räknas om. Bockarna behålls på samma bytesnummer.</div>`;
          repairHtml += `<button type="button" class="row-btn nsk-action nsk-action--neutral" id="repairOutdatedShifts" style="margin-bottom:12px">Räkna om Match ${esc(matchNo)} enligt aktuella inställningar</button>`;
        }
      }
    }

    wrap.innerHTML = repairHtml + `
      <table class="shift-table">
        <thead>
          <tr>
            <th></th>
            <th>#</th>
            <th>Tid kvar</th>
            <th>På plan</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, i) => {
            const shiftNo = Number(r.shift_no)||i+1;
            const names = (Array.isArray(r.players_json) ? r.players_json : [])
              .map((id) => esc(shortName(playerMap[String(id)] || "—")))
              .join("<br>");
            const done = r.done ? "done" : "";
            return `
              <tr>
                <td class="check-cell"><button type="button" class="shift-check ${done}" data-shift-id="${r.id}" data-shift-toggle="${shiftNo}" aria-label="Byte ${shiftNo} genomfört" aria-pressed="${!!r.done}" ${pool?.active===false?'disabled':''}>${r.done?'✓':''}</button></td>
                <td>${shiftNo}</td>
                <td>${esc(r.time_left)}</td>
                <td class="shift-players">${names || "—"}</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    `;

    if(pool?.active===false){for(const control of wrap.querySelectorAll("button"))control.disabled=true;setText("shiftMsg","Poolspelet är avslutat. Återöppna det i kalendern för att ändra.");}
    showPendingShiftChecks(shiftContext());
    const repairButton = byId("repairOutdatedShifts");
    if (repairButton) repairButton.addEventListener("click", async () => {
      if(shiftRepairing||shiftToggleSaving||pendingShiftChecks(shiftContext()).length)return;
      shiftRepairing=true;repairButton.disabled = true;
      repairButton.textContent='Slutför omräkningen…';
      setText('shiftMsg','Räknar om alla bytestider för Match '+matchNo+'…');
      try {
        // Resume a pending plan even after every completed mark has been cleared.
        // Replacing the schedule would be refused while that plan still exists.
        await DB.retimeShiftSchema(poolId,Number(lagNo),Number(matchNo));
        setText('appError','');
        await renderShiftSchema();
        if(!byId('repairOutdatedShifts'))setText('shiftMsg','Bytestiderna för Match '+matchNo+' är uppdaterade.');
      } catch (err) {
        setText('appError','Omräkningen är inte klar. '+(err?.message||String(err)));
        setText('shiftMsg','Tryck Slutför omräkning för att fortsätta.');
        repairButton.disabled=false;repairButton.textContent='Slutför omräkning för Match '+matchNo;
      }finally{shiftRepairing=false;}
    });
  }

  async function getCoachNamesForLag(poolId, lagNo, matchNo = "1", readConfigs = null) {
    const [coaches, selection] = await Promise.all([
      getCoachesCached(),
      typeof DB.getCoachSelection==='function'?DB.getCoachSelection(poolId,lagNo,matchNo):Promise.resolve(null)
    ]);
    const coachMap = {};
    coaches.forEach(c=>{coachMap[String(c.id)]=c.full_name;});
    if(selection?.saved)return selection.coach_ids.map(id=>coachMap[String(id)]||'').filter(Boolean).join(', ')||'—';
    const rows = (readConfigs ? await readConfigs() : null) || await DB.listPoolTeamMatchConfigs(poolId);
    const firstRow = rows.find(r=>String(r.lag_no)===String(lagNo)&&String(r.match_no)===String(matchNo)) ||
      rows.find(r=>String(r.lag_no)===String(lagNo));
    if(!firstRow?.id)return "—";
    const lineup = await DB.getLineup(firstRow.id);
    const names = lineup
      .filter((x) => x.person_type === "coach")
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      .map((x) => shortName(coachMap[String(x.person_id)] || ""))
      .filter(Boolean);

    return names.length ? names.join(", ") : "—";
  }

  async function initLagPage() {
    const box = byId("teamButtons");
    if (!box) return;

    const poolId = sessionStorage.getItem("nsk2_pool_id");
    if (!poolId) {
      box.innerHTML = '<div class="small">Välj först ett poolspel från startsidan.</div>';
      return;
    }

    try {
      const coachLoad=getCoachesCached();coachLoad.catch(()=>{});
      const pool = await DB.getPool(poolId);
      const teams = safeInt(pool?.teams || "2", 2);

      box.innerHTML = "";

      for (let lagNo = 1; lagNo <= teams; lagNo++) {


        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "team-btn lag-overview-btn";
        btn.dataset.activeLag = String(lagNo);
        btn.dataset.activePool = String(poolId);
        btn.innerHTML = `
          <div class="lag-overview-title">Lag ${lagNo}</div>
          <div class="lag-overview-coaches">Tränare: Hämtar…</div>
        `;
        box.appendChild(btn);
        getCoachNamesForLag(poolId,lagNo).then(names=>{
          if(btn.isConnected&&sessionStorage.getItem("nsk2_pool_id")===poolId)btn.querySelector('.lag-overview-coaches').textContent='Tränare: '+names;
        }).catch(error=>{
          if(btn.isConnected&&sessionStorage.getItem("nsk2_pool_id")===poolId){btn.querySelector('.lag-overview-coaches').textContent='Tränare kunde inte hämtas';setText("appError",error?.message||String(error));}
        });
      }

      setText("activeTeam", `${pool.place || "Poolspel"} • ${pool.pool_date || ""}`);
    } catch (err) {
      setText("appError", err?.message || String(err));
    }
  }

  // Matchvy: hämta data en gång. Knapptryckningar ritar sedan om lokalt.
  let matchvyCache = null;
  async function readPoolCloseReview(poolId) {
    const [planned,saved]=await Promise.all([
      typeof DB.listPoolMatchPlan==='function'?DB.listPoolMatchPlan(poolId):Promise.resolve([]),
      typeof DB.listPoolTeamMatchConfigs==='function'?DB.listPoolTeamMatchConfigs(poolId):Promise.resolve([])
    ]);
    if(!Array.isArray(planned)||!Array.isArray(saved))throw Error('Matchlistan kunde inte kontrolleras. Poolspelet är inte avslutat.');
    const matches=new Map();
    const add=(rows,configured)=>{
      for(const row of rows){
        const lag=Number(row.lag_no),match=Number(row.match_no);
        if(!Number.isSafeInteger(lag)||lag<1||!Number.isSafeInteger(match)||match<1)
          throw Error('En match i listan kunde inte kontrolleras. Poolspelet är inte avslutat.');
        const key=lag+':'+match,previous=matches.get(key),confirmed=Boolean(configured||row.id||previous?.configured);
        const opponent=String(row.opponent||previous?.opponent||'').replace(/\s+/g,' ').trim().slice(0,55);
        matches.set(key,{lag,match,opponent,configured:confirmed});
      }
    };
    add(planned,false);add(saved,true);
    const states=await Promise.all([...matches.values()].sort((a,b)=>a.lag-b.lag||a.match-b.match).map(async item=>{
      const rows=await DB.listShiftSchema(poolId,item.lag,item.match,{fresh:true,timeoutMs:10000});
      if(!Array.isArray(rows))throw Error('De sparade bytena kunde inte kontrolleras. Poolspelet är inte avslutat.');
      const done=rows.filter(row=>row.done===true).length;
      return {...item,done,total:rows.length};
    }));
    const counts=[],excluded=[];
    for(const row of states){
      const label=`Lag ${row.lag}, match ${row.match}${row.opponent?' · '+row.opponent:''}`;
      if(row.configured&&row.done){
        counts.push(label+(row.done===row.total?' · avslutad':` · påbörjad, ${row.done} av ${row.total} byten sparade`));
      }else{
        excluded.push(label+(!row.configured?' · saknar sparad matchuppställning':row.total?' · inga genomförda byten sparade':' · inget bytesschema sparat'));
      }
    }
    const message=[
      'Avsluta hela poolspelet för alla egna lag?',
      'Räknas i statistiken ('+counts.length+'):\n'+(counts.join('\n')||'Inga matcher.'),
      'Räknas inte i statistiken ('+excluded.length+'):\n'+(excluded.join('\n')||'Inga matcher.'),
      ...(excluded.length?['Om en match spelades men saknar markerade byten, gå tillbaka och kontrollera den innan du avslutar.']:[]),
      'Uppställningar och byten sparas.'
    ].join('\n\n');
    return {message,signature:JSON.stringify(states)};
  }
  async function confirmPoolCloseReview(poolId) {
    const token=window.Auth?.getToken?.(),team=window.Auth?.activeTeam?.();
    const sameSession=()=>token===window.Auth?.getToken?.()&&team===window.Auth?.activeTeam?.();
    const review=await readPoolCloseReview(poolId);
    if(!sameSession())throw Error('Inloggningen eller laget har ändrats. Poolspelet är inte avslutat.');
    if(!confirm(review.message))return false;
    const updated=await readPoolCloseReview(poolId);
    if(!sameSession()||review.signature!==updated.signature)
      throw Error('Matchläget har ändrats. Poolspelet är inte avslutat. Öppna avslutet igen för att läsa den nya sammanställningen.');
    return true;
  }

  let matchvySaving = false;
  let matchvyRefreshing = false;
  let matchvyWriteVersion = 0;
  let matchvyUnconfirmed = null;
  let matchvyPoolClose = null;
  let matchvySwitching = false;
  let matchvyFinishing = false;

  async function readCoachMatchSnapshot(poolId, lagNo, matchNo) {
    if(DB.getMatchViewSnapshot)return DB.getMatchViewSnapshot(poolId,lagNo,matchNo,{timeoutMs:10000});
    const [shifts,config,pool]=await Promise.all([
      DB.listShiftSchema(poolId,lagNo,matchNo),DB.getPoolTeamMatchConfig(poolId,lagNo,matchNo),DB.getPool?DB.getPool(poolId):null
    ]);
    return {shifts,config,pool};
  }

  function setMatchSyncState(data, state) {
    const status=byId('matchConnectionStatus');
    if(!status)return;
    const message=state==='synced'?'Synkad':data.rows.length
      ? 'Ingen kontakt. Visar senast bekräftade byte.'
      : 'Ingen kontakt. Kan inte hämta matchläget.';
    if(status.dataset.state!==state)status.dataset.state=state;
    if(status.textContent!==message)status.textContent=message;
  }

  function applyCoachMatchSnapshot(data, {shifts,config,pool}) {
    data.rows=shifts;
    data.closed=pool?.active===false;
    if(config)data.row=config;
    if(matchvyUnconfirmed?.data===data){
      const target=matchvyUnconfirmed;
      const row=shifts.find(r=>Number(r.shift_no)===Number(target.shiftNo)&&
        (target.id==null||String(r.id)===String(target.id)));
      matchvyUnconfirmed=null;
      setText('appError','');
      setText('matchSaveStatus',target.token!==window.Auth?.getToken?.()?'':!row?'Bytet finns inte i det aktuella schemat.':
        row.done===target.done?'Byte '+target.shiftNo+' bekräftat.':
        'Den senaste statusen visar att ändringen för byte '+target.shiftNo+' inte är sparad. Du kan försöka igen.');
    }
    const closing=matchvyPoolClose;
    if(closing?.data===data&&!closing.writing&&typeof pool?.active==="boolean"){
      matchvyPoolClose=null;
      if(byId('finishWholePool'))byId('finishWholePool').disabled=false;
      if(closing.token===window.Auth?.getToken?.()){
        if(data.closed){
          setText('appError','');
          setText('matchSaveStatus','Poolspelet är avslutat.');
          if(window.NSKShellActive!==false)closing.navigate();
        }else{
          setText('matchSaveStatus','');
          setText('appError',closing.error+' Poolspelet är fortfarande öppet. Försök igen.');
        }
      }
    }
    const pending=shifts.findIndex(r=>!r.done);
    matchCurrentShiftIndex=pending===-1?Math.max(0,shifts.length-1):pending;
    rememberMatchShift();
    paintCoachMatchView();
    setMatchSyncState(data,'synced');
  }

  function syncCoachMatchSelect(data) {
    const picker=byId('coachMatchSelect'), field=byId('coachMatchPicker');
    if(!picker||!field||!data)return;
    const matches=data.configs.filter(c=>String(c.lag_no)===String(data.lagNo));
    const numbers=matchNumbers([Number(data.matchNo),...matches.map(c=>c.match_no)]);
    const options=numbers.map(no=>{
      const row=matches.find(c=>Number(c.match_no)===no);
      const time=typeof row?.start_time==='string'?row.start_time.slice(0,5):'';
      return [String(no),['Match '+no,time,row?.opponent].filter(Boolean).join(' · ')];
    });
    const signature=JSON.stringify(options);
    if(picker.dataset.signature!==signature){
      picker.replaceChildren(...options.map(([value,label])=>new Option(label,value)));
      picker.dataset.signature=signature;
    }
    field.hidden=options.length<2;
    picker.disabled=matchvySwitching||matchvyFinishing||matchvySaving||!!matchvyUnconfirmed||!!matchvyPoolClose;
    if(!matchvySwitching&&picker.value!==String(data.matchNo))picker.value=String(data.matchNo);
  }
  function restoreCoachShift(rows){
    const pending=rows.findIndex(r=>!r.done);
    matchCurrentShiftIndex=pending<0?Math.max(0,rows.length-1):pending;
    rememberMatchShift();
  }
  async function switchCoachMatch(nextNo) {
    const old=matchvyCache;
    if(!old||matchvySwitching||matchvyFinishing||matchvySaving||matchvyUnconfirmed||matchvyPoolClose)return;
    if(String(old.matchNo)===nextNo||!old.configs.some(c=>String(c.lag_no)===String(old.lagNo)&&String(c.match_no)===nextNo))return;
    const token=window.Auth?.getToken?.(),team=window.Auth?.activeTeam?.();
    const stillCurrent=()=>matchvyCache===old&&token===window.Auth?.getToken?.()&&team===window.Auth?.activeTeam?.()&&
      old.poolId===sessionStorage.getItem('nsk2_pool_id')&&String(old.lagNo)===(sessionStorage.getItem('nsk2_lag_nr')||'1')&&String(old.matchNo)===(sessionStorage.getItem('nsk2_match_no')||'1');
    matchvySwitching=true;matchvyWriteVersion++;
    setText('appError','');setText('coachMatchSwitchStatus','Hämtar match '+nextNo+'…');
    paintCoachMatchView();
    try{
      const snapshot=await readCoachMatchSnapshot(old.poolId,old.lagNo,nextNo);
      if(!stillCurrent())return;
      if(!Array.isArray(snapshot?.shifts))throw Error('Bytena kunde inte läsas.');
      const planned=old.configs.find(c=>String(c.lag_no)===String(old.lagNo)&&String(c.match_no)===nextNo);
      const data={...old,rows:snapshot.shifts,row:snapshot.config||planned,matchNo:nextNo,
        coachNames:'—',closed:snapshot.pool?.active===false||snapshot.pool?.active==null&&old.closed};
      matchvyCache=data;
      sessionStorage.setItem('nsk2_match_no',nextNo);
      sessionStorage.setItem(`nsk2_team_match_${data.poolId}_${data.lagNo}`,nextNo);
      setText('poolFlowContext',`${snapshot.pool?.place||snapshot.pool?.title||'Poolspel'} · ${snapshot.pool?.pool_date||''} · Lag ${data.lagNo} · Match ${nextNo}`);
      setText('matchSaveStatus','');
      setText('coachMatchSwitchStatus','');
      restoreCoachShift(data.rows);
      setMatchSyncState(data,'synced');
      void getCoachNamesForLag(data.poolId,data.lagNo,nextNo,async()=>data.configs).then(names=>{
        if(matchvyCache===data&&token===window.Auth?.getToken?.()&&team===window.Auth?.activeTeam?.()){
          data.coachNames=names;paintCoachMatchView();
        }
      }).catch(()=>{});
    }catch(error){
      if(stillCurrent())setText('coachMatchSwitchStatus','Match '+nextNo+' kunde inte hämtas. Du är kvar i match '+old.matchNo+'.');
    }finally{
      matchvySwitching=false;
      if(token===window.Auth?.getToken?.()&&team===window.Auth?.activeTeam?.())paintCoachMatchView();
    }
  }

  function paintCoachMatchView() {
    const data = matchvyCache;
    syncCoachMatchSelect(data);
    if(data)setText('shiftLabel',`Match ${data.matchNo} · Lag ${data.lagNo}`);
    if (!data || !data.rows.length) {
      byId('nextShiftMeta').hidden=true;byId('nextShiftPanel').hidden=true;
      byId('nextShiftBtn').hidden=true;byId('matchFinishedPanel').hidden=true;
      if(!data)setText("shiftLabel", "Inget schema");
      if(byId("prevShiftBtn"))byId("prevShiftBtn").disabled=true;
      setText("currentPlayers", "—");
      setText("nextPlayers", "—");
      setText("currentShiftMeta", "Pågående byte: —");
      setText("nextShiftMeta", "Nästa byte: —");
      setHtml("matchInfo", "");
      return;
    }

    const { rows, playerMap, row, lagNo, matchNo } = data;
    matchCurrentShiftIndex = Math.max(0, Math.min(matchCurrentShiftIndex, rows.length - 1));
    const current = rows[matchCurrentShiftIndex];
    const next = rows[matchCurrentShiftIndex + 1] || null;
    const totalShifts = rows.length;
    const finished=rows.every(shift=>shift.done);
    const poolClosePending=matchvyPoolClose?.data===data;
    const blocked=!!data.closed||matchvySwitching||matchvyFinishing||matchvySaving||!!matchvyUnconfirmed||poolClosePending;
    if(byId("prevShiftBtn"))byId("prevShiftBtn").disabled=blocked;
    if(byId("nextShiftBtn"))byId("nextShiftBtn").disabled=blocked;
    if(byId("finishWholePool")){
      byId("finishWholePool").hidden=!!data.closed;
      byId("finishWholePool").disabled=poolClosePending||matchvyFinishing||matchvySwitching;
    }
    const last=!next;
    byId('nextShiftMeta').hidden=last||finished;
    byId('nextShiftPanel').hidden=last||finished;
    byId('nextShiftBtn').hidden=finished;
    byId('nextShiftBtn').textContent=last?'Avsluta match':'Nästa byte';
    byId('matchFinishedPanel').hidden=!finished;
    setText('matchFinishedTitle',`Match ${matchNo} avslutad · Lag ${lagNo}`);
    const nextMatch=data.configs.filter(c=>Number(c.lag_no)===Number(lagNo)&&Number(c.match_no)>Number(matchNo)).sort((a,b)=>a.match_no-b.match_no)[0];
    byId('prepareNextMatch').hidden=!nextMatch;
    setText('matchFinishedNext',nextMatch?`Nästa: Match ${nextMatch.match_no} · ${nextMatch.opponent||'Motståndare ej angiven'} · ${nextMatch.start_time||'Tid ej angiven'}`:'Ingen senare match finns planerad för valt lag. Kontrollera samtliga matcher och övriga egna lag innan hela poolspelet avslutas.');
    if(nextMatch)byId('prepareNextMatch').onclick=()=>{sessionStorage.setItem('nsk2_match_no',String(nextMatch.match_no));sessionStorage.setItem(`nsk2_team_match_${data.poolId}_${lagNo}`,String(nextMatch.match_no));(window.NSKNavigate||((url)=>{(window.location||location).href=url;}))('../bytesschema/');};


    setText("currentShiftMeta", `${finished?'Match avslutad':last?'Sista bytet':'Pågående byte'}: ${matchCurrentShiftIndex + 1} av ${totalShifts} • Klockslag ${current?.time_left || "—"}`);
    setText("nextShiftMeta", `Nästa byte: ${next ? (matchCurrentShiftIndex + 2) : "—"} av ${totalShifts} • Klockslag ${next?.time_left || "—"}`);
    setHtml("matchInfo", `
      <div class="matchvy-info-row">Tränare: <strong>${esc(data.coachNames||"—")}</strong></div>
      <div class="matchvy-info-row">Motståndare: <strong>${esc(row?.opponent || "—")}</strong></div>
      <div class="matchvy-info-row">Plan: <strong>${esc(row?.plan || "Plan 1")}</strong></div>
      <div class="matchvy-info-row">Start: <strong>${esc(row?.start_time || "—")}</strong></div>
    `);
    const names = (shift) => (Array.isArray(shift?.players_json) ? shift.players_json : [])
      .map((id) => '<span class="nsk-shift-player">'+esc(shortName(playerMap[String(id)] || "—"))+'</span>')
      .join("") || "—";
    setHtml("currentPlayers", names(current));
    setHtml("nextPlayers", names(next));
  }

  async function renderCoachMatchView(poolId, lagNo, matchNo) {
    return DB.withReadSnapshot?DB.withReadSnapshot(()=>renderCoachMatchData(poolId, lagNo, matchNo)):renderCoachMatchData(poolId, lagNo, matchNo);
  }
  async function renderCoachMatchData(poolId, lagNo, matchNo) {
    const [rows, players, rowCurrent, configs, coachNames, pool] = await Promise.all([
      DB.listShiftSchema(poolId, lagNo, matchNo),
      getPlayersCached(),
      DB.getPoolTeamMatchConfig(poolId, lagNo, matchNo),
      DB.listPoolMatchPlan?DB.listPoolMatchPlan(poolId):DB.listPoolTeamMatchConfigs(poolId),
      getCoachNamesForLag(poolId,lagNo,matchNo),
      DB.getPool?DB.getPool(poolId):null
    ]);
    const row = rowCurrent;
    const playerMap = {};
    players.forEach((p) => { playerMap[String(p.id)] = p.full_name; });
    matchvyCache = { rows, playerMap, row, poolId, lagNo, matchNo, configs, coachNames };
    if(DB.getPool){matchvyCache.closed=pool?.active===false;setText("poolFlowContext",`${pool?.place||pool?.title||"Poolspel"} · ${pool?.pool_date||""} · Lag ${lagNo} · Match ${matchNo}`);}
  }

  async function initMatchvyPage() {
    const currentEl = byId("currentPlayers");
    const nextEl = byId("nextPlayers");
    if (!currentEl || !nextEl) return;

    const poolId = sessionStorage.getItem("nsk2_pool_id");
    const lagNo = sessionStorage.getItem("nsk2_lag_nr") || "1";
    const matchNo = sessionStorage.getItem("nsk2_match_no") || "1";
    if (!poolId) {
      setText("appError", "Välj först ett poolspel.");
      return;
    }

    sessionStorage.setItem(`nsk2_team_match_${poolId}_${lagNo}`,matchNo);
    matchCurrentShiftIndex = Math.max(0, safeInt(sessionStorage.getItem(matchShiftKey(poolId, lagNo, matchNo)), 0));
    await renderCoachMatchView(poolId, lagNo, matchNo);
    // The last confirmed progress is authoritative, not the old local index.
    restoreCoachShift(matchvyCache.rows);
    paintCoachMatchView();
    setMatchSyncState(matchvyCache,'synced');
    const picker=byId('coachMatchSelect');if(picker)picker.onchange=()=>void switchCoachMatch(picker.value);
    if (!window.__nskMatchSyncBound) {
      window.__nskMatchSyncBound = true;
      let lastResumeRefresh = -Infinity;
      const refreshMatch = async (reason) => {
        if (document.hidden || window.NSKShellActive===false || matchvySwitching || matchvySaving || matchvyRefreshing || matchvyPoolClose?.writing || !matchvyCache) return;
        // A foreground transition can emit both focus and visibility events.
        // On a fast connection the first request can finish before the second.
        if (reason === 'resume') {
          const now = performance.now();
          if (now - lastResumeRefresh < 250) return;
          lastResumeRefresh = now;
        }
        matchvyRefreshing = true;
        const data=matchvyCache,version=matchvyWriteVersion,token=window.Auth?.getToken?.();
        const current=()=>matchvyCache===data&&!matchvySaving&&version===matchvyWriteVersion&&token===window.Auth?.getToken?.();
        try {
          const snapshot=await readCoachMatchSnapshot(data.poolId,data.lagNo,data.matchNo);
          if(!current())return;
          applyCoachMatchSnapshot(data,snapshot);
        } catch (err) {
          if (reason === 'resume') lastResumeRefresh = -Infinity;
          if(current())setMatchSyncState(data,'stale');
          console.warn("Kunde inte synkronisera Matchvy", err);
        }
        finally { matchvyRefreshing = false; }
      };
      const resumeMatch = () => void refreshMatch('resume');
      const resetMatchResume = () => { lastResumeRefresh = -Infinity; };
      // Keep the five-second polling cadence independent of foreground signals.
      window.setInterval(refreshMatch, 5000);
      window.addEventListener("focus", resumeMatch);
      window.addEventListener("blur", resetMatchResume);
      window.addEventListener("nsk:page-hide", resetMatchResume);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) resetMatchResume();
        else resumeMatch();
      });
    }
    byId('finishWholePool').onclick=async()=>{
      if(matchvySwitching||matchvyFinishing||matchvyCache?.closed||matchvyPoolClose?.data===matchvyCache||byId('finishWholePool').disabled)return;
      if(matchvySaving||matchvyUnconfirmed){
        setText('appError','Ett byte håller fortfarande på att sparas eller kontrolleras. Försök avsluta poolspelet igen när det är klart.');
        return;
      }
      const button=byId('finishWholePool');button.disabled=true;
      matchvyFinishing=true;syncCoachMatchSelect(matchvyCache);
      let attempt;
      try{
        if(!await confirmPoolCloseReview(poolId))return;
        if(matchvyCache?.closed)return;
        const data=matchvyCache, token=window.Auth?.getToken?.();
        const navigate=()=> (window.NSKNavigate||((url)=>{(window.location||location).href=url;}))('../startsida/');
        attempt=matchvyPoolClose={data,token,navigate,writing:true,error:''};
        matchvyWriteVersion++;
        setText('appError','');
        setText('matchSaveStatus','Avslutar poolspelet…');
        paintCoachMatchView();
        await DB.updatePoolActive(poolId,false);
        if(matchvyCache===data&&window.Auth?.getToken?.()===token){
          data.closed=true;
          matchvyPoolClose=null;
          paintCoachMatchView();
          setText('matchSaveStatus','Poolspelet är avslutat.');
          if(window.NSKShellActive!==false)navigate();
        }
      }catch(error){
        const message=error.message||'Poolspelet kunde inte avslutas.';
        const status=Number(error?.status),unknown=!status||status===408||status>=500||(status>=200&&status<300);
        if(!attempt||!unknown){
          if(matchvyPoolClose===attempt)matchvyPoolClose=null;
          setText('matchSaveStatus','');setText('appError',message);
          return;
        }
        if(matchvyCache!==attempt.data||window.Auth?.getToken?.()!==attempt.token){matchvyPoolClose=null;return;}
        attempt.writing=false;attempt.error=message;
        setText('matchSaveStatus','Avslutet kan inte bekräftas ännu. Kontrollerar poolstatus…');
        try{
          const snapshot=await readCoachMatchSnapshot(attempt.data.poolId,attempt.data.lagNo,attempt.data.matchNo);
          if(matchvyPoolClose===attempt&&matchvyCache===attempt.data&&window.Auth?.getToken?.()===attempt.token)applyCoachMatchSnapshot(attempt.data,snapshot);
        }catch{
          if(matchvyPoolClose===attempt&&matchvyCache===attempt.data){
            setMatchSyncState(attempt.data,'stale');
            setText('matchSaveStatus','Avslutet kan inte bekräftas. Kontrollerar igen när anslutningen fungerar.');
          }
        }
      }finally{
        if(attempt?.writing&&matchvyPoolClose===attempt)matchvyPoolClose=null;
        button.disabled=matchvyPoolClose?.data===matchvyCache;
        matchvyFinishing=false;syncCoachMatchSelect(matchvyCache);if(matchvyCache)paintCoachMatchView();
      }
    };
    const prevBtn = byId("prevShiftBtn");
    const nextBtn = byId("nextShiftBtn");

    async function saveCoachShift(targetIndex, done, confirmedIndex) {
      if(matchvySwitching||matchvyFinishing||matchvySaving||matchvyUnconfirmed||matchvyCache?.closed||matchvyPoolClose?.data===matchvyCache)return;
      const data=matchvyCache, row=data?.rows[targetIndex];
      if(!row)return;
      const token=window.Auth?.getToken?.(), current=()=>matchvyCache===data&&window.Auth?.getToken?.()===token;
      matchvySaving=true;matchvyWriteVersion++;
      setText('appError','');
      setText('matchSaveStatus','Sparar byte '+row.shift_no+'…');
      paintCoachMatchView();
      try{
        await DB.setShiftDone(data.poolId,data.lagNo,data.matchNo,row.shift_no,done,row.id,{timeoutMs:15000});
        if(!current())return;
        row.done=done;
        matchCurrentShiftIndex=confirmedIndex;
        rememberMatchShift();
        setText('matchSaveStatus','');
      }catch(error){
        if(!current())return;
        const status=Number(error?.status);
        const unknown=!status||status===408||status>=500||(status>=200&&status<300);
        if(!unknown){
          setText('matchSaveStatus','');
          setText('appError','Kunde inte spara bytet: '+(error?.message||String(error)));
          return;
        }
        // The write may already have reached the server. Never replay it here.
        matchvyUnconfirmed={data,id:row.id,shiftNo:row.shift_no,done,token};
        setText('matchSaveStatus','Kontrollerar om byte '+row.shift_no+' sparades…');
        try{
          const snapshot=await readCoachMatchSnapshot(data.poolId,data.lagNo,data.matchNo);
          if(current())applyCoachMatchSnapshot(data,snapshot);
        }catch{
          if(current()){
            setMatchSyncState(data,'stale');
            setText('matchSaveStatus','Byte '+row.shift_no+' kunde inte bekräftas. Kontrollerar igen när anslutningen fungerar.');
          }
        }
      }finally{
        matchvySaving=false;
        if(current())paintCoachMatchView();
      }
    }

    if(prevBtn&&!prevBtn.dataset.boundMatchvy){
      prevBtn.dataset.boundMatchvy="1";
      prevBtn.addEventListener("click",async()=>{
        if(matchCurrentShiftIndex===0)return;
        await saveCoachShift(matchCurrentShiftIndex-1,false,matchCurrentShiftIndex-1);
      });
    }
    if(nextBtn&&!nextBtn.dataset.boundMatchvy){
      nextBtn.dataset.boundMatchvy="1";
      nextBtn.addEventListener("click",async()=>{
        if(matchvySwitching||matchvyFinishing||matchvySaving||matchvyUnconfirmed||matchvyCache?.closed||!matchvyCache?.rows.length)return;
        const index=matchCurrentShiftIndex;
        const last=index>=matchvyCache.rows.length-1;
        if(last&&!confirm(`Avsluta match ${matchvyCache.matchNo} för Lag ${matchvyCache.lagNo}?`))return;
        await saveCoachShift(index,true,last?index:index+1);
      });
    }
  }

  async function importPlayersAndCoachesFromJsonObject(data) {
    if (!data || typeof data !== "object") {
      throw new Error("Ogiltig backupfil.");
    }

    const players = Array.isArray(data.players) ? data.players : [];
    const coaches = Array.isArray(data.coaches) ? data.coaches : [];

    const existingPlayers = typeof DB?.listPlayers === "function" ? await getPlayersCached() : [];
    const existingCoaches = typeof DB?.listCoaches === "function" ? await getCoachesCached() : [];

    const existingPlayerNames = new Set(
      existingPlayers.map((p) => String(p.full_name || "").trim().toLowerCase()).filter(Boolean)
    );
    const existingCoachNames = new Set(
      existingCoaches.map((c) => String(c.full_name || "").trim().toLowerCase()).filter(Boolean)
    );

    let addedPlayers = 0;
    let addedCoaches = 0;
    let skippedPlayers = 0;
    let skippedCoaches = 0;

    for (const name of players) {
      const safeName = String(name || "").trim();
      const key = safeName.toLowerCase();
      if (!safeName) continue;

      if (existingPlayerNames.has(key)) {
        skippedPlayers++;
        continue;
      }

      if (typeof DB?.addPlayer !== "function") throw new Error("DB.addPlayer saknas.");
      await DB.addPlayer(safeName);
      existingPlayerNames.add(key);
      addedPlayers++;
    }

    for (const name of coaches) {
      const safeName = String(name || "").trim();
      const key = safeName.toLowerCase();
      if (!safeName) continue;

      if (existingCoachNames.has(key)) {
        skippedCoaches++;
        continue;
      }

      if (typeof DB?.addCoach !== "function") throw new Error("DB.addCoach saknas.");
      await DB.addCoach(safeName);
      existingCoachNames.add(key);
      addedCoaches++;
    }

    clearRosterCache();
    if (typeof DB?.listPlayers === "function") await renderPlayers();
    if (typeof DB?.listCoaches === "function") await renderCoaches();

    setText(
      "truppenMsg",
      `Import klar. Spelare: +${addedPlayers} (${skippedPlayers} fanns redan). Tränare: +${addedCoaches} (${skippedCoaches} fanns redan).`
    );
  }

  async function handleImportBackupFile(file) {
    if (!file) return;

    try {
      setText("truppenMsg", "Importerar backup...");
      const text = await file.text();
      const data = JSON.parse(text);
      await importPlayersAndCoachesFromJsonObject(data);
    } catch (err) {
      setText("truppenMsg", err?.message || String(err));
      setText("appError", err?.message || String(err));
    }
  }

  function updatePlayerLabel(id,name,type='player') {
    document.querySelectorAll('[data-roster-name]').forEach(label=>{if(label.dataset.rosterName===type+':'+id)(label.querySelector('.roster-name')||label).textContent=name;});
  }
  function rowHtml(item, type) {
    return `<details class="person-row roster-player-details" data-view-key="${type}:${item.id}"><summary><button type="button" class="person-card-open" data-roster-name="${type}:${item.id}" data-roster-team="${item.team_id}" aria-haspopup="dialog"><span class="roster-shirt" aria-hidden="true"><img class="person-profile-photo" src="../icon-192.png" alt="" width="36" height="36" loading="lazy" decoding="async"></span><span class="roster-person-text"><span class="roster-name">${esc(item.full_name)}</span><span class="roster-meta">${type==='player'?'Spelarkort':'Tränarkort'}</span></span><span class="roster-card-arrow" aria-hidden="true">›</span></button><span class="roster-player-chevron" aria-label="Hantera person">⋯</span></summary><div class="person-main"><input class="inline-name-input" aria-label="Redigera namn: ${esc(item.full_name)}" value="${esc(item.full_name)}" data-inline-${type}="${item.id}"></div><div class="row-actions"><button class="row-btn nsk-action" type="button" data-edit-${type}="${item.id}">Redigera</button><button class="row-btn danger nsk-action nsk-action--delete" type="button" data-delete-${type}="${item.id}">Ta bort</button></div></details>`;
  }

  async function renderPlayers() {
    const list = byId("playersList");
    if (!list) return;
    const players = await getPlayersCached();
    const html=players.length?players.map(p=>rowHtml(p,'player')).join(''):'<div class="muted-note">Inga spelare ännu.</div>';
    if(window.NSKViewCache)NSKViewCache.patch(list,html);else list.innerHTML=html;
  }

  async function renderCoaches() {
    const list = byId("coachesList");
    if (!list) return;
    const coaches = await getCoachesCached();
    const html=coaches.length?coaches.map(c=>rowHtml(c,'coach')).join(''):'<div class="muted-note">Inga tränare ännu.</div>';
    if(window.NSKViewCache)NSKViewCache.patch(list,html);else list.innerHTML=html;
  }

  function queueInlinePlayerSave(id, value) {
    clearTimeout(saveTimers[`p_${id}`]);
    saveTimers[`p_${id}`] = setTimeout(async () => {
      try {
        await DB.updatePlayer(id, String(value || "").trim());
        clearRosterCache();updatePlayerLabel(id,String(value||" ").trim());setText("truppenMsg", "Namnet är sparat.");
      } catch(error) {setText("truppenMsg", error?.message || "Kunde inte spara namnet.");}
    }, 600);
  }

  function queueInlineCoachSave(id, value) {
    clearTimeout(saveTimers[`c_${id}`]);
    saveTimers[`c_${id}`] = setTimeout(async () => {
      await DB.updateCoach(id, String(value || "").trim());
      clearRosterCache();updatePlayerLabel(id,String(value||" ").trim(),"coach");
    }, 600);
  }

  async function flushInlinePlayerSave(id, value) {
    clearTimeout(saveTimers[`p_${id}`]);
    await DB.updatePlayer(id, String(value || "").trim());
    clearRosterCache();updatePlayerLabel(id,String(value||" ").trim());setText("truppenMsg", "Namnet är sparat.");
  }

  async function flushInlineCoachSave(id, value) {
    clearTimeout(saveTimers[`c_${id}`]);
    await DB.updateCoach(id, String(value || "").trim());
    clearRosterCache();updatePlayerLabel(id,String(value||" ").trim(),"coach");
  }

  async function addPlayer() {
    const input = byId("playerInput");
    const name = input?.value?.trim();
    if (!name) return;
    await DB.addPlayer(name);
    input.value = "";
    clearRosterCache();
    await renderPlayers();
  }

  async function addCoach() {
    const input = byId("coachInput");
    const name = input?.value?.trim();
    if (!name) return;
    await DB.addCoach(name);
    input.value = "";
    clearRosterCache();
    await renderCoaches();
  }

  async function deletePlayer(id) {
    if (!window.confirm("Ta bort spelaren från truppen? Detta kan inte ångras.")) return;
    clearTimeout(saveTimers[`p_${id}`]);
    await DB.deletePlayer(id);
    clearRosterCache();
    await renderPlayers();
  }

  async function deleteCoach(id) {
    if (!window.confirm("Ta bort tränaren från truppen? Detta kan inte ångras.")) return;
    clearTimeout(saveTimers[`c_${id}`]);
    await DB.deleteCoach(id);
    clearRosterCache();
    await renderCoaches();
  }

  async function initTruppenPage() {
    if (!byId("playersList") && !byId("coachesList")) return;

    byId("addPlayerBtn")?.addEventListener("click", addPlayer);
    byId("addCoachBtn")?.addEventListener("click", addCoach);

    const importBtn = byId("importBackupBtn");
    const importInput = byId("importBackupFile");

    if (importBtn && importInput && !importBtn.dataset.bound) {
      importBtn.dataset.bound = "1";
      importBtn.addEventListener("click", () => importInput.click());
      importInput.addEventListener("change", async (e) => {
        const file = e.target?.files?.[0];
        await handleImportBackupFile(file);
        importInput.value = "";
      });
    }

    let loading=false,loaded=false;
    const status=byId('truppenMsg');
    const retry=document.createElement('button');retry.type='button';retry.textContent='Försök igen';retry.hidden=true;
    status?.after(retry);
    async function loadRoster(){
      if(loading)return;loading=true;retry.hidden=true;
      document.body.dataset.rosterLoading='true';
      window.dispatchEvent(new CustomEvent('nsk:roster-loading'));
      setText('truppenMsg',loaded?'Uppdaterar truppen…':'Hämtar spelare och tränare…');
      try{
        const paint=async data=>{rosterCache.players=data.players;rosterCache.coaches=data.coaches;await Promise.all([renderPlayers(),renderCoaches()]);loaded=true;};
        if(window.NSKViewCache){
          for(let attempt=0;attempt<3;attempt++){
            // Identity/permissions can refresh while this read is in flight. A discarded
            // snapshot must start a fresh authorized read instead of leaving empty lists.
            if(attempt)await window.Auth?.init?.();
            const view=await NSKViewCache.open('roster');
            if(view.data&&view.current())await paint(view.data);
            try{
              const [players,coaches]=await Promise.all([DB.listPlayers(),DB.listCoaches()]);
              if(!view.current())continue;
              const data={players,coaches};view.save(data);await paint(data);
              setText('truppenMsg','');return;
            }catch(error){
              if(!view.current())continue;
              if(NSKViewCache.denied(error)){NSKViewCache.clear();clearRosterCache();byId('playersList')?.replaceChildren();byId('coachesList')?.replaceChildren();loaded=false;}
              throw error;
            }
          }
          throw new Error('Inloggningen ändrades medan truppen hämtades. Försök igen.');
        }
        await Promise.all([renderPlayers(),renderCoaches()]);loaded=true;setText('truppenMsg','');
      }catch(error){
        retry.hidden=false;
        setText('truppenMsg',(loaded?'Visar senast hämtade trupp. ':'')+'Kunde inte hämta spelare och tränare. '+(error.message||'Försök igen.'));
      }finally{
        loading=false;document.body.dataset.rosterLoading='false';
        window.dispatchEvent(new CustomEvent('nsk:roster-loading'));
      }
    }
    retry.addEventListener('click',loadRoster);
    window.addEventListener('focus',()=>{if(!loaded)loadRoster();});
    await loadRoster();

    if (!truppenRealtime && typeof DB?.subscribeTruppen === "function") {
      truppenRealtime = await DB.subscribeTruppen(async (type) => {
        clearRosterCache();
        if (type === "players") await renderPlayers();
        if (type === "coaches") await renderCoaches();
      });
    }
  }

  async function initGoalieStatsPage() {
    const list = byId("goalieStatsList");
    if (!list) return;

    try {
      const view = window.NSKStatsDetails;
      const team = window.Auth?.activeTeam?.();
      const token = window.Auth?.getToken?.();
      const allowed=()=>list.isConnected&&window.Auth?.activeTeam?.()===team&&window.Auth?.getToken?.()===token;
      const stats = await DB.listPlayerMatchStats(!!view);
      if(!allowed())return;
      list.innerHTML = stats.length ? `<table class="player-match-stats"><thead><tr><th scope="col">Namn</th><th scope="col">Totalt</th><th scope="col">Utespelare</th><th scope="col">Målvakt</th></tr></thead><tbody>${stats.map(r=>`<tr><th scope="row">${esc(r.name)}</th><td data-stats-player="${r.id}"><strong>${r.total_matches}</strong></td><td>${r.player_matches}</td><td>${r.goalie_matches}</td></tr>`).join('')}</tbody></table>` : '<p>Inga spelare registrerade.</p>';
      if(view)for(const r of stats){
        const cell=list.querySelector('[data-stats-player="'+Number(r.id)+'"]');
        cell?.replaceChildren(view.button(String(r.total_matches),r,{allowed},'Visa matchunderlag för '+r.name+' ('+r.total_matches+' matcher)'));
      }
    } catch (err) {
      setText("appError", err?.message || String(err));
    }
  }

  return { init };
})();

window.addEventListener("DOMContentLoaded", () => {
  registerNskServiceWorker();
  showNskVersion();
  checkAppVersion();
  setInterval(checkAppVersion, NSK_UPDATE_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden&&window.NSKShellActive!==false) checkAppVersion();
  });
  window.NSK2App.init().catch((err) => {
    const el = document.getElementById("appError");
    if (el) el.textContent = err?.message || String(err);
    console.error(err);
  });
});
