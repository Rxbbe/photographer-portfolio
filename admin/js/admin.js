'use strict';
/* Admin — Arnoud Bex
 * Eén pagina met hash-routes:
 *   #/                 Overzicht
 *   #/portfolio        Alle categorieën
 *   #/portfolio/:id    Categorie, evenement of subcategorie (foto's + onderdelen)
 *   #/prive            Privé galerijen
 *   #/prive/:id        Eén privé galerij
 *   #/berichten        Contactberichten
 *   #/instellingen     Website-instellingen
 */

// ── Iconen ────────────────────────────────────────────────────────────────────
const ICONS = {
  home: 'M4 13h6a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1zm0 8h6a1 1 0 0 0 1-1v-4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1zm10 0h6a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1zM13 4v4a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1z',
  photos: 'M22 16V4c0-1.1-.9-2-2-2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2zm-11-4 2.03 2.71L16 11l4 5H8l3-4zM2 6v14c0 1.1.9 2 2 2h14v-2H4V6H2z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  mail: 'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.920 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  logout: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  external: 'M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  upload: 'M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z',
  grip: 'M9 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm-6 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  more: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  star: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.830 1.83 3.75 3.75 1.83-1.83z',
  copy: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z',
  refresh: 'M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
  chevron: 'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  hidden: 'M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46A11.804 11.804 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  calendar: 'M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7z',
  folder: 'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
  select: 'M3 5h2V3c-1.1 0-2 .9-2 2zm0 8h2v-2H3v2zm4 8h2v-2H7v2zM3 9h2V7H3v2zm10-6h-2v2h2V3zm6 0v2h2c0-1.1-.9-2-2-2zM5 21v-2H3c0 1.1.9 2 2 2zm-2-4h2v-2H3v2zM9 3H7v2h2V3zm2 18h2v-2h-2v2zm8-8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2zm0-12h2V7h-2v2zm0 8h2v-2h-2v2zm-4 4h2v-2h-2v2zm0-16h2V3h-2v2zM7 17h10V7H7v10zm2-8h6v6H9V9z',
  image: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  reply: 'M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z',
};
const icon = name => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

// ── Kleine hulpfuncties ───────────────────────────────────────────────────────
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = str => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fotos = n => plural(n, 'foto', "foto's");
const thumbOf = p => p.thumb_url || p.url || (p.filename ? '/uploads/' + p.filename : '');
const isTouch = () => matchMedia('(hover: none)').matches;

function formatDateShort(str) {
  if (!str) return '';
  const d = new Date(str + 'T00:00:00');
  return isNaN(d) ? str : d.toLocaleDateString('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' });
}
function formatDateTime(str) {
  if (!str) return '';
  return new Date(str).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function randomCode() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(10);
  crypto.getRandomValues(buf);
  return [...buf].map(n => chars[n % chars.length]).join('');
}
async function copyText(text, msg = 'Gekopieerd') {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { window.prompt('Kopieer deze tekst:', text); }
}

// ── API ───────────────────────────────────────────────────────────────────────
let token = localStorage.getItem('admin_token');

async function api(method, url, body) {
  const opts = { method, headers: { Authorization: `Bearer ${token}` } };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try { res = await fetch(url, opts); }
  catch { return { error: 'Geen verbinding met de server' }; }
  if (res.status === 401) { logout(); return { error: 'Niet ingelogd' }; }
  const data = await res.json().catch(() => null);
  if (!res.ok) return { error: data?.error || `Fout (${res.status})` };
  return data;
}

async function withConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const i = index++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

// Grote foto's eerst in de browser verkleinen: sneller uploaden, zeker op mobiel.
async function resizeImage(file, maxPx = 2500, quality = 0.88) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  return new Promise(resolve => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      if (img.width <= maxPx && img.height <= maxPx) { resolve(file); return; }
      const scale = maxPx / Math.max(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        blob => resolve(blob ? new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }) : file),
        'image/jpeg', quality
      );
    };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); resolve(file); };
    img.src = objectUrl;
  });
}

async function uploadFile(file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/admin/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.error) throw new Error(data?.error || 'Upload mislukt');
  return { url: data.url, thumbUrl: data.thumbUrl || '', width: data.width, height: data.height };
}

async function directUpload(files, onProgress) {
  let done = 0;
  return withConcurrency(Array.from(files), 4, async file => {
    const url = await uploadFile(await resizeImage(file));
    done++;
    onProgress?.(done, files.length);
    return url;
  });
}

// ── UI-bouwstenen: toast, sheet, menu ─────────────────────────────────────────
let toastTimer;
function toast(msg, isError = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show${isError ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), isError ? 4500 : 2600);
}

let sheetSubmit = null;
function openSheet({ title, body, submitLabel = 'Opslaan', danger = null, onMount, onSubmit }) {
  const sheet = $('#sheet');
  $('#sheet-title').textContent = title;
  const form = $('#sheet-form');
  form.innerHTML = `
    <div class="sheet-content">${body}</div>
    <div class="sheet-actions">
      ${danger ? `<button type="button" class="btn btn-ghost-danger" id="sheet-danger">${icon('trash')}<span>${esc(danger.label)}</span></button>` : ''}
      <span class="spacer"></span>
      <button type="button" class="btn btn-outline" id="sheet-cancel">Annuleren</button>
      <button type="submit" class="btn btn-primary" id="sheet-submit">${esc(submitLabel)}</button>
    </div>`;
  sheetSubmit = onSubmit;
  $('#sheet-cancel').onclick = closeSheet;
  if (danger) $('#sheet-danger').onclick = () => danger.onClick();
  sheet.classList.add('open');
  sheet.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
  form.scrollTop = 0;
  onMount?.(form);
  const first = form.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=color]), textarea');
  if (first && !isTouch()) first.focus();
}
function closeSheet() {
  const sheet = $('#sheet');
  if (!sheet.classList.contains('open')) return;
  sheet.classList.remove('open');
  sheet.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('no-scroll');
  sheetSubmit = null;
}

function initSheet() {
  $('#sheet-close').innerHTML = icon('close');
  $('#sheet-close').onclick = closeSheet;
  $('#sheet').addEventListener('mousedown', e => { if (e.target.id === 'sheet') closeSheet(); });
  $('#sheet-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!sheetSubmit) return;
    const form = e.currentTarget;
    const invalid = [...form.elements].find(el => el.willValidate && !el.checkValidity());
    if (invalid) { invalid.reportValidity(); return; }
    const btn = $('#sheet-submit');
    btn.disabled = true;
    btn.classList.add('loading');
    try {
      const ok = await sheetSubmit(form);
      if (ok !== false) closeSheet();
    } finally {
      btn.disabled = false;
      btn.classList.remove('loading');
    }
  });
}

// Klein actiemenu (computer: naast de knop, telefoon: van onderen)
function openMenu(anchor, items) {
  const real = items.filter(Boolean);
  const list = $('#menu-list');
  list.innerHTML = real.map((it, i) => it === '-' ? '<hr>' :
    `<button type="button" role="menuitem" data-i="${i}" class="${it.danger ? 'danger' : ''}">${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span></button>`).join('');
  $$('button', list).forEach(btn => btn.addEventListener('click', () => {
    closeMenu();
    real[+btn.dataset.i].onClick();
  }));
  $('#menu').classList.add('open');
  if (matchMedia('(min-width: 769px)').matches) {
    const r = anchor.getBoundingClientRect();
    const w = list.offsetWidth, hgt = list.offsetHeight;
    let top = r.bottom + 6;
    if (top + hgt > innerHeight - 8) top = Math.max(8, r.top - hgt - 6);
    list.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    list.style.top = top + 'px';
  } else {
    list.style.left = list.style.top = '';
  }
}
function closeMenu() { $('#menu').classList.remove('open'); }

// ── Slepen om te sorteren (muis + touch) ──────────────────────────────────────
// Muis: meteen slepen. Touch: even ingedrukt houden, zodat gewoon scrollen blijft werken.
// Touch loopt via touch-events i.p.v. pointer-events: iOS/Android sturen anders een
// "pointercancel" zodra ze denken dat je scrolt of een afbeelding wil slepen, en dan
// ging de nieuwe volgorde verloren.
let activeSort = null;

function makeSortable(container, { onSort }) {
  const ITEM = '[data-sort-id]';
  container.addEventListener('contextmenu', e => { if (e.target.closest(ITEM)) e.preventDefault(); });
  container.addEventListener('dragstart', e => { if (e.target.closest?.(ITEM)) e.preventDefault(); });

  container.addEventListener('pointerdown', e => {
    if (e.button !== 0 || activeSort || container.classList.contains('selecting')) return;
    const item = e.target.closest(ITEM);
    if (!item || !container.contains(item)) return;
    if (e.target.closest('button, input, label, select, textarea')) return;

    const s = activeSort = {
      container, item, onSort,
      touch: e.pointerType !== 'mouse',
      x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      active: false, ghost: null, raf: 0,
      before: $$(ITEM, container).map(el => el.dataset.sortId).join(','),
    };
    if (s.touch) {
      item.classList.add('press');
      s.timer = setTimeout(() => startSort(s), 300);
    }
    if (s.touch) {
      document.addEventListener('touchmove', onTouchMove, { passive: false });
      document.addEventListener('touchend', onSortEnd);
      document.addEventListener('touchcancel', onSortEnd);
    } else {
      document.addEventListener('pointermove', onSortMove, { passive: false });
      document.addEventListener('pointerup', onSortEnd);
      document.addEventListener('pointercancel', onSortCancel);
    }
  });
}

