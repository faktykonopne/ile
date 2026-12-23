/* Ekran, głos i kamera. Liczenie i rozumienie mowy siedzą w logika.js */
{
'use strict';
const L = window.Logika;
const $ = id => document.getElementById(id);
const wait = ms => new Promise(r => setTimeout(r, ms));
const INK = '#17130e';
const COLORS = [['Żółty', '#ffc61a'], ['Niebieski', '#58b4ff'], ['Czerwony', '#ff7461'], ['Zielony', '#45cf83'],
  ['Różowy', '#ff9bd2'], ['Fioletowy', '#b79dff'], ['Biały', '#f2e5c4'], ['Turkusowy', '#35d0cf']];
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ANDROID = /Android/.test(navigator.userAgent);

/* ---------- Pamięć: zamknięta karta albo padnięty telefon nie kasują gry ---------- */

const KEY = 'ile';
const player = c => ({ name: '', c, wins: 0 });
let S = { players: [player(0), player(1)], target: 301, talk: true, watch: false, mode: 'voice', game: null, prev: null, at: 0 };
function save() {
  S.at = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* tryb prywatny: gramy bez pamięci */ }
}
function load(hot) {
  let old = hot && hot.players ? hot : null;
  if (!old) try { old = JSON.parse(localStorage.getItem(KEY)); } catch { /* jw. */ }
  if (!old || !Array.isArray(old.players) || !old.players.length) return;
  S = Object.assign(S, old);
  if (Date.now() - S.at > 12 * 3600e3) {          // imiona zostają, wczorajsza gra nie
    S.game = S.prev = null;
    S.players.forEach(p => { p.wins = 0; });
  }
}

/* U: to, co widać teraz. `flow` rośnie przy każdej nowej akcji, a kroki starej akcji same się urywają. */
const U = { view: 'setup', phase: 'idle', turn: null, count: 0, live: null, said: '', note: '', aim: null, deaf: false, naming: false, names: '', namesNote: '' };
let flow = 0;

const name = p => S.players[p].name.trim() || COLORS[S.players[p].c][0];
const color = p => COLORS[S.players[p].c][1];
const freeColor = () => COLORS.findIndex((_, c) => !S.players.some(p => p.c === c));
const byVoice = () => !!Rec && S.mode === 'voice' && !U.deaf;
const over = () => L.winner(S.game) >= 0;

/* ---------- Rysowanie ---------- */

/* Cyfry z jednego kawałka drutu, jak numery na obręczy tablicy: [ścieżka, szerokość] */
const WIRE = {
  0: ['M46 12C18 12 11 44 11 80S18 148 46 148 81 116 81 80 74 12 46 12Z', 92],
  1: ['M13 40L43 12V148', 56],
  2: ['M12 46C12 24 28 12 46 12 66 12 80 26 80 46 80 78 36 104 12 148H82', 93],
  3: ['M14 32C20 19 32 12 46 12 65 12 77 25 77 43 77 62 63 74 42 74 67 74 81 89 81 110 81 133 65 148 44 148 28 148 16 140 11 127', 92],
  4: ['M62 12L11 106H88M66 68V148', 98],
  5: ['M77 12H25L18 72C26 65 36 61 47 61 68 61 81 79 81 103 81 131 65 148 44 148 28 148 16 140 11 127', 92],
  6: ['M70 14C36 28 11 66 11 104 11 131 25 148 46 148 67 148 81 131 81 107 81 84 67 69 48 69 31 69 17 81 12 98', 92],
  7: ['M11 12H81C58 52 42 98 38 148', 91],
  8: ['M46 75C29 75 17 61 17 44S29 12 46 12 75 27 75 44 63 75 46 75C25 75 11 91 11 111S25 148 46 148 81 131 81 111 67 75 46 75Z', 92],
  9: ['M22 146C56 132 81 94 81 56 81 29 67 12 46 12S11 29 11 53 25 91 44 91C61 91 75 79 80 62', 92],
  '?': ['M12 44C12 24 27 12 45 12 64 12 78 25 78 44 78 70 45 72 45 104M45 146V148', 90],
  '−': ['M14 82H66', 80], '×': ['M13 58L61 106M61 58L13 106', 74],
  I: ['M12 12V148', 24], l: ['M12 12V122C12 140 20 148 34 148', 42], e: ['M13 102H79C79 77 66 60 46 60S11 78 11 104 26 148 48 148C62 148 72 142 78 132', 90],
};
const wire = (text, shine = true, tall = 1) => {
  let x = 0;
  const parts = [...String(text)].map(ch => { const [d, w] = WIRE[ch]; const at = x; x += w + 17; return [d, at]; });
  const run = (cls, dx) => parts.map(([d, at]) => `<path class="${cls}" d="${d}" transform="translate(${at + dx} ${dx}) scale(1 ${tall})"/>`).join('');
  return { width: x - 17, body: run('drut', 0) + (shine ? run('blysk', -3.5) : '') };
};
/* Jeśli jest miejsce w pionie, cyfry rosną w górę przy tej samej grubości drutu: mają być czytelne z linii rzutu. */
function wireInto(svg, text) {
  const { width } = wire(text), digits = String(text).length;
  const w = Math.max(width, svg.id === 'logo' ? 0 : digits * 92 + (digits - 1) * 17) + 8;   // stałe miejsce na cyfrę, żeby licznik nie skakał
  svg.setAttribute('viewBox', `0 0 ${w} 168`);                                     // mierzymy przy zwykłych proporcjach, a nie po poprzedniej liczbie
  const r = svg.getBoundingClientRect();
  const tall = r.width ? Math.min(1.6, Math.max(1, (r.height / r.width * w - 8) / 160)) : 1, h = 160 * tall + 8;
  svg.setAttribute('viewBox', `${(width - w) / 2} -4 ${w} ${h}`);
  svg.setAttribute('aria-label', text);
  svg.style.setProperty('--k', r.width ? Math.min(r.width / w, r.height / h) : 1);
  svg.innerHTML = wire(text, true, tall).body;
}
const wireTag = text => { const w = wire(text, false); return `<svg viewBox="-1 -1 ${w.width + 2} 162" role="img" aria-label="${text}">${w.body}</svg>`; };

const ORDER = L.ORDER;
/* Pierścienie od środka: [promień, mnożnik, stałe punkty]. Podwójne i potrójne są tu grubsze niż naprawdę,
   żeby dało się w nie trafić palcem, a obręcz z numerami działa jak zwykłe pole. */
