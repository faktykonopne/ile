/* Zasady gry, rozumienie wyniku ze słuchu i czujka ruchu.
   Nic tu nie dotyka ekranu, dlatego da się to sprawdzać testami: node --test */
(function (root) {
  'use strict';

  /* ---------- Zasady: schodzimy z 301 albo 501 dokładnie do zera ---------- */

  const sum = darts => darts.reduce((s, d) => s + d.m * d.v, 0);

  const newGame = (target, n, first = 0) => ({ target, n, first: first % n, turns: [], darts: [] });

  const lastTurn = g => g.turns[g.turns.length - 1];

  const who = g => (g.turns.length ? (lastTurn(g).p + 1) % g.n : g.first);

  const left = (g, p) => g.target - g.turns.reduce((s, t) => (t.p === p ? s + t.pts : s), 0);

  const winner = g => (g.turns.length && left(g, lastTurn(g).p) === 0 ? lastTurn(g).p : -1);

  /* Zapisuje całą kolejkę. Za dużo punktów = kolejka się nie liczy. */
  function play(g, pts, extra) {
    const p = who(g), before = left(g, p), bust = pts > before;
    const turn = Object.assign({ p, pts: bust ? 0 : pts, bust }, extra);
    g.turns.push(turn);
    g.darts = [];
    return Object.assign({ before, after: before - turn.pts, won: before === turn.pts }, turn);
  }

  /* Jedna rzutka wskazana palcem. Zwraca kolejkę, jeśli ta rzutka ją kończy. */
  function addDart(g, d) {
    g.darts.push(d);
    const pts = sum(g.darts);
    return g.darts.length === 3 || pts >= left(g, who(g)) ? play(g, pts, { darts: g.darts }) : null;
  }

  /* „Reszta pudło”: kolejka kończy się przed trzecią rzutką. */
  const endTurn = g => play(g, sum(g.darts), { darts: g.darts, cut: true });

  /* Cofa ostatnią rzutkę albo ostatnią kolejkę. */
  function undo(g) {
    if (g.darts.length) { g.darts.pop(); return true; }
    const t = g.turns.pop();
    if (!t) return false;
    if (t.darts) g.darts = t.cut ? t.darts : t.darts.slice(0, -1);
    return true;
  }

  /* Ktoś odpada w trakcie: znikają jego kolejki, reszta gra dalej. */
  function dropPlayer(g, p) {
    if (who(g) === p) g.darts = [];
    g.turns = g.turns.filter(t => t.p !== p).map(t => (t.p > p ? Object.assign({}, t, { p: t.p - 1 }) : t));
    g.n -= 1;
    g.first = (g.first > p ? g.first - 1 : g.first) % g.n;
  }

  /* ---------- Tablica ---------- */

  /* Pola od góry, zgodnie z zegarem. */
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

  /* Jak często amator trafia w które pole: celuje w dwudziestkę albo w środek i rozrzuca rzutki na kilkanaście centymetrów.
     Wymiary jak na prawdziwej tablicy, w milimetrach. Klucz: „3x20” to potrójna dwudziestka, „1x0” to pudło. */
  const CHANCE = (() => {
    const c = {};
    let all = 0;
    for (let r = 1; r < 300; r += 2) for (let a = 0; a < 360; a += 3) {
      const x = r * Math.sin(a * Math.PI / 180), y = r * Math.cos(a * Math.PI / 180);
      const aim = (ty, s) => Math.exp(-(x * x + (y - ty) ** 2) / (2 * s * s)) / (s * s);
      const w = r * (0.6 * aim(103, 52) + 0.4 * aim(0, 90)), v = ORDER[Math.round(a / 18) % 20];
      const f = r > 170 ? '1x0' : r > 162 ? `2x${v}` : r > 107 || r < 99 && r > 16 ? `1x${v}` : r > 98 ? `3x${v}` : r > 6 ? '1x25' : '1x50';
      c[f] = (c[f] || 0) + w;
      all += w;
    }
    for (const f in c) c[f] /= all;
    return c;
  })();
  const chance = d => CHANCE[`${d.m}x${d.v}`] || 1e-4;

  /* Pola warte dokładnie tyle punktów, od najczęstszego: 36 to podwójna 18 albo potrójna 12. */
  const fields = n => [n <= 20 || n === 25 || n === 50 ? { m: 1, v: n } : null, n > 20 && n % 2 === 0 && n <= 40 ? { m: 2, v: n / 2 } : null,
    n > 20 && n % 3 === 0 && n <= 60 ? { m: 3, v: n / 3 } : null].filter(Boolean).sort((a, b) => chance(b) - chance(a));

  /* Najbardziej prawdopodobne rzutki dla samej sumy: 60 to pewnie trzy dwudziestki, a nie potrójna i dwa pudła. */
  const LIKELY = (() => {
    const one = Object.keys(CHANCE).map(k => ({ m: +k[0], v: +k.slice(2), p: CHANCE[k] })), best = {};
    one.forEach((a, i) => { for (let j = i; j < one.length; j++) for (let k = j; k < one.length; k++) {
      const b = one[j], c = one[k], n = a.m * a.v + b.m * b.v + c.m * c.v;
      const p = a.p * b.p * c.p * (i === j && j === k ? 1 : i === j || j === k ? 3 : 6);
      if (!best[n] || p > best[n].p) best[n] = { p, d: [a, b, c] };
    } });
    return best;
  })();
  const likely = n => (LIKELY[n] ? LIKELY[n].d.filter(d => d.v).sort((a, b) => b.m * b.v - a.m * a.v).map(({ m, v }) => ({ m, v })) : []);

  /* Czym zejść do zera, gdy brakuje najwyżej 60: dwudziestki i reszta. Zwykłe pola, bo amatorowi łatwiej o dwa takie niż o jedną podwójną. */
  const finish = n => (n > 0 && n <= 60 ? Array.from({ length: Math.ceil(n / 20) }, (_, i) => ({ m: 1, v: Math.min(20, n - 20 * i) })) : []);

  /* Wyniki, które da się rzucić trzema rzutkami (np. 179 się nie da). */
  const REACH = new Set(Object.keys(LIKELY).map(Number));

  /* ---------- Ze słuchu na rzutki ----------
     Telefon zapisuje „trzy, sześć” tak samo jak „trzydzieści sześć”: 36. Rozróżnia je dopiero komplet wersji:
     osobne liczby choć raz wracają ze spacją („3 6”), a prawdziwe 36 nigdy, najwyżej z myślnikiem („3-6”).
     Sprawdzone na nagraniach: testy/nagrania.json. */

  const WORDS = {
    zero: 0, jeden: 1, dwa: 2, trzy: 3, cztery: 4, piec: 5, szesc: 6, siedem: 7, osiem: 8,
    dziewiec: 9, dziesiec: 10, jedenascie: 11, dwanascie: 12, trzynascie: 13, czternascie: 14,
    pietnascie: 15, szesnascie: 16, siedemnascie: 17, osiemnascie: 18, dziewietnascie: 19,
    dwadziescia: 20, trzydziesci: 30, czterdziesci: 40, piecdziesiat: 50, szescdziesiat: 60,
    siedemdziesiat: 70, osiemdziesiat: 80, dziewiecdziesiat: 90, sto: 100,
  };
  /* dwudziest+ka, +kę, +ki… */
  const STEMS = {
    jedyn: 1, dwoj: 2, troj: 3, czwor: 4, piat: 5, szost: 6, siodem: 7, osem: 8, dziewiat: 9,
    dziesiat: 10, jedenast: 11, dwunast: 12, trzynast: 13, czternast: 14, pietnast: 15, szesnast: 16,
    siedemnast: 17, osiemnast: 18, dziewietnast: 19, dwudziest: 20, trzydziest: 30, czterdziest: 40,
    piecdziesiat: 50, szescdziesiat: 60, siedemdziesiat: 70, osiemdziesiat: 80, dziewiecdziesiat: 90,
    stow: 100, set: 100,
  };
  const TRIPLE = /^(potrojn\w*|tripl\w*|tripel|trypl\w*|trebl\w*|trebel|t)$/;
  const DOUBLE = /^(podwojn\w*|doubl\w*|dabl\w*|dabel|dubl\w*|dubel|debel|d)$/;
  const BULL = /^(bull?|bulla|bula|bulls|bullseye|bol|pull|srodek|oko)$/;
  const OUTER = /^(zielon\w*|zewnetrzn\w*|pojedyncz\w*|mal[ya])$/;
  const MISS = /^(pudl[oa]|nic|obok|nietrafion\w*|sciana|podloga)$/;
  const TIMES = /^(x|razy|po)$/;
  const TENNER = /^(dych[ay]|dyche|dych|dyszk[aei]|dyszek)$/;
  const TOTAL = /^(razem|suma|sumie|lacznie|czyli|daje)$/;
  const FILLER = /^(no|i|a|to|ten|ta|e+|y+|hm+|mam|jest|bylo|bedzie|punkt\w*|zl|plus|oraz|potem|jeszcze|chyba|raz|w|na|za|wynik|pole|wpadl\w*|trafil\w*|rzucil\w*|rzut\w*|jedna|jedno|druga|trzecia|kurde|dobra|ok|okej)$/;

  const plain = s => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const wordsOf = text => plain(text).replace(/(\d)-(?=\d)/g, '$1')      // „4-5” to 45 zapisane cyfra po cyfrze
    .replace(/(^|\D)([123])\/(\d)/g, '$1$2 razy $3')                     // „3/19” to „trzy dziewiętnastki”
    .replace(/(\d\D)0([1-9])(?!\d)/g, '$1$2')                           // „20 05”, jak godzina, to „dwadzieścia, pięć”
    .replace(/\b(dwa|trzy|czter|piec|szesc|siedem|osiem|dziewiec)y? (dziesci|dziescia|dziesiat)\b/g, '$1$2')   // „dwa dzieścia” przecięte pauzą
    .replace(/[×*]/g, ' x ').match(/\d+|[a-z]+/g) || [];

  /* „sto”, „dwadzieścia”, „trzy” to po polsku jedna liczba, a „trzy”, „sześć” dwie. */
  function spoken(words, i) {
    let v = WORDS[words[i]], n = 1;
    const fits = u => u > 0 && (v && v % 100 === 0 ? u < 100 : v % 100 >= 20 && v % 10 === 0 && u < 10);
    while (fits(WORDS[words[i + n]])) v += WORDS[words[i + n++]];
    return { s: String(v), n };
  }

  /* Gdzie w ciągu cyfr słychać granicę między liczbami. Zbiera to ze wszystkich wersji i podpowiedzi na żywo. */
  function seams(texts) {
    const runs = new Map();
    for (const t of new Set(texts)) {
      const words = wordsOf(t);
      let run = '', cuts = [];
      const end = () => { if (cuts.length) runs.set(run, new Set([...(runs.get(run) || []), ...cuts])); run = ''; cuts = []; };
      for (let i = 0; i < words.length; i++) {
        const w = words[i], num = /^\d/.test(w) ? { s: w, n: 1 } : w in WORDS ? spoken(words, i) : null;
        if (!num) { if (!FILLER.test(w)) end(); continue; }
        if (run) cuts.push(run.length);
        run += num.s;
        i += num.n - 1;
      }
      end();
    }
    return runs;
  }
  function cutRun(parts, runs) {
    const run = parts.join(''), cuts = new Set();
    let at = 0;
    for (const p of parts) cuts.add(at += p.length);
    for (const [r, c] of runs) {
      if (r.startsWith(run)) c.forEach(k => cuts.add(k));
      else for (let o = run.indexOf(r); o >= 0; o = run.indexOf(r, o + 1)) c.forEach(k => cuts.add(o + k));
    }
    return [...cuts].filter(k => k < run.length).sort((a, b) => a - b).concat(run.length).map((k, i, all) => run.slice(i ? all[i - 1] : 0, k));
  }

  /* Tekst jako lista: { s } to liczba, której jeszcze nie znamy znaczenia, { d } to rzutki nazwane wprost. */
  function items(text, runs) {
    const words = wordsOf(text), out = [];
    let noise = 0, late = 0, m = 0, count = 0, total = null, mark = false;   // `late`: obce słowa już po pierwszej liczbie
    const last = () => out[out.length - 1];
    /* Rzutka nazwana słowem. `many`: „dwudziestki”, więc liczba przed nią mówi, ile ich było. */
    const put = (d, many, digits) => {
      let k = count;
      const p = last();
      if (!k && p && p.s && many && /[23]$/.test(p.s)) {
        k = +p.s.slice(-1);
        out.pop();
        if (p.s.length > 1) out.push({ s: /^2.$/.test(p.s) ? '20' : p.s.slice(0, -1) });   // „22 piątki” = 20 i dwie piątki
      } else if (!k && p && p.s === '1' && !many && !digits) out.pop();                    // „1 dwudziestka” = jedna dwudziestka
      out.push({ d: Array.from({ length: k || 1 }, () => d) });
      m = count = 0;
    };
    const number = s => {
      const n = +s;
      if (mark && out.length) { total = n; mark = false; return; }
      if (!m) { if (count && n <= 20) put({ m: 1, v: n }, false, true); else { if (count) out.push({ s: String(count) }); count = 0; out.push({ s }); } return; }
      if (n && n <= 20) return put({ m, v: n }, false, true);
      if (n === 25 && m === 2 || n === 50) return put({ m: 1, v: 50 }, false, true);
      if (n > 20 && n < 30) { put({ m, v: 20 }, false, true); return number(String(n - 20)); }   // „potrójna 25” to potrójna 20 i 5
      if (n % m === 0 && n / m <= 20 && n) return put({ m, v: n / m }, false, true);             // „potrójna, 57” to potrójna 19
      const k = +s.slice(0, 2) <= 20 && s.length > 2 ? 2 : 1;
      put({ m, v: +s.slice(0, k) }, false, true);
      number(s.slice(k));
    };

    for (let i = 0; i < words.length; i++) {
      const w = words[i], noun = w.match(/^(.+?)(ka|ke|ko|ce|ki)$/);
      if (TRIPLE.test(w) || DOUBLE.test(w)) {
        if (m) return null;
        m = TRIPLE.test(w) ? 3 : 2;
      } else if (/^\d/.test(w) || w in WORDS) {
        const parts = [];                                                                        // cały ciąg liczb naraz, żeby dało się go pociąć
        let j = i;
        for (; j < words.length; j++) {
          if (/^\d/.test(words[j])) parts.push(words[j]);
          else if (words[j] in WORDS) { const x = spoken(words, j); parts.push(x.s); j += x.n - 1; }
          else break;
        }
        i = j - 1;
        cutRun(parts, runs).forEach(number);
      } else if (w === 'dwie') count = 2;
      else if (TIMES.test(w)) { if (last() && /^[23]$/.test(last().s)) count = +out.pop().s; }
      else if (OUTER.test(w) && BULL.test(words[i + 1] || '')) { put({ m: 1, v: 25 }); i++; }
      else if (BULL.test(w)) put({ m: 1, v: 50 });
      else if (MISS.test(w)) put({ m: 1, v: 0 }, w === 'pudla');
      else if (TENNER.test(w)) {
        const p = last();
        if (p && /^([2-9]|1[0-8])$/.test(p.s) && !m) { out.pop(); number(String(p.s * 10)); }    // „sześć dych”
        else number(count ? '20' : '10');
        count = 0;
      } else if (noun && noun[1] in STEMS || /^stow[aey]$/.test(w)) {
        const v = noun ? STEMS[noun[1]] : 100;
        if (v <= 20) put({ m: m || 1, v }, noun[2] === 'ki'); else number(String(v));
      } else if (TOTAL.test(w)) mark = true;
      else if (w === 'przy' && i === words.length - 1 && out.length) number('3');               // „9 9 przy”: tak telefon słyszy „trzy”
      else if (!FILLER.test(w)) { noise++; if (out.length || count || m) late++; }
    }
    if (m) return null;
    if (count) out.push({ s: String(count) });
    /* „11 20 26” po „jedenaście, dwadzieścia, sześć”: Chrome umie powtórzyć dwudziestkę. 25 zostaje, bo to zielony środek.
       Samo „20 26” to raczej „dwadzieścia, dwadzieścia, sześć”, ale bywa, że to dopiero dwie pierwsze rzutki. */
    const twice = i => i > 0 && out[i - 1].s === '20' && /^2[1-9]$/.test(out[i].s), unsure = out.length === 2 && twice(1);
    if (out.length > 2) out.forEach((x, i) => { if (twice(i) && x.s !== '25') x.s = x.s[1]; });
    return { unsure, out, noise, late, total, whole: mark || words.some(w => /^punkt/.test(w)) };   // „razem 20”, „20 punktów”: to już wszystko
  }

  /* Ile „kosztuje” takie odczytanie: im rzadsze trafienie, tym drożej. Wartość z podwójnej lub potrójnej mało kto podaje samą liczbą. */
  const price = n => { const f = fields(n); return f.length ? (n > 20 ? 0.9 : 0) - Math.log(f.reduce((s, d) => s + chance(d), 0.002)) : Infinity; };
  const value = n => { const [d, ...or] = fields(n); return or.length ? Object.assign({}, d, { or }) : d; };

  /* Na jakie rzutki da się rozłożyć liczba usłyszana wśród innych: 9 → 9, 26 → 20 i 6, 36 → podwójna 18.
     `glued`: kawałek ciągu, w którym nic nie wskazuje granic („369”). Prawdziwe „36, 9” telefon zawsze rozdziela, więc to raczej 3, 6 i 9.
     Zera też nikt prawie nie mówi, tylko „pudło”. */
  function ways(s, room, glued) {
    if (room < 1) return [];
    const out = [], n = +s, clean = s === '0' || s[0] !== '0', ten = n - n % 10, odd = !glued ? 0 : n > 29 ? 5 : n ? 0 : 4;
    if (clean && fields(n).length) out.push({ d: [value(n)], c: price(n) + odd });
    if (/^0[1-9]$/.test(s)) out.push({ d: [value(n)], c: price(n) });                            // „2005”, jak rok: dwudziestka i piątka
    if (clean && n > 20 && n < 70 && n % 10 && room > 1) out.push({ d: [value(ten), value(n % 10)], c: price(ten) + price(n % 10) + odd });
    if (/^[23](1\d|20)$/.test(s) && +s[0] <= room) out.push({ d: Array(+s[0]).fill(value(+s.slice(1))), c: 2 + s[0] * price(+s.slice(1)) });   // „320” = trzy dwudziestki
    for (let k = 1; k <= 2 && k < s.length; k++) {
      const a = s.slice(0, k), rest = s.slice(k);
      if (k === 2 && a[0] === '0' || rest === '0' && n <= 180) continue;
      for (const x of ways(a, room - 1, true)) for (const y of ways(rest, room - x.d.length, true)) out.push({ d: x.d.concat(y.d), c: x.c + y.c + 2 });
    }
    return out;
  }

  /* Rzutki z całej listy albo null, gdy się w trzech nie mieszczą. Najtańsze odczytanie wygrywa. */
  function darts(list) {
    let all = [{ d: [], c: 0 }];
    for (const x of list) {
      all = all.flatMap(a => (x.d ? [{ d: x.d, c: 0 }] : ways(x.s, 3 - a.d.length)).map(b => ({ d: a.d.concat(b.d), c: a.c + b.c })))
        .filter(a => a.d.length <= 3);
    }
    return all.sort((a, b) => a.c + 1.2 * (3 - a.d.length) - b.c - 1.2 * (3 - b.d.length))[0] || null;
  }

  function read(text, runs) {
    const said = plain(text).split(/\bnie\b/), fixed = said.length > 1 && read(said.pop(), runs);
    if (fixed) return fixed;                                                                     // „siedem, nie, siedemdziesiąt”
    const r = items(text, runs);
    if (!r || !r.out.length || r.late > 2) return null;
    const list = r.out, one = list.length === 1 && list[0].s, val = x => (x.s ? +x.s : sum(x.d));
    if (one && String(+one) === one && +one <= 180) return REACH.has(+one) ? { pts: +one, darts: null, noise: r.noise, whole: r.whole } : null;
    /* „7, 70”: jedną rzutką nie da się zdobyć więcej niż 60, więc taka dziesiątka na końcu to suma albo poprawka.
       Chrome umie też oddać z „sześćdziesiąt” samo „6”, a całość dopiero po powtórzeniu. */
    const tail = list[list.length - 1].s, first = list[0].s;
    if (tail && +tail % 10 === 0 && REACH.has(+tail) && list.every(x => x.s !== '100') && (+tail > 60 || list.length === 2 && +tail === 60 && first === '6')) {
      const sure = darts(list.slice(0, -1));
      return { pts: +tail, darts: sure && sum(sure.d) === +tail ? sure.d : null, noise: r.noise };
    }
    let got = darts(list);
    if (!got && list.length > 3) {
      const end = val(list[list.length - 1]), rest = list.slice(0, -1), sure = darts(rest);
      if (sure && sum(sure.d) === end) return { pts: end, darts: sure.d, noise: r.noise };       // „20, 5, 1, 26”: na końcu suma
      const more = list.slice(2).map(val);
      if (more.every(v => v === more[0])) got = darts(list.slice(0, 3));                         // „20 20 20 20”: telefon się zaciął
    }
    if (r.total !== null) return REACH.has(r.total) ? { pts: r.total, darts: got && sum(got.d) === r.total ? got.d : null, noise: r.noise } : null;
    if (got) return { pts: sum(got.d), darts: got.d, noise: r.noise, unsure: r.unsure };
    const pts = list.reduce((s, x) => s + val(x), 0);                                             // „sto”, „dwadzieścia”
    return list.length < 4 && list.every(x => x.s) && REACH.has(pts) ? { pts, darts: null, noise: r.noise + 1 } : null;
  }

  /* Telefon podaje kilka wersji tego, co usłyszał, od najpewniejszej. Głosują: liczy się miejsce na liście, brak obcych słów
     („sześćdziesiąt” zamiast „sześć dzieci”) i komplet trzech rzutek. */
  function score(texts, seen = []) {
    const runs = seams(texts.concat(seen)), votes = new Map();
    texts.forEach((t, i) => {
      const r = read(t, runs);
      if (!r) return;
      const w = (i ? 0.6 : 1) * 0.3 ** r.noise * (r.darts && r.darts.length === 3 ? 2 : 1), v = votes.get(r.pts);
      if (v) { v.w += w; if (w > v.top) Object.assign(v, { r, top: w }); } else votes.set(r.pts, { r, w, top: w });
    });
    const best = [...votes.values()].sort((a, b) => b.w - a.w)[0];
    return best ? { pts: best.r.pts, darts: best.r.darts, whole: !!best.r.whole, unsure: !!best.r.unsure } : null;
  }
  const parseScore = text => { const r = score([text]); return r ? r.pts : null; };

  const UNDO = /\b(cofnij|cofnac|cofamy|cofaj|cofka|pomylka|zle|blad)\b/;
  const AGAIN = /\b(jeszcze|rewanz|od nowa|nowa gra|tak|no|dawaj|gramy|jasne|pewnie)\b/;
  const STATUS = /\b(kto|czyja|czyj)\b.*\b(teraz|rzuca|kolej|kolejka)\b|\bile (mam|ma|zostalo|zostaje|brakuje)\b/;
  const BUST = /\b(fura|bust|spalone|spalona|za duzo)\b/;

  /* Co ktoś miał na myśli: wynik, „cofnij”, „fura”, pytanie o stan albo zgodę na rewanż. `seen` to podpowiedzi z czasu mówienia.
     `whole`: ktoś powiedział wprost, że to cała suma, więc nie ma na co czekać. `unsure`: wygląda na komplet, ale lepiej jeszcze poczekać. */
  function understand(heard, over, seen) {
    const texts = [].concat(heard);
    for (const t of texts) {
      const s = plain(t);
      if (UNDO.test(s)) {
        const r = score(texts.map(x => plain(x).replace(UNDO, ' ')), seen);
        return { kind: 'undo', pts: r ? r.pts : null, darts: r ? r.darts : null };
      }
      if (over) { if (AGAIN.test(s)) return { kind: 'again' }; continue; }
      if (STATUS.test(s)) return { kind: 'status' };
      if (BUST.test(s)) return { kind: 'bust' };
    }
    const r = over ? null : score(texts, seen);
    return r && Object.assign({ kind: 'score', pts: r.pts, darts: r.darts, whole: r.whole }, r.unsure && { unsure: true });
  }

  /* „Gra Kuba, Ola i Bartek” → trzy imiona. Jedno słowo to jedno imię. */
  const NOT_NAME = /^(i|a|oraz|plus|gra|graja|gramy|dodaj|jeszcze|potem|tez|bedzie|beda|no|to|ja|my|z|ze|ee+|yy+|hm+)$/;
  function namesFrom(text) {
    const words = String(text).match(/[\p{L}][\p{L}'-]*/gu) || [];
    const names = words.filter(w => !NOT_NAME.test(plain(w))).map(w => (w[0].toUpperCase() + w.slice(1)).slice(0, 14));
    return names.filter((n, i) => names.indexOf(n) === i);
  }

  /* ---------- Czujka ruchu ----------
     Dostaje miniaturę obrazu (jasności 0–255) i czas w ms. Nie rozpoznaje ludzi ani punktów,
     sprawdza tylko, czy coś dużego zasłoniło widok. Zwraca 'come', 'go' albo null. */

  function makeWatcher() {
    let bg = null, prev = null, born = 0, last = 0, near = false, hot = 0, cold = 0, still = 0;
    const share = (a, b, by) => { let k = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > by) k++; return k / a.length; };

    return function step(px, now) {
      let mean = 0;
      for (const v of px) mean += v / px.length;
      if (mean < 4) return null;                                   // zasłonięty albo wyciszony obraz
      const cur = Float32Array.from(px, v => v * 110 / Math.max(mean, 25));
      if (!bg) { bg = cur; prev = cur; born = last = now; return null; }
      const dt = Math.min(now - last, 1000);
      last = now;
      const blend = k => { for (let i = 0; i < bg.length; i++) bg[i] += (cur[i] - bg[i]) * k; };
      const moved = share(cur, prev, 12), changed = share(cur, bg, 26);
      prev = cur;

      if (now - born < 5000) { blend(0.4); return null; }          // osoba, która włączyła grę, zdąży odejść
      if (!near) {
        if (changed < 0.3) blend(0.05);
        hot = changed > 0.45 ? hot + dt : 0;
        if (hot < 500) return null;
        near = true; hot = cold = still = 0;
        return 'come';
      }
      cold = changed < 0.25 ? cold + dt : 0;
      still = moved < 0.02 ? still + dt : 0;
      if (still > 6000) bg = cur;                                  // to nie człowiek: ktoś przestawił telefon albo zgasił lampę
      if (cold < 800 && still <= 6000) return null;
      near = false; cold = still = 0;
      return 'go';
    };
  }

  const api = { sum, newGame, who, left, winner, play, addDart, endTurn, undo, dropPlayer, ORDER, fields, likely, finish, chance, plain, parseScore, understand, namesFrom, makeWatcher, REACH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logika = api;
})(typeof self !== 'undefined' ? self : this);
