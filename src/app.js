/* Amber Zenyk — інтерфейс сторінки: каталог, фільтри, швидкий перегляд, анімації.
   Дані беруться з js/data.js (window.AZ). */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

const AZ = window.AZ;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const isDesk = () => window.innerWidth >= 900;

/* ---------------- довідники ---------------- */
const NB = '\u00a0';
const fmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NB);
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}
const items = n => `${n}${NB}${plural(n, 'виріб', 'вироби', 'виробів')}`;
const secById = Object.fromEntries(AZ.sections.map(s => [s.id, s]));
const subById = {};
AZ.sections.forEach(s => s.subs.forEach(sb => { subById[sb.id] = { ...sb, sec: s.id }; }));
const prodById = Object.fromEntries(AZ.products.map(p => [p.id, p]));
const secOf = p => subById[p.cat].sec;
const uah = p => (p.price == null ? null : p.currency === 'USD' ? p.price * AZ.USD_RATE : p.price);
function priceText(p, short) {
  if (p.price == null) return short ? 'Ціна за запитом' : 'Ціна за запитом';
  const s = p.currency === 'USD' ? `${fmt(p.price)}${NB}$` : `${fmt(p.price)}${NB}₴`;
  return (p.from ? `від${NB}` : '') + s;
}
const budgetById = Object.fromEntries(AZ.budgets.map(b => [b.id, b]));
function fitsBudget(p, bid) {
  if (!bid || bid === 'any') return true;
  const b = budgetById[bid]; const v = uah(p);
  if (v == null) return false;
  if (b.max != null && v > b.max) return false;
  if (b.min != null && v < b.min) return false;
  return true;
}
const ordered = (() => {
  const f = AZ.featured.filter(id => prodById[id]);
  return [...f.map(id => prodById[id]), ...AZ.products.filter(p => !f.includes(p.id))];
})();
const img = (id, size) => `img/p/${id}${size === 's' ? '-s' : size === 'photo' ? '-photo' : ''}.webp`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const icon = (id, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

/* ---------------- плавне гортання (лише ПК) ---------------- */
let lenis = null;
if (fine && !reduce) {
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
function scrollToEl(el, offset) {
  if (!el) return;
  const hh = parseFloat(getComputedStyle(root).getPropertyValue('--hh')) || 64;
  const off = offset != null ? offset : -(hh - 2);
  if (lenis) lenis.scrollTo(el, { offset: off, duration: 1.4, easing: t => 1 - Math.pow(1 - t, 4) });
  else {
    const y = el.getBoundingClientRect().top + window.scrollY + off;
    window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
  }
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented) return;
  const id = a.getAttribute('href').slice(1);
  if (!id || id.startsWith('p/')) return;
  const target = id === 'top' ? document.body : document.getElementById(id);
  if (!target) return;
  e.preventDefault();
  closeMenu();
  if (id === 'top') { lenis ? lenis.scrollTo(0, { duration: 1.4 }) : window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); return; }
  scrollToEl(target);
});

/* ---------------- шапка і меню ---------------- */
const hdr = $('#hdr');
let lastY = window.scrollY;
function onScrollHeader() {
  const y = window.scrollY;
  hdr.classList.toggle('scrolled', y > 24);
  const hide = y > window.innerHeight * 0.9 && y > lastY + 4 && !menuOpen;
  const show = y < lastY - 4 || y < window.innerHeight * 0.9;
  if (hide) { hdr.classList.add('hidden'); root.classList.add('hdr-hidden'); }
  else if (show) { hdr.classList.remove('hidden'); root.classList.remove('hdr-hidden'); }
  lastY = y;
}
window.addEventListener('scroll', onScrollHeader, { passive: true });
onScrollHeader();

const menu = $('#menu'), menuBtn = $('.menu-btn');
let menuOpen = false;
function openMenu() {
  menuOpen = true;
  menu.hidden = false;
  requestAnimationFrame(() => menu.classList.add('open'));
  menuBtn.setAttribute('aria-expanded', 'true');
  menuBtn.setAttribute('aria-label', 'Закрити меню');
  hdr.classList.add('scrolled');
  lenis && lenis.stop();
  document.body.style.overflow = 'hidden';
}
function closeMenu() {
  if (!menuOpen) return;
  menuOpen = false;
  menu.classList.remove('open');
  menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.setAttribute('aria-label', 'Відкрити меню');
  document.body.style.overflow = '';
  lenis && lenis.start();
  setTimeout(() => { if (!menuOpen) menu.hidden = true; }, 400);
  onScrollHeader();
}
menuBtn.addEventListener('click', () => (menuOpen ? closeMenu() : openMenu()));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen) { closeMenu(); menuBtn.focus(); } });