const RINGS = [[20, 1, 50], [41, 1, 25], [66, 1], [102, 3], [125, 1], [161, 2], [198, 1]];
/* Tarcza w trybie głosowym tylko pokazuje, więc zwykłe pola mają więcej miejsca na znacznik rzutki. */
const SHOWN = [[19, 1, 50], [38, 1, 25], [75, 1], [101, 3], [140, 1], [165, 2], [198, 1]];
const spot = (r, deg) => `${(r * Math.cos(deg * Math.PI / 180)).toFixed(2)} ${(r * Math.sin(deg * Math.PI / 180)).toFixed(2)}`;
const segment = (i, k, R = RINGS) => {
  const a = i * 18 - 99, b = a + 18, r = R[k][0], q = k ? R[k - 1][0] : 0;
  return R[k][2]
    ? `M${-r} 0A${r} ${r} 0 1 1 ${r} 0A${r} ${r} 0 1 1 ${-r} 0Z` + (q ? `M${-q} 0A${q} ${q} 0 1 0 ${q} 0A${q} ${q} 0 1 0 ${-q} 0Z` : '')
    : `M${spot(r, a)}A${r} ${r} 0 0 1 ${spot(r, b)}L${spot(q, b)}A${q} ${q} 0 0 0 ${spot(q, a)}Z`;
};
const rimNumber = (i, c, R, big) => {
  const n = wire(ORDER[i], false);
  return `<g color="${c}" transform="translate(${spot((R[5][0] + R[6][0]) / 2, i * 18 - 90)}) scale(${big ? 0.165 : 0.135}) translate(${-n.width / 2} -80)">${n.body}</g>`;
};
function drawBoard(svg, R = RINGS) {
  let out = `<circle r="199" fill="${INK}"/>`;
  ORDER.forEach((v, i) => {
    const black = i % 2 === 0;
    for (let k = 2; k < 6; k++) {
      const fill = R[k][1] === 1 ? (black ? '#2b241b' : 'var(--sisal)') : (black ? 'var(--red)' : 'var(--green)');
      out += `<path class="segment" d="${segment(i, k, R)}" fill="${fill}"/>`;
    }
    out += rimNumber(i, '#f2e5c4', R);
  });
  svg.innerHTML = out + `<path class="segment" d="${segment(0, 1, R)}" fill="var(--green)"/><path class="segment" d="${segment(0, 0, R)}" fill="var(--red)"/><path class="cel" fill="#fff"/><g class="wbite"></g>`;
}

/* Środek pola. Kilka rzutek w tym samym polu rozsuwa się, żeby żadna nie zniknęła, a pudła lądują obok tarczy. */
function place(d, j, n, R) {
  if (!d.v) return [[177, 177], [-177, 177], [-177, -177]][j];
  const mid = k => (R[k][0] + R[k - 1][0]) / 2;
  const gap = 33;
  if (d.v > 20) return [(j - (n - 1) / 2) * gap, d.v === 25 ? -mid(1) : 0];
  const inner = d.m === 1 && n > 1 && j === n - 1;                  // zwykłe pole jest po obu stronach potrójnego
  const r = mid(inner ? 2 : [0, 4, 5, 3][d.m]) - (d.m === 2 ? 5 : 0), side = inner ? 0 : (j - ((d.m === 1 && n > 1 ? n - 1 : n) - 1) / 2) * gap;
  const a = ORDER.indexOf(d.v) * Math.PI / 10;
  return [r * Math.sin(a) + side * Math.cos(a), side * Math.sin(a) - r * Math.cos(a)];
}
/* Numerek rzutki: pełny siedzi na pewno, pusty mógł trafić właśnie tu. */
function pin(at, n, c, sure) {
  const w = wire(n, false), [disc, ink] = sure ? [INK, c] : [c, INK];
  return `<g transform="translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})"><circle class="numerek" r="18" fill="${disc}" stroke="${ink}"/>` +
    `<g color="${ink}" transform="scale(.15) translate(${-w.width / 2} -80)">${w.body}</g></g>`;
}
/* Rzutki 1, 2 i 3 na tarczy: reszta przygasa, trafione pola świecą kolorem gracza. `sure`: ktoś je wymienił, a nie podał samej sumy. */
function hitsOn(darts, c, sure, R) {
  const marks = darts.flatMap((d, i) => [d, ...(d.or || [])].map(f => ({ m: f.m, v: f.v, n: i + 1, sure: sure && !d.or })));
  let lit = '', pins = '';
  marks.forEach((x, at) => {
    const same = marks.filter(y => y.m === x.m && y.v === x.v), i = ORDER.indexOf(x.v);
    const field = k => `<path class="segment" d="${segment(Math.max(i, 0), k, R)}" fill="${c}"${x.sure ? '' : ' opacity=".6"'}/>`;
    if (x.v && same[0] === x) lit += x.v > 20 ? field(x.v === 25 ? 1 : 0) : x.m === 1 ? field(2) + field(4) : field(x.m === 2 ? 5 : 3);
    /* Numer pola świeci raz. Czy to podwójna, czy potrójna, mówi napis pod tarczą: na obręczy „2×11” chowało się pod znacznikami. */
    if (i >= 0 && marks.findIndex(y => y.v === x.v) === at) lit += `<path class="segment" d="${segment(i, 6, R)}" fill="${c}"/>` + rimNumber(i, INK, R, true);
    pins += pin(place(x, same.indexOf(x), same.length, R), x.n, c, x.sure);
  });
  return (lit ? `<circle r="199" fill="${INK}" opacity=".62"/>` : '') + lit + pins;
}
/* Końcówka: pola, w które warto celować. Bez numerków, bo to jeszcze nie są trafienia. */
function aimsOn(darts, c, R) {
  const each = darts.filter((d, i) => darts.findIndex(x => x.v === d.v) === i);
  return `<circle r="199" fill="${INK}" opacity=".62"/>` + each.map(d => {
    const i = ORDER.indexOf(d.v), [x, y] = place(d, 0, 1, R);
    return [2, 4, 6].map(k => `<path class="segment" d="${segment(i, k, R)}" fill="${c}"/>`).join('') + rimNumber(i, INK, R, true) +
      `<g class="tu" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="13"/><circle r="3"/></g>`;
  }).join('');
}
const aimText = darts => { const v = darts.map(d => d.v), last = v.pop(); return `Celuj w ${v.length ? v.join(', ') + ' i ' : ''}${last}`; };

