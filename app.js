/* 한등 — 한 화면에 한 구절, 넘기며 읽는 불경 (한절과 같은 틀)
 * Data stays on the device (localStorage). No login, no ads, no paywall.
 * Content: data/content.json  { books:[{id,name,abbr,ref,src,chapters:[{no,name,verses:[{n,o,r?,t,e?}]}]}] }
 */
'use strict';
(() => {
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const P = (window.Capacitor && window.Capacitor.Plugins) || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'handeung.v1';
// 오늘의 법구 후보: [경전 id, 장 번호, 구절 번호] — 아직 실리지 않은 구절은 자동으로 건너뜀
const TODAY = [['dhp',1,'1'],['dhp',14,'183'],['dhp',1,'5'],['dhp',17,'223'],['dhp',15,'204'],['dhp',8,'103'],['hs',1,'4'],['dhp',4,'54'],['dhp',9,'121'],
  ['dhp',12,'160'],['dhp',15,'197'],['dg',32,'1'],['dhp',4,'50'],['dhp',6,'81'],['dhp',9,'122'],['dhp',8,'109'],['dhp',15,'201'],['dhp',1,'2'],['dhp',12,'165'],
  ['dg',5,'1'],['dhp',4,'58'],['dhp',18,'252'],['dhp',8,'100'],['dhp',10,'129'],['dhp',20,'277'],['hs',1,'15'],['dhp',8,'111'],['dhp',24,'354'],['dhp',15,'198'],['dg',10,'1']];

/* ---------- 상태 ---------- */
let DATA = null, BOOKS = [], N = 0;
let gb, gc, gv, start;
const defaults = () => ({ v: 1, set: { font: 1, orig: true, en: false, auto: true, rate: 1, hint: false }, mode: 'seq', seqPos: 0, todayPos: null, todayKey: '',
  saved: {}, days: {}, read: '' });
let S = load();
let readBits;
function load() {
  try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.v === 1) return Object.assign(defaults(), o, { set: Object.assign(defaults().set, o.set) }); } catch (e) {}
  return defaults();
}
let saveT = 0;
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 300); }
function saveNow() {
  S.read = bitsToB64(readBits);
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('저장 공간이 가득 찼습니다. 설정에서 기록을 내보내 주세요.'); }
}
function bitsToB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096)); return btoa(s); }
function b64ToBits(b, n) { const u = new Uint8Array(Math.ceil(n / 8)); if (!b) return u; try { const s = atob(b); for (let i = 0; i < s.length && i < u.length; i++) u[i] = s.charCodeAt(i); } catch (e) {} return u; }
const isRead = g => (readBits[g >> 3] >> (g & 7)) & 1;
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function today() { const k = dayKey(); return S.days[k] || (S.days[k] = { n: 0, s: 0 }); }

/* ---------- 본문 ---------- */
const vObj = g => BOOKS[gb[g]].chapters[gc[g]].verses[gv[g]];
const text = g => vObj(g).t;
const chName = (b, c) => BOOKS[b].chapters[c].name;
function ref(g) {
  const B = BOOKS[gb[g]], C = B.chapters[gc[g]], V = C.verses[gv[g]];
  return B.ref.replace('{b}', B.name).replace('{c}', C.no).replace('{n}', V.n);
}
const chLen = (b, c) => BOOKS[b].chapters[c].verses.length;
const gOf = (b, c, v) => start[b][c] + v;
// stable id (경전-장-구절): survives weekly additions of new verses
const key = g => `${BOOKS[gb[g]].id}-${BOOKS[gb[g]].chapters[gc[g]].no}-${vObj(g).n}`;
function gByKey(id, cno, n) {
  const b = BOOKS.findIndex(x => x.id === id); if (b < 0) return null;
  const c = BOOKS[b].chapters.findIndex(x => String(x.no) === String(cno)); if (c < 0) return null;
  const v = BOOKS[b].chapters[c].verses.findIndex(x => x.n === String(n)); if (v < 0) return null;
  return gOf(b, c, v);
}
// read marks are bit positions; remember which key each bit was for so weekly additions don't shift them
function index() {
  BOOKS = DATA.books; N = 0;
  start = BOOKS.map(bk => bk.chapters.map(ch => { const s = N; N += ch.verses.length; return s; }));
  gb = new Uint8Array(N); gc = new Uint8Array(N); gv = new Uint16Array(N);
  BOOKS.forEach((bk, b) => bk.chapters.forEach((ch, c) => ch.verses.forEach((_, v) => { const g = start[b][c] + v; gb[g] = b; gc[g] = c; gv[g] = v; })));
  readBits = new Uint8Array(Math.ceil(N / 8));
  (S.readKeys || []).forEach(kk => { const [id, c, n] = kk.split('-'); const g = gByKey(id, c, n); if (g != null) readBits[g >> 3] |= 1 << (g & 7); });
}
function readKeys() { const out = []; for (let g = 0; g < N; g++) if (isRead(g)) out.push(key(g)); return out; }
const savedOf = g => S.saved[key(g)] || {};

async function fetchJSON(url, onProgress) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !total || !onProgress) return res.json();
  const rd = res.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(got / total); }
  const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(all));
}