/* ---------------- велике слово на першому екрані: підгонка під ширину ---------------- */
const heroWord = $('.hero-word');
function fitWord() {
  if (!heroWord) return;
  const w = $('.w-base', heroWord);
  heroWord.style.fontSize = '';
  const base = parseFloat(getComputedStyle(heroWord).fontSize);
  const cur = w.getBoundingClientRect().width;
  if (!cur) return;
  const wide = innerWidth >= 900;
  let fs = base * (heroWord.clientWidth * (wide ? 0.97 : 0.96)) / cur;
  const vis = heroWord.parentElement.clientHeight;
  fs = Math.min(fs, vis * (wide ? 0.62 : 0.5));
  heroWord.style.fontSize = fs.toFixed(1) + 'px';
  window.dispatchEvent(new Event('az:wordfit'));
}
if (heroWord) {
  const cs = getComputedStyle(heroWord);
  const spec = `${cs.fontWeight} 100px ${cs.fontFamily}`;
  (document.fonts ? document.fonts.load(spec, 'БУРШТИН').catch(() => {}) : Promise.resolve()).then(fitWord);
  let ft = 0;
  window.addEventListener('resize', () => { clearTimeout(ft); ft = setTimeout(fitWord, 120); });
}

/* ---------------- контакти, рік, відлік ---------------- */
$$('[data-phone]').forEach(el => { el.textContent = AZ.contacts.phone; });
$$('[data-phone-link]').forEach(el => { el.href = AZ.contacts.phoneHref; });
$$('[data-social]').forEach(el => { const u = AZ.contacts[el.dataset.social]; if (u) el.href = u; else el.remove(); });
$$('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });
(function countdown() {
  const now = new Date();
  const ny = new Date(now.getFullYear() + 1, 0, 1);
  const days = Math.ceil((ny - now) / 864e5);
  let html;
  if (now.getMonth() === 0 && now.getDate() <= 14) html = 'З Новим роком!';
  else if (days <= 45) html = `До Нового року <b>${days}</b>${NB}${plural(days, 'день', 'дні', 'днів')}`;
  else html = 'Подарунки з бурштину';
  $$('[data-days-text]').forEach(el => { el.innerHTML = html; });
})();

/* ---------------- демо-кнопки ---------------- */
const toast = $('[data-toast]');
let toastT = 0;
function showToast(msg) {
  toast.innerHTML = `<b>Демо-версія</b>${esc(msg)}`;
  toast.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => toast.classList.remove('show'), 3200);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-demo]');
  if (b) { e.preventDefault(); showToast(b.dataset.demo); }
});

/* =========================================================
   КАТАЛОГ
   ========================================================= */
const state = { sec: null, sub: null, price: 'any', limit: 0 };
const PAGE = () => (window.innerWidth >= 1180 ? 12 : window.innerWidth >= 760 ? 9 : 8);
const el = {
  cats: $('[data-cats]'), subs: $('[data-subs]'), price: $('[data-price]'), reset: $('[data-reset]'),
  count: $('[data-count]'), grid: $('[data-grid]'), soon: $('[data-soon]'), empty: $('[data-empty]'),
  more: $('[data-more]'), toolbar: $('.toolbar'), heroIndex: $('[data-hero-index]'), budgets: $('[data-budgets]'),
};

function filtered(s = state) {
  return ordered.filter(p => {
    if (s.sec && secOf(p) !== s.sec) return false;
    if (s.sub && p.cat !== s.sub) return false;
    return fitsBudget(p, s.price);
  });
}
const countIn = (secId) => AZ.products.filter(p => secOf(p) === secId).length;

