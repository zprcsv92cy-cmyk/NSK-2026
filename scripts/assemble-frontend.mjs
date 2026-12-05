// Shared public asset allowlist for both hosting targets.
import fs from 'node:fs';
import path from 'node:path';
export function assembleFrontend(root,out){
const files='cup-planner.js pool-schedule-editor.js pool-schedule-model.mjs calendar-pool-reconcile.mjs concurrency-merge.mjs print-view.js arena-theme.css roster-view.js home-icon-black.png account-access.js account-users.js team-chat.js team-chat.css team-video.js team-video.css shell-entry.js app-shell.js private-skills.js view-cache.js equipment.js person-photos.js person-cards.js calendar-match-plan.mjs calendar-list.js calendar-match-readiness.js calendar-active-match.js index.html app.css app.js navigation.js home-training.js svenskalag-home.js changing-rooms.js training-cards.js shared-training.js auth.js config.js db.js deploy.json version.js sw.js manifest.webmanifest icon-192.png icon-512.png login-gate.js training-groups.js exercise-archive.js rink-exercise-library.js ice-practice-planner.js exercise-backup.js rink-archive-record.js rink-drawer.js rink-edit-commands.js rink-route-planner.js rink-text-parser.js exercise-rink-preview.js hockeyakademin-catalog.js pool-team-editor.js nsk-stats-details.js nsk-stats-details.css nsk-training-draft.js skate-fields.js qr-code.js sharpening-link-manager.js sharpening-public.js'.split(' ');
const folders='cupplanerare chatt skills app aktivera anvandare bytesschema lag laguppstallning login malvaktsstatistik matchvy mittkonto mer skapapoolspel startsida truppen traningsgrupper ovningsarkiv ritverktyg materialforvaltare slipning'.split(' ');
for(const item of [...files,...folders])fs.cpSync(path.join(root,item),path.join(out,item),{recursive:true});
// Keep one login template while providing an entry inside legacy calendar installations.
fs.mkdirSync(path.join(out,'startsida/login'),{recursive:true});
fs.writeFileSync(path.join(out,'startsida/login/index.html'),fs.readFileSync(path.join(root,'login/index.html'),'utf8').replaceAll('../','../../'));

// Keep full-document navigation under the installed calendar start path on iOS.
for(const [source,target] of [['app','startsida/app'],['anvandare','startsida/anvandare']]){
 fs.mkdirSync(path.join(out,target),{recursive:true});
 const html=fs.readFileSync(path.join(root,source,'index.html'),'utf8');
 fs.writeFileSync(path.join(out,target,'index.html'),html.replace('<head>','<head><base href="../../'+source+'/">'));
}
}
