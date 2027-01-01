// ── Data ophalen ──────────────────────────────────────────────────────────────
// Alle API-verzoeken starten meteen en tegelijk (i.p.v. na elkaar), en de
// categorieën worden maar één keer opgehaald voor zowel menu als homepagina.
const fetchJSON = (url, fallback) =>
  fetch(url).then(r => (r.ok ? r.json() : fallback)).catch(() => fallback);

const currentSlug = new URLSearchParams(window.location.search).get('slug');
const settingsPromise = fetchJSON('/api/settings', {});
const categoriesPromise = fetchJSON('/api/categories', []);
const galleryPromise = document.body.dataset.page === 'gallery' && currentSlug
  ? fetchJSON(`/api/gallery/${encodeURIComponent(currentSlug)}`, null)
  : null;

// Tekst uit de database veilig in HTML zetten (ook binnen aanhalingstekens)
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Alleen echte weblinks toelaten (geen javascript: en dergelijke)
const safeLink = v => (/^https?:\/\//i.test(v || '') ? esc(v) : '');

let siteSettings = {};

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  const year = document.getElementById('footer-year');
  if (year) year.textContent = new Date().getFullYear();

  siteSettings = await settingsPromise;
  applyGlobalSettings();
  buildNav();

  const page = document.body.dataset.page;
  if (page === 'home') initHome();
  else if (page === 'gallery') initGallery();
  else if (page === 'about') initAbout();
  else if (page === 'contact') initContact();
  else if (page === 'privacy') initPrivacy();
}

// ── Global settings ───────────────────────────────────────────────────────────
function applyGlobalSettings() {
  document.title = siteSettings.site_name || 'Fotograaf';

  // Social links
  const socials = document.querySelectorAll('.footer-social, .social-links');
  socials.forEach(el => {
    el.innerHTML = '';
    if (safeLink(siteSettings.instagram_url)) {
      el.innerHTML += `<a href="${safeLink(siteSettings.instagram_url)}" target="_blank" rel="noopener" aria-label="Instagram">
        <svg viewBox="0 0 24 24"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>
      </a>`;
    }
    if (safeLink(siteSettings.facebook_url)) {
      el.innerHTML += `<a href="${safeLink(siteSettings.facebook_url)}" target="_blank" rel="noopener" aria-label="Facebook">
        <svg viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
      </a>`;
    }
  });
}

// ── Navigation ────────────────────────────────────────────────────────────────
async function buildNav() {
  const nav = document.getElementById('site-nav');
  if (!nav) return;

  const cats = await categoriesPromise;
  const currentPage = document.body.dataset.page;

  let links = `
    <a href="/" class="${currentPage === 'home' ? 'active' : ''}">Home</a>
    <a href="/about.html" class="${currentPage === 'about' ? 'active' : ''}">Over mij</a>
  `;
  cats.forEach(c => {
    const isActive = currentPage === 'gallery' && currentSlug === c.slug;
    links += `<a href="/gallery.html?slug=${encodeURIComponent(c.slug)}" class="${isActive ? 'active' : ''}">${esc(c.name)}</a>`;
  });
  links += `<a href="/contact.html" class="${currentPage === 'contact' ? 'active' : ''}">Contact</a>`;
  links += `<a href="/prive">Privé galerij</a>`;

  nav.innerHTML = links;

  // Hamburger
  const hamburger = document.getElementById('hamburger');
  if (hamburger) {
    hamburger.addEventListener('click', () => {
      hamburger.classList.toggle('open');
      nav.classList.toggle('open');
    });
  }

  // Scroll shadow
  window.addEventListener('scroll', () => {
    document.querySelector('.site-header')?.classList.toggle('scrolled', window.scrollY > 20);
  });
}

// ── Categoriekaartjes ─────────────────────────────────────────────────────────
// De eerste kaartjes staan boven de vouw: die laden meteen en met voorrang.
function catCard(c, i, { large = false } = {}) {
  let img = `<div class="cat-placeholder">Geen foto's</div>`;
  if (c.cover_url) {
    const eager = i < 3;
    const attrs = [
      `src="${esc(c.cover_url)}"`,
      `alt="${esc(c.name)}"`,
      `loading="${eager ? 'eager' : 'lazy'}"`,
      `decoding="async"`,
      i === 0 ? `fetchpriority="high"` : '',
    ];
    // Brede kaart (evenementen-spotlight): grote versie op brede schermen
    if (large && c.cover_full_url && c.cover_full_url !== c.cover_url) {
      attrs.push(`srcset="${esc(c.cover_url)} 900w, ${esc(c.cover_full_url)} 2400w"`, `sizes="100vw"`);
    }
    img = `<img ${attrs.filter(Boolean).join(' ')}>`;
  }
  return `
    <a href="/gallery.html?slug=${encodeURIComponent(c.slug)}" class="cat-card">
      ${img}
      <div class="cat-card-overlay">
        <div class="cat-card-name">${esc(c.name)}</div>
        ${c.description ? `<div class="cat-card-desc">${esc(c.description)}</div>` : ''}
        <div class="cat-card-count">${c.photo_count} foto${c.photo_count !== 1 ? "'s" : ''}</div>
      </div>
    </a>`;
}