function renderCats() {
  el.cats.innerHTML = AZ.sections.map(s => {
    const n = countIn(s.id);
    const media = s.soon
      ? '<span class="cat-fur" aria-hidden="true"><img src="img/fur.webp" alt="" loading="lazy"></span>'
      : `<span class="cat-media" aria-hidden="true">${s.cover.map(id => `<img src="${img(id, 's')}" alt="" loading="lazy">`).join('')}</span>`;
    return `<button class="cat" type="button" data-sec="${s.id}" aria-pressed="false">
      ${media}${s.soon ? '<span class="soon-tag">Скоро</span>' : ''}
      <span class="cat-name">${esc(s.name)}</span>
      <span class="cat-meta">${s.soon ? esc(s.note) : `${esc(s.note)} · ${n}`}</span>
    </button>`;
  }).join('');
}
function renderMenuCats() {
  const box = $('[data-menu-cats]'); if (!box) return;
  box.innerHTML = AZ.sections.map(s => `<a class="mc" href="#catalog" data-sec="${s.id}">
      ${s.soon ? '<span class="mc-img mc-fur"></span>' : `<img class="mc-img" src="${img(s.cover[0], 's')}" alt="" loading="lazy">`}
      <span class="mc-t">${esc(s.name)}</span>
      <span class="mc-c">${s.soon ? '<span class="soon-tag">скоро</span>' : countIn(s.id)}</span>
    </a>`).join('');
  box.addEventListener('click', e => {
    const a = e.target.closest('[data-sec]'); if (!a) return;
    e.preventDefault();
    closeMenu();
    setFilter({ sec: a.dataset.sec, price: 'any' }, { scroll: true });
  });
}
function renderHeroIndex() {
  el.heroIndex.innerHTML = AZ.sections.map((s, i) => {
    const n = countIn(s.id);
    return `<a class="hx" href="#catalog" data-sec="${s.id}">
      <span class="n">0${i + 1}</span>
      <span class="t">${esc(s.name)}</span>
      <span class="c">${s.soon ? '<span class="soon-tag">скоро</span>' : items(n)}</span>
      ${icon('arrow', 'ic ar')}
      ${s.soon ? '' : `<img src="${img(s.cover[0], 's')}" alt="" loading="lazy">`}
    </a>`;
  }).join('');
}
function renderSubs() {
  const list = state.sec ? secById[state.sec].subs.map(sb => subById[sb.id]) : Object.values(subById);
  const base = { ...state, sub: null };
  const all = filtered(base).length;
  const chips = [`<button class="chip" type="button" data-sub="" aria-pressed="${!state.sub}">${state.sec ? 'Усі' : 'Усі вироби'} <i>${all}</i></button>`];
  for (const sb of list) {
    const n = filtered({ ...state, sec: sb.sec, sub: sb.id }).length;
    if (!n && state.price !== 'any') continue;
    chips.push(`<button class="chip" type="button" data-sub="${sb.id}" aria-pressed="${state.sub === sb.id}">${esc(sb.name)} <i>${n}</i></button>`);
  }
  el.subs.innerHTML = secById[state.sec] && secById[state.sec].soon ? '' : chips.join('');
  const active = el.subs.querySelector('[aria-pressed="true"]');
  if (active && active.dataset.sub) {
    const r = active.offsetLeft - el.subs.clientWidth / 2 + active.clientWidth / 2;
    el.subs.scrollTo({ left: Math.max(0, r), behavior: 'smooth' });
  } else el.subs.scrollLeft = 0;
}
function renderPrice() {
  const base = { ...state, price: 'any' };
  const opts = [`<option value="any">Будь-яка ціна</option>`];
  for (const b of AZ.budgets) {
    const n = filtered({ ...base, price: b.id }).length;
    opts.push(`<option value="${b.id}"${n ? '' : ' disabled'}>${b.label.replace(' ', NB)} · ${n}</option>`);
  }
  el.price.innerHTML = opts.join('');
  el.price.value = state.price;
  const b = AZ.budgets.find(x => x.id === state.price);
  const face = $('[data-price-face]');
  if (face) face.textContent = !b ? 'Ціна' : b.max ? `до${NB}${b.max / 1000}${NB}тис.` : `від${NB}${b.min / 1000}${NB}тис.`;
  el.price.parentElement.classList.toggle('on', !!b);
}