/* ---------- 읽기 흐름 ---------- */
let randomList = [], savedList = [], todayList = [];
let k = 0;
function todayVerse(d = new Date()) {
  const n = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5) + d.getFullYear() * 7;
  return todayList.length ? todayList[n % todayList.length] : 0;
}
function feedGet(i) {
  if (i < 0) return null;
  if (S.mode === 'random') { while (randomList.length <= i) randomList.push(Math.floor(Math.random() * N)); return randomList[i]; }
  if (S.mode === 'saved') return i < savedList.length ? savedList[i] : null;
  return i < N ? i : null;
}
function feedEnd(i) { return S.mode === 'saved' ? i === savedList.length : (S.mode !== 'random' && i === N); }
function setMode(m, at) {
  stopSpeak();
  S.mode = m;
  if (m === 'seq') k = at != null ? at : Math.min(S.seqPos || 0, N - 1);
  else if (m === 'today') {
    const tv = todayVerse();
    if (S.todayKey !== dayKey()) { S.todayKey = dayKey(); S.todayPos = tv; }
    k = at != null ? at : Math.min(S.todayPos ?? tv, N - 1);
  } else if (m === 'random') { randomList = at != null ? [at] : []; k = 0; }
  else if (m === 'saved') { savedList = sortedSaved('all', 'order').map(x => x.g); k = at || 0; }
  $$('.modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  save(); render();
}

/* ---------- 화면 그리기 ---------- */
const stage = $('#stage');
let slides = [];
function slideHTML(i) {
  if (feedEnd(i)) {
    const msg = S.mode === 'saved' ? ['합장한 구절을 모두 넘겼습니다', '「차례」를 누르면 읽던 자리로 돌아갑니다.'] : ['실린 경전을 끝까지 넘겼습니다', '법구경 게송은 매주 조금씩 늘어납니다. 「기록」에서 안 읽은 경전을 골라 이어 읽을 수 있습니다.'];
    return `<div class="slide end"><div class="body"><h2>${msg[0]}</h2><p class="note">${msg[1]}</p></div></div>`;
  }
  const g = feedGet(i); if (g == null) return null;
  const sv = savedOf(g), V = vObj(g);
  const b = gb[g], c = gc[g], v = gv[g], len = chLen(b, c);
  const isToday = S.mode === 'today' && g === todayVerse();
  const orig = S.set.orig ? `<p class="orig" lang="${BOOKS[b].id === 'dhp' ? 'pi' : 'zh-Hant'}">${esc(V.o)}</p>${V.r ? `<p class="reading">${esc(V.r)}</p>` : ''}` : '';
  const en = S.set.en && V.e ? `<p class="en" lang="en">${esc(V.e)}</p>` : '';
  const cn = chName(b, c) || BOOKS[b].name;
  return `<div class="slide${sv.hl ? ' hl-' + sv.hl : ''}${isToday ? ' today-card' : ''}" data-g="${g}">
    <div class="ref">${esc(ref(g))}${isRead(g) ? '<span class="chip">읽음</span>' : ''}</div>
    <div class="body">
      ${orig}
      <p class="label-ko">쉬운 우리말 풀이</p>
      <p class="ko"><mark>${esc(text(g))}</mark></p>
      ${en}
      ${sv.note ? `<div class="memo">${esc(sv.note)}</div>` : ''}
      ${len > 1 ? `<button class="ctx" data-act="chapter">${esc(cn)} 전체 보기</button>` : ''}
    </div>
    <div class="foot"><span>${esc(cn)} ${v + 1}/${len}</span><div class="bar"><i style="width:${((v + 1) / len * 100).toFixed(1)}%"></i></div></div>
  </div>`;
}
function render() {
  stage.innerHTML = '';
  slides = [-1, 0, 1].map(d => {
    const h = slideHTML(k + d); if (!h) return null;
    const w = document.createElement('div'); w.innerHTML = h; const el = w.firstElementChild;
    el.style.transform = `translateY(${d * 100}%)`; stage.appendChild(el); return el;
  });
  const g = curG();
  updateRail(g); updateWhere(g); markLater(g);
  if (S.mode === 'seq' && g != null) S.seqPos = k;
  if (S.mode === 'today' && g != null) S.todayPos = k;
  save();
}
const curG = () => feedEnd(k) ? null : feedGet(k);
function updateWhere(g) {
  const w = $('#whereText');
  if (S.mode === 'saved') { w.textContent = `합장한 구절 ${Math.min(k + 1, savedList.length)}/${savedList.length}`; return; }
  if (g == null) { w.textContent = '끝'; return; }
  const cn = chName(gb[g], gc[g]);
  w.textContent = `${BOOKS[gb[g]].name}${cn ? ' ' + cn.replace(/^제\d+\s*/, '') : ''}`;
}

let readT = 0, lastCounted = -1;
function markLater(g) {
  clearTimeout(readT); if (g == null) return;
  readT = setTimeout(() => {
    if (!isRead(g)) { readBits[g >> 3] |= 1 << (g & 7); S.readKeys = readKeys(); }
    if (g !== lastCounted) { lastCounted = g; today().n++; }
    save();
  }, 1200);
}
let lastTouch = Date.now();
setInterval(() => {
  if (document.hidden || !$('#v-read').classList.contains('on') || !DATA) return;
  if (Date.now() - lastTouch < 60000 || speaking) { today().s += 5; save(); }
}, 5000);

/* ---------- 넘기기(손가락·휠·키보드) ---------- */
let drag = null, anim = false, lastTap = 0, hintDone = S.set.hint;
function setY(dy, withAnim) {
  slides.forEach((el, i) => { if (!el) return; el.style.transition = withAnim ? 'transform .26s cubic-bezier(.2,.8,.2,1)' : 'none'; el.style.transform = `translateY(calc(${(i - 1) * 100}% + ${dy}px))`; });
}
function go(dir) {
  if (anim) return;
  const target = slides[1 + dir];
  if (!target) { setY(0, true); if (dir > 0 && S.mode !== 'random') toast('마지막입니다'); return; }
  anim = true; const H = stage.clientHeight;
  setY(-dir * H, true);
  setTimeout(() => { anim = false; k += dir; render(); if (speaking && S.set.auto) speakCur(); else stopSpeak(); }, 270);
  if (!hintDone) { hintDone = S.set.hint = true; $('#hint').classList.add('gone'); save(); }
}
stage.addEventListener('pointerdown', e => {
  lastTouch = Date.now();
  if (e.target.closest('button')) return;
  drag = { y: e.clientY, x: e.clientX, t: performance.now(), dy: 0, id: e.pointerId };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', e => {
  if (!drag || anim) return;
  let dy = e.clientY - drag.y;
  if ((dy > 0 && !slides[0]) || (dy < 0 && !slides[2])) dy *= 0.3;
  drag.dy = dy; setY(dy, false);
});
function endDrag(e) {
  if (!drag) return;
  const d = drag; drag = null;
  const dt = performance.now() - d.t, H = stage.clientHeight, vel = d.dy / Math.max(dt, 1);
  if (Math.abs(d.dy) < 8 && dt < 300) { setY(0, false); tap(e); return; }
  if (d.dy < -H * 0.18 || (vel < -0.45 && d.dy < -30)) go(1);
  else if (d.dy > H * 0.18 || (vel > 0.45 && d.dy > 30)) go(-1);
  else setY(0, true);
}
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);
function tap(e) {
  const now = Date.now();
  if (now - lastTap < 320) { lastTap = 0; heart(true, e.clientX, e.clientY); } else lastTap = now;
}
let wheelAcc = 0, wheelLock = 0;
stage.addEventListener('wheel', e => {
  e.preventDefault(); lastTouch = Date.now();
  if (Date.now() < wheelLock) return;
  wheelAcc += e.deltaY;
  if (Math.abs(wheelAcc) > 40) { go(wheelAcc > 0 ? 1 : -1); wheelAcc = 0; wheelLock = Date.now() + 450; }
}, { passive: false });
document.addEventListener('keydown', e => {
  if (!$('#v-read').classList.contains('on') || $('#sheet').classList.contains('on') || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  lastTouch = Date.now();
  if (['ArrowDown', 'PageDown', ' ', 'j'].includes(e.key)) { e.preventDefault(); go(1); }
  else if (['ArrowUp', 'PageUp', 'k'].includes(e.key)) { e.preventDefault(); go(-1); }
  else if (e.key === 'h') heart();
});
stage.addEventListener('click', e => { const b = e.target.closest('[data-act="chapter"]'); if (b) openChapter(); });

/* ---------- 오른쪽 단추 ---------- */
const ICON = {
  // 합장: Phosphor Icons hands-praying (MIT License, phosphoricons.com)
  heart: '<svg class="ph" viewBox="0 0 256 256"><path d="M235.32,180l-36.24-36.25L162.62,23.46A21.76,21.76,0,0,0,128,12.93,21.76,21.76,0,0,0,93.38,23.46L56.92,143.76,20.68,180a16,16,0,0,0,0,22.62l32.69,32.69a16,16,0,0,0,22.63,0L124.28,187a40.68,40.68,0,0,0,3.72-4.29,40.68,40.68,0,0,0,3.72,4.29L180,235.32a16,16,0,0,0,22.63,0l32.69-32.69A16,16,0,0,0,235.32,180ZM64.68,224,32,191.32l12.69-12.69,32.69,32.69ZM120,158.75a23.85,23.85,0,0,1-7,17L88.68,200,56,167.32l13.65-13.66a8,8,0,0,0,2-3.34l37-122.22A5.78,5.78,0,0,1,120,29.78Zm23,17a23.85,23.85,0,0,1-7-17v-129a5.78,5.78,0,0,1,11.31-1.68l37,122.22a8,8,0,0,0,2,3.34l14.49,14.49-33.4,32ZM191.32,224l-12.56-12.57,33.39-32L224,191.32Z"/></svg>',
  hl: '<svg viewBox="0 0 24 24"><path d="M4 20h7M14.5 4.5l5 5L10 19l-5 1 1-5z"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M5 4h10l4 4v12H5zM9 12h6M9 16h4"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M5 9v6h4l5 4V5L9 9zM17.5 8.5a5 5 0 0 1 0 7"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4z"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>',
};
const rail = document.createElement('div'); rail.className = 'rail';
rail.innerHTML = `<button data-r="heart" aria-label="합장"><i>${ICON.heart}</i><span>합장</span></button>
<button data-r="hl" aria-label="형광펜"><i>${ICON.hl}</i><span>형광펜</span></button>
<button data-r="note" aria-label="메모"><i>${ICON.note}</i><span>메모</span></button>
<button data-r="play" aria-label="듣기"><i>${ICON.play}</i><span>듣기</span></button>
<button data-r="share" aria-label="공유"><i>${ICON.share}</i><span>공유</span></button>
<button data-r="more" aria-label="더 보기"><i>${ICON.more}</i><span>더 보기</span></button>`;
$('#v-read').appendChild(rail);
rail.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; lastTouch = Date.now();
  const g = curG(); if (g == null) return;
  ({ heart: () => heart(), hl: openHL, note: openNote, play: toggleSpeak, share: () => shareCard(g), more: openMore })[b.dataset.r]();
});
function updateRail(g) {
  rail.style.display = g == null ? 'none' : '';
  const sv = g != null ? savedOf(g) : {};
  rail.querySelector('[data-r="heart"]').classList.toggle('on', !!sv.heart);
  rail.querySelector('[data-r="hl"]').classList.toggle('hl-on', !!sv.hl);
  rail.querySelector('[data-r="note"]').classList.toggle('note-on', !!sv.note);
  rail.querySelector('[data-r="play"]').classList.toggle('speaking', speaking);
}
function patchSaved(g, p) {
  const id = key(g);
  const sv = Object.assign(S.saved[id] || {}, p, { t: Date.now() });
  for (const kk of ['heart', 'hl', 'note']) if (!sv[kk]) delete sv[kk];
  if (!sv.heart && !sv.hl && !sv.note) delete S.saved[id]; else S.saved[id] = sv;
  save();
}
function refreshCur() { const keep = anim; anim = false; render(); anim = keep; }
function heart(onlyOn, x, y) {
  const g = curG(); if (g == null) return;
  const on = !!savedOf(g).heart;
  if (onlyOn && on) { burst(x, y); return; }
  patchSaved(g, { heart: on ? 0 : 1 });
  if (!on) burst(x, y);
  updateRail(g); toast(on ? '합장을 거두었습니다' : '합장했습니다 · 「저장」에서 다시 봅니다');
}
function burst(x, y) {
  const r = stage.getBoundingClientRect();
  const el = document.createElement('div'); el.className = 'burst'; el.innerHTML = ICON.heart;
  el.style.left = ((x ?? r.left + r.width / 2) - r.left) + 'px'; el.style.top = ((y ?? r.top + r.height / 2) - r.top) + 'px';
  $('#v-read').appendChild(el); setTimeout(() => el.remove(), 750);
}