// ── Homepage ──────────────────────────────────────────────────────────────────
async function initHome() {
  const heroTitle = document.getElementById('hero-title');
  const heroSub = document.getElementById('hero-subtitle');
  if (heroTitle) heroTitle.innerHTML = esc(siteSettings.hero_title).replace(/\n/g, '<br>') || 'Fotograaf';
  if (heroSub) heroSub.textContent = siteSettings.hero_subtitle || '';

  const grid = document.getElementById('categories-grid');
  if (!grid) return;

  const cats = await categoriesPromise;
  if (!cats.length) {
    grid.innerHTML = '<p style="text-align:center;color:#888;padding:3rem">Nog geen categorieën aangemaakt.</p>';
    return;
  }

  const events = cats.find(c => c.slug === 'evenementen');
  const others = cats.filter(c => c.slug !== 'evenementen');
  const offset = events ? 1 : 0;

  grid.className = 'home-layout';
  grid.innerHTML =
    (events ? `<div class="events-spotlight">${catCard(events, 0, { large: true })}</div>` : '') +
    (others.length ? `<div class="categories-grid">${others.map((c, i) => catCard(c, i + offset)).join('')}</div>` : '');
}

// Eigen achtergrondkleur (ingesteld in de admin) + leesbare tekstkleur erbij
function applyPageBackground(color) {
  if (!/^#[0-9a-f]{6}$/i.test(color || '')) return;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4;
  const root = document.body.style;
  root.setProperty('--page-bg', color);
  root.setProperty('--page-fg', dark ? '#f5f5f5' : '#0a0a0a');
  root.setProperty('--page-muted', dark ? 'rgba(255,255,255,0.65)' : 'rgba(10,10,10,0.6)');
  document.body.classList.add('custom-bg');
}

// Titelbanner bovenaan: eigen bannerfoto en/of eigen kleur (ingesteld in de admin)
function applyHeaderBanner(cat) {
  const header = document.querySelector('.gallery-header');
  if (!header) return;
  const color = /^#[0-9a-f]{6}$/i.test(cat.header_bg || '') ? cat.header_bg : '';
  if (color) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
      .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4;
    header.style.setProperty('--header-bg', color);
    header.style.setProperty('--header-fg', dark ? '#f5f5f5' : '#0a0a0a');
    header.style.setProperty('--header-muted', dark ? 'rgba(255,255,255,0.7)' : 'rgba(10,10,10,0.6)');
    header.classList.add('has-color');
  }
  if (cat.banner_url && /^(https:\/\/|\/uploads\/)/.test(cat.banner_url)) {
    const pos = /^\d{1,3}%$/.test(cat.banner_position || '') ? cat.banner_position : '50%';
    header.style.setProperty('--banner-img', `url("${cat.banner_url.replace(/"/g, '%22')}")`);
    header.style.setProperty('--banner-pos', pos);
    header.classList.add('has-banner');
  }
}

// ── Gallery page ──────────────────────────────────────────────────────────────
async function initGallery() {
  if (!currentSlug) { window.location.href = '/'; return; }

  const grid = document.getElementById('gallery-grid');

  try {
    const data = await galleryPromise;
    if (!data?.cat) { window.location.href = '/'; return; }

    const { cat, subcats, photos } = data;

    document.title = `${cat.name} — ${siteSettings.site_name || 'Fotograaf'}`;
    const h1 = document.getElementById('gallery-title');
    const desc = document.getElementById('gallery-desc');
    if (h1) h1.textContent = cat.name;
    if (desc) desc.textContent = cat.description || '';

    const backLink = document.querySelector('.back-link');
    if (backLink && cat.parent_slug) {
      backLink.href = `/gallery.html?slug=${encodeURIComponent(cat.parent_slug)}`;
      backLink.lastChild.textContent = ` Terug naar ${cat.parent_name}`;
    }

    applyPageBackground(cat.page_bg);
    applyHeaderBanner(cat);
    const dl = document.getElementById('lb-download');
    if (dl) dl.hidden = !cat.can_download;

    if (!grid) return;
    const openLightbox = createLightbox(photos);

    if (subcats.length > 0) {
      // Subcategorieën — altijd als klikbare mappen tonen (net als de evenementen zelf)
      const cards = subcats.map((c, i) => catCard(c, i)).join('');

      if (cat.parent_id) {
        // Evenement met subcategorieën — mappen bovenaan, losse foto's als grid eronder
        grid.className = 'event-sections';
        grid.innerHTML = `<div class="categories-grid subcat-folders">${cards}</div>`;
        if (photos.length) {
          const photoGrid = document.createElement('div');
          grid.appendChild(photoGrid);
          renderGalleryGrid(photoGrid, photos, openLightbox);
        }
      } else {
        // Top-niveau categorie (bv. Evenementen) — klikbare kaartjes
        grid.className = 'categories-grid subcat-cards';
        grid.innerHTML = cards;
      }
      return;
    }

    if (!photos.length) {
      grid.innerHTML = '<div class="gallery-empty">Nog geen foto\'s in deze categorie.</div>';
      return;
    }

    renderGalleryGrid(grid, photos, openLightbox);
  } catch {
    if (grid) grid.innerHTML = '<div class="gallery-empty">Er ging iets mis. Probeer de pagina opnieuw te laden.</div>';
  }
}

