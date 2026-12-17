/* Fit Quest friends: invite links, a small friends board, opt-in sharing.
   Friends see only level, streak and sessions this week. Loaded before app.js
   and uses its globals (sb, D, user, run, ...) only when called. */
const INVITE_KEY = 'fq-invite';
const F = { ready: false, board: [], inviter: null };

(() => { // keep an invite code from the link until the person is signed in
  const u = new URL(location.href), c = u.searchParams.get('invite');
  if (!c) return;
  if (/^[a-z0-9]{6,20}$/i.test(c)) localStorage.setItem(INVITE_KEY, c);
  u.searchParams.delete('invite'); history.replaceState(null, '', u);
})();
const pendingInvite = () => localStorage.getItem(INVITE_KEY);

// Never throws: if the friends SQL hasn't been run yet, the feature just stays hidden.
async function loadFriends() {
  F.inviter = null;
  if (!D || !('invite_code' in D.profile)) { F.ready = false; return; }
  const r = await sb.rpc('friends_board');
  if (r.error) { console.warn('friends unavailable:', r.error.message); F.ready = false; return; }
  F.ready = true; F.board = r.data || [];
  const code = pendingInvite();
  if (!code) return;
  if (code === D.profile.invite_code) { localStorage.removeItem(INVITE_KEY); return; }
  const o = await sb.rpc('invite_owner', { code });
  const row = !o.error && o.data && o.data[0];
  if (row && !row.linked) F.inviter = { code, name: row.name };
  else localStorage.removeItem(INVITE_KEY);
}

function myStats() {
  return { level: levelInfo(D.profile.xp).level, streak: streak(), sessions: sessionsThisWeek(), goal: weeklyGoal(), week_start: weekStart(today()), day: today() };
}
// Keep the shared snapshot current; only written while sharing is on.
function syncShared() {
  if (!F.ready || !D || !D.profile.share_with_friends) return;
  const s = myStats(), old = D.profile.shared_stats || {};
  if (Object.keys(s).every(k => old[k] === s[k])) return;
  D.profile.shared_stats = s;
  sb.from('profiles').update({ shared_stats: s }).eq('user_id', user.id).then(r => { if (r.error) console.warn(r.error); });
}

const inviteLink = () => `${location.origin}${location.pathname}?invite=${D.profile.invite_code}`;
const WHAT_SHARED = 'level, streak and sessions this week';

function friendRow(f) {
  const ws = weekStart(today()), s = f.stats;
  const av = `<div class="av" aria-hidden="true">${esc(((f.initial || f.name)[0] || '?').toUpperCase())}</div>`;
  if (!s) return `<div class="frow off">${av}<div class="fn"><b>${esc(f.name)}</b><small>${f.sharing ? 'Nothing logged yet' : 'Not sharing'}</small></div><div class="fs"><b>–</b><small>streak</small></div><div class="fw"><b>–</b><small>this week</small></div></div>`;
  const sess = s.week_start === ws ? s.sessions : 0, goal = s.goal || 4, pct = Math.min(100, Math.round(sess / goal * 100));
  const seen = f.me || s.day >= addDays(today(), -1) ? '' : ` · last in ${niceDate(s.day)}`;
  return `<div class="frow${f.me ? ' me' : ''}">${av}<div class="fn"><b>${esc(f.name)}</b><small>Level ${s.level} · ${stageName(s.level)}${seen}</small></div>
    <div class="fs"><b>${s.streak ? '🔥 ' : ''}${s.streak}</b><small>day streak</small></div>
    <div class="fw"><b>${sess}/${goal}</b><div class="bar gbar"><i style="width:${pct}%"></i></div><small>this week</small></div></div>`;
}
function inviteBanner() {
  if (!F.inviter) return '';
  const n = esc(F.inviter.name);
  return `<section class="panel invite" role="region" aria-label="Friend invite"><h3>Friend invite</h3>
    <p><b>${n}</b> invited you. Join to see each other's ${WHAT_SHARED}. Nothing else is shared, and you can stop any time in Settings.</p>
    <div class="row"><button type="button" onclick="joinInvite()">Join ${n}</button><button type="button" class="ghost" onclick="skipInvite()">No thanks</button></div></section>`;
}
function friendsBlock() {
  if (!F.ready) return '';
  const ws = weekStart(today()), wk = s => s && s.week_start === ws ? s.sessions : -1;
  const list = F.board.slice().sort((a, b) => wk(b.stats) - wk(a.stats) || ((b.stats || {}).streak || 0) - ((a.stats || {}).streak || 0));
  if (!list.length) return `<section class="panel friends"><h3>Friends</h3><div class="empty"><p><b>Keep each other going</b>Invite a friend and you'll both see each other's ${WHAT_SHARED}. Nothing else.</p>
    <button type="button" class="ghost sm" onclick="openInvite()">Invite a friend</button></div></section>`;
  const me = { name: 'You', initial: D.profile.display_name || 'Y', me: true, stats: myStats() };
  const hidden = D.profile.share_with_friends ? '' : `<p class="muted fhid">Friends can't see you. <button type="button" class="link" onclick="setShare(true)">Share my week</button></p>`;
  return `<section class="panel friends"><h3>Friends <small>this week</small></h3>${hidden}<div class="flist">${friendRow(me)}${list.map(friendRow).join('')}</div>
    <button type="button" class="link" onclick="openInvite()">Invite a friend</button></section>`;
}
function friendsSettings() {
  if (!F.ready) return '';
  return `<div class="panel" id="set-friends"><h3>Friends</h3>
    <label class="optin"><input type="checkbox" ${D.profile.share_with_friends ? 'checked' : ''} onchange="setShare(this.checked, true)"><span>Share my ${WHAT_SHARED} with friends</span></label>
    ${F.board.map(f => `<div class="srow"><span>${esc(f.name)}${f.sharing ? '' : ' <small class="muted">not sharing</small>'}</span><button type="button" class="link" onclick="removeFriend('${f.friend_id}')">Remove</button></div>`).join('') || '<p class="muted">No friends yet.</p>'}
    <button type="button" class="wide ghost" onclick="openInvite()">Invite a friend</button></div>`;
}

