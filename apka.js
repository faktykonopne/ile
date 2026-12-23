/* Ekran, głos i kamera. Liczenie i rozumienie mowy siedzą w logika.js */
{
'use strict';
const L = window.Logika;
const $ = id => document.getElementById(id);
const wait = ms => new Promise(r => setTimeout(r, ms));
const INK = '#17130e';
const COLORS = [['Żółty', '#ffc61a'], ['Niebieski', '#58b4ff'], ['Czerwony', '#ff7461'], ['Zielony', '#45cf83'],
  ['Różowy', '#ff9bd2'], ['Fioletowy', '#b79dff'], ['Biały', '#f2e5c4'], ['Turkusowy', '#35d0cf']];
const HEARS = !!(navigator.mediaDevices && window.AudioWorkletNode && window.Worker && window.WebAssembly);
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const INSIDE = /FBA[NV]|Instagram|; wv\)/.test(navigator.userAgent);              // strona otwarta wewnątrz Messengera i podobnych
/* Safari na iPhonie urywa mikrofon, gdy telefon mówi, dlatego przed mówieniem trzeba go zamknąć i potem otworzyć od nowa.
   Inne przeglądarki na iPhonie przy każdym otwarciu pokazują komunikat, więc tam mikrofon zostaje otwarty, dopóki działa. */
const SHUT = IOS && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(navigator.userAgent);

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

/* U: to, co widać teraz. `flow` rośnie przy każdej nowej akcji, a kroki starej akcji same się urywają.
   `asked`: ktoś pacnął albo telefon zapytał, więc następne słowa są do niego. `touch`: słuch dopiero się pobiera, na razie gramy palcem. */
const U = { view: 'setup', phase: 'idle', turn: null, fixed: false, count: 0, live: null, said: '', note: '', aim: null, asked: false, touch: false, deaf: false, naming: false, names: '', namesNote: '' };
let flow = 0;

const name = p => S.players[p].name.trim() || COLORS[S.players[p].c][0];
const color = p => COLORS[S.players[p].c][1];
const freeColor = () => COLORS.findIndex((_, c) => !S.players.some(p => p.c === c));
const voiceWanted = () => HEARS && S.mode === 'voice' && !U.deaf;
const byVoice = () => voiceWanted() && !U.touch;
const over = () => L.winner(S.game) >= 0;
/* Tuż po odczytaniu wystarczy „nie, dwadzieścia osiem”, żeby poprawić zapisany wynik, bo nikt następny nie zdążył jeszcze rzucić.
   `turn`: ta kolejka, `until`: do kiedy, liczone od chwili, w której telefon znów słucha. Pacnięcie daje ten czas od nowa.
   `early`: wynik padł zaraz po poprzednim, więc to może być poprawka, której początek zagłuszył telefon.
   `heard`: kiedy telefon zaczął po nim słuchać. Po dwunastu sekundach następna osoba mogła już rzucić. */
let fresh = null, mends = 0;
const last = (k = 1) => S.game.turns[S.game.turns.length - k];
const mendable = () => !!fresh && !!S.game && last() === fresh.turn, mending = () => mendable() && performance.now() < fresh.until;
const soon = () => mendable() && performance.now() - fresh.heard < L.RULE.MEND * 1000;
function mendOn() {
  fresh.heard = fresh.heard || performance.now();
  fresh.until = performance.now() + L.RULE.MEND * 1000;
  setTimeout(draw, L.RULE.MEND * 1000 + 50);      // potem znika podpowiedź
}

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
  if (!setup && voiceWanted()) {                  // z palca na głos przechodzimy między kolejkami, a nie w połowie
    if (ear.percent !== null) U.touch = true;
    else if (U.touch && ear.ready && !S.game.darts.length && U.phase !== 'tally' && finger === null) Object.assign(U, { touch: false, note: '' });
  }
  tune();                                          // najpierw słuch, bo ekran pokazuje, czy telefon słucha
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
  $('asked').textContent = U.names || (U.naming ? (listening() ? 'Słucham…' : loading()) : U.namesNote || 'Kto gra?');
  $('say').hidden = !HEARS;
  $('say').setAttribute('aria-pressed', U.naming);
  const free = freeColor();
  $('add').hidden = free < 0;
  if (free >= 0) $('add').style.setProperty('--c', COLORS[free][1]);
  $('target').hidden = !!S.game;
  $('t' + S.target).checked = true;
  $('watch').checked = S.watch;
  $('watchrow').hidden = !HEARS;
  $('talk').checked = S.talk;
  $('new').hidden = !S.game;
  $('go').textContent = S.game ? 'Wróć do gry' : 'Gramy';
}