function cardHTML(p) {
  const sub = subById[p.cat];
  const ask = p.price == null;
  const label = `${p.name}, ${priceText(p)}`;
  return `<a class="card${p.art ? ' is-art' : ''}" href="#p/${p.id}" data-id="${p.id}" aria-label="${esc(label)}">
    <div class="card-stage">
      ${p.isNew ? '<span class="card-badge"><span>Новинка</span></span>' : ''}
      <img class="card-img" src="${img(p.id, 's')}" alt="${esc(p.name)}" loading="lazy" decoding="async">
      <span class="card-view" aria-hidden="true">${icon('arrow-ur')}</span>
    </div>
    <div class="card-info">
      <p class="card-cat">${esc(sub.name)}</p>
      <h3 class="card-name">${esc(p.name)}</h3>
      <p class="card-price${ask ? ' ask' : ''}">${priceText(p)}</p>
    </div>
  </a>`;
}

let cardIO = null;
function observeCards(cards) {
  if (reduce || !('IntersectionObserver' in window)) { cards.forEach(c => c.classList.add('in')); return; }
  if (!cardIO) {
    cardIO = new IntersectionObserver(entries => {
      const show = entries.filter(en => en.isIntersecting).map(en => en.target);
      show.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      show.forEach((c, i) => {
        c.style.transitionDelay = `${Math.min(i, 8) * 55}ms`;
        c.classList.add('in');
        cardIO.unobserve(c);
        setTimeout(() => { c.style.transitionDelay = ''; c.classList.remove('pre'); }, 1200 + i * 55);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
  }
  cards.forEach(c => { c.classList.add('pre'); cardIO.observe(c); });
}

function renderGrid({ append = false } = {}) {
  const sec = state.sec && secById[state.sec];
  const isSoon = sec && sec.soon;
  el.soon.hidden = !isSoon;
  el.toolbar.querySelector('.select').hidden = !!isSoon;
  if (isSoon) {
    el.grid.innerHTML = ''; el.empty.hidden = true; el.more.hidden = true;
    el.count.textContent = 'Нова колекція готується';
    return;
  }
  const list = filtered();
  const shown = list.slice(0, state.limit);
  el.empty.hidden = list.length > 0;
  if (append) {
    const have = el.grid.children.length;
    const tmp = document.createElement('div');
    tmp.innerHTML = shown.slice(have).map(cardHTML).join('');
    const fresh = [...tmp.children];
    fresh.forEach(c => el.grid.appendChild(c));
    observeCards(fresh);
  } else {
    el.grid.innerHTML = shown.map(cardHTML).join('');
    observeCards([...el.grid.children]);
  }
  el.more.hidden = shown.length >= list.length;
  el.more.querySelector('span').textContent = `Показати ще ${Math.min(PAGE(), list.length - shown.length)}`;
  el.count.textContent = list.length
    ? (shown.length < list.length ? `Показано ${shown.length} з ${list.length}` : items(list.length))
    : '';
}

function syncControls() {
  $$('.cat', el.cats).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sec === state.sec)));
  el.reset.hidden = !(state.sec || state.sub || state.price !== 'any');
  renderSubs();
  renderPrice();
}
function writeURL() {
  const q = new URLSearchParams();
  const keep = new URLSearchParams(location.search);
  for (const k of ['word', 'wstyle', 'font']) if (keep.get(k)) q.set(k, keep.get(k));
  if (state.sec) q.set('cat', state.sec);
  if (state.sub) q.set('sub', state.sub);
  if (state.price !== 'any') q.set('price', state.price);
  const qs = q.toString();
  const url = location.pathname + (qs ? `?${qs}` : '') + location.hash;
  history.replaceState(history.state, '', url);
}
let gridAnim = null;
function setFilter(patch, { scroll = false } = {}) {
  Object.assign(state, patch);
  if (patch.sec !== undefined && patch.sub === undefined) state.sub = null;
  state.limit = PAGE();
  syncControls();
  writeURL();
  const swap = () => { renderGrid(); gsap.set(el.grid, { opacity: 1 }); };
  if (gridAnim) gridAnim.kill();
  if (reduce || !el.grid.children.length) swap();
  else gridAnim = gsap.to(el.grid, { opacity: 0, duration: 0.18, ease: 'power1.out', onComplete: swap });
  if (scroll) scrollToEl($('#catalog .cats'), -((parseFloat(getComputedStyle(root).getPropertyValue('--hh')) || 64) + 16));
  requestAnimationFrame(() => ScrollTrigger.refresh());
}

el.cats.addEventListener('click', e => {
  const b = e.target.closest('.cat'); if (!b) return;
  const id = b.dataset.sec;
  setFilter({ sec: state.sec === id ? null : id });
});
el.subs.addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  const sub = b.dataset.sub || null;
  setFilter(sub ? { sec: subById[sub].sec, sub } : { sub: null });
});
el.price.addEventListener('change', () => setFilter({ price: el.price.value, sub: state.sub, sec: state.sec }));
el.reset.addEventListener('click', () => setFilter({ sec: null, sub: null, price: 'any' }));
$('[data-reset-price]').addEventListener('click', () => setFilter({ price: 'any', sec: state.sec, sub: state.sub }));
el.more.addEventListener('click', () => { state.limit += PAGE(); renderGrid({ append: true }); ScrollTrigger.refresh(); });
el.heroIndex.addEventListener('click', e => {
  const a = e.target.closest('[data-sec]'); if (!a) return;
  e.preventDefault();
  setFilter({ sec: a.dataset.sec, price: 'any' }, { scroll: true });
});

