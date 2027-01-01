const TOKEN_KEY = 'prive_token';

// Tekst uit de database veilig in HTML zetten (ook binnen aanhalingstekens)
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Instellingen en (bij een bewaarde sessie) de foto's tegelijk ophalen
const settingsPromise = fetch('/api/settings').then(r => r.json()).catch(() => ({}));

async function boot() {
  document.getElementById('footer-year').textContent = new Date().getFullYear();
  settingsPromise.then(settings => {
    if (!document.getElementById('prive-gallery').classList.contains('visible')) {
      document.title = `Privé Galerij — ${settings.site_name || 'Fotograaf'}`;
    }
  });

  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    const ok = await loadGallery(token);
    if (ok) return;
  }

  document.getElementById('prive-login').style.display = 'flex';
}

document.getElementById('prive-form').addEventListener('submit', async e => {
  e.preventDefault();
  const password = document.getElementById('prive-password').value;
  const errorEl = document.getElementById('prive-error');
  const btn = document.getElementById('prive-submit');

  errorEl.textContent = '';
  btn.disabled = true;
  btn.textContent = 'Laden...';

  try {
    const res = await fetch('/api/private/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json();
    if (!res.ok) {
      errorEl.textContent = data.error || 'Ongeldige code.';
      btn.disabled = false;
      btn.textContent = 'Toegang';
      return;
    }
    localStorage.setItem(TOKEN_KEY, data.token);
    await loadGallery(data.token);
  } catch {
    errorEl.textContent = 'Er ging iets mis. Probeer opnieuw.';
    btn.disabled = false;
    btn.textContent = 'Toegang';
  }
});

async function loadGallery(token) {
  const res = await fetch('/api/private/photos', {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);

  if (!res?.ok) {
    localStorage.removeItem(TOKEN_KEY);
    return false;
  }

  const { gallery, photos } = await res.json();

  document.getElementById('gallery-name').textContent = gallery.name;
  document.getElementById('gallery-desc').textContent = gallery.description || '';
  document.title = `${gallery.name} — Privé Galerij`;

  if (gallery.event_date) {
    const d = new Date(gallery.event_date);
    document.getElementById('gallery-date').textContent =
      d.toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  const count = photos.length;
  document.getElementById('gallery-count').textContent = `${count} foto${count !== 1 ? "'s" : ''}`;

  // Eerst zichtbaar maken, zodat de grid de juiste breedte kent
  buildNav();
  document.getElementById('prive-gallery').classList.add('visible');
  document.getElementById('prive-login').style.display = 'none';
  window.scrollTo(0, 0);

  const grid = document.getElementById('prive-grid');
  if (!photos.length) {
    grid.innerHTML = '<div class="prive-empty">Er zijn nog geen foto\'s toegevoegd aan jouw galerij.</div>';
  } else {
    renderGalleryGrid(grid, photos, createLightbox(photos));
  }
  return true;
}

document.getElementById('prive-logout').addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  document.getElementById('prive-gallery').classList.remove('visible');
  document.getElementById('prive-login').style.display = 'flex';
  document.getElementById('prive-password').value = '';
  document.getElementById('prive-error').textContent = '';
  document.getElementById('prive-submit').disabled = false;
  document.getElementById('prive-submit').textContent = 'Toegang';
});

let navBuilt = false;
async function buildNav() {
  if (navBuilt) return;
  navBuilt = true;
  const nav = document.getElementById('site-nav');
  const cats = await fetch('/api/categories').then(r => r.json()).catch(() => []);
  let links = `<a href="/">Home</a><a href="/about.html">Over mij</a>`;
  cats.forEach(c => { links += `<a href="/gallery.html?slug=${encodeURIComponent(c.slug)}">${esc(c.name)}</a>`; });
  links += `<a href="/contact.html">Contact</a><a href="/prive" class="active">Privé galerij</a>`;
  nav.innerHTML = links;

  document.getElementById('hamburger').addEventListener('click', () => {
    document.getElementById('hamburger').classList.toggle('open');
    nav.classList.toggle('open');
  });

  window.addEventListener('scroll', () => {
    document.querySelector('.site-header')?.classList.toggle('scrolled', window.scrollY > 20);
  });
}

boot();