function startSort(s) {
  if (activeSort !== s) return;
  s.active = true;
  s.item.classList.remove('press');
  const r = s.item.getBoundingClientRect();
  s.dx = s.x - r.left; s.dy = s.y - r.top;
  const ghost = s.ghost = s.item.cloneNode(true);
  ghost.classList.add('sort-ghost');
  ghost.removeAttribute('data-sort-id');
  Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' });
  document.body.appendChild(ghost);
  s.item.classList.add('sort-placeholder');
  document.body.classList.add('is-sorting');
  navigator.vibrate?.(12);
  const tick = () => {
    if (!s.active) return;
    const edge = 80;
    let v = 0;
    if (s.y < edge) v = -Math.ceil((edge - s.y) / 5);
    else if (s.y > innerHeight - edge) v = Math.ceil((s.y - (innerHeight - edge)) / 5);
    if (v) { window.scrollBy(0, v); placeSort(s); }
    s.raf = requestAnimationFrame(tick);
  };
  s.raf = requestAnimationFrame(tick);
}

function placeSort(s) {
  const under = document.elementFromPoint(s.x, s.y);
  const target = under?.closest('[data-sort-id]');
  if (!target || target === s.item || !s.container.contains(target)) return;
  // Een item dat nog naar zijn nieuwe plek schuift, staat visueel nog op de oude plek.
  // Daar niet op reageren, anders springt het heen en weer (vooral bij naar links slepen).
  if (+target.dataset.flipUntil > performance.now()) return;
  const items = $$('[data-sort-id]', s.container);
  const animate = items.length < 250;
  const first = animate ? new Map(items.map(el => [el, el.getBoundingClientRect()])) : null;
  if (items.indexOf(target) > items.indexOf(s.item)) target.after(s.item);
  else target.before(s.item);
  if (!animate) return;
  // Andere items vloeiend naar hun nieuwe plek laten schuiven
  items.forEach(el => {
    if (el === s.item) return;
    const a = first.get(el), b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (!dx && !dy) return;
    el.dataset.flipUntil = performance.now() + 200;
    el.style.transition = 'none';
    el.style.transform = `translate(${dx}px, ${dy}px)`;
    requestAnimationFrame(() => {
      el.style.transition = 'transform .18s ease';
      el.style.transform = '';
    });
  });
}

function onTouchMove(e) {
  const t = e.touches[0];
  if (t) onSortMove({ clientX: t.clientX, clientY: t.clientY, preventDefault: () => e.preventDefault() });
}

function onSortMove(e) {
  const s = activeSort;
  if (!s) return;
  s.x = e.clientX; s.y = e.clientY;
  if (!s.active) {
    const moved = Math.hypot(s.x - s.x0, s.y - s.y0);
    if (s.touch) { if (moved > 10) onSortCancel(); }
    else if (moved > 5) startSort(s);
    return;
  }
  e.preventDefault();
  s.ghost.style.left = (s.x - s.dx) + 'px';
  s.ghost.style.top = (s.y - s.dy) + 'px';
  placeSort(s);
}

function finishSort(commit) {
  const s = activeSort;
  if (!s) return;
  activeSort = null;
  clearTimeout(s.timer);
  cancelAnimationFrame(s.raf);
  document.removeEventListener('pointermove', onSortMove);
  document.removeEventListener('pointerup', onSortEnd);
  document.removeEventListener('pointercancel', onSortCancel);
  document.removeEventListener('touchmove', onTouchMove, { passive: false });
  document.removeEventListener('touchend', onSortEnd);
  document.removeEventListener('touchcancel', onSortEnd);
  s.item.classList.remove('press', 'sort-placeholder');
  if (!s.active) return;
  s.active = false;
  s.ghost?.remove();
  document.body.classList.remove('is-sorting');
  // De klik die op het loslaten volgt, niet als "openen" behandelen
  const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
  s.container.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => s.container.removeEventListener('click', stop, { capture: true }), 400);
  const ids = $$('[data-sort-id]', s.container).map(el => el.dataset.sortId);
  if (commit && ids.join(',') !== s.before) s.onSort(ids.map(Number));
  else if (!commit) {
    // Geannuleerd: oorspronkelijke volgorde terugzetten
    const order = s.before.split(',');
    const map = new Map($$('[data-sort-id]', s.container).map(el => [el.dataset.sortId, el]));
    const anchor = map.get(order[0]);
    if (anchor) order.slice(1).reduce((prev, id) => { const el = map.get(id); prev.after(el); return el; }, anchor);
  }
}
const onSortEnd = () => finishSort(true);
const onSortCancel = () => finishSort(false);

// ── Data: categorieën ─────────────────────────────────────────────────────────
const state = { cats: [], byId: new Map(), route: { section: 'home', id: null }, uploadTarget: null };

async function loadCats() {
  const cats = await api('GET', '/api/admin/categories');
  if (!Array.isArray(cats)) throw new Error(cats?.error || 'Kon categorieën niet laden');
  state.cats = cats;
  state.byId = new Map(cats.map(c => [c.id, c]));
  return cats;
}

const childrenOf = id => state.cats
  .filter(c => (c.parent_id ?? null) === id)
  .sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name));
const topLevel = () => childrenOf(null);
const isEventsRoot = c => !!c && !c.parent_id && c.slug === 'evenementen';
function ancestors(cat) {
  const out = [];
  let p = cat && state.byId.get(cat.parent_id);
  while (p && out.length < 10) { out.unshift(p); p = state.byId.get(p.parent_id); }
  return out;
}
function kindOf(cat) {
  if (!cat.parent_id) return 'category';
  return isEventsRoot(state.byId.get(cat.parent_id)) ? 'event' : 'subcat';
}
// Wat kan je onder deze categorie aanmaken? (max. 3 niveaus diep)
function childKindOf(cat) {
  if (isEventsRoot(cat)) return 'event';
  const k = kindOf(cat);
  return k === 'event' || k === 'category' ? 'subcat' : null;
}
const KIND = {
  category: { one: 'Categorie', many: 'Categorieën', lower: 'categorie', lowerMany: 'categorieën' },
  event: { one: 'Evenement', many: 'Evenementen', lower: 'evenement', lowerMany: 'evenementen' },
  subcat: { one: 'Subcategorie', many: 'Subcategorieën', lower: 'subcategorie', lowerMany: 'subcategorieën' },
};
function totalPhotos(cat, depth = 0) {
  if (depth > 10) return 0;
  return (cat.photo_count || 0) + childrenOf(cat.id).reduce((s, c) => s + totalPhotos(c, depth + 1), 0);
}
const pathLabel = cat => [...ancestors(cat), cat].map(c => c.name).join(' › ');

// ── Opstart / login ───────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initSheet();
  $('#menu').addEventListener('click', e => { if (e.target.id === 'menu') closeMenu(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closeMenu(); closeSheet(); }
  });

  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.currentTarget.querySelector('button');
    btn.disabled = true;
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: $('#password').value }),
    }).catch(() => null);
    btn.disabled = false;
    if (res?.ok) {
      token = (await res.json()).token;
      localStorage.setItem('admin_token', token);
      showApp();
    } else {
      const data = await res?.json().catch(() => null);
      $('#login-error').textContent = data?.error || 'Verkeerd wachtwoord.';
    }
  });

  if (token) showApp();
  else $('#login-screen').classList.add('visible');
});

function logout() {
  localStorage.removeItem('admin_token');
  token = null;
  $('#app').classList.remove('visible');
  $('#login-screen').classList.add('visible');
  $('#login-error').textContent = '';
  $('#password').value = '';
  closeSheet();
}

let appStarted = false;
async function showApp() {
  $('#login-screen').classList.remove('visible');
  $('#app').classList.add('visible');
  if (!appStarted) {
    appStarted = true;
    renderNav();
    $('#side-site-link').innerHTML = `${icon('external')}<span>Website bekijken</span>`;
    $('#logout-btn').innerHTML = `${icon('logout')}<span>Uitloggen</span>`;
    $('#logout-btn').onclick = logout;
    window.addEventListener('hashchange', route);
    initFileDrop();
  }
  await route();
  refreshUnread();
  backfillPhotoDimensions();
}

// Vult op de achtergrond de breedte/hoogte aan van oudere foto's (voorkomt verspringen op de site).
async function backfillPhotoDimensions() {
  for (let i = 0; i < 200; i++) {
    const result = await api('POST', '/api/admin/backfill-dimensions?limit=10');
    if (!result || result.error || !result.remaining || !result.processed) return;
  }
}

// ── Navigatie ─────────────────────────────────────────────────────────────────
const NAV = [
  { key: 'home', href: '#/', label: 'Overzicht', icon: 'home' },
  { key: 'portfolio', href: '#/portfolio', label: 'Portfolio', icon: 'photos' },
  { key: 'prive', href: '#/prive', label: 'Privé', long: 'Privé galerijen', icon: 'lock' },
  { key: 'berichten', href: '#/berichten', label: 'Berichten', icon: 'mail' },
  { key: 'instellingen', href: '#/instellingen', label: 'Instellingen', icon: 'settings' },
];
function renderNav() {
  $('#nav').innerHTML = NAV.map(n => `
    <a href="${n.href}" class="nav-item" data-key="${n.key}">
      <span class="nav-icon">${icon(n.icon)}${n.key === 'berichten' ? '<span class="nav-dot" id="nav-dot" hidden></span>' : ''}</span>
      <span class="nav-long">${n.long || n.label}</span><span class="nav-short">${n.label}</span>
      ${n.key === 'berichten' ? '<span class="nav-badge" id="nav-badge" hidden></span>' : ''}
    </a>`).join('');
}
function setUnread(n) {
  const b = $('#nav-badge');
  if (!b) return;
  b.textContent = n;
  b.hidden = !n;
  $('#nav-dot').hidden = !n;
}
async function refreshUnread() {
  const msgs = await api('GET', '/api/admin/contacts');
  if (Array.isArray(msgs)) setUnread(msgs.filter(m => !m.read).length);
}

