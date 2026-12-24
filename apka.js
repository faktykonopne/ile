/* Ekran, głos i kamera. Zasady gier siedzą w gry.js, rozumienie mowy w logika.js, a wielkie litery w kroj.js */
{
'use strict';
const L = window.Logika, R = window.Gry;
const $ = id => document.getElementById(id);
const wait = ms => new Promise(r => setTimeout(r, ms));
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const INK = '#0b0b0c', CHROME = '#e6e8ed';
const COLORS = [['Żółty', '#ffe600'], ['Niebieski', '#00b7ff'], ['Czerwony', '#ff4b3e'], ['Zielony', '#35e06f'],
  ['Różowy', '#ff5fc8'], ['Fioletowy', '#a56bff'], ['Srebrny', '#e8e8ed'], ['Pomarańczowy', '#ff8a00']];
const HEARS = !!(navigator.mediaDevices && window.AudioWorkletNode && window.Worker && window.WebAssembly);
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const INSIDE = /FBA[NV]|Instagram|; wv\)/.test(navigator.userAgent);              // strona otwarta wewnątrz Messengera i podobnych
/* Safari na iPhonie urywa mikrofon, gdy telefon mówi, dlatego przed mówieniem trzeba go zamknąć i potem otworzyć od nowa.
   Inne przeglądarki na iPhonie przy każdym otwarciu pokazują komunikat, więc tam mikrofon zostaje otwarty, dopóki działa. */
const SHUT = IOS && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(navigator.userAgent);

/* ---------- Pamięć: zamknięta karta albo padnięty telefon nie kasują gry ---------- */

const KEY = 'ile';
const player = (c, id) => ({ id, name: '', c, wins: 0 });
/* first: kto zaczyna następną grę (id). Gra ma swoją listę miejsc (`who`), więc kto wyszedł, zostaje w historii rzutów. */
let S = { players: [player(0, 1), player(1, 2)], kind: '301', kinds: { 501: '301' }, first: 0, talk: true, watch: false, mode: 'voice', game: null, prev: null, at: 0 };
function save() {
  S.at = Date.now();
  if (S.game) for (const q of S.game.who) { const p = S.players.find(x => x.id === q.id); if (p) q.name = p.name; }
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* tryb prywatny: gramy bez pamięci */ }
}
function load(hot) {
  let old = hot && hot.players ? hot : null;
  if (!old) try { old = JSON.parse(localStorage.getItem(KEY)); } catch { /* jw. */ }
  if (!old || !Array.isArray(old.players) || !old.players.length) return;
  S = Object.assign(S, old);
  S.players.forEach((p, i) => { p.id = p.id || i + 1; });
  if (S.target) {                                  // zapis sprzed nowych gier: było tylko 301 i 501
    S.kind = String(S.target);
    const g = renew(S.game);
    if (g) S.first = S.players[(g.first + 1) % g.n].id;
    S.game = g;
    S.prev = null;
    delete S.target;
  }
  if (!R.GAMES[S.kind]) S.kind = '301';
  if (S.game && !R.GAMES[S.game.kind]) S.game = null;
  if (Date.now() - S.at > 12 * 3600e3) {          // imiona zostają, wczorajsza gra nie
    S.game = S.prev = null;
    S.players.forEach(p => { p.wins = 0; });
  }
}
/* Gra zaczęta w starej wersji idzie dalej, już z podwójną na koniec. Skończona wtedy bez podwójnej nie wraca. */
function renew(g) {
  if (!g || g.n !== S.players.length || !g.turns.length || !R.GAMES[g.target]) return null;
  const turns = g.turns.map(({ p, pts, said, bust, darts, cut }) => Object.assign({ p, pts: bust ? said : pts, darts: darts || null }, cut ? { cut } : {}));
  const end = turns[turns.length - 1].p, done = g.target === g.turns.reduce((s, t) => s + (t.p === end ? t.pts : 0), 0);
  return done ? null : Object.assign(R.newGame(g.target, g.n, g.first), { turns, who: seats() });
}
const seats = () => S.players.map(({ id, name, c }) => ({ id, name, c }));

/* U: to, co widać teraz. `flow` rośnie przy każdej nowej akcji, a kroki starej akcji same się urywają.
   phase: idle (czeka na wynik), listen (słyszy), tally (zapisuje), quiz (pyta „double czy fura?”).
   `asked`: ktoś pacnął albo telefon zapytał, więc następne słowa są do niego. `touch`: słuch dopiero się pobiera, na razie gramy palcem. */
const U = { view: 'setup', phase: 'idle', turn: null, was: null, news: null, quiz: null, edit: null, mark: -1, fixed: false, count: 0, live: null, said: '', note: '', aim: null, asked: false, touch: false, deaf: false, naming: false, names: '', namesNote: '', drop: 0, redone: false, seen: 0 };
let flow = 0;

const title = q => q.name.trim() || COLORS[q.c][0];
const name = p => title(S.game.who[p]), color = p => COLORS[S.game.who[p].c][1];
const freeColor = () => COLORS.findIndex((_, c) => !S.players.some(p => p.c === c));
const rules = () => R.GAMES[S.game.kind], state = () => R.run(S.game);
const voiceWanted = () => HEARS && S.mode === 'voice' && !U.deaf;
const byVoice = () => voiceWanted() && !U.touch;
const over = () => state().win >= 0;
/* Tuż po odczytaniu wystarczy „nie, dwadzieścia osiem”, żeby poprawić zapisany wynik, bo nikt następny nie zdążył jeszcze rzucić.
   `turn`: ta kolejka, `until`: do kiedy, liczone od chwili, w której telefon znów słucha. Pacnięcie daje ten czas od nowa.
   `early`: wynik padł zaraz po poprzednim, więc to może być poprawka, której początek zagłuszył telefon.
   `heard`: kiedy telefon zaczął po nim słuchać. Po dwunastu sekundach następna osoba mogła już rzucić. */
let fresh = null, mends = 0;
const last = (k = 1) => S.game.turns[S.game.turns.length - k];
const mendable = () => !!fresh && !!S.game && last() === fresh.turn, mending = () => mendable() && performance.now() < fresh.until;
const soon = () => mendable() && performance.now() - fresh.heard < L.RULE.MEND * 1000, late = () => fresh.heard > 0 && performance.now() - fresh.heard > (L.RULE.MEND + L.RULE.THINK) * 1000;
function mendOn() {
  fresh.heard = fresh.heard || performance.now();
  fresh.until = performance.now() + L.RULE.MEND * 1000;
  setTimeout(draw, L.RULE.MEND * 1000 + 50);      // potem znika podpowiedź
}

/* ---------- Wielkie litery i liczby ---------- */

const TILT = Math.tan(5 * Math.PI / 180);
/* Słowo na całe miejsce, jakie ma ten element. `drips`: czy cieknie z niego farba, `steady`: stałe miejsce na cyfrę, żeby licznik nie skakał. */
function big(svg, text, { drips = false, steady = false } = {}) {
  text = String(text);
  const r = svg.getBoundingClientRect(), key = [text, drips, r.width | 0, r.height | 0].join('|');
  if (svg.dataset.key === key) return;
  svg.dataset.key = key;
  const plain = Kroj.word(text), w = Math.max(plain.w, steady ? text.length * 584 - 44 : 0), under = drips ? 130 : 0;
  const tall = text === '●' ? 1000 : Math.round(Math.min(2700, Math.max(900, r.width ? r.height / r.width * w - w * TILT - under : 0))), word = Kroj.word(text, tall);
  svg.setAttribute('viewBox', `${(plain.w - w) / 2} ${Math.round(-w * TILT)} ${w} ${Math.round(tall + w * TILT + under)}`);
  svg.setAttribute('aria-label', text);
  svg.innerHTML = `<g transform="skewY(-5)"><path fill-rule="evenodd" d="${word.d}"/>${drips ? runs(text, word.feet, tall) : ''}</g>`;
}
/* Zacieki. Dla tej samej liczby zawsze takie same, żeby ekran nie tańczył przy każdym rysowaniu. */
function runs(text, feet, tall) {
  let seed = [...text].reduce((s, c) => Math.imul(s, 31) + c.charCodeAt(0) | 0, 7), out = '';
  const most = innerHeight > innerWidth ? 210 : 150;                                           // w poziomie słowa są tuż pod liczbą
  const rnd = () => { seed = Math.imul(seed, 1103515245) + 12345 | 0; return (seed >>> 16 & 32767) / 32768; };
  for (const [a, b] of feet) for (let x = a + 34 + rnd() * 90; ; x += 130 + rnd() * 260) {
    const w = Math.round(22 + rnd() * 20), s = Math.round(16 + w * 0.35), r = Math.round(w * 0.6), down = Math.max(0, Math.round(32 + rnd() ** 2 * most - s));
    if (x + w + s > b) break;                      // farba zbiera się pod literą, schodzi łukiem i kończy się kroplą
    out += `<path class="ciek" d="M${Math.round(x) - s} ${tall - 6}h${w + 2 * s}q${-s} 2 ${-s} ${s + 8}v${down}a${r} ${r} 0 1 1 ${-w} 0v${-down}q0 ${-s - 6} ${-s} ${-s - 8}Z"/>`;
  }
  return out;
}
/* Długie imię maleje, zamiast się urywać, ale nie poniżej `min`, bo wtedy i tak nikt go nie przeczyta. */
function fit(el, text = el.textContent, min = 0) {
  el.textContent = text;
  el.style.fontSize = '';
  el.classList.toggle('acc', /\p{Lu}\p{M}/u.test(String(text).normalize('NFD')));
  if (el.scrollWidth <= el.clientWidth) return;
  const s = getComputedStyle(el), pad = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight), k = (el.clientWidth - pad) / (el.scrollWidth - pad);
  el.style.fontSize = `${Math.max(min, parseFloat(s.fontSize) * k * 0.97)}px`;
}
/* To samo dla pola, w które się pisze. Nie każda przeglądarka mówi, jak szeroki jest jego tekst, więc mierzy go linijka. */
const ruler = document.createElement('canvas').getContext('2d');
function fitInput(f) {
  f.style.fontSize = '';
  const s = getComputedStyle(f), size = parseFloat(s.fontSize), room = f.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 2;
  ruler.font = `400 ${size}px ${s.fontFamily}`;
  const k = room / ruler.measureText(f.value || f.placeholder).width;
  if (k < 1) f.style.fontSize = `${Math.max(16, size * k)}px`;                           // przy mniejszej literze iPhone przybliża całą stronę
}
const CROWN = 'M18 128C14 92 9 62 6 30 30 50 46 68 62 88 74 60 88 32 106 6 120 36 132 62 146 86 164 66 184 48 212 26 206 62 202 94 200 126 140 116 78 118 18 128Z';

/* ---------- Tarcza ---------- */

const ORDER = L.ORDER;
/* Pierścienie od środka: [promień, mnożnik, stałe punkty]. Podwójne i potrójne są tu grubsze niż naprawdę,
   żeby dało się w nie trafić palcem, a obręcz z numerami działa jak zwykłe pole. */
const RINGS = [[20, 1, 50], [41, 1, 25], [66, 1], [102, 3], [125, 1], [161, 2], [198, 1]];
/* Tarcza w trybie głosowym tylko pokazuje, więc zwykłe pola mają więcej miejsca na znacznik rzutki. */
const SHOWN = [[19, 1, 50], [38, 1, 25], [75, 1], [101, 3], [140, 1], [165, 2], [198, 1]];
const spot = (r, deg) => [+(r * Math.cos(deg * Math.PI / 180)).toFixed(2), +(r * Math.sin(deg * Math.PI / 180)).toFixed(2)];
const segment = (i, k, Q) => {
  const a = i * 18 - 99, b = a + 18, r = Q[k][0], q = k ? Q[k - 1][0] : 0;
  return Q[k][2]
    ? `M${-r} 0A${r} ${r} 0 1 1 ${r} 0A${r} ${r} 0 1 1 ${-r} 0Z` + (q ? `M${-q} 0A${q} ${q} 0 1 0 ${q} 0A${q} ${q} 0 1 0 ${-q} 0Z` : '')
    : `M${spot(r, a)}A${r} ${r} 0 0 1 ${spot(r, b)}L${spot(q, b)}A${q} ${q} 0 0 0 ${spot(q, a)}Z`;
};
const piece = (i, k, Q, on) => `<path class="segment${on ? ' on' : on === false ? ' off' : ''}" d="${segment(i, k, Q)}"/>`;
const rimNumber = (i, Q, on) => { const [x, y] = spot((Q[5][0] + Q[6][0]) / 2, i * 18 - 90); return `<text class="nr${on ? ' on' : ''}" x="${x}" y="${y}" dy=".4em">${ORDER[i]}</text>`; };
/* Jeden kolor farby: pola na zmianę pełne i puste, a na pierścieniach odwrotnie, jak odbite z szablonu. */
function drawBoard(svg, Q = RINGS) {
  let out = '';
  ORDER.forEach((v, i) => {
    for (let k = 2; k < 6; k++) out += piece(i, k, Q, (i % 2 === 0) === (Q[k][1] === 1) ? undefined : false);
    out += rimNumber(i, Q);
  });
  svg.innerHTML = `<g class="baza">${out}${piece(0, 1, Q, false)}${piece(0, 0, Q)}</g><path class="cel"/><g class="wbite"></g>`;
}
const onBoard = (svg, marks) => { svg.querySelector('.wbite').innerHTML = marks; svg.toggleAttribute('data-dim', !!marks); };