window.openInvite = () => {
  const go = () => openModal(`<h2>Invite a friend</h2>
    <p class="muted">Send this link. When they join, you'll both see each other's ${WHAT_SHARED}. Nothing else is shared.</p>
    <label>Your invite link<input id="invlink" readonly value="${esc(inviteLink())}" onclick="this.select()"></label>
    <div class="row"><button type="button" onclick="copyInvite()">Copy link</button>${navigator.share ? '<button type="button" class="ghost" onclick="shareInvite()">Share…</button>' : ''}</div>
    <p class="muted small">Anyone with this link can join you. <button type="button" class="link" onclick="newInviteLink()">Make a new link</button> (the old one stops working)</p>`);
  if (D.profile.share_with_friends) return go();
  run(async () => { await saveShare(true); }).then(go); // inviting means sharing; the switch in Settings turns it off
};
window.copyInvite = async () => {
  const i = $('#invlink'); i.select();
  try { await navigator.clipboard.writeText(i.value); toast('Link copied'); } catch { document.execCommand('copy'); toast('Link copied'); }
};
window.shareInvite = () => navigator.share({ title: 'Fit Quest', text: 'Train with me on Fit Quest', url: inviteLink() }).catch(() => {});
window.newInviteLink = () => run(async () => {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(5)), b => b.toString(16).padStart(2, '0')).join('');
  const r = await sb.from('profiles').update({ invite_code: code }).eq('user_id', user.id); if (r.error) throw r.error;
  D.profile.invite_code = code; toast('New link made'); openInvite();
});
async function saveShare(on) {
  const r = await sb.from('profiles').update({ share_with_friends: on }).eq('user_id', user.id); if (r.error) throw r.error;
  D.profile.share_with_friends = on; if (on) syncShared();
}
window.setShare = (on, inSettings) => run(async () => { await saveShare(on); toast(on ? 'Friends can see your week' : 'Friends can no longer see your week'); if (inSettings) settings(); });
window.joinInvite = () => run(async () => {
  const { code, name } = F.inviter;
  const r = await sb.rpc('accept_invite', { code }); if (r.error) throw r.error;
  localStorage.removeItem(INVITE_KEY); D.profile.share_with_friends = true;
  await loadFriends(); syncShared(); toast(`You and ${name} are now friends`);
});
window.skipInvite = () => { localStorage.removeItem(INVITE_KEY); F.inviter = null; render(); };
window.removeFriend = id => {
  const f = F.board.find(x => x.friend_id === id); if (!f || !confirm(`Remove ${f.name} from your friends? You'll stop seeing each other.`)) return;
  run(async () => { const r = await sb.rpc('remove_friend', { fid: id }); if (r.error) throw r.error; F.board = F.board.filter(x => x.friend_id !== id); settings(); });
};