function setHeader({ title, crumbs = [], actions = '' }) {
  $('#page-title').textContent = title;
  document.title = `${title} — Admin`;
  $('#crumbs').innerHTML = crumbs.map(c => `<a href="${c.href}">${esc(c.label)}</a>`).join(`<span class="sep">${icon('chevron')}</span>`);
  $('#crumbs').hidden = !crumbs.length;
  $('#topbar-actions').innerHTML = actions;
}

function parseRoute() {
  const [section, id] = (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  return { section: section || 'home', id: id ? parseInt(id, 10) || null : null };
}

async function renderRoute(r) {
  if (r.section === 'home') return viewHome();
  if (r.section === 'portfolio') return r.id ? viewCategory(r.id) : viewPortfolio();
  if (r.section === 'prive') return r.id ? viewPrivateGallery(r.id) : viewPrivateList();
  if (r.section === 'berichten') return viewMessages();
  if (r.section === 'instellingen') return viewSettings();
  location.hash = '#/';
}

async function route() {
  closeMenu();
  closeSheet();
  document.body.classList.remove('selecting');
  const r = state.route = parseRoute();
  $$('.nav-item').forEach(a => a.classList.toggle('active', a.dataset.key === r.section));
  state.uploadTarget = null;
  const view = $('#view');
  view.innerHTML = '<div class="loading-block"><span class="spinner"></span></div>';
  window.scrollTo(0, 0);
  try {
    await renderRoute(r);
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="empty"><p>Er ging iets mis bij het laden.<br><small>${esc(err.message)}</small></p><button class="btn btn-outline" id="retry">Opnieuw proberen</button></div>`;
    $('#retry').onclick = route;
  }
}
// Huidige pagina opnieuw tekenen zonder naar boven te springen
async function rerender() {
  const y = window.scrollY;
  document.body.classList.remove('selecting');
  try { await renderRoute(state.route); } catch (err) { console.error(err); toast(err.message, true); }
  window.scrollTo(0, y);
}

// ── Overzicht ─────────────────────────────────────────────────────────────────
async function viewHome() {
  const [, msgs] = await Promise.all([loadCats(), api('GET', '/api/admin/contacts')]);
  const messages = Array.isArray(msgs) ? msgs : [];
  const unread = messages.filter(m => !m.read).length;
  setUnread(unread);
  const tops = topLevel();
  const evRoot = state.cats.find(isEventsRoot);
  const events = evRoot ? childrenOf(evRoot.id) : [];
  const photoTotal = state.cats.reduce((s, c) => s + (c.photo_count || 0), 0);

  setHeader({ title: 'Overzicht', actions: `<a href="/" target="_blank" rel="noopener" class="btn btn-outline btn-sm hide-desktop">${icon('external')}<span>Website</span></a>` });

  $('#view').innerHTML = `
    <section class="stats">
      <a class="stat" href="#/portfolio"><span class="stat-val">${photoTotal}</span><span class="stat-label">Foto's op de website</span></a>
      <a class="stat" href="#/portfolio"><span class="stat-val">${tops.length}</span><span class="stat-label">Categorieën</span></a>
      <a class="stat" href="${evRoot ? '#/portfolio/' + evRoot.id : '#/portfolio'}"><span class="stat-val">${events.length}</span><span class="stat-label">Evenementen</span></a>
      <a class="stat ${unread ? 'stat-alert' : ''}" href="#/berichten"><span class="stat-val">${unread}</span><span class="stat-label">Ongelezen berichten</span></a>
    </section>

    <div class="home-grid">
      <section class="panel">
        <div class="panel-head"><h2>Snel foto's toevoegen</h2></div>
        <div class="field">
          <label for="quick-target">Waar komen de foto's?</label>
          <select id="quick-target">${uploadTargetsHtml()}</select>
        </div>
        <div class="dropzone" id="quick-drop" tabindex="0" role="button">
          ${icon('upload')}
          <strong>Kies foto's</strong>
          <span class="hide-touch">of sleep ze hierheen</span>
        </div>
        <div class="progress-slot" id="quick-progress"></div>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Recente berichten</h2><a href="#/berichten" class="link">Alles bekijken</a></div>
        ${messages.length ? `<ul class="mini-list">${messages.slice(0, 4).map(m => `
          <li><a href="#/berichten" class="${m.read ? '' : 'unread'}">
            <span class="mini-title"><span class="mini-name">${esc(m.name)}</span><time>${formatDateShort(String(m.created_at).slice(0, 10))}</time></span>
            <span class="mini-sub">${esc((m.message || '').slice(0, 90))}</span>
          </a></li>`).join('')}</ul>` : '<p class="muted">Nog geen berichten.</p>'}
      </section>

      ${evRoot ? `
      <section class="panel panel-wide">
        <div class="panel-head"><h2>Evenementen</h2><a href="#/portfolio/${evRoot.id}" class="link">Alle evenementen</a></div>
        ${events.length ? `<div class="card-grid compact">${events.slice(0, 4).map(c => folderCard(c, { sortable: false })).join('')}</div>`
          : `<p class="muted">Nog geen evenementen. <a class="link" href="#/portfolio/${evRoot.id}">Maak er een aan</a>.</p>`}
      </section>` : ''}
    </div>`;

  const sel = $('#quick-target');
  const last = localStorage.getItem('admin_quick_target');
  if (last && sel.querySelector(`option[value="${CSS.escape(last)}"]:not([disabled])`)) sel.value = last;
  sel.addEventListener('change', () => localStorage.setItem('admin_quick_target', sel.value));
  const need = () => { if (!sel.value) { toast('Kies eerst waar de foto\'s komen', true); sel.focus(); return false; } return true; };
  const send = files => uploadToCategory(+sel.value, files, $('#quick-progress'), true);
  bindDropzone($('#quick-drop'), () => need() && pickFiles(send), files => need() && send(files));
}

// Alle plekken waar je foto's kan uploaden, als <option>s
function uploadTargetsHtml() {
  const out = ['<option value="">— Kies —</option>'];
  const walk = (cat, depth) => {
    const kids = childrenOf(cat.id);
    const canHold = !kids.length || kindOf(cat) === 'event';
    const label = '    '.repeat(depth) + cat.name + (kids.length && canHold ? ' (losse foto\'s)' : '');
    out.push(canHold ? `<option value="${cat.id}">${esc(label)}</option>` : `<option disabled>${esc(label)}</option>`);
    if (depth < 3) kids.forEach(k => walk(k, depth + 1));
  };
  topLevel().forEach(c => walk(c, 0));
  return out.join('');
}

// ── Portfolio ─────────────────────────────────────────────────────────────────
function folderCard(c, { sortable = true } = {}) {
  const kind = kindOf(c);
  const kids = childrenOf(c.id);
  const img = c.cover_url || c.banner_url;
  const meta = [];
  if (kind === 'event' && c.event_date) meta.push(formatDateShort(c.event_date));
  if (kids.length) {
    const ck = KIND[childKindOf(c) || 'subcat'];
    meta.push(plural(kids.length, ck.lower, ck.lowerMany));
  }
  meta.push(fotos(totalPhotos(c)));
  return `
    <a class="folder" href="#/portfolio/${c.id}" ${sortable ? `data-sort-id="${c.id}"` : ''} draggable="false">
      <div class="folder-img">
        ${img ? `<img src="${esc(img)}" alt="" loading="lazy" draggable="false">` : `<div class="folder-ph">${icon(kids.length ? 'folder' : 'image')}</div>`}
        <div class="folder-badges">
          ${!c.visible ? `<span class="badge badge-dark" title="Niet zichtbaar op de website">${icon('hidden')}Verborgen</span>` : ''}
          ${c.downloadable ? `<span class="badge" title="Bezoekers kunnen foto's downloaden">${icon('download')}Download</span>` : ''}
          ${c.bg_color ? `<span class="badge swatch-badge" title="Eigen achtergrondkleur"><span class="dot" style="background:${esc(c.bg_color)}"></span></span>` : ''}
        </div>
        ${sortable ? `<span class="drag-hint" aria-hidden="true">${icon('grip')}</span>` : ''}
      </div>
      <div class="folder-body">
        <span class="folder-name">${esc(c.name)}</span>
        <span class="folder-meta">${meta.join(' · ')}</span>
      </div>
    </a>`;
}

async function viewPortfolio() {
  await loadCats();
  const cats = topLevel();
  setHeader({
    title: 'Portfolio',
    actions: `<button class="btn btn-primary btn-sm" id="new-top">${icon('plus')}<span>Categorie</span></button>`,
  });
  $('#view').innerHTML = `
    <p class="intro">Dit zijn de categorieën op je website. Open een categorie om foto's toe te voegen of om evenementen en subcategorieën te beheren.</p>
    ${cats.length ? `<div class="card-grid" id="top-grid">${cats.map(c => folderCard(c)).join('')}</div>
      <p class="hint">${icon('grip')}<span>Sleep de kaarten om de volgorde op de website te wijzigen<span class="show-touch"> (houd even ingedrukt)</span>.</span></p>`
      : `<div class="empty">${icon('folder')}<p>Nog geen categorieën.</p></div>`}
    ${structureHtml()}`;
  $('#new-top').onclick = () => openCategorySheet({ kind: 'category', parent: null });
  const grid = $('#top-grid');
  if (grid) makeSortable(grid, { onSort: saveCategoryOrder });
}

// Boomoverzicht van alles, zodat je in één oogopslag ziet wat waar zit
function structureHtml() {
  const tops = topLevel();
  if (!tops.some(c => childrenOf(c.id).length)) return '';
  const node = (c, depth) => {
    const kids = depth < 3 ? childrenOf(c.id) : [];
    return `<li>
      <a href="#/portfolio/${c.id}" class="tree-row">
        <span class="tree-name">${esc(c.name)}</span>
        ${!c.visible ? `<span class="tree-flag" title="Verborgen">${icon('hidden')}</span>` : ''}
        <span class="tree-count">${fotos(totalPhotos(c))}</span>
      </a>
      ${kids.length ? `<ul>${kids.map(k => node(k, depth + 1)).join('')}</ul>` : ''}
    </li>`;
  };
  return `
    <details class="panel tree" ${localStorage.getItem('admin_tree_open') === '1' ? 'open' : ''} id="tree">
      <summary><h2>Structuur van de website</h2><span class="muted">alles in één lijst</span></summary>
      <ul class="tree-root">${tops.map(c => node(c, 0)).join('')}</ul>
    </details>`;
}
document.addEventListener('toggle', e => {
  if (e.target.id === 'tree') localStorage.setItem('admin_tree_open', e.target.open ? '1' : '0');
}, true);

async function saveCategoryOrder(ids) {
  const r = await api('POST', '/api/admin/categories/reorder', { ids });
  if (r?.error) { toast('Volgorde niet opgeslagen: ' + r.error, true); return rerender(); }
  ids.forEach((id, i) => { const c = state.byId.get(id); if (c) c.sort_order = i + 1; });
  toast('Volgorde opgeslagen');
}

// ── Eén categorie / evenement / subcategorie ──────────────────────────────────
async function viewCategory(id) {
  const [, photosResp] = await Promise.all([loadCats(), api('GET', `/api/admin/photos?category_id=${id}`)]);
  const cat = state.byId.get(id);
  if (!cat) { location.hash = '#/portfolio'; return; }
  const kind = kindOf(cat);
  const kids = childrenOf(cat.id);
  const childKind = childKindOf(cat);
  const parent = state.byId.get(cat.parent_id) || null;
  const photos = Array.isArray(photosResp) ? photosResp : [];

  // Onderdelen-blok: altijd bij Evenementen en bij een evenement, anders enkel als er al subcategorieën zijn
  const showChildren = !!childKind && (isEventsRoot(cat) || kind === 'event' || kids.length > 0);
  // Foto's horen niet rechtstreeks in "Evenementen" (tenzij er toch al staan)
  const showPhotos = !isEventsRoot(cat) || photos.length > 0;
  state.uploadTarget = showPhotos ? { type: 'cat', id: cat.id, label: cat.name } : null;

  setHeader({
    title: cat.name,
    crumbs: [{ href: '#/portfolio', label: 'Portfolio' }, ...ancestors(cat).map(a => ({ href: `#/portfolio/${a.id}`, label: a.name }))],
    actions: `
      <a class="btn btn-outline btn-sm" href="/gallery.html?slug=${encodeURIComponent(cat.slug)}" target="_blank" rel="noopener" title="Bekijk op de website">${icon('external')}<span class="hide-mobile">Bekijk</span></a>
      <button class="btn btn-outline btn-sm" id="edit-cat">${icon('edit')}<span class="hide-mobile">Instellingen</span></button>`,
  });

  const downloadFrom = ancestors(cat).filter(a => a.downloadable).map(a => a.name);
  const facts = [`<span class="chip chip-kind">${KIND[kind].one}</span>`];
  if (cat.event_date) facts.push(`<span class="chip">${icon('calendar')}${formatDateShort(cat.event_date)}</span>`);
  facts.push(`<span class="chip">${fotos(totalPhotos(cat))}</span>`);
  if (!cat.visible) facts.push(`<span class="chip chip-warn">${icon('hidden')}Verborgen op de website</span>`);
  if (cat.downloadable) facts.push(`<span class="chip chip-ok">${icon('download')}Downloadbaar</span>`);
  else if (downloadFrom.length) facts.push(`<span class="chip chip-ok" title="Ingesteld bij ${esc(downloadFrom.join(', '))}">${icon('download')}Downloadbaar via ${esc(downloadFrom[downloadFrom.length - 1])}</span>`);
  if (!cat.parent_id && cat.cover_url) facts.push(`<span class="chip chip-img" title="Deze foto staat bij ${esc(cat.name)} op de hoofdpagina"><span class="thumb" style="background-image:url('${esc(cat.cover_url)}')"></span>Coverfoto hoofdpagina${cat.cover_photo_id ? '' : ' (automatisch)'}</span>`);
  if (cat.banner_url) facts.push(`<span class="chip chip-img"><span class="thumb" style="background-image:url('${esc(cat.banner_url)}')"></span>Bannerfoto</span>`);
  if (cat.banner_color) facts.push(`<span class="chip"><span class="dot" style="background:${esc(cat.banner_color)}"></span>Kleur titelbanner</span>`);
  if (cat.bg_color) facts.push(`<span class="chip"><span class="dot" style="background:${esc(cat.bg_color)}"></span>Achtergrondkleur</span>`);

  const CK = childKind ? KIND[childKind] : null;
  const childHelp = childKind === 'event'
    ? 'Elk evenement krijgt een eigen pagina met foto\'s, en kan zelf weer opgedeeld worden in subcategorieën.'
    : 'Deel de foto\'s op in groepen, bv. Ceremonie, Receptie of Dag 1. Elke subcategorie verschijnt als een aparte map.';
  const photosTitle = kids.length ? 'Losse foto\'s' : 'Foto\'s';
  const photosHelp = kids.length
    ? `Foto's die in geen enkele ${CK ? CK.lower : 'subcategorie'} zitten. Ze staan onder de mappen op de website.`
    : '';

  $('#view').innerHTML = `
    <div class="facts">${facts.join('')}</div>
    ${cat.description ? `<p class="intro">${esc(cat.description)}</p>` : ''}
    ${isEventsRoot(cat) ? `<p class="hint subtle">${icon('star')}<span>De coverfoto op de hoofdpagina kies je in een evenement: tik bij een foto op ⋯ en kies "Coverfoto van ${esc(cat.name)} (hoofdpagina)".</span></p>` : ''}

    ${showChildren ? `
    <section class="section">
      <div class="section-head">
        <div>
          <h2>${CK.many} <span class="count">${kids.length}</span></h2>
          <p class="section-sub">${childHelp}</p>
        </div>
        <button class="btn btn-primary btn-sm" id="new-child">${icon('plus')}<span>${CK.one}</span></button>
      </div>
      ${kids.length ? `<div class="card-grid ${childKind === 'subcat' ? 'small' : ''}" id="child-grid">${kids.map(c => folderCard(c)).join('')}</div>
        ${kids.length > 1 ? `<p class="hint">${icon('grip')}<span>Sleep om de volgorde te wijzigen<span class="show-touch"> (houd even ingedrukt)</span>.</span></p>` : ''}`
        : `<button type="button" class="empty empty-action" id="new-child-empty">${icon('plus')}<p>Nog geen ${CK.lowerMany}. <strong>Maak de eerste aan.</strong></p></button>`}
    </section>` : ''}

    ${showPhotos ? photoSectionHtml({ title: photosTitle, help: photosHelp, photos, tile: p => photoTile(p, cat, parent) }) : ''}

    ${!showChildren && childKind && kind === 'category' && !isEventsRoot(cat) ? `
      <p class="hint subtle">Wil je deze categorie opdelen in groepen? <button type="button" class="link" id="add-first-sub">Subcategorie toevoegen</button></p>` : ''}`;

  $('#edit-cat').onclick = () => openCategorySheet({ kind, cat, parent });
  const createChild = () => openCategorySheet({ kind: childKind, parent: cat });
  if (showChildren) {
    $('#new-child').onclick = createChild;
    $('#new-child-empty')?.addEventListener('click', createChild);
    const cg = $('#child-grid');
    if (cg) makeSortable(cg, { onSort: saveCategoryOrder });
  }
  $('#add-first-sub')?.addEventListener('click', createChild);
  const top = ancestors(cat)[0] || null;
  if (showPhotos) bindPhotoSection({
    photos,
    upload: files => uploadToCategory(cat.id, files, $('#photo-progress')),
    reorderUrl: '/api/admin/photos/reorder',
    deleteUrl: pid => `/api/admin/photos/${pid}`,
    menu: (p, anchor) => openMenu(anchor, [
      { icon: 'star', label: cat.cover_photo_id === p.id ? `Is de cover van ${cat.name}` : `Coverfoto van ${cat.name}`, onClick: () => setCover(cat, p.id) },
      parent && !isEventsRoot(parent) ? { icon: 'star', label: `Coverfoto van ${parent.name}`, onClick: () => setCover(parent, p.id) } : null,
      top && top !== parent && top !== cat ? { icon: 'star', label: top.cover_photo_id === p.id ? `Is de cover van ${top.name} (hoofdpagina)` : `Coverfoto van ${top.name} (hoofdpagina)`, onClick: () => setCover(top, p.id) } : null,
      isEventsRoot(parent) ? { icon: 'star', label: parent.cover_photo_id === p.id ? `Is de cover van ${parent.name} (hoofdpagina)` : `Coverfoto van ${parent.name} (hoofdpagina)`, onClick: () => setCover(parent, p.id) } : null,
      { icon: 'image', label: cat.banner_url === p.url ? `Is de banner van ${cat.name}` : `Als banner van ${cat.name}`, onClick: () => setBanner(cat, p) },
      parent && !isEventsRoot(parent) ? { icon: 'image', label: `Als banner van ${parent.name}`, onClick: () => setBanner(parent, p) } : null,
      { icon: 'external', label: 'Foto openen', onClick: () => window.open(p.url, '_blank', 'noopener') },
      '-',
      { icon: 'trash', label: 'Verwijderen', danger: true, onClick: () => deletePhotos([p.id], pid => `/api/admin/photos/${pid}`) },
    ]),
  });
}

