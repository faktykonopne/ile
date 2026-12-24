/* Rozumienie wyniku ze słuchu i czujka ruchu. Zasady gier siedzą w gry.js.
   Nic tu nie dotyka ekranu, dlatego da się to sprawdzać testami: node --test */
(function (root) {
  'use strict';

  const sum = darts => darts.reduce((s, d) => s + d.m * d.v, 0);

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
  /* To samo, gdy liczą się tylko niektóre rzutki, np. trójki w trzeciej rundzie Shanghaja: reszta to pudła. */
  function among(n, only) {
    const all = [{ m: 1, v: 0 }, ...only], p = d => (!d.v ? 0.6 : d.m === 1 && d.v < 50 ? 0.3 : 0.05);
    let best = null;
    all.forEach((a, i) => { for (let j = i; j < all.length; j++) for (let k = j; k < all.length; k++) {
      const d = [a, all[j], all[k]], q = p(a) * p(d[1]) * p(d[2]) * (i === j && j === k ? 1 : i === j || j === k ? 3 : 6);
      if (sum(d) === n && (!best || q > best.q)) best = { q, d };
    } });
    return best ? best.d.filter(d => d.v).sort((a, b) => b.m * b.v - a.m * a.v) : [];
  }
  const likely = n => (LIKELY[n] ? LIKELY[n].d.filter(d => d.v).sort((a, b) => b.m * b.v - a.m * a.v).map(({ m, v }) => ({ m, v })) : []);

  /* Wyniki, które da się rzucić trzema rzutkami (np. 179 się nie da). */
  const REACH = new Set(Object.keys(LIKELY).map(Number));

  /* ---------- Ze słuchu na rzutki ----------
     Telefon zna tylko te słowa. Wszystko inne wraca z silnika jako „[obce]”, dlatego nie trzeba tu niczego zgadywać z pisowni.
     n: liczba, one i many: rzutka w to pole („dwudziestka”, „dwudziestki”), m: podwójna albo potrójna, fill: słowo, które nic nie zmienia,
     tens: dychy, soft: zbyt zwyczajne, żeby samo coś znaczyło, gdy telefonu nikt nie pytał. */

  const WORD = {};
  const add = (words, what) => words.split(' ').forEach(w => { WORD[w] = what; });
  'zero jeden dwa trzy cztery pięć sześć siedem osiem dziewięć dziesięć jedenaście dwanaście trzynaście czternaście piętnaście szesnaście siedemnaście osiemnaście dziewiętnaście dwadzieścia'
    .split(' ').forEach((w, n) => add(w, { n }));
  'trzydzieści czterdzieści pięćdziesiąt sześćdziesiąt siedemdziesiąt osiemdziesiąt dziewięćdziesiąt sto'.split(' ').forEach((w, i) => add(w, { n: 30 + 10 * i }));
  'jedyn dwój trój czwór piąt szóst siódem ósem dziewiąt dziesiąt jedenast dwunast trzynast czternast piętnast szesnast siedemnast osiemnast dziewiętnast dwudziest'
    .split(' ').forEach((w, i) => { add(`${w}ka ${w}kę`, { one: i + 1 }); add(w + 'ki', { many: i + 1 }); });
  'trzydziest czterdziest pięćdziesiąt sześćdziesiąt siedemdziesiąt osiemdziesiąt'.split(' ').forEach((w, i) => add(`${w}ka ${w}kę`, { n: 30 + 10 * i }));
  add('setka stówa stówka', { n: 100 });
  add('dycha dyszka', { n: 10 });
  add('dychę dyszkę', { n: 10, tens: true });                                // „dwie dychy” silnik słyszy często jako „dwie dychę”
  add('dychy dych dyszki', { tens: true });                                   // „dwie dychy”, „sześć dych”
  add('podwójna podwójny podwójną', { m: 2 });
  add('potrójna potrójny potrójną', { m: 3 });
  add('dubel dabel', { m: 2, loan: true });                                  // „dwa dable” silnik słyszy jako „dwa dabel”
  add('tripel trebel', { m: 3, loan: true });
  add('podwójne', { m: 2, some: true });                                     // „dwie podwójne szóstki”
  add('potrójne', { m: 3, some: true });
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
  add('no to mam jest będzie wynik jedna jedno dobra ile ja', { fill: true });
  add('i plus oraz', { fill: true, and: true });
  add('nie', { fix: true });
  add('cofnij cofamy pomyłka', { undo: true });
  add('źle', { undo: true, soft: true });
  add('fura', { bust: true });
  const AGAIN = /\b(jeszcze raz|rewanż|nowa gra|od nowa|gramy)/;
  const STATUS = /\b(kto teraz|kto rzuca|kto teraz rzuca|czyja (teraz )?kolej|ile (mi )?zostało|ile mam|ile brakuje)\b/;
  const CHAT = 'jeszcze raz nowa gra od gramy dawaj mi razem suma łącznie czyli'.split(' ');
  const COMMANDS = 'jeszcze raz rewanż nowa gra od gramy dawaj kto teraz rzuca czyja kolej ile mi zostało brakuje'.split(' ');
  const WORDS = [...new Set([...Object.keys(WORD), ...COMMANDS])];
  WORD.pojedyncza = { m: 1 };                                                 // tego silnik nie zna i słyszy sklejone „po jedynka”

  /* Przerwy mówią, co do czego należy: „trójka podwójna” to jedna rzutka, a „trójka, podwójna” dwie. Silnik podaje je dokładnie, więc każde słowo wyniku
     dostaje z przodu znak: ʼ po choćby krótkiej przerwie albo ˌ, gdy jest z poprzednim sklejone. Na bieżąco, gdy czasów jeszcze nie ma, znaków też nie ma. */
  const APART = 'ʼ', GLUED = 'ˌ', plain = w => w.replace(/^[ʼˌ]/, '');
  for (const w of Object.keys(WORD)) if (['n', 'one', 'many', 'm', 'outer', 'tens', 'times', 'count', 'bust', 'soft'].some(k => WORD[w][k] !== undefined) || w === 'jest') {
    WORD[APART + w] = Object.assign({ apart: true }, WORD[w]);
    WORD[GLUED + w] = Object.assign({ glued: true }, WORD[w]);
  }
  const paced = heard => heard.map(({ w, from }, i) => { const near = i > 0 && from - heard[i - 1].to < RULE.TOUCH, x = i ? (near ? GLUED : APART) + w : w; return WORD[x] ? x : near && w[0] === '[' ? w + GLUED : w; });

  /* W co teraz wszyscy celują (Zegar, Shanghai, Killer). Wtedy sama „podwójna” to podwójna tego pola. 0: nie ma jednego celu.
     `spots`: w tej grze liczą się pola, a nie suma, więc „dwadzieścia, pięć” to nie środek, a „dwadzieścia jeden” to nie potrójna siódemka. 25: w Crickecie jednym z nich jest środek.
     `finish`: ile zostało, gdy do zera brakuje jednej podwójnej. Wtedy samo „Dabel!” to już wynik. */
  let goal = 0, spots = false, finish = 0;
  const aim = (v, fields, left) => { goal = v || 0; spots = fields || false; finish = left || 0; };

  /* „sto dwadzieścia pięć” to jedna liczba, a „trzy sześć” dwie. Oddaje składniki: [100, 20, 5]. „Podwójna dwadzieścia, pięć” to podwójna 20 i piątka, bo leżą obok siebie. */
  function phrase(words, i) {
    const num = w => (WORD[w] && WORD[w].n !== undefined ? WORD[w].n : -1), out = [num(words[i])], prev = WORD[words[i - 1]] || {}, dart = spots || prev.m || prev.times;
    for (;;) {
      const w = words[i + out.length], u = num(w), last = out[out.length - 1];
      if (u > 0 && (last === 100 && out.length === 1 ? u < 100 : last >= 20 && last < 100 && last % 10 === 0 && u < 10) && !(dart && last === 20 && WORD[w].apart)) out.push(u); else return out;
    }
  }

  /* Słowa jako lista: { n, parts } to liczba (rzutka albo suma), { d } to rzutki nazwane wprost. `alien`: ile słów nie ma nic wspólnego z wynikiem.
     `simple`: bez odczytań, które potrafią dołożyć rzutkę („trzy obok” jako trzy pudła), gdy z nimi wyszłoby ich za dużo. */
  function items(words, simple) {
    const out = [], r = { out, total: null, whole: false, alien: 0 };
    let m = 0, count = 0, outer = false, mark = false;
    const at = i => WORD[words[i]] || {}, after = i => { do i++; while (at(i).fill); return i; }, miss = i => at(i).one === 0 || at(i).many === 0;
    const last = () => out[out.length - 1], joined = (i, j) => words.slice(i + 1, j).some((_, q) => at(i + 1 + q).and);      // czy między słowami i oraz j padło „i”
    const number = (parts, glued) => { if (parts.length) out.push({ n: parts.reduce((s, v) => s + v, 0), parts, glued }); };
    const put = (v, k = 1) => {
      out.push({ d: Array.from({ length: k }, () => (v === 50 ? { m: 1, v: outer && m !== 2 ? 25 : 50 } : { m: v ? m || 1 : 1, v })) });
      m = count = 0;
      outer = false;
    };
    /* „dwadzieścia dwie piątki”, „trzy dwudziestki”: ile ich było, mówi liczba tuż przed nimi. */
    const taken = () => {
      const p = last(), k = p && p.parts ? p.parts[p.parts.length - 1] : 0;
      if (k !== 2 && k !== 3) return 0;
      out.pop();
      number(p.parts.slice(0, -1));
      return k;
    };
    /* „Dwa bule”, „trzy obok”: liczba sklejona z następnym słowem. Po przerwie to osobna rzutka: „dwa, bull”. */
    const just = i => (!simple && !at(i).apart && [2, 3].includes(at(i - 1).n) ? taken() : 0);
    /* Czy od słowa `i` zaczyna się pole, do którego pasuje „podwójna”. Pudła nie, nawet policzone, i „dwa razy” też nie. */
    const field = i => { const w = at(i), j = i + 1; return w.n > 0 ? !((w.n === 2 || w.n === 3) && (at(j).times || miss(j) && !at(j).apart)) : w.one > 0 || w.many > 0 || !!w.outer; };
    /* „Dwudziestka potrójna”: podwójna albo potrójna, która należy do rzutki przed nią. false: nie ma do czego. null: „dziesięć podwójna” to nie wiadomo, 20 czy 10. */
    const back = (k, apart, one) => {
      const p = last();
      if (!p) return false;
      if (p.d) {
        if (!p.d.every(d => d.m === 1 && d.v) || one && p.d.length > 1) return false;             // „dwie trójki, podwójna”: ta podwójna to trzecia rzutka
        p.d = p.d.map(d => (d.v > 20 ? { m: 1, v: 50 } : { m: k, v: d.v }));
        return true;
      }
      const v = p.parts[p.parts.length - 1], half = k === 2 && p.n % 2 === 0;
      if (half && out.length === 1 && !goal && (p.n > 20 && p.n <= 40 || p.n && p.n <= 20 && apart)) { p.d = [{ m: 2, v: p.n / 2 }]; return true; }      // „dziesięć, podwójna” to 10 punktów z podwójnej 5
      if (!v || v > 20) return false;
      if (half && !goal) return null;
      out.pop();
      number(p.parts.slice(0, -1));
      m = k;
      put(v);
      return true;
    };
    /* „Piątka dwa razy”: powtarza rzutkę, która padła przed chwilą. */
    const again = k => {
      const p = last();
      if (!p || p.d && p.d.length > 1 || !p.d && !(p.n <= 20 || p.n === 25 || p.n === 50)) return false;
      p.d = Array(k).fill(p.d ? p.d[0] : { m: 1, v: p.n });
      return true;
    };
    /* „Podwójna, trójka, potrójna!” w trzeciej rundzie Shanghaja: komplet, w dowolnej kolejności. */
    const set = words.filter(w => !(WORD[w] && WORD[w].fill)).map(w => WORD[w] || {}), kinds = set.map(w => w.m || ((w.one || w.n) === goal ? 1 : 0));
    if (goal && set.length === 3 && [1, 2, 3].every(m => kinds.includes(m)) && set.slice(1).every(w => w.apart)) { out.push({ d: kinds.map(m => ({ m, v: goal })) }); return r; }
    for (let i = 0; i < words.length; i++) {
      const t = WORD[words[i]];
      if (!t) r.alien++;
      else if (t.tens && (t.n === undefined || !t.apart && (count === 2 || at(i - 1).n > 1 && at(i - 1).n < 10))) {
        const p = last();
        if (count) { number([count * 10]); count = 0; } else if (p && p.n > 1 && p.n < 19) { out.pop(); number([p.n * 10]); } else number([10]);
      } else if (t.n !== undefined) {
        const parts = phrase(words, i), all = parts.reduce((s, v) => s + v, 0), glued = parts.length > 1 && !!at(i + 1).glued;
        if (!all && !count && t.glued && after(i) >= words.length && out.slice(0, -1).every(x => x.d)) count = just(i);      // „trzy zera”, silnik zna tylko „zero”. Ale „dziewięć, dwa, zero” to trzy rzutki
        i += parts.length - 1;
        const z = after(i), pts = z < words.length && !!at(z).points && after(z) >= words.length;
        const tally = (words[i - parts.length] === 'to' && z >= words.length || pts && !at(i - parts.length).and) && all === sum(out.flatMap(x => x.d || [{ m: 1, v: x.n }]));      // „dwadzieścia plus pięć to dwadzieścia pięć”
        if (out.length && (mark || tally)) { r.total = all; mark = false; } else if (m) {                       // „potrójna dwadzieścia”, „podwójna czterdzieści”
          const [v, ...rest] = parts;
          if (all === 25 && m === 2 || all === 50) put(50);
          else if (v > 20 && all % m === 0 && all / m <= 20) put(all / m, count || 1);                  // „potrójna, pięćdziesiąt siedem”
          else if (v && v <= 20) { put(v, count || 1); number(rest); } else if (v && v % m === 0 && v / m <= 20) { put(v / m, count || 1); number(rest); } else return null;
        } else if (count) {                                                                       // „trzy razy dwadzieścia”
          const one = all <= 20 || all === 25 || all === 50;
          if (one) put(all, count); else if (parts[0] <= 20) { put(parts[0], count); number(parts.slice(1)); } else return null;
        } else { r.tied = !!at(i - parts.length).and; number(parts, glued); }
      } else if (words[i].endsWith('obok') && at(i + 1).many > 0 && !at(i + 1).apart) { put(0); i++; }           // „obok siódemki” to jedno pudło
      else if (t.one !== undefined) {
        if (/kę$/.test(words[i]) && !m && !count && !t.apart && [2, 3].includes(at(i - 1).n)) return null;                     // „trzy w dwudziestkę”: trzy dwudziestki czy trójka i dwudziestka?
        put(t.one, count || (t.one === 50 || t.soft ? just(i) : 0) || 1);
      } else if (t.many !== undefined) put(t.many, count || taken() || 1);
      else if (t.m) {
        if (m) return null;
        const j = after(i), next = field(j);
        if (t.loan && t.glued && next && [2, 3].includes(at(i - 1).n)) { count = taken(); m = t.m; continue; }      // „dwa triple dwadzieścia”
        const lone = goal && words.filter((w, k) => WORD[w] && WORD[w].m && !field(after(k))).length < 2, p = last(), mine = p && p.d && p.d.some(d => d.v === goal) || p && p.n === goal;
        const and = !!at(i - 1).and, tied = t.glued && !and, own = next ? tied && (j > i + 1 || at(j).apart) : !goal ? !and : mine ? lone && tied : !t.apart && !and, was = own ? back(t.m, t.apart, !t.some && !t.loan) : false;      // „trójka, podwójna i potrójna” to trzy rzutki
        if (was === null) return null;
        if (was) continue;
        if (!next && !goal) return null;
        m = t.m;
        count = count || (t.some && !t.apart ? taken() : 0);
        if (!next || goal && joined(i, j)) put(goal, count || 1);                                    // „podwójna, pudło, pudło”, „podwójna i ósemka”
      } else if (t.outer) {
        const j = after(i), p = last();
        if (!simple && !t.apart && at(i - 1).one === 50 && p) p.d = p.d.map(() => ({ m: 1, v: 25 }));       // „bull zielony”
        else {
          count = count || just(i);
          if (at(j).one === 50 && !at(j).apart && !joined(i, j)) outer = true; else put(25, count || 1);
        }
      } else if (t.count === 2 && at(i + 1).n !== undefined && !at(i + 1).tens) number([2]);     // „dwie jeden” to źle usłyszane „dwa, jeden”
      else if (t.count === 3 && at(i + 1).one > 0) continue;                                       // „sama czwórka”, silnik zna tylko „same”
      else if (t.count) count = t.count;
      else if (t.times) {
        const k = count || taken(), said = at(i - 1);
        let j = i + 1, split = false;
        for (; at(j).fill || at(j).times; j++) split = split || !!at(j).fill;
        const next = field(j) || miss(j) || !!at(j).m || at(j).n === 0;
        split = split || !!at(j).apart;
        count = 0;
        if (!k) { if (words[i] !== 'po' && [2, 3].includes(at(j).n) && after(j) >= words.length && again(at(j).n)) i = j; continue; }      // „dwadzieścia razy trzy”
        if (next && !(split && !said.apart && last())) count = k;                                         // „dwa razy dwudziestka”
        else if (!again(k)) { if (!goal || next) return null; put(goal, k); }                           // „dwudziestka dwa razy”
      } else if (t.total) mark = true;
      else if (t.points) r.whole = true;
      else if (!t.fill) r.alien++;
    }
    if (m) return null;
    if (count === 2) number([2]); else if (count) return null;                                      // samo „same” nic nie znaczy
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
      const two = !x.d && x.parts.length === 2, odd = p => spots && two && x.n < 30 && (x.n === 25 ? x.glued && p.length > 1 : p.length < 2);
      const ways = x.d ? [{ d: x.d, c: 0 }] : [[x.n], two ? x.parts : x.n > 60 && x.n < 100 ? [x.n / 10, 10] : null].filter(p => p && p.every(n => fields(n).length))
        .map(p => ({ d: p.map(value), c: p.reduce((s, n) => s + price(n), odd(p) ? 9 : 0) }));
      all = all.flatMap(a => ways.map(b => ({ d: a.d.concat(b.d), c: a.c + b.c }))).filter(a => a.d.length <= 3);
    }
    return all.length ? all.sort((a, b) => a.c + 1.2 * (3 - a.d.length) - b.c - 1.2 * (3 - b.d.length))[0].d : null;
  }

  /* Wynik ze słów albo null. darts: null znaczy, że padła sama suma. `pair`: ta suma to może dwie rzutki, „dwadzieścia jeden”. */
  function read(words) {
    const cut = words.lastIndexOf('nie'), fixed = cut >= 0 && cut < words.length - 1 && read(words.slice(cut + 1));
    if (fixed) return fixed;                                                                      // „siedem, nie, siedemdziesiąt”
    let r = items(words);
    if (!r || r.out.reduce((k, x) => k + (x.d ? x.d.length : 1), 0) > 3) r = items(words, true) || r;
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
    else if (before && (before.length === 3 || (!d || end.n > 20) && list.length > 1 && !r.tied) && sum(before) === val(end)) { d = before; pts = sum(d); }   // „dwadzieścia, pięć, jeden, dwadzieścia sześć”, „potrójna dwudziestka, sześćdziesiąt!”: na końcu suma
    else if (!d && (list.length > 1 || end.d)) return null;
    if (!REACH.has(pts)) return null;
    return Object.assign({ pts, darts: d, whole, alien }, !d && list.length === 1 && end.parts && end.parts.length === 2 && pts < 30 ? { pair: end.parts.map(v => ({ m: 1, v })) } : {});
  }

  /* „Nie, dwadzieścia osiem” po odczytaniu wyniku: poprawka tego, co telefon zapisał ostatnio (`was`). `at`: które słowo to „nie”.
     `sure`: padł też zapisany wynik („nie trzydzieści sześć, tylko dwadzieścia osiem”), więc na pewno o niego chodzi. Małe liczby padają w rozmowach za często.
     `odd`: tak mówi się raczej o czym innym, więc liczy się tylko wtedy, gdy ktoś pacnął i mówi do telefonu: jęk nad rzutką („nie, jedynka!”),
     żart („nie, sto osiemdziesiąt”) albo „dwadzieścia osiem, nie trzydzieści sześć”, co brzmi też jak pytanie z odpowiedzią.
     `move`: wynik jest dobry, ale ma go następna osoba, bo „nie” zagłuszył telefon. Poznajemy po tym, że padł zaraz po poprzednim (`early`).
     Inna liczba przed „nie” to odpowiedź na czyjeś pytanie, a obce słowa po wyniku to rozmowa („nie, trzydzieści złotych”).
     `last`: { exact } ten wynik kończył grę albo telefon o niego dopytywał, więc te same punkty rozpisane na rzutki to nadal ta kolejka
     („nie, podwójna piątka”), { single } przepadł tylko dlatego, że ostatnia nie była w double, więc wystarczy „nie, dabel!”, { goal } w co wtedy celowano. */
  const counts = w => !!WORD[w] && !['fill', 'fix', 'undo', 'bust'].some(k => WORD[w][k]), foreign = w => w[0] === '[';
  /* Trzy rzutki po kolei: „dwadzieścia, pięć, jeden”. Początek brzmi jak zapisane dwadzieścia pięć, a to są dwie z trzech rzutek. */
  const listing = words => { const said = words.filter(w => WORD[w] && ['n', 'one', 'many'].some(k => WORD[w][k] !== undefined)), r = said.length === 3 && !said.some(w => WORD[w].n > 20) && !words.some(foreign) && read(words); return !!r && !!r.darts && r.darts.length === 3; };
  /* Dwie duże liczby, w tym zapisana: „dwadzieścia osiem, [a nie] trzydzieści sześć”. To nie są dwie rzutki do zsumowania. */
  const both = (words, was) => { const all = was > 20 && items(words); return !!all && all.out.length > 1 && all.out.some(x => x.n === was) && !listing(words); };
  /* „Trzy dwudziestki”, „sześć dych”, „dwie podwójne szóstki”: ta liczba mówi, ile ich było, więc nie jest zapisanym wynikiem. */
  const howMany = ([next, after], was) => !!WORD[next] && (['many', 'tens', 'times'].some(k => WORD[next][k] !== undefined) || !!WORD[next].some && was < 4 || !!WORD[next].m && !!WORD[after] && WORD[after].many !== undefined);
  /* Rzutki jako napis do porównania: kolejność i pudła nic nie znaczą. */
  const hits = darts => (darts || []).filter(d => d.v).map(d => `${d.m}x${d.v}`).sort().join(' ');
  function mend(words, was, early, last = {}) {
    const now = goal;
    if (last.goal !== undefined) goal = last.goal;
    try { return mending(words, was, early, last); } finally { goal = now; }
  }
  function mending(words, was, early, last) {
    let at = words.length, from = 0;
    const not = words.lastIndexOf('nie'), rest = words.slice(not + 1).filter(w => !(WORD[w] && WORD[w].fill));
    if (last.single && rest.length === 2 && plain(rest[0]) === 'bull' && !!WORD[rest[1]] && WORD[rest[1]].m === 2) rest.shift();      // „nie, był dabel!”: „był” brzmi jak „bull”
    if (not >= 0 && rest.length === 1 && WORD[rest[0]] && !words.slice(0, not).some(w => counts(w) || foreign(w))) {      // „nie, fura!”, „nie, dabel!”
      if (WORD[rest[0]].bust) return { kind: 'fix', pts: 0, darts: null, bust: true, whole: true, alien: 0, at: not };
      const { m } = WORD[rest[0]], one = (/^1x(1?\d|20)$/.exec(last.darts) || [])[1];
      if (m === 2 && last.single) return { kind: 'fix', pts: was, darts: null, dbl: true, whole: true, alien: 0, at: not };
      if (m && one) return { kind: 'fix', pts: m * one, darts: [{ m, v: +one }], whole: true, alien: 0, at: not };      // zapisana „dwudziestka”, a miała być potrójna
    }
    do at = words.lastIndexOf('nie', at - 1); while (at > 0 && !words.slice(at + 1).some(counts));
    const before = words.slice(0, Math.max(0, at)).filter(counts), after = words.slice(at + 1), first = after.findIndex(counts), end = after.map(counts).lastIndexOf(true) + 1;
    if (at < 0 || first < 0 || after.slice(end).some(foreign) || words.some(w => !WORD[w] && COMMANDS.includes(w))) return null;      // „nie, zostało mi osiemdziesiąt” to rozmowa
    const core = after.slice(first, end), value = list => (list.some(foreign) ? null : read(list)), asked = value(before);
    for (let i = 1; i < core.length && !from && !listing(core); i++) {                                     // „trzydzieści sześć, [tylko] dwadzieścia osiem”: skąd zaczyna się nowy wynik
      const x = foreign(core[i]) ? null : value(core.slice(0, i).filter((w, j) => !foreign(w) || core.slice(j, i).some(counts)));
      const joined = x && !foreign(core[i - 1]) && (spots || x.darts || core.slice(0, i + 1).some(w => !!WORD[w] && WORD[w].and));      // „nie, dwudziestka i piątka”: rzutki od nowa
      const rest = x && x.pts === was && !joined && !(x.darts && x.darts[1]) && !howMany(core.slice(i), was) && items(core.slice(i));
      if (rest && (foreign(core[i - 1]) || phrase(core, 0).length <= i && (was > 20 || rest.out.length === 1))) from = i;
    }
    const part = core.slice(from), half = part.slice(0, part.length / 2), again = half.map(plain).join() === part.slice(half.length).map(plain).join() && half.every(w => WORD[w] && WORD[w].n !== undefined);
    const r = value(again ? half : part), sure = was > 20, fix = (x, more) => Object.assign({ kind: 'fix', pts: x.pts, darts: x.darts, whole: x.whole, alien: 0, at }, more);
    if (!r) return null;                                                                 // `again`: „nie, siedem, siedem!”, ktoś powtarza dla pewności
    if (before.length && !(asked && (asked.pts === was || asked.pts === r.pts))) return asked && r.pts === was && !from ? fix(asked, { sure, odd: true }) : null;
    if (r.pts === was && r.darts && (last.exact || last.darts && last.darts !== hits(r.darts))) return fix(r, { sure });      // tyle samo punktów, ale inne pola: 19, 17 i 15 to w Crickecie nie potrójna 17
    if (r.pts === was && last.single) return fix(r, { sure });                          // „nie, czterdzieści” po „fura, bez dabla”: telefon spyta jeszcze raz
    if (r.pts === was) return early && !last.exact ? fix(r, { sure, move: true }) : null;
    if (from || asked && asked.pts === was) return fix(r, { sure });
    if (both(core, was)) return null;
    return fix(r, { odd: r.pts === 180 || !!r.darts && core.length === 1 && r.pts > 0 || !core.some(w => counts(w) && !WORD[w].soft) });      // „nie, nic” to odpowiedź na „co mówisz?”
  }

  /* Odpowiedź na pytanie telefonu („double czy fura?”). `quiz`: { pts, plain, m }, o jaki wynik chodzi, czy pasuje tylko „jest” albo „nie” i czy pytał o potrójną.
     Rozstrzyga nazwa: podwójna albo fura. Wymienione rzutki też, bo widać, jaka była ostatnia. Samo „nie” i „jest” liczą się tylko od kogoś, kto mówi do telefonu.
     Goła liczba nie jest odpowiedzią: telefon spyta jeszcze raz, zamiast zapisać ją następnej osobie. Obce słowo sklejone z odpowiedzią potrafi
     odwrócić jej sens („bez dabla”, „prawie dabel”, „nie wierzę”, „jest piwo”), więc wtedy też pyta jeszcze raz. */
  const is50 = w => !!WORD[w] && WORD[w].one === 50;
  function reply(words, quiz, asked) {
    const has = (...keys) => words.some(w => WORD[w] && keys.some(k => (typeof k === 'string' ? WORD[w][k] : k(WORD[w])))), alien = words.filter(w => !WORD[w]).length, not = words.lastIndexOf('nie');
    const stuck = i => !!words[i + 1] && foreign(words[i + 1]) && words[i + 1].endsWith(GLUED), after = i => i > 0 && foreign(words[i - 1]) && !!WORD[words[i]].glued;      // obce słowo tuż za albo tuż przed
    const names = m => words.some((w, i) => WORD[w] && WORD[w].m === m && !after(i) && plain(w) !== 'dubel'), clear = word => words.some((w, i) => w === word && !stuck(i));
    const result = (kind, r) => ({ kind, pts: r ? r.pts : null, darts: r ? r.darts : null, whole: true, alien: Math.max(alien, r ? r.alien : 0) });
    if (words.some((w, i) => is(w, 'undo') && !(is(w, 'soft') && (after(i) || stuck(i))))) return result('undo', read(words.filter(w => !is(w, 'undo'))));      // „no nieźle, stary!” nic nie cofa
    const r = read(words), other = not >= 0 && read(words.slice(not + 1)), was = not >= 0 && words.slice(not + 1).filter(w => !is(w, 'fill')).map(plain).join() === 'bull';      // „nie było” brzmi jak „nie, bull”
    const stray = was || quiz.plain && goal && other && (other.pts % goal > 0 || other.pts > 9 * goal || (other.darts || []).some(d => d.v && d.v !== goal));
    const mid = words.some((w, i) => is50(w) && !after(i) && !stuck(i) && !(WORD[w].glued && words[i - 1] === 'nie'));      // „nie środek”, „prawie środek”, a „nie, środek!” to poprawka
    if (r && !was && r.darts && r.pts === quiz.pts && (mid || !words.some(is50))) return result('score', r);
    if (other && !stray && other.pts !== quiz.pts && other.pts > 1 && !has('m')) return result('fix', other);      // „nie, trzydzieści sześć”. A „nie, w jedynkę” to może być zwykła
    const good = quiz.m || 2, no = !quiz.plain && has('bust', 'outer', x => x.one === 0 || x.many === 0, x => !!x.m && x.m !== good);
    const yes = !quiz.plain && !has('outer') && (names(good) || !was && good === 2 && quiz.pts >= 50 && mid);      // środkiem nie kończy się przy dziesięciu
    if (words.some(w => !WORD[w] && COMMANDS.includes(w))) return null;                                    // „podwójny… bull… raz… mi”: strzępy cudzej rozmowy
    if (yes !== no) return yes && (not >= 0 || has(x => x.n === 0)) ? null : { kind: yes ? 'yes' : 'no', alien };
    if (yes || !asked || r && !stray || has('m')) return null;
    if (not >= 0) return clear('nie') ? { kind: 'no', alien } : null;
    const hit = words.findIndex(w => plain(w) === 'jest');                                  // „kurwa, jest!”, ale nie „co jest?”, bo tam słowa są sklejone
    return hit >= 0 && words.some((w, i) => plain(w) === 'jest' && !stuck(i)) && !after(hit) && words.slice(0, hit).every(w => foreign(w) || plain(w) === 'no') || quiz.plain && words.every(w => plain(w) === 'no') ? { kind: 'yes', alien } : null;
  }

  /* Odpowiedź z czasami słów. Silnik gubi krótkie słówka („o milimetr od dabla”), ale skoro po obcym słowie głos leci dalej, to jest sklejone z następnym.
     A „co to jest dabel?” to pytanie, więc całe jest obce. */
  function tight(heard, levels, start) {
    const out = heard.map(x => Object.assign({}, x)), at = s => Math.max(0, Math.round((s - start) / 0.02)), top = Math.max(...heard.map(x => x.loud)), near = i => i >= 0 && out[i + 1].from - out[i].to < RULE.TOUCH;
    for (let i = 0; calm(levels, top) && i + 1 < out.length; i++) {
      const from = at(out[i].to), stop = at(out[i + 1].from), still = levels.slice(from, stop).filter(v => v < top - RULE.DEEP).length;
      if (foreign(out[i].w) && (still * 0.02 < RULE.TOUCH || syllable(levels, from, stop, top))) out[i].to = out[i + 1].from;
    }
    for (let i = out.length - 1; i > 1; i--) {
      let k = i;
      while (near(k - 1) && is(out[k - 1].w, 'fill')) k--;
      if (k < i && about([out[i].w]) && near(k - 1) && foreign(out[k - 1].w)) { out[k - 1].to = out[i].to; out.splice(k, i - k + 1); i = k; }
    }
    return out;
  }
  /* Drugie przesłuchanie, w którym silnik zna tylko słowa gry: „nie trafiłem dabla” to wtedy „nie… dabel”, „nie gadaj” to „nie… dawaj”, a „nie było” to „nie bull”.
     Odpowiedź `r` zostaje, gdy to drugie jej nie przeczy. „Dabel, kurwa!” brzmi wtedy „dabel fura”, więc sama „fura” niczego nie zmienia. */
  function agree(r, words, quiz) {
    if (!r) return words.filter(w => !is(w, 'fill')).join(' ') === 'nie ˌbull' ? { kind: 'no', alien: 0 } : null;
    const x = reply(words, quiz, true), odd = words.some(w => !WORD[w] && COMMANDS.includes(w)), against = r.kind === 'yes' ? words.includes('nie') || words.some(w => is(w, 'outer')) : !!x && x.kind === 'yes';
    return odd || against ? null : r;
  }
  const about = (words, m) => words.some(w => (m ? !!WORD[w] && WORD[w].m === m : is(w, 'm') || is(w, 'bust')));

  /* „Jest! Dabel!” jedną rzutką przed końcem: wiadomo, ile to punktów. Pudła przed nią nic nie zmieniają, a po niej już by nie rzucał. */
  function closing(words, asked) {
    const said = words.filter(w => !(WORD[w] && WORD[w].fill)), end = WORD[said.filter(w => !foreign(w)).pop()], miss = w => !!w && (w.one === 0 || w.many === 0);
    if (!finish || !end || end.m !== 2 || !said.every((x, i) => { const w = WORD[x]; return w ? w.m === 2 || miss(w) || (w.n === 2 || w.count === 2) && miss(WORD[said[i + 1]]) : asked; })) return null;
    return { pts: finish, darts: null, whole: true, alien: said.filter(w => !WORD[w]).length };      // telefon jeszcze dopyta, bo „dabel!” krzyczą też kibice, a „obok dabla” i „prawie dabel” brzmią dla niego tak samo
  }

  /* Co ktoś miał na myśli: wynik, „cofnij”, „fura”, pytanie o stan albo zgodę na rewanż.
     `whole`: ktoś powiedział wprost, że to cała suma, więc nie ma na co czekać. `alien`: ile słów było nie na temat.
     `asked`: telefon sam o to pytał, więc na rewanż wystarczy zwykłe „dawaj”. `fix`: co zapisał ostatnio, `open`, czy samo „nie” jeszcze to poprawia,
     i `late`: minęło tyle czasu, że następna osoba zdążyła rzucić, więc „no nie, tylko dwadzieścia sześć” to jej jęk, a nie poprawka.
     `over`: gra skończona, a gdy telefon czeka na odpowiedź, to pytanie ({ pts }). */
  /* „Wszystko pudło” po pacnięciu, gdy silnik zna same słowa gry, brzmi jak „szóstka pudło” jednym tchem. Co z tego naprawdę padło, rozstrzyga drugie przesłuchanie. */
  const every = words => /^(?:[ʼˌ]?(?:no|nie|cofnij|\[unk\]|\[obce\])ˌ? )*[ʼˌ]?(?:szóstk[aęi]|trzydziestk[aę]) ˌ(?:pudł\S*|obok)$/.test(words.join(' '));
  function understand(said, over, asked, fix) {
    const all = (Array.isArray(said) ? said.join(' ') : said.toLowerCase()).replace(/nie ([ʼˌ]?jest [ʼˌ]?|ˌ?)źle/g, '').replace(/([ʼˌ]?)po ˌ?jedynk[aę]/g, '$1pojedyncza'), words = all.match(/[\p{L}[\]]+/gu) || [], text = words.join(' ');      // „nieźle!” to pochwała, dopiero „nie… źle!” cofa
    const has = what => words.some(w => WORD[w] && WORD[w][what]), unknown = words.filter(w => !WORD[w]).length;
    if (over && over.pts !== undefined) return reply(words, over, asked);
    if (has('undo')) {
      const part = (...at) => (over ? null : read(words.slice(...at).filter(w => !(WORD[w] && WORD[w].undo)))), undo = words.map(w => !!WORD[w] && !!WORD[w].undo);
      const early = part(0, undo.indexOf(true)), before = early && (early.pts > 20 || !!early.darts && early.darts.length > 1) ? early : null, after = part(undo.lastIndexOf(true)), same = !!early && !!fix && early.pts === fix.pts, r = after || (same ? null : before);
      const more = { pts: r ? r.pts : null, darts: r ? r.darts : null, alien: Math.max(r ? r.alien : 0, unknown) };
      return early && after && !same ? Object.assign({ kind: 'score', whole: after.whole }, more) : Object.assign({ kind: 'undo' }, more);      // „trzy, sześć… źle, trzy, siedem, dziewięć”: ktoś poprawia sam siebie. A „kurwa, źle!” brzmi jak „dwa, źle”
    }
    const m = fix && mend(asked ? words.filter(w => !foreign(w)) : words, fix.pts, fix.early, fix);
    const moan = !!m && !!fix.late && (words.some(foreign) || words[words.lastIndexOf('nie') - 1] === 'no');
    if (m && (m.sure || fix.open && !moan) && (asked || !m.odd)) return m;
    const spare = words.filter(w => !WORD[w] && !COMMANDS.includes(w)).length;
    if (over) return (words.includes('nie') ? AGAIN.test(text.replace(/gramy/g, '')) : AGAIN.test(text) || asked && (words.includes('dawaj') || words.includes('dobra'))) ? { kind: 'again', alien: spare } : null;      // „nie, ja już nie gram”
    if (STATUS.test(text)) return { kind: 'status', alien: spare };
    if (has('bust')) return { kind: 'bust', alien: spare };
    const r = read(words) || (fix && fix.single && (fix.open || fix.now) ? null : closing(words, asked));      // tuż po „Fura, bez dabla” to raczej protest niż wynik następnej osoby
    /* „Dwudziestka, prawie dabel!”: tuż przed podwójną padło „nie” albo coś obcego, więc zanim gra się skończy, telefon dopyta. */
    if (r && r.darts && finish && r.pts === finish && words.some((w, i) => i > 0 && is(w, 'm') && (words[i - 1] === 'nie' || foreign(words[i - 1])) && !(WORD[w].apart && WORD[words[i + 1]]))) r.darts = null;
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
  const RULE = { TOUCH: 0.05, TAIL: 0.3, MEND: 8, THINK: 4, EARLY: 2, ASIDE: 0.7, EXTRA: 1, PAUSE: 0.9, BREATH: 0.15, HOLD: 2.7, FAR: 8, DEEP: 12, GAP: 0.35, SURE: 0.6, SOFT: 0.9, KIN: 0.4, TENS: 0.7, EVEN: 0.9, FAINT: 0.3, NEXT: 0.16, BIT: 0.0999 };
  /* „Sto”, „kto”, „sześć” i „trzy” to prawie sam szelest, więc nawet powiedziane normalnie są cichsze od innych słów. O tyle dB. */
  const HUSHED = { sto: 9, kto: 9, sześć: 5, trzy: 5 }, voice = x => x.loud + (HUSHED[x.w] || 0);
  /* „Pudło” i „pudła”, „sto” i „stówa”: silnik dzieli pewność między podobne słowa, które znaczą to samo, więc wystarcza mniejsza. */
  const stem = w => w.replace(/([aeyioęąó]|ów)$/, ''), kin = new Set(['sto', 'stówa', 'stówka', 'setka', 'i', 'no', 'to']);
  for (const w of Object.keys(WORD)) if (stem(w).length > 3 && Object.keys(WORD).some(q => q !== w && stem(q) === stem(w))) kin.add(w);
  const enough = w => (/^dych[yę]$/.test(w) ? RULE.TENS : kin.has(w) ? RULE.KIN : is(w, 'soft') || is(w, 'fill') ? RULE.SOFT : RULE.SURE);
  kin.add('ja').add('mam');                                                   // „ja mam sześćdziesiąt”
  const isWord = w => !!WORD[w] || COMMANDS.includes(w), is = (w, what) => !!WORD[w] && !!WORD[w][what];

  const LONG = /^sto$|(dzieścia|dzieści|dziesiąt)$/;                          // tak się krzyczy tylko duże wyniki, a „stówę mi wisisz” to rozmowa
  /* Ktoś mówił, a silnik nie ułożył z tego żadnego słowa: to też było coś obcego. Tuż za słowem wystarczy głośna sylaba („pięć piw”). */
  function gaps(heard, levels, start, end, top) {
    const out = [], at = s => Math.max(0, Math.round((s - start) / 0.02));
    for (let i = 0, from = start; i <= heard.length; i++) {
      const x = heard[i], loud = [], stop = Math.min(levels.length, at((x ? x.from : end) - 0.08));
      let held = at(from);                                                       // „sto osiemdziesiąąąt!”: głos trwa bez przerwy, a silnik nie słyszy w nim nowego słowa, więc to dalej to samo
      while (i && LONG.test(heard[i - 1].w) && held < stop && levels[held] > top - RULE.FAR) held++;
      for (let k = Math.max(held, at(from + 0.08)); k < stop; k++) if (levels[k] > top - RULE.FAR) loud.push(start + k * 0.02);
      const bit = i && !heard[i - 1].ring && !is(heard[i - 1].w, 'loan') ? syllable(levels, held, stop, top) : null;      // „w dablu”: to tylko końcówka
      if (loud.length * 0.02 > RULE.GAP) out.push({ w: '[obce]', from: loud[0], to: loud[loud.length - 1], sure: 1, loud: top });
      else if (bit) out.push({ w: '[obce]', from: start + bit[0] * 0.02, to: start + bit[1] * 0.02, sure: 1, loud: top });
      if (x) { out.push(x); from = x.to; }
    }
    return out;
  }
  /* Głośna sylaba zaraz za słowem, gdy poza tym jest cicho. Przy muzyce takie kawałki są wszędzie, więc tam nic nie znaczą. */
  const calm = (levels, top) => levels.slice(-25).sort((a, b) => a - b)[20] < top - RULE.DEEP;
  function syllable(levels, from, stop, top) {
    const loud = k => k < stop && levels[k] > top - RULE.FAR;
    for (let k = from, end; k < from + RULE.NEXT / 0.02 && calm(levels, top); k = end + 1) {
      for (end = k; loud(end);) end++;
      if ((end - k) * 0.02 >= RULE.BIT) return [k, end];
    }
    return null;
  }
  /* Same słowa wyniku, a jednak rozmowa: „jaram zielone” (chyba że w Crickecie), „dwa buchy” (brzmi jak „dwa dychy”), „czyja to fura?”, „dobra fura”, „dwie fury”, „trzy lolki” („trójki”)
     albo „piątka!” z ręką w górze. „Siadaj!” i „siadaj obok” silnik słyszy jako „środek” i „siedem obok”.
     Kto naprawdę podaje taki wynik, powie go drugi raz inaczej: „pięć”, „dwadzieścia pięć”, „pięćdziesiąt”. */
  function slang(words) {
    const bare = words.map(plain), said = bare.filter(w => !is(w, 'fill')), some = w => is(w, 'count') || !!WORD[w] && WORD[w].n > 0 && WORD[w].n < 10, at = said.indexOf('fura');
    return said.includes('zielony') && goal < 25 && spots !== 25 && said.every(w => w === 'zielony' || w === 'jeden')
      || at >= 0 && (bare.includes('czyja') || some(said[at - 1]) || words.some((w, i) => i > 0 && bare[i] === 'fura' && bare[i - 1] === 'dobra' && WORD[w].glued))
      || said.some((w, i) => i > 0 && is(w, 'tens') && said[i - 1] === 'dwa')
      || said.length === 1 && (is(said[0], 'many') || said[0] === 'piątkę' || said[0] === 'piątka' && goal !== 5 && (goal > 0 || !spots))
      || goal < 25 && spots !== 25 && finish !== 50 && (said.length === 1 && said[0] === 'środek' || said.length === 2 && said[1] === 'obok' && ['siedem', 'środek'].includes(said[0]));
  }
  /* Słowa powiedziane osobno: czy to wynik albo polecenie. Same zwyczajne („nic”, „no dobra”) nie wystarczą. `like`: brzmi jak wynik, choćby to była gwara. */
  const alone = (words, over, fix) => (slang(words) ? null : like(words, over, fix));
  function like(words, over, fix) {
    const r = understand(words, over, false, fix);
    return r && !r.alien && words.some(w => !is(w, 'soft') && !is(w, 'fill') && !is(w, 'fix')) && words.filter(w => is(w, 'fill')).length <= 3 ? r : null;
  }
  /* To samo, ale każde słowo osobno. Gdy tak wychodzi wynik, a sklejone nie, to telefon prosi o powtórkę, zamiast milczeć. */
  const loose = words => words.map(w => (WORD[APART + w] ? APART + w : w));
  const scored = r => r.kind === 'score' || r.kind === 'fix', listed = r => scored(r) && !!r.darts && r.darts.length > 1, big = r => scored(r) && r.pts > 20;
  /* „Nic.” albo „nic nie wpadło”: częsta odpowiedź po trzech pudłach, ale i zwykła rozmowa. Wyniku z tego nie ma, tylko podpowiedź. */
  const naught = words => words.some(w => is(w, 'soft') && WORD[w].one === 0) && words.every(w => w === 'nie' || is(w, 'fill') || WORD[w] && WORD[w].one === 0);
  const own = x => isWord(x.w) && (x.guess || x.sure >= enough(x.w));
  /* Słówka, które padają też w zwykłej rozmowie. „I” nie, bo zapowiada następną rzutkę. */
  const chat = x => is(x.w, 'fill') && !is(x.w, 'and') || CHAT.includes(x.w);
  /* Przy muzyce silnik waha się między „pięć” a „więc” albo „sześć” a „cześć”. Które słowa warto przesłuchać jeszcze raz: niepewne, obok pewnej liczby. */
  const doubts = heard => heard.filter((x, i) => (isWord(x.w) ? !own(x) && x.sure >= RULE.FAINT : x.sure < RULE.EVEN)
    && [heard[i - 1], heard[i + 1]].some(q => q && q.sure >= RULE.SOFT && is(q.w, 'n') && Math.max(q.from - x.to, x.from - q.to) < RULE.HOLD));
  /* `guess`: czym to słowo okazało się za drugim razem. Zgadywać wolno jedno, liczbę, w wyniku poza tym pewnym i powiedzianym osobno. */
  function guessed(scene, x, guess, over, fix) {
    if (!WORD[guess] || !(WORD[guess].n > 0)) return null;
    return overhear(Object.assign({}, scene, { heard: scene.heard.map(q => (q === x ? Object.assign({}, x, { w: guess, guess: true }) : q)) }), over, fix);
  }

  /* „Szesnastka w dablu” to to samo, co „dabel szesnastka”. Ani „w”, ani końcówki „-lu” silnik nie zna, więc wstawia tam krótkie obce słowa, sklejone z podwójną. */
  function ring(heard) {
    const out = [], dart = q => !!q && own(q) && (is(q.w, 'one') || is(q.w, 'n')), odd = (x, gap) => !!x && !isWord(x.w) && x.to - x.from <= RULE.TAIL && x.from - gap < RULE.TOUCH * 2;
    for (let i = 0; i < heard.length; i++) {
      const [x, mid, m, end] = heard.slice(i, i + 4);
      if (!(dart(x) && odd(mid, x.to) && m && own(m) && is(m.w, 'm') && m.from - mid.to < RULE.TOUCH)) { out.push(x); continue; }
      out.push(Object.assign({}, m, { from: x.from, to: x.from }), Object.assign({}, x, { to: m.to, ring: true }));
      i += odd(end, m.to) ? 3 : 2;
    }
    return out;
  }

  /* „Trzy buchy” brzmi prawie jak „trzy dychy”, ale po buchach nikt nie podaje następnej rzutki, więc „dycha i piątka” przechodzi łatwiej. */
  const firm = heard => heard.map((x, i) => {
    const next = heard[i + 1], sure = /^dych[yę]$/.test(x.w) && x.sure >= RULE.KIN && !!next && own(next) && (is(next.w, 'one') || is(next.w, 'n'));
    return sure ? Object.assign({}, x, { sure: Math.max(x.sure, RULE.TENS) }) : x;
  });

  /* `fix`: { pts, early, until }, czyli co telefon zapisał ostatnio i do kiedy samo „nie” to poprawia. */
  function overhear({ heard: all, past, levels, start, end }, over, fix) {
    const heard = firm(ring(all)), quiz = !!over && over.pts !== undefined;
    let found = null;
    for (let i = 0; i < heard.length; i++) {
      if (!own(heard[i]) || heard[i].w === 'nie') continue;
      const from = i;
      for (let small = chat(heard[i]); heard[i + 1] && own(heard[i + 1]) && heard[i + 1].from - heard[i].to < (small ? RULE.PAUSE : RULE.HOLD); small = small && chat(heard[i])) i++;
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
        else runs.push({ own: own(x) && (x.w !== 'nie' || quiz), words: [x], from: x.from, to: x.to });       // „nie” na początku to cudza rozmowa albo zagłuszone „pięć”, chyba że telefon pyta: „nie, fura”
      });
      const i = runs.findIndex(u => u.words.includes(seed)), m = fix ? mended(runs, i) : undefined;
      if (m !== undefined) return m;
      const [prev, run, next] = theirs(runs[i - 1], runs[i], runs[i + 1]);
      const said = paced(run.words), r = alone(said, over, fix && Object.assign({ now: run.from < fix.until }, fix));
      if (!r || quiz && r.kind !== 'no' && said.includes('nie') || fix && r.kind === 'score' && run.from < fix.until + RULE.THINK && both(said, fix.pts)) return null;
      if (run.words.some(x => x.guess) && !(run.words.every(x => x.guess || x.sure >= RULE.SOFT) && (listed(r) || big(r)))) return null;
      const need = listed(r) && r.darts.length === 3 && run.words.every(x => x.sure >= RULE.SOFT) ? RULE.BREATH : RULE.PAUSE;
      return (!prev || run.from - prev.to >= need) && (!next || next.from - run.to >= need && (listed(r) || big(r))) ? r : null;
    }

    /* „Weź pożycz mi. Siedemnastka!”: słówko sklejone z cudzym zdaniem, a od wyniku oddzielone przerwą, należy do tamtego zdania. Tak samo z drugiej strony. */
    function theirs(prev, run, next) {
      const w = run.words, apart = k => w[k].from - w[k - 1].to >= RULE.PAUSE;
      let a = 0, b = w.length;
      if (prev && run.from - prev.to < RULE.PAUSE) for (let k = 1; k < w.length && chat(w[k - 1]); k++) if (apart(k)) a = k;
      if (next && next.from - run.to < RULE.PAUSE) for (let k = w.length - 1; k > a && chat(w[k]); k--) if (apart(k)) b = k;
      return [a ? { to: w[a - 1].to } : prev, a || b < w.length ? { words: w.slice(a, b), from: w[a].from, to: w[b - 1].to } : run, b < w.length ? { from: w[b].from } : next];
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
      let heard = runs.slice(a, b + 1).flatMap(u => u.words), said = paced(heard.map(x => ({ w: word(x), from: x.from, to: x.to }))), first = said.indexOf('nie');
      const undo = said.some(w => is(w, 'undo'));                                                    // „nie no, co ty! … cofnij, dwadzieścia osiem”
      if (first < 0) return said.some(counts) && !undo && runs[a].from < fix.until + RULE.THINK && runs.slice(0, a).some(u => u.words.some(x => word(x) === 'nie')) ? null : undefined;
      const now = heard.findIndex(x => x.said === undefined && !x.cut), old = said.slice(0, now), last = said.slice(now);        // co padło teraz, a co we wcześniejszej, nieudanej próbie
      const order = last.some(counts) ? null : alone(last.filter(w => w !== 'nie' && w !== 'gramy'), over);
      if (order && ['undo', 'again', 'status'].includes(order.kind)) return order;                 // „nie, cofnij”, „no nie! rewanż!”, ale nie „nie gramy”
      let r = mend(said, fix.pts, fix.early, fix);
      if (!r && now > 0 && old.some(counts) && (old.includes('nie') || heard[0].cut)) {              // „nie, dwadzieścia [szum]… nie, dwadzieścia osiem”: liczy się ostatnia próba
        [heard, said, first] = [heard.slice(now), last, last.indexOf('nie')];
        if (first < 0) return null;
        r = mend(said, fix.pts, fix.early, fix);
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

  const api = { mend, hits, sum, ORDER, fields, likely, among, chance, paced, loose, REACH, WORDS, NOT_NAME: [...NOT_NAME], understand, more, patience, alone, like, naught, every, about, tight, agree, own, overhear, doubts, guessed, passed, voice, RULE, nameWords, namesFrom, makeWatcher, aim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logika = api;
})(typeof self !== 'undefined' ? self : this);
