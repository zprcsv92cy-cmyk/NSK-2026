import {parseCollectionMatchScope,matchesCollectionMatchScope} from './collection-match-scope.js';
// Fail-closed guard for team-owned Baserow collection reads.
// Wired behind a rollout flag; shared-pool records require a verified Lagnummer owner.
import { createPersonalRosterIdentityVerifier } from './personal-roster-identity-adapter.js';
import { mapTrustedMembershipsToLegacyTeams } from './production-team-id-map.js';

const ALLOWED = new Set(['poolspel', 'matchkonfiguration', 'laguppstallningar', 'bytesschema', 'spelaretranare']);
const deny = (status, error) => Response.json({ ok: false, error }, {
  status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
});

function linkedIds(value) {
  if (!Array.isArray(value)) throw Error('Invalid ownership links');
  return value.map(link => {
    const raw = link && typeof link === 'object' ? link.id : link;
    const id = String(raw);
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))
      throw Error('Invalid linked row');
    return id;
  });
}

function rowId(row) {
  const id = String(row?.id);
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))
    throw Error('Invalid row id');
  return id;
}

export async function readPersonallyAuthorizedTeamCollection(request, env, {
  listTrustedTeams, readRows, verifyPersonalSession, readPoolState, readPoolTracking
} = {}) {
  if (!(request instanceof Request)) return deny(400, 'Ogiltig begäran');
  if (request.method !== 'GET') return deny(405, 'Metoden stöds inte');
  const url = new URL(request.url);
  const match = /^\/api\/([a-z]+)$/.exec(url.pathname);
  const snapshot = url.pathname === '/api/match-view-snapshot';
  if (!snapshot && (!match || !ALLOWED.has(match[1]))) return deny(404, 'Okänd läsväg');
  const table = snapshot ? 'match-view-snapshot' : match[1];
  const tracking = url.searchParams.getAll('stats_tracking');
  if (tracking.length && (table !== 'poolspel' || tracking.length !== 1 || tracking[0] !== '1'))
    return deny(400, 'Ogiltigt statistikval');
  let scope;
  try{scope=parseCollectionMatchScope(url,snapshot?'bytesschema':table);}catch{return deny(400,'Ogiltigt matchval');}
  const teams = url.searchParams.getAll('team_id');
  const stateValues=snapshot?url.searchParams.getAll('pool_state'):[];
  const includeState=snapshot&&stateValues[0]==='1';
  if (snapshot ? (teams.length!==0 || !scope.pool_id || !scope.lag_no || !scope.match_no ||
      stateValues.length>1 || (stateValues.length===1&&!includeState)) :
      (teams.length !== 1 || !/^[1-9]\d*$/.test(teams[0]) || !Number.isSafeInteger(Number(teams[0]))))
    return deny(400, snapshot?'Ogiltigt matchval':'Ett giltigt lag krävs');
  if(url.searchParams.has('teamId')) return deny(400, 'Ett giltigt lag krävs');
  const token = /^Bearer ([A-Za-z0-9_-]{32,256})$/.exec(request.headers.get('Authorization') || '')?.[1];
  if (!token) return deny(401, 'Personlig inloggning krävs');
  if (typeof listTrustedTeams !== 'function' || typeof readRows !== 'function')
    return deny(503, 'Säker serverkoppling saknas');
  let stage='identity';
  try {
    const actor = await (verifyPersonalSession || createPersonalRosterIdentityVerifier(env))(token);
    if (!actor) return deny(401, 'Giltig session krävs');
    stage='teams';
    const trustedTeams = await listTrustedTeams();
    stage='membership';
    const mapped = mapTrustedMembershipsToLegacyTeams(actor, trustedTeams);
    // The existing browser collection adapter always resolves NSK Team 18
    // for season 2026 via the guarded team list. Resolve that same team here
    // so polling needs no extra team lookup from the browser.
    let teamId=teams[0], snapshotTeamId;
    if(snapshot){
      const teamRows=trustedTeams.filter(t=>
        t.Namn==='NSK Team 18'&&String(t['Säsong'])==='2026'&&
        mapped.memberships.some(m=>m.team_id===String(t.id)));
      if(teamRows.length!==1)return deny(403,'Saknar läsbehörighet');
      teamId=rowId(teamRows[0]);
      snapshotTeamId=teamRows[0].id;
    }
    if (!mapped.memberships.some(m => m.team_id === teamId) ||
        !mapped.permissions.includes('read'))
      return deny(403, 'Saknar läsbehörighet');
    stage='collection';
    // Fail closed if any referenced table cannot be fully loaded or resolved.
    if (table === 'spelaretranare') {
      const [players, coaches, mappings] = await Promise.all([
        readRows('spelare'), readRows('tranare'), readRows('spelaretranare')
      ]);
      if (![players, coaches, mappings].every(Array.isArray)) throw Error('Incomplete association snapshot');
      const owned = rows => new Set(rows.filter(row => linkedIds(row.Lag).includes(teamId)).map(rowId));
      const playerIds = owned(players);
      const coachIds = owned(coaches);
      const results = mappings.filter(row => {
        rowId(row);
        const p = linkedIds(row.Spelare), c = linkedIds(row['Tränare']);
        return p.length === 1 && c.length === 1 && playerIds.has(p[0]) && coachIds.has(c[0]);
      });
      return Response.json({ok:true,table:'spelaretranare',results,count:results.length,next:null,previous:null},
        {headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
    }
    // Pool metadata only depends on pool ownership, never on match/shift availability.
    if (table === 'poolspel') {
      const pools = await readRows('poolspel');
      if (!Array.isArray(pools)) throw Error('Incomplete pool snapshot');
      let results = pools.filter(p => {
        rowId(p);
        return linkedIds(p.Lag).includes(teamId);
      });
      if (tracking.length && typeof readPoolTracking === 'function') {
        // This read follows the Baserow snapshot so it cannot miss a marker
        // written just before a newly visible closure.
        stage='pool-tracking';
        const tracked = await readPoolTracking(teamId);
        if (!(tracked instanceof Set)) throw Error('Pool tracking unavailable');
        results = results.map(p => ({...p,nsk_tracks_play:tracked.has(rowId(p))}));
      }
      return Response.json({ok:true,table:'poolspel',results,count:results.length,next:null,previous:null},
        {headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
    }
    const [pools, configs, lineups, shifts] = await Promise.all([
      readRows('poolspel'),
      table!=='bytesschema'?readRows('matchkonfiguration',snapshot?{pool_id:scope.pool_id}:table==='matchkonfiguration'?scope:{}):[],
      table==='laguppstallningar'?readRows('laguppstallningar',scope):[],
      snapshot||table==='bytesschema'?readRows('bytesschema',scope):[]
    ]);
    if (![pools, configs, lineups, shifts].every(Array.isArray))
      throw Error('Incomplete table snapshot');
    stage='ownership';
    // Pool membership permits reading shared pool metadata, but individual
    // match records must belong to the requested team via Lagnummer.
    const poolById = new Map(pools.map(p => [rowId(p), p]));
    const permittedPools = new Set(pools.filter(p =>
      linkedIds(p.Lag).includes(teamId)).map(rowId));
    const oneLink = value => {
      const links = linkedIds(value);
      return links.length === 1 ? links[0] : null;
    };
    const ownsMatch = (poolId, lagNo) => {
      const pool = poolById.get(poolId);
      if (!pool || !permittedPools.has(poolId)) return false;
      const owners = linkedIds(pool.Lag);
      const count = Number(pool['Antal lag']);
      const index = Number(lagNo);
      if (!Number.isSafeInteger(index) || index < 1 ||
          !Number.isSafeInteger(count) || count < 1 || index > count)
        return false;
      // The existing shift owner resolver maps single-link pools to that
      // team for all valid Lagnummer values. Shared pools use link order.
      if (owners.length === 1) return owners[0] === teamId;
      return owners.length === count && owners[index - 1] === teamId;
    };
    if(snapshot){
      const poolId=String(scope.pool_id);
      const pool=permittedPools.has(poolId)?poolById.get(poolId):null;
      // Defaulted match numbers and duplicate row ordering are preserved by
      // the same browser normalizer that reads the legacy collection.
      const poolConfigs=configs.filter(c=>ownsMatch(poolId,c.Lagnummer)&&
        matchesCollectionMatchScope(c,'matchkonfiguration',{pool_id:scope.pool_id}));
      const matchShifts=shifts.filter(s=>ownsMatch(poolId,s.Lagnummer)&&
        matchesCollectionMatchScope(s,'bytesschema',scope));
      if(pool&&includeState&&typeof readPoolState!=='function')throw Error('Pool state unavailable');
      const poolState=pool&&includeState?await readPoolState(scope.pool_id):null;
      return Response.json({ok:true,pool,teamId:snapshotTeamId,configs:poolConfigs,shifts:matchShifts,poolState},
        {headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
    }
    const configPoolById = new Map(configs.flatMap(c => {
      const poolId = oneLink(c.Poolspel);
      return poolId && ownsMatch(poolId, c.Lagnummer)
        ? [[rowId(c), poolId]] : [];
    }));
    const results = {
      poolspel: pools.filter(p => permittedPools.has(rowId(p))),
      matchkonfiguration: configs.filter(c =>
        configPoolById.has(rowId(c))),
      laguppstallningar: lineups.filter(l => {
        const configId = oneLink(l.Matchkonfiguration);
        const poolId = oneLink(l.Poolspel);
        return configId !== null && poolId !== null &&
          configPoolById.get(configId) === poolId;
      }),
      bytesschema: shifts.filter(s => {
        const poolId = oneLink(s.Poolspel);
        return poolId !== null && ownsMatch(poolId, s.Lagnummer);
      })
    }[table];
    const selected=results.filter(row=>matchesCollectionMatchScope(row,table,scope));
    return Response.json({
      ok: true, table, results:selected, count:selected.length, next: null, previous: null
    }, { headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  } catch (error) {
    // Only fixed internal categories; never log rows, tokens or arbitrary error messages.
    const reasons=new Set(['Invalid ownership links','Invalid linked row','Invalid row id',
      'Incomplete table snapshot','Incomplete pool snapshot','Incomplete association snapshot',
      'Baserow collection unavailable','Pool state unavailable','Pool tracking unavailable','Collection unavailable','Invalid collection page',
      'Invalid collection cursor','Collection pagination exceeded','Baserow response exceeds shared read limit']);
    console.warn(JSON.stringify({event:'scoped_collection_read_failure',table,stage,
      reason:reasons.has(error?.message)?error.message:'internal_read_failure'}));
    return deny(503, 'Laguppgifter kunde inte verifieras');
  }
}