function photoSectionHtml({ title, help, photos, tile }) {
  const sub = help || (photos.length > 1
    ? `Sleep foto's om de volgorde te wijzigen<span class="show-touch"> (houd een foto even ingedrukt)</span>. Tik op een foto voor meer opties.`
    : 'Voeg foto\'s toe met de knop<span class="hide-touch">, of sleep ze vanaf je computer naar deze pagina</span>.');
  return `
    <section class="section" id="photos-section">
      <div class="section-head">
        <div>
          <h2>${title} <span class="count">${photos.length}</span></h2>
          <p class="section-sub">${sub}</p>
          ${help && photos.length > 1 ? `<p class="section-sub">Sleep om de volgorde te wijzigen<span class="show-touch"> (houd even ingedrukt)</span>.</p>` : ''}
        </div>
        <div class="section-actions">
          ${photos.length ? `<button type="button" class="btn btn-outline btn-sm" id="select-toggle">${icon('select')}<span>Selecteren</span></button>` : ''}
          <button type="button" class="btn btn-primary btn-sm" id="add-photos">${icon('upload')}<span>Foto's toevoegen</span></button>
        </div>
      </div>
      <div class="progress-slot" id="photo-progress"></div>
      ${photos.length ? `<div class="photo-grid" id="photo-grid">${photos.map(tile).join('')}</div>`
        : `<div class="dropzone big" id="photo-drop" tabindex="0" role="button">${icon('upload')}<strong>Kies foto's</strong><span class="hide-touch">of sleep ze hierheen</span></div>`}
    </section>
    <div class="select-bar" id="select-bar">
      <span id="select-count">0 geselecteerd</span>
      <button type="button" class="btn btn-outline btn-sm" id="select-all">Alles</button>
      <button type="button" class="btn btn-danger btn-sm" id="select-delete">${icon('trash')}<span>Verwijderen</span></button>
      <button type="button" class="btn btn-ghost btn-sm" id="select-cancel">Klaar</button>
    </div>`;
}

function photoTile(p, cat = null, parent = null) {
  const badges = [];
  if (cat && cat.cover_photo_id === p.id) badges.push('<span class="badge badge-dark">Cover</span>');
  if (parent && parent.cover_photo_id === p.id) badges.push(`<span class="badge">Cover ${esc(parent.name)}</span>`);
  const top = cat && ancestors(cat)[0];
  if (top && top !== parent && top.cover_photo_id === p.id) badges.push(`<span class="badge">Cover ${esc(top.name)}</span>`);
  if (cat && cat.banner_url && cat.banner_url === p.url) badges.push('<span class="badge badge-dark">Banner</span>');
  if (parent && !isEventsRoot(parent) && parent.banner_url && parent.banner_url === p.url) badges.push(`<span class="badge">Banner ${esc(parent.name)}</span>`);
  return `
    <div class="tile" data-sort-id="${p.id}" data-id="${p.id}">
      <img src="${esc(thumbOf(p))}" alt="" loading="lazy" draggable="false">
      <div class="tile-badges">${badges.join('')}</div>
      <button type="button" class="tile-more" aria-label="Acties">${icon('more')}</button>
      <span class="tile-check">${icon('check')}</span>
    </div>`;
}

// Eén of meer velden van een categorie wijzigen (de API verwacht alle velden)
function updateCategory(cat, changes) {
  return api('PUT', `/api/admin/categories/${cat.id}`, {
    name: cat.name, description: cat.description || '', sort_order: cat.sort_order ?? 0,
    visible: !!cat.visible, parent_id: cat.parent_id || null, event_date: cat.event_date || '',
    banner_url: cat.banner_url || '', banner_position: cat.banner_position || '50%',
    ...changes,
  });
}

async function setBanner(cat, photo) {
  const r = await updateCategory(cat, { banner_url: photo.url, banner_position: '50%' });
  if (r?.error) return toast(r.error, true);
  toast(`Banner van ${cat.name} ingesteld. Uitsnede aanpassen kan bij Instellingen.`);
  rerender();
}

async function setCover(cat, photoId) {
  const r = await api('PUT', `/api/admin/categories/${cat.id}/cover`, { photo_id: photoId });
  if (r?.error) return toast(r.error, true);
  toast(`Coverfoto van ${cat.name} ingesteld`);
  rerender();
}

// Gemeenschappelijk voor portfolio- en privéfoto's: slepen, selecteren, verwijderen, uploaden
function bindPhotoSection({ photos, upload, reorderUrl, deleteUrl, menu }) {
  $('#add-photos').onclick = () => pickFiles(upload);
  const drop = $('#photo-drop');
  if (drop) bindDropzone(drop, () => pickFiles(upload), upload);
  const grid = $('#photo-grid');
  if (!grid) return;

  const byId = new Map(photos.map(p => [p.id, p]));
  const selected = new Set();
  const bar = $('#select-bar');
  const updateBar = () => {
    $('#select-count').textContent = `${selected.size} geselecteerd`;
    $('#select-delete').disabled = !selected.size;
    $('#select-all').textContent = selected.size === photos.length ? 'Niets' : 'Alles';
  };
  const setSelecting = on => {
    document.body.classList.toggle('selecting', on);
    grid.classList.toggle('selecting', on);
    bar.classList.toggle('open', on);
    $('#select-toggle')?.classList.toggle('active', on);
    if (!on) { selected.clear(); $$('.tile.selected', grid).forEach(t => t.classList.remove('selected')); }
    updateBar();
  };
  setSelecting(false);
  $('#select-toggle')?.addEventListener('click', () => setSelecting(!grid.classList.contains('selecting')));
  $('#select-cancel').onclick = () => setSelecting(false);
  $('#select-all').onclick = () => {
    const all = selected.size < photos.length;
    $$('.tile', grid).forEach(t => {
      t.classList.toggle('selected', all);
      if (all) selected.add(+t.dataset.id); else selected.delete(+t.dataset.id);
    });
    updateBar();
  };
  $('#select-delete').onclick = async () => {
    if (selected.size) await deletePhotos([...selected], deleteUrl);
  };

  grid.addEventListener('click', e => {
    const tile = e.target.closest('.tile');
    if (!tile) return;
    const p = byId.get(+tile.dataset.id);
    if (grid.classList.contains('selecting')) {
      tile.classList.toggle('selected');
      if (tile.classList.contains('selected')) selected.add(p.id); else selected.delete(p.id);
      updateBar();
      return;
    }
    menu(p, e.target.closest('.tile-more') || tile);
  });

  makeSortable(grid, {
    onSort: async ids => {
      const r = await api('POST', reorderUrl, { photo_ids: ids });
      if (r?.error) { toast('Volgorde niet opgeslagen: ' + r.error, true); return rerender(); }
      toast('Volgorde opgeslagen');
    },
  });
}

async function deletePhotos(ids, deleteUrl) {
  const msg = ids.length === 1 ? 'Deze foto verwijderen?' : `${ids.length} foto's verwijderen?`;
  if (!confirm(msg + ' Dit kan niet ongedaan gemaakt worden.')) return false;
  let failed = 0;
  await withConcurrency(ids, 4, async id => {
    const r = await api('DELETE', deleteUrl(id));
    if (r?.error) failed++;
  });
  toast(failed ? `${failed} van de ${ids.length} foto's konden niet verwijderd worden` : (ids.length === 1 ? 'Foto verwijderd' : `${ids.length} foto's verwijderd`), !!failed);
  await rerender();
  return true;
}