/* „3 + 6 + 9”, „3×20 + 5” */
const listed = darts => darts.map(d => (d.m > 1 && !d.or ? `${d.m}×${d.v}` : d.m * d.v)).join(' + ');
/* Rzutki z zapisanej kolejki. Gdy padła sama suma: takie, które ją najpewniej dały. */
const dartsOf = t => t.darts || L.likely(t.pts);
const howCame = t => {
  const d = dartsOf(t);
  return t.bust || !L.sum(d) ? '' : t.darts ? listed(d) : d.length > 1 ? 'np. ' + listed(d) : '';
};

/* Kreski wygranych, jak kredą na tablicy: co piąta przekreśla cztery poprzednie. */
function tally(n) {
  if (!n) return '';
  if (n > 10) return `<small>${n}×</small>`;
  let d = '', x = 2;
  for (let i = 1; i <= n; i++) {
    if (i % 5) { d += `M${x} 2V18`; x += 5; } else { d += `M${x - 23} 16L${x - 1} 4`; x += 5; }
  }
  return `<svg class="wins" viewBox="0 0 ${x} 20" role="img" aria-label="wygrane: ${n}"><path d="${d}"/></svg>`;
}

function draw() {
  const setup = U.view === 'setup';
  $('setup').hidden = !setup;
  $('game').hidden = setup;
  $('tint').content = setup ? INK : drawGame();
  if (setup) drawSetup();
}

function drawSetup() {
  const list = $('names');
  if (list.children.length !== S.players.length || S.players.some((p, i) => list.children[i].dataset.c != p.c)) {
    list.replaceChildren(...S.players.map((p, i) => {
      const li = document.createElement('li');
      li.dataset.c = p.c;
      li.style.setProperty('--c', COLORS[p.c][1]);
      li.innerHTML = `<input id="imie${i}" maxlength="14" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done">` +
        (S.players.length > 1 ? '<button type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4L16 16M16 4L4 16"/></svg></button>' : '');
      const [input, x] = li.children;
      input.placeholder = 'Wpisz imię';
      input.setAttribute('aria-label', `Imię, kolor ${COLORS[p.c][0].toLowerCase()}`);
      input.oninput = () => { p.name = input.value; save(); };
      input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
      if (x) {
        x.setAttribute('aria-label', `Usuń: ${name(i)}`);
        x.onclick = () => { S.players.splice(i, 1); if (S.game) L.dropPlayer(S.game, i); S.prev = null; save(); draw(); };
      }
      return li;
    }));
  }
  S.players.forEach((p, i) => { const f = $('imie' + i); if (f !== document.activeElement) f.value = p.name; });
  $('asked').textContent = U.names ? `„${U.names}”` : U.naming ? 'Słucham…' : U.namesNote || 'Kto gra?';
  $('say').hidden = !Rec;
  $('say').setAttribute('aria-pressed', U.naming);
  const free = freeColor();
  $('add').hidden = free < 0;
  if (free >= 0) $('add').style.setProperty('--c', COLORS[free][1]);
  $('target').hidden = !!S.game;
  $('t' + S.target).checked = true;
  $('watch').checked = S.watch;
  $('watchrow').hidden = !Rec || !navigator.mediaDevices;
  $('talk').checked = S.talk;
  $('new').hidden = !S.game;
  $('go').textContent = S.game ? 'Wróć do gry' : 'Gramy';
}

/* Zwraca kolor, którym przeglądarka ma zabarwić swój pasek. */
function drawGame() {
  const g = S.game, box = $('game'), done = over() && U.phase !== 'tally';
  const p = U.phase === 'tally' ? U.turn.p : done ? L.winner(g) : L.who(g);
  const voice = byVoice() || done;
  const dark = U.phase === 'ask' || U.phase === 'listen' || !!U.aim;
  box.dataset.phase = U.phase;
  box.toggleAttribute('data-dark', dark);
  box.toggleAttribute('data-over', done && !dark);
  box.toggleAttribute('data-live', U.live !== null);
  box.toggleAttribute('data-pad', !voice);
  box.style.setProperty('--c', color(p));
  $('face').hidden = !voice;
  $('pad').hidden = voice;

  if (voice) {
    const heard = U.phase === 'listen' ? U.live : null, last = g.turns[g.turns.length - 1];
    /* Na tarczy są rzutki z trwającej kolejki, a między kolejkami ostatnie zapisane, żeby dało się sprawdzić, co telefon policzył. */
    const shown = U.phase === 'tally' ? U.turn : U.phase === 'idle' ? last : null, tally = U.phase === 'tally';
    $('eye').toggleAttribute('hidden', !cam.on);
    $('who').textContent = done ? `Wygrywa ${name(p)}` : name(p);
    wireInto($('num'), tally ? U.count : U.phase === 'ask' ? '?' : U.phase === 'listen' ? (heard && heard.pts != null ? heard.pts : '?') : L.left(g, p));
    const on = shown ? dartsOf(shown) : heard && heard.pts != null ? heard.darts || L.likely(heard.pts) : [];
    const aims = U.phase === 'idle' && !done ? L.finish(L.left(g, p)) : [];
    $('hits').querySelector('.wbite').innerHTML = aims.length ? aimsOn(aims, color(p), SHOWN) : hitsOn(on, color(shown ? shown.p : p), !!(shown || heard || {}).darts, SHOWN);
    const how = shown ? howCame(shown) : '';
    $('how').textContent = !shown ? '' : tally ? how : `${name(shown.p)}: ${shown.bust ? 'za dużo' : !shown.pts ? 'pudło' : !how ? shown.pts : shown.darts ? how + (shown.darts.length > 1 ? ' = ' + shown.pts : '') : `${shown.pts}, ${how}`}`;
    if (tally && U.turn.pts) $('hint').innerHTML = wireTag('−' + U.turn.pts);
    else $('hint').textContent =
      tally ? (U.turn.bust ? 'Za dużo' : 'Pudło')
      : U.phase === 'ask' ? (done ? 'Jeszcze raz?' : 'Ile wpadło?')
      : U.phase === 'listen' ? (heard && heard.darts ? listed(heard.darts) + (heard.darts.length < 3 ? ' + …' : '') : U.said ? `„${U.said}”` : done ? 'Powiedz „dawaj”' : 'Mów, np. „trójka, szóstka, dziewiątka”')
      : done ? 'Pacnij, gramy jeszcze raz'
      : U.note || (aims.length ? aimText(aims) : cam.on ? 'Podejdź po rzutki, zapytam' : 'Pacnij i powiedz, ile');
  } else {
    const darts = U.phase === 'tally' ? U.turn.darts || [] : g.darts, aim = U.aim, aims = L.finish(L.left(g, p) - L.sum(darts));
    $('padwho').textContent = aim ? ['', '', 'podwójna ', 'potrójna '][aim.m] + ({ 50: 'środek', 25: 'zielony środek' }[aim.v] || aim.v) : name(p);
    wireInto($('padnum'), aim ? aim.m * aim.v : U.phase === 'tally' ? U.count : L.left(g, p) - L.sum(darts));
    $('slots').innerHTML = [0, 1, 2].map(i => `<li>${darts[i] ? wireTag(darts[i].m * darts[i].v) : ''}</li>`).join('');
    $('board').querySelector('.cel').setAttribute('d', aim ? segment(aim.i, aim.k) : '');
    $('board').querySelector('.wbite').innerHTML = darts.map((d, i) => pin(d.x === undefined ? place(d, 0, 1, RINGS) : [d.x, d.y], i + 1, color(p), true)).join('');
    $('note').textContent = U.phase === 'tally' ? (U.turn.bust ? 'Za dużo, kolejka się nie liczy' : `${U.turn.pts} punktów`.replace(/^1 punktów/, '1 punkt'))
      : U.note || (aims.length && aims.length <= 3 - darts.length ? aimText(aims) : darts.length ? '' : 'Dotknij pola, w którym siedzi rzutka');
    $('rest').textContent = darts.length ? 'Reszta pudło' : 'Same pudła';
  }

  const cols = S.players.length > 4 ? Math.ceil(S.players.length / 2) : S.players.length;
  $('table').style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
  $('table').replaceChildren(...S.players.map((pl, i) => {
    const li = document.createElement('li'), span = document.createElement('span'), b = document.createElement('b');
    li.style.setProperty('--p', color(i));
    if (i === p) li.setAttribute('aria-current', 'true');
    span.textContent = name(i);
    b.innerHTML = wireTag(L.left(g, i)) + tally(pl.wins);
    li.append(span, b);
    return li;
  }));
  $('plus').hidden = freeColor() < 0;
  $('swap').hidden = !Rec;
  $('swap').textContent = byVoice() ? 'Palcem' : 'Głosem';
  return dark ? INK : color(p);
}

