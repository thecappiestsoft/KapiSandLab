/* CappySandLab – zadanie dla klasy (dodatek): każdy telefon ma własną tablicę, a wspólny ekran pokazuje, ile osób rozwiązało zadanie i różne rozwiązania.
   Bez otwartego pokoju ten plik z niczym się nie łączy. Połączenie: js/kapi-room.js (kopia modułu CappyRoom, nie zmieniać tutaj). */
(function () {
'use strict';
const KS = window.KS, KR = window.CappyRoom, L = KS.L, h = KS.h, A = KS.app, IO = KS.io, $ = id => document.getElementById(id), HASH = location.hash, GONE = ['ended', 'kicked', 'left', 'replaced'], SHOW = 6;
let host = null, guest = null, busy = false, msg = '', parts = [], pick = KS.LEVELS[0].id, joining = false, langSent = '';
let G = null;                      // wspólny ekran: {id, phase, lv | world, res:{osoba:{s,px}}, boards:[{who,s,px,g}]}
let R = null, last = '', hostLang = '', best = null; // telefon: bieżąca runda i własny najlepszy wynik

const opts = () => {
  const q = new URLSearchParams(location.search), o = { app: 'cappysandlab', lang: KS.lang, nicks: 'generated' };
  if (!/^https?:$/.test(location.protocol)) o.joinUrl = 'https://app.cappysoft.pl/CappySandLab/';
  if (/^\d+$/.test(q.get('broker') || '')) { o.brokers = ['ws://127.0.0.1:' + q.get('broker')]; o.rtc = false; } // testy: tools/room-test.js
  if (q.has('local')) o.local = true;                                                                              // karty jednej przeglądarki, bez internetu
  return o;
};
const problem = () => KR ? KR.support() : 'unsupported';
const say = t => { msg = t || ''; const e = $('roomMsg'); if (e) e.textContent = msg; }, err = e => say(KR ? KR.errorText(e, KS.lang) : 'CappyRoom');
const drop = () => { parts.forEach(p => p.destroy()); parts = []; };
const btn = (t, f, c) => h('button', { class: 'btn ' + (c || ''), onclick: () => { KS.sound.click(); f(); } }, L(t));
/* zadanie rundy: z listy gry albo ułożone w edytorze */
const levelOf = g => { if (!g) return null; if (g.world) { const w = IO.clean(g.world); return w.task && w.task.goals.length && w.task.jars.length ? Object.assign({}, w.task, { id: 'task' + g.id, world: w }) : null; } return KS.LEVELS.find(l => l.id === g.lv) || null; };
const startOf = lv => { if (!lv.world) return KS.startLevel(lv, 5); const sim = new KS.Sim(KS.W, KS.H, lv.world.subs, lv.world.rules, 5); IO.apply(sim, lv.world); return { sim, capy: lv.world.capy ? new KS.Capy(...lv.world.capy) : null }; };
const picture = lv => { const s = startOf(lv); return KS.thumb(s.sim, s.capy); };
/* cudza tablica: sama siatka pikseli, substancje bierzemy z zadania; IO.clean pilnuje poprawności */
const board = (lv, g) => { try { const s = startOf(lv), w = IO.clean(Object.assign(IO.pack(s.sim, null), { grid: g })); IO.apply(s.sim, w); return KS.thumb(s.sim, null); } catch (e) { return null; } };
const titleOf = lv => L(lv.title) || L('Zadanie od nauczyciela|Teacher’s challenge');

/* ---- wspólny ekran ---- */
const people = () => host ? host.people.filter(p => !p.pilot && (p.online || (G && G.res[p.id]))) : [];
const tally = () => { const P = people(), n = [0, 0, 0, 0]; P.forEach(p => { const r = G.res[p.id]; n[r ? r.s : 0]++; }); return { n, of: P.length, done: n[1] + n[2] + n[3] }; };
const open = async () => { if (busy) return; if (problem()) return err(problem()); busy = true; say(L('Otwieram pokój…|Opening the room…')); try { const r = await KR.create(opts()); msg = ''; useHost(r); } catch (e) { err(e); } busy = false; };
const useHost = r => {
  host = r; const d = r.hostData; if (d && d.id && d.res) try { if (levelOf(d)) G = d; } catch (e) { /* uszkodzony zapis */ }
  r.on('people status', () => { progress(); mine(); }); r.on('message', got); r.on('end', () => { host = null; G = null; redraw(); nav(); }); publish(); nav(); KS.show('klasa');
};
const got = m => {
  const d = m.data && typeof m.data === 'object' ? m.data : {}, lv = G && levelOf(G), px = Math.round(+d.px); if (!G || G.phase !== 'work' || d.id !== G.id) return m.reject('closed'); if (m.type !== 'won' || !(px >= 0 && px <= lv.budget[0])) return m.reject('invalid');
  const s = lv.quiz ? Math.max(1, Math.min(3, Math.round(+d.s) || 1)) : KS.stars(lv, px), old = G.res[m.person.id];
  if (!old || s > old.s || (s === old.s && px < old.px)) {
    G.res[m.person.id] = { s, px };
    if (typeof d.g === 'string' && d.g.length < 20000 && !lv.quiz) { G.boards = G.boards.filter(b => b.who !== m.person.id).concat({ who: m.person.id, s, px, g: d.g }).sort((a, b) => b.s - a.s || a.px - b.px).slice(0, SHOW); }
  }
  m.reply(true); host.setHostData(G); mine(); progress();
};
const mine = () => { if (host) for (const p of host.people) host.setData(p.id, { id: G ? G.id : 0, best: G && G.res[p.id] || null }); };
const publish = () => { if (!host) return; langSent = KS.lang; host.setHostData(G); host.setState(G ? { lang: KS.lang, id: G.id, phase: G.phase, lv: G.lv, world: G.world, sum: G.phase === 'end' ? tally() : null } : { lang: KS.lang, phase: 'lobby' }); mine(); };
const begin = x => { G = Object.assign({ id: Date.now(), phase: 'work', res: {}, boards: [] }, x); publish(); KS.show('klasa'); };
const finish = () => { G.phase = 'end'; publish(); redraw(); };

const NAMES = ['jeszcze bez rozwiązania|not solved yet', '1 gwiazdka|1 star', '2 gwiazdki|2 stars', '3 gwiazdki|3 stars'];
const chart = () => h('ul', { class: 'tally' }, [3, 2, 1, 0].map(k => h('li', { 'data-k': k }, h('span', null, L(NAMES[k])), h('i', null, h('u', { class: 's' + k })), h('b'))));
const fill = (root, t) => root.querySelectorAll('.tally li').forEach(li => { const n = t.n[+li.dataset.k] || 0; li.querySelector('u').style.width = (t.of ? 100 * n / t.of : 0) + '%'; li.lastChild.textContent = n; });
const progress = () => { const el = $('roundBox'); if (!host || !G || !el) return; const t = tally(); fill(el, t); $('roundSum').textContent = `${t.done} / ${t.of}`; };
const chooser = () => {
  const lv = KS.LEVELS.find(l => l.id === pick), prev = h('div', { class: 'pickPrev' }, picture(lv), h('p', null, L(lv.goal)));
  return h('div', { class: 'card pick' }, h('h3', null, L(G ? 'Następne zadanie|Next challenge' : 'Wybierz zadanie|Choose a challenge')),
    h('select', { 'aria-label': L('Zadanie|Challenge'), onchange: e => { pick = e.target.value; redraw(); } }, KS.CHAPTERS.map(([n], c) => h('optgroup', { label: L(n) }, KS.LEVELS.filter(l => l.ch === c).map(l => h('option', { value: l.id, selected: l.id === pick }, `${KS.LEVELS.indexOf(l) + 1}. ${L(l.title)}`))))), prev,
    h('div', { class: 'row' }, btn('Wyślij na telefony|Send to the phones', () => { const i = KS.LEVELS.indexOf(lv); pick = (KS.LEVELS[i + 1] || lv).id; begin({ lv: lv.id }); }, 'main')),
    h('p', { class: 'small' }, L('Własne zadanie ułożysz w zakładce Reguły → Zadanie dla klasy.|You can build your own under Rules → Class challenge.')));
};
const round = () => {
  const lv = levelOf(G), work = G.phase === 'work';
  return h('div', { class: 'card', id: 'roundBox' }, h('h2', null, titleOf(lv)), h('p', { class: 'lead' }, L(lv.goal)), h('p', { class: 'big' }, h('b', { id: 'roundSum' }), ' ', L('osób ma rozwiązanie|people have solved it')), chart(),
    work ? h('div', { class: 'row' }, btn('Zakończ i omów|Finish and discuss', finish, 'main')) : [
      lv.lesson && h('p', { class: 'lesson' }, h('b', null, L('Co się stało? |What happened? ')), L(lv.lesson)),
      G.boards.length > 0 && h('h3', null, L('Rozwiązania z telefonów|Solutions from the phones')), G.boards.length > 0 && h('div', { class: 'cards' }, G.boards.map(b => { const c = board(lv, b.g); return c && h('figure', null, c, h('figcaption', null, KS.starRow(b.s), ` ${b.px} px`)); }))]);
};
const hostPage = el => {
  if (!host) return el.replaceChildren(h('header', { class: 'ph' }, h('h2', null, L('Zadanie dla całej klasy|A challenge for the whole class')), h('p', null, L('Wszyscy dostają to samo zadanie na telefon i rozwiązują je na własnej tablicy. Tutaj widać, ile osób ma już rozwiązanie, a na koniec także różne pomysły i wyjaśnienie. Szybkość nie ma znaczenia.|Everyone gets the same challenge on their phone and solves it on their own board. This screen shows how many people have solved it and, at the end, different ideas and the explanation. Speed does not matter.')),
    h('div', { class: 'row' }, btn('Otwórz pokój|Open a room', open, 'main'), btn('Mam kod pokoju|I have a room code', showJoin)), h('p', { class: 'small' }, L('Pokój potrzebuje internetu. Bez kont i nazwisk: pseudonimy są losowane. Reszta gry działa jak dotąd, także bez sieci.|The room needs the internet. No accounts or names: nicknames are drawn. The rest of the game works as before, also offline.')), h('p', { id: 'roomMsg', class: 'rmsg', role: 'alert' }, msg)));
  const hk = h('div', { class: 'kr' }), pk = h('div', { class: 'kr' });
  el.replaceChildren(h('div', { class: 'klasa' }, h('div', { class: 'col' }, G && round(), (!G || G.phase === 'end') && chooser()), h('aside', { class: 'card' }, h('details', { open: !G }, h('summary', null, L('Dołączanie|Joining') + ': ' + host.displayCode), hk), h('details', null, h('summary', null, L('Osoby w pokoju|People in the room')), pk), h('p', { id: 'roomMsg', class: 'rmsg', role: 'alert' }, msg))));
  parts.push(KR.ui.host(hk, host, { lang: KS.lang }), KR.ui.people(pk, host, { lang: KS.lang })); progress();
};
const nav = () => { document.body.classList.toggle('has-room', !!host); const b = document.querySelector('#nav [data-v=klasa]'); if (b) b.lastChild.textContent = host ? host.displayCode : ''; };

/* ---- telefon ---- */
function showJoin() { if (problem()) return err(problem()); joining = true; KS.show('klasa'); }
const joinPage = el => { const k = h('div', { class: 'kr' }); el.replaceChildren(h('div', { class: 'card' }, h('h2', null, L('Mam kod pokoju|I have a room code')), k, h('div', { class: 'row' }, btn('Wróć|Back', () => { joining = false; redraw(); })))); parts.push(KR.ui.join(k, opts(), { lang: KS.lang, onJoin: useGuest })); };
const useGuest = r => { guest = r; joining = false; document.body.classList.add('is-guest'); r.on('state data status end', compose); compose(); };
const compose = () => {
  const s = guest.state || {}, over = GONE.includes(guest.status), k = JSON.stringify([over, s.id, s.phase]);
  if (['pl', 'en'].includes(s.lang) && s.lang !== hostLang) { hostLang = s.lang; if (KS.lang !== s.lang) { KS.store.lang = s.lang; KS.setLang(); } }
  const d = guest.data; if (d && s.id && d.id === s.id && d.best) best = Object.assign({ id: s.id }, d.best);
  if (k !== last) {
    last = k; R = null; if (!over && s.id && ['work', 'end'].includes(s.phase)) try { const lv = levelOf(s); if (lv) R = { id: s.id, phase: s.phase, lv, sum: s.sum }; } catch (e) { /* nieznane zadanie */ }
    if (R && R.phase === 'work') KS.playLevel(R.lv); else KS.show('klasa');
  }
  bar();
};
const bar = () => { const b = $('roomBar'); if (!guest || !b) return; const own = R && best && best.id === R.id ? best : null; b.replaceChildren(h('b', null, R ? titleOf(R.lv) : 'CappySandLab'), own ? KS.starRow(own.s) : '', h('button', { class: 'btn', onclick: leave }, L('Wyjdź|Leave'))); };
const guestPage = el => {
  const over = GONE.includes(guest.status), own = R && best && best.id === R.id ? best : null, c = R && chart();
  el.replaceChildren(h('div', { class: 'card' }, ...(R ? [h('h2', null, titleOf(R.lv)), own ? h('p', null, L('Twój wynik|Your result') + ': ', KS.starRow(own.s, 'big')) : h('p', null, L('Tym razem bez rozwiązania. Zobacz pomysły na wspólnym ekranie.|No solution this time. See the ideas on the shared screen.')), R.lv.lesson && h('p', null, L(R.lv.lesson)), h('h3', null, L('Cała klasa|The whole class')), c]
    : [h('h2', null, over ? (guest.status === 'replaced' ? KR.errorText('replaced', KS.lang) : L('Pokój jest zamknięty|The room is closed')) : L('Jesteś w pokoju|You are in the room')), !over && h('p', null, L('Zaraz przyjdzie zadanie. Rozwiążesz je na własnej tablicy.|A challenge will arrive soon. You will solve it on your own board.'))]).filter(Boolean)));
  if (c && R.sum && Array.isArray(R.sum.n)) fill(el, { n: R.sum.n.map(Number), of: +R.sum.of || 0 });
};
const leave = () => { try { guest.leave(); } catch (e) { /* już rozłączony */ } history.replaceState(null, '', location.pathname + location.search); location.reload(); };
/* wygrana na telefonie: wysyłamy wynik i siatkę tablicy; po przerwie w sieci próbujemy dalej */
const won = (n, px) => {
  if (!R || R.phase !== 'work') return; const id = R.id, m = { id, s: n, px, g: IO.pack(A.sim, null).grid }; if (m.g.length >= 20000) delete m.g; if (!best || best.id !== id || n > best.s) best = { id, s: n, px };
  const go = k => { if (R && R.id === id && R.phase === 'work') guest.send('won', m).catch(() => { if (k) setTimeout(() => go(k - 1), 3000); }); }; go(20); bar();
};

/* ---- wspólne ---- */
const redraw = () => { if (A.view === 'klasa') KS.pages.klasa($('page')); };
KS.pages.klasa = el => { drop(); if (guest) guestPage(el); else if (joining) joinPage(el); else hostPage(el); if (host && langSent !== KS.lang) publish(); bar(); nav(); };
KS.room = {
  won, nav, get host() { return host; }, get guest() { return guest; }, get game() { return G; }, get round() { return R; },
  get playing() { return !!R; },
  sendWorld: o => begin({ world: o }), leavePage: drop,
  lang: () => { if (host && langSent !== KS.lang) publish(); bar(); },
  boot: async () => {
    if (problem()) return; try { const r = await KR.resumeHost(opts()); if (r) return useHost(r); const g = await KR.resumeJoin(opts()); if (g) return useGuest(g); } catch (e) { msg = KR.errorText(e, KS.lang); KS.show('klasa'); }
    if (KR.parseJoin(HASH)) { history.replaceState(null, '', location.pathname + location.search + HASH); showJoin(); }
  }
};
})();