// Bestanden kiezen via een verborgen <input type=file>
function pickFiles(cb, { multiple = true } = {}) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = multiple;
  input.style.display = 'none';
  input.addEventListener('change', () => { const f = [...input.files]; input.remove(); if (f.length) cb(f); });
  document.body.appendChild(input);
  input.click();
}

function bindDropzone(zone, onClick, onFiles) {
  zone.addEventListener('click', onClick);
  zone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } });
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => {
    e.preventDefault(); e.stopPropagation();
    zone.classList.remove('over');
    hideDropOverlay();
    const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
    if (files.length) onFiles(files);
  });
}

// Foto's vanaf de computer ergens op een categoriepagina loslaten = uploaden
let dragDepth = 0;
function hideDropOverlay() { dragDepth = 0; $('#drop-overlay').classList.remove('open'); }
function initFileDrop() {
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  const blocked = () => $('#sheet').classList.contains('open');
  document.addEventListener('dragenter', e => {
    if (!hasFiles(e) || !state.uploadTarget || blocked()) return;
    dragDepth++;
    $('#drop-overlay-text').innerHTML = `${icon('upload')}<span>Loslaten om te uploaden naar <strong>${esc(state.uploadTarget.label)}</strong></span>`;
    $('#drop-overlay').classList.add('open');
  });
  document.addEventListener('dragleave', e => { if (hasFiles(e) && --dragDepth <= 0) hideDropOverlay(); });
  document.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    hideDropOverlay();
    const t = state.uploadTarget;
    if (!t || blocked()) return;
    const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
    if (!files.length) return;
    if (t.type === 'cat') uploadToCategory(t.id, files, $('#photo-progress'));
    else uploadToPrivate(t.id, files, $('#photo-progress'));
  });
}

function progressUI(slot, total) {
  slot.innerHTML = `
    <div class="progress">
      <span class="progress-text">Uploaden… 0 / ${total}</span>
      <div class="progress-track"><div class="progress-bar" style="width:0%"></div></div>
    </div>`;
  return {
    update(done) {
      const t = slot.querySelector('.progress-text'), b = slot.querySelector('.progress-bar');
      if (t) t.textContent = `Uploaden… ${done} / ${total}`;
      if (b) b.style.width = Math.round(done / total * 100) + '%';
    },
    done(html) { slot.innerHTML = html ? `<div class="progress done">${icon('check')}<span>${html}</span></div>` : ''; },
  };
}