/* Kolor następnej osoby rozlewa się od środka ekranu. */
function wash(change) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(change);
  else change();
}

/* ---------- Telefon mówi ---------- */

const synth = window.speechSynthesis;
let voice = null, uttered;                        // `uttered` trzyma wypowiedź, bo Chrome gubi zdarzenia porzuconych
function pickVoice() {
  const pl = synth.getVoices().filter(v => /^pl/i.test(v.lang));
  voice = pl.find(v => /premium|enhanced|google|natural/i.test(v.name)) || pl[0] || null;
}
if (synth) { pickVoice(); if (synth.addEventListener) synth.addEventListener('voiceschanged', pickVoice); }

/* `always`: na iPhonie nasłuch budzi się tylko zaraz po wypowiedzi, więc przy wyłączonym głosie telefon mówi bezgłośnie. */
async function speak(text, always) {
  if (!synth || (!S.talk && !always)) return;
  if (IOS && ear) {
    if (ear.fresh) return;                         // nasłuch wciąż czeka na pierwsze słowo, a mówienie by go ogłuszyło
    const my = flow;
    await earClosed();
    if (my !== flow) return;                       // w tym czasie ktoś zdążył coś kliknąć
  }
  return new Promise(done => {
    const u = uttered = new SpeechSynthesisUtterance(text);
    u.lang = 'pl-PL';
    if (voice) u.voice = voice;
    u.rate = 1.05;
    u.volume = S.talk ? 1 : 0;
    const limit = setTimeout(end, 1500 + text.length * 110);
    function end() { clearTimeout(limit); u.onend = u.onerror = null; done(); }
    u.onend = u.onerror = end;
    synth.speak(u);
  });
}
const hush = () => { if (synth) synth.cancel(); };

/* ---------- Telefon słucha ---------- */

/* iPhone (iOS 27, bugs.webkit.org/show_bug.cgi?id=321436) głuchnie na dobre, gdy nasłuch zostanie przerwany albo gdy telefon mówi
   w jego trakcie, a cisza nigdy go nie kończy. Dlatego tam nic go nie przerywa: kończy się sam po odpowiedzi, a jeśli nikt się nie odezwał,
   następne pacnięcie po prostu go przejmuje. */
let ear = null;                                   // trwający nasłuch: { rec, gone, fresh: jeszcze nikt się w nim nie odezwał }
const waiting = () => IOS && ear && ear.fresh ? ear.rec : null;
let works = false;                                // czy przeglądarka choć raz oddała usłyszany tekst
let begun = false;                                // czy nasłuch choć raz ruszył; wcześniej na ekranie może wisieć pytanie o mikrofon
let silent = 0;                                   // iPhone: ile razy z rzędu nie przyszło zupełnie nic

/* Wersje całej wypowiedzi od najpewniejszej. Przy pauzach telefon oddaje ją w kawałkach, każdy z własnymi wersjami. */
const versions = parts => parts.reduce((all, alts) => all.flatMap(([t, k]) => alts.map((a, j) => [`${t} ${a.trim()}`, k + j])).sort((a, b) => a[1] - b[1]).slice(0, 12), [['', 0]]).map(a => a[0].trim());

/* Ile ciszy znaczy „skończyłem”. Trzy rzutki to komplet, ale po jednej czy dwóch ktoś może jeszcze szukać następnej.
   Kto nie chce czekać, mówi „dwadzieścia punktów” albo pacnie drugi raz. */
const more = r => !!r && r.kind === 'score' && !r.whole && (r.unsure || (r.darts ? r.darts.length < 3 : r.pts > 0 && r.pts <= 20 || r.pts === 25));
const patience = r => !r ? 1500 : more(r) ? 2600 : r.kind === 'undo' && r.pts === null ? 1200 : 700;

