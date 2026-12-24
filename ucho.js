/* Słuch telefonu: osobny wątek z własnym silnikiem mowy (katalog silnik), więc głos nie wychodzi z telefonu i nie trzeba zasięgu.
   Dostaje dźwięk z mikrofonu po 0,1 s, oddaje zrozumiane wyniki. Słucha na trzy sposoby:
   „sam”      nikt telefonu nie dotykał: liczy się wynik powiedziany osobno i trzy rzutki po kolei, a rozmowy w pokoju nie,
   „pytanie”  ktoś pacnął i mówi do telefonu: liczy się wszystko, co da się zrozumieć,
   „imiona”   kto gra. */
'use strict';
importScripts('logika.js', 'silnik/vosk.js');
const L = self.Logika;
const post = (co, more) => self.postMessage(Object.assign({ co }, more));

/* ---------- Silnik: pobiera się raz i zostaje w telefonie ---------- */

const STORE = 'ile-silnik-1';                                                          // nowy silnik = nowy numer
const FILES = [['silnik/vosk.wasm', 2992690], ['silnik/model.bin', 6622614]];          // ile mają bajtów, do licznika pobierania
let M = null, model = null, names = [];

async function files() {
  const store = self.caches ? await caches.open(STORE).catch(() => null) : null, all = FILES.reduce((s, f) => s + f[1], 0);
  const got = FILES.map(() => 0);
  let said = -1;
  const out = await Promise.all(FILES.map(async ([url], i) => {
    const saved = store && await store.match(url);
    if (saved) { got[i] = FILES[i][1]; return new Uint8Array(await saved.arrayBuffer()); }
    const r = await fetch(url), parts = [];
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    for (const reader = r.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got[i] += value.length;
      const now = Math.min(99, Math.floor(100 * got.reduce((s, n) => s + n, 0) / all));
      if (now !== said) post('pobrane', { ile: said = now });
    }
    const whole = new Uint8Array(await new Blob(parts).arrayBuffer());
    if (store) await store.put(url, new Response(whole)).catch(() => {});                // brak miejsca: pobierze się następnym razem
    return whole;
  }));
  if (store) for (const k of await caches.keys()) if (k.startsWith('ile-silnik-') && k !== STORE) caches.delete(k);
  return out;
}
async function load() {
  const [wasm, pack] = await files();
  M = await LoadVosk({ wasmBinary: wasm, print() {}, printErr() {} });
  M.SetLogLevel(-1);
  M.FS.mkdir('/model');
  M.FS.writeFile('/model.tgz', pack);
  await new Promise((onsuccess, onerror) => { M.ArchiveHelper.implement({ onsuccess, onerror }).Extract('/model.tgz', '/model', true); });
  model = new M.Model('/model');
  names = M.FS.readFile('/model/imiona.txt', { encoding: 'utf8' }).trim().split('\n');
  post('gotowe');
}

/* ---------- Głośność: czy ktoś mówi i jak blisko ---------- */

const FRAME = 0.02, db = x => 20 * Math.log10(Math.max(x, 1e-6));
const part = (list, k) => list.slice().sort((a, b) => a - b)[Math.floor((list.length - 1) * k)];
let levels = [], first = 0, clock = 0;                                                 // głośność co 20 ms, numer pierwszej z nich i sekundy słuchania
let voice = -30;                                                                       // jak głośno mówią ci, którzy mówią
const between = (a, b) => levels.slice(Math.max(0, Math.round(a / FRAME) - first), Math.max(1, Math.round(b / FRAME) - first));
/* Cisza w tym pokoju: najcichsze chwile z ostatnich sześciu sekund, z muzyką włącznie. */
const silence = () => (levels.length ? part(levels.slice(-300), 0.2) : -60);

/* ---------- Słuchanie ---------- */

const ears = new Map();                                                                // sposób słuchania → rozpoznawacz
function earFor(how, rate) {
  const key = how + rate;
  if (!ears.has(key)) {
    const words = how === 'imiona' ? [...L.nameWords(names), '[unk]', '[obce]'] : how === 'sam' ? [...L.WORDS, '[unk]', '[obce]'] : [...L.WORDS, 'pięć', 'pięć', '[unk]'];      // powtórzone, bo na tarczy pada częściej niż podobne „nic”
    const rec = new M.Recognizer(model, rate, JSON.stringify(words));
    rec.SetWords(true);
    ears.set(key, { rec, fed: 0, at: 0, size: 0 });
  }
  return ears.get(key);
}