/* ---------- 아래에서 올라오는 판 ---------- */
function sheet(title, html, onOpen) {
  $('#sheetTitle').textContent = title; $('#sheetBody').innerHTML = html;
  $('#sheet').classList.add('on'); $('#scrim').classList.add('on');
  onOpen && onOpen($('#sheetBody'));
}
function closeSheet() { $('#sheet').classList.remove('on'); $('#scrim').classList.remove('on'); }
$('#sheetClose').onclick = closeSheet; $('#scrim').onclick = closeSheet;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

function openHL() {
  const g = curG(); const cur = savedOf(g).hl;
  const cols = [['y', '노랑', 'rgba(255,209,102,.35)'], ['g', '초록', 'rgba(94,224,160,.32)'], ['b', '파랑', 'rgba(127,178,255,.35)'], ['p', '보라', 'rgba(196,181,253,.36)']];
  sheet('형광펜 — ' + ref(g), `<div class="colors">${cols.map(c => `<button data-c="${c[0]}" class="${cur === c[0] ? 'sel' : ''}" style="background:${c[2]}">${c[1]}</button>`).join('')}
    <button data-c="" style="background:var(--btn)">지우기</button></div><p class="note">색으로 나눠 두면 「저장」에서 모아 볼 수 있습니다.</p>`, body => {
    body.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; patchSaved(g, { hl: b.dataset.c }); closeSheet(); refreshCur(); toast(b.dataset.c ? '형광펜을 칠했습니다' : '형광펜을 지웠습니다'); };
  });
}
function openNote() {
  const g = curG(); const cur = savedOf(g).note || '';
  sheet('메모 — ' + ref(g), `<p class="note" style="font-family:var(--serif);color:var(--text)">${esc(text(g))}</p>
    <textarea id="noteText" placeholder="이 구절에서 받은 마음, 법문 메모, 발원을 적어 두세요">${esc(cur)}</textarea>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="noteSave">저장</button>${cur ? '<button class="btn" id="noteDel">메모 지우기</button>' : ''}</div>
    <p class="note">메모는 적는 동안에도 자동으로 저장됩니다. 판을 닫아도 사라지지 않습니다.</p>`, body => {
    const ta = $('#noteText', body); setTimeout(() => ta.focus(), 260);
    ta.oninput = () => patchSaved(g, { note: ta.value.trim() });
    $('#noteSave', body).onclick = () => { patchSaved(g, { note: ta.value.trim() }); closeSheet(); refreshCur(); toast('메모를 저장했습니다'); };
    const d = $('#noteDel', body); if (d) d.onclick = () => { patchSaved(g, { note: '' }); closeSheet(); refreshCur(); toast('메모를 지웠습니다'); };
  });
}
function openChapter(g = curG()) {
  const b = gb[g], c = gc[g];
  const vs = BOOKS[b].chapters[c].verses;
  sheet(`${BOOKS[b].name} ${chName(b, c)}`.trim(), `<div class="chapter">${vs.map((x, v) => `<p data-v="${v}" class="${v === gv[g] ? 'cur' : ''}"><sup>${esc(x.n)}</sup>${esc(x.t)}</p>`).join('')}</div>
    <p class="note">구절을 누르면 그 구절부터 넘겨 읽습니다.</p>`, body => {
    const cur = $('.cur', body); if (cur) setTimeout(() => cur.scrollIntoView({ block: 'center' }), 280);
    body.onclick = e => { const p = e.target.closest('p[data-v]'); if (!p) return; closeSheet(); jump(gOf(b, c, +p.dataset.v)); };
  });
}
function openMore() {
  const g = curG();
  const cn = chName(gb[g], gc[g]) || BOOKS[gb[g]].name;
  sheet(ref(g), `<div class="menu-list">
    ${chLen(gb[g], gc[g]) > 1 ? `<button data-m="chapter">${ICON.book}${esc(cn)} 전체 보기</button>` : ''}
    <button data-m="copy">${ICON.copy}구절 글로 복사</button>
    <button data-m="share">${ICON.share}이미지 카드로 보내기</button>
    <button data-m="send">${ICON.share}부모님께 한등 보내기</button>
    <button data-m="report">${ICON.flag}풀이 오류 알리기</button></div>
    <p class="note">${esc(BOOKS[gb[g]].src)}</p>`, body => {
    body.onclick = e => {
      const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m;
      if (m === 'chapter') { openChapter(g); return; }
      if (m === 'send') { sendApp(); return; }
      if (m === 'report') { reportError(g); return; }
      closeSheet();
      if (m === 'copy') copy(`${text(g)}\n— ${ref(g)} (쉬운 우리말 풀이 · 한등)`, '구절을 복사했습니다');
      if (m === 'share') shareCard(g);
    };
  });
}
function reportError(g) {
  const body = `[한등 풀이 오류 신고]\n위치: ${ref(g)} (${key(g)})\n원문: ${vObj(g).o}\n지금 풀이: ${text(g)}\n바른 뜻: \n기기: ${navigator.userAgent}`;
  copy(body, '신고 내용을 복사했습니다');
  sheet('풀이 오류 알리기', `<p class="note">신고 내용을 복사했습니다. 아래 단추로 신고 창을 열어 붙여 넣고 「바른 뜻」을 적어 주세요. 신고가 오면 그 구절을 바로 내리고 고칩니다.</p>
    <div class="row"><a class="btn primary" href="${ISSUES}" target="_blank" rel="noopener">신고 창 열기</a></div>`);
}
async function copy(s, msg) {
  try { await navigator.clipboard.writeText(s); toast(msg); }
  catch (e) { const t = document.createElement('textarea'); t.value = s; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); toast(msg); }
}