/* Zwraca kolor, którym przeglądarka ma zabarwić swój pasek. */
function drawGame() {
  const g = S.game, box = $('game'), done = over() && U.phase !== 'tally';
  const p = U.phase === 'tally' ? U.turn.p : U.live && ['fix', 'undo'].includes(U.live.kind) && last(U.live.move ? 2 : 1) ? last(U.live.move ? 2 : 1).p : done ? L.winner(g) : L.who(g);
  const voice = byVoice() || done;
  const dark = U.phase === 'listen' || !!U.aim;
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
    wireInto($('num'), tally ? U.count : U.phase === 'listen' ? (heard && heard.pts != null ? heard.pts : '?') : L.left(g, p));
    const on = shown ? dartsOf(shown) : heard && heard.pts != null ? heard.darts || L.likely(heard.pts) : [];
    const aims = U.phase === 'idle' && !done ? L.finish(L.left(g, p)) : [];
    $('hits').querySelector('.wbite').innerHTML = aims.length ? aimsOn(aims, color(p), SHOWN) : hitsOn(on, color(shown ? shown.p : p), !!(shown || heard || {}).darts, SHOWN);
    const how = shown ? howCame(shown) : '';
    $('how').textContent = !shown ? (mic.busy && !mic.allowed ? 'Głos nie wychodzi z telefonu' : '') : tally ? (U.fixed ? 'Poprawione' : how) : `${name(shown.p)}: ${shown.bust ? 'za dużo' : !shown.pts ? 'pudło' : !how ? shown.pts : shown.darts ? how + (shown.darts.length > 1 ? ' = ' + shown.pts : '') : `${shown.pts}, ${how}`}`;
    if (tally && U.turn.pts) $('hint').innerHTML = wireTag('−' + U.turn.pts);
    else {
      const text = tally ? (U.turn.bust ? 'Za dużo' : 'Pudło')
        : heard && heard.darts ? listed(heard.darts) + (heard.darts.length < 3 ? ' + …' : '')
        : heard && U.said ? `„${U.said}”`
        : U.note || (done && !voiceWanted() ? 'Pacnij, żeby zagrać jeszcze raz' : !ear.ready || mic.tries ? loading() : aims.length ? aimText(aims) : !listening() ? loading()
        : U.phase === 'listen' ? (done ? 'Powiedz „dawaj”' : 'Mów, np. „trójka, szóstka, dziewiątka”')
        : done ? 'Pacnij albo powiedz „rewanż”' : mending() ? 'Źle? Powiedz „nie” i wynik' : 'Powiedz, ile wpadło');
      $('hint').replaceChildren(...(listening() ? [micIcon] : []), text);
    }
  } else {
    const darts = U.phase === 'tally' ? U.turn.darts || [] : g.darts, aim = U.aim, aims = L.finish(L.left(g, p) - L.sum(darts));
    $('padwho').textContent = aim ? ['', '', 'podwójna ', 'potrójna '][aim.m] + ({ 50: 'środek', 25: 'zielony środek' }[aim.v] || aim.v) : name(p);
    wireInto($('padnum'), aim ? aim.m * aim.v : U.phase === 'tally' ? U.count : L.left(g, p) - L.sum(darts));
    $('slots').innerHTML = [0, 1, 2].map(i => `<li>${darts[i] ? wireTag(darts[i].m * darts[i].v) : ''}</li>`).join('');
    $('board').querySelector('.cel').setAttribute('d', aim ? segment(aim.i, aim.k) : '');
    $('board').querySelector('.wbite').innerHTML = darts.map((d, i) => pin(d.x === undefined ? place(d, 0, 1, RINGS) : [d.x, d.y], i + 1, color(p), true)).join('');
    $('note').textContent = U.phase === 'tally' ? (U.turn.bust ? 'Za dużo, kolejka się nie liczy' : `${U.turn.pts} punktów`.replace(/^1 punktów/, '1 punkt'))
      : U.note || (U.touch ? (ear.ready ? 'Dokończ palcem, od następnej kolejki słucham' : `Pobieram słuch: ${ear.percent}%. Na razie dotykaj pól.`)
      : aims.length && aims.length <= 3 - darts.length ? aimText(aims) : darts.length ? '' : 'Dotknij pola, w którym siedzi rzutka');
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
  $('swap').hidden = !HEARS;
  $('swap').textContent = voiceWanted() ? 'Palcem' : 'Głosem';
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

/* `talking`: telefon mówi albo ledwo skończył. Wtedy nie słucha, żeby nie wziąć własnych słów za wynik. */
let talking = 0;
const endings = new Set();
async function speak(text) {
  if (!synth || !S.talk) return;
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
  const how = !mic.stream || !open || talking || U.phase === 'tally' ? '' : U.naming ? 'imiona' : U.asked ? 'pytanie' : 'sam', key = how && `${how} ${U.view === 'game' && over()} ${U.view === 'game' && mendable() ? fresh.nr : 0}`;
  if (key === ear.key) return;
  ear.key = key;
  waited = 0;
  if (U.live) Object.assign(U, { live: null, said: '', phase: U.asked ? 'listen' : 'idle' });            // urwane w pół słowa, np. gdy padł mikrofon
  const fix = !!how && U.view === 'game' && mendable();
  if (fix && !fresh.until) mendOn();
  ear.worker.postMessage({ co: 'słuchaj', id: ++ear.job, jak: how, koniec: U.view === 'game' && over(), popraw: fix ? { pts: fresh.said, zaraz: fresh.early, dawno: performance.now() - fresh.heard > (L.RULE.MEND + L.RULE.THINK) * 1000, przez: (fresh.until - performance.now()) / 1000 } : null });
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
    if (['NotAllowedError', 'NotFoundError', 'SecurityError'].includes(e.name)) return deaf(INSIDE ? `Tu nie ma mikrofonu. Otwórz stronę w ${IOS ? 'Safari' : 'Chrome'} albo dotykaj pól.` : 'Nie mam dostępu do mikrofonu. Dotykaj pól na tablicy.');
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
  if (mic.tries === 3 && U.view === 'game') U.note = DEAD;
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
  if (m.co === 'wynik') return act(m.r);
  if (m.co === 'słyszę') Object.assign(U, { live: m.r, said: m.tekst, note: '', phase: m.r || U.asked ? 'listen' : 'idle' });
  else if (U.asked) { Object.assign(U, { live: null, said: '', note: 'Nie złapałem, powtórz' }); buzz(); }
  else {
    Object.assign(U, { live: null, said: '', phase: 'idle' });
    if (m.co === 'może') {
      hint(m.nie && mendable() && m.pts === fresh.said ? `Znowu słyszę ${m.pts}, powtórz` : unsure++ ? 'Pacnij w ekran i powtórz'
        : m.popraw && mendable() ? 'Poprawiasz? Powiedz samo „nie” i wynik' : m.nie && mendable() ? 'Poprawiasz? Powiedz „cofnij” i wynik' : 'Nie mam pewności, powtórz');
    }
  }
  draw();
}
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
  if (U.naming) endNames('Nic nie słyszę, wpisz imiona palcem'); else idle();
}