let job = null, order = null;                                                          // co teraz robi: { id, how, over, ear, awake, … } i co mu kazano
let rateNow = 48000;
/* `cel`: pole, w które wszyscy teraz celują, `pola`: w tej grze liczą się pola, a nie suma, `zejście`: ile zostało, gdy do końca brakuje jednej podwójnej, `pytanie`: telefon czeka na odpowiedź („double czy fura?”), a nie na wynik. */
function listen(what) {
  const { id, jak: how, koniec, popraw, cel, pola, pytanie } = order = what, over = pytanie || koniec;
  L.aim(cel, pola, what.zejście);
  if (job && job.awake) job.ear.rec.FinalResult();
  job = how ? Object.assign({ id, how, over, fix: popraw ? { pts: popraw.pts, early: popraw.zaraz, late: popraw.dawno, exact: popraw.koniec, single: popraw.bezdabla, darts: popraw.rzutki, goal: popraw.cel, until: clock + popraw.przez } : null, ear: earFor(pytanie ? 'sam' : how, rateNow), last: what.zejście, before: [], since: 0, from: 0, fed: 0, behind: -99, gate: 1,
    past: [{ w: '[obce]', cut: true, from: 0, to: clock - 9, sure: 1, loud: 0 }] }, FRESH, { mid: 2 }) : null;             // `cut`: to, co ktoś mówił, zanim zacząłem słuchać
}

