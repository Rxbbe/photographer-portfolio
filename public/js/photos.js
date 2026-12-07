// ── Gedeelde foto-weergave (publieke galerij + privé galerij) ─────────────────
// • Masonry-grid met vaste kolommen: elke foto krijgt meteen haar plek en ruimte
//   (breedte/hoogte uit de database), dus niets verspringt tijdens het laden.
// • Alleen de bovenste foto's laden meteen (met voorrang), de rest pas bij scrollen.
// • Lightbox toont meteen de (al geladen) thumbnail en wisselt naar de grote versie
//   zodra die binnen is; de volgende/vorige foto wordt alvast voorgeladen.

const OVERLAY_SVG = `<svg viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>`;

const EAGER_COUNT = 6;      // foto's die meteen laden (boven de vouw)
const PRIORITY_COUNT = 3;   // waarvan met hoge prioriteit

function photoRatio(p) {
  return p.width > 0 && p.height > 0 ? p.height / p.width : null;
}

// Zelfde breekpunten als voorheen in de CSS
function masonryColumnCount() {
  const w = window.innerWidth;
  if (w <= 480) return 1;
  if (w <= 768) return 2;
  if (w >= 2200) return 5;
  if (w >= 1600) return 4;
  return 3;
}

function buildGalleryItem(p, i, onOpen) {
  const item = document.createElement('div');
  item.className = 'gallery-item';

  const img = document.createElement('img');
  img.alt = p.title || '';
  img.decoding = 'async';
  if (i < EAGER_COUNT) {
    img.loading = 'eager';
    if (i < PRIORITY_COUNT) img.fetchPriority = 'high';
  } else {
    img.loading = 'lazy';
  }
  if (photoRatio(p)) {
    img.width = p.width;
    img.height = p.height;
  } else {
    // Afmeting nog onbekend: reserveer een redelijke ruimte tot de foto geladen is
    img.style.aspectRatio = '4 / 3';
    img.addEventListener('load', () => { img.style.aspectRatio = ''; }, { once: true });
  }
  img.src = p.thumb_url || p.url;

  const overlay = document.createElement('div');
  overlay.className = 'gallery-item-overlay';
  overlay.innerHTML = OVERLAY_SVG;

  item.append(img, overlay);
  item.addEventListener('click', () => onOpen(i));
  return item;
}

function renderGalleryGrid(grid, photos, onOpen) {
  const items = photos.map((p, i) => buildGalleryItem(p, i, onOpen));
  let currentCols = 0;

  function layout() {
    const n = masonryColumnCount();
    if (n === currentCols) return;
    currentCols = n;
    const cols = Array.from({ length: n }, () => {
      const c = document.createElement('div');
      c.className = 'masonry-col';
      return c;
    });
    // Telkens in de kortste kolom → leesvolgorde blijft van links naar rechts
    const heights = new Array(n).fill(0);
    items.forEach((el, i) => {
      const k = heights.indexOf(Math.min(...heights));
      cols[k].appendChild(el);
      heights[k] += photoRatio(photos[i]) || 0.75;
    });
    grid.replaceChildren(...cols);
  }

  grid.classList.add('gallery-grid');
  layout();
  let t;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(layout, 150); });
}

// Vercel Blob stuurt het bestand als download mee met ?download=1; zonder dat opent
// de browser de foto gewoon (het download-attribuut werkt niet op een ander domein).
function downloadUrl(url) {
  try {
    const u = new URL(url, location.href);
    if (u.hostname.endsWith('.blob.vercel-storage.com')) u.searchParams.set('download', '1');
    return u.href;
  } catch { return url; }
}

// ── Lightbox ──────────────────────────────────────────────────────────────────
// Geeft een open(index)-functie terug. Optionele elementen: #lb-caption, #lb-download.
// Opnieuw aanroepen (bv. na opnieuw inloggen) vervangt enkel de lijst met foto's.
function createLightbox(newPhotos) {
  const lb = document.getElementById('lightbox');
  if (!lb) return () => {};
  if (lb._lightbox) { lb._lightbox.setPhotos(newPhotos); return lb._lightbox.open; }

  let photos = newPhotos;

  const img = document.getElementById('lb-img');
  const caption = document.getElementById('lb-caption');
  const counter = document.getElementById('lb-counter');
  const download = document.getElementById('lb-download');
  const preloaded = new Set();
  let index = 0;
  let touchStartX = 0;

  img.decoding = 'async';
  img.addEventListener('load', () => {
    if (img.naturalWidth) img.style.setProperty('--ar', img.naturalWidth / img.naturalHeight);
  });

  function preload(p) {
    if (!p || preloaded.has(p.url)) return;
    preloaded.add(p.url);
    const pre = new Image();
    pre.decoding = 'async';
    pre.src = p.url;
  }

  function render(animate) {
    const p = photos[index];
    const small = p.thumb_url || p.url;
    const ratio = photoRatio(p);
    if (ratio) img.style.setProperty('--ar', 1 / ratio);

    // 1) meteen de thumbnail (staat al in de cache van de grid)
    img.src = small;
    img.alt = p.title || '';

    // 2) daarna de grote versie, zodra die volledig geladen en gedecodeerd is
    if (p.url !== small) {
      const full = new Image();
      full.decoding = 'async';
      full.src = p.url;
      preloaded.add(p.url);
      const swap = () => { if (photos[index] === p) img.src = p.url; };
      (full.decode ? full.decode() : Promise.reject()).then(swap, () => { full.onload = swap; if (full.complete) swap(); });
    }

    if (caption) caption.textContent = p.title || '';
    if (counter) counter.textContent = `${index + 1} / ${photos.length}`;
    if (download) download.href = downloadUrl(p.url);

    if (animate) {
      img.style.animation = 'none';
      img.offsetHeight;
      img.style.animation = '';
    }

    // Buren alvast ophalen zodat bladeren direct gaat
    preload(photos[(index + 1) % photos.length]);
    preload(photos[(index - 1 + photos.length) % photos.length]);
  }

  function open(i) {
    index = i;
    render(true);
    lb.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function close() {
    lb.classList.remove('open');
    document.body.style.overflow = '';
  }

  function move(dir) {
    index = (index + dir + photos.length) % photos.length;
    render(true);
  }

  document.getElementById('lb-close').addEventListener('click', close);
  document.getElementById('lb-prev').addEventListener('click', () => move(-1));
  document.getElementById('lb-next').addEventListener('click', () => move(1));
  lb.addEventListener('click', e => { if (e.target === lb) close(); });
  document.addEventListener('keydown', e => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') move(-1);
    if (e.key === 'ArrowRight') move(1);
  });
  lb.addEventListener('touchstart', e => { touchStartX = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 50) move(dx < 0 ? 1 : -1);
  });

  lb._lightbox = { open, setPhotos: list => { photos = list; } };
  return open;
}