// липка панель фільтрів
function checkStuck() {
  const top = parseFloat(getComputedStyle(el.toolbar).top) || 0;
  const r = el.toolbar.getBoundingClientRect();
  const cat = $('#catalog').getBoundingClientRect();
  el.toolbar.classList.toggle('stuck', r.top <= top + 1 && cat.bottom > r.bottom + 40);
}
let stuckT = 0;
window.addEventListener('scroll', () => {
  checkStuck();
  clearTimeout(stuckT);
  stuckT = setTimeout(checkStuck, 160);
}, { passive: true });
el.toolbar.addEventListener('transitionend', checkStuck);
checkStuck();

// світло під курсором на картках
if (fine) {
  el.grid.addEventListener('pointermove', e => {
    const st = e.target.closest('.card-stage'); if (!st) return;
    const r = st.getBoundingClientRect();
    st.style.setProperty('--mx', `${((e.clientX - r.left) / r.width * 100).toFixed(1)}%`);
    st.style.setProperty('--my', `${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`);
  });
}

/* ---------------- подарунки за бюджетом ---------------- */
function renderBudgets() {
  el.budgets.innerHTML = AZ.budgets.map(b => {
    const list = ordered.filter(p => fitsBudget(p, b.id) && !p.art);
    const pick = [];
    const seen = new Set();
    for (const p of [...list].sort((x, y) => uah(y) - uah(x))) { const s = p.cat; if (!seen.has(s)) { pick.push(p); seen.add(s); } if (pick.length === 3) break; }
    for (const p of list) { if (pick.length >= 3) break; if (!pick.includes(p)) pick.push(p); }
    const n = AZ.products.filter(p => fitsBudget(p, b.id)).length;
    return `<button class="budget" type="button" data-budget="${b.id}" data-reveal>
      <span class="budget-fan" aria-hidden="true">${pick.map(p => `<img src="${img(p.id, 's')}" alt="" loading="lazy">`).join('')}</span>
      <span class="budget-sum">${b.label.replace(' ', NB)}</span>
      <span class="budget-note">${esc(b.note)} · ${n}${NB}${plural(n, 'ідея', 'ідеї', 'ідей')}</span>
      <span class="budget-go">Дивитися ${icon('arrow')}</span>
    </button>`;
  }).join('');
}
el.budgets.addEventListener('click', e => {
  const b = e.target.closest('[data-budget]'); if (!b) return;
  setFilter({ sec: null, sub: null, price: b.dataset.budget }, { scroll: true });
});

/* =========================================================
   ШВИДКИЙ ПЕРЕГЛЯД
   ========================================================= */
const qv = $('[data-qv]');
const q = {
  stage: $('[data-qv-stage]'), img: $('[data-qv-img]'), cat: $('[data-qv-cat]'), title: $('[data-qv-title]'),
  price: $('[data-qv-price]'), desc: $('[data-qv-desc]'), specs: $('[data-qv-specs]'), pos: $('[data-qv-pos]'),
  thumbs: { studio: $('[data-qv-thumb="studio"]'), photo: $('[data-qv-thumb="photo"]') },
  views: $$('.qv-views button'),
};
let qvList = [], qvIndex = 0, qvView = 'studio', qvPushed = false, qvReturn = null;