const PRE = 6, FAR_BACK = 12;                                                          // tyle kawałków sprzed pierwszego głosu też trafia do silnika, bo inaczej gubi początek słowa
/* Kto odzywa się, gdy telefon ledwo zaczął słuchać, nie ma przed głosem żadnej ciszy i silnik gubi mu krótkie „nie”. Dlatego dostaje 0,3 s sztucznej. */
const stillness = () => Float32Array.from({ length: Math.round(rateNow * 0.3) }, (_, i) => Math.sin(i * i) * 1.5e-4);
function feed(x, e = job.ear) {
  const gain = 32768 * 10 ** (Math.min(30, Math.max(-6, -14 - voice)) / 20);    // z daleka jest cicho, a silnik lubi zwykłą głośność
  if (e.size < x.length) { if (e.at) M._free(e.at); e.at = M._malloc(x.length * 4); e.size = x.length; }
  const heap = M.HEAPF32, at = e.at / 4;
  /* Gdy w tle ktoś cicho gada, przerwy między słowami gracza są przyciszane, żeby silnik nie szukał w nich głosek. */
  const n = Math.round(rateNow * FRAME / 2), hush = 10 ** ((Math.min(job.behind, voice - 9) + 3) / 20);
  for (let i = 0; i < x.length; i += n) {
    const end = Math.min(x.length, i + n), was = job.gate;
    let s = 0;
    for (let j = i; j < end; j++) s += x[j] * x[j];
    job.gate = Math.sqrt(s / (end - i)) >= hush ? 1 : was + (0.25 - was) * 0.4;
    for (let j = i; j < end; j++) heap[at + j] = Math.max(-32768, Math.min(32767, x[j] * gain * (was + (job.gate - was) * (j - i) / (end - i))));
  }
  e.rec.AcceptWaveform(e.at, x.length);
  e.fed += x.length / rateNow;
}
/* Silnik liczy sekundy od swojego początku, a my od początku słuchania. */
const words = (list, fed = job.fed) => (list || []).map(q => {
  const from = job.from + q.start - fed, to = job.from + q.end - fed, near = between(from, to);
  return { w: q.word, from, to, sure: q.conf, loud: near.length ? part(near, 0.7) : -99 };
});
const known = list => list.filter(w => w[0] !== '[');
function read(list) {
  if (!known(list).length) return null;
  if (job.how !== 'imiona') return L.understand(list, job.over, job.how === 'pytanie', job.fix && Object.assign({ open: job.from <= job.fix.until }, job.fix));
  const got = L.namesFrom(list);
  return got.length ? { kind: 'names', names: got } : null;
}
/* Stan przed każdą wypowiedzią. near: jak głośno mówi ten, kto podaje wynik; behind: jak głośno jest za jego plecami. */
const FRESH = { awake: false, live: '', shown: '', quiet: 0, sign: '', near: -99, mid: 0 };
const seconds = chunks => chunks.reduce((s, x) => s + x.length, 0) / rateNow;
/* To, co już padło i nie było wynikiem, dla następnej wypowiedzi jest tylko cudzą rozmową. */
const strangers = heard => heard.length && heard.slice(-6).map(x => Object.assign({}, x, { w: '[obce]', sure: 1, said: L.own(x) ? x.w : '' }));
/* Wszystko jeszcze raz, tylko że teraz silnik zna same słowa gry. Po pacnięciu odwrotnie: znał tylko je, więc drugi raz słucha ten, który zna też obce słowa. */
function rehear(how = 'pytanie') {
  const e = earFor(how, rateNow), fed = e.fed;
  job.gate = 1;
  job.tape.forEach(x => feed(x, e));
  return words(JSON.parse(e.rec.FinalResult()).result, fed);
}
/* Gdy w wyniku niepewne jest jedno słowo, sprawdza, co za drugim razem słychać w tym miejscu. */
function relisten(scene) {
  const doubts = L.doubts(scene.heard);
  if (!doubts.length || job.tape.length > 100) return null;                            // długa rozmowa: szkoda telefonu
  const heard = rehear(), shared = (a, b) => (Math.min(a.to, b.to) - Math.max(a.from, b.from)) / (Math.max(a.to, b.to) - Math.min(a.from, b.from));
  for (const x of doubts) {
    const same = heard.find(q => shared(q, x) > 0.5), r = same && L.guessed(scene, x, same.w, job.over, job.fix);
    if (r) return r;
  }
  return null;
}
/* „Nie trafiłem dabla”: gdy obok odpowiedzi padło coś obcego, liczy się dopiero to, co wychodzi w obu próbach. */
const confirmed = (r, said) => ((r ? r.alien && (r.kind === 'yes' || r.kind === 'no') : said.includes('nie')) ? job.tape.length <= 100 ? L.agree(r, L.paced(rehear()), job.over) : null : r);
/* Koniec wypowiedzi: silnik oddaje ostateczne słowa, już z czasem i pewnością, i zaczyna od nowa. */
function finish() {
  const heard = words(JSON.parse(job.ear.rec.FinalResult()).result), { id, how, shown } = job, quiz = !!job.over && job.over.pts !== undefined;
  const near = l => { const top = Math.max(...l.filter(x => x.w[0] !== '[').map(L.voice)); return l.filter(x => how === 'imiona' || L.voice(x) > top - L.RULE.DEEP); }, mine = near(heard), list = mine.map(x => x.w);         // ciche słowa z tła nie dorzucają punktów
  const scene = { heard, past: job.past, levels: between(job.from, clock), start: job.from, end: clock };
  /* Po pacnięciu silnik zna same słowa gry. „Wszystko pudło” brzmi wtedy jak „szóstka pudło”, a „prawie dabel” jak „dabel”, choć jedną podwójną przed końcem to już koniec gry. */
  const r = how === 'sam' ? L.overhear(scene, job.over, job.fix) || relisten(scene) : how === 'imiona' ? read(list) : quiz ? confirmed(read(L.paced(L.tight(mine, scene.levels, scene.start))), list) : read(L.paced((L.every(L.paced(mine)) || job.last && L.about(list)) && job.tape.length <= 100 ? near(rehear('sam')) : mine));
  job.past = r ? [] : strangers(heard) || job.past;
  Object.assign(job, FRESH, { before: job.before.slice(job.before.length - Math.min(PRE, Math.round(job.quiet * 10))) });
  const said = known(list), like = !r && how === 'sam' && said.length >= list.length / 2 && (L.like(said.filter(w => w !== 'nie'), job.over) || L.like(said, job.over) || L.like(L.loose(said), job.over) || quiz && L.like(said, false)), mending = !!job.fix && scene.start <= job.fix.until;
  /* Poprawka nie wyszła, a ekran prosi o powtórkę, więc jest na nią czas. Bez pytania tylko raz, żeby „nie” z rozmowy nie poprawiało wyniku w nieskończoność. */
  const lost = !r && mending && !!job.fix.single && L.about(said, 2);                    // po furze bez double: „przecież był dabel!”
  const dalej = !r && mending && (how === 'pytanie' ? said.length > 0 : (!!like || lost) && !job.fix.again);
  if (dalej) Object.assign(job.fix, { again: true, until: clock + L.RULE.MEND });
  if (r) post('wynik', { id, r, tekst: said.join(' ') });
  else if (like || lost || quiz && L.about(said)) post('może', { id, nie: said.includes('nie'), popraw: mending, dalej, dabel: lost, pts: like ? like.pts : null });      // coś jak wynik, ale w gwarze albo wtedy, gdy telefon czeka na odpowiedź
  else if (quiz && how === 'sam' && said.length === list.length && L.understand(said, job.over, true)) post('może', { id, luzem: true });      // samo „jest!” albo „nie”
  else if (how === 'sam' && !job.over && said.length >= list.length / 2 && L.naught(said)) post('może', { id, zero: said.length === list.length ? 2 : 1 });
  else if (shown || how !== 'sam' && said.length) post('nic', { id, dalej });
}