/* Chrome na komputerze przetrzymuje samotne „sześćdziesiąt”, a z „siedemdziesiąt” oddaje „7”, dopóki nie usłyszy czegoś jeszcze.
   Dlatego słucha tu nie wprost z mikrofonu, tylko ze ścieżki, do której w ciszy da się dorzucić krótkie „a”. Słyszy je tylko Chrome.
   Mikrofon wchodzi do niej dopiero po `open`, więc nasłuch może ruszyć już w czasie pytania i nie gubi początku odpowiedzi. */
const LINES = !ANDROID && !!navigator.mediaDevices && ((navigator.userAgentData || {}).brands || []).some(b => b.brand === 'Google Chrome' && +b.version >= 135);
let sound = null, lineRefused = false;
async function openLine() {
  if (!LINES || lineRefused) return null;
  let mic = null;
  const close = () => { if (mic) mic.getTracks().forEach(t => t.stop()); mic = null; };
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    sound = sound || new AudioContext();
    await Promise.race([sound.resume(), wait(400)]);                             // bez dotknięcia ekranu dźwięk może się nie obudzić
    const born = sound.currentTime;
    for (let i = 0; i < 8 && sound.currentTime - born < 0.05; i++) await wait(50);
    if (sound.currentTime - born < 0.05) throw 0;                                  // zegar dźwięku stoi, np. w zamkniętym laptopie
    const from = sound.createMediaStreamSource(mic), to = sound.createMediaStreamDestination(), meter = new AnalyserNode(sound, { fftSize: 2048 });
    from.connect(meter);
    const px = new Float32Array(meter.fftSize);
    /* Mowa wystaje i ponad niedawną ciszę, i na tle ostatnich głośnych chwil. Równy szum albo muzyka to nie mowa. */
    let top = 0, low = 1, heard = 0;
    const loud = () => {
      meter.getFloatTimeDomainData(px);
      const now = Math.sqrt(px.reduce((s, v) => s + v * v, 0) / px.length);
      top = Math.max(top * 0.98, now);
      low = Math.min(Math.max(low, 1e-4) * 1.01, now);
      if (now < 0.002 || now < top * 0.3 || now < low * 2.5) return false;
      heard = performance.now();
      return true;
    };
    const ears = setInterval(loud, 50);
    return { track: to.stream.getAudioTracks()[0], loud, silence: () => performance.now() - heard,
      open: () => from.connect(to), nudge: () => vowel(to), close: () => { clearInterval(ears); close(); } };
  } catch (e) {
    lineRefused = !!e && e.name === 'NotAllowedError';                             // raz odmówione: nie pytamy przy każdej kolejce
    close();
    return null;
  }
}
/* „A” z trzech formantów, jak w prostym syntezatorze. Zwykły szum nie wystarcza. */
function vowel(to) {
  const at = sound.currentTime + 0.02, osc = new OscillatorNode(sound, { type: 'sawtooth' }), env = new GainNode(sound, { gain: 0 });
  osc.frequency.setValueAtTime(135, at);
  osc.frequency.linearRampToValueAtTime(105, at + 0.4);
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(0.5, at + 0.05);
  env.gain.setValueAtTime(0.5, at + 0.3);
  env.gain.linearRampToValueAtTime(0, at + 0.42);
  for (const [frequency, Q, gain] of [[750, 9, 1], [1250, 11, 0.6], [2600, 14, 0.25]]) {
    osc.connect(new BiquadFilterNode(sound, { type: 'bandpass', frequency, Q })).connect(new GainNode(sound, { gain })).connect(env);
  }
  env.connect(to);
  osc.start(at);
  osc.stop(at + 0.45);
}

/* Jedno słuchanie: od startu do ciszy. `live` dostaje na bieżąco { texts, seen } i oddaje { pause, sign }: ile ciszy znaczy koniec
   i co już wiadomo. Gadanie, które nic nie zmienia, nie przedłuża słuchania. `limit`: po tylu ms bez słowa daje spokój.
   `line`: ścieżka z openLine. `ready`: woła, gdy naprawdę już słucha. `once`: nasłuch na jedno zdanie, w Chrome łapie samotne słowa, które w ciągłym czasem przepadają.
   `held`: trwający nasłuch do przejęcia. */
