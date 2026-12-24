/* Zasady wszystkich gier. Zapisana jest tylko lista kolejek, a cały stan (`run`) liczy się z niej za każdym razem od nowa.
   Dlatego każdą starą kolejkę da się poprawić albo usunąć i wszystko po niej samo się zgadza.
   Nic tu nie dotyka ekranu: node --test

   Gra: { kind, n, first, turns, darts, … }. Kolejka: { p, pts, darts, dbl, bust, cut }. p: miejsce przy stole, pts: suma trzech rzutek,
   darts: rzutki { m, v }, jeśli ktoś je wymienił, dbl: odpowiedź na „double czy fura?”, gdy padła sama suma. */
(function (root) {
  'use strict';
  const L = typeof module !== 'undefined' && module.exports ? require('./logika.js') : root.Logika;
  const { sum, fields } = L, value = d => d.m * d.v;

  /* ---------- Jak nazywa się rzutka ---------- */

  const MANY = 'zera jedynki dwójki trójki czwórki piątki szóstki siódemki ósemki dziewiątki dziesiątki jedenastki dwunastki trzynastki czternastki piętnastki szesnastki siedemnastki osiemnastki dziewiętnastki dwudziestki'.split(' ');
  const many = v => (v === 25 || v === 50 ? 'środek' : MANY[v]);
  /* Na ekran „double 16”, na głos „dabel 16”, bo telefon czyta po polsku. */
  const named = (d, loud) => (d.v === 50 ? 'środek' : d.v === 25 ? 'zielony środek' : !d.v ? 'pudło' : (d.m === 2 ? (loud ? 'dabel ' : 'double ') : d.m === 3 ? (loud ? 'tripel ' : 'triple ') : '') + d.v);
  /* Jak w telewizji: D16, T20. Gdy nie wiadomo, które to pole, zostają same punkty. */
  const short = d => (!d.v ? '–' : d.or ? String(value(d)) : (d.m === 2 ? 'D' : d.m === 3 ? 'T' : '') + d.v);
  const list = (all, and = ' i ') => (all.length > 1 ? all.slice(0, -1).join(', ') + and : '') + (all.length ? all[all.length - 1] : '');
  const plural = (n, one, few, more) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : more);

  /* ---------- Podwójna na koniec ---------- */

  /* Czerwony środek to podwójna dwudziestka piątka. „Trzydzieści sześć” to podwójna 18 albo potrójna 12, więc czasem nie wiadomo (null). */
  const isDouble = d => d.m === 2 || d.v === 50;
  const double = d => { const all = [d, ...(d.or || [])].map(isDouble); return all.every(Boolean) ? true : all.some(Boolean) ? null : false; };

  /* Czym zejść do zera: najwyżej trzy rzutki, ostatnia podwójna. Z wielu dróg wygrywa najłatwiejsza dla amatora: zwykłe pola zamiast potrójnych,
     a na koniec podwójna, po której pudle zostaje następna podwójna (20, 16, 8). */
  const WAY = (() => {
    const best = [null, {}, {}, {}], D = { 20: 0, 16: 0, 8: 0.1, 10: 0.15, 12: 0.2, 4: 0.2, 18: 0.25, 6: 0.3, 14: 0.4, 2: 0.4, 1: 0.9 };
    const put = (k, c, way) => { const n = sum(way); if (!best[k][n] || c < best[k][n].c) best[k][n] = { c, d: way }; };
    const first = [], last = [];
    for (let v = 1; v <= 20; v++) {
      first.push([{ m: 1, v }, 2 + (20 - v) * 0.02], [{ m: 3, v }, 4.2 + (20 - v) * 0.08]);
      last.push([{ m: 2, v }, 3 + (D[v] === undefined ? 0.6 : D[v])]);
    }
    first.push([{ m: 1, v: 25 }, 5], [{ m: 1, v: 50 }, 6]);
    last.push([{ m: 1, v: 50 }, 5.5]);
    for (const [z, cz] of last) {
      put(1, cz, [z]);
      for (const [a, ca] of first) {
        put(2, ca + cz, [a, z]);
        for (const [b, cb] of first) if (value(a) >= value(b)) put(3, ca + cb + cz, [a, b, z]);
      }
    }
    return best;
  })();
  const S = v => ({ m: 1, v }), D = v => ({ m: 2, v });
  /* Od 81 do 170 utarte drogi zawodowców. Z 159, 162, 163, 165, 166, 168 i 169 nie da się zejść w jednej kolejce. */
  const PRO = {};
  ('T19.D12 T14.D20 T17.D16 T20.D12 T15.D20 T18.D16 T17.D18 T20.D14 T19.D16 T20.D15 T17.D20 T20.D16 T19.D18 T18.D20 T19.D19 T20.D18 T19.D20 T20.D19 ' +
    'T19.10.D16 T20.D20 T20.9.D16 T20.10.D16 T20.3.D20 T18.18.D16 T20.13.D16 T20.14.D16 T19.18.D16 T20.16.D16 T20.9.D20 T20.18.D16 T20.11.D20 T20.12.D20 ' +
    'T20.13.D20 T20.14.D20 T20.15.D20 T20.16.D20 T20.17.D20 T20.18.D20 T19.T12.D13 T20.20.D20 T20.T11.D14 T18.T18.D7 T19.T16.D9 T20.T16.D8 25.T20.D20 ' +
    'T19.T19.D6 T20.T17.D8 T18.T14.D16 T19.T16.D12 T20.T20.D5 T20.T13.D16 T20.T16.D12 T20.T19.D8 T20.T14.D16 T20.T17.D12 T20.T20.D8 T20.T19.D10 T20.T18.D12 ' +
    'T19.T14.D20 T20.T20.D10 T20.T19.D12 T20.T14.D20 T20.T17.D16 T20.T20.D12 T20.T15.D20 T20.T18.D16 T20.T17.D18 T20.T20.D14 T20.T19.D16 T20.T18.D18 ' +
    'T20.T17.D20 T20.T20.D16 T20.T19.D18 T20.T18.D20 T20.T19.D19 T20.T20.D18 T20.T19.D20 T20.T20.D19 - T20.T20.D20 T20.T17.50 - - T20.T18.50 - - T20.T19.50 ' +
    '- - ' +
    'T20.T20.50')
    .split(' ').forEach((w, i) => { if (w !== '-') PRO[81 + i] = w.split('.').map(x => (x[0] === 'T' ? { m: 3, v: +x.slice(1) } : x[0] === 'D' ? D(+x.slice(1)) : S(+x))); });
  /* Do osiemdziesięciu wystarczy prosta reguła z poradników: jedna zwykła rzutka tak, żeby została dobra podwójna, najchętniej 16 albo 20. */
  function way(n, k = 3) {
    if (k > 0 && n <= 40 && n > 1 && n % 2 === 0) return [D(n / 2)];
    if (k > 1 && n > 2 && n < 40) { const rest = [32, 16, 8, 4, 2].find(r => r < n); return [S(n - rest), D(rest / 2)]; }
    if (k > 1 && n > 40 && n <= 60) return n <= 52 ? [S(n - 32), D(16)] : [S(n - 40), D(20)];
    if (k > 2 && n > 60 && n <= 80) return [S(20), ...way(n - 20, 2)];
    if (k > 2 && n > 80) return PRO[n] || [];
    const all = [1, 2, 3].slice(0, Math.max(0, k)).map(i => WAY[i][n]).filter(Boolean).sort((a, b) => a.c - b.c);
    return all.length ? all[0].d : [];
  }

  /* ---------- Wspólne dla gier ---------- */

  const playing = (st, p) => st.on[p] && !(st.seats[p].lives <= 0);
  const others = (st, p) => st.seats.filter((_, q) => q !== p && playing(st, q));
  const alive = st => st.seats.map((_, q) => q).filter(q => playing(st, q));
  const oneOf = (d, ok) => [d, ...(d.or || [])].find(x => ok(x)) || null;                      // „trzydzieści sześć” bierze to pole, które coś w tej grze znaczy
  /* „Dwadzieścia jeden” w grze na pola to 20 i 1, bo leżą obok siebie, a o trafionej potrójnej siódemce nikt tak nie powie. Tylko „dwadzieścia pięć” to środek. */
  const split = (r, ok) => { const f = fields(r.pts).find(ok); return r.pair && !(r.pts === 25 && f) ? r.pair : f ? [f] : null; };
  const hearts = n => `${n} ${plural(n, 'życie', 'życia', 'żyć')}`;
  /* Pola, w które się nie celuje, a silnik i tak je usłyszał, nic nie zmieniają, więc rzutki poza grą to po prostu pudła. */
  const thrown = t => (t.darts && t.darts.length ? t.darts.map(short).join(' ') : t.pts ? String(t.pts) : '–');

  /* 501, 301, 701: schodzimy dokładnie do zera, a ostatnia rzutka musi być podwójna. */
  const x01 = from => ({
    title: String(from), shelf: '301 · 501 · 701', group: '501', kind: String(from), sums: true, line: 'Schodzisz do zera, na koniec double',
    rules: [`Zaczynasz z ${from} i odejmujesz to, co wpadnie trzema rzutkami.`, 'Zero musi wyjść co do punktu, a ostatnia rzutka w double, czyli w wąski pierścień na brzegu. Zostało 10? Celuj w double 5. Czerwony środek też się liczy.', 'Za dużo, zostaje 1 albo zero bez double? To fura: kolejka przepada.'],
    start: () => ({ left: from }),
    step(st, p, t, e) {
      const me = st.seats[p];
      e.before = e.after = me.left;
      let rest = me.left, won = false;
      if (t.bust) rest = -1;
      else if (!t.darts) { rest -= t.pts; won = rest === 0 && t.dbl === true; }
      else for (const d of t.darts) {
        rest -= value(d);
        if (rest === 0) won = t.dbl === undefined ? double(d) === true : t.dbl;
        if (rest < 2) break;
      }
      if (!won && rest < 2) Object.assign(e, { bust: true, why: t.bust ? '' : rest === 1 ? 'one' : rest === 0 ? 'single' : 'over' });
      else e.after = me.left = rest;
      if (won) st.win = p;
    },
    /* Zejście do zera, a nikt nie powiedział „podwójna”: tylko grający wie, jaka była ostatnia. „Dziesięć” to zwykła 10 albo podwójna 5, za to nieparzysta podwójna być nie może. */
    ask(st, p, t) {
      const left = st.seats[p].left;
      if (t.bust || t.dbl !== undefined || t.pts !== left || !way(left).length) return null;
      const last = t.darts && t.darts.filter(value).pop();
      return last && (double(last) || last.v % 2 && double(last) === false || last.m === 3) ? null : { text: 'Ostatnia w double?', note: left === 50 ? 'Czerwony środek to też double' : 'Zero liczy się tylko z double na koniec', say: left === 50 ? 'Dabel, środek czy fura?' : 'Dabel czy fura?', yes: 'Double', no: 'Fura' };
    },
    chip: (st, p) => ({ n: st.seats[p].left }),
    view(st, p, darts = []) {
      const rest = Math.max(0, st.seats[p].left - sum(darts)), aims = way(rest, 3 - darts.length);
      return { big: rest, aims, text: aims.length ? `Kończ: ${list(aims.map(d => named(d)), ', ')}` : '' };
    },
    call(st, p) {
      const { left } = st.seats[p], aims = way(left);
      return !aims.length ? '' : left > 60 ? `zostało ${left}` : `zostało ${left}: ${list(aims.map(d => named(d, true)))}`;
    },
    news(e) {
      if (e.bust) return { big: 'Fura', hint: `Zostaje ${e.before}`, how: { one: 'Nie może zostać 1', single: 'Ostatnia musi być w double', over: 'Za dużo' }[e.why] || '', say: { one: 'Fura, został jeden.', single: 'Fura, bez dabla.', over: 'Fura, za dużo.' }[e.why] || 'Fura.' };
      return { from: e.before, to: e.after, hint: e.pts ? `−${e.pts}` : 'Pudło', say: e.pts ? `${e.pts}${e.pts === 180 ? '!' : '.'}` : 'Pudło.' };
    },
    cell: e => (e.bust ? { main: 'Fura', sub: `zostaje ${e.before}`, bad: true } : { main: String(e.pts), sub: e.after ? `zostaje ${e.after}` : 'koniec!' }),
  });

  /* Cricket: 20–15 i środek. Trzy trafienia zamykają pole, następne dają punkty, dopóki ktoś inny go nie zamknął. */
  const FIELDS = [20, 19, 18, 17, 16, 15, 25];
  const shut = e => (e.shut.join() === '25' ? 'Zamknięty' : 'Zamknięte');
  const cricket = (cut, bare) => ({
    title: 'Cricket', loud: 'Kriket', group: 'cricket', kind: cut ? 'Cut throat' : bare ? 'Bez punktów' : 'Zwykły', cut, min: cut ? 3 : 1, table: true, spots: 25, line: 'Zamknij 20–15 i środek, zanim zrobią to inni',
    rules: ['Trafiaj w 20, 19, 18, 17, 16, 15 i środek. Trzy trafienia zamykają pole. Double i czerwony środek to 2 trafienia, triple to 3.',
      ...(cut ? ['Trafiasz dalej w swoje zamknięte pole? Punkty dostają wszyscy, którzy go nie zamknęli.', 'Wygrywasz, gdy masz zamknięte wszystko i najmniej punktów.']
        : bare ? ['Wygrywa, kto pierwszy zamknie wszystko. Punktów nie ma, double na koniec nie trzeba.']
        : ['Trafiasz dalej w swoje zamknięte pole? Zbierasz punkty, dopóki nie zamkną go wszyscy.', 'Wygrywasz, gdy masz zamknięte wszystko i nikt nie ma więcej punktów. Double na koniec nie trzeba.'])],
    /* W osiem osób bez limitu gra ciągnie się godzinami, dlatego automaty grają wtedy 15 rund. Kto dosiada się jako piąty, dostaje tych 15 od nowa. */
    limit: n => (n > 4 ? 15 : 0), limited: `Od 5 osób gracie najwyżej 15 rund. Potem wygrywa ${bare ? 'najwięcej trafień' : cut ? 'najmniej punktów' : 'najwięcej punktów'}.`,
    rank: s => (cut ? -1000 : bare ? 0 : 1000) * s.pts + FIELDS.reduce((k, v) => k + s.marks[v], 0),
    start: () => ({ pts: 0, full: 0, marks: Object.fromEntries(FIELDS.map(v => [v, 0])) }),
    /* W Cut Throat wygrać można też w cudzej kolejce, bo punkty dostają inni. Przy remisie pierwszeństwo ma ten, kto pierwszy zamknął wszystko. */
    best: st => alive(st).filter(q => st.seats[q].full && others(st, q).every(o => (cut ? st.seats[q].pts <= o.pts : st.seats[q].pts >= o.pts)))
      .sort((a, b) => st.seats[a].full - st.seats[b].full)[0],
    step(st, p, t, e) {
      const me = st.seats[p], rest = others(st, p), field = v => (v === 50 ? 25 : v);
      Object.assign(e, { hits: [], gain: 0, shut: [], before: me.pts });
      for (const d of t.darts || []) {
        const f = oneOf(d, x => FIELDS.includes(field(x.v)));
        if (f) {
          const v = field(f.v), k = f.v === 50 ? 2 : f.m, same = e.hits.find(h => h.v === v), was = me.marks[v];
          if (same) same.k += k; else e.hits.push({ v, k });
          me.marks[v] = Math.min(3, was + k);
          if (was < 3 && me.marks[v] === 3) e.shut.push(v);
          const more = was + k - me.marks[v], open = rest.filter(q => q.marks[v] < 3);
          if (more && open.length && !bare) {
            e.gain += more * v;
            if (cut) open.forEach(q => { q.pts += more * v; }); else me.pts += more * v;
          }
          if (!me.full && FIELDS.every(x => me.marks[x] === 3)) me.full = ++st.fulls;
        }
        const w = this.best(st);
        if (w !== undefined) { st.win = w; break; }
      }
      e.after = me.pts;
    },
    /* Samo „pięćdziesiąt siedem” to potrójna 19, a „trzydzieści osiem” podwójna 19. Więcej niż jednej rzutki z sumy nie da się odgadnąć. */
    take(st, p, r) {
      if (r.darts || !r.pts) return r.darts || [];
      return (r.pts === 25 ? null : split(r, d => FIELDS.includes(d.v))) || (r.pts % 25 === 0 && r.pts <= 50 || r.pts <= 20 ? [{ m: 1, v: r.pts }] : null);
    },
    how: 'Tu sama suma nie wystarczy. Mów po kolei, np. „20, potrójna 19, pudło”',
    chip: (st, p) => ({ n: bare ? FIELDS.filter(v => st.seats[p].marks[v] === 3).length : st.seats[p].pts }),
    view: (st, p) => ({ pts: bare ? undefined : st.seats[p].pts, tag: !st.limit ? '' : st.round > st.limit ? 'Dogrywka' : `${st.round} z ${st.limit}`, aims: FIELDS.filter(v => st.seats[p].marks[v] < 3).slice(0, 3).map(v => (v === 25 ? { m: 1, v } : { m: 3, v })), text: 'Mów po kolei, np. „20, potrójna 19”' }),
    call: () => '',
    news(e) {
      const hit = e.hits.map(h => (h.k > 1 ? `${h.k}×` : '') + (h.v === 25 ? '●' : h.v)).join(' ');
      return { from: e.before, to: e.after, hint: hit || 'Pudło', how: [e.shut.length ? `${shut(e)}: ${e.shut.map(v => (v === 25 ? 'środek' : v)).join(', ')}` : '', e.gain ? (cut ? `Reszta dostaje ${e.gain}` : `+${e.gain}`) : ''].filter(Boolean).join(' · '),
        say: !hit ? 'Pudło.' : `${list(e.darts.map(d => oneOf(d, x => FIELDS.includes(x.v) || x.v === 50)).filter(Boolean).map(d => named(d, true)))}.${e.shut.length ? ` ${shut(e)} ${list(e.shut.map(v => (v === 25 ? 'środek' : v)))}.` : ''}${e.gain ? ` ${e.gain} ${plural(e.gain, 'punkt', 'punkty', 'punktów')}${cut ? ' dla reszty' : ''}.` : ''}` };
    },
    cell: e => ({ main: thrown(e), sub: e.gain ? `+${e.gain}` : '', small: true }),
  });

  /* Killer: każdy ma swój numer. Najpierw trzeba w niego trafić, żeby zostać killerem, a potem zabiera się życia innym.
     Klasycznie liczą się same podwójne, ale amatorom gra ciągnie się wtedy ponad godzinę. W pubach liczy się cały numer: podwójna za dwa, potrójna za trzy. */
  const preyOf = (st, p) => st.seats.filter((_, i) => i !== p && playing(st, i)).map(q => q.num);
  const killer = pure => ({
    title: 'Killer', loud: 'Kiler', group: 'killer', kind: pure ? 'Tylko double' : 'Cały numer', pure, min: 2, lives: 3, spots: true, line: 'Zdobądź broń i wybij resztę',
    rules: ['Każdy dostaje swój numer i 3 życia.', ...(pure ? ['Traf double swojego numeru, a zostaniesz killerem.', 'Killer trafia w double innych i zabiera im po życiu. Trafisz we własny? Tracisz swoje.']
      : ['Traf swój numer 3 razy, a zostaniesz killerem. Double to 2 trafienia, triple 3.', 'Killer trafia w numery innych i zabiera im życia, licząc tak samo. Trafisz we własny? Tracisz swoje.']), 'Wygrywa, kto przeżyje.'],
    start: (g, p) => ({ lives: 3, killer: false, got: 0, num: g.nums[p] }),
    step(st, p, t, e) {
      const me = st.seats[p];
      Object.assign(e, { took: [], out: [], num: me.num, was: me.got });
      for (const d of t.darts || []) {
        const f = oneOf(d, x => (!pure || x.m === 2) && st.seats.some(q => q.num === x.v)), who = f ? st.seats.findIndex(q => q.num === f.v) : -1;
        if (who < 0 || !playing(st, who)) continue;
        if (who === p && !me.killer) {
          me.got = pure ? 3 : Math.min(3, me.got + f.m);
          if (me.got === 3) me.killer = e.became = true;
        } else if (me.killer) {
          for (let k = pure ? 1 : f.m; k && st.seats[who].lives; k--) { st.seats[who].lives--; e.took.push(who); }
          if (!st.seats[who].lives) e.out.push(who);
          if (who === p && !me.lives) break;
        }
        if (alive(st).length === 1) break;
      }
      e.got = me.got;
      if (alive(st).length === 1) st.win = alive(st)[0];
      e.weapon = me.killer;
    },
    take(st, p, r) {
      if (r.darts || !r.pts) return r.darts || [];
      return split(r, x => st.seats.some(q => q.num === x.v)) || (fields(r.pts).length ? [fields(r.pts)[0]] : null);
    },
    /* Samo „siedem” to pewnie podwójna siódemka, bo zwykłe pola tu nic nie dają. Lepiej jednak spytać. */
    ask(st, p, t) {
      const hit = pure && t.darts ? t.darts.filter(d => d.v) : [], d = hit.length === 1 && hit[0], who = d ? st.seats.findIndex(q => q.num === d.v) : -1;
      return d && d.m === 1 && t.dbl === undefined && who >= 0 && playing(st, who) && (who === p || st.seats[p].killer)
        ? { text: `${d.v} w double?`, note: 'Liczy się tylko zewnętrzny pierścień', say: 'Dabel czy pudło?', yes: 'Double', no: 'Pudło' } : null;
    },
    how: pure ? 'Mów, np. „podwójna siódemka” albo „pudło”' : 'Mów, które pola wpadły, np. „siedem, potrójna trójka”',
    chip: (st, p) => ({ lives: st.seats[p].lives, of: 3, num: st.seats[p].num, on: st.seats[p].killer }),
    view(st, p) {
      const me = st.seats[p], left = 3 - me.got, nums = preyOf(st, p), m = pure ? 2 : 1;
      return { big: !me.killer ? me.num : nums.length < 4 ? nums.join(' ') : 'Killer', tag: me.killer ? `Omijaj ${me.num}` : '', lives: me.lives, of: 3, aims: (me.killer ? nums : [me.num]).map(v => ({ m, v })),
        text: me.killer ? `Bij w ${pure ? 'double: ' : ''}${nums.join(', ')}` : pure ? `Traf double ${me.num}, a zostaniesz killerem` : `Traf ${me.num} jeszcze ${left} ${plural(left, 'raz', 'razy', 'razy')}, a zostaniesz killerem` };
    },
    call(st, p) {
      const nums = preyOf(st, p);
      return !st.seats[p].killer ? `${pure ? 'dabel ' : 'numer '}${st.seats[p].num}` : nums.length < 4 ? `bije w ${pure ? (nums.length > 1 ? 'dable ' : 'dabel ') : ''}${list(nums)}` : 'killer';
    },
    news(e, name) {
      const hurt = [...new Set(e.took)].map(q => ({ q, k: e.took.filter(x => x === q).length, out: e.out.includes(q) }));
      const more = e.got > e.was && !e.became, left = 3 - e.got;
      return { past: e.became && !hurt.length ? 'od teraz killer' : '', hint: hurt.length ? hurt.map(h => `${h.q === e.p ? 'Swój' : name(h.q)} −${h.k}`.replace(/ /g, '\u00a0')).join(' ') : e.became ? 'Killer!' : more ? `Trafione, jeszcze ${left}` : 'Pudło',
        how: e.out.length ? `Odpada: ${e.out.map(name).join(', ')}` : hurt.length ? hurt.map(h => `${name(h.q)}: jeszcze ${hearts(e.st.seats[h.q].lives)}`).join(', ') : e.became ? `Teraz bij w ${pure ? 'double' : 'numery'} innych` : '',
        say: [e.became ? `${name(e.p)} zostaje killerem.` : more ? `Trafione, jeszcze ${left === 1 ? 'raz' : 'dwa razy'}.` : '', ...hurt.map(h => (h.out ? `${name(h.q)} odpada.` : `${name(h.q)} traci ${h.k > 1 ? hearts(h.k) : 'życie'}.`))].filter(Boolean).join(' ') || 'Pudło.' };
    },
    cell: (e, name) => ({ main: thrown(e), sub: e.took.length ? [...new Set(e.took)].map(q => `${name(q)} −${e.took.filter(x => x === q).length}`).join(' ') : e.became ? 'killer!' : e.got > e.was ? `${e.got} z 3` : '', small: true }),
    aim: (st, p) => (st.seats[p].killer ? 0 : st.seats[p].num),
  });

  /* Zegar: 1, 2, 3 … 20 i środek, po kolei. */
  const clock = {
    title: 'Zegar', aka: 'Around the Clock', spots: true, line: 'Po kolei: 1, 2, 3… aż do środka',
    rules: ['Trafiaj po kolei w 1, 2, 3 i tak aż do 20, a na koniec w środek, zielony albo czerwony.', 'Trafione? Od razu celujesz w następne pole. Double i triple liczą się jak zwykłe trafienie.', 'Wygrywa, kto pierwszy trafi w środek.'],
    start: () => ({ at: 1 }),
    step(st, p, t, e) {
      const me = st.seats[p];
      Object.assign(e, { before: me.at, hit: [] });
      for (const d of t.darts || []) {
        if (!oneOf(d, x => (me.at === 21 ? x.v === 25 || x.v === 50 : x.v === me.at))) continue;
        e.hit.push(me.at);
        if (++me.at > 21) { st.win = p; break; }
      }
      e.after = me.at;
    },
    /* Liczba to zawsze trafione pole, a nie to, dokąd ktoś doszedł: „siedem” nie może znaczyć raz jednego, raz drugiego. */
    take: (st, p, r) => r.darts || (!r.pts ? [] : split(r, d => (st.seats[p].at > 20 ? d.v > 20 : d.v === st.seats[p].at)) || (fields(r.pts).length ? [fields(r.pts)[0]] : null)),
    how: 'Mów, które pola wpadły, np. „siedem, osiem”',
    chip: (st, p) => ({ n: st.seats[p].at > 20 ? '●' : st.seats[p].at }),
    view: (st, p) => { const at = Math.min(21, st.seats[p].at); return { big: at > 20 ? '●' : at, aims: at > 20 ? [S(25), S(50)] : [S(at)], text: at > 20 ? 'Traf w środek i koniec' : `Traf w ${at}` }; },
    call: (st, p) => (st.seats[p].at > 20 ? 'środek i koniec' : `cel ${st.seats[p].at}`),
    news: e => ({ hint: e.hit.length ? `Trafione: ${e.hit.map(v => (v > 20 ? '●' : v)).join(' ')}` : 'Pudło', say: e.hit.length ? `${list(e.hit.map(v => (v > 20 ? 'środek' : v)))}.` : 'Pudło.' }),
    cell: e => ({ main: e.hit.length ? e.hit.map(v => (v > 20 ? '●' : v)).join(' ') : '–', sub: e.after > 21 ? 'koniec!' : `teraz ${e.after > 20 ? 'środek' : e.after}` }),
    aim: (st, p) => (st.seats[p].at > 20 ? 50 : st.seats[p].at),
  };

  /* Shanghai: w każdej rundzie liczy się tylko jej numer. Pojedyncza, podwójna i potrójna w jednej kolejce wygrywają od razu. */
  const lap = st => Math.min(st.round, 7);                                    // w dogrywce dalej siódemki
  const astray = e => !!e.darts && e.darts.some(d => d.v);                    // trafione, ale nie tam, gdzie trzeba
  const shanghai = {
    title: 'Shanghai', rounds: 7, spots: true, line: 'Siedem rund, w każdej liczy się jeden numer',
    rules: ['Siedem rund. W pierwszej liczą się tylko jedynki, w drugiej dwójki i tak do siódemek.', 'Zwykła, double i triple w jednej kolejce to Shanghai: wygrywasz od razu.', 'Bez Shanghaja wygrywa, kto ma najwięcej punktów.'],
    start: () => ({ pts: 0 }),
    step(st, p, t, e) {
      const me = st.seats[p], v = lap(st), hit = (t.darts || []).map(d => oneOf(d, x => x.v === v)).filter(Boolean);
      Object.assign(e, { before: me.pts, goal: v, gain: t.darts ? sum(hit) : t.pts });
      e.after = me.pts += e.gain;
      if ([1, 2, 3].every(m => hit.some(d => d.m === m)) || t.dbl === true && t.pts === 6 * v) { e.shanghai = true; st.win = p; }
    },
    /* „Osiem” w rundzie dwójek to punkty, na przykład potrójna i zwykła. „Siedemnaście” w rundzie trójek to pole obok, więc pudło. */
    take(st, p, r) {
      const v = lap(st), n = r.pts;
      return r.darts || (n % v === 0 && n <= 9 * v ? 'sum' : r.pair || (n <= 20 ? [S(n)] : null));
    },
    fits: v => [1, 2, 3].map(m => ({ m, v })),
    /* Sześć razy numer rundy to dwie potrójne albo właśnie Shanghai. */
    ask: (st, p, t) => (!t.darts && t.dbl === undefined && t.pts === 6 * lap(st) ? { plain: true, text: 'To był Shanghai?', note: 'Zwykła, double i triple w jednej kolejce', say: 'Szanghaj? Jest czy nie?', yes: 'Jest!', no: 'Nie' } : null),
    loud: 'Szanghaj', how: st => `W tej rundzie liczą się tylko ${many(lap(st))}`,
    chip: (st, p) => ({ n: st.seats[p].pts }),
    view: (st, p, darts = []) => { const v = lap(st); return { big: v, tag: st.round > 7 ? 'Dogrywka' : `${st.round} z 7`, aims: [1, 2, 3].map(m => ({ m, v })), pts: st.seats[p].pts + sum(darts.filter(d => d.v === v)), text: `Liczą się tylko ${many(v)}` }; },
    call: st => `cel ${lap(st)}`,
    news: e => ({ past: e.shanghai ? 'Shanghai!' : '', big: e.shanghai ? 'Shanghai' : undefined, hint: e.shanghai ? 'W jednej kolejce!' : e.gain ? `+${e.gain}` : 'Pudło', how: e.shanghai ? '' : e.gain ? `Razem ${e.after}` : astray(e) ? `Liczą się tylko ${many(e.goal)}` : '', say: e.shanghai ? 'Szanghaj!' : e.gain ? `${e.gain}.` : 'Pudło.' }),
    cell: e => ({ main: e.gain ? `+${e.gain}` : '–', sub: e.shanghai ? 'Shanghai!' : `razem ${e.after}` }),
    aim: st => lap(st),
  };

  /* Połówka: każda runda ma swój cel. Kto nie trafi ani razu, traci połowę punktów. D: dowolna podwójna, T: dowolna potrójna. */
  const HALVE = [15, 16, 'D', 17, 18, 'T', 19, 20, 25];
  const goalName = (g, loud) => (g === 'D' ? `dowolny ${loud ? 'dabel' : 'double'}` : g === 'T' ? `dowolny ${loud ? 'tripel' : 'triple'}` : g === 25 ? 'środek' : String(g));
  const halve = {
    title: 'Połówka', aka: 'Halve-It', rounds: HALVE.length, spots: true, line: 'Trafiasz w cel albo tracisz połowę punktów',
    goal: st => HALVE[st.round - 1] || 25,
    counts: (goal, d) => (goal === 'D' ? isDouble(d) : goal === 'T' ? d.m === 3 : goal === 25 ? d.v === 25 || d.v === 50 : d.v === goal),
    rules: ['Zaczynasz z 40 punktami. W każdej rundzie wszyscy celują w to samo: 15, 16, dowolny double, 17, 18, dowolny triple, 19, 20 i środek.', 'Trafienia w cel dodają punkty.', 'Same pudła? Tracisz połowę tego, co masz. Po 9 rundach wygrywa najwięcej punktów.'],
    start: () => ({ pts: 40 }),
    step(st, p, t, e) {
      const me = st.seats[p], goal = halve.goal(st);
      Object.assign(e, { goal, before: me.pts, gain: t.darts ? sum(t.darts.map(d => oneOf(d, x => halve.counts(goal, x))).filter(Boolean)) : t.dbl === false ? 0 : t.pts });
      if (e.gain) me.pts += e.gain; else { me.pts = Math.ceil(me.pts / 2); e.halved = true; }
      e.after = me.pts;
    },
    take(st, p, r) {
      const goal = halve.goal(st), n = r.pts;
      if (!r.darts && n && n <= 20 && n % (goal === 'D' ? 2 : goal === 'T' ? 3 : goal)) return [S(n)];        // „dziesięć” w rundzie piętnastek to pudło, a „siedem” na dowolny double: w pierścień czy obok? O to telefon pyta
      return r.darts || (!n || (goal === 'D' ? n % 2 === 0 && n <= 150 : goal === 'T' ? n % 3 === 0 : goal === 25 ? n % 25 === 0 && n <= 150 : n % goal === 0 && n <= 9 * goal) ? 'sum' : r.pair || null);
    },
    fits: goal => (goal === 25 ? [{ m: 1, v: 25 }, { m: 1, v: 50 }] : goal === 'D' ? [...L.ORDER.map(D), { m: 1, v: 50 }] : goal === 'T' ? L.ORDER.map(v => ({ m: 3, v })) : [1, 2, 3].map(m => ({ m, v: goal }))),
    /* „Siódemka” w rundzie na dowolny double: czy wpadła w pierścień, wie tylko ten, kto rzucał. Bez pytania straciłby połowę.
       A „dwadzieścia” to może podwójna dziesiątka, ale może i zwykła dwudziestka. */
    ask(st, p, t) {
      const goal = halve.goal(st), m = { D: 2, T: 3 }[goal], hit = m && t.darts ? t.darts.filter(d => d.v) : [], word = m === 2 ? 'double' : 'triple', all = m && !t.darts && t.pts;
      if (!all && !hit.length || t.dbl !== undefined || hit.some(d => d.m !== 1 || d.v > 20 || d.or)) return null;
      return { m, text: all ? `${all} ${plural(all, 'punkt', 'punkty', 'punktów')} z ${m === 2 ? 'doubli' : 'tripli'}?` : hit.length > 1 ? `Wszystkie w ${word}?` : `${hit[0].v} w ${word}?`, note: `W tej rundzie liczy się tylko wąski pierścień ${m === 2 ? 'na brzegu' : 'w środku'}`, say: m === 2 ? 'Dabel czy pudło?' : 'Tripel czy pudło?', yes: m === 2 ? 'Double' : 'Triple', no: 'Pudło' };
    },
    how: st => `W tej rundzie liczy się tylko ${goalName(halve.goal(st))}`,
    chip: (st, p) => ({ n: st.seats[p].pts }),
    view(st, p, darts = []) {
      const goal = halve.goal(st), m = goal === 'D' ? 2 : goal === 'T' ? 3 : 0;
      return { big: goal === 25 ? '●' : goal === 'D' ? 'Double' : goal === 'T' ? 'Triple' : goal, tag: st.round > HALVE.length ? 'Dogrywka' : `${st.round} z ${HALVE.length}`, pts: st.seats[p].pts + sum(darts.filter(d => halve.counts(goal, d))),
        aims: m ? halve.fits(goal) : goal === 25 ? [{ m: 1, v: 25 }, { m: 1, v: 50 }] : [1, 2, 3].map(k => ({ m: k, v: goal })), text: `Traf w ${goalName(goal)} albo tracisz połowę` };
    },
    call: st => `cel ${goalName(halve.goal(st), true)}`,
    news: e => ({ big: e.gain ? undefined : 'Połowa', hint: e.gain ? `+${e.gain}` : `Zostaje ${e.after}`, how: e.gain ? `Razem ${e.after}` : `Było ${e.before}`, say: e.gain ? `${e.gain}.` : `Połowa. Zostaje ${e.after}.` }),
    cell: e => (e.gain ? { main: `+${e.gain}`, sub: `razem ${e.after}` } : { main: `−${e.before - e.after}`, sub: `razem ${e.after}`, bad: true }),
    aim: st => (typeof halve.goal(st) === 'number' ? halve.goal(st) : 0),
    row: r => (HALVE[r - 1] === 25 ? '●' : HALVE[r - 1] || '●'),
  };

  /* Przebij: trzeba rzucić co najmniej tyle, ile osoba przed tobą. Inaczej tracisz życie. */
  const beat = {
    title: 'Przebij', aka: 'Knockout', min: 2, sums: true, whole: true, lives: 3, line: 'Rzuć tyle co osoba przed tobą albo więcej',
    rules: ['Rzuć trzema rzutkami co najmniej tyle, ile osoba przed tobą.', 'Mniej? Tracisz jedno z 3 żyć.', 'Wygrywa, kto zostanie na końcu.'],
    start: () => ({ lives: 3 }),
    step(st, p, t, e) {
      const me = st.seats[p];
      e.bar = st.bar;
      if (st.bar !== undefined && t.pts < st.bar) { me.lives--; e.lost = true; }
      e.lives = me.lives;
      st.bar = t.pts;
      if (alive(st).length === 1) st.win = alive(st)[0];
    },
    chip: (st, p) => ({ lives: st.seats[p].lives, of: 3 }),
    view: (st, p, darts = []) => ({ big: darts.length ? sum(darts) : st.bar === undefined ? '?' : st.bar, lives: st.seats[p].lives, of: 3, aims: [], text: st.bar === undefined ? 'Rzuć, ile się da' : `Trzeba mieć co najmniej ${st.bar}` }),
    call: st => (st.bar === undefined ? '' : `co najmniej ${st.bar}`),
    news: (e, name) => ({ big: e.pts, hint: !e.lost ? (e.bar === undefined ? 'Dobry początek' : 'Przebite') : e.lives ? 'Traci życie' : 'Odpada', how: e.bar === undefined ? '' : `Trzeba było co najmniej ${e.bar}`, say: `${e.pts}. ${!e.lost ? '' : e.lives ? `${name(e.p)} traci życie.` : `${name(e.p)} odpada.`}`.trim() }),
    cell: e => ({ main: String(e.pts), sub: e.lost ? (e.lives ? '−1 życie' : 'odpada') : '', bad: e.lost }),
  };

  /* Punkty: kto w ośmiu rundach nazbiera najwięcej. */
  const points = {
    title: 'Na punkty', aka: 'High Score', rounds: 8, sums: true, line: 'Osiem rund, wygrywa najwięcej punktów',
    rules: ['Osiem rund po trzy rzutki. Wszystko, co wpadnie, dodaje się do wyniku.', 'Wygrywa, kto ma najwięcej. Przy remisie jest dogrywka.'],
    start: () => ({ pts: 0 }),
    step(st, p, t, e) { e.before = st.seats[p].pts; e.gain = t.pts; e.after = st.seats[p].pts += t.pts; },
    chip: (st, p) => ({ n: st.seats[p].pts }),
    view: (st, p, darts = []) => ({ big: st.seats[p].pts + sum(darts), tag: st.round > 8 ? 'Dogrywka' : `${st.round} z 8`, aims: [], text: '' }),
    call: st => (st.round === 8 ? 'ostatnia runda' : ''),
    news: e => ({ from: e.before, to: e.after, hint: e.gain ? `+${e.gain}` : 'Pudło', say: e.gain ? `${e.gain}${e.gain === 180 ? '!' : '.'}` : 'Pudło.' }),
    cell: e => ({ main: String(e.pts), sub: `razem ${e.after}` }),
  };

  /* Eliminator: od zera do równych 301, a kto ma tyle samo co ktoś inny, zrzuca go do zera. Gdy rzutki padły po kolei, sprawdza się po każdej. */
  const TOP = 301;
  const gotcha = {
    title: 'Eliminator', aka: 'Gotcha', min: 2, sums: true, line: 'Dobij do 301 i zrzucaj innych do zera',
    rules: ['Zaczynasz od zera i zbierasz punkty do równych 301.', 'Masz dokładnie tyle co ktoś inny? Ta osoba spada do zera. Działa też w połowie kolejki, więc mów rzutki po kolei.', 'Więcej niż 301 to fura: kolejka przepada. Double na koniec nie trzeba.'],
    start: () => ({ pts: 0 }),
    step(st, p, t, e) {
      const me = st.seats[p];
      Object.assign(e, { before: me.pts, down: [] });
      const was = st.seats.map(q => q.pts);
      let sumNow = me.pts;
      for (const add of t.bust ? [TOP + 1] : t.darts && t.darts.length ? t.darts.map(value) : [t.pts]) {
        if (sumNow + add > TOP) { e.bust = true; break; }
        sumNow += add;
        if (add) st.seats.forEach((q, i) => { if (i !== p && playing(st, i) && q.pts && q.pts === sumNow) { q.pts = 0; e.down.push(i); } });
        if (sumNow === TOP) { st.win = p; break; }
      }
      if (e.bust) { e.down.forEach(i => { st.seats[i].pts = was[i]; }); e.down = []; }      // kolejka przepada razem z tym, kogo zrzuciła
      e.after = me.pts = e.bust ? e.before : sumNow;
    },
    chip: (st, p) => ({ n: st.seats[p].pts }),
    view(st, p, darts = []) {
      const pts = Math.min(TOP, st.seats[p].pts + sum(darts)), prey = st.seats.map((q, i) => ({ i, by: q.pts - pts })).filter(q => q.i !== p && playing(st, q.i) && q.by > 0 && q.by <= 180).sort((a, b) => a.by - b.by)[0];
      return { big: pts, aims: prey && fields(prey.by).length ? [fields(prey.by)[0]] : [], prey: prey ? prey.i : -1, by: prey ? prey.by : 0, text: `Brakuje ${TOP - pts}` };
    },
    call: (st, p) => (TOP - st.seats[p].pts <= 180 ? `brakuje ${TOP - st.seats[p].pts}` : ''),
    news: (e, name) => (e.bust ? { big: 'Fura', hint: `Zostaje ${e.before}`, how: 'Za dużo', say: 'Fura, za dużo.' }
      : { from: e.before, to: e.after, hint: e.pts ? `+${e.pts}` : 'Pudło', how: e.down.length ? `Do zera: ${e.down.map(name).join(', ')}` : '', say: `${e.pts || 'Pudło'}.${e.down.length ? ` ${e.down.map(name).join(', ')}: do zera!` : ''}` }),
    cell: (e, name) => (e.bust ? { main: 'Fura', sub: `razem ${e.before}`, bad: true } : { main: String(e.pts), sub: e.down.length ? `${e.down.map(name).join(', ')} → 0` : `razem ${e.after}` }),
  };

  const GAMES = { 501: x01(501), 301: x01(301), 701: x01(701), cricket: cricket(false), cutthroat: cricket(true), cricket0: cricket(false, true), killer: killer(false), killerdouble: killer(true), zegar: clock, shanghai, polowka: halve, eliminator: gotcha, przebij: beat, punkty: points };
  /* Lista gier od najpopularniejszej. Kto ma kilka odmian, wybiera je na plakacie gry. */
  const SHELF = ['501', 'cricket', 'zegar', 'shanghai', 'killer', 'polowka', 'eliminator', 'przebij', 'punkty'];
  const KINDS = { 501: ['301', '501', '701'], cricket: ['cricket', 'cutthroat', 'cricket0'], killer: ['killer', 'killerdouble'] };

  /* ---------- Przebieg ---------- */

  /* Numery do Killera: losowe i różne, a dopóki się da, nie obok siebie na tarczy, żeby nie trafiać w sąsiada. */
  function draw(n, rnd = Math.random, taken = []) {
    const out = taken.slice(), near = (a, b) => { const k = Math.abs(L.ORDER.indexOf(a) - L.ORDER.indexOf(b)); return Math.min(k, 20 - k) < 2; };
    while (out.length < n) {
      const free = L.ORDER.filter(v => !out.includes(v)), far = free.filter(v => !out.some(o => near(o, v))), from = far.length ? far : free;
      out.push(from[Math.floor(rnd() * from.length)]);
    }
    return out;
  }
  function newGame(kind, n, first = 0, rnd = Math.random) {
    const g = { kind: String(kind), n, first: first % n, turns: [], darts: [], late: {}, gone: {} };
    if (GAMES[g.kind].group === 'killer') g.nums = draw(n, rnd);
    return g;
  }
  /* Ktoś dochodzi w trakcie: siada na końcu i dostaje tyle, co ostatni. Ktoś odpada: jego rzuty zostają w historii, ale nikt na niego nie czeka. */
  function join(g, rnd = Math.random) {
    if (g.nums) g.nums = draw(g.n + 1, rnd, g.nums);
    if (g.turns.length) g.late[g.n] = g.turns.length;
    return g.n++;
  }
  function leave(g, p) {
    if (who(g) === p) g.darts = [];
    g.gone[p] = g.turns.length;
  }

  /* Kto dosiadł się na końcu i jeszcze nie rzucał, może zniknąć bez śladu, jakby go nie było. */
  function unjoin(g, p) {
    if (p !== g.n - 1 || p === g.first || g.turns.length && !(p in g.late) || g.turns.some(t => t.p === p)) return false;
    if (who(g) === p) g.darts = [];
    delete g.late[p];
    delete g.gone[p];
    if (g.nums) g.nums = g.nums.slice(0, -1);
    g.n--;
    return true;
  }
  /* Od czego zaczyna ktoś, kto dosiadł się w trakcie. */
  function entry(g, p) {
    const s = run(g).seats[p], same = ', jak ostatnia osoba';
    if (s.num) return `ma numer ${s.num} i ${hearts(s.lives)}`;
    if (s.marks) return 'ma tyle, co ostatnia osoba';
    if (g.kind === 'eliminator') return 'zaczyna od zera';
    return (s.lives !== undefined ? `ma ${hearts(s.lives)}` : s.at !== undefined ? `celuje w ${s.at > 20 ? 'środek' : s.at}` : `ma na start ${s.left !== undefined ? s.left : s.pts}`) + same;
  }

  /* Cały stan gry z listy kolejek: { seats, on, log, up, round, win, extra }. up: kto rzuca, win: kto wygrał albo -1,
     extra: ile kolejek jest już po końcu gry, bo ktoś poprawił wcześniejszą. */
  function run(g) {
    const G = GAMES[g.kind], st = { seats: [], on: [], log: [], round: 1, limit: G.rounds || 0, up: g.first, win: -1, extra: 0, only: null, fulls: 0 }, late = g.late || {}, gone = g.gone || {};
    const enter = p => {
      const s = G.start(g, p), base = st.seats.filter((_, q) => q !== p && playing(st, q));
      if (st.log.length && base.length) {
        for (const k of ['left', 'pts', 'at', 'lives']) if (k in s) s[k] = Math[k === 'left' || G.cut ? 'max' : 'min'](...base.map(q => q[k]));
        if (s.marks) for (const v of FIELDS) s.marks[v] = Math.min(...base.map(q => q.marks[v]));
        if (G.title === 'Eliminator') s.pts = 0;                                     // równy wynik zrzucałby kogoś od razu
      }
      st.seats[p] = s;
      st.on[p] = true;
    };
    const can = p => playing(st, p) && (!st.only || st.only.includes(p));
    const next = p => {
      for (let k = 1; k <= g.n; k++) {
        const q = (p + k) % g.n;
        if (q === g.first) { st.round++; settle(); if (st.win >= 0) return; }
        if (can(q)) { st.up = q; return; }
      }
    };
    /* Po ostatniej rundzie wygrywa najwięcej punktów, a przy remisie rzucają jeszcze ci, którzy remisują. */
    const settle = () => {
      if (!st.limit || st.round <= st.limit) return;
      const rank = G.rank || (s => s.pts), all = alive(st).filter(p => !st.only || st.only.includes(p)), top = Math.max(...all.map(p => rank(st.seats[p]))), best = all.filter(p => rank(st.seats[p]) === top);
      if (best.length === 1) st.win = best[0]; else st.only = best;
    };
    const change = i => {
      let left = false;
      for (let p = 0; p < g.n; p++) { if (late[p] === i) enter(p); if (gone[p] === i) { st.on[p] = false; left = true; } }
      if (G.limit && !st.limit && G.limit(st.on.filter(Boolean).length)) st.limit = st.round - 1 + G.limit(st.on.filter(Boolean).length);
      if (st.win < 0 && G.lives && i && alive(st).length === 1) st.win = alive(st)[0];
      if (st.win < 0 && G.best && left && i) { const w = G.best(st); if (w !== undefined) st.win = w; }          // ostatnia osoba, która jeszcze przeszkadzała, wyszła
      if (st.win < 0 && left && st.only) {                                                                   // dogrywają ci, którzy zostali
        st.only = st.only.filter(p => playing(st, p));
        if (st.only.length === 1) st.win = st.only[0]; else if (!st.only.length) { st.only = null; settle(); }
      }
      if (st.win < 0 && !can(st.up)) next(st.up);
    };
    for (let p = 0; p < g.n; p++) { st.seats[p] = G.start(g, p); st.on[p] = late[p] === undefined; }
    change(0);
    const last = [];
    g.turns.forEach((t, i) => {
      if (st.win >= 0) { st.extra++; return; }
      if (last[t.p] === st.round) st.round++;                                     // poprawka przywróciła kogoś, kto odpadł, a dalej rzucali już bez tej osoby (tak samo w dogrywce)
      last[t.p] = st.round;
      const e = { i, p: t.p, round: st.round, pts: t.pts, darts: t.darts || null };
      if (playing(st, t.p)) G.step(st, t.p, t, e); else e.void = true;
      e.quick = st.win >= 0;                                                      // rozstrzygnęła sama rzutka, a nie koniec rundy
      st.log.push(e);
      if (st.win < 0) next(t.p);
      if (st.win >= 0) e.won = st.win;
      change(i + 1);
    });
    return st;
  }

  /* Co z tego, co ktoś powiedział, wychodzi w tej grze: { turn } do zapisania, { turn, ask } trzeba dopytać, { how } nie da się policzyć.
     `p`: czyja to kolejka, gdy to poprawka, bo między kolejkami mógł ktoś dojść. */
  function judge(g, r, dbl, p) {
    const G = GAMES[g.kind], st = run(g);
    if (p === undefined || !playing(st, p)) p = st.up;
    let t = { p, pts: r.pts, darts: r.darts || null };
    if (r.kind === 'bust') t = { p, pts: 0, darts: null, bust: true };
    else if (G.take) {
      const got = G.take(st, p, r);
      if (!got) return { how: typeof G.how === 'function' ? G.how(st) : G.how };
      if (got !== 'sum') t = { p, pts: sum(got), darts: got };
    }
    if (dbl !== undefined) {
      t.dbl = dbl;
      const d = t.darts && t.darts[t.darts.length - 1];
      if (dbl && G.group === '501' && d && d.m === 1 && d.v % 2 === 0 && d.v < 41) t.darts = [...t.darts.slice(0, -1), D(d.v / 2)];      // „dziesięć” okazało się podwójną 5
      const quiz = !d || G.group === '501' ? null : G.ask(st, p, Object.assign({}, t, { dbl: undefined }));
      if (dbl && quiz) { t.darts = t.darts.map(x => (x.v ? { m: quiz.m || 2, v: x.v } : x)); t.pts = sum(t.darts); }
    }
    if (t.darts && t.darts.length < 3) t.cut = true;
    const ask = G.ask && !t.bust && G.ask(st, p, t);
    return ask ? { turn: t, ask } : { turn: t };
  }
  /* Zapisuje kolejkę i oddaje jej wpis z dziennika razem ze stanem po niej. */
  function play(g, t) {
    g.turns.push(Object.assign({}, t, { p: t.p === undefined ? who(g) : t.p }));
    g.darts = [];
    const st = run(g);
    return Object.assign({}, st.log[st.log.length - 1], { st });
  }
  /* Czy tymi rzutkami coś się już skończyło, zanim padła trzecia: fura albo wygrana. */
  function ended(g, darts) {
    const { log } = run(Object.assign({}, g, { turns: [...g.turns, { p: who(g), pts: sum(darts), darts }] })), e = log[log.length - 1];
    return !!e && (!!e.bust || !!e.quick && !GAMES[g.kind].whole);
  }
  /* Jedna rzutka wskazana palcem. Zwraca kolejkę, jeśli ta rzutka ją kończy. */
  function addDart(g, d) {
    g.darts.push(d);
    return g.darts.length === 3 || ended(g, g.darts) ? play(g, { pts: sum(g.darts), darts: g.darts }) : null;
  }
  /* „Reszta pudło”: kolejka kończy się przed trzecią rzutką. */
  const endTurn = g => play(g, { pts: sum(g.darts), darts: g.darts, cut: true });

  /* Kto doszedł albo odpadł po kolejkach, których już nie ma, zrobił to teraz. */
  const clamp = g => { for (const all of [g.late, g.gone]) for (const p in all || {}) all[p] = Math.min(all[p], g.turns.length); return g; };
  /* Po zmianie w historii rzutki z trwającej kolejki zostają, o ile rzuca ta sama osoba i nic się nimi jeszcze nie skończyło. */
  function carry(from, to) {
    const { darts } = from, st = run(to);
    to.darts = darts.length && st.win < 0 && who(from) === st.up && !ended(to, darts) ? darts.slice() : [];
    return to;
  }
  /* Cofa ostatnią rzutkę albo ostatnią kolejkę. */
  function undo(g) {
    if (g.darts.length) { g.darts.pop(); return true; }
    const t = g.turns.pop();
    if (!t) return false;
    clamp(g);
    if (t.darts && who(g) === t.p) g.darts = t.cut ? t.darts.slice() : t.darts.slice(0, -1);      // kto w tym czasie odpadł, nie oddaje swoich rzutek następnej osobie
    while (g.darts.length && ended(g, g.darts)) g.darts.pop();                    // „dwadzieścia, podwójna dziesiątka” wygrało dwiema rzutkami: na tarczy zostaje dwudziestka
    return true;
  }
  const copy = g => Object.assign({}, g, { turns: g.turns.slice(), darts: g.darts.slice(), late: Object.assign({}, g.late), gone: Object.assign({}, g.gone) });
  /* Poprawka starej kolejki. Kto wtedy rzucał, to się nie zmienia. */
  const mendTurn = (g, i, t) => { const c = copy(g); c.darts = []; c.turns[i] = Object.assign({}, t, { p: g.turns[i].p }); return c; };
  /* Od kolejki `i` każdy wynik dostaje ta osoba, której kolej wtedy wypada. Kto doszedł albo odpadł później niż `i`, zrobił to o `by` kolejek dalej. */
  function shift(c, i, by) {
    const { turns } = c;
    for (const all of [c.late, c.gone]) for (const p in all) if (all[p] > i) all[p] += by;
    c.darts = [];
    c.turns = turns.slice(0, i);
    for (const t of turns.slice(i)) c.turns.push(Object.assign({}, t, { p: who(c) }));
    return clamp(c);
  }
  /* Kolejka, której nie było, bo telefon coś przesłyszał: następne wyniki przesuwają się o jedną osobę wcześniej. */
  function dropTurn(g, i) { const c = copy(g); c.turns.splice(i, 1); return shift(c, i, -1); }
  /* Kolejka, której telefon nie usłyszał: następne wyniki przesuwają się o jedną osobę dalej. */
  function addTurn(g, i, t) { const c = copy(g); c.turns.splice(i, 0, t); return shift(c, i, 1); }
  /* Stan sprzed tej kolejki: po nim widać, czy poprawka to double i w co wtedy celowano. */
  const before = (g, i) => Object.assign(copy(g), { turns: g.turns.slice(0, i), darts: [] });
  /* Kolejki po końcu gry nie mogły się wydarzyć. */
  const trim = g => { const { extra } = run(g), c = copy(g); if (extra) c.turns = c.turns.slice(0, -extra); return clamp(c); };

  const who = g => run(g).up, winner = g => run(g).win;

  const api = { GAMES, SHELF, KINDS, FIELDS, way, isDouble, double, named, short, list, plural, newGame, draw, join, unjoin, entry, leave, run, judge, play, addDart, endTurn, carry, undo, copy, mendTurn, dropTurn, addTurn, before, trim, who, winner };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Gry = api;
})(typeof self !== 'undefined' ? self : this);