/* Środek pola. Kilka rzutek w tym samym polu rozsuwa się, żeby żadna nie zniknęła, a pudła lądują obok tarczy. */
function place(d, j, n, Q, up = 5) {
  if (!d.v) return [[177, 177], [-177, 177], [-177, -177]][j];
  const mid = k => (Q[k][0] + Q[k - 1][0]) / 2;
  const gap = 35;
  if (d.v > 20) return [(j - (n - 1) / 2) * gap, d.v === 25 ? -mid(1) : 0];
  const inner = d.m === 1 && n > 1 && j === n - 1;                  // zwykłe pole jest po obu stronach potrójnego
  const r = mid(inner ? 2 : [0, 4, 5, 3][d.m]) - (d.m === 2 ? up : 0), side = inner ? 0 : (j - ((d.m === 1 && n > 1 ? n - 1 : n) - 1) / 2) * gap;
  const a = ORDER.indexOf(d.v) * Math.PI / 10;
  return [r * Math.sin(a) + side * Math.cos(a), side * Math.sin(a) - r * Math.cos(a)];
}
/* Numerek rzutki: pełny siedzi na pewno, pusty mógł trafić właśnie tu. */
const pin = (at, n, sure) => `<g class="pin${sure ? '' : ' maybe'}" transform="translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})"><circle r="17"/><text dy=".4em">${n}</text></g>`;
const lit = (d, Q) => { const i = Math.max(0, ORDER.indexOf(d.v)); return d.v > 20 ? piece(0, d.v === 25 ? 1 : 0, Q, true) : (d.m === 1 ? [2, 4] : [d.m === 2 ? 5 : 3]).map(k => piece(i, k, Q, true)).join(''); };
const rim = (v, Q) => { const i = ORDER.indexOf(v); return i < 0 ? '' : piece(i, 6, Q, true) + rimNumber(i, Q, true); };
const once = (list, key) => list.filter((x, i) => list.findIndex(y => key(y) === key(x)) === i);
/* Rzutki 1, 2 i 3 na tarczy: reszta przygasa, trafione pola są białe. `sure`: ktoś je wymienił, a nie podał samej sumy. */
function hitsOn(darts, sure, Q) {
  const marks = darts.flatMap((d, i) => [d, ...(d.or || [])].map(f => ({ m: f.m, v: f.v, n: i + 1, sure: sure && !d.or })));
  const same = x => marks.filter(y => y.m === x.m && y.v === x.v), hit = marks.filter(x => x.v);
  return once(hit, x => x.m + '/' + x.v).map(x => lit(x, Q)).join('') + once(hit, x => x.v).map(x => rim(x.v, Q)).join('')
    + marks.map(x => pin(place(x, same(x).indexOf(x), same(x).length, Q), x.n, x.sure)).join('');
}
/* W co celować. Bez numerków, bo to jeszcze nie są trafienia. Przy „dowolnym double” cały pierścień i czerwony środek. */
function aimsOn(darts, Q) {
  const fields = once(darts, d => d.v).filter((d, _, all) => d.v !== 25 || !all.some(q => q.v === 50)), all = darts.map(d => lit(d, Q)).join('');
  if (fields.length > 3 && darts.every(d => d.m > 1 || d.v === 50)) return all;
  return all + fields.map(d => { const [x, y] = place(d, 0, 1, Q, 0), thin = d.m > 1 || d.v === 25; return rim(d.v, Q) + (fields.length > 3 ? '' : `<g class="tu${thin ? ' waski' : ''}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="${thin ? 7.5 : 13}"/><circle r="${thin ? 2.6 : 4}"/></g>`); }).join('');
}