/* Ostatnie słowa wyniku z tego, co padło, także wtedy, gdy potem słychać już coś innego. */
function lastRun(list) {
  let b = list.length;
  while (b && list[b - 1][0] === '[') b--;
  let a = b;
  while (a && list[a - 1][0] !== '[') a--;
  return list.slice(a, b);
}

function hear(x) {
  const n = Math.round(rateNow * FRAME), now = [];
  for (let i = 0; i + n <= x.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) s += x[j] * x[j]; now.push(db(Math.sqrt(s / n))); }
  const dead = now.every(v => v < -115);                                               // same zera: mikrofon jeszcze śpi albo już padł
  if (!job || dead) return post('poziom', { id: job ? job.id : 0, zera: dead, ile: 0 });
  levels.push(...now);
  clock += now.length * FRAME;
  if (levels.length > 3000) { first += levels.length - 1500; levels = levels.slice(-1500); }
  const top = part(now, 0.5), low = silence(), talk = Math.max(low + 8, -62), loud = top > talk;      // środkowa z pięciu, bo stuknięcie rzutki to nie głos
  voice = Math.max(top, -50, voice - (loud ? 0.3 : 0.1));
  post('poziom', { id: job.id, zera: false, ile: Math.max(0, Math.min(1, (top - low - 3) / 30)) });

  if (job.mid && !loud) job.mid--;                                                     // słucham od połowy czyjegoś zdania, więc jego końcówka się nie liczy
  else if (job.mid) { const p = job.past[0]; job.mid = 2; p.to = clock; p.loud = p.loud ? Math.max(p.loud, top) : top; }
  job.before.push(x);
  if (job.before.length > FAR_BACK) job.before.shift();
  /* Silnik dostraja się do tego, kogo słyszy, i po dwóch sekundach cichej rozmowy w tle źle rozumie gracza, który stoi bliżej.
     Dlatego gdy odzywa się ktoś wyraźnie głośniejszy niż to, co było słychać od 2 do 0,5 s temu, silnik zaczyna od nowa. */
  const recent = levels.slice(-100, -25), behind = part(recent, 0.95);
  const nearer = job.awake && job.how !== 'imiona' && clock - job.from > 1.2 && top > Math.max(behind, job.near) + L.RULE.FAR && part(recent, 0.6) > talk;
  if (nearer) {
    const over = c => part(levels.slice(-5 * c - 5, -5 * c), 0.5) > behind + 3;
    let back = 1;
    while (back < FAR_BACK - 3 && (over(back) || over(back + 1))) back++;               // ciche „sto” wystaje ponad tło, zanim padnie głośne „czterdzieści”
    const heard = words(JSON.parse(job.ear.rec.FinalResult()).result), before = job.before.slice(-Math.max(PRE, back + 3)), from = clock - seconds(before);
    if (job.shown) post('słyszę', { id: job.id, r: null, tekst: '' });
    Object.assign(job, FRESH, { before, past: strangers(heard.filter(w => w.from < from)) || job.past });
  } else if (!job.awake) job.before = job.before.slice(-PRE);
  if (!job.awake) {
    if (!loud) return;
    if (job.fix && job.before.length < PRE) feed(stillness());
    Object.assign(job, { awake: true, behind: nearer ? behind : -99, gate: 1, fed: job.ear.fed, from: clock - seconds(job.before), tape: job.before.slice() });
    job.before.forEach(q => feed(q));
  } else { feed(x); job.tape.push(x); }
  job.quiet = loud && top > job.near - L.RULE.DEEP ? 0 : job.quiet + x.length / rateNow;    // cisza to koniec głosu tej osoby, choćby dalej w pokoju ktoś gadał

  /* Na bieżąco silnik oddaje same słowa. Kończymy, gdy zrobi się cicho, a przy muzyce, gdy od dłuższej chwili nic już nie zmienia wyniku. */
  const list = JSON.parse(job.ear.rec.PartialResult()).partial.split(' ').filter(Boolean), long = clock - job.from;
  if (!list.length) { if (job.quiet >= 1 || long > 12) finish(); return; }
  const r = read(job.how === 'sam' ? lastRun(list) : list), sign = r ? JSON.stringify(r) : '', live = job.how !== 'sam' || L.alone(list, job.over) ? sign : '';
  const thinking = job.how === 'pytanie' && job.fix && job.from <= job.fix.until && list[list.length - 1] === 'nie';      // „nie…” i chwila liczenia rzutek od nowa
  const need = job.how === 'imiona' ? 1.3 : thinking ? L.RULE.THINK : L.patience(r) / 1000;
  if (sign !== job.sign) {
    job.sign = sign;
    job.since = clock;
    job.quiet = Math.min(job.quiet, need - 0.5);
    if (r && job.how !== 'imiona') job.near = Math.max(job.near, part(levels.slice(-40), 0.9));
  }
  if (live !== job.shown && live === job.live) { job.shown = live; post('słyszę', { id: job.id, r: live ? r : null, tekst: known(list).join(' ') }); }   // dopiero gdy się powtórzy, żeby ekran nie migał
  job.live = live;
  if (job.quiet >= need || (r ? clock - job.since >= need + 1 : long > 10 && job.quiet >= 0.2) || long > 20 || job.how === 'sam' && job.quiet < 0.3 && L.passed(list, job.over, job.fix)) finish();
}