async function uploadPhotos(files, slot, save) {
  const ui = progressUI(slot || document.createElement('div'), files.length);
  try {
    const urls = await directUpload(files, done => ui.update(done));
    const result = await save(urls);
    if (!Array.isArray(result)) throw new Error(result?.error || 'Opslaan mislukt');
    const msg = `${fotos(result.length)} toegevoegd`;
    toast(msg);
    return { ok: true, ui, msg };
  } catch (err) {
    ui.done('');
    toast('Upload mislukt: ' + err.message, true);
    return { ok: false };
  }
}

async function uploadToCategory(catId, files, slot, stay = false) {
  const r = await uploadPhotos(files, slot, urls => api('POST', '/api/admin/photos', { category_id: catId, urls }));
  if (!r.ok) return;
  if (stay) {
    await loadCats().catch(() => {});
    const cat = state.byId.get(catId);
    r.ui.done(`${r.msg} aan <a class="link" href="#/portfolio/${catId}">${esc(cat ? pathLabel(cat) : 'de categorie')}</a>`);
  } else {
    await rerender();
  }
}

// ── Formulier: categorie / evenement / subcategorie ───────────────────────────
function switchRow(name, label, help, checked) {
  return `
    <label class="switch-row">
      <span class="switch-text"><span>${label}</span>${help ? `<small>${help}</small>` : ''}</span>
      <span class="switch"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span class="switch-ui"></span></span>
    </label>`;
}

function openCategorySheet({ kind, cat = null, parent = null }) {
  const K = KIND[kind];
  const isNew = !cat;
  const c = cat || { name: '', description: '', visible: 1, downloadable: 0, event_date: '', bg_color: '', banner_url: '', banner_position: '50%' };
  const inherited = parent ? [...ancestors(parent), parent].filter(a => a.downloadable).map(a => a.name) : [];
  const bannerPos = parseInt(c.banner_position, 10);
  const pos = Number.isFinite(bannerPos) ? bannerPos : 50;
  const chain = parent ? [...ancestors(parent), parent].reverse() : [];
  const inheritedBanner = chain.find(a => a.banner_color) || null;
  const inheritedBg = chain.find(a => a.bg_color) || null;

  const body = `
    <div class="field">
      <label for="f-name">Naam</label>
      <input id="f-name" name="name" required maxlength="120" value="${esc(c.name)}" placeholder="${kind === 'event' ? 'bv. Huwelijk Jan & Marie' : kind === 'subcat' ? 'bv. Ceremonie, Dag 1, Artiest' : 'bv. Portretfotografie'}">
      ${parent ? `<small>Komt in: ${esc(pathLabel(parent))}</small>` : ''}
    </div>
    ${kind === 'event' ? `
    <div class="field">
      <label for="f-date">Datum</label>
      <input id="f-date" type="date" name="event_date" value="${esc(c.event_date || '')}">
    </div>` : ''}
    ${kind !== 'subcat' ? `
    <div class="field">
      <label for="f-desc">Beschrijving <span class="opt">optioneel</span></label>
      <textarea id="f-desc" name="description" rows="3" placeholder="${kind === 'event' ? 'bv. Ceremonie en receptie' : 'Korte tekst onder de titel op de website'}">${esc(c.description || '')}</textarea>
    </div>` : ''}

    <div class="switches">
      ${switchRow('visible', 'Zichtbaar op de website', 'Uitzetten verbergt deze pagina voor bezoekers.', !!c.visible)}
      ${switchRow('downloadable', "Foto's downloadbaar", inherited.length
        ? `Staat al aan bij ${esc(inherited.join(', '))}, dus downloaden kan hier sowieso.`
        : 'Bezoekers krijgen een downloadknop bij elke foto. Geldt ook voor alles eronder.', !!c.downloadable)}
    </div>
    <div class="sheet-section">
      <h3>Uiterlijk op de website</h3>
      <div class="field">
        <label>Titelbanner <span class="opt">bovenaan de pagina, achter de titel</span></label>
        <input type="hidden" name="banner_url" value="${esc(c.banner_url || '')}">
        <div class="banner-preview" id="banner-preview">
          <span id="banner-name">${esc(c.name || 'Titel')}</span>
        </div>
        <div class="banner-tools">
          <button type="button" class="btn btn-outline btn-sm" id="banner-pick">${icon('upload')}<span id="banner-pick-label">${c.banner_url ? 'Andere foto' : 'Bannerfoto kiezen'}</span></button>
          <button type="button" class="btn btn-ghost btn-sm" id="banner-remove" ${c.banner_url ? '' : 'hidden'}>Foto weghalen</button>
        </div>
        <div class="range-row" id="banner-pos-row" ${c.banner_url ? '' : 'hidden'}>
          <label for="banner-pos">Uitsnede</label>
          <input type="range" id="banner-pos" name="banner_pos" min="0" max="100" value="${pos}">
        </div>
        <div class="progress-slot" id="banner-progress"></div>
        <small>Tip: je kan ook bij een foto op ⋯ tikken en "Als banner van …" kiezen.</small>
      </div>
      <div class="switches">
        <div class="switch-row">
          <span class="switch-text"><span>Kleur van de titelbanner</span><small>${inheritedBanner ? `Nu overgenomen van ${esc(inheritedBanner.name)}. ` : ''}Achter de titel als er geen bannerfoto is. Geldt ook voor alles eronder.</small></span>
          <span class="color-pick">
            <input type="color" name="banner_color" value="${esc(c.banner_color || inheritedBanner?.banner_color || '#e9e4dc')}" aria-label="Kleur titelbanner">
            <span class="switch"><input type="checkbox" name="use_banner_color" ${c.banner_color ? 'checked' : ''}><span class="switch-ui"></span></span>
          </span>
        </div>
        <div class="switch-row">
          <span class="switch-text"><span>Achtergrondkleur van de pagina</span><small>${inheritedBg ? `Nu overgenomen van ${esc(inheritedBg.name)}. ` : ''}Geldt ook voor alles eronder. De tekstkleur past zich aan.</small></span>
          <span class="color-pick">
            <input type="color" name="bg_color" value="${esc(c.bg_color || inheritedBg?.bg_color || '#f5efe6')}" aria-label="Achtergrondkleur">
            <span class="switch"><input type="checkbox" name="use_bg" ${c.bg_color ? 'checked' : ''}><span class="switch-ui"></span></span>
          </span>
        </div>
      </div>
    </div>`;

  openSheet({
    title: isNew ? `${kind === 'event' ? 'Nieuw' : 'Nieuwe'} ${K.lower}` : `${K.one} bewerken`,
    body,
    submitLabel: isNew ? 'Aanmaken' : 'Opslaan',
    danger: isNew ? null : {
      label: 'Verwijderen',
      onClick: async () => {
        const kids = childrenOf(cat.id);
        const ck = KIND[childKindOf(cat) || 'subcat'];
        const extra = kids.length ? `, ${plural(kids.length, ck.lower, ck.lowerMany)}` : '';
        if (!confirm(`"${cat.name}" verwijderen${extra} en ${fotos(totalPhotos(cat))}? Dit kan niet ongedaan gemaakt worden.`)) return;
        const r = await api('DELETE', `/api/admin/categories/${cat.id}`);
        if (r?.error) return toast(r.error, true);
        toast(`${K.one} verwijderd`);
        closeSheet();
        location.hash = parent ? `#/portfolio/${parent.id}` : '#/portfolio';
      },
    },
    onMount: form => {
      form.elements.bg_color.addEventListener('input', () => { form.elements.use_bg.checked = true; });
      form.elements.banner_color.addEventListener('input', () => { form.elements.use_banner_color.checked = true; });
      bindBannerEditor(form, pos);
    },
    onSubmit: async form => {
      const f = form.elements;
      const data = {
        name: f.name.value.trim(),
        description: f.description ? f.description.value : (c.description || ''),
        sort_order: c.sort_order ?? 0,
        visible: f.visible.checked,
        parent_id: parent ? parent.id : null,
        event_date: f.event_date ? f.event_date.value : (c.event_date || ''),
        banner_url: f.banner_url.value,
        banner_position: f.banner_pos.value + '%',
        downloadable: f.downloadable.checked,
        bg_color: f.use_bg.checked ? f.bg_color.value : '',
        banner_color: f.use_banner_color.checked ? f.banner_color.value : '',
      };
      if (!data.name) { toast('Geef een naam op', true); return false; }
      const r = isNew ? await api('POST', '/api/admin/categories', data) : await api('PUT', `/api/admin/categories/${cat.id}`, data);
      if (r?.error) { toast(r.error, true); return false; }
      toast(isNew ? `${K.one} aangemaakt` : 'Opgeslagen');
      closeSheet();
      if (isNew && r?.id) location.hash = `#/portfolio/${r.id}`;
      else await rerender();
      return true;
    },
  });
}