/* „3 + 6 + 9”, „T20 + 5”. Gdy nie wiadomo, które to pole, zostają same punkty. */
const listed = darts => darts.map(d => (d.v === 25 ? '25' : R.short(d))).join(' + ');
/* Rzutki z zapisanej kolejki. Gdy padła sama suma: takie, które ją najpewniej dały, a na koniec gry z podwójną na końcu, bo innej drogi nie ma. */
const dartsOf = e => e.darts || (e.shanghai ? [1, 2, 3].map(m => ({ m, v: e.goal })) : rules().group === '501' && !e.bust && e.after === 0 ? R.way(e.pts) : rules().sums ? L.likely(e.pts) : rules().fits && e.goal ? L.among(e.gain, rules().fits(e.goal)) : []);
const howCame = e => { const d = dartsOf(e); return !L.sum(d) || d.length < 2 && !(d[0].m > 1) ? '' : (e.darts ? '' : 'np. ') + listed(d); };
const named = d => { const s = R.named(d); return s[0].toUpperCase() + s.slice(1); };
const low = s => (/^(Pudło|Fura|Połowa|Trafione|Przebite|Traci|Odpada|Dobry|Za|Nie|Ostatnia|Zostaje|Razem|Reszta|Zamknięte|Zamknięty|Do|Z|Teraz|Było|Trzeba|Liczą|W)(?!\p{L})/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/* Ostatnia kolejka jednym zdaniem, żeby dało się sprawdzić, co telefon zapisał. */
function lastLine(st) {
  const e = st.log[st.log.length - 1];
  if (!e || e.void) return '';
  const news = rules().news(Object.assign({ st }, e), name), how = news.how ? low(news.how) : '', came = howCame(e);
  const what = news.past ? [news.past] : !rules().sums ? [low(news.hint), how] : e.bust ? ['fura', came || how] : came && e.darts ? [`${e.pts} = ${came}`] : [e.pts || 'pudło', came];
  return `${name(e.p)}: ${what.filter(Boolean).join(', ')}`;
}

/* ---------- Rysowanie ---------- */

const VIEWS = ['setup', 'wall', 'game', 'log', 'edit'];
let paint = null;                                  // farba, która się właśnie rozpryskuje. Ustępuje tylko nowej akcji, bo na końcu i tak rysuje wszystko od nowa
function draw() {
  if (paint && paint.flow === flow && U.view === 'game') return tune();
  paint = null;
  $('spray').hidden = true;
  for (const v of VIEWS) $(v).hidden = U.view !== v;
  if (U.view === 'game' && voiceWanted()) {        // z palca na głos przechodzimy między kolejkami, a nie w połowie
    if (ear.percent !== null) U.touch = true;
    else if (U.touch && ear.ready && !S.game.darts.length && U.phase !== 'tally' && finger === null) Object.assign(U, { touch: false, note: '' });
  }
  tune();                                          // najpierw słuch, bo ekran pokazuje, czy telefon słucha
  stayAwake();
  trail();
  $('tint').content = { setup: drawSetup, wall: drawWall, game: drawGame, log() { drawLog(); }, edit: drawEdit }[U.view]() || INK;
}

/* „W”, „i” ani „double” nie zostają same na końcu wiersza: „double 5” to jedno. */
const tied = text => text.replace(/(^|[\s„(])(\p{L}) (?=\S)/gu, '$1$2\u00a0').replace(/(double|triple) (?=\d)/gi, '$1\u00a0');
function drawSetup() {
  const G = R.GAMES[S.kind], group = R.KINDS[G.group];
  big($('gname'), G.title);
  $('rules').replaceChildren(...G.rules.concat(G.limit && G.limit(S.players.length) ? G.limited : []).map(text => make('li', { textContent: tied(text) })));
  $('kinds').hidden = !group;
  if (group && $('kinds').dataset.of !== G.group) {
    $('kinds').dataset.of = G.group;
    $('kinds').replaceChildren(...group.map(k => make('label', {}, make('input', { type: 'radio', name: 'kind', value: k, onchange() { S.kind = k; save(); draw(); } }), make('span', { textContent: R.GAMES[k].kind }))));
  }
  if (group) {
    const all = [...$('kinds').children];
    all.forEach(l => { l.style.fontSize = ''; l.firstChild.checked = l.firstChild.value === S.kind; });
    const k = Math.min(...all.map(l => (l.clientWidth - 12) / l.lastChild.offsetWidth));          // „Bez punktów” dłuższe niż „Zwykły”, a wszystkie mają być równe
    if (k < 1) { const size = parseFloat(getComputedStyle(all[0]).fontSize) * k; all.forEach(l => { l.style.fontSize = `${size}px`; }); }
  }

  const list = $('names');
  if (list.children.length !== S.players.length || S.players.some((p, i) => list.children[i].dataset.id != p.id)) {
    list.replaceChildren(...S.players.map((p, i) => {
      const li = make('li');
      li.dataset.id = p.id;
      li.style.setProperty('--c', COLORS[p.c][1]);
      li.innerHTML = `<input id="imie${i}" maxlength="14" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done">` +
        (S.players.length > 1 ? '<button type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4L16 16M16 4L4 16"/></svg><span>Usuń?</span></button>' : '');
      const [input, x] = li.children;
      input.placeholder = 'Wpisz imię';
      input.setAttribute('aria-label', `Imię, kolor ${COLORS[p.c][0].toLowerCase()}`);
      input.oninput = () => { p.name = input.value; save(); fitInput(input); starts(); };
      const next = () => [...list.querySelectorAll('input')].slice(i + 1).find(f => !f.value.trim());      // po zatwierdzeniu od razu następne puste imię, bez stukania w ekran
      input.onfocus = () => { input.enterKeyHint = next() ? 'next' : 'done'; };
      input.onkeydown = e => { if (e.key !== 'Enter') return; const f = next(); if (f) f.focus(); else input.blur(); };
      if (x) { x.setAttribute('aria-label', `Usuń: ${title(p)}`); x.onclick = () => { if (inPlay(p.id) && U.drop !== p.id) sure(p.id); else removePlayer(p.id); }; }
      return li;
    }));
  }
  S.players.forEach((p, i) => { const f = $('imie' + i); f.parentNode.toggleAttribute('data-sure', U.drop === p.id); if (f !== document.activeElement) f.value = p.name; fitInput(f); });
  $('asked').textContent = U.names || (U.naming ? (listening() ? 'Słucham…' : loading()) : U.namesNote || 'Kto gra?');
  $('say').hidden = !HEARS;
  $('say').setAttribute('aria-pressed', U.naming);
  const free = freeColor(), done = played(), here = !!S.game && !done && S.game.kind === S.kind, other = !!S.game && !done && !here, few = (G.min || 1) - S.players.length;
  $('add').hidden = free < 0 || U.naming;
  if (free >= 0) $('add').style.setProperty('--c', COLORS[free][1]);
  starts();
  $('watch').checked = S.watch;
  $('watchrow').hidden = !HEARS;
  $('talk').checked = S.talk;
  $('new').hidden = !S.game && !undoable();
  $('new').textContent = here ? 'Nowa gra' : other ? 'Wróć do gry' : done ? 'Wynik' : 'Cofnij';
  $('go').textContent = here ? 'Wróć do gry' : few > 0 ? `${G.group === 'cricket' ? G.kind : G.title}: od ${G.min} osób` : done && S.game.kind === S.kind ? 'Rewanż' : 'Gramy';
  $('go').toggleAttribute('data-long', here);
  $('go').disabled = !here && few > 0;
  $('go').style.setProperty('--c', here || few > 0 ? CHROME : COLORS[S.players[starter()].c][1]);
  return CHROME;
}
/* Kogoś z trwającej gry nie wyrzuca jedno przypadkowe dotknięcie, bo „Cofnij” go nie przywróci. Kto dopiero się dosiadł, znika od razu. */
const inPlay = id => { const g = S.game, p = g && g.turns.length && !played() ? g.who.findIndex(q => q.id === id) : -1; return p >= 0 && (!(p in g.late) || g.turns.some(t => t.p === p)); };
function sure(id) {
  U.drop = id;
  draw();
  setTimeout(() => { if (U.drop === id) { U.drop = 0; draw(); } }, 4000);
}
/* „Nowa gra” dotknięta niechcący w połowie meczu: ten sam przycisk od razu ją oddaje. */
const undoable = () => !S.game && !!S.prev && R.winner(S.prev) < 0;
/* Kto zaczyna: pierwsza osoba z listy, a w następnych grach każda po kolei. */
const starter = () => Math.max(0, S.players.findIndex(p => p.id === S.first));
function starts() {
  $('first').hidden = S.players.length < 2 || !!S.game && S.game.kind === S.kind && !played();
  fit($('firstwho'), title(S.players[starter()]));
  $('firstwho').style.setProperty('--c', COLORS[S.players[starter()].c][1]);
}

function drawWall() {
  const group = R.GAMES[S.kind].group || S.kind;
  if (!$('games').children.length) $('games').replaceChildren(...R.SHELF.map(k => {
    const G = R.GAMES[k], b = make('button', { type: 'button', onclick() { pickGame(k); } }, make('b', { className: 'wal', textContent: G.shelf || G.title }), make('span', { textContent: G.line }));
    if (G.aka) b.lastChild.append(make('small', { textContent: ` ${G.aka}` }));
    b.dataset.kind = k;
    return make('li', {}, b);
  }), legend());
  for (const b of $('games').querySelectorAll('button')) b.toggleAttribute('aria-current', b.dataset.kind === group);
}
/* Ściąga dla kogoś, kto pierwszy raz słyszy „double”: trzy małe tarcze, a na każdej tylko to jedno. */
function legend() {
  const ring = m => ORDER.map(v => lit({ m, v }, SHOWN)).join('');
  return make('li', { id: 'legend' }, make('h3', { className: 'wal', textContent: 'Ściąga' }), ...[['Double', 'Wąski pierścień na brzegu. Liczy się razy 2.', ring(2)], ['Triple', 'Wąski pierścień w środku. Liczy się razy 3.', ring(3)],
    ['Środek', 'Zielony daje 25, czerwony 50. Czerwony to też double.', lit({ m: 1, v: 25 }, SHOWN) + lit({ m: 1, v: 50 }, SHOWN)]].map(([word, text, marks]) => {
    const p = make('p', {}, make('b', { className: 'wal', textContent: word }), text);
    p.insertAdjacentHTML('afterbegin', '<svg viewBox="-200 -200 400 400" aria-hidden="true"></svg>');
    drawBoard(p.firstChild, SHOWN);
    onBoard(p.firstChild, marks);
    return p;
  }));
}
/* Kto gra w 301, po zajrzeniu do Cricketa wraca do 301, a nie do 501. */
function pickGame(k) {
  const now = R.GAMES[S.kind].group;
  if (now) S.kinds[now] = S.kind;
  if ((now || S.kind) !== k) S.kind = S.kinds[k] || k;
  U.view = 'setup';
  save();
  draw();
  $('scroll').scrollTop = $('poster').scrollTop = 0;
}

const lives = (n, of) => `<span class="lives" role="img" aria-label="życia: ${n}">${Array.from({ length: of }, (_, i) => `<u${i < n ? '' : ' class="x"'}></u>`).join('')}</span>`;
/* Zwraca kolor, którym przeglądarka ma zabarwić swój pasek. */
function drawGame() {
  const g = S.game, G = rules(), st = state(), box = $('game'), tally = U.phase === 'tally', quiz = U.phase === 'quiz', done = st.win >= 0 && !tally && !quiz;
  const mend = U.live && ['fix', 'undo'].includes(U.live.kind) && last(U.live.move ? 2 : 1);
  const p = tally ? U.turn.p : quiz ? U.quiz.turn.p : mend ? mend.p : done ? st.win : st.up;
  const voice = byVoice() || done, dark = quiz || U.phase === 'listen' || !!U.aim;
  box.dataset.phase = U.phase;
  box.toggleAttribute('data-dark', dark);
  box.toggleAttribute('data-over', done && !dark);
  box.toggleAttribute('data-live', U.live !== null);
  box.toggleAttribute('data-pad', !voice && !quiz);
  box.toggleAttribute('data-table', voice && !!G.table && !(done && !dark));
  box.style.setProperty('--c', color(p));
  $('face').hidden = !voice || quiz;
  $('pad').hidden = voice || quiz;
  $('quiz').hidden = !quiz;
  strip(st, p);                                    // przed liczbą, bo od wysokości paska zależy, ile ma ona miejsca
  if (quiz) drawQuiz(); else if (voice) drawFace(G, st, p, done, tally); else drawPad(g, G, st, p, tally);
  $('swap').hidden = !HEARS;
  $('swap').textContent = voiceWanted() ? 'Palcem' : 'Głosem';
  return dark ? INK : color(p);
}

/* Wszyscy na dole: imię, wynik i korony za wygrane gry. */
function strip(st, p) {
  const G = rules(), all = st.seats.map((_, q) => q).filter(q => st.on[q]), cols = all.length > 4 && !G.table ? Math.ceil(all.length / 2) : all.length;
  $('table').style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
  $('table').replaceChildren(...all.map(q => {
    const c = G.chip(st, q), wins = (S.players.find(x => x.id === S.game.who[q].id) || {}).wins, b = make('b'), li = make('li', { className: c.lives === 0 ? 'out' : '' }, make('span', { textContent: name(q) }), b);
    li.style.setProperty('--p', color(q));
    if (q === p) li.setAttribute('aria-current', 'true');
    b.innerHTML = (c.num ? `<i${c.on ? ' class="bron"' : ''}>${c.num}</i>` : '') + (c.n !== undefined ? c.n : '') + (c.lives !== undefined ? lives(c.lives, c.of) : '')
      + (wins ? `<span class="wins" role="img" aria-label="wygrane: ${wins}"><svg viewBox="0 0 220 134" aria-hidden="true"><path d="${CROWN}"/></svg>${wins > 1 ? wins : ''}</span>` : '');
    return li;
  }));
  $('plus').hidden = freeColor() < 0;
  /* Wynik z koroną i życiami musi się zmieścić w swojej kolumnie, a wszystkie mają być równe. Obok siebie dzieli ją z imieniem. */
  const cells = [...$('table').children], part = cells.length && getComputedStyle(cells[0]).flexDirection === 'row' ? 0.6 : 1;
  $('table').style.setProperty('--k', 1);
  $('table').style.setProperty('--k', Math.min(1, ...cells.map(li => (li.clientWidth * part - 10) / li.lastChild.offsetWidth)));
  for (const li of cells) fit(li.firstChild, undefined, 12);
}

function drawFace(G, st, p, done, tally) {
  const live = U.phase === 'listen', heard = live ? U.live : null, e = tally ? U.turn : st.log[st.log.length - 1], news = U.news;
  const V = G.view(tally && G.rounds ? U.was : st, p), pts = tally && V.pts !== undefined && e.after !== undefined ? e.after : V.pts;      // po ostatnim rzucie rundy cel jest już inny
  $('face').toggleAttribute('data-eye', cam.on);
  $('eye').toggleAttribute('hidden', !cam.on);
  $('meta').innerHTML = (V.tag ? `<small>${/^\d/.test(V.tag) ? 'runda ' : ''}${V.tag}</small>` : '') + (pts !== undefined ? `<b>${pts}<em>pkt</em></b>` : '') + (V.lives !== undefined ? lives(V.lives, V.of) : '');
  fit($('who'), name(p));                                  // na końcu, bo imię dostaje to miejsce, które zostało
  drawWords(G, st, V, { live, heard, e, news, done, tally });      // a liczba i tarcza to, które zostawią słowa
  $('hits').toggleAttribute('hidden', !!G.table);
  $('marks').hidden = !G.table;
  if (G.table) {
    $('marks').innerHTML = marksOn(st, p);
    $('marks').querySelectorAll('u').forEach(u => fit(u, undefined, 12));
  } else {
    const n = tally ? (news.from !== undefined ? U.count : news.big !== undefined ? news.big : V.big) : heard && heard.pts != null && G.sums ? heard.pts : live && G.sums ? '?' : V.big;
    if (!done || live) big($('num'), n, { drips: !tally && !live, steady: typeof n === 'number' });
    /* Na tarczy: przy zapisywaniu trafienia, potem cel, a gdy nie ma w co celować, znowu ostatnie trafienia, żeby dało się je sprawdzić. */
    const aims = !live && !tally && (G.group !== '501' || V.aims.length < 3) ? V.aims : [];
    const on = tally || !live && !aims.length ? e && !e.bust ? dartsOf(e) : [] : heard && heard.pts != null ? heard.darts || (G.sums ? L.likely(heard.pts) : []) : [];
    onBoard($('hits'), aims.length ? aimsOn(aims, SHOWN) : hitsOn(on, !!(tally || !live ? e || {} : heard || {}).darts, SHOWN));
  }
}
function drawWords(G, st, V, { live, heard, e, news, done, tally }) {
  const tip = !live && !tally && byVoice() && mending(), byWord = tip && G.group === '501' && last().dbl !== undefined, hint = $('hint');
  $('how').textContent = tied(tally ? (U.fixed ? 'Poprawione' : news.how || (e.bust ? '' : howCame(e))) : mic.busy && !mic.allowed ? 'Głos nie wychodzi z telefonu' : live ? ''
    : [lastLine(st), tip ? `Źle? Powiedz ${byWord ? `„nie, ${last().dbl ? 'fura' : 'double'}”` : '„nie” i dobry wynik'}.` : ''].filter(Boolean).join('. ').replace(/([.!?])\. /g, '$1 '));
  hint.style.fontSize = '';
  if (tally) { hint.textContent = news.hint; hint.className = news.hint.length > 13 ? 'long xl' : news.hint.length > 7 ? 'long' : ''; return; }
  hint.className = '';
  const aim = V.by && V.by <= 60 ? `${V.by} i ${name(V.prey)} spada do zera` : V.text;
  const text = heard && heard.darts ? listed(heard.darts) + (heard.darts.length < 3 ? ' + …' : '')
    : heard && U.said ? `„${U.said}”`
    : U.note || (done && !voiceWanted() ? 'Pacnij, żeby zagrać jeszcze raz' : !ear.ready || mic.tries ? loading() : !listening() && !(V.text && !live && !done) ? loading()
    : live ? (done ? 'Powiedz „dawaj”' : G.how ? (typeof G.how === 'function' ? G.how(st) : G.how) : 'Mów, np. „dwadzieścia sześć” albo „pudło”')
    : done ? 'Pacnij albo powiedz „rewanż”' : aim || (st.round === 1 ? 'Powiedz, ile wpadło, albo „pudło”' : 'Powiedz, ile wpadło'));
  hint.replaceChildren(...(listening() ? [micIcon] : []), tied(text));
  if (text === aim && !G.table) widen(hint);
}
/* W co celować, ma być widać z linii rzutu, więc krótki napis rośnie, aż wypełni wiersz, a trochę za długi maleje, żeby się w nim zmieścić.
   W poziomie nie rośnie, bo zabrałby miejsce liczbie. */
function widen(el) {
  Object.assign(el.style, { whiteSpace: 'nowrap', width: 'max-content' });
  const k = Math.min(innerHeight > innerWidth ? 1.7 : 1, 0.985 * el.parentNode.clientWidth / el.getBoundingClientRect().width);
  Object.assign(el.style, { whiteSpace: '', width: '' });
  if (k > 0.8 && k !== 1) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * k}px`;
}

/* Cricket: /, X i zamknięte. Pole zamknięte przez wszystkich gaśnie, bo nic już nie daje. */
const MARK = ['', '<path d="M76 14L24 86"/>', '<path d="M76 14L24 86M24 14L76 86"/>', '<circle cx="50" cy="50" r="43" class="pelne"/><path class="wyciety" d="M68 30L32 70M32 30L68 70"/>'].map(d => (d ? `<svg viewBox="0 0 100 100">${d}</svg>` : ''));
function marksOn(st, p) {
  const all = st.seats.map((_, q) => q).filter(q => st.on[q]);
  $('marks').style.setProperty('--n', all.length);
  return '<b></b>' + all.map(q => `<u style="--p:${color(q)}">${name(q).replace(/[<&]/g, c => `&#${c.charCodeAt()};`)}</u>`).join('') + R.FIELDS.map(v => {
    const dead = all.length > 1 && all.every(q => st.seats[q].marks[v] === 3) ? ' dead' : '';
    return `<b class="${v === 25 ? 'bull' : ''}${dead}">${v === 25 ? '●' : v}</b>` + all.map(q => `<i class="${q === p ? 'me' : ''}${dead}">${MARK[st.seats[q].marks[v]]}</i>`).join('');
  }).join('');
}

function drawQuiz() {
  const { ask, turn } = U.quiz;
  fit($('qwho'), name(turn.p));
  $('qtext').replaceChildren(ask.text, make('small', { textContent: U.note || ask.note }));
  $('qyes').textContent = ask.yes;
  $('qno').textContent = ask.no;
}

function drawPad(g, G, st, p, tally) {
  const darts = tally ? U.turn.darts || [] : g.darts, aim = U.aim;
  /* Rzutki z trwającej kolejki już się liczą, ale runda i cel zostają, dopóki kolejka się nie skończy. */
  const now = darts.length && !tally && !G.rounds && !G.sums ? Object.assign({}, st, { seats: R.run(Object.assign({}, g, { turns: [...g.turns, { p, pts: L.sum(darts), darts, cut: true }], darts: [] })).seats }) : tally && G.rounds ? U.was : st;
  const V = G.view(now, p, tally ? [] : darts), n = tally ? (U.news.from !== undefined ? U.count : U.news.big !== undefined ? U.news.big : V.big) : V.big;
  $('padwho').classList.toggle('aim', !!aim);
  if (!aim && !tally) U.seen = V.big !== undefined ? V.big : V.pts;            // od tej liczby licznik ruszy po trzeciej rzutce
  fit($('padnum'), aim ? aim.m * aim.v || 0 : n !== undefined ? n : V.pts);
  fit($('padwho'), aim ? R.named(aim) : name(p));
  $('slots').innerHTML = [0, 1, 2].map(i => `<li>${darts[i] ? R.short(darts[i]) : ''}</li>`).join('');
  pointed($('board'), aim);
  onBoard($('board'), '');
  $('board').querySelector('.wbite').innerHTML = stuck(darts);
  const status = [V.tag && /^\d/.test(V.tag) ? `runda ${V.tag}` : V.tag, V.tag && V.pts !== undefined ? `razem ${V.pts}` : '', V.lives !== undefined ? `życia: ${V.lives}` : ''].filter(Boolean).join(', ');
  $('note').textContent = tied(tally ? [U.news.hint, U.news.how].filter(Boolean).join('. ').replace(/([.!?])\. /g, '$1 ')
    : U.note || (U.touch ? (ear.ready ? 'Dokończ palcem, od następnej kolejki słucham' : `Pobieram słuch: ${ear.percent}%. Na razie dotykaj pól.`)
    : [status, G.table || !V.text ? (darts.length ? '' : 'Dotknij pola, w którym siedzi rzutka') : V.text].filter(Boolean).join('. ')));
  $('rest').textContent = darts.length ? 'Reszta pudło' : 'Same pudła';
}
/* Rzutki na dużej tarczy: tam, gdzie ktoś je wskazał, a wymienione na głos w środku pola, rozsunięte. */
const stuck = darts => darts.map((d, i) => { const same = darts.filter(q => q.x === undefined && q.m === d.m && q.v === d.v); return pin(d.x === undefined ? place(d, same.indexOf(d), same.length, RINGS) : [d.x, d.y], i + 1, true); }).join('');
const pointed = (svg, d) => svg.querySelector('.cel').setAttribute('d', d ? segment(d.i, d.k, RINGS) : '');

/* Kolor następnej osoby rozpryskuje się od środka ekranu, jak z puszki. */
function wash(change) {
  if (document.hidden || U.view !== 'game' || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  tune();                                          // farba farbą, a telefon ma już słuchać
  const mine = paint = { flow }, cv = $('spray'), box = cv.parentNode.getBoundingClientRect(), W = cv.width = Math.round(box.width / 2), H = cv.height = Math.round(box.height / 2), x = cv.getContext('2d');
  const st = state(), from = performance.now(), far = Math.hypot(W, H) / 2;
  x.fillStyle = color(st.win >= 0 ? st.win : st.up);
  cv.hidden = false;
  const end = () => { if (paint === mine) { paint = null; change(); } };
  const step = now => {
    if (paint !== mine) return;
    const t = Math.min(1, Math.max(0, now - from) / 380), r = far * t * 1.1;      // pierwsza klatka bywa sprzed `from`
    x.beginPath();
    x.arc(W / 2, H / 2, r * 0.8, 0, 7);
    for (let i = 0; i < 190; i++) {
      const a = Math.random() * 6.283, d = r * (0.72 + Math.random() ** 2 * 0.62), s = 1 + Math.random() ** 3 * 9, px = W / 2 + d * Math.cos(a), py = H / 2 + d * Math.sin(a);
      x.moveTo(px + s, py);
      x.arc(px, py, s, 0, 7);
    }
    x.fill();
    if (t < 1) requestAnimationFrame(step); else end();
  };
  requestAnimationFrame(step);
  setTimeout(end, 900);                            // karta w tle nie rysuje klatek
}

/* ---------- Telefon mówi ---------- */

const synth = window.speechSynthesis;
let voice = null, uttered;                        // `uttered` trzyma wypowiedź, bo Chrome gubi zdarzenia porzuconych
function pickVoice() {
  const pl = synth.getVoices().filter(v => /^pl/i.test(v.lang));
  voice = pl.find(v => /premium|enhanced|google|natural/i.test(v.name)) || pl[0] || null;
}
if (synth) { pickVoice(); if (synth.addEventListener) synth.addEventListener('voiceschanged', pickVoice); }

/* `talking`: telefon mówi albo ledwo skończył. Wtedy nie słucha, żeby nie wziąć własnych słów za wynik. */
let talking = 0;
const endings = new Set();
let told = -1e9;                                  // kiedy telefon skończył mówić
async function speak(text) {
  text = text.trim();
  if (!synth || !S.talk || !text) return;
  talking++;
  draw();                                          // iPhone zamyka teraz mikrofon
  await new Promise(done => {
    const u = uttered = new SpeechSynthesisUtterance(text), from = performance.now(), expected = 1500 + text.length * 110;
    u.lang = 'pl-PL';
    if (voice) u.voice = voice;
    u.rate = 1.05;
    const end = () => { if (!endings.delete(end)) return; clearInterval(limit); u.onend = u.onerror = null; done(); };
    const limit = setInterval(() => { const t = performance.now() - from; if (t > expected && !synth.speaking || t > expected + 5000) end(); }, 250);
    endings.add(end);
    u.onend = u.onerror = end;
    synth.speak(u);
  });
  told = performance.now();
  setTimeout(() => {
    talking--;
    Object.assign(mic, { alive: false, since: performance.now(), tries: 0 });      // czy mikrofon przeżył mówienie, pokaże pierwszy dźwięk
    draw();
  }, SHUT ? 0 : 300);
}
const hush = () => { if (synth) synth.cancel(); endings.forEach(end => end()); };

/* Dwa niskie tony: „nie złapałem”. Słowa zamknęłyby na iPhonie mikrofon, a właśnie teraz ktoś powtarza wynik. */
function buzz() {
  if (navigator.vibrate) navigator.vibrate([60, 60, 60]);
  if (!S.talk || !sound || sound.state !== 'running') return;
  for (const [frequency, at] of [[230, 0], [165, 0.17]]) {
    const from = sound.currentTime + at, tone = new OscillatorNode(sound, { type: 'triangle', frequency }), env = new GainNode(sound, { gain: 0 });
    env.gain.setValueAtTime(0, from);
    env.gain.linearRampToValueAtTime(0.5, from + 0.02);
    env.gain.linearRampToValueAtTime(0, from + 0.15);
    tone.connect(env).connect(sound.destination);
    tone.start(from);
    tone.stop(from + 0.16);
  }
}

/* ---------- Telefon słucha ----------
   Mikrofon jest otwarty zawsze, gdy ktoś może podać wynik, a telefon sam nie mówi. Decyduje o tym wyłącznie to, co jest na ekranie:
   `tune` sprawdza to przy każdym rysowaniu, więc nie da się zapomnieć o następnej osobie. Mowę rozumie własny silnik w ucho.js. */

const ear = { worker: null, ready: false, percent: null, node: null, job: 0, key: '' };         // `percent`: ile już pobrane, gdy pobiera się pierwszy raz
const mic = { stream: null, source: null, run: 0, busy: false, asking: false, allowed: false, alive: false, since: 0, real: 0, tries: 0, timer: 0, watch: 0 };
const DEAD = 'Nic nie słyszę. Pacnij w ekran.';
let sound = null, waited = 0;                      // `waited`: ile sekund telefon już słucha i nikt nic nie mówi
const micIcon = document.createRange().createContextualFragment(`<svg class="mic" viewBox="0 0 24 30" aria-hidden="true">
  <rect class="glos" x="7" y="2" width="10" height="16" rx="5"/><rect x="7" y="2" width="10" height="16" rx="5"/><path d="M2.5 13C2.5 26 21.5 26 21.5 13M12 23V28"/></svg>`).firstChild;
const listening = () => mic.alive && !!ear.key;
/* Strona otwarta od nowa w trakcie gry: przeglądarka puści dźwięk dopiero po pierwszym dotknięciu. */
const asleep = () => !!mic.stream && !!sound && sound.state !== 'running' && !sound.currentTime;
const loading = () => (mic.busy && !mic.allowed ? 'Pozwól mi używać mikrofonu' : asleep() ? 'Pacnij w ekran, to zacznę słuchać' : ear.percent !== null ? `Pobieram słuch: ${ear.percent}%` : ear.ready ? 'Zaraz słucham…' : 'Chwila, budzę słuch…');

function tune() {
  const open = ear.ready && !document.hidden && (U.naming || U.view === 'game' && byVoice()) && !(SHUT && talking);
  if (!open) {
    clearTimeout(mic.timer);
    mic.timer = 0;
    if (mic.stream || mic.busy && !mic.asking) closeMic();
  } else if (!mic.stream && !mic.busy && !mic.timer) mic.timer = setTimeout(openMic, SHUT ? 150 : 0);       // iPhone jeszcze sprząta po mówieniu
  const how = !mic.stream || !open || talking || U.phase === 'tally' ? '' : U.naming ? 'imiona' : U.asked ? 'pytanie' : 'sam';
  const st = how && U.view === 'game' && state(), quiz = st && U.phase === 'quiz' && U.quiz, fix = !!st && !quiz && mendable(), cel = st && rules().aim ? rules().aim(st, quiz ? quiz.turn.p : st.up) : 0;
  const left = st && !quiz && st.win < 0 && rules().group === '501' && R.way(st.seats[st.up].left, 1).length ? st.seats[st.up].left : 0;      // brakuje jednej podwójnej, więc samo „Dabel!” wystarczy
  const key = how && [how, !!st && st.win >= 0, quiz ? 'pytanie' + quiz.nr : fix ? fresh.nr : 0, cel, left].join(' ');
  if (key === ear.key) return;
  ear.key = key;
  waited = 0;
  if (U.live) Object.assign(U, { live: null, said: '', phase: quiz ? 'quiz' : U.asked ? 'listen' : 'idle' });            // urwane w pół słowa, np. gdy padł mikrofon
  if (fix && !fresh.until) mendOn();
  ear.worker.postMessage({ co: 'słuchaj', id: ++ear.job, jak: how, koniec: !!st && st.win >= 0, cel, zejście: left, pola: !!st && rules().spots || false, pytanie: quiz ? { pts: quiz.turn.pts, plain: !!quiz.ask.plain, m: quiz.ask.m } : null, popraw: fix ? { pts: fresh.said, zaraz: fresh.early, koniec: fresh.exact, bezdabla: fresh.single, rzutki: fresh.darts, cel: fresh.goal, dawno: late(), przez: (fresh.until - performance.now()) / 1000 } : null });
}

/* Na iPhonie bez echoCancellation telefon mówi potem do ucha zamiast na głos (bugs.webkit.org/show_bug.cgi?id=326286),
   a na Androidzie z nią przełącza się w tryb rozmowy. */
const AUDIO = { audio: IOS ? { echoCancellation: true } : { echoCancellation: false, noiseSuppression: false, autoGainControl: false } };
const route = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* starszy iPhone */ } };
async function openMic() {
  const my = ++mic.run;
  clearTimeout(mic.timer);
  Object.assign(mic, { busy: true, timer: 0 });
  let stream = null;
  try {
    route('auto');
    stream = await navigator.mediaDevices.getUserMedia(AUDIO);
    mic.allowed = true;
    if (my !== mic.run) throw 0;
    route('play-and-record');
    if (ear.worker) await plug();
    if (my !== mic.run) throw 0;
  } catch (e) {
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (my !== mic.run) return;
    mic.busy = false;
    if (['NotAllowedError', 'NotFoundError', 'SecurityError'].includes(e.name)) return deaf(INSIDE ? `Tu nie ma mikrofonu. Otwórz stronę w ${IOS ? 'Safari' : 'Chrome'} albo dotykaj pól.`
      : e.name === 'NotFoundError' ? 'Nie widzę tu mikrofonu. Dotykaj pól na tarczy.' : 'Mikrofon jest zablokowany. Odblokuj go w ustawieniach strony albo dotykaj pól na tarczy.');
    return micAgain();
  }
  Object.assign(mic, { stream, busy: false, alive: false, since: performance.now(), real: 0, watch: setInterval(checkMic, 1000) });
  stream.getAudioTracks()[0].onended = checkMic;
  if (ear.node) {
    ear.node.port.postMessage(null);
    mic.source = sound.createMediaStreamSource(stream);
    mic.source.connect(ear.node);
  }
  draw();
}
function closeMic() {
  mic.run++;
  clearInterval(mic.watch);
  if (mic.source) mic.source.disconnect();
  if (mic.stream) mic.stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
  Object.assign(mic, { stream: null, source: null, busy: false, alive: false });
  if (IOS) route('playback');
}
/* Droga dźwięku: mikrofon → mikrofon.js → ucho.js. Do głośnika nic nie leci, ale Safari liczy tylko to, co dokądś prowadzi. */
async function plug() {
  if (!sound || sound.state === 'closed') { sound = new AudioContext(); sound.onstatechange = draw; ear.node = null; }
  if (!ear.node) {
    await sound.audioWorklet.addModule('mikrofon.js');
    const node = new AudioWorkletNode(sound, 'mikrofon', { channelCount: 1, channelCountMode: 'explicit' }), { port1, port2 } = new MessageChannel();
    ear.worker.postMessage({ co: 'łącze', port: port1 }, [port1]);
    node.port.postMessage(port2, [port2]);
    node.connect(new GainNode(sound, { gain: 0 })).connect(sound.destination);
    ear.node = node;
  }
  await Promise.race([sound.resume(), wait(500)]);
}

/* Mikrofon bywa martwy, choć przeglądarka twierdzi, że działa: oddaje same zera albo nic. Wtedy od nowa, za każdym razem trochę później. */
function checkMic() {
  if (!mic.stream) return;
  if (sound && sound.state !== 'running') sound.resume().catch(() => {});
  if (asleep()) return;
  const track = mic.stream.getAudioTracks()[0], mute = performance.now() - Math.max(mic.since, mic.real);
  if (track.readyState === 'live' && mute < (mic.alive ? 12000 : track.muted ? 1500 : 4000)) return;
  closeMic();
  if (mic.tries) {                                 // samo otwarcie nie pomogło, więc cała droga dźwięku od zera
    if (sound) sound.close().catch(() => {});
    sound = ear.node = null;
    if (cam.on) { camStop(); cam.refused = true; }
  }
  micAgain();
}
function micAgain() {
  mic.tries++;
  mic.timer = setTimeout(openMic, Math.min(8000, 250 * 2 ** mic.tries));
  if (mic.tries >= 3 && U.view === 'game') U.note = DEAD;
  draw();
}
/* Przeglądarka puszcza dźwięk i mowę dopiero po dotknięciu ekranu, a na iPhonie pierwsze słowo musi paść w jego trakcie. */
let woken = false;
document.addEventListener('click', () => {
  if (sound && sound.state !== 'closed') sound.resume().catch(() => {});
  if (!IOS || woken || !synth) return;
  woken = true;
  if (mic.stream) closeMic();
  synth.speak(Object.assign(new SpeechSynthesisUtterance(' '), { volume: 0 }));
}, true);

/* Silnik mowy: za pierwszym razem pobiera się z sieci, potem jest już w telefonie. */
function wakeEar() {
  if (ear.worker || !HEARS) return;
  ear.worker = new Worker('ucho.js');
  ear.worker.onmessage = e => onEar(e.data);
  ear.worker.onerror = () => earLost();
  ear.worker.postMessage({ co: 'wczytaj' });
}
function dropEar() {
  if (ear.worker) ear.worker.terminate();
  if (ear.node) ear.node.disconnect();
  Object.assign(ear, { worker: null, ready: false, percent: null, node: null, key: '', job: ear.job + 1 });
  closeMic();
}
function earLost() {
  dropEar();
  if (voiceWanted() || U.naming) deaf(navigator.onLine === false ? 'Słuch pobiera się raz, ale potrzebuje internetu. Na razie dotykaj pól.' : 'Słuch się nie pobrał. Dotykaj pól, a „Głosem” spróbuje jeszcze raz.');
}
window.addEventListener('online', () => {
  if (ear.worker || S.mode !== 'voice') return;
  Object.assign(U, { deaf: false, note: '' });
  wakeEar();
  draw();
});

function onEar(m) {
  if (m.co === 'poziom') return pulse(m);
  if (m.co === 'pobrane') { ear.percent = m.ile; return draw(); }
  if (m.co === 'gotowe') { Object.assign(ear, { ready: true, percent: null }); return draw(); }
  if (m.co === 'błąd') {
    if (!ear.ready) return earLost();
    dropEar();                                     // silnik się wywrócił w trakcie gry: wstaje od nowa z pamięci telefonu
    wakeEar();
    return draw();
  }
  if (m.id !== ear.job) return;                    // spóźnione, już nie o to chodzi
  waited = 0;
  if (U.naming) return onNames(m);
  if (m.dalej && mendable()) mendOn();             // poprawka nie wyszła, ekran prosi o powtórkę, więc jest na nią czas
  if (m.co === 'wynik') return act(m.r, m.tekst);
  if (U.phase === 'quiz') {
    if (U.quiz.cheer && m.co === 'może' && m.pts != null && m.pts !== U.quiz.r.pts) return back(false);      // po dopingu ktoś już rzucił i mówi, ile wpadło
    if (m.co === 'może' && (!m.luzem || (U.quiz.loose = (U.quiz.loose || 0) + 1) < 3)) return askAgain();      // następna osoba podaje już swój wynik, a poprzednia nie odpowiedziała, albo padło „był dabel”
    if (m.co !== 'słyszę' && U.asked) { U.note = 'Nie złapałem, powtórz albo dotknij'; buzz(); draw(); }
    return;
  }
  if (m.co === 'słyszę') Object.assign(U, { live: m.r, said: m.tekst, note: '', phase: m.r || U.asked ? 'listen' : 'idle' });
  else if (U.asked) { Object.assign(U, { live: null, said: '', note: 'Nie złapałem, powtórz' }); buzz(); }
  else {
    Object.assign(U, { live: null, said: '', phase: 'idle' });
    if (m.zero || m.co === 'może' && m.pts === 0 && !m.nie) { if (m.zero > 1) buzz(); hint('Nic nie wpadło? Powiedz samo „pudło”'); }
    else if (m.co === 'może') {
      hint(m.dabel && mendable() ? 'Był double? Powiedz „nie, double”' : m.nie && mendable() && m.pts === fresh.said ? `Znowu słyszę ${m.pts}, powtórz` : unsure++ ? 'Pacnij w ekran i powtórz'
        : m.popraw && mendable() ? 'Poprawiasz? Powiedz samo „nie” i wynik' : m.nie && mendable() ? 'Poprawiasz? Powiedz „cofnij” i wynik'
        : BARE[m.pts] && rules().sums ? `Wpadło ${m.pts}? Powiedz „${BARE[m.pts]}”` : 'Nie mam pewności, powtórz');
    }
  }
  draw();
}
const BARE = { 5: 'pięć', 25: 'dwadzieścia pięć', 50: 'pięćdziesiąt' };      // „piątka!”, „zielone” i „środek” brzmią też jak rozmowa, więc telefon prosi o liczbę
let unsure = 0;                                    // ile razy z rzędu coś brzmiało jak wynik, ale w gwarze
async function hint(text) {
  const my = flow;
  U.note = text;
  await wait(7000);
  if (my === flow && U.note === text) { U.note = ''; draw(); }
}
/* Co 0,1 s: czy mikrofon naprawdę żyje i jak głośno jest. */
function pulse({ id, zera, ile }) {
  if (!mic.stream || !id || id !== ear.job) return;
  if (!zera) {
    mic.real = performance.now();
    if (!mic.alive) { if (U.note === DEAD) U.note = ''; Object.assign(mic, { alive: true, tries: 0 }); draw(); }
  }
  micIcon.style.setProperty('--l', ile.toFixed(2));
  if (!(U.asked || U.naming) || (waited += 0.1) < 8) return;
  waited = 0;
  if (U.naming) endNames('Nic nie słyszę, wpisz imiona palcem');
  else if (U.phase !== 'quiz') idle();
  else if (!U.quiz.twice) { U.quiz.twice = true; askAgain(); }                 // wszyscy krzyczeli z radości i nikt nie usłyszał pytania
  else { U.asked = false; draw(); }
}

/* Głos odpada: gra idzie dalej na dotyk. „Głosem” na dole próbuje ponownie. */
function deaf(why) {
  if (U.naming) return endNames('Nie słyszę, wpisz imiona palcem');
  flow++;
  Object.assign(U, { deaf: true, phase: U.phase === 'quiz' ? 'quiz' : 'idle', asked: false, live: null, said: '', note: U.view === 'game' ? why : '' });
  camStop();
  draw();
}

function idle(note = '') {
  flow++;
  Object.assign(U, { phase: 'idle', asked: false, note, live: null, said: '', quiz: null });
  draw();
}

/* Ktoś pacnął albo podszedł po rzutki: następne słowa są do telefonu, więc liczy się wszystko, co da się zrozumieć.
   Bez tego telefon też słucha, ale bierze tylko wynik powiedziany osobno. */
function ask(auto) {
  flow++;
  hush();
  waited = 0;
  if (!auto && mendable() && !late()) mendOn();     // później „nie no, dwadzieścia sześć” mówi już następna osoba o swoich rzutkach
  if (auto && mendable()) Object.assign(fresh, { until: Math.min(fresh.until || Infinity, performance.now()), heard: fresh.heard || performance.now() });      // „nie, za pięć minut” to odpowiedź na „jeszcze raz?”
  Object.assign(U, { phase: 'listen', asked: true, note: '', live: null, said: '' });
  draw();
  if (navigator.vibrate) navigator.vibrate(30);
  if (auto) speak(over() ? 'Jeszcze raz?' : `${name(state().up)}, ile?`);
}

function act(r, text = '') {
  if (U.phase === 'quiz') return answer(r, text);
  const asked = U.asked, early = soon() || /\bnie\b/.test(text);      // „nie, 26” wzięte za wynik następnej osoby: powtórzone od razu wraca do poprzedniej
  U.asked = false;
  unsure = 0;
  if (r.kind === 'score' || r.kind === 'bust') take(r, { early, asked, dbl: r.dbl });
  else if (r.kind === 'again') again();
  else if (r.pts === null && (r.kind === 'undo' || r.kind === 'fix')) back(false);
  else if (r.kind === 'undo' || r.kind === 'fix') {
    if (r.move) back(true);                        // wynik był dobry, ale dostała go następna osoba
    const t = last(), how = t ? { at: S.game.turns.length - 1, fixed: true, asked } : { asked };
    if (r.dbl && t) take({ kind: 'score', pts: t.pts, darts: t.darts }, Object.assign(how, { dbl: true })); else take(r.bust ? { kind: 'bust', pts: 0 } : r, how);
  } else { idle(); speak(turnCall()); }
}

/* ---------- Przebieg gry ---------- */

/* Co powiedziano → zapisana kolejka. Gdy nie wiadomo, czy ostatnia była w double, telefon pyta. `at`: poprawka tej kolejki. */
function take(r, how) {
  const g = how.at === undefined ? S.game : R.before(S.game, how.at), j = R.judge(g, r, how.dbl, how.at === undefined ? undefined : S.game.turns[how.at].p);
  if (j.how) {
    Object.assign(U, { asked: how.asked, phase: how.asked ? 'listen' : 'idle', live: null, said: '', quiz: null });
    buzz();                                        // bez tego ktoś myśli, że wynik się zapisał, i następny trafia do złej osoby
    hint(j.how);
    return draw();
  }
  if (j.ask) return quiz(r, j, how);
  const cheer = echo(g, r, how, j.turn.p);
  if (cheer) return quiz(cheer.r, cheer, how);
  record(j.turn, Object.assign({ said: r.pts }, how));
}
/* „Zostało 10: dabel 5” i zaraz potem ktoś w pokoju: „dabel pięć!”, „dziesięć, dabel pięć!” albo „dabel pięć, dabel pięć!”.
   Tak szybko nikt jeszcze nie rzucił, to doping, więc zanim gra się skończy, telefon dopyta. */
function echo(g, r, how, p) {
  const end = r.darts && r.darts.filter(d => d.v).pop(), early = soon() || performance.now() - told < L.RULE.MEND * 1000;
  if (!end || !R.double(end) || !early || !byVoice() || how.asked || how.at !== undefined || how.dbl !== undefined || U.phase === 'quiz' || rules().group !== '501') return null;
  const left = R.run(g).seats[p].left, darts = r.pts === left ? r.darts : end.m * end.v === left ? [end] : null, once = { kind: 'score', pts: left, darts };
  const ask = darts && R.judge(g, Object.assign({}, once, { darts: null })).ask;
  return ask ? { r: once, turn: R.judge(g, once).turn, ask, cheer: true } : null;
}
let quizzes = 0;
function quiz(r, j, how) {
  flow++;
  hush();
  waited = 0;
  Object.assign(U, { phase: 'quiz', quiz: { r, how, turn: j.turn, ask: j.ask, cheer: !!j.cheer, nr: ++quizzes }, asked: byVoice(), note: '', live: null, said: '', aim: null });
  draw();
  if (byVoice()) speak(j.ask.say);
}
function askAgain() {
  waited = 0;
  Object.assign(U, { asked: true, note: '' });
  draw();
  speak(U.quiz.ask.say);
}
function answer(r, text = '') {
  const q = U.quiz;
  unsure = 0;
  if (q.cheer && r.kind === 'no' && /\bnie\b/.test(text)) return back(false);      // „nie, nie!”: to był doping, nikt jeszcze nie rzucił
  if (r.kind === 'yes' || r.kind === 'no') take(q.r, Object.assign({}, q.how, { dbl: r.kind === 'yes' }));
  else if (r.kind === 'undo' && r.pts === null) back(false);
  else {
    const d = r.darts && r.pts === q.r.pts && r.darts.filter(x => x.v).pop(), plain = d && rules().group === '501' && R.double(d) === false;
    take(r, plain ? Object.assign({}, q.how, { dbl: false }) : q.how);      // „trzynaście, ósemka”: pytanie było o double, więc to zwykła ósemka
  }
}

/* Po każdej zmianie w kolejkach: komu przybyło albo ubyło wygranej. */
function wins(was, now = R.winner(S.game), who = S.game.who) {
  const add = (p, k) => { const x = p >= 0 && S.players.find(y => y.id === who[p].id); if (x) x.wins = Math.max(0, x.wins + k); };
  if (was !== now) { add(was, -1); add(now, 1); }
}
function record(turn, { at, said, early = false, fixed = false }) {
  const won = R.winner(S.game);
  let e;
  if (at === undefined) e = R.play(S.game, turn);
  else {
    S.game = R.trim(R.mendTurn(S.game, at, turn));
    const st = state();
    e = Object.assign({}, st.log[at], { st });
  }
  wins(won);
  if (S.game.turns.length === 1) S.first = S.game.who[(S.game.first + 1) % S.game.n].id;
  commit(e, { said, early, fixed });
}

/* Na głos: czyja kolej i w co celować. Imiona zawsze w mianowniku, bo telefon nie umie ich odmieniać. */
function turnCall() {
  const st = state(), call = rules().call(st, st.up), alone = st.on.filter(Boolean).length < 2;
  return alone ? (call ? `${call[0].toUpperCase()}${call.slice(1)}.` : '') : `Rzuca ${name(st.up)}${call ? `, ${call}` : ''}.`;
}

/* Kolejka zapisana: licznik schodzi, telefon czyta wynik, ekran zmienia kolor na następną osobę.
   Gdy telefon mówi, to nie słucha, dlatego mówi krótko i jednym zdaniem: ile zapisał i kto rzuca. */
async function commit(e, { said, early = false, fixed = false } = {}) {
  const my = ++flow, news = rules().news(e, name), won = e.st.win >= 0, was = R.run(R.before(S.game, e.i)), tie = !won && e.st.only && !was.only ? 'Remis, dogrywka' : '';
  if (tie) news.how = [news.how, tie].filter(Boolean).join('. ');
  fresh = byVoice() ? { turn: last(), said: said === undefined ? e.pts : said, until: 0, heard: 0, early, exact: e.why === 'single' || e.won !== undefined || last().dbl !== undefined, single: e.why === 'single', darts: L.hits(last().darts), goal: rules().aim ? rules().aim(was, e.p) : 0, nr: ++mends } : null;
  save();
  hush();
  Object.assign(U, { phase: 'tally', asked: false, turn: e, was, news, fixed, count: news.from, note: '', live: null, said: '', aim: null, quiz: null });
  const top = byVoice() || fixed || news.from === undefined || typeof U.seen !== 'number' ? news.from : U.seen;      // palcem: część rzutek jest już odjęta
  U.count = top;
  const from = performance.now(), roll = now => {
    if (my !== flow || U.phase !== 'tally') return;
    const k = Math.min(1, Math.max(0, now - from - 250) / 600);
    U.count = Math.round(top + (news.to - top) * (1 - (1 - k) ** 3));
    if (byVoice()) { if (!rules().table) big($('num'), U.count, { steady: true }); } else $('padnum').textContent = U.count;
    if (k < 1) requestAnimationFrame(roll);
  };
  draw();
  if (top !== undefined && top !== news.to) requestAnimationFrame(roll);
  const spoken = speak((fixed ? `Poprawione. ${news.say} ` : `${news.say} `) + (won ? `Koniec! Wygrywa ${name(e.st.win)}.` : (tie && `${tie}. `) + turnCall()));
  await wait(byVoice() ? 1500 : 1100);
  if (my !== flow) return;
  U.phase = 'idle';
  if (won && !byVoice()) tapped = performance.now() + 1500;                 // ktoś dotyka jeszcze trzeciej rzutki, a tarczy już nie ma
  wash(draw);
  if (!won) return;
  await spoken;
  await wait(5000);                                // tyle ma ktoś, kto zaraz powie „nie, dwadzieścia”
  while (my === flow && U.phase !== 'idle') await wait(500);
  if (my === flow && cam.near && byVoice()) ask(true);
}

function back(silent) {
  if (U.phase === 'quiz') { idle(); if (!silent && byVoice()) speak(`Cofnięte. ${turnCall()}`); return; }      // bez głosu ktoś powtarza „cofnij” i kasuje wynik poprzedniej osoby
  const g = S.game, won = R.winner(g);
  fresh = null;
  if (R.undo(g)) { wins(won); if (!g.turns.length) S.first = g.who[g.first].id; }
  else if (S.prev) { S.first = g.who[g.first].id; S.game = S.prev; S.kind = S.game.kind; S.prev = null; }
  else return idle();
  if (byVoice()) S.game.darts = [];
  hush();
  save();
  idle();
  if (!silent && byVoice() && !over()) speak(`Cofnięte. ${turnCall()}`);
}

/* Porzucona gra czeka pod „Cofnij”, dopóki w nowej nikt nic nie rzucił. */
function shelve() {
  if (S.game && S.game.turns.length) S.prev = S.game;
  S.game = null;
}
/* Nowa gra. Następną zacznie kolejna osoba, ale dopiero, gdy w tej ktoś rzuci. */
function deal() {
  const at = starter(), g = R.newGame(S.kind, S.players.length, at);
  S.first = S.players[at].id;                      // zanim ktoś rzuci, zmiana gry nie odbiera nikomu początku
  g.who = seats();
  return g;
}
const opening = () => `Gramy: ${rules().loud || rules().title}. ${S.game.nums ? `${S.game.who.map((q, p) => `${title(q)} ${S.game.nums[p]}`).join(', ')}. ` : ''}${S.players.length > 1 ? `Zaczyna ${name(state().up)}.` : ''}`;
function again() {
  hush();
  if (S.players.length < (rules().min || 1)) { toPlayers(true); return speak('Za mało osób. Dodaj kogoś albo wybierz inną grę.'); }
  S.prev = S.game;
  S.kind = S.game.kind;
  S.game = deal();
  save();
  flow++;
  fresh = null;
  Object.assign(U, { phase: 'idle', asked: false, note: '', live: null, said: '' });
  wash(draw);
  speak(opening());
}

/* ---------- Kamera jako czujka: widzi tylko, że ktoś podszedł ---------- */

const cam = { on: false, near: false, refused: false, stream: null, timer: 0 };
async function camStart() {
  if (cam.on || cam.refused || !S.watch || !byVoice() || !navigator.mediaDevices) return;
  cam.on = true;
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 160 }, height: { ideal: 120 } } });
  } catch {
    cam.on = false;
    cam.refused = true;
    U.note = 'Bez kamery też działa: po prostu powiedz, ile.';
    return draw();
  }
  if (!cam.on || U.view !== 'game') return camStop();
  const video = $('cam'), step = L.makeWatcher(), W = 32, H = 24;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  video.srcObject = cam.stream;
  video.play().catch(() => {});
  clearInterval(cam.timer);
  cam.timer = setInterval(() => {
    if (video.readyState < 2) return;
    ctx.drawImage(video, 0, 0, W, H);
    const rgba = ctx.getImageData(0, 0, W, H).data, px = new Float32Array(W * H);
    for (let i = 0; i < px.length; i++) px[i] = 0.3 * rgba[4 * i] + 0.59 * rgba[4 * i + 1] + 0.11 * rgba[4 * i + 2];
    const e = step(px, performance.now());
    if (!e) return;
    cam.near = e === 'come';
    if (cam.near && U.view === 'game' && U.phase === 'idle' && byVoice()) ask(true);
  }, 200);
  draw();
}
function camStop() {
  clearInterval(cam.timer);
  if (cam.stream) cam.stream.getTracks().forEach(t => t.stop());
  $('cam').srcObject = null;
  Object.assign(cam, { on: false, near: false, stream: null });
}

/* Dopóki trwa gra, ekran ma nie gasnąć, bo zgaszony telefon jest głuchy. Blokada przepada przy każdym wyjściu z karty, więc pilnuje jej każde rysowanie,
   a Safari daje ją tylko tuż po dotknięciu, więc każde dotknięcie też. */
let lock = null, asked = -1e9;
async function stayAwake(touched) {
  const want = !document.hidden && ['game', 'log', 'edit'].includes(U.view);
  if (lock && lock.released) lock = null;
  if (!want && lock) { lock.release().catch(() => {}); lock = null; }
  if (!want || lock || !navigator.wakeLock || !touched && performance.now() - asked < 5000) return;
  const mine = asked = performance.now();
  try { const got = await navigator.wakeLock.request('screen'); if (lock || mine !== asked) got.release(); else lock = got; } catch { /* starszy telefon: trzeba wyłączyć wygaszanie ręcznie */ }
}
addEventListener('click', () => stayAwake(true));                        // na samym końcu dotknięcia, gdy już wiadomo, czy zaczęła się gra
document.addEventListener('visibilitychange', () => {
  if (U.view !== 'game') return U.naming ? endNames('') : draw();
  if (document.hidden) { camStop(); hush(); if (U.phase === 'quiz') U.asked = false; else if (U.phase !== 'tally') idle(byVoice() ? '' : U.note); }
  else { camStart(); if (U.phase === 'quiz' && byVoice()) askAgain(); }
  draw();
});

/* Gest „wstecz” cofa o jeden ekran: z edytora do „Rzutów”, z listy gier do menu, a stamtąd do gry, zamiast zamykać aplikację.
   Wpis w historii na każdy poziom i tylko przy wchodzeniu w głąb, czyli po dotknięciu: dodany po samym geście nie liczy się dla Androida i następny gest zamykałby aplikację. */
const DEEP = { log: 1, edit: 2, setup: 1, wall: 2 };
function trail() {
  const deep = (DEEP[U.view] || 0) - (S.game ? 0 : 1);
  try { for (let k = history.state | 0; k < deep;) history.pushState(++k, ''); } catch { /* Safari przyjmuje tylko sto takich wpisów naraz */ }
}
addEventListener('popstate', () => {
  const up = { edit: 'ecancel', log: 'logx', wall: 'wallx' }[U.view];
  if (up) $(up).click(); else if (U.view === 'setup' && S.game) resume();
});

/* W „Rzutach” telefon nie słucha. Kto poprawił wynik i odstawił telefon, albo tylko popatrzył, tego apka sama zabiera z powrotem do gry. */
let handled = 0;
for (const what of ['pointerdown', 'click', 'keydown', 'scroll']) addEventListener(what, () => { handled = performance.now(); }, { capture: true, passive: true });
setInterval(() => {
  const rest = U.view === 'edit' ? 60 : U.view === 'log' ? (U.redone ? 8 : 30) : 0;
  if (!rest || document.hidden || performance.now() - handled < rest * 1000) return;
  if (U.view === 'edit') Object.assign(U, { edit: null, aim: null, view: 'log' });
  $('logx').click();
}, 1000);

/* Pacnięcie całą dłonią to często dwa dotknięcia, a drugie trafia już w następny ekran: „Gramy” otwierało wtedy „Rzuty”, a „Menu” od razu wracało do gry. */
let tap = { t: -1e9, x: 0, y: 0, b: null };
const twice = (e, b) => e.isTrusted && performance.now() - tap.t < (b && b === tap.b && b.id === 'back' ? 250 : 450) && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 48;
document.addEventListener('click', e => {
  const b = e.target.closest('button, #face, #eslots li'), keys = q => !!q && !!q.closest('#keys');
  const quick = !!b && (keys(b) && keys(tap.b) || b === tap.b && b.matches('#first, #add'));      // cyfry, „+” i wybór, kto zaczyna, stuka się szybko raz za razem
  if (!twice(e, b) || quick) { if (b) tap = { t: performance.now(), x: e.clientX, y: e.clientY, b }; return; }
  if (b !== tap.b) tap.t = performance.now();                            // „Cofnij” kilka razy pod rząd wolno, a czwarte pacnięcie w „Gramy” dalej nie otwiera „Rzutów”
  e.stopImmediatePropagation();
  e.preventDefault();
}, true);

/* ---------- Dotyk: gra i gracze ---------- */

$('other').onclick = () => { stopNames(); U.view = 'wall'; draw(); const on = $('games').querySelector('[aria-current]'); if (on) on.scrollIntoView({ block: 'center' }); };
$('wallx').onclick = () => { U.view = 'setup'; draw(); };
$('first').onclick = () => { S.first = S.players[(starter() + 1) % S.players.length].id; save(); draw(); };

/* Nowa osoba może dojść też w trakcie: siada na końcu i dostaje tyle, ile ma ostatni. `joined`: kto doszedł, odkąd wszyscy są w menu, `slipped`: kogo dodał „+” na ekranie gry. */
let joined = [], slipped = 0;
/* Puste miejsce z „+”, gdy reszta ma imiona. Które to z kolei, -1: nie ma takiego. */
const ghost = () => (S.players.some(q => q.name.trim()) ? S.players.findIndex(q => q.id === slipped && !q.name.trim()) : -1);
/* Po powrocie do gry telefon mówi, od czego nowa osoba zaczyna. Kogoś bez imienia z przypadkowo dotkniętego „+” nie dopisuje. */
function newcomers(start) {
  if (start) { joined = []; slipped = 0; return ''; }
  const drop = ghost() >= 0 && S.players.length > (rules().min || 1);
  if (drop) removePlayer(slipped);
  const all = (over() ? [] : [...new Set(joined)]).map(id => S.game.who.findIndex(q => q.id === id)).filter(q => q >= 0 && state().on[q]).map(q => `${title(S.game.who[q])} ${R.entry(S.game, q)}.`);
  joined = [];
  slipped = 0;
  return all.join(' ') || (drop ? 'Bez imienia nikogo nie dopisuję.' : '');
}
/* Rozstrzygnięta rzutem, a nie dlatego, że reszta wyszła. Kto wtedy dochodzi albo wychodzi, zmienia już skład następnej gry. */
const played = () => !!S.game && state().log.some(e => e.won !== undefined);
const settled = () => { if (played()) S.game = null; };
function addPlayer(called = '') {
  const c = freeColor();
  if (c < 0) return false;
  const id = 1 + Math.max(...S.players.map(p => p.id), ...(S.game ? S.game.who.map(q => q.id) : []));
  settled();
  S.players.push(Object.assign(player(c, id), { name: called }));
  if (S.game) {
    const won = R.winner(S.game);
    R.join(S.game);
    S.game.who.push({ id, name: called, c });
    wins(won);                                     // wygrana, bo reszta wyszła, a teraz gra toczy się dalej
    if (S.game.turns.length) joined.push(id);
  }
  S.prev = null;
  return true;
}
function removePlayer(id) {
  settled();
  const g = S.game, p = g ? g.who.findIndex(q => q.id === id) : -1, won = g ? R.winner(g) : -1;
  S.players = S.players.filter(q => q.id !== id);
  U.drop = 0;
  if (p >= 0 && S.players.length >= (R.GAMES[g.kind].min || 1) && R.unjoin(g, p)) {      // dopiero się dosiadł: znika bez śladu
    g.who.pop();
    wins(won);
  } else if (p >= 0 && !g.turns.length) {           // jeszcze nikt nie rzucał: gra zaczyna się od nowa bez tej osoby
    const kind = S.kind, lead = g.who[g.first].id;
    if (lead !== id) S.first = lead; else if (S.first === id) S.first = 0;
    S.kind = g.kind;
    S.game = S.players.length < (R.GAMES[g.kind].min || 1) ? null : deal();
    S.kind = kind;
  } else if (p >= 0) {
    R.leave(g, p);
    wins(won);
  }
  S.prev = null;
  save();
  draw();
}
function addAndType() {
  const empty = ghost();                          // miejsce z „+” czeka jeszcze na imię
  if (empty < 0 && !addPlayer()) return;
  save();
  draw();
  const field = $('imie' + (empty < 0 ? S.players.length - 1 : empty));
  field.focus();                                  // od razu klawiatura
  field.scrollIntoView({ block: 'center' });
}
$('add').onclick = addAndType;
$('plus').onclick = () => { toPlayers(); addAndType(); slipped = S.players[S.players.length - 1].id; };

/* Klawiatura i pasek, który iPhone kładzie nad nią, nie mogą zasłonić imienia, które się właśnie wpisuje. */
const port = window.visualViewport, STRIP = 72;
let guard = 0;                                    // tylko tuż po wejściu w pole, żeby potem nie walczyć z palcem, który przewija listę
function lift() {
  const f = document.activeElement, row = f && f.matches('#names input') ? f.parentNode : null;
  const box = $(getComputedStyle($('scroll')).display === 'contents' ? 'side' : 'scroll');
  $('scroll').style.paddingBottom = $('side').style.paddingBottom = '';
  if (!row) return;
  const page = document.documentElement.clientHeight, top = port ? port.offsetTop : 0, seen = port ? top + port.height : page, strip = port && page - port.height > 100 ? STRIP : 0;
  if (strip && page > seen) box.style.paddingBottom = `${page - seen}px`;         // bez tego lista z samym końcem nie miałaby dokąd się przewinąć
  const at = row.getBoundingClientRect(), edge = box.getBoundingClientRect();
  const low = at.bottom - Math.min(edge.bottom, seen - strip), high = Math.max(edge.top, top + strip) - at.top;
  box.scrollTop += low > 0 ? low : high > 0 ? -Math.min(high, -low) : 0;          // iPhone sam też podsuwa stronę i razem bywa tego za dużo
}
if (port) { port.addEventListener('resize', lift); port.addEventListener('scroll', () => { if (performance.now() < guard) lift(); }); }
$('names').addEventListener('focusin', () => { guard = performance.now() + 1500; lift(); });
$('names').addEventListener('focusout', () => setTimeout(lift, 300));      // dopiero po dotknięciu, żeby „Dodaj” nie uciekło spod palca

/* „Kuba, Ola i Bartek”: najpierw wypełnia puste paski, potem dokłada następne. */
const stopNames = () => { if (U.naming) endNames(''); };
$('say').onclick = () => {
  if (document.activeElement) document.activeElement.blur();
  if (U.naming) return endNames('');
  flow++;
  hush();
  wakeEar();
  waited = 0;
  Object.assign(U, { naming: true, names: '', namesNote: '' });
  draw();
};
function endNames(note) {
  Object.assign(U, { naming: false, names: '', namesNote: note });
  draw();
}
function onNames(m) {
  if (m.co === 'słyszę') { U.names = m.r ? m.r.names.join(', ') : ''; return draw(); }
  if (m.co === 'nic') return endNames('Nie znam tych imion, wpisz je palcem');
  for (const n of m.r.names) {
    if (S.players.some(p => p.name.trim().toLowerCase() === n.toLowerCase())) continue;
    const empty = S.players.find(p => !p.name.trim());
    if (empty) empty.name = n;
    else if (!addPlayer(n)) break;
  }
  save();
  endNames('');
  speak(`${S.players.length > 1 ? 'Grają' : 'Gra'}: ${S.players.map(title).join(', ')}.`);
}
$('talk').onchange = () => { S.talk = $('talk').checked; save(); };
$('watch').onchange = () => { S.watch = $('watch').checked; cam.refused = false; save(); };
$('new').onclick = () => {
  if (S.game && (S.game.kind !== S.kind || played())) return resume();
  if (undoable()) Object.assign(S, { game: S.prev, kind: S.prev.kind, prev: null }); else shelve();
  save();
  draw();
};

$('go').onclick = () => enter(!S.game || S.game.kind !== S.kind || played());
const resume = () => { S.kind = S.game.kind; return enter(false); };      // inna gra, którą ktoś tylko oglądał, się nie zaczyna
async function enter(start) {
  if (start) { shelve(); S.game = deal(); fresh = null; }
  const hello = newcomers(start);
  if (!S.game) return draw();
  Object.assign(U, { view: 'game', naming: false, names: '', deaf: false, touch: false, drop: 0 });
  save();
  const first = voiceWanted() && !mic.allowed;
  if (first) mic.asking = mic.busy = true;                  // o mikrofon pytamy od razu, póki ktoś stoi przy telefonie
  wakeEar();
  idle();
  camStart();
  const my = flow;
  if (first) { await openMic(); mic.asking = false; }
  if (my === flow && hello) hint(hello);
  if (my === flow && !over()) speak(start ? opening() : `${hello} ${turnCall()}`);
  else draw();
}

let tapped = 0;
$('face').onclick = () => {
  const now = performance.now();
  if (now - tapped < 600) return;                 // pacnięcie całą dłonią to często dwa dotknięcia
  tapped = now;
  if (over() && U.phase !== 'tally') return again();
  camStart();
  if (U.phase === 'listen' && U.live) return act(U.live);         // „tak, to już wszystko”
  if (U.asked) return idle();                                     // „nieważne”
  ask(false);
};
$('qyes').onclick = () => answer({ kind: 'yes' });
$('qno').onclick = () => answer({ kind: 'no' });

$('back').onclick = () => back(false);
$('swap').onclick = () => {
  const voiceNow = voiceWanted();
  S.mode = voiceNow ? 'board' : 'voice';
  U.deaf = U.touch = false;
  S.game.darts = [];
  hush();
  save();
  if (!voiceNow) wakeEar();
  idle();
  if (voiceNow) camStop(); else camStart();
};
function toPlayers(end) {
  hush();
  camStop();
  S.kind = S.game.kind;
  if (end) S.game = S.prev = null;
  Object.assign(U, { view: 'setup', namesNote: '' });
  save();
  idle();
}
$('quit').onclick = () => { toPlayers(); $('scroll').scrollTop = $('poster').scrollTop = 0; };      // w trakcie gry zagląda się tu po zasady, a one są na górze

/* ---------- Palec na tarczy: przyłóż, przesuń, aż na górze będzie właściwe pole, puść ---------- */

let finger = null;
function pointAt(svg, e) {
  const r = svg.getBoundingClientRect(), k = 400 / Math.min(r.width, r.height);
  const x = (e.clientX - r.left - r.width / 2) * k, y = (e.clientY - r.top - r.height / 2) * k, d = Math.hypot(x, y);
  if (d > 215) return null;
  let n = RINGS.findIndex(q => d <= q[0]);
  if (n < 0) n = RINGS.length - 1;
  const i = (Math.round((Math.atan2(y, x) * 180 / Math.PI + 90) / 18) + 20) % 20;
  return { m: RINGS[n][1], v: RINGS[n][2] || ORDER[i], x, y, i, k: n };
}
function touchable(svg, open, done) {
  svg.onpointerdown = e => {
    if (!open() || finger !== null || twice(e)) return;
    finger = e.pointerId;
    svg.setPointerCapture(finger);
    U.aim = pointAt(svg, e);
    U.note = '';
    draw();
  };
  svg.onpointermove = e => {
    if (e.pointerId !== finger) return;
    const a = pointAt(svg, e), b = U.aim, same = (a && a.m + '/' + a.v) === (b && b.m + '/' + b.v);
    U.aim = a;
    if (!same) draw();
  };
  const lift = keep => e => {
    if (e.pointerId !== finger) return;
    const d = U.aim;
    finger = null;
    U.aim = null;
    if (keep && d) {
      if (navigator.vibrate) navigator.vibrate(15);
      if (done({ m: d.m, v: d.v, x: Math.round(d.x), y: Math.round(d.y) })) return;
    }
    draw();
  };
  svg.onpointerup = lift(true);
  svg.onpointercancel = lift(false);
}
touchable($('board'), () => U.phase !== 'tally' && !over(), d => {
  const won = R.winner(S.game), e = R.addDart(S.game, d);
  if (!e) { save(); return false; }
  wins(won);
  commit(e);
  return true;
});
$('rest').onclick = () => { if (U.phase === 'tally' || over()) return; const won = R.winner(S.game), e = R.endTurn(S.game); wins(won); commit(e); };

/* ---------- Rzuty: wszystkie kolejki wszystkich, każdą da się poprawić ---------- */

function drawLog() {
  const G = rules(), st = state(), all = st.seats.map((_, q) => q), top = make('tr', {}, make('th')), room = ($('sheet').clientWidth - 32) / all.length, tight = room < 80;
  $('empty').hidden = !!st.log.length;
  $('logtip').hidden = !st.log.length;
  $('rolls').hidden = !st.log.length;
  $('rolls').style.setProperty('--n', all.length);
  $('rolls').className = tight ? 'tlok' : '';
  for (const q of all) {
    const c = G.chip(st, q), th = make('th', {}, make('span', { textContent: name(q) }), make('b'));
    th.lastChild.innerHTML = c.n !== undefined ? c.n : lives(c.lives, c.of);
    th.style.setProperty('--p', color(q));
    if (!st.on[q]) th.className = 'out';
    top.append(th);
  }
  const rows = [];
  let newest = null;
  for (const e of st.log) {
    let row = rows[e.round - 1];
    if (!row) row = rows[e.round - 1] = make('tr', {}, make('td', { textContent: G.row ? G.row(e.round) : e.round }), ...all.map(() => make('td')));
    const c = e.void ? { main: '–', sub: '' } : G.cell(e, name), sub = tight ? (c.sub || '').replace(/^(zostaje|razem|teraz) | życie$/g, '') : c.sub || '', main = tight ? c.main : c.main.replace(/ /g, '\u00a0');      // trzy rzutki w jednej linijce, a w tłoku jedna pod drugą
    const b = make('button', { type: 'button', onclick() { openEdit(e.i); } }, make('b', { textContent: main, className: c.small || c.main.length > (tight ? 3 : 4) ? 'small' : '' }), make('small', { textContent: sub }));
    b.style.setProperty('--p', color(e.p));
    b.classList.toggle('fura', !!c.bad);
    b.classList.toggle('nowe', e.i === U.mark);
    b.setAttribute('aria-label', `${name(e.p)}, runda ${e.round}: ${c.main}${c.sub ? `, ${c.sub}` : ''}. Popraw.`);
    newest = row.children[e.p + 1];
    newest.replaceChildren(b);
  }
  $('rolls').replaceChildren(make('thead', {}, top), make('tbody', {}, ...rows.filter(Boolean)));
  /* Wszyscy mają się zmieścić bez przesuwania na boki. Najpierw maleją cyfry, a dopiero potem tabela robi się szersza niż ekran. */
  const size = (col, k) => { $('rolls').style.setProperty('--col', `${col}px`); $('rolls').style.setProperty('--k', k); }, col = Math.max(44, Math.floor(room));
  size(col, 1);
  const need = Math.max(0, ...[...$('rolls').querySelectorAll('b')].map(b => b.scrollWidth)) + 6, k = Math.max(0.75, Math.min(1, col / need));
  if (need > col) size(Math.max(col, Math.ceil(need * k)), k);
  for (const s of top.querySelectorAll('th>span')) fit(s, undefined, 12);
  return newest;
}
$('rolled').onclick = () => {
  hush();
  if (U.phase === 'listen') idle();
  Object.assign(U, { view: 'log', mark: -1 });
  draw();
  const sheet = $('sheet'), last = drawLog();      // od razu widać ostatni rzut, także gdy tabela jest szersza niż ekran
  sheet.scrollTop = 1e6;
  if (last) sheet.scrollLeft = last.offsetLeft + last.offsetWidth - sheet.clientWidth;
};
$('logx').onclick = () => {
  U.view = 'game';
  draw();
  if (!U.redone) return;
  U.redone = false;
  if (byVoice()) speak(over() ? `Koniec! Wygrywa ${name(state().win)}.` : turnCall());      // po poprawce mogła wypaść inna kolej
};

/* Poprawianie jednej kolejki: w grach na sumy klawiatura z cyframi, w pozostałych tarcza. W Eliminatorze liczy się też to, co padło po drodze,
   więc gdy ktoś wymienił rzutki, poprawia się rzutki. */
function openEdit(i) {
  const t = S.game.turns[i], e = state().log[i], sum = rules().sums && !(S.game.kind === 'eliminator' && t.darts && t.darts.length);
  U.edit = { i, add: false, p: t.p, round: e ? e.round : 1, text: '', touched: false, bust: !!t.bust, hole: -1, wait: null, darts: sum ? null : (e ? dartsOf(e) : t.darts || []).slice(), dbl: undefined, sure: false };
  Object.assign(U, { view: 'edit', aim: null });
  draw();
}
/* Co wyjdzie z poprawki: { turn, ask, game, e, lost } albo null, gdy takiego wyniku nie da się rzucić. */
function draft() {
  const { i, add, p, text, touched, bust, darts, dbl } = U.edit, g = S.game, t = g.turns[i], G = rules();
  let turn = t, ask = null;
  if (add && !touched) return null;
  if (touched) {
    if (darts) turn = { p, pts: L.sum(darts), darts: darts.slice() };
    else if (bust) turn = { p, pts: 0, darts: null, bust: true };
    else {
      const pts = +text;
      if (text === '' || !L.REACH.has(pts)) return null;
      turn = { p, pts, darts: null };
    }
    if (darts && darts.length < 3) turn.cut = true;
    if (dbl !== undefined) turn.dbl = dbl;
    ask = !turn.bust && G.ask && !darts ? G.ask(R.run(R.before(g, i)), p, Object.assign({}, turn, { dbl: undefined })) : null;
  }
  const game = add ? R.addTurn(g, i, turn) : R.mendTurn(g, i, turn), st = R.run(game);
  return { turn, ask, game, e: Object.assign({ st }, st.log[i]), lost: st.extra };
}
function drawEdit() {
  const E = U.edit, G = rules(), was = R.run(R.before(S.game, E.i)), d = draft(), waiting = d && d.ask && E.dbl === undefined;
  $('edit').style.setProperty('--c', color(E.p));
  $('eround').textContent = `runda ${E.round}`;
  fit($('ewho'), name(E.p));
  $('edrop').textContent = E.sure ? 'Na pewno usuń' : 'Usuń';
  $('edrop').hidden = E.add;
  $('eadd').hidden = E.add || E.sure;
  $('emiss').hidden = !E.add || !E.darts || E.touched && !E.darts.length;
  $('enum').hidden = !!E.darts;
  $('eslots').hidden = !E.darts;
  $('keys').hidden = !!E.darts || !!waiting;
  $('equiz').hidden = !waiting;
  $('epad').toggleAttribute('hidden', !E.darts);
  $('edit').toggleAttribute('data-darts', !!E.darts);
  const t = S.game.turns[E.i];
  if (E.darts) {
    const hole = E.hole < 0 ? E.darts.length : E.hole, all = E.darts.slice();
    if (E.hole >= 0) all.splice(E.hole, 0, null);
    $('eslots').replaceChildren(...[0, 1, 2].map(k => make('li', { textContent: all[k] ? R.short(all[k]) : U.aim && k === hole ? R.short(U.aim) : '', onclick() {
      if (E.wait) { all[k] = E.wait; typed({ darts: all }); } else if (all[k]) { all[k] = null; Object.assign(E, { hole: k, touched: true, sure: false, darts: all.filter(Boolean) }); draw(); }
    } })));
    $('eslots').toggleAttribute('data-wait', !!E.wait);
    pointed($('epad'), U.aim);
    $('epad').querySelector('.wbite').innerHTML = stuck(E.darts) + (E.wait && !U.aim ? pin([E.wait.x, E.wait.y], '?', false) : '');
  } else fit($('enum'), E.touched || E.add ? (E.bust ? 'Fura' : E.text || '?') : t.bust ? 'Fura' : t.pts);
  $('enum').classList.toggle('stare', !E.touched);
  $('efura').textContent = G.group === '501' || G.title === 'Eliminator' ? 'Fura' : 'Pudło';
  if (waiting) { $('eyes').textContent = d.ask.yes; $('eno').textContent = d.ask.no; }
  const left = was.seats[E.p].left, cell = d && d.e.p !== undefined && !d.e.void ? G.cell(d.e, name) : null;
  const info = [left !== undefined ? `Było ${left}` : '', cell ? (cell.bad && cell.main === 'Fura' ? `fura, ${cell.sub}` : cell.sub) : ''].filter(Boolean).join(', ');
  $('enote').textContent = tied(E.sure ? (E.i < S.game.turns.length - 1 ? 'Ten wynik zniknie, a każdy następny przejdzie na osobę wcześniej.' : 'Ten wynik zniknie.')
    : E.add && !E.touched ? 'Telefon czegoś nie zapisał? Podaj to tutaj, a każdy następny wynik przejdzie na osobę dalej.'
    : E.wait ? `${named(E.wait)}, ale zamiast której? Dotknij jej u góry.`
    : !d ? (E.text === '' ? 'Wpisz, ile wpadło' : `Trzema rzutkami nie da się rzucić ${E.text}`)
    : waiting ? d.ask.text
    : E.darts && !E.touched ? (!E.darts.length ? 'Pokaż na tarczy, gdzie wpadły rzutki.' : E.darts.length < 3 ? 'Dotknij złej rzutki u góry albo dołóż na tarczy brakującą.' : 'Pokaż na tarczy dobre pole albo dotknij u góry złej rzutki.')
    : E.darts && E.hole >= 0 ? 'Teraz dotknij tarczy tam, gdzie wpadła. Pudło? Zapisz.'
    : d.lost ? `Gra kończy się tutaj, więc ${d.lost === 1 ? 'zniknie 1 późniejsza kolejka' : `${R.plural(d.lost, 'zniknie', 'znikną', 'zniknie')} ${d.lost} ${R.plural(d.lost, 'późniejsza kolejka', 'późniejsze kolejki', 'późniejszych kolejek')}`}`
    : E.darts && E.darts.length && E.darts.length < 3 ? [info, 'Reszta to pudła? Zapisz.'].filter(Boolean).join('. ')
    : info);
  $('esave').disabled = !d || waiting || !E.touched || !!E.wait;
  $('esave').textContent = 'Zapisz';
  return color(E.p);
}
const closeEdit = mark => { U.edit = null; Object.assign(U, { view: 'log', aim: null, mark }); draw(); };
/* Zmiana w historii: liczy się wszystko od tej kolejki, a poprawka głosem ostatniego wyniku przestaje działać. */
function rewrite(game, mark) {
  const won = R.winner(S.game);
  S.game = R.carry(S.game, game);
  wins(won);
  fresh = null;
  flow++;
  Object.assign(U, { phase: 'idle', quiz: null, asked: false, live: null, said: '', note: '', redone: true });
  save();
  closeEdit(mark);
}
const typed = change => { Object.assign(U.edit, { touched: true, dbl: undefined, sure: false, bust: false, hole: -1, wait: null }, change); draw(); };
$('keys').replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => make('button', { type: 'button', textContent: n, onclick() { press(n); } })),
  make('button', { type: 'button', id: 'efura', className: 'mala', onclick() { typed($('efura').textContent === 'Fura' ? { bust: true, text: '' } : { text: '0' }); } }),
  make('button', { type: 'button', textContent: '0', onclick() { press(0); } }),
  make('button', { type: 'button', className: 'mala', ariaLabel: 'Skasuj cyfrę', innerHTML: '<svg viewBox="0 0 36 26" aria-hidden="true"><path d="M12 2H33V24H12L2 13ZM18 9L26 17M26 9L18 17"/></svg>', onclick() { typed({ text: U.edit.text.slice(0, -1) }); } }));
const press = n => typed({ text: (U.edit.text + n).replace(/^0+(?=\d)/, '').slice(-3) });
$('eyes').onclick = () => { U.edit.dbl = true; draw(); };
$('eno').onclick = () => { U.edit.dbl = false; draw(); };
$('eadd').onclick = () => { Object.assign(U.edit, { add: true, touched: false, text: '', bust: false, dbl: undefined, sure: false, hole: -1, wait: null, darts: U.edit.darts && [] }); draw(); };
$('emiss').onclick = () => typed({ darts: [] });
$('ecancel').onclick = () => closeEdit(-1);
$('esave').onclick = () => { const d = draft(); if (d) rewrite(R.trim(d.game), U.edit.i); };
$('edrop').onclick = () => {
  if (!U.edit.sure) { U.edit.sure = true; return draw(); }
  rewrite(R.trim(R.dropTurn(S.game, U.edit.i)), -1);
};
/* Trzy rzutki już są, a ktoś dotyka tarczy: pokazuje, co wpadło naprawdę, więc trzeba jeszcze wiedzieć, zamiast której. */
touchable($('epad'), () => true, d => {
  const { darts, hole } = U.edit, all = darts.slice();
  if (all.length > 2) { Object.assign(U.edit, { wait: d, sure: false }); draw(); return true; }
  all.splice(hole < 0 ? all.length : hole, 0, d);
  typed({ darts: all });
  return true;
});

/* ---------- Start ---------- */

new ResizeObserver(() => { if (U.view !== 'wall') draw(); }).observe(document.body);

drawBoard($('board'));
drawBoard($('epad'));
drawBoard($('hits'), SHOWN);
const boot = hot => { load(hot); if (S.game) U.view = 'game'; if (S.mode === 'voice') wakeEar(); draw(); };
const live = window.claude && window.claude.hot;  // odświeżenie strony w Claude oddaje stan z powrotem
if (live && live.snapshot) live.snapshot(() => S);
if (live && live.ready) live.ready(boot); else boot(live && live.data);
if (document.fonts) document.fonts.ready.then(draw);                  // imiona mierzą się na nowo, gdy krój już jest
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.controller?.postMessage('odśwież');      // strona przyszła z pamięci telefonu, więc niech w tle dociągnie się nowa wersja
}
}
