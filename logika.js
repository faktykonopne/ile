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

  /* Zapisuje całą kolejkę. Za dużo punktów = kolejka się nie liczy, ale zostaje, ile ktoś podał (`said`).
     `p`: czyja, gdy to poprawka, bo między kolejkami mógł ktoś dojść do gry. */
  function play(g, pts, extra, p = who(g)) {
    const before = left(g, p), bust = pts > before;
    const turn = Object.assign({ p, pts: bust ? 0 : pts, bust, said: pts }, extra);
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
     Telefon zna tylko te słowa. Wszystko inne wraca z silnika jako „[obce]”, dlatego nie trzeba tu niczego zgadywać z pisowni.
     n: liczba, one i many: rzutka w to pole („dwudziestka”, „dwudziestki”), m: podwójna albo potrójna, fill: słowo, które nic nie zmienia,
     soft: zbyt zwyczajne, żeby samo coś znaczyło, gdy telefonu nikt nie pytał. */

  const WORD = {};
  const add = (words, what) => words.split(' ').forEach(w => { WORD[w] = what; });
  'zero jeden dwa trzy cztery pięć sześć siedem osiem dziewięć dziesięć jedenaście dwanaście trzynaście czternaście piętnaście szesnaście siedemnaście osiemnaście dziewiętnaście dwadzieścia'
    .split(' ').forEach((w, n) => add(w, { n }));
  'trzydzieści czterdzieści pięćdziesiąt sześćdziesiąt siedemdziesiąt osiemdziesiąt dziewięćdziesiąt sto'.split(' ').forEach((w, i) => add(w, { n: 30 + 10 * i }));
  'jedyn dwój trój czwór piąt szóst siódem ósem dziewiąt dziesiąt jedenast dwunast trzynast czternast piętnast szesnast siedemnast osiemnast dziewiętnast dwudziest'
    .split(' ').forEach((w, i) => { add(`${w}ka ${w}kę`, { one: i + 1 }); add(w + 'ki', { many: i + 1 }); });
  'trzydziest czterdziest pięćdziesiąt sześćdziesiąt siedemdziesiąt osiemdziesiąt'.split(' ').forEach((w, i) => add(`${w}ka ${w}kę`, { n: 30 + 10 * i }));
  add('setka stówa stówka', { n: 100 });
  add('dycha dychę dyszka dyszkę', { n: 10 });
  add('dychy dych dyszki', { tens: true });                                   // „dwie dychy”, „sześć dych”
  add('podwójna podwójne podwójny podwójną dubel dabel', { m: 2 });
  add('potrójna potrójne potrójny potrójną tripel trebel', { m: 3 });
  add('bull środek', { one: 50 });
  add('zielony zewnętrzny', { outer: true });
  add('pudło', { one: 0 });
  add('pudła', { many: 0 });
  add('nic obok', { one: 0, soft: true });
  add('dwie', { count: 2 });
  add('same', { count: 3 });                                                  // „same pudła”
  add('razy po', { times: true });
  add('razem suma łącznie czyli', { total: true });
  add('punkt punkty punktów', { points: true });
  add('i plus oraz no to mam jest będzie wynik jedna jedno dobra ile', { fill: true });
  add('nie', { fix: true });
  add('cofnij cofamy pomyłka', { undo: true });
  add('źle', { undo: true, soft: true });
  add('fura', { bust: true });
  const AGAIN = /\b(jeszcze raz|rewanż|nowa gra|od nowa|gramy)/;
  const STATUS = /\b(kto teraz|kto rzuca|kto teraz rzuca|czyja (teraz )?kolej|ile (mi )?zostało|ile mam|ile brakuje)\b/;
  const COMMANDS = 'jeszcze raz rewanż nowa gra od gramy dawaj kto teraz rzuca czyja kolej ile mi zostało brakuje'.split(' ');
  const WORDS = [...new Set([...Object.keys(WORD), ...COMMANDS])];

  /* „sto dwadzieścia pięć” to jedna liczba, a „trzy sześć” dwie. Oddaje składniki: [100, 20, 5]. */
  function phrase(words, i) {
    const num = w => (WORD[w] && WORD[w].n !== undefined ? WORD[w].n : -1), out = [num(words[i])];
    for (;;) {
      const u = num(words[i + out.length]), last = out[out.length - 1];
      if (u > 0 && (last === 100 && out.length === 1 ? u < 100 : last >= 20 && last < 100 && last % 10 === 0 && u < 10)) out.push(u); else return out;
    }
  }

  /* Słowa jako lista: { n, parts } to liczba (rzutka albo suma), { d } to rzutki nazwane wprost. `alien`: ile słów nie ma nic wspólnego z wynikiem. */
  function items(words) {
    const out = [], r = { out, total: null, whole: false, alien: 0 };
    let m = 0, count = 0, outer = false, mark = false;
    const number = parts => { if (parts.length) out.push({ n: parts.reduce((s, v) => s + v, 0), parts }); };
    const put = (v, k = 1) => {
      out.push({ d: Array.from({ length: k }, () => (v === 50 ? { m: 1, v: outer && m !== 2 ? 25 : 50 } : { m: v ? m || 1 : 1, v })) });
      m = count = 0;
      outer = false;
    };
    /* „dwadzieścia dwie piątki”, „trzy dwudziestki”: ile ich było, mówi liczba tuż przed nimi. */
    const taken = () => {
      const p = out[out.length - 1], k = p && p.parts ? p.parts[p.parts.length - 1] : 0;
      if (k !== 2 && k !== 3) return 0;
      out.pop();
      number(p.parts.slice(0, -1));
      return k;
    };
    for (let i = 0; i < words.length; i++) {
      const t = WORD[words[i]];
      if (!t) r.alien++;
      else if (t.n !== undefined) {
        const parts = phrase(words, i), all = parts.reduce((s, v) => s + v, 0);
        i += parts.length - 1;
        if (mark && out.length) { r.total = all; mark = false; } else if (m) {                       // „potrójna dwadzieścia”, „podwójna czterdzieści”
          const [v, ...rest] = parts;
          if (all === 25 && m === 2 || all === 50) put(50);
          else if (v > 20 && all % m === 0 && all / m <= 20) put(all / m, count || 1);                  // „potrójna, pięćdziesiąt siedem”
          else if (v && v <= 20) { put(v, count || 1); number(rest); } else if (v && v % m === 0 && v / m <= 20) { put(v / m, count || 1); number(rest); } else return null;
        } else if (count) {                                                                       // „trzy razy dwadzieścia”
          const one = all <= 20 || all === 25 || all === 50;
          if (one) put(all, count); else if (parts[0] <= 20) { put(parts[0], count); number(parts.slice(1)); } else return null;
        } else number(parts);
      } else if (t.one !== undefined) put(t.one, count || 1);
      else if (t.many !== undefined) put(t.many, count || taken() || 1);
      else if (t.tens) {
        const p = out[out.length - 1];
        if (count) { number([count * 10]); count = 0; } else if (p && p.n > 1 && p.n < 19) { out.pop(); number([p.n * 10]); } else number([10]);
      } else if (t.m) { if (m) return null; m = t.m; count = count || taken(); }
      else if (t.outer) { if (WORD[words[i + 1]] && WORD[words[i + 1]].one === 50) outer = true; else { put(25); } }
      else if (t.count === 2 && WORD[words[i + 1]] && WORD[words[i + 1]].n !== undefined) number([2]);     // „dwie jeden” to źle usłyszane „dwa, jeden”
      else if (t.count) count = t.count;
      else if (t.times) count = count || taken();
      else if (t.total) mark = true;
      else if (t.points) r.whole = true;
      else if (!t.fill) r.alien++;
    }
    if (m) return null;
    if (count) number([count]);
    if (mark) r.whole = true;
    return r;
  }

  /* Ile „kosztuje” takie odczytanie: im rzadsze trafienie, tym drożej. Wartość z podwójnej lub potrójnej mało kto podaje samą liczbą. */
  const price = n => { const f = fields(n); return f.length ? (n > 20 ? 0.9 : 0) - Math.log(f.reduce((s, d) => s + chance(d), 0.002)) : Infinity; };
  const value = n => { const [d, ...or] = fields(n); return or.length ? Object.assign({}, d, { or }) : d; };

  /* Najwyżej trzy rzutki z listy. „Dwadzieścia sześć” wśród innych to raczej 20 i 6 niż podwójna 13, a suma i tak jest ta sama.
     Pola za 70, 80 ani 90 nie ma, więc „dziewięćdziesiąt, jedenaście” to dziewięć, dziesięć i jedenaście. */
  function darts(list) {
    let all = [{ d: [], c: 0 }];
    for (const x of list) {
      const ways = x.d ? [{ d: x.d, c: 0 }] : [[x.n], x.parts.length === 2 ? x.parts : x.n > 60 && x.n < 100 ? [x.n / 10, 10] : null].filter(p => p && p.every(n => fields(n).length))
        .map(p => ({ d: p.map(value), c: p.reduce((s, n) => s + price(n), 0) }));
      all = all.flatMap(a => ways.map(b => ({ d: a.d.concat(b.d), c: a.c + b.c }))).filter(a => a.d.length <= 3);
    }
    return all.length ? all.sort((a, b) => a.c + 1.2 * (3 - a.d.length) - b.c - 1.2 * (3 - b.d.length))[0].d : null;
  }

  /* Wynik ze słów albo null. darts: null znaczy, że padła sama suma. */
  function read(words) {
    const cut = words.lastIndexOf('nie'), fixed = cut >= 0 && cut < words.length - 1 && read(words.slice(cut + 1));
    if (fixed) return fixed;                                                                      // „siedem, nie, siedemdziesiąt”
    const r = items(words);
    if (!r || !r.out.length) return null;
    const { total, whole, alien } = r, val = x => (x.d ? sum(x.d) : x.n), same = (a, b) => a.map(val).join() === b.map(val).join();
    let list = r.out;
    const half = list.length / 2;
    if (list.length === 2 && list[1].n > 60 && list[0].n * 10 === list[1].n) list = list.slice(1);     // „siedem… siedemdziesiąt”
    if (list.every(x => x.n > 20 && x.n === list[0].n)) list = list.slice(0, 1);                    // „sześćdziesiąt… sześćdziesiąt!”: ktoś powtarza, a nie dodaje
    else if (!darts(list) && Number.isInteger(half) && same(list.slice(0, half), list.slice(half))) list = list.slice(0, half);
    const before = darts(list.slice(0, -1)), end = list[list.length - 1];
    let d = list.length === 1 && !end.d ? null : darts(list), pts = d ? sum(d) : list.reduce((s, x) => s + val(x), 0);
    if (total !== null) { if (pts !== total) d = null; pts = total; }
    else if (before && (before.length === 3 || !d && list.length > 1) && sum(before) === val(end)) { d = before; pts = sum(d); }   // „dwadzieścia, pięć, jeden, dwadzieścia sześć”: na końcu suma
    else if (!d && (list.length > 1 || end.d)) return null;
    return REACH.has(pts) ? { pts, darts: d, whole, alien } : null;
  }

  /* „Nie, dwadzieścia osiem” po odczytaniu wyniku: poprawka tego, co telefon zapisał ostatnio (`was`). `at`: które słowo to „nie”.
     `sure`: padł też zapisany wynik („nie trzydzieści sześć, tylko dwadzieścia osiem”), więc na pewno o niego chodzi. Małe liczby padają w rozmowach za często.
     `odd`: tak mówi się raczej o czym innym, więc liczy się tylko wtedy, gdy ktoś pacnął i mówi do telefonu: jęk nad rzutką („nie, jedynka!”),
     żart („nie, sto osiemdziesiąt”) albo „dwadzieścia osiem, nie trzydzieści sześć”, co brzmi też jak pytanie z odpowiedzią.
     `move`: wynik jest dobry, ale ma go następna osoba, bo „nie” zagłuszył telefon. Poznajemy po tym, że padł zaraz po poprzednim (`early`).
     Inna liczba przed „nie” to odpowiedź na czyjeś pytanie, a obce słowa po wyniku to rozmowa („nie, trzydzieści złotych”). */
  const counts = w => !!WORD[w] && !['fill', 'fix', 'undo', 'bust'].some(k => WORD[w][k]), foreign = w => w[0] === '[';
  /* Trzy rzutki po kolei: „dwadzieścia, pięć, jeden”. Początek brzmi jak zapisane dwadzieścia pięć, a to są dwie z trzech rzutek. */
  const listing = words => { const said = words.filter(w => WORD[w] && ['n', 'one', 'many'].some(k => WORD[w][k] !== undefined)), r = said.length === 3 && !said.some(w => WORD[w].n > 20) && !words.some(foreign) && read(words); return !!r && !!r.darts && r.darts.length === 3; };
  /* Dwie duże liczby, w tym zapisana: „dwadzieścia osiem, [a nie] trzydzieści sześć”. To nie są dwie rzutki do zsumowania. */
  const both = (words, was) => { const all = was > 20 && items(words); return !!all && all.out.length > 1 && all.out.some(x => x.n === was) && !listing(words); };
  /* „Trzy dwudziestki”, „sześć dych”, „dwie podwójne szóstki”: ta liczba mówi, ile ich było, więc nie jest zapisanym wynikiem. */
  const howMany = ([next, after]) => !!WORD[next] && (['many', 'tens', 'times'].some(k => WORD[next][k] !== undefined) || !!WORD[next].m && !!WORD[after] && WORD[after].many !== undefined);
  function mend(words, was, early) {
    let at = words.length, from = 0;
    do at = words.lastIndexOf('nie', at - 1); while (at > 0 && !words.slice(at + 1).some(counts));
    const before = words.slice(0, Math.max(0, at)).filter(counts), after = words.slice(at + 1), first = after.findIndex(counts), end = after.map(counts).lastIndexOf(true) + 1;
    if (at < 0 || first < 0 || after.slice(end).some(foreign) || words.some(w => !WORD[w] && COMMANDS.includes(w))) return null;      // „nie, zostało mi osiemdziesiąt” to rozmowa
    const core = after.slice(first, end), value = list => (list.some(foreign) ? null : read(list)), asked = value(before);
    for (let i = 1; i < core.length && !from && !listing(core); i++) {                                     // „trzydzieści sześć, [tylko] dwadzieścia osiem”: skąd zaczyna się nowy wynik
      const x = foreign(core[i]) ? null : value(core.slice(0, i).filter((w, j) => !foreign(w) || core.slice(j, i).some(counts)));
      const rest = x && x.pts === was && !(x.darts && x.darts[1]) && !howMany(core.slice(i)) && items(core.slice(i));
      if (rest && (foreign(core[i - 1]) || phrase(core, 0).length <= i && (was > 20 || rest.out.length === 1))) from = i;
    }
    const part = core.slice(from), half = part.slice(0, part.length / 2), again = half.join() === part.slice(half.length).join() && half.every(w => WORD[w] && WORD[w].n !== undefined);
    const r = value(again ? half : part), sure = was > 20, fix = (x, more) => Object.assign({ kind: 'fix', pts: x.pts, darts: x.darts, whole: x.whole, alien: 0, at }, more);
    if (!r) return null;                                                                 // `again`: „nie, siedem, siedem!”, ktoś powtarza dla pewności
    if (before.length && !(asked && (asked.pts === was || asked.pts === r.pts))) return asked && r.pts === was && !from ? fix(asked, { sure, odd: true }) : null;
    if (r.pts === was) return early ? fix(r, { sure, move: true }) : null;
    if (from || asked && asked.pts === was) return fix(r, { sure });
    if (both(core, was)) return null;
    return fix(r, { odd: r.pts === 180 || !!r.darts && core.length === 1 && r.pts > 0 || !core.some(w => counts(w) && !WORD[w].soft) });      // „nie, nic” to odpowiedź na „co mówisz?”
  }

  /* Co ktoś miał na myśli: wynik, „cofnij”, „fura”, pytanie o stan albo zgodę na rewanż.
     `whole`: ktoś powiedział wprost, że to cała suma, więc nie ma na co czekać. `alien`: ile słów było nie na temat.
     `asked`: telefon sam o to pytał, więc na rewanż wystarczy zwykłe „dawaj”. `fix`: co zapisał ostatnio, `open`, czy samo „nie” jeszcze to poprawia,
     i `late`: minęło tyle czasu, że następna osoba zdążyła rzucić, więc „no nie, tylko dwadzieścia sześć” to jej jęk, a nie poprawka. */
  function understand(said, over, asked, fix) {
    const all = (Array.isArray(said) ? said.join(' ') : said.toLowerCase()).replace('nie jest źle', ''), words = all.match(/[\p{L}[\]]+/gu) || [], text = words.join(' ');
    const has = what => words.some(w => WORD[w] && WORD[w][what]), unknown = words.filter(w => !WORD[w]).length;
    if (has('undo')) {
      const part = (...at) => (over ? null : read(words.slice(...at).filter(w => !(WORD[w] && WORD[w].undo)))), cut = words.map(w => !!WORD[w] && !!WORD[w].undo).lastIndexOf(true);
      const before = part(0, cut), after = part(cut), same = !!before && !!fix && before.pts === fix.pts, r = after || (same ? null : before);
      const more = { pts: r ? r.pts : null, darts: r ? r.darts : null, alien: Math.max(r ? r.alien : 0, unknown) };
      return before && after && !same ? Object.assign({ kind: 'score', whole: after.whole }, more) : Object.assign({ kind: 'undo' }, more);      // „trzy, sześć… źle, trzy, siedem, dziewięć”: ktoś poprawia sam siebie
    }
    const m = fix && mend(asked ? words.filter(w => !foreign(w)) : words, fix.pts, fix.early);
    const moan = !!m && !!fix.late && (words.some(foreign) || words[words.lastIndexOf('nie') - 1] === 'no');
    if (m && (m.sure || fix.open && !moan) && (asked || !m.odd)) return m;
    const spare = words.filter(w => !WORD[w] && !COMMANDS.includes(w)).length;
    if (over) return AGAIN.test(text) || asked && !words.includes('nie') && (words.includes('dawaj') || words.includes('dobra')) ? { kind: 'again', alien: spare } : null;
    if (STATUS.test(text)) return { kind: 'status', alien: spare };
    if (has('bust')) return { kind: 'bust', alien: spare };
    const r = read(words);
    return r && !(fix && r.pts === fix.pts && words.includes('nie')) ? Object.assign({ kind: 'score' }, r) : null;      // „nie trzydzieści sześć!” to nie wynik następnej osoby
  }

  /* Ile ciszy znaczy „skończyłem”, w ms. Trzy rzutki to komplet, ale po jednej czy dwóch ktoś może jeszcze szukać następnej.
     Kto nie chce czekać, mówi „dwadzieścia punktów” albo pacnie. */
  const more = r => !!r && scored(r) && !r.whole && (r.darts ? r.darts.length < 3 : r.pts > 0 && r.pts <= 20 || r.pts === 25);
  const patience = r => (!r ? 1500 : more(r) ? 2600 : 1000);

  /* Telefonu nikt nie pytał, więc słyszy wszystko, co się dzieje w pokoju. Wynik poznaje po tym, że ktoś powiedział go osobno: chwila ciszy,
     same słowa wyniku, chwila ciszy. Trzy rzutki po kolei („trzy, sześć, dziewięć”) w rozmowach prawie się nie zdarzają, więc im wystarcza krótki
     oddech, nawet w środku cudzej gadaniny. Dwóm nie: obok mogła być trzecia, tylko przekręcona. Głosy wyraźnie cichsze od mówiącego to tło: ani nie przeszkadzają, ani nic nie dorzucają.
     Słowa mają postać { w, from, to, sure, loud }: sekundy, pewność 0–1 i głośność w dB. `levels`: głośność co 0,02 s od chwili `start`. */
  const RULE = { MEND: 8, THINK: 4, EARLY: 2, ASIDE: 0.7, EXTRA: 1, PAUSE: 0.9, BREATH: 0.15, HOLD: 2.7, FAR: 8, DEEP: 12, GAP: 0.35, SURE: 0.6, SOFT: 0.9, KIN: 0.4, EVEN: 0.9, FAINT: 0.3 };
  /* „Sto”, „kto”, „sześć” i „trzy” to prawie sam szelest, więc nawet powiedziane normalnie są cichsze od innych słów. O tyle dB. */
  const HUSHED = { sto: 9, kto: 9, sześć: 5, trzy: 5 }, voice = x => x.loud + (HUSHED[x.w] || 0);
  /* „Pudło” i „pudła”, „sto” i „stówa”: silnik dzieli pewność między podobne słowa, które znaczą to samo, więc wystarcza mniejsza. */
  const stem = w => w.replace(/([aeyioęąó]|ów)$/, ''), kin = new Set(['sto', 'stówa', 'stówka', 'setka', 'i', 'no', 'to']);
  for (const w of Object.keys(WORD)) if (stem(w).length > 3 && Object.keys(WORD).some(q => q !== w && stem(q) === stem(w))) kin.add(w);
  const enough = w => (kin.has(w) ? RULE.KIN : is(w, 'soft') || is(w, 'fill') ? RULE.SOFT : RULE.SURE);
  const isWord = w => !!WORD[w] || COMMANDS.includes(w), is = (w, what) => !!WORD[w] && !!WORD[w][what];

  /* Ktoś mówił, a silnik nie ułożył z tego żadnego słowa: to też było coś obcego. */
  function gaps(heard, levels, start, end, top) {
    const out = [], at = s => Math.max(0, Math.round((s - start) / 0.02));
    for (let i = 0, from = start; i <= heard.length; i++) {
      const x = heard[i], loud = [];
      for (let k = at(from + 0.08); k < Math.min(levels.length, at((x ? x.from : end) - 0.08)); k++) if (levels[k] > top - RULE.FAR) loud.push(start + k * 0.02);
      if (loud.length * 0.02 > RULE.GAP) out.push({ w: '[obce]', from: loud[0], to: loud[loud.length - 1], sure: 1, loud: top });
      if (x) { out.push(x); from = x.to; }
    }
    return out;
  }
  /* Słowa powiedziane osobno: czy to wynik albo polecenie. Same zwyczajne („nic”, „no dobra”) nie wystarczą. */
  function alone(words, over, fix) {
    const r = understand(words, over, false, fix);
    return r && !r.alien && words.some(w => !is(w, 'soft') && !is(w, 'fill') && !is(w, 'fix')) && words.filter(w => is(w, 'fill')).length <= 3 ? r : null;
  }
  const scored = r => r.kind === 'score' || r.kind === 'fix', listed = r => scored(r) && !!r.darts && r.darts.length > 1, big = r => scored(r) && r.pts > 20;
  const own = x => isWord(x.w) && (x.guess || x.sure >= enough(x.w));
  /* Przy muzyce silnik waha się między „pięć” a „więc” albo „sześć” a „cześć”. Które słowa warto przesłuchać jeszcze raz: niepewne, obok pewnej liczby. */
  const doubts = heard => heard.filter((x, i) => (isWord(x.w) ? !own(x) && x.sure >= RULE.FAINT : x.sure < RULE.EVEN)
    && [heard[i - 1], heard[i + 1]].some(q => q && q.sure >= RULE.SOFT && is(q.w, 'n') && Math.max(q.from - x.to, x.from - q.to) < RULE.HOLD));
  /* `guess`: czym to słowo okazało się za drugim razem. Zgadywać wolno jedno, liczbę, w wyniku poza tym pewnym i powiedzianym osobno. */
  function guessed(scene, x, guess, over, fix) {
    if (!WORD[guess] || !(WORD[guess].n > 0)) return null;
    return overhear(Object.assign({}, scene, { heard: scene.heard.map(q => (q === x ? Object.assign({}, x, { w: guess, guess: true }) : q)) }), over, fix);
  }

  /* `fix`: { pts, early, until }, czyli co telefon zapisał ostatnio i do kiedy samo „nie” to poprawia. */
  function overhear({ heard, past, levels, start, end }, over, fix) {
    let found = null;
    for (let i = 0; i < heard.length; i++) {
      if (!own(heard[i]) || heard[i].w === 'nie') continue;
      const from = i;
      while (heard[i + 1] && own(heard[i + 1]) && heard[i + 1].from - heard[i].to < RULE.HOLD) i++;
      const words = heard.slice(from, i + 1);
      found = around(words.reduce((a, b) => (voice(b) > voice(a) ? b : a)), Math.max(...words.map(x => x.loud))) || found;
    }
    return found;

    /* Wynik, do którego należy to słowo, najmocniej powiedziane z sąsiednich, więc wiadomo, co jest przy nim tylko tłem. `loud`: jak głośno
       słychać tę osobę. W jednym wyniku głos zmienia się o kilka dB, więc słowo cichsze o DEEP mówi ktoś inny. Cudze przestaje przeszkadzać
       już przy FAR, chyba że styka się z wynikiem: wtedy to może być przekręcona rzutka. */
    function around(seed, loud) {
      const near = [...past, ...gaps(heard, levels, start, end, loud)], runs = [];
      const quiet = (x, i) => (own(x) || fix && x.said === 'nie' ? voice(x) <= voice(seed) - RULE.DEEP
        : x.loud <= loud - ([near[i - 1], near[i + 1]].some(q => q && own(q) && Math.max(q.from - x.to, x.from - q.to) < RULE.BREATH && voice(q) > voice(seed) - RULE.DEEP) ? RULE.DEEP : RULE.FAR));
      near.forEach((x, i) => {
        if (quiet(x, i)) return;
        const u = runs[runs.length - 1];
        if (own(x) && u && u.own && x.from - u.to < RULE.HOLD) { u.words.push(x); u.to = x.to; }
        else runs.push({ own: own(x) && x.w !== 'nie', words: [x], from: x.from, to: x.to });       // „nie” na początku to cudza rozmowa albo zagłuszone „pięć”
      });
      const i = runs.findIndex(u => u.words.includes(seed)), run = runs[i], prev = runs[i - 1], next = runs[i + 1], m = fix ? mended(runs, i) : undefined;
      if (m !== undefined) return m;
      const r = alone(run.words.map(x => x.w), over, fix);
      if (!r || fix && r.kind === 'score' && run.from < fix.until + RULE.THINK && both(run.words.map(x => x.w), fix.pts)) return null;
      if (run.words.some(x => x.guess) && !(run.words.every(x => x.guess || x.sure >= RULE.SOFT) && (listed(r) || big(r)))) return null;
      const need = listed(r) && r.darts.length === 3 && run.words.every(x => x.sure >= RULE.SOFT) ? RULE.BREATH : RULE.PAUSE;
      return (!prev || run.from - prev.to >= need) && (!next || next.from - run.to >= need && (listed(r) || big(r))) ? r : null;
    }

    /* Czy wypowiedź wokół runs[i] poprawia zapisany wynik. undefined: nie, to zwykły wynik. null: „nie” padło, ale to rozmowa albo nie wiadomo,
       co poprawić, i wtedy liczba nie należy się też następnej osobie. Po „nie” wolno się zastanowić (THINK), bo ktoś liczy rzutki od nowa.
       Jedna mała liczba bywa jękiem albo odpowiedzią na pytanie, więc musi paść szybciej (o EARLY) i bez niczego obok.
       Przy większej wolno wtrącić coś krótkiego przed „nie” (ASIDE) i po nim (EXTRA): „ej, nie, kurwa, czterdzieści jeden”. */
    function mended(runs, i) {
      const word = x => { const w = x.said || (own(x) ? x.w : ''); return isWord(w) ? w : '[obce]'; };
      let a = i, b = i;
      while (a && runs[a].from - runs[a - 1].to < (runs[a - 1].words.some(x => foreign(word(x))) ? RULE.PAUSE : RULE.THINK)) a--;
      while (runs[b + 1] && runs[b + 1].from - runs[b].to < RULE.PAUSE) b++;
      let heard = runs.slice(a, b + 1).flatMap(u => u.words), said = heard.map(word), first = said.indexOf('nie');
      if (first < 0) return said.some(counts) && runs[a].from < fix.until + RULE.THINK && runs.slice(0, a).some(u => u.words.some(x => word(x) === 'nie')) ? null : undefined;
      const now = heard.findIndex(x => x.said === undefined && !x.cut), old = said.slice(0, now), last = said.slice(now);        // co padło teraz, a co we wcześniejszej, nieudanej próbie
      const order = last.some(counts) ? null : alone(last.filter(w => w !== 'nie'), over);
      if (order && ['undo', 'again', 'status'].includes(order.kind)) return order;                 // „nie, cofnij”, „no nie! rewanż!”
      let r = mend(said, fix.pts, fix.early);
      if (!r && now > 0 && old.some(counts) && (old.includes('nie') || heard[0].cut)) {              // „nie, dwadzieścia [szum]… nie, dwadzieścia osiem”: liczy się ostatnia próba
        [heard, said, first] = [heard.slice(now), last, last.indexOf('nie')];
        if (first < 0) return null;
        r = mend(said, fix.pts, fix.early);
      }
      const late = heard[first].from - fix.until;
      if (late > 0 && !(r && r.sure)) return undefined;
      if (!r || r.odd) return null;
      const small = !listed(r) && !big(r), aside = (from, to) => heard.slice(from, to).reduce((s, x) => s + (foreign(word(x)) && !x.cut ? x.to - x.from : 0), 0);
      if (small && (runs[b + 1] || !r.sure && late > -RULE.EARLY)) return null;
      if (heard.some(x => x.guess) && (small || !heard.every(x => x.guess || !own(x) || x.sure >= RULE.SOFT))) return null;
      return aside(0, first) <= (over ? 0 : RULE.ASIDE) && aside(r.at) <= (over || small && !r.sure ? 0 : RULE.EXTRA) ? r : null;      // po końcu gry poprawka zabiera komuś wygraną, więc nic obcego
    }
  }
  /* Na bieżąco, z samych słów: wynik już padł, a teraz ktoś mówi o czymś innym, więc nie ma na co czekać. */
  function passed(words, over, fix) {
    for (let i = 0, alien = words.filter(w => !isWord(w)).length; alien > 1 && i < words.length; i++) {
      if (!isWord(words[i])) { alien--; continue; }
      let j = i;
      while (isWord(words[j])) j++;
      const r = alien > 1 && alone(words.slice(i, j), over);
      if (r && (listed(r) || big(r)) && !(fix && r.pts === fix.pts && words.includes('nie'))) return true;      // „nie trzydzieści sześć, tylko…” to dopiero początek poprawki
      i = j - 1;
    }
    return false;
  }

  /* „Gra Kuba, Ola i Bartek” → trzy imiona. */
  const NOT_NAME = new Set('i oraz plus gra grają gramy ja no to jeszcze'.split(' '));
  /* Słowa, których silnik ma się spodziewać. Powtórzone na liście jest dla niego częstsze: popularne imię wygrywa z podobnym rzadkim,
     a „i” nie zrasta się z następnym. Bez czterech imion, które brzmią jak „i Ewa”, „i Aga”, „i Ela” i „Olek”. */
  const OFTEN = ('kuba michał tomek paweł piotrek krzysiek maciek bartek marcin mateusz łukasz adam kamil dawid karol wojtek marek grzesiek szymon filip patryk dominik ' +
    'damian rafał robert daniel adrian sebastian przemek janek antek franek staszek stasiek jurek jacek darek mariusz artur hubert igor oskar kacper wiktor ' +
    'olek alek konrad krystian norbert eryk radek sławek arek mikołaj andrzej zbyszek leszek heniek jarek mirek tadek witek jan piotr krzysztof maciej ' +
    'tomasz bartosz jakub grzegorz ' +
    'ola ania kasia magda gosia asia basia zosia marta monika agnieszka aga ewa iza julka julia natalia karolina paulina weronika klaudia patrycja dominika ' +
    'sylwia justyna emilia emilka zuza zuzia zuzanna hania maja oliwia nikola wiktoria ela ala beata renata kinga aneta dorota joanna anna aleksandra lena ' +
    'laura gabrysia sandra martyna milena daria angelika ewelina edyta iwona agata aśka kaśka jola krysia marysia tosia alicja olga nina pola iga amelia').split(' ');
  const nameWords = all => [...all.filter(n => !['iwa', 'jaga', 'mela', 'oleg'].includes(n)), ...NOT_NAME, ...Array(600).fill('i'), ...Array(14).fill(OFTEN).flat()];
  function namesFrom(words) {
    const names = words.filter(w => !NOT_NAME.has(w) && w[0] !== '[').map(w => (w[0].toUpperCase() + w.slice(1)).slice(0, 14));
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

  const api = { mend, sum, newGame, who, left, winner, play, addDart, endTurn, undo, dropPlayer, ORDER, fields, likely, finish, chance, REACH, WORDS, NOT_NAME: [...NOT_NAME], understand, more, patience, alone, own, overhear, doubts, guessed, passed, voice, RULE, nameWords, namesFrom, makeWatcher };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logika = api;
})(typeof self !== 'undefined' ? self : this);