function hear(live, { brief, limit, once, line, ready, held } = {}) {
  return new Promise(resolve => {
    const rec = held || new Rec();
    rec.lang = 'pl-PL';
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.continuous = !IOS && !ANDROID && !once;      // bez tego Chrome kończy po pierwszym słowie, gdy ktoś dyktuje z pauzami
    let texts = [], error = '', quiet, lost, more = false, sign, due = Infinity, closed = false, gone;
    let textAt = 0, speechAt = 0, nudgeAt = 0, nudges = 0;                       // `textAt`: kiedy tekst się ostatnio zmienił
    const seen = [], me = { rec, gone: new Promise(r => { gone = r; }), fresh: true };
    const finish = why => {
      if (closed) return;
      closed = true;
      [quiet, lost, longest].forEach(clearTimeout);
      clearInterval(watch);
      if (why !== 'end' && !IOS) why ? rec.abort() : rec.stop();                 // na iPhonie nie wolno przerywać nasłuchu
      if (line) line.close();
      resolve({ texts, seen, error, ended: why === 'end', dead: why === 'dead', lost: why === 'lost' });
    };
    /* Ani wyniku, ani błędu, ani końca: na iPhonie to zwykła cisza albo głuchy nasłuch. Jeśli wyniki były, to ktoś po prostu gada bez przerwy.
       Za pierwszym razem liczy się dopiero od startu, bo wcześniej ktoś czyta pytanie o mikrofon, a na iPhonie są takie nawet trzy z rzędu. */
    const enough = () => finish(limit || texts.length ? 'limit' : 'dead'), longer = IOS ? 9000 : 12000;
    let longest = setTimeout(enough, limit || (begun ? longer : 60000));
    /* Kiedy dorzucić „a”: raz po pierwszym tekście albo gdy go nie ma, a potem, gdy ktoś coś powiedział i nic z tego nie wyszło. */
    const heardAt = () => performance.now() - line.silence();
    const watch = line && setInterval(() => {
      const now = performance.now(), calm = line.silence(), from = textAt || speechAt && speechAt + 800;
      if (!from || nudges > 2) return;
      if (nudges ? calm < 700 || heardAt() < Math.max(textAt, nudgeAt) + 250 : now - from < (calm > 100 ? 600 : 1400)) return;
      nudges++;
      nudgeAt = now;
      line.nudge();
    }, 100);
    /* Koniec czekania na następną rzutkę, chyba że ktoś przed chwilą coś powiedział: tekst dochodzi z sekundę po głosie albo po „a”. */
    const late = () => !!line && more && performance.now() - Math.max(heardAt(), nudgeAt) < 1300;
    const done = (tries = 0) => { if (late() && tries < 9) quiet = setTimeout(done, 300, tries + 1); else finish(); };
    rec.onstart = () => {
      if (!begun && !limit && !closed) { clearTimeout(longest); longest = setTimeout(enough, longer); }
      begun = true;
      if (brief) rec.stop();
    };
    rec.onaudiostart = () => { if (ready) ready(); };
    /* Ktoś mówi, a tekstu nie ma, choć zwykle jest po sekundzie: słowo przepadło, więc lepiej dopytać, niż czekać. */
    rec.onspeechstart = () => {
      if (IOS || texts.length || closed) return;
      if (limit) clearTimeout(longest);
      speechAt = performance.now();
      lost = setTimeout(() => finish('lost'), 3400);
    };
    rec.onresult = e => {
      me.fresh = false;
      if (closed) return;
      clearTimeout(lost);
      const all = Array.from(e.results), was = texts[0];
      texts = versions(all.map(r => Array.from(r, a => a.transcript)));
      if (texts[0] !== was) textAt = performance.now();
      seen.push(...texts);
      works = true;
      silent = 0;
      const now = live({ texts, seen });
      /* Android oznacza zgadywanki jako ostateczne, tylko z zerową pewnością. */
      const sure = all.every(r => r.isFinal && r[0].confidence > 0), pause = sure ? now.pause : Math.max(now.pause, IOS ? 2500 : 1600);
      if (now.sign === sign && performance.now() + pause >= due) return;
      sign = now.sign;
      more = now.more;
      due = performance.now() + pause;
      clearTimeout(quiet);
      quiet = setTimeout(done, pause);
    };
    const stopped = () => { if (ear === me) ear = null; gone(); finish('end'); };
    rec.onerror = e => { error = e.error; me.fresh = false; setTimeout(stopped, 500); };   // Safari po odmowie nie przysyła już końca
    rec.onend = stopped;
    ear = me;
    if (held) { if (ready) ready(); return; }
    try { if (line) rec.start(line.track); else rec.start(); } catch { ear = null; gone(); error = line ? 'audio-capture' : 'start'; finish('end'); }
  });
}
async function earClosed() {
  const old = ear;
  if (!old) return;
  if (!IOS) old.rec.abort();
  await Promise.race([old.gone, wait(3000)]);
  if (ear === old) ear = null;                     // utknął, więc nikt więcej na niego nie czeka
}

/* Głos odpada: gra idzie dalej na dotyk. „Głosem” na dole próbuje ponownie. */
function deaf(why) {
  flow++;
  if (ear) ear.fresh = false;                      // tego nasłuchu już nie przejmiemy
  Object.assign(U, { deaf: true, phase: 'idle', note: why });
  camStop();
  draw();
}
const NO_MIC = ['not-allowed', 'service-not-allowed', 'audio-capture'];
function earBroken(out, again, auto) {
  const noService = out.error === 'service-not-allowed';                      // mikrofon jest, a mowy nikt nie rozpozna
  if (out.error === 'network' || noService && navigator.onLine === false) deaf('Głos potrzebuje internetu. Na razie dotykaj pól na tablicy.');
  else if (noService) deaf(navigator.standalone ? 'Z ikony głos tu nie działa. Otwórz apkę w Safari albo dotykaj pól.' : 'Rozpoznawanie mowy jest zablokowane. Dotykaj pól na tablicy.');
  else if (NO_MIC.includes(out.error)) deaf('Nie mam dostępu do mikrofonu. Dotykaj pól na tablicy.');
  else if (out.dead && IOS && (auto && works || ++silent < 2)) return false;  // raz to może być zwykła cisza, a przy kamerze ktoś mógł tylko podejść
  else if (out.dead && cam.on) { silent = 0; camStop(); cam.refused = true; idle('Przy włączonej kamerze nic nie słyszę. Pacnij i powiedz.'); }
  else if (out.dead || out.lost && again && !works) {
    silent = 0;
    deaf(IOS ? 'Telefon ogłuchł. Dotykaj pól albo zamknij i otwórz przeglądarkę.' : 'Ta przeglądarka nie oddaje tego, co słyszy. Dotykaj pól na tablicy.');
  }
  else return false;
  return true;
}

function idle(note = '') {
  flow++;
  if (ear && !IOS) ear.rec.abort();
  Object.assign(U, { phase: 'idle', note, live: null, said: '' });
  draw();
}

/* Pytanie „ile?” i słuchanie odpowiedzi. auto = zapytała czujka, nikt nie dotykał ekranu. */
async function ask(auto) {
  const my = ++flow;
  let text = over() ? 'Jeszcze raz?' : auto ? `${name(L.who(S.game))}, ile?` : 'Ile?';
  hush();
  for (let tries = 0; my === flow; tries++) {
    Object.assign(U, { phase: 'ask', note: '', live: null, said: '' });
    draw();
    let before = null, got = null, gotFrom = '', out;     // `before`: to, co padło, zanim telefon sam przerwał słuchanie
    const whole = o => {
      const texts = before ? versions([before.texts, o.texts]) : o.texts;
      return { texts, seen: before ? before.seen.concat(texts) : o.seen };
    };
    const live = o => {
      if (my !== flow) return { pause: 0 };
      const w = whole(o), said = w.texts[0], r = L.understand(w.texts, over(), w.seen);
      if (r || !said.startsWith(gotFrom)) { got = r; gotFrom = said; }        // samo dogadywanie po wyniku niczego nie zmienia
      U.said = said;
      U.live = got;
      draw();
      return { pause: patience(got), sign: got ? JSON.stringify(got) : said, more: more(got) };
    };

    const held = waiting();
    if (!held) await earClosed();
    const talk = held ? null : speak(text, IOS), line = await openLine();
    let warm = null, late;
    const ready = new Promise(on => {
      if (line && my === flow) warm = hear(live, { line, ready: on });
      else on();
    });
    await talk;
    await Promise.race([ready, wait(900)]);
    if (my !== flow) { if (line) line.close(); return; }
    const listening = () => {                             // ekran mówi „mów” dopiero, gdy telefon naprawdę słucha
      clearTimeout(late);
      if (my !== flow || U.phase !== 'ask') return;
      U.phase = 'listen';
      draw();
      if (navigator.vibrate) navigator.vibrate(30);
    };
    if (warm) { line.open(); listening(); } else {
      warm = hear(live, { once: tries > 0, ready: listening, held });
      late = setTimeout(listening, 700);
    }
    for (;;) {
      out = await warm;
      clearTimeout(late);
      if (my !== flow) return;
      if (line && NO_MIC.includes(out.error)) { lineRefused = true; break; }
      if (!before && earBroken(out, tries > 0, auto)) return;
      if (out.texts.length) before = whole(out);
      if (!(out.ended && out.texts.length && more(got)) || IOS) break;
      warm = hear(live, { limit: 2600 });
    }

    if (got) return act(got);
    if (line && lineRefused) { tries--; continue; }        // tu nasłuch nie chce ścieżki, więc jeszcze raz wprost z mikrofonu
    const mute = !before && !out.lost;
    if (tries || (mute && !(auto && cam.near))) {
      const sorry = !mute ? 'Nie złapałem. Pacnij i powtórz.' : auto ? '' : 'Nic nie słyszę. Pacnij i powtórz.';
      idle(sorry);
      if (sorry) speak(sorry);                             // na głos, bo inaczej ktoś pomyśli, że wynik już wszedł
      return;
    }
    U.phase = 'ask';
    draw();
    if (mute) await wait(2000);
    text = mute ? 'Ile?' : 'Nie łapię. Ile?';
  }
}