/* Głos odpada: gra idzie dalej na dotyk. „Głosem” na dole próbuje ponownie. */
function deaf(why) {
  if (U.naming) return endNames('Nie słyszę, wpisz imiona palcem');
  flow++;
  Object.assign(U, { deaf: true, phase: 'idle', asked: false, live: null, said: '', note: U.view === 'game' ? why : '' });
  camStop();
  draw();
}

function idle(note = '') {
  flow++;
  Object.assign(U, { phase: 'idle', asked: false, note, live: null, said: '' });
  draw();
}

/* Ktoś pacnął albo podszedł po rzutki: następne słowa są do telefonu, więc liczy się wszystko, co da się zrozumieć.
   Bez tego telefon też słucha, ale bierze tylko wynik powiedziany osobno. */
function ask(auto) {
  flow++;
  hush();
  waited = 0;
  if (!auto && mendable()) mendOn();
  if (auto && mendable()) Object.assign(fresh, { until: Math.min(fresh.until || Infinity, performance.now()), heard: fresh.heard || performance.now() });      // „nie, za pięć minut” to odpowiedź na „jeszcze raz?”
  Object.assign(U, { phase: 'listen', asked: true, note: '', live: null, said: '' });
  draw();
  if (navigator.vibrate) navigator.vibrate(30);
  if (auto) speak(over() ? 'Jeszcze raz?' : `${name(L.who(S.game))}, ile?`);
}

function act(r) {
  U.asked = false;
  unsure = 0;
  const turn = p => L.play(S.game, r.pts, r.darts && { darts: r.darts, cut: r.darts.length < 3 }, p), early = soon(), mine = S.game.turns.length > (r.move ? 1 : 0) ? last(r.move ? 2 : 1).p : undefined;
  if (r.kind === 'score') commit(turn(), { early });
  else if (r.kind === 'bust') commit(L.play(S.game, 0, { bust: true }));
  else if (r.kind === 'again') again();
  else if (r.kind === 'undo' || r.kind === 'fix') { if (r.move) back(true); back(r.pts !== null); if (r.pts !== null && !over()) commit(turn(mine), { fixed: true }); }
  else { idle(); speak(turnCall()); }
}

/* ---------- Przebieg gry ---------- */

/* Przy jednej rzutce do końca wystarczy sama liczba. */
const aimCall = n => { const d = L.finish(n); return d.length > 1 ? ` ${aimText(d)}.` : ''; };
const turnCall = () => { const p = L.who(S.game), rest = L.left(S.game, p); return `Rzuca ${name(p)}, zostaje ${rest}.${aimCall(rest)}`; };