function fillQV(p, dir = 0) {
  const sub = subById[p.cat], sec = secById[sub.sec];
  q.cat.textContent = `${sec.name} · ${sub.name}`;
  q.title.textContent = p.name;
  if (p.price == null) { q.price.textContent = 'Ціна за запитом'; q.price.classList.add('ask'); }
  else {
    q.price.classList.remove('ask');
    q.price.innerHTML = esc(priceText(p)) + (p.currency === 'USD' ? `<small>≈${NB}${fmt(uah(p))}${NB}₴</small>` : '');
  }
  q.desc.textContent = p.desc;
  const specs = [['Розділ', sub.name], ['Матеріал', p.material || sec.material]];
  if (p.tone) specs.push(['Відтінок', p.tone]);
  if (p.weight) specs.push(['Вага', `${p.weight}${NB}г`]);
  q.specs.innerHTML = specs.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  q.thumbs.studio.src = img(p.id, 's');
  q.thumbs.photo.src = img(p.id, 'photo');
  q.pos.textContent = qvList.length > 1 ? `${qvIndex + 1} / ${qvList.length}` : '';
  q.stage.classList.toggle('is-art', !!p.art);
  setView('studio', dir);
  const nav = qvList.length > 1;
  $('[data-qv-prev]').hidden = !nav; $('[data-qv-next]').hidden = !nav;
}
function setView(v, dir = 0) {
  qvView = v;
  const p = qvList[qvIndex];
  q.views.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  const src = v === 'photo' ? img(p.id, 'photo') : img(p.id);
  q.stage.classList.toggle('is-photo', v === 'photo');
  if (reduce || !qv.open) { q.img.src = src; q.img.alt = p.name; return; }
  q.stage.classList.add('swap');
  setTimeout(() => {
    q.img.src = src; q.img.alt = p.name;
    const done = () => requestAnimationFrame(() => q.stage.classList.remove('swap'));
    if (q.img.complete) done(); else { q.img.onload = done; q.img.onerror = done; }
  }, 180);
}
q.views.forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));