function bindBannerEditor(form) {
  const preview = $('#banner-preview');
  const pos = $('#banner-pos');
  const f = form.elements;
  const paint = () => {
    const url = f.banner_url.value;
    preview.style.backgroundImage = url ? `url('${url.replace(/'/g, '%27')}')` : '';
    preview.style.backgroundPosition = `center ${pos.value}%`;
    preview.style.backgroundColor = f.use_banner_color.checked ? f.banner_color.value : '';
    preview.classList.toggle('has-img', !!url);
    const c = f.use_banner_color.checked ? f.banner_color.value : '#efece6';
    const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
    preview.classList.toggle('dark', !url && (0.299 * r + 0.587 * g + 0.114 * b) < 140);
  };
  paint();
  pos.addEventListener('input', paint);
  f.banner_color.addEventListener('input', paint);
  f.use_banner_color.addEventListener('change', paint);
  f.name.addEventListener('input', () => { $('#banner-name').textContent = f.name.value || 'Titel'; });
  $('#banner-remove').onclick = () => {
    f.banner_url.value = '';
    $('#banner-remove').hidden = true;
    $('#banner-pos-row').hidden = true;
    $('#banner-pick-label').textContent = 'Bannerfoto kiezen';
    paint();
  };
  $('#banner-pick').onclick = () => pickFiles(async files => {
    const ui = progressUI($('#banner-progress'), 1);
    try {
      const [up] = await directUpload(files.slice(0, 1), d => ui.update(d));
      f.banner_url.value = up.url;
      $('#banner-remove').hidden = false;
      $('#banner-pos-row').hidden = false;
      $('#banner-pick-label').textContent = 'Andere foto';
      paint();
      ui.done('');
    } catch (err) {
      ui.done('');
      toast('Upload mislukt: ' + err.message, true);
    }
  }, { multiple: false });
}

// ── Privé galerijen ───────────────────────────────────────────────────────────
async function viewPrivateList() {
  const galleries = await api('GET', '/api/admin/private-galleries');
  if (!Array.isArray(galleries)) throw new Error(galleries?.error || 'Kon galerijen niet laden');
  setHeader({
    title: 'Privé galerijen',
    actions: `<button class="btn btn-primary btn-sm" id="new-pg">${icon('plus')}<span>Galerij</span></button>`,
  });
  $('#view').innerHTML = `
    <p class="intro">Een privé galerij is enkel zichtbaar voor je klant. Die gaat naar <a class="link" href="/prive" target="_blank" rel="noopener">${esc(location.host)}/prive</a> en logt in met de toegangscode.</p>
    ${galleries.length ? `<div class="rows">${galleries.map(g => `
      <a class="row" href="#/prive/${g.id}">
        <span class="row-icon">${icon('lock')}</span>
        <span class="row-main">
          <span class="row-title">${esc(g.name)}</span>
          <span class="row-sub">${[g.event_date ? formatDateShort(g.event_date) : '', fotos(g.photo_count), g.description ? esc(g.description) : ''].filter(Boolean).join(' · ')}</span>
        </span>
        <span class="code-chip" title="Toegangscode"><code>${esc(g.password || 'nieuwe code nodig')}</code>
          <button type="button" class="icon-btn small copy-code" data-code="${esc(g.password)}" aria-label="Code kopiëren">${icon('copy')}</button>
        </span>
        <span class="row-chevron">${icon('chevron')}</span>
      </a>`).join('')}</div>`
      : `<button type="button" class="empty empty-action" id="new-pg-empty">${icon('lock')}<p>Nog geen privé galerijen. <strong>Maak er een aan voor je eerste klant.</strong></p></button>`}`;
  $('#new-pg').onclick = () => openPrivateSheet();
  $('#new-pg-empty')?.addEventListener('click', () => openPrivateSheet());
  $$('.copy-code').forEach(b => b.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    copyText(b.dataset.code, 'Code gekopieerd');
  }));
}

function clientMessage(g) {
  return `Beste ${g.name},\n\nJe foto's zijn klaar! Je kan ze bekijken en downloaden via:\n${location.origin}/prive\n\nToegangscode: ${g.password}\n\nTik of klik op een foto om hem te vergroten en te downloaden.`;
}

async function viewPrivateGallery(id) {
  const [galleries, photosResp] = await Promise.all([
    api('GET', '/api/admin/private-galleries'),
    api('GET', `/api/admin/private-photos?gallery_id=${id}`),
  ]);
  if (!Array.isArray(galleries)) throw new Error(galleries?.error || 'Kon galerij niet laden');
  const g = galleries.find(x => x.id === id);
  if (!g) { location.hash = '#/prive'; return; }
  const photos = Array.isArray(photosResp) ? photosResp : [];
  state.uploadTarget = { type: 'private', id: g.id, label: g.name };

  setHeader({
    title: g.name,
    crumbs: [{ href: '#/prive', label: 'Privé galerijen' }],
    actions: `<button class="btn btn-outline btn-sm" id="edit-pg">${icon('edit')}<span class="hide-mobile">Bewerken</span></button>`,
  });

  $('#view').innerHTML = `
    <div class="facts">
      <span class="chip chip-kind">Privé galerij</span>
      ${g.event_date ? `<span class="chip">${icon('calendar')}${formatDateShort(g.event_date)}</span>` : ''}
      <span class="chip">${fotos(photos.length)}</span>
      ${g.description ? `<span class="chip">${esc(g.description)}</span>` : ''}
    </div>

    <section class="panel access">
      <div class="access-code">
        <span class="label">Toegangscode</span>
        <code>${esc(g.password || 'Niet leesbaar, maak een nieuwe code')}</code>
      </div>
      <div class="access-actions">
        <button type="button" class="btn btn-outline btn-sm" id="copy-code">${icon('copy')}<span>Code kopiëren</span></button>
        <button type="button" class="btn btn-outline btn-sm" id="copy-msg">${icon('reply')}<span>Bericht voor klant kopiëren</span></button>
        <button type="button" class="btn btn-ghost btn-sm" id="reset-code">${icon('refresh')}<span>Nieuwe code</span></button>
      </div>
    </section>

    ${photoSectionHtml({ title: 'Foto\'s', photos, tile: p => photoTile(p) })}`;

  $('#edit-pg').onclick = () => openPrivateSheet(g);
  $('#copy-code').onclick = () => copyText(g.password, 'Code gekopieerd');
  $('#copy-msg').onclick = () => copyText(clientMessage(g), 'Bericht gekopieerd. Plak het in je mail of WhatsApp.');
  $('#reset-code').onclick = async () => {
    if (!confirm('Een nieuwe toegangscode maken? De oude code werkt dan niet meer.')) return;
    const r = await api('POST', `/api/admin/private-galleries/${g.id}/reset-password`, {});
    if (r?.error) return toast(r.error, true);
    toast('Nieuwe code gemaakt');
    rerender();
  };

  bindPhotoSection({
    photos,
    upload: files => uploadToPrivate(g.id, files, $('#photo-progress')),
    reorderUrl: '/api/admin/private-photos/reorder',
    deleteUrl: pid => `/api/admin/private-photos/${pid}`,
    menu: (p, anchor) => openMenu(anchor, [
      { icon: 'external', label: 'Foto openen', onClick: () => window.open(p.url, '_blank', 'noopener') },
      '-',
      { icon: 'trash', label: 'Verwijderen', danger: true, onClick: () => deletePhotos([p.id], pid => `/api/admin/private-photos/${pid}`) },
    ]),
  });
}

async function uploadToPrivate(galleryId, files, slot) {
  const r = await uploadPhotos(files, slot, urls => api('POST', '/api/admin/private-photos', { gallery_id: galleryId, urls }));
  if (r.ok) await rerender();
}

function openPrivateSheet(g = null) {
  const isNew = !g;
  openSheet({
    title: isNew ? 'Nieuwe privé galerij' : 'Galerij bewerken',
    submitLabel: isNew ? 'Aanmaken' : 'Opslaan',
    body: `
      <div class="field">
        <label for="p-name">Naam klant of evenement</label>
        <input id="p-name" name="name" required maxlength="120" value="${esc(g?.name || '')}" placeholder="bv. Huwelijk Jan & Marie">
      </div>
      <div class="field">
        <label for="p-desc">Beschrijving <span class="opt">optioneel</span></label>
        <input id="p-desc" name="description" value="${esc(g?.description || '')}" placeholder="bv. Receptie en dansfeest">
      </div>
      <div class="field">
        <label for="p-date">Datum <span class="opt">optioneel</span></label>
        <input id="p-date" type="date" name="event_date" value="${esc(g?.event_date || '')}">
      </div>
      <div class="field">
        <label for="p-code">Toegangscode</label>
        <div class="input-with-btn">
          <input id="p-code" name="password" ${g && !g.password ? 'placeholder="Niet leesbaar, vul een nieuwe in"' : 'required'} minlength="${g ? 4 : 6}" maxlength="64" autocomplete="off" autocapitalize="off" spellcheck="false" class="mono" value="${esc(g ? g.password : randomCode())}">
          <button type="button" class="btn btn-outline" id="p-gen" title="Willekeurige code" aria-label="Willekeurige code">${icon('refresh')}</button>
        </div>
        <small>De klant logt hiermee in op /prive. Elke galerij heeft een eigen code.</small>
      </div>`,
    danger: isNew ? null : {
      label: 'Verwijderen',
      onClick: async () => {
        if (!confirm(`Galerij "${g.name}" en alle foto's verwijderen? Dit kan niet ongedaan gemaakt worden.`)) return;
        const r = await api('DELETE', `/api/admin/private-galleries/${g.id}`);
        if (r?.error) return toast(r.error, true);
        toast('Galerij verwijderd');
        closeSheet();
        location.hash = '#/prive';
      },
    },
    onMount: form => { $('#p-gen').onclick = () => { form.elements.password.value = randomCode(); }; },
    onSubmit: async form => {
      const f = form.elements;
      const data = { name: f.name.value.trim(), description: f.description.value, event_date: f.event_date.value, password: f.password.value.trim() };
      const r = isNew ? await api('POST', '/api/admin/private-galleries', data) : await api('PUT', `/api/admin/private-galleries/${g.id}`, data);
      if (r?.error) { toast(r.error, true); return false; }
      toast(isNew ? 'Galerij aangemaakt' : 'Opgeslagen');
      closeSheet();
      if (isNew && r?.id) location.hash = `#/prive/${r.id}`;
      else await rerender();
      return true;
    },
  });
}