/* Kolejka zapisana: licznik schodzi, telefon czyta wynik, ekran zmienia kolor na następną osobę.
   Gdy telefon mówi, to nie słucha, dlatego mówi krótko i jednym zdaniem: ile zapisał i kto rzuca. */
async function commit(t, { fixed = false, early = false } = {}) {
  const my = ++flow, g = S.game, p = L.who(g), rest = L.left(g, p), what = t.bust ? 'Za dużo.' : t.pts ? `${t.pts}${t.pts === 180 ? '!' : '.'}` : 'Pudło.';
  fresh = byVoice() ? { turn: last(), said: t.said === undefined ? t.pts : t.said, until: 0, heard: 0, early, nr: ++mends } : null;
  if (t.won) S.players[t.p].wins++;
  save();
  hush();
  Object.assign(U, { phase: 'tally', turn: t, fixed, count: t.before, note: '', live: null, said: '', aim: null });
  const from = performance.now(), roll = now => {
    if (my !== flow || U.phase !== 'tally') return;
    const k = Math.min(1, Math.max(0, now - from - 250) / 600);
    U.count = Math.round(t.before + (t.after - t.before) * (1 - (1 - k) ** 3));
    wireInto($(byVoice() ? 'num' : 'padnum'), U.count);
    if (k < 1) requestAnimationFrame(roll);
  };
  draw();
  if (t.pts) requestAnimationFrame(roll);
  const said = speak(t.won ? `Koniec! Wygrywa ${name(t.p)}.`
    : (fixed ? `Poprawione, ${what.toLowerCase()} ` : what + ' ') + (g.n > 1 ? `Rzuca ${name(p)}${rest <= 60 ? `, brakuje ${rest}` : ''}.` : `Zostaje ${rest}.`) + aimCall(rest));
  await wait(byVoice() ? 1500 : 1100);
  if (my !== flow) return;
  U.phase = 'idle';
  wash(draw);
  if (!t.won) return;
  await said;
  await wait(5000);                                // tyle ma ktoś, kto zaraz powie „nie, dwadzieścia”
  while (my === flow && U.phase !== 'idle') await wait(500);
  if (my === flow && cam.near && byVoice()) ask(true);
}

function back(silent) {
  const g = S.game, won = L.winner(g);
  fresh = null;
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
  Object.assign(U, { phase: 'idle', asked: false, note: '', live: null, said: '' });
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

async function stayAwake() {
  try { await navigator.wakeLock.request('screen'); } catch { /* starszy telefon: trzeba wyłączyć wygaszanie ręcznie */ }
}
document.addEventListener('visibilitychange', () => {
  if (U.view !== 'game') return U.naming ? endNames('') : undefined;
  if (document.hidden) { camStop(); hush(); if (U.phase !== 'tally') idle(U.note); }
  else { stayAwake(); camStart(); }
  draw();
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
  speak(`${S.players.length > 1 ? 'Grają' : 'Gra'}: ${S.players.map((_, i) => name(i)).join(', ')}.`);
}
for (const id of ['t301', 't501']) $(id).onchange = () => { S.target = +$(id).value; save(); };
$('talk').onchange = () => { S.talk = $('talk').checked; save(); };
$('watch').onchange = () => { S.watch = $('watch').checked; cam.refused = false; save(); };
$('new').onclick = () => { S.game = S.prev = null; save(); draw(); };

$('go').onclick = async () => {
  const start = !S.game;
  if (start) { S.game = L.newGame(S.target, S.players.length); S.prev = null; }
  Object.assign(U, { view: 'game', naming: false, names: '', deaf: false, touch: false });
  save();
  const first = voiceWanted() && !mic.allowed;
  if (first) mic.asking = mic.busy = true;                  // o mikrofon pytamy od razu, póki ktoś stoi przy telefonie
  wakeEar();
  idle();
  stayAwake();
  camStart();
  const my = flow;
  if (first) { await openMic(); mic.asking = false; }
  if (my === flow && !over()) speak(start ? `Gramy od ${S.target}. Zaczyna ${name(L.who(S.game))}.` : turnCall());
  else draw();
};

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
const boot = hot => { load(hot); if (S.game) U.view = 'game'; if (S.mode === 'voice') wakeEar(); draw(); };
const live = window.claude && window.claude.hot;  // odświeżenie strony w Claude oddaje stan z powrotem
if (live && live.snapshot) live.snapshot(() => S);
if (live && live.ready) live.ready(boot); else boot(live && live.data);
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.controller?.postMessage('odśwież');      // strona przyszła z pamięci telefonu, więc niech w tle dociągnie się nowa wersja
}
}