/* Zestaw głośnomówiący daje czasem 8 kHz, a silnik poniżej 16 kHz nic nie słyszy. */
function sound({ x, rate, kiedy }) {
  if (Date.now() - kiedy > 4000) { if (job && job.awake) finish(); return; }              // wolny telefon nie nadąża: lepiej coś opuścić, niż odpowiadać po minucie
  if (rate < 16000) {
    const k = Math.round(16000 / rate * x.length), y = new Float32Array(k);
    for (let i = 0; i < k; i++) { const at = i * (x.length - 1) / (k - 1), j = Math.floor(at); y[i] = x[j] + ((j + 1 < x.length ? x[j + 1] : x[j]) - x[j]) * (at - j); }
    x = y;
    rate = 16000;
  }
  if (rate !== rateNow) { rateNow = rate; if (job) listen(Object.assign({}, order, { popraw: job.fix && { pts: job.fix.pts, zaraz: job.fix.early, dawno: job.fix.late, koniec: job.fix.exact, bezdabla: job.fix.single, rzutki: job.fix.darts, cel: job.fix.goal, przez: job.fix.until - clock } })); }
  hear(x);
}

self.onmessage = async ({ data }) => {
  try {
    if (data.co === 'wczytaj') await load();
    else if (data.co === 'słuchaj') listen(data);
    else if (data.co === 'dźwięk') sound(data);
    else if (data.co === 'łącze') data.port.onmessage = self.onmessage;                    // dźwięk idzie tu wprost z mikrofonu, z pominięciem ekranu
  } catch (e) { post('błąd', { przy: data.co, opis: String(e && e.message || e) }); }
};