function openQV(id, list) {
  const p = prodById[id]; if (!p) return;
  qvList = list && list.length ? list : filtered().length ? filtered() : ordered;
  qvIndex = Math.max(0, qvList.findIndex(x => x.id === id));
  if (qvIndex < 0 || qvList[qvIndex].id !== id) { qvList = ordered; qvIndex = ordered.findIndex(x => x.id === id); }
  const wasOpen = qv.open;
  if (!wasOpen) qvReturn = document.activeElement;
  fillQV(p);
  if (!wasOpen) {
    qv.showModal();
    $('.qv-in', qv).focus({ preventScroll: true });
    lenis && lenis.stop();
    document.body.style.overflow = 'hidden';
  }
  const h = `#p/${id}`;
  if (location.hash !== h) {
    if (!qvPushed) { history.pushState({ qv: true }, '', location.pathname + location.search + h); qvPushed = true; }
    else history.replaceState({ qv: true }, '', location.pathname + location.search + h);
  }
}
function stepQV(d) {
  if (qvList.length < 2) return;
  qvIndex = (qvIndex + d + qvList.length) % qvList.length;
  const p = qvList[qvIndex];
  fillQV(p, d);
  history.replaceState({ qv: true }, '', location.pathname + location.search + `#p/${p.id}`);
}
function closeQV(fromPop) {
  if (!qv.open) return;
  qv.close();
}
qv.addEventListener('close', () => {
  document.body.style.overflow = '';
  lenis && lenis.start();
  if (qvPushed) { qvPushed = false; if (location.hash.startsWith('#p/')) history.back(); }
  else if (location.hash.startsWith('#p/')) history.replaceState(null, '', location.pathname + location.search);
  if (qvReturn && qvReturn.focus) qvReturn.focus({ preventScroll: true });
});
$('[data-qv-close]').addEventListener('click', () => closeQV());
$('[data-qv-prev]').addEventListener('click', () => stepQV(-1));
$('[data-qv-next]').addEventListener('click', () => stepQV(1));
qv.addEventListener('click', e => { if (e.target === qv) closeQV(); });
qv.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight') stepQV(1);
  if (e.key === 'ArrowLeft') stepQV(-1);
});
(function swipe() {
  let sx = 0, sy = 0, on = false;
  q.stage.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; on = true; }, { passive: true });
  q.stage.addEventListener('touchend', e => {
    if (!on) return; on = false;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) stepQV(dx < 0 ? 1 : -1);
  }, { passive: true });
})();
window.addEventListener('popstate', () => {
  const m = location.hash.match(/^#p\/(.+)$/);
  if (m && prodById[m[1]]) { if (!qv.open) openQV(m[1]); }
  else if (qv.open) { qvPushed = false; qv.close(); }
});
el.grid.addEventListener('click', e => {
  const c = e.target.closest('.card'); if (!c) return;
  e.preventDefault();
  openQV(c.dataset.id, filtered());
});

/* =========================================================
   ДЕКОР: гірлянда, гори, сніг
   ========================================================= */
function garland() {
  const svg = $('[data-garland]'); if (!svg) return;
  const W = svg.clientWidth || window.innerWidth, H = svg.clientHeight || 100;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const spans = Math.max(2, Math.round(W / 300));
  const seg = W / spans;
  let wire = '', bulbs = '';
  let k = 0;
  for (let s = 0; s < spans; s++) {
    const x0 = s * seg, x1 = x0 + seg, sag = H * (0.55 + 0.15 * Math.sin(s * 1.7));
    const y0 = 6, mid = y0 + sag;
    wire += `M${x0.toFixed(1)} ${y0} Q${((x0 + x1) / 2).toFixed(1)} ${(y0 + sag * 2 - 6).toFixed(1)} ${x1.toFixed(1)} ${y0} `;
    const n = Math.max(4, Math.round(seg / 46));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * ((x0 + x1) / 2) + t * t * x1;
      const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (y0 + sag * 2 - 6) + t * t * y0;
      const cool = (k % 5) === 2;
      bulbs += `<g class="bulb${cool ? ' cool' : ''}" style="animation-delay:${((k * 0.37) % 3.4).toFixed(2)}s"><line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y + 7).toFixed(1)}" class="wire"/><circle class="bulb-glow" cx="${x.toFixed(1)}" cy="${(y + 12).toFixed(1)}" r="11" fill="#000"/><circle class="bulb-core" cx="${x.toFixed(1)}" cy="${(y + 12).toFixed(1)}" r="3.6" fill="#000"/></g>`;
      k++;
    }
    void mid;
  }
  svg.innerHTML = `<path class="wire" d="${wire}"/>${bulbs}`;
}
function mountains() {
  const svg = $('[data-mountains]'); if (!svg) return;
  const W = 1440, H = 360;
  let rs = 7;
  const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
  function ridge(base, amp, steps, rough) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * W;
      const y = base - amp * (0.55 + 0.45 * Math.sin(i * 0.9 + rnd() * 2)) * (0.6 + rnd() * rough);
      pts.push([x, y]);
    }
    return pts;
  }
  const far = ridge(170, 110, 14, 0.8), near = ridge(270, 90, 10, 0.7);
  const path = pts => `M0 ${H} L${pts.map(p => `${p[0].toFixed(0)} ${p[1].toFixed(0)}`).join(' L')} L${W} ${H}Z`;
  const caps = far.filter((p, i) => i > 0 && i < far.length - 1 && p[1] < 110).map(p => `M${p[0] - 26} ${p[1] + 22} L${p[0]} ${p[1]} L${p[0] + 24} ${p[1] + 20} L${p[0] + 10} ${p[1] + 16} L${p[0]} ${p[1] + 24} L${p[0] - 12} ${p[1] + 15}Z`).join(' ');
  let lights = '';
  for (let i = 0; i < 26; i++) {
    const x = 380 + rnd() * 700, y = 300 + rnd() * 50;
    lights += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(1 + rnd() * 1.4).toFixed(1)}" style="opacity:${(0.4 + rnd() * 0.6).toFixed(2)}"/>`;
  }
  svg.innerHTML = `<path class="far" d="${path(far)}"/><path class="snowcap" d="${caps}"/><path class="near" d="${path(near)}"/><g class="lights">${lights}</g>`;
}
function visitSnow() {
  const c = $('[data-snow]'); if (!c || reduce) return;
  const ctx = c.getContext('2d');
  let W = 0, H = 0, dpr = 1, on = false, raf = 0;
  const flakes = Array.from({ length: window.innerWidth < 700 ? 60 : 120 }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 2.2, s: 0.2 + Math.random() * 0.6, p: Math.random() * 6 }));
  function size() { dpr = Math.min(2, window.devicePixelRatio || 1); W = c.clientWidth; H = c.clientHeight; c.width = W * dpr; c.height = H * dpr; }
  function tick(t) {
    raf = 0; if (!on) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (const f of flakes) {
      f.y += f.s * 0.0009 * (1 + f.r * 0.3);
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      const x = (f.x + Math.sin(t / 1600 + f.p) * 0.01) * W;
      ctx.globalAlpha = 0.25 + f.r * 0.18;
      ctx.beginPath(); ctx.arc(x, f.y * H, f.r, 0, Math.PI * 2); ctx.fill();
    }
    raf = requestAnimationFrame(tick);
  }
  size(); window.addEventListener('resize', size);
  new IntersectionObserver(([en]) => { on = en.isIntersecting; if (on && !raf) raf = requestAnimationFrame(tick); }).observe(c);
}