function act(r) {
  const turn = () => L.play(S.game, r.pts, r.darts && { darts: r.darts, cut: r.darts.length < 3 });
  if (r.kind === 'score') commit(turn());
  else if (r.kind === 'bust') commit(L.play(S.game, 0, { bust: true }));
  else if (r.kind === 'again') again();
  else if (r.kind === 'undo') { back(r.pts !== null); if (r.pts !== null && !over()) commit(turn()); }
  else { idle(); speak(turnCall()); }
}

/* ---------- Przebieg gry ---------- */

/* Przy jednej rzutce do końca wystarczy sama liczba. */
const aimCall = n => { const d = L.finish(n); return d.length > 1 ? ` ${aimText(d)}.` : ''; };
const turnCall = () => { const p = L.who(S.game), rest = L.left(S.game, p); return `Rzuca ${name(p)}, zostaje ${rest}.${aimCall(rest)}`; };

/* Kolejka zapisana: licznik schodzi, telefon czyta wynik, ekran zmienia kolor na następną osobę. */
async function commit(t) {
  const my = ++flow, g = S.game;
  if (t.won) S.players[t.p].wins++;
  save();
  hush();
  Object.assign(U, { phase: 'tally', turn: t, count: t.before, note: '', live: null, said: '', aim: null });
  draw();
  const from = performance.now(), roll = now => {
    if (my !== flow || U.phase !== 'tally') return;
    const k = Math.min(1, Math.max(0, now - from - 250) / 600);
    U.count = Math.round(t.before + (t.after - t.before) * (1 - (1 - k) ** 3));
    wireInto($(byVoice() ? 'num' : 'padnum'), U.count);
    if (k < 1) requestAnimationFrame(roll);
  };
  if (t.pts) requestAnimationFrame(roll);
  await Promise.all([
    speak(t.won ? `Koniec! Wygrywa ${name(t.p)}.` : t.bust ? `Za dużo. Zostaje ${t.after}.` : t.pts ? `${t.pts}${t.pts === 180 ? '!' : '.'} Zostaje ${t.after}.` : 'Pudło.'),
    wait(byVoice() ? 1500 : 1100),
  ]);
  if (my !== flow) return;
  U.phase = 'idle';
  wash(draw);
  if (t.won) {
    await wait(2000);
    if (my === flow && cam.near && byVoice()) ask(true);
  } else if (g.n > 1) {
    const p = L.who(g), rest = L.left(g, p);
    speak(`Rzuca ${name(p)}${rest <= 60 ? `, brakuje ${rest}` : ''}.${aimCall(rest)}`);
  }
}

function back(silent) {
  const g = S.game, won = L.winner(g);
  if (L.undo(g)) { if (won >= 0) S.players[won].wins--; }
  else if (S.prev && S.prev.n === g.n) { S.game = S.prev; S.prev = null; }
  else return idle();
  if (byVoice()) S.game.darts = [];
  hush();
  save();
  idle();
  if (!silent && byVoice() && !over()) speak(`Cofnięte. ${turnCall()}`);
}