/* ---------- 경전·품 고르기 ---------- */
$('#whereBtn').onclick = () => {
  const g = curG() ?? Math.min(S.seqPos || 0, N - 1);
  sheet('어디를 읽을까요', BOOKS.map((B, b) => {
    if (B.chapters.length === 1) return `<div class="label">${esc(B.full)}</div><div class="grid-books one"><button data-b="${b}" data-c="0" class="${b === gb[g] ? 'cur' : ''}${chapterDone(b, 0) ? ' read' : ''}">${esc(B.name)} 처음부터 (${chLen(b, 0)}구절)</button></div>`;
    return `<div class="label">${esc(B.full)}</div><div class="grid-books ch">${B.chapters.map((C, c) => `<button data-b="${b}" data-c="${c}" class="${b === gb[g] && c === gc[g] ? 'cur' : ''}${chapterDone(b, c) ? ' read' : ''}">${esc(C.name)}</button>`).join('')}</div>`;
  }).join('') + '<p class="note">초록색은 다 읽은 곳입니다.</p>', body => {
    body.onclick = e => { const x = e.target.closest('[data-b]'); if (!x) return; closeSheet(); jump(gOf(+x.dataset.b, +x.dataset.c, 0)); };
  });
};
function chapterDone(b, c) { const s = start[b][c], n = chLen(b, c); for (let i = 0; i < n; i++) if (!isRead(s + i)) return false; return true; }
function jump(g) { show('read'); setMode('seq', g); }
$$('.modes button').forEach(b => b.onclick = () => setMode(b.dataset.mode));