// ── Berichten ─────────────────────────────────────────────────────────────────
async function viewMessages() {
  const msgs = await api('GET', '/api/admin/contacts');
  if (!Array.isArray(msgs)) throw new Error(msgs?.error || 'Kon berichten niet laden');
  const unread = msgs.filter(m => !m.read).length;
  setUnread(unread);
  const filter = sessionStorage.getItem('admin_msg_filter') || 'all';
  const shown = filter === 'unread' ? msgs.filter(m => !m.read) : msgs;
  setHeader({ title: 'Berichten' });
  $('#view').innerHTML = `
    <div class="tabs" role="tablist">
      <button type="button" class="tab ${filter === 'all' ? 'active' : ''}" data-f="all">Alle <span class="count">${msgs.length}</span></button>
      <button type="button" class="tab ${filter === 'unread' ? 'active' : ''}" data-f="unread">Ongelezen <span class="count">${unread}</span></button>
    </div>
    ${shown.length ? `<div class="messages">${shown.map(m => `
      <article class="message ${m.read ? '' : 'unread'}">
        <header>
          <div class="message-who">
            <strong>${esc(m.name)}</strong>
            <a href="mailto:${esc(m.email)}" class="link">${esc(m.email)}</a>
            ${m.phone ? `<a href="tel:${esc(m.phone)}" class="muted">${esc(m.phone)}</a>` : ''}
          </div>
          <time class="muted">${formatDateTime(m.created_at)}</time>
        </header>
        <p class="message-body">${esc(m.message)}</p>
        <footer>
          <a href="mailto:${esc(m.email)}" class="btn btn-primary btn-sm">${icon('reply')}<span>Beantwoorden</span></a>
          ${m.read ? '' : `<button type="button" class="btn btn-outline btn-sm" data-read="${m.id}">${icon('check')}<span>Gelezen</span></button>`}
          <button type="button" class="btn btn-ghost-danger btn-sm" data-del="${m.id}">${icon('trash')}<span>Verwijderen</span></button>
        </footer>
      </article>`).join('')}</div>`
      : `<div class="empty">${icon('mail')}<p>${filter === 'unread' ? 'Geen ongelezen berichten.' : 'Nog geen berichten ontvangen.'}</p></div>`}`;

  $$('.tab').forEach(t => t.addEventListener('click', () => { sessionStorage.setItem('admin_msg_filter', t.dataset.f); rerender(); }));
  $$('[data-read]').forEach(b => b.addEventListener('click', async () => {
    await api('PUT', `/api/admin/contacts/${b.dataset.read}/read`);
    rerender();
  }));
  $$('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('Bericht verwijderen?')) return;
    await api('DELETE', `/api/admin/contacts/${b.dataset.del}`);
    toast('Bericht verwijderd');
    rerender();
  }));
}

// ── Instellingen ──────────────────────────────────────────────────────────────
async function viewSettings() {
  const s = await api('GET', '/api/admin/settings');
  if (!s || s.error) throw new Error(s?.error || 'Instellingen niet geladen');
  setHeader({ title: 'Instellingen' });
  const input = (name, label, attrs = '') => `
    <div class="field"><label for="s-${name}">${label}</label><input id="s-${name}" name="${name}" value="${esc(s[name] || '')}" ${attrs}></div>`;

  $('#view').innerHTML = `
    <form id="settings-form" class="settings">
      <section class="panel">
        <div class="panel-head"><h2>Website</h2></div>
        ${input('site_name', 'Naam website / fotograaf')}
        ${input('hero_title', 'Titel op de startpagina')}
        ${input('hero_subtitle', 'Ondertitel op de startpagina')}
      </section>

      <section class="panel">
        <div class="panel-head"><h2>Contact en sociale media</h2></div>
        ${input('contact_email', 'E-mailadres', 'type="email"')}
        ${input('contact_phone', 'Telefoonnummer', 'type="tel"')}
        ${input('contact_location', 'Locatie')}
        ${input('instagram_url', 'Instagram', 'type="url" placeholder="https://instagram.com/…"')}
        ${input('facebook_url', 'Facebook', 'type="url" placeholder="https://facebook.com/…"')}
      </section>

      <section class="panel panel-wide">
        <div class="panel-head"><h2>Over mij</h2></div>
        <div class="about-grid">
          <div class="profile-pick">
            <div class="profile-img" id="profile-img" style="${s.profile_photo_url ? `background-image:url('${esc(s.profile_photo_url)}')` : ''}">${s.profile_photo_url ? '' : icon('image')}</div>
            <button type="button" class="btn btn-outline btn-sm" id="profile-btn">${icon('upload')}<span>Profielfoto wijzigen</span></button>
            <div class="progress-slot" id="profile-progress"></div>
          </div>
          <div>
            ${input('about_title', 'Titel')}
            <div class="field"><label for="s-about_text">Tekst <span class="opt">lege regel = nieuwe alinea</span></label>
              <textarea id="s-about_text" name="about_text" rows="8">${esc(s.about_text || '')}</textarea></div>
            ${input('about_quote', 'Quote', 'placeholder="Een foto zegt meer dan 1000 woorden"')}
          </div>
        </div>
      </section>

      <div class="save-bar">
        <span class="muted" id="settings-state">Wijzigingen zijn binnen ongeveer een minuut zichtbaar op de website.</span>
        <button type="submit" class="btn btn-primary">Opslaan</button>
      </div>
    </form>

    <section class="panel maintenance">
      <div class="panel-head"><h2>Onderhoud</h2></div>
      <p class="muted">Comprimeert oudere foto's die nog niet geoptimaliseerd zijn en maakt er thumbnails van, zodat de website sneller laadt en minder opslag gebruikt. Nieuwe uploads gebeuren al automatisch. Laat de pagina open tot "Klaar" verschijnt.</p>
      <div class="maint-row">
        <button type="button" class="btn btn-outline btn-sm" id="optimize-btn">${icon('refresh')}<span>Opslag optimaliseren</span></button>
        <span class="muted" id="optimize-progress"></span>
      </div>
    </section>

    <section class="panel maintenance">
      <div class="panel-head"><h2>Back-up</h2></div>
      <p class="muted">Download een kopie van alle teksten, categorieën, berichten en privé galerijen. De foto's zelf zitten er niet in. Het bestand bevat klantgegevens, dus bewaar het op een veilige plek. Toegangscodes staan er versleuteld in.</p>
      <div class="maint-row">
        <button type="button" class="btn btn-outline btn-sm" id="backup-btn">${icon('download')}<span>Back-up downloaden</span></button>
      </div>
    </section>

    <section class="panel hide-desktop">
      <button type="button" class="btn btn-outline btn-block" id="logout-2">${icon('logout')}<span>Uitloggen</span></button>
    </section>`;

  const form = $('#settings-form');
  const stateEl = $('#settings-state');
  form.addEventListener('input', () => { stateEl.textContent = 'Niet-opgeslagen wijzigingen'; stateEl.classList.add('warn'); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const data = {};
    new FormData(form).forEach((v, k) => { data[k] = v; });
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    const r = await api('PUT', '/api/admin/settings', data);
    btn.disabled = false;
    if (r?.error) return toast(r.error, true);
    toast('Instellingen opgeslagen');
    stateEl.textContent = 'Opgeslagen. Binnen ongeveer een minuut zichtbaar op de website.';
    stateEl.classList.remove('warn');
  });
  $('#logout-2').onclick = logout;

  $('#backup-btn').onclick = async () => {
    const btn = $('#backup-btn');
    btn.disabled = true;
    const data = await api('GET', '/api/admin/backup');
    btn.disabled = false;
    if (!data || data.error) return toast(data?.error || 'Back-up mislukt', true);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `back-up-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };

  $('#profile-btn').onclick = () => pickFiles(async files => {
    const slot = $('#profile-progress');
    slot.innerHTML = '<div class="progress"><span class="progress-text">Uploaden…</span><div class="progress-track"><div class="progress-bar indeterminate"></div></div></div>';
    try {
      const fd = new FormData();
      fd.append('file', await resizeImage(files[0]));
      const res = await fetch('/api/admin/upload-profile', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Upload mislukt');
      const img = $('#profile-img');
      img.innerHTML = '';
      img.style.backgroundImage = `url('${data.url}?v=${Date.now()}')`;
      slot.innerHTML = '';
      toast('Profielfoto opgeslagen');
    } catch (err) {
      slot.innerHTML = '';
      toast('Upload mislukt: ' + err.message, true);
    }
  }, { multiple: false });

  $('#optimize-btn').onclick = async () => {
    const btn = $('#optimize-btn');
    const out = $('#optimize-progress');
    btn.disabled = true;
    let processed = 0, failed = 0, saved = 0;
    try {
      while (true) {
        const r = await api('POST', '/api/admin/optimize-storage?limit=4');
        if (!r || r.error) throw new Error(r?.error || 'Mislukt');
        processed += r.processed; failed += r.failed; saved += r.savedBytes || 0;
        out.textContent = `${fotos(processed)} geoptimaliseerd, nog ${r.remaining} te gaan… (${(saved / 1048576).toFixed(1)} MB bespaard)`;
        if (r.remaining === 0 || (r.processed === 0 && r.failed === 0)) break;
      }
      out.innerHTML = `<strong class="ok">Klaar!</strong> ${fotos(processed)} geoptimaliseerd, ${(saved / 1048576).toFixed(1)} MB bespaard.${failed ? ` (${failed} overgeslagen)` : ''}`;
    } catch (err) {
      out.innerHTML = `<span class="err">Fout: ${esc(err.message)}</span>`;
    }
    btn.disabled = false;
  };
}