function again() {
  hush();
  S.prev = S.game;
  S.game = L.newGame(S.target, S.players.length, S.game.first + 1);
  save();
  flow++;
  Object.assign(U, { phase: 'idle', note: '', live: null, said: '' });
  wash(draw);
  speak(`Gramy od ${S.target}. Zaczyna ${name(L.who(S.game))}.`);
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
    U.note = 'Bez kamery też działa: pacnij i powiedz, ile.';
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

async function stayAwake() {
  try { await navigator.wakeLock.request('screen'); } catch { /* starszy telefon: trzeba wyłączyć wygaszanie ręcznie */ }
}
document.addEventListener('visibilitychange', () => {
  if (U.view !== 'game') return;
  if (document.hidden) { camStop(); hush(); if (ear) ear.fresh = false; if (U.phase !== 'tally') idle(U.note); }
  else { stayAwake(); camStart(); }
});

/* ---------- Dotyk ---------- */

/* Nowa osoba może dojść też w trakcie: zaczyna od pełnej puli i wchodzi na koniec kolejki. */
function addPlayer(called = '') {
  const c = freeColor();
  if (c < 0) return false;
  S.players.push(Object.assign(player(c), { name: called }));
  if (S.game) S.game.n++;
  S.prev = null;
  return true;
}
function addAndType() {
  if (!addPlayer()) return;
  save();
  draw();
  const field = $('imie' + (S.players.length - 1));
  field.focus();                                  // od razu klawiatura
  field.scrollIntoView({ block: 'center' });
}
$('add').onclick = addAndType;
$('plus').onclick = () => { toPlayers(); addAndType(); };

/* „Kuba, Ola i Bartek”: najpierw wypełnia puste paski, potem dokłada następne. */
$('say').onclick = async () => {
  if (document.activeElement) document.activeElement.blur();
  if (U.naming) { U.naming = false; U.names = ''; flow++; if (ear && !IOS) ear.rec.stop(); return draw(); }
  const my = ++flow;
  hush();
  Object.assign(U, { naming: true, names: '', namesNote: '' });
  draw();
  const held = waiting();
  if (!held) await Promise.all([speak('Kto gra?', IOS), earClosed()]);
  if (my !== flow) return;
  const out = await hear(({ texts }) => { if (my === flow) { U.names = texts[0]; draw(); } return { pause: 1300, sign: texts[0] }; }, { held });
  if (my !== flow) return;
  const heard = L.namesFrom(out.texts[0] || '');
  Object.assign(U, { naming: false, names: '',
    namesNote: heard.length ? '' : NO_MIC.includes(out.error) || out.dead ? 'Nic nie słyszę, wpisz imiona palcem' : 'Nie złapałem imion, jeszcze raz?' });
  for (const n of heard) {
    if (S.players.some(p => p.name.trim().toLowerCase() === n.toLowerCase())) continue;
    const empty = S.players.find(p => !p.name.trim());
    if (empty) empty.name = n;
    else if (!addPlayer(n)) break;
  }
  save();
  draw();
  if (heard.length) speak(`${S.players.length > 1 ? 'Grają' : 'Gra'}: ${S.players.map((_, i) => name(i)).join(', ')}.`);
};
for (const id of ['t301', 't501']) $(id).onchange = () => { S.target = +$(id).value; save(); };
$('talk').onchange = () => { S.talk = $('talk').checked; save(); };
$('watch').onchange = () => { S.watch = $('watch').checked; cam.refused = false; save(); };
$('new').onclick = () => { S.game = S.prev = null; save(); draw(); };

$('go').onclick = async () => {
  U.naming = false;
  U.names = '';
  const start = !S.game;
  if (start) { S.game = L.newGame(S.target, S.players.length); S.prev = null; }
  U.view = 'game';
  U.deaf = lineRefused = false;
  save();
  idle();
  stayAwake();
  camStart();
  const hello = () => over() ? null : speak(start ? `Gramy od ${S.target}. Zaczyna ${name(L.who(S.game))}.` : turnCall(), IOS);
  /* iPhone pyta o mikrofon dopiero przy pierwszym pacnięciu, bo nasłuchu na zapas nie wolno by potem przerwać. */
  if (!byVoice() || IOS) return hello();
  /* O mikrofon pytamy od razu, póki ktoś stoi przy telefonie. */
  const my = flow;
  let allowed = false;
  try { allowed = (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { /* nie każda przeglądarka to umie */ }
  if (my !== flow || ear) return;
  if (allowed) return hello();
  const out = await hear(() => ({ pause: 0 }), { brief: true });
  if (U.view !== 'game' || U.phase !== 'idle' || earBroken(out)) return;
  if (my === flow) hello();
};

let tapped = 0;
$('face').onclick = () => {
  const now = performance.now();
  if (now - tapped < 600) return;                 // pacnięcie całą dłonią to często dwa dotknięcia
  tapped = now;
  if (over() && U.phase !== 'tally') return again();
  camStart();
  if (U.phase === 'listen') {                     // drugie pacnięcie: „już powiedziałem” albo „nieważne”
    const r = U.live;
    if (!IOS && ear) ear.rec.stop();
    return r ? act(r) : idle();
  }
  ask(false);
};

$('back').onclick = () => back(false);
$('swap').onclick = () => {
  const voiceNow = byVoice();
  S.mode = voiceNow ? 'board' : 'voice';
  U.deaf = lineRefused = false;
  S.game.darts = [];
  hush();
  save();
  idle();
  if (voiceNow) camStop(); else camStart();
};
function toPlayers() { hush(); camStop(); idle(); U.view = 'setup'; U.namesNote = ''; draw(); }
$('quit').onclick = toPlayers;

/* Palec na tablicy: przyłóż, przesuń, aż na górze będzie właściwe pole, puść. */
function pointAt(e) {
  const r = $('board').getBoundingClientRect(), k = 400 / Math.min(r.width, r.height);
  const x = (e.clientX - r.left - r.width / 2) * k, y = (e.clientY - r.top - r.height / 2) * k, d = Math.hypot(x, y);
  if (d > 215) return null;
  let n = RINGS.findIndex(q => d <= q[0]);
  if (n < 0) n = RINGS.length - 1;
  const i = (Math.round((Math.atan2(y, x) * 180 / Math.PI + 90) / 18) + 20) % 20;
  return { m: RINGS[n][1], v: RINGS[n][2] || ORDER[i], x, y, i, k: n };
}
let finger = null;
$('board').onpointerdown = e => {
  if (U.phase === 'tally' || finger !== null) return;
  finger = e.pointerId;
  $('board').setPointerCapture(finger);
  U.aim = pointAt(e);
  U.note = '';
  draw();
};
$('board').onpointermove = e => {
  if (e.pointerId !== finger) return;
  const a = pointAt(e), b = U.aim;
  if ((a && a.m + '/' + a.v) === (b && b.m + '/' + b.v)) { U.aim = a; return; }
  U.aim = a;
  draw();
};
const lift = keep => e => {
  if (e.pointerId !== finger) return;
  const d = U.aim;
  finger = null;
  U.aim = null;
  if (keep && d) {
    if (navigator.vibrate) navigator.vibrate(15);
    const t = L.addDart(S.game, { m: d.m, v: d.v, x: d.x, y: d.y });
    if (t) return commit(t);
    save();
  }
  draw();
};
$('board').onpointerup = lift(true);
$('board').onpointercancel = lift(false);
$('rest').onclick = () => { if (U.phase !== 'tally') commit(L.endTurn(S.game)); };

/* ---------- Start ---------- */

new ResizeObserver(() => { if (U.view === 'game') draw(); }).observe($('game'));

wireInto($('logo'), 'Ile?');
for (const n of [301, 501]) $('t' + n).insertAdjacentHTML('afterend', wireTag(n));
drawBoard($('crop'));
drawBoard($('board'));
drawBoard($('hits'), SHOWN);
const boot = hot => { load(hot); if (S.game) U.view = 'game'; draw(); };
const live = window.claude && window.claude.hot;  // odświeżenie strony w Claude oddaje stan z powrotem
if (live && live.snapshot) live.snapshot(() => S);
if (live && live.ready) live.ready(boot); else boot(live && live.data);
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.controller?.postMessage('odśwież');      // strona przyszła z pamięci telefonu, więc niech w tle dociągnie się nowa wersja
}
}