/* =========================================================
   АНІМАЦІЇ
   ========================================================= */
function splitWords(node) {
  // обгортає кожне слово, зберігаючи <em>
  const walk = n => {
    [...n.childNodes].forEach(ch => {
      if (ch.nodeType === 3) {
        const parts = ch.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        parts.forEach(t => {
          if (!t) return;
          if (/^\s+$/.test(t)) { frag.appendChild(document.createTextNode(' ')); return; }
          const w = document.createElement('span'); w.className = 'split-line';
          w.style.display = 'inline-block';
          const i = document.createElement('span'); i.textContent = t;
          w.appendChild(i); frag.appendChild(w);
        });
        ch.replaceWith(frag);
      } else if (ch.nodeType === 1) walk(ch);
    });
  };
  walk(node);
  return $$('.split-line > span', node);
}
function setupReveals() {
  if (reduce) { $$('[data-reveal]').forEach(e => e.classList.add('in')); return; }
  $$('[data-split]').forEach(h => {
    const words = splitWords(h);
    gsap.set(words, { yPercent: 110 });
    ScrollTrigger.create({
      trigger: h, start: 'top 88%', once: true,
      onEnter: () => gsap.to(words, { yPercent: 0, duration: 1.1, ease: 'expo.out', stagger: 0.05 }),
    });
  });
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.classList.add('in');
      io.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  $$('[data-reveal]').forEach((e, i) => {
    const sib = e.parentElement ? [...e.parentElement.children].filter(x => x.hasAttribute('data-reveal')).indexOf(e) : 0;
    if (sib > 0) e.style.transitionDelay = `${Math.min(sib, 6) * 80}ms`;
    io.observe(e);
  });

  // маніфест: слова «загоряються» під час гортання
  const man = $('[data-manifest]');
  if (man) {
    const words = man.textContent.trim().split(/\s+/);
    man.innerHTML = words.map(w => `<span class="wd">${esc(w)}</span>`).join(' ');
    const spans = $$('.wd', man);
    ScrollTrigger.create({
      trigger: man, start: 'top 82%', end: 'bottom 45%', scrub: true,
      onUpdate: self => {
        const n = Math.round(self.progress * spans.length);
        spans.forEach((s, i) => s.classList.toggle('on', i < n));
      },
    });
  }

  // перший екран: при гортанні велике слово й текст відпливають
  if (isDesk()) {
    gsap.to('.hero-word', { yPercent: -36, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
    gsap.to('.hero-bottom', { y: -80, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: '70% top', scrub: true } });
  }
}

/* перший екран з'являється, коли 3D готове (або за 2,2 с, якщо ні) */
let introDone = false;
function intro() {
  if (introDone) return;
  introDone = true;
  root.classList.add('intro-done');
}
window.addEventListener('hero:ready', () => setTimeout(intro, 120));
setTimeout(intro, 2200);

/* ---------------- старт ---------------- */
function readURL() {
  const p = new URLSearchParams(location.search);
  const sec = p.get('cat'), sub = p.get('sub'), price = p.get('price');
  if (sec && secById[sec]) state.sec = sec;
  if (sub && subById[sub]) { state.sub = sub; state.sec = subById[sub].sec; }
  if (price && budgetById[price]) state.price = price;
}
readURL();
renderCats();
renderHeroIndex();
renderMenuCats();
renderBudgets();
state.limit = PAGE();
syncControls();
renderGrid();
garland();
mountains();
visitSnow();
setupReveals();
let rT = 0;
window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { garland(); ScrollTrigger.refresh(); }, 200); });
(function deepLink() {
  const m = location.hash.match(/^#p\/(.+)$/);
  if (m && prodById[m[1]]) { qvPushed = false; openQV(m[1], filtered()); }
})();