/* ---------- 듣기: 우리말 풀이만 읽는다(한문·빠알리는 오독 방지로 읽지 않음) ---------- */
let speaking = false, voice = null;
function pickVoice() { const vs = speechSynthesis.getVoices(); voice = vs.find(v => /ko/i.test(v.lang) && /Google|Natural|Neural|Yuna|SunHi/i.test(v.name)) || vs.find(v => /ko/i.test(v.lang)) || null; }
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
const speakText = g => text(g).replace(/\s*\(진언은[^)]*\)/, '');
function toggleSpeak() {
  if (!NATIVE && !('speechSynthesis' in window)) { toast('이 기기는 읽어 주기를 지원하지 않습니다'); return; }
  if (speaking) { stopSpeak(); toast('듣기를 멈췄습니다'); return; }
  speaking = true; speakCur();
  if (!NATIVE && !voice) toast('한국어 목소리가 없으면 기기 설정에서 한국어 음성을 내려받아 주세요');
}
let speakSeq = 0;
function speakCur() {
  const g = curG(); if (g == null) { stopSpeak(); return; }
  if (NATIVE) {
    const my = ++speakSeq;
    P.TextToSpeech.stop().catch(() => {}).then(() => P.TextToSpeech.speak({ text: speakText(g), lang: 'ko-KR', rate: +S.set.rate || 1, category: 'playback' }))
      .then(() => { if (!speaking || my !== speakSeq) return; if (S.set.auto && slides[2]) go(1); else stopSpeak(); })
      .catch(() => { if (my === speakSeq) { stopSpeak(); toast('기기 설정 > 일반 > 텍스트 음성 변환에서 한국어를 켜 주세요'); } });
    updateRail(g); return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(speakText(g));
  u.lang = 'ko-KR'; if (voice) u.voice = voice; u.rate = +S.set.rate || 1;
  u.onend = () => { if (!speaking) return; if (S.set.auto) { if (slides[2]) go(1); else stopSpeak(); } else stopSpeak(); };
  speechSynthesis.speak(u); updateRail(g);
}
function stopSpeak() {
  speaking = false; speakSeq++;
  if (NATIVE) P.TextToSpeech.stop().catch(() => {}); else try { speechSynthesis.cancel(); } catch (e) {}
  if (DATA) updateRail(curG());
}

/* ---------- 이미지 카드 ---------- */
async function shareCard(g) {
  toast('카드를 만드는 중입니다');
  try { await document.fonts.load('600 60px "Noto Serif KR"'); await document.fonts.load('700 34px "Noto Sans KR"'); } catch (e) {}
  const css = getComputedStyle(document.documentElement);
  const ACC = css.getPropertyValue('--accent').trim() || '#e8a33d', ACC2 = css.getPropertyValue('--accent-strong').trim() || '#c9852a';
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  x.fillStyle = '#0b0d12'; x.fillRect(0, 0, W, H);
  x.fillStyle = ACC2; x.fillRect(96, 150, 72, 8);
  const body = speakText(g), pad = 96, maxW = W - pad * 2;
  let size = 68, lines;
  const wrap = sz => {
    x.font = `600 ${sz}px "Noto Serif KR", serif`;
    const out = []; let line = '';
    for (const word of body.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (x.measureText(t).width <= maxW) { line = t; continue; }
      if (line) out.push(line);
      line = word;
      while (x.measureText(line).width > maxW) { let i = line.length; while (i > 1 && x.measureText(line.slice(0, i)).width > maxW) i--; out.push(line.slice(0, i)); line = line.slice(i); }
    }
    if (line) out.push(line); return out;
  };
  for (;;) { lines = wrap(size); if (lines.length * size * 1.6 < 820 || size <= 38) break; size -= 4; }
  x.fillStyle = '#e6e8ee'; x.textBaseline = 'top';
  const top = 230 + Math.max(0, (820 - lines.length * size * 1.6) / 2);
  lines.forEach((l, i) => x.fillText(l, pad, top + i * size * 1.6));
  x.font = '700 38px "Noto Sans KR", sans-serif'; x.fillStyle = ACC; x.fillText(ref(g), pad, 1110);
  x.font = '600 28px "Noto Sans KR", sans-serif'; x.fillStyle = '#8b93a7'; x.fillText('쉬운 우리말 풀이 · 한등 — 넘기며 읽는 불경', pad, 1170);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  const file = new File([blob], `handeung_${key(g)}.png`, { type: 'image/png' });
  if (NATIVE) {
    try {
      const data = cv.toDataURL('image/png').split(',')[1];
      const name = `card_${key(g)}.png`;
      await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
      const { uri } = await P.Filesystem.getUri({ path: name, directory: 'CACHE' });
      await P.Share.share({ title: ref(g), text: `${body}\n— ${ref(g)}`, files: [uri], dialogTitle: '법구 카드 보내기' });
      return;
    } catch (e) { if (/cancel/i.test(String(e && e.message))) return; }
  }
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: `${body}\n— ${ref(g)}` }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob);
  sheet('법구 카드', `<img src="${url}" alt="${esc(ref(g))} 카드" style="width:100%;border-radius:12px;border:1px solid var(--line)">
    <p class="note">휴대폰은 그림을 길게 눌러 저장하거나 공유하세요. 컴퓨터는 오른쪽 단추로 「이미지 복사」 뒤 카톡에 붙여 넣으면 됩니다.</p>
    <div class="row"><button class="btn primary" id="cardSave">그림 파일로 받기</button><button class="btn" id="cardCopy">구절 글로 복사</button></div>`, el => {
    $('#cardSave', el).onclick = () => { const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); };
    $('#cardCopy', el).onclick = () => copy(`${body}\n— ${ref(g)} (쉬운 우리말 풀이 · 한등)`, '구절을 복사했습니다');
  });
}

/* ---------- 화면 바꾸기 ---------- */
function show(v) {
  $$('.view').forEach(el => el.classList.toggle('on', el.id === 'v-' + v));
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#top').classList.toggle('hide-modes', v !== 'read');
  if (v !== 'read') stopSpeak();
  if (v === 'saved') drawSaved();
  if (v === 'log') drawLog();
  if (v === 'set') drawSet();
  if (v === 'search') setTimeout(() => $('#q').focus(), 50);
  if (v === 'read') { render(); stage.focus({ preventScroll: true }); }
}
$$('#tabs button').forEach(b => b.onclick = () => show(b.dataset.v));