// ── About page ────────────────────────────────────────────────────────────────
function initAbout() {
  const title = document.getElementById('about-title');
  const text = document.getElementById('about-text');
  const quote = document.getElementById('about-quote');

  if (title) title.textContent = siteSettings.about_title || 'Over Mij';
  if (text) text.textContent = siteSettings.about_text || '';

  const profileImg = document.getElementById('about-profile-img');
  const profileWrap = document.getElementById('about-image-wrap');
  if (profileImg && profileWrap && siteSettings.profile_photo_url) {
    profileImg.addEventListener('error', () => { profileWrap.style.display = 'none'; });
    profileImg.fetchPriority = 'high';
    profileImg.src = siteSettings.profile_photo_url;
    profileWrap.style.display = '';
  }

  if (quote) {
    if (siteSettings.about_quote) {
      quote.textContent = `"${siteSettings.about_quote}"`;
      quote.style.display = '';
    } else {
      quote.style.display = 'none';
    }
  }

  document.title = `Over mij — ${siteSettings.site_name || 'Fotograaf'}`;
}

// ── Contact page ──────────────────────────────────────────────────────────────
function initContact() {
  document.title = `Contact — ${siteSettings.site_name || 'Fotograaf'}`;

  const emailEl = document.getElementById('contact-email');
  const phoneEl = document.getElementById('contact-phone');
  const locationEl = document.getElementById('contact-location');

  if (emailEl && siteSettings.contact_email) {
    emailEl.href = `mailto:${siteSettings.contact_email}`;
    emailEl.querySelector('span').textContent = siteSettings.contact_email;
    emailEl.parentElement.style.display = '';
  }
  if (phoneEl && siteSettings.contact_phone) {
    phoneEl.href = `tel:${siteSettings.contact_phone}`;
    phoneEl.querySelector('span').textContent = siteSettings.contact_phone;
    phoneEl.parentElement.style.display = '';
  }
  if (locationEl && siteSettings.contact_location) {
    locationEl.textContent = siteSettings.contact_location;
  }

  const form = document.getElementById('contact-form');
  const msg = document.getElementById('form-message');

  form?.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Versturen...';

    const data = {
      name: form.name.value,
      email: form.email.value,
      phone: form.phone.value,
      message: form.message.value,
    };

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        msg.className = 'form-message success';
        msg.textContent = 'Bedankt! Ik neem zo snel mogelijk contact met je op.';
        form.reset();
      } else {
        const err = await res.json();
        msg.className = 'form-message error';
        msg.textContent = err.error || 'Er ging iets mis. Probeer opnieuw.';
      }
    } catch {
      msg.className = 'form-message error';
      msg.textContent = 'Er ging iets mis. Controleer je verbinding.';
    } finally {
      msg.style.display = '';
      btn.disabled = false;
      btn.textContent = 'Versturen';
    }
  });
}

// ── Privacy page ──────────────────────────────────────────────────────────────
function initPrivacy() {
  document.title = `Privacyverklaring — ${siteSettings.site_name || 'Fotograaf'}`;

  document.querySelectorAll('#legal-site-name, #legal-owner-name').forEach(el => {
    if (siteSettings.site_name) el.textContent = siteSettings.site_name;
  });

  if (siteSettings.contact_email) {
    document.querySelectorAll('#legal-owner-email, #legal-owner-email-2').forEach(el => {
      el.href = `mailto:${siteSettings.contact_email}`;
      el.textContent = siteSettings.contact_email;
    });
  }
}

document.addEventListener('DOMContentLoaded', init);