/* ---------- 찾기 ---------- */
function parseRef(q) {
  const m = q.trim().replace(/\s+/g, ' ').match(/^([가-힣]+)\s*(?:제\s*)?(\d+)\s*(?:게송|게|분|번|구절|절)?$/);
  if (!m) return null;
  const nm = m[1], n = m[2];
  const b = BOOKS.findIndex(B => B.name === nm || B.abbr === nm || B.name.startsWith(nm) || (nm.length >= 2 && B.full.startsWith(nm)));
  if (b < 0) return null;
  const B = BOOKS[b];
  for (let c = 0; c < B.chapters.length; c++) {
    const C = B.chapters[c];
    if (B.id === 'dg') { if (String(C.no) === n) return { g: gOf(b, c, 0) }; continue; }
    const v = C.verses.findIndex(x => x.n === n); if (v >= 0) return { g: gOf(b, c, v) };
  }
  return { err: B.id === 'dhp' ? `법구경 ${n}게송은 아직 실리지 않았습니다. 게송은 매주 늘어납니다.` : `${B.name}에는 ${n}번이 없습니다` };
}
$('#searchForm').onsubmit = e => {
  e.preventDefault();
  const q = $('#q').value.trim(), out = $('#results'), info = $('#searchInfo');
  if (!q) { out.innerHTML = ''; return; }
  const r = parseRef(q);
  if (r && r.g != null) { jump(r.g); toast(`${ref(r.g)}로 왔습니다`); return; }
  if (r && r.err) { info.textContent = r.err; out.innerHTML = ''; return; }
  const terms = q.split(/\s+/).filter(Boolean);
  const hits = []; let total = 0;
  for (let g = 0; g < N; g++) { const V = vObj(g), t = V.t + ' ' + (V.o || '') + ' ' + (V.r || ''); if (terms.every(w => t.includes(w))) { total++; if (hits.length < 300) hits.push(g); } }
  const rx = new RegExp(terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  info.textContent = total ? `「${q}」이(가) 들어간 구절 ${total.toLocaleString()}개` : '';
  out.innerHTML = total ? hits.map(g => `<li data-g="${g}"><div class="r">${esc(ref(g))}</div><div class="t">${esc(text(g)).replace(rx, m => `<em>${m}</em>`)}</div></li>`).join('')
    : `<li class="empty">「${esc(q)}」이(가) 들어간 구절이 없습니다. 낱말을 줄이거나 「법구경 183」「반야심경 4」처럼 번호로 찾아보세요.</li>`;
};
$('#results').onclick = e => { const li = e.target.closest('li[data-g]'); if (li) jump(+li.dataset.g); };

/* ---------- 저장 ---------- */
let sf = 'all', ss = 'order';
function sortedSaved(f, s) {
  const gOfKey = {}; for (let g = 0; g < N; g++) gOfKey[key(g)] = g;
  let arr = Object.entries(S.saved).filter(([id]) => gOfKey[id] != null).map(([id, v]) => ({ g: gOfKey[id], ...v }));
  if (f !== 'all') arr = arr.filter(x => x[f]);
  arr.sort(s === 'order' ? (a, b) => a.g - b.g : (a, b) => b.t - a.t);
  return arr;
}
function drawSaved() {
  if (!DATA) return;
  const arr = sortedSaved(sf, ss);
  $('#savedList').innerHTML = arr.length ? arr.map(x => `<li data-g="${x.g}"><div class="r">${esc(ref(x.g))}
      ${x.heart ? '<span class="chip danger">합장</span>' : ''}${x.hl ? '<span class="chip warn">형광펜</span>' : ''}${x.note ? '<span class="chip info">메모</span>' : ''}</div>
      <div class="t">${esc(text(x.g))}</div>${x.note ? `<div class="m">${esc(x.note)}</div>` : ''}</li>`).join('')
    : `<li class="empty">아직 저장한 구절이 없습니다. 읽다가 마음에 닿는 구절을 두 번 누르면 합장하여 여기에 모입니다.</li>`;
  $('#scrollSaved').style.display = arr.length ? '' : 'none';
}
$('#savedFilter').onclick = e => { const b = e.target.closest('button'); if (!b) return; sf = b.dataset.f; $$('#savedFilter button').forEach(x => x.classList.toggle('on', x === b)); drawSaved(); };
$('#savedSort').onclick = e => { const b = e.target.closest('button'); if (!b) return; ss = b.dataset.s; $$('#savedSort button').forEach(x => x.classList.toggle('on', x === b)); drawSaved(); };
$('#savedList').onclick = e => { const li = e.target.closest('li[data-g]'); if (li) jump(+li.dataset.g); };
$('#scrollSaved').onclick = () => {
  const arr = sortedSaved(sf, ss); show('read');
  S.mode = 'saved'; savedList = arr.map(x => x.g); k = 0;
  $$('.modes button').forEach(b => b.classList.remove('on')); render();
};

/* ---------- 기록 ---------- */
function streak() {
  let n = 0; const d = new Date();
  if (!(S.days[dayKey(d)] || {}).n) d.setDate(d.getDate() - 1);
  while ((S.days[dayKey(d)] || {}).n) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
const bookRange = b => { const s = start[b][0]; return [s, s + BOOKS[b].chapters.reduce((a, C) => a + C.verses.length, 0)]; };
function drawLog() {
  if (!DATA) return;
  let readN = 0; for (let g = 0; g < N; g++) readN += isRead(g);
  const t = today(), wd = ['일', '월', '화', '수', '목', '금', '토'];
  const week = [...Array(7).keys()].reverse().map(i => { const d = new Date(); d.setDate(d.getDate() - i); return `<div class="${(S.days[dayKey(d)] || {}).n ? 'done' : ''}">${i ? wd[d.getDay()] : '오늘'}<i></i></div>`; }).join('');
  $('#stats').innerHTML = `<div class="stat"><b>${streak()}일</b><span>연속으로 읽은 날</span></div>
    <div class="stat"><b>${t.n.toLocaleString()}구절</b><span>오늘 읽은 구절</span></div>
    <div class="stat"><b>${Math.round(t.s / 60)}분</b><span>오늘 경전과 보낸 시간</span></div>
    <div class="stat"><b>${Object.keys(S.saved).length}개</b><span>저장한 구절</span></div>
    <div class="stat week">${week}</div>`;
  const pct = readN / N * 100;
  $('#totalBar').style.width = pct.toFixed(2) + '%';
  $('#totalText').textContent = `실린 ${N.toLocaleString()}구절 중 ${readN.toLocaleString()}구절 읽음 (${pct.toFixed(1)}%) · 법구경 게송은 매주 늘어납니다.`;
  $('#bookProgress').innerHTML = BOOKS.map((B, b) => {
    const [s, e] = bookRange(b); let r = 0; for (let g = s; g < e; g++) r += isRead(g);
    const p = r / (e - s) * 100;
    return `<li data-b="${b}" class="${r === e - s ? 'done' : ''}"><div class="n">${esc(B.name)}<span>${Math.floor(p)}%</span></div><div class="bar"><i style="width:${p.toFixed(1)}%"></i></div></li>`;
  }).join('');
}
$('#bookProgress').onclick = e => {
  const li = e.target.closest('li[data-b]'); if (!li) return; const b = +li.dataset.b;
  const [s, en] = bookRange(b); let g = s; while (g < en && isRead(g)) g++;
  jump(g < en ? g : s);
};

/* ---------- 설정 ---------- */
const FONT = [22, 26, 31, 37];
function applyFont() { document.documentElement.style.setProperty('--verse', FONT[S.set.font] + 'px'); }
function drawSet() {
  $$('#fontSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === S.set.font));
  $$('#rateSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === +S.set.rate));
  $('#optOrig').checked = S.set.orig; $('#optEn').checked = S.set.en; $('#optAuto').checked = S.set.auto;
  $('#notifyPanel').hidden = !NATIVE;
  $('#optNotify').checked = !!S.set.notify;
  $$('#notifySeg button').forEach(b => b.classList.toggle('on', b.dataset.v === (S.set.notifyAt || '07:00')));
}
$('#optNotify').onchange = e => setNotify(e.target.checked);
$('#notifySeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.set.notifyAt = b.dataset.v; drawSet(); save(); if (S.set.notify) setNotify(true); };
$('#fontSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.set.font = +b.dataset.v; applyFont(); drawSet(); save(); };
$('#rateSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.set.rate = +b.dataset.v; drawSet(); save(); };
$('#optAuto').onchange = e => { S.set.auto = e.target.checked; save(); };
$('#optOrig').onchange = e => { S.set.orig = e.target.checked; save(); };
$('#optEn').onchange = e => { S.set.en = e.target.checked; save(); };
$('#exportBtn').onclick = () => {
  saveNow();
  const json = JSON.stringify(S);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  sheet('기록 내보내기', `<p class="note">아래 단추로 파일을 받거나, 글을 복사해 메모장·카톡 「나와의 채팅」에 붙여 두세요. 새 기기에서는 「기록 가져오기」로 그 파일을 고르면 됩니다.</p>
    <div class="row"><button class="btn primary" id="bkFile">파일로 받기</button><button class="btn" id="bkCopy">글로 복사</button></div>
    <p class="note">저장한 구절 ${Object.keys(S.saved).length}개 · 기록한 날 ${Object.keys(S.days).length}일 · 크기 ${(json.length / 1024).toFixed(0)}KB</p>`, body => {
    $('#bkFile', body).onclick = async () => {
      if (NATIVE) {
        try {
          const name = `handeung_backup_${dayKey()}.json`;
          await P.Filesystem.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
          const { uri } = await P.Filesystem.getUri({ path: name, directory: 'CACHE' });
          await P.Share.share({ title: '한등 기록', files: [uri], dialogTitle: '기록 파일 보관하기(카톡 나와의 채팅·드라이브)' });
        } catch (e) { toast('공유를 닫았습니다. 「글로 복사」도 쓸 수 있습니다'); }
        return;
      }
      const a = document.createElement('a'); a.href = url; a.download = `handeung_backup_${dayKey()}.json`; a.click(); toast('파일 받기를 눌렀습니다. 안 받아지면 「글로 복사」를 쓰세요'); };
    $('#bkCopy', body).onclick = () => copy(json, '기록을 글로 복사했습니다. 안전한 곳에 붙여 두세요');
  });
};
function importText(s) {
  try {
    const o = JSON.parse(s); if (!o || o.v !== 1 || !('saved' in o)) throw 0;
    S = Object.assign(defaults(), o, { set: Object.assign(defaults().set, o.set) }); index();
    saveNow(); applyFont(); drawSet(); toast('기록을 가져왔습니다'); return true;
  } catch (err) { toast('한등 기록이 아닙니다. 「기록 내보내기」로 만든 파일이나 글을 넣어 주세요'); return false; }
}
$('#importFile').onchange = async e => { const f = e.target.files[0]; if (f) importText(await f.text()); e.target.value = ''; };
$('#pasteBtn').onclick = () => sheet('복사해 둔 기록 붙여 넣기', `<textarea id="pasteText" placeholder="「글로 복사」해 둔 기록을 여기에 붙여 넣으세요"></textarea>
  <div class="row" style="margin-top:10px"><button class="btn primary" id="pasteGo">가져오기</button></div>`, el => {
  $('#pasteGo', el).onclick = () => { if (importText($('#pasteText', el).value.trim())) closeSheet(); };
});
$('#resetRead').onclick = () => {
  const b = $('#resetRead');
  if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 지웁니다'; setTimeout(() => { b.dataset.sure = ''; b.textContent = '읽은 기록 지우기'; }, 3000); return; }
  readBits.fill(0); S.readKeys = []; S.days = {}; S.seqPos = 0; saveNow(); b.dataset.sure = ''; b.textContent = '읽은 기록 지우기'; toast('읽은 기록을 지웠습니다');
};

/* ---------- 매일 아침 법구 알림 (갤럭시 앱 전용) ---------- */
async function scheduleDaily() {
  if (!NATIVE || !P.LocalNotifications) return;
  const LN = P.LocalNotifications;
  try {
    const pend = await LN.getPending(); if (pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map(n => ({ id: n.id })) });
    if (!S.set.notify) return;
    const [hh, mm] = (S.set.notifyAt || '07:00').split(':').map(Number);
    const list = [];
    for (let i = 0; i < 30; i++) {
      const d = new Date(); d.setDate(d.getDate() + i); d.setHours(hh, mm, 0, 0);
      if (d <= new Date()) continue;
      const g = todayVerse(d);
      list.push({ id: 1000 + i, title: `오늘의 법구 · ${ref(g)}`, body: speakText(g), largeBody: speakText(g), schedule: { at: d, allowWhileIdle: true }, extra: { key: key(g) } });
    }
    await LN.schedule({ notifications: list });
  } catch (e) { console.warn('notify', e); }
}
async function setNotify(on) {
  if (on && NATIVE) {
    const p = await P.LocalNotifications.requestPermissions().catch(() => ({ display: 'denied' }));
    if (p.display !== 'granted') { toast('휴대폰 설정 > 알림에서 한등 알림을 허용해 주세요'); S.set.notify = false; drawSet(); save(); return; }
  }
  S.set.notify = on; save(); await scheduleDaily();
  toast(on ? `매일 ${S.set.notifyAt || '07:00'}에 오늘의 법구를 보내 드립니다` : '법구 알림을 껐습니다');
}
if (NATIVE && P.LocalNotifications) P.LocalNotifications.addListener('localNotificationActionPerformed', a => {
  const kk = a && a.notification && a.notification.extra && a.notification.extra.key;
  if (kk && DATA) { const [id, c, n] = kk.split('-'); const g = gByKey(id, c, n); if (g != null) { show('read'); setMode('seq', g); } }
});

/* ---------- 보내기·선물 받기·아이콘 만들기 ---------- */
const SITE = 'https://wonyul01-collab.github.io/handeung/';
const ISSUES = 'https://github.com/wonyul01-collab/handeung/issues';
const iga = n => { const c = n.charCodeAt(n.length - 1); return n + ((c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28) ? '이' : '가'); };
const UA = navigator.userAgent;
const IN_KAKAO = /KAKAOTALK/i.test(UA), IS_IOS = /iPhone|iPad|iPod/i.test(UA), IS_ANDROID = /Android/i.test(UA);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
window.addEventListener('appinstalled', () => toast('홈 화면에 한등 아이콘을 만들었습니다'));

async function sendApp() {
  const g = curG() ?? todayVerse();
  sheet('부모님께 한등 보내기', `<p class="note">받으시는 분 화면에 「<b id="fromPreview">○○</b> 보내 드린 부처님 말씀입니다」라고 나옵니다.</p>
    <input id="fromName" class="searchbar-input" style="width:100%;font-size:17px;padding:12px;border-radius:10px;background:var(--input);border:1px solid var(--line);color:var(--text)" placeholder="보내는 사람 (예: 큰아들, 막내딸)" maxlength="12" value="${esc(S.set.fromName || '')}">
    <p class="note">함께 보낼 구절: <b>${esc(ref(g))}</b></p>
    <div class="row"><button class="btn primary" id="doSend">카톡으로 보내기</button><button class="btn" id="doCopy">링크 복사</button></div>`, el => {
    const inp = $('#fromName', el), pv = $('#fromPreview', el);
    const upd = () => { pv.textContent = inp.value.trim() ? iga(inp.value.trim()) : '사랑하는 분이'; }; upd(); inp.oninput = upd;
    const link = () => {
      const name = inp.value.trim(); S.set.fromName = name; save();
      const q = new URLSearchParams({ v: key(g) }); if (name) q.set('from', name);
      return `${SITE}?${q}`;
    };
    const msg = () => `${inp.value.trim() ? iga(inp.value.trim()) + ' ' : ''}보내 드리는 오늘의 법구 한 구절이에요.\n「${speakText(g)}」 — ${ref(g)}\n\n누르면 바로 열려요. 큰 글씨로 한 구절씩 넘겨 보세요(무료·가입·광고 없음).`;
    $('#doSend', el).onclick = async () => {
      const url = link();
      try { if (NATIVE) { await P.Share.share({ title: '한등 — 오늘의 법구', text: msg(), url, dialogTitle: '부모님께 보내기' }); return; }
        if (navigator.share) { await navigator.share({ title: '한등 — 오늘의 법구', text: msg(), url }); return; } } catch (e) { if (/abort|cancel/i.test(String(e && (e.name || e.message)))) return; }
      copy(`${msg()}\n${url}`, '보낼 글과 링크를 복사했습니다. 카톡 대화방에 붙여 넣으세요');
    };
    $('#doCopy', el).onclick = () => copy(`${msg()}\n${link()}`, '보낼 글과 링크를 복사했습니다. 카톡 대화방에 붙여 넣으세요');
  });
}

async function installApp() {
  if (STANDALONE || NATIVE) { toast('이미 앱으로 쓰고 계십니다'); return; }
  if (IN_KAKAO) {
    if (IS_ANDROID) { location.href = 'intent://' + location.href.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;end'; return; }
    sheet('사파리로 열어 주세요', `<ol class="steps"><li>오른쪽 아래 <b>⋯ 또는 공유 단추</b>를 누릅니다</li><li><b>「Safari로 열기」</b>를 누릅니다</li><li>열린 화면에서 다시 이 단추를 누릅니다</li></ol>`);
    return;
  }
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null; if (r && r.outcome === 'accepted') toast('홈 화면에 한등 아이콘을 만들었습니다'); return; }
  if (IS_IOS) { sheet('아이폰 홈 화면에 아이콘 만들기', `<ol class="steps"><li>화면 아래 <b>공유 단추(네모에 위쪽 화살표)</b>를 누릅니다</li><li>아래로 내려 <b>「홈 화면에 추가」</b>를 누릅니다</li><li>오른쪽 위 <b>「추가」</b>를 누르면 끝입니다</li></ol>`); return; }
  sheet('홈 화면에 아이콘 만들기', `<ol class="steps"><li>오른쪽 위 <b>⋮ (점 세 개)</b>를 누릅니다</li><li><b>「홈 화면에 추가」</b> 또는 <b>「앱 설치」</b>를 누릅니다</li><li><b>「추가」</b>를 누르면 끝입니다</li></ol>`);
}

function showGift(fromName, g) {
  if (S.set.font < 2) { S.set.font = 2; applyFont(); save(); } // 어르신 기본: 더 크게
  $('#giftFrom').textContent = `${fromName ? iga(fromName) : '사랑하는 분이'} 보내 드린 부처님 말씀입니다`;
  $('#giftVerse').textContent = speakText(g); $('#giftRef').textContent = ref(g);
  $('#giftInstall').hidden = STANDALONE || NATIVE;
  $('#gift').hidden = false;
  $('#giftRead').onclick = () => { $('#gift').hidden = true; setMode('seq', g); };
  $('#giftInstall').onclick = installApp;
}
$('#sendApp').onclick = sendApp;
$('#installApp').onclick = installApp;

let toastT = 0;
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); }

/* ---------- 시작 ---------- */
async function boot() {
  applyFont();
  if (hintDone) $('#hint').classList.add('gone');
  try {
    DATA = await fetchJSON('data/content.json', p => { $('#loadBar').style.width = (p * 100).toFixed(0) + '%'; });
  } catch (e) {
    $('#loadingText').innerHTML = '경전 본문을 불러오지 못했습니다.<br>인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
    const b = document.createElement('button'); b.className = 'btn primary'; b.textContent = '다시 시도'; b.onclick = () => location.reload();
    $('#loading > div').appendChild(b); return;
  }
  index();
  todayList = TODAY.map(t => gByKey(...t)).filter(g => g != null);
  scheduleDaily();
  $('#loading').classList.add('gone');
  // gift / deep link: ?v=dhp-14-183&from=큰아들   or   #vdhp-14-183
  const parse = s => { const m = (s || '').match(/^([a-z]+)-(\d{1,3})-(\d{1,3})$/); return m ? gByKey(m[1], m[2], m[3]) : null; };
  const qp = new URLSearchParams(location.search);
  const gq = parse(qp.get('v')), gh = parse(location.hash.replace(/^#v/, ''));
  if (gq != null) { setMode('seq', gq); showGift((qp.get('from') || '').slice(0, 12), gq); }
  else if (gh != null) setMode('seq', gh);
  else setMode(S.mode === 'saved' ? 'seq' : S.mode);
  window.addEventListener('hashchange', () => { const g = parse(location.hash.replace(/^#v/, '')); if (g != null) jump(g); });
  stage.focus({ preventScroll: true });
}
document.addEventListener('visibilitychange', () => { if (document.hidden && DATA) saveNow(); });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
})();
