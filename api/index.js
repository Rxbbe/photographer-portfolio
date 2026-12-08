require('dotenv').config();
const express = require('express');
const rateLimit = require('express-rate-limit');
const postgres = require('postgres');
const { del, put } = require('@vercel/blob');
const multer = require('multer');
const sharp = require('sharp');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const app = express();
const IS_VERCEL = !!process.env.VERCEL;
if (IS_VERCEL) app.set('trust proxy', 1);

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET ontbreekt. Zet een sterke, geheime waarde in de environment variables (lokaal in .env, in productie in de Vercel project settings).');
}
if (!process.env.ADMIN_PASSWORD_HASH && !process.env.ADMIN_PASSWORD) {
  throw new Error('ADMIN_PASSWORD_HASH of ADMIN_PASSWORD ontbreekt. Zet er een in de environment variables (lokaal in .env, in productie in de Vercel project settings).');
}

const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_HASH = process.env.ADMIN_PASSWORD_HASH || bcrypt.hashSync(process.env.ADMIN_PASSWORD, 10);

// prepare: false → geen server-side prepared statements. Die gaan stuk ("cached plan must not
// change result type") zodra er een kolom bijkomt terwijl een verbinding nog open
// staat, en ze passen ook niet goed bij de connection pooler van Neon.
const sql = postgres(process.env.DATABASE_URL, { max: 1, idle_timeout: 20, connect_timeout: 10, ssl: 'require', prepare: false, onnotice: () => {} });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ─── Rate limiting ─────────────────────────────────────────────────────────────
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Te veel inlogpogingen. Probeer het later opnieuw.' },
});

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Te veel berichten verstuurd. Probeer het later opnieuw.' },
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Te veel verzoeken. Probeer het later opnieuw.' },
});

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const ADMIN_DIR  = path.join(__dirname, '..', 'admin');
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

if (!IS_VERCEL && !fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ─── File delete ───────────────────────────────────────────────────────────────
const isBlobUrl = url => typeof url === 'string' && url.startsWith('https://') &&
  (url.includes('vercel-blob') || url.includes('public.blob.vercel'));

// Verwijdert de grote versie én de thumbnail van een of meer foto's uit Blob storage.
async function deleteFiles(photos) {
  const urls = [...new Set(photos.flatMap(p => [p.url, p.thumb_url]).filter(isBlobUrl))];
  for (let i = 0; i < urls.length; i += 500) {
    try { await del(urls.slice(i, i + 500)); }
    catch (e) { console.error('deleteFiles:', e.message); }
  }
}
const deleteFile = photo => deleteFiles([photo]);

// Lijst met id's uit een request (voor het opslaan van een nieuwe volgorde)
const idList = v => (Array.isArray(v) ? v : []).map(n => parseInt(n, 10)).filter(n => n > 0).slice(0, 5000);

// ─── Image processing (resize + compress → veel minder Blob-opslag & sneller laden) ─
// Genereert een gecomprimeerde "main" versie (voor lightbox/volledig scherm) en een
// kleine "thumb" versie (voor gallery-grids en kaartjes) als WebP.
async function processImage(buffer) {
  const img = sharp(buffer, { failOn: 'none' }).rotate(); // rotate() = auto-oriënteren o.b.v. EXIF
  const [main, thumb] = await Promise.all([
    img.clone().resize({ width: 2400, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true }),
    img.clone().resize({ width: 900, withoutEnlargement: true }).webp({ quality: 70 }).toBuffer({ resolveWithObject: true }),
  ]);
  return {
    mainBuffer: main.data,
    thumbBuffer: thumb.data,
    // Afmetingen van de grote versie: de site gebruikt ze om vooraf de juiste
    // ruimte (beeldverhouding) te reserveren, zodat de grid niet verspringt.
    width: main.info.width,
    height: main.info.height,
    contentType: 'image/webp',
    ext: '.webp',
  };
}

// ─── DB init ───────────────────────────────────────────────────────────────────
async function initDB() {
  await sql`CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL,
    description TEXT DEFAULT '', cover_photo_id INTEGER,
    sort_order INTEGER DEFAULT 0, visible INTEGER DEFAULT 1,
    parent_id INTEGER, created_at TIMESTAMP DEFAULT NOW()
  )`;
  await sql`ALTER TABLE categories ADD COLUMN IF NOT EXISTS parent_id INTEGER`;
  await sql`ALTER TABLE categories ADD COLUMN IF NOT EXISTS event_date TEXT DEFAULT ''`;
  await sql`ALTER TABLE categories ADD COLUMN IF NOT EXISTS banner_url TEXT DEFAULT ''`;
  await sql`ALTER TABLE categories ADD COLUMN IF NOT EXISTS banner_position TEXT DEFAULT '50%'`;
  // Downloadbaar: bezoekers krijgen een downloadknop in de lightbox (geldt ook voor
  // alles eronder). bg_color: eigen achtergrondkleur van de pagina ('' = standaard).
  // Bestaande rijen krijgen de standaard (niet downloadbaar, geen eigen kleur).
  await sql`ALTER TABLE categories ADD COLUMN IF NOT EXISTS downloadable INTEGER NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE categories ADD COLUMN IF NOT EXISTS bg_color TEXT NOT NULL DEFAULT ''`;
  // banner_color: kleur van de titelbanner bovenaan de pagina ('' = standaard)
  await sql`ALTER TABLE categories ADD COLUMN IF NOT EXISTS banner_color TEXT NOT NULL DEFAULT ''`;

  await sql`CREATE TABLE IF NOT EXISTS photos (
    id SERIAL PRIMARY KEY, category_id INTEGER REFERENCES categories(id),
    filename TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
    title TEXT DEFAULT '', description TEXT DEFAULT '',
    sort_order INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT NOW()
  )`;
  await sql`ALTER TABLE photos ADD COLUMN IF NOT EXISTS thumb_url TEXT DEFAULT ''`;
  await sql`ALTER TABLE photos ADD COLUMN IF NOT EXISTS width INTEGER`;
  await sql`ALTER TABLE photos ADD COLUMN IF NOT EXISTS height INTEGER`;

  await sql`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '')`;

  await sql`CREATE TABLE IF NOT EXISTS contacts (
    id SERIAL PRIMARY KEY, name TEXT, email TEXT, phone TEXT, message TEXT,
    read INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT NOW()
  )`;

  await sql`CREATE TABLE IF NOT EXISTS private_galleries (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '',
    password TEXT NOT NULL DEFAULT '', event_date TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT NOW()
  )`;

  await sql`CREATE TABLE IF NOT EXISTS private_photos (
    id SERIAL PRIMARY KEY, gallery_id INTEGER REFERENCES private_galleries(id),
    filename TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
    sort_order INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT NOW()
  )`;
  await sql`ALTER TABLE private_photos ADD COLUMN IF NOT EXISTS thumb_url TEXT DEFAULT ''`;
  await sql`ALTER TABLE private_photos ADD COLUMN IF NOT EXISTS width INTEGER`;
  await sql`ALTER TABLE private_photos ADD COLUMN IF NOT EXISTS height INTEGER`;

  // Standaardwaarden in één query per tabel i.p.v. één per rij (snellere cold start).
  const defaultSettings = [
    ['site_name',       'Arnoud Bex'],
    ['hero_title',      'Arnoud Bex'],
    ['hero_subtitle',   'Elk moment verdient een perfect beeld'],
    ['about_title',     'Over Mij'],
    ['about_text',      'Welkom op mijn portfolio. Ik ben een gepassioneerde fotograaf die de mooiste momenten vastlegt.\n\nFotografie is meer dan een foto nemen — het is een emotie, een verhaal, een herinnering voor altijd.'],
    ['about_quote',     'Een foto zegt meer dan 1000 woorden'],
    ['contact_email',   ''],
    ['contact_phone',   ''],
    ['contact_location','België'],
    ['instagram_url',   ''],
    ['facebook_url',    ''],
    ['profile_photo_url', ''],
  ].map(([key, value]) => ({ key, value }));
  await sql`INSERT INTO settings ${sql(defaultSettings, 'key', 'value')} ON CONFLICT (key) DO NOTHING`;

  const defaultCategories = [
    ['Kinderfotografie',  'kinderfotografie',  'Kinderen vastleggen in hun meest authentieke en ontspannen momenten', 1],
    ['Portretfotografie', 'portretfotografie', 'Professionele portretfotografie die jouw persoonlijkheid weerspiegelt', 2],
    ['Fotoshoot',         'fotoshoot',         'Persoonlijke fotoshoots op maat van jouw wensen', 3],
    ['Evenementen',       'evenementen',       'Evenementen, feesten en speciale gelegenheden vastgelegd', 4],
    ['Diversen',          'diversen',          'Diverse fotografie', 5],
  ].map(([name, slug, description, sort_order]) => ({ name, slug, description, sort_order }));
  await sql`INSERT INTO categories ${sql(defaultCategories, 'name', 'slug', 'description', 'sort_order')} ON CONFLICT (slug) DO NOTHING`;
}

// ─── Middleware ────────────────────────────────────────────────────────────────
// Statische bestanden (HTML/CSS/JS/logo) en de admin-/privé-pagina's hoeven niet
// op de database te wachten: alleen /api-verzoeken doen dat.
let dbReady = null;
const ensureDB = async (req, res, next) => {
  if (!dbReady) dbReady = initDB().catch(e => { dbReady = null; throw e; });
  try { await dbReady; next(); } catch (e) {
    console.error('DB init error:', e.message, e.stack);
    res.status(500).json({ error: 'Database niet beschikbaar: ' + e.message });
  }
};

app.use(express.json());
app.use('/api', apiLimiter, ensureDB);
if (!IS_VERCEL) app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));
app.use(express.static(PUBLIC_DIR));
app.use('/admin', express.static(ADMIN_DIR));
app.get('/prive', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'prive.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(ADMIN_DIR, 'index.html')));

// Publieke GET-antwoorden mogen kort op de Vercel CDN gecachet worden. Bezoekers
// krijgen dan meteen een antwoord (zonder op een slapende database te wachten);
// wijzigingen uit de admin zijn binnen ongeveer een minuut zichtbaar.
// Alleen geslaagde antwoorden krijgen deze header, zodat een fout nooit gecachet wordt.
const sendCached = (res, data) => {
  res.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400');
  res.json(data);
};

// ─── Auth middleware ───────────────────────────────────────────────────────────
const auth = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Niet ingelogd' });
  try { jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Token verlopen' }); }
};

const privateAuth = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Niet ingelogd' });
  try {
    const p = jwt.verify(token, JWT_SECRET);
    if (!p.galleryId) return res.status(401).json({ error: 'Ongeldig token' });
    req.galleryId = p.galleryId;
    return next();
  } catch {
    res.status(401).json({ error: 'Sessie verlopen, log opnieuw in' });
  }
};

// ─── Public API ────────────────────────────────────────────────────────────────
// Categorieën (of subcategorieën) met hun cover-foto en aantal foto's.
// Cover = gekozen cover_photo_id, anders de eerste eigen foto, anders de eerste
// foto uit een subcategorie.
const categoryCards = where => sql`
  SELECT c.*,
    COALESCE(NULLIF(cov.thumb_url,''), cov.url) AS cover_url,
    cov.url AS cover_full_url,
    (SELECT COUNT(*)::int FROM photos
      WHERE category_id = c.id
         OR category_id IN (SELECT id FROM categories WHERE parent_id = c.id)) AS photo_count
  FROM categories c
  LEFT JOIN LATERAL (
    SELECT p.url, p.thumb_url FROM photos p
    WHERE p.id = c.cover_photo_id
       OR p.category_id = c.id
       OR p.category_id IN (SELECT id FROM categories WHERE parent_id = c.id)
    ORDER BY (p.id = c.cover_photo_id) IS TRUE DESC, (p.category_id = c.id) DESC, p.sort_order, p.created_at
    LIMIT 1
  ) cov ON TRUE
  WHERE c.visible = 1 AND ${where}
  ORDER BY c.sort_order, c.name`;

app.get('/api/categories', async (req, res) => {
  try {
    sendCached(res, await categoryCards(sql`c.parent_id IS NULL`));
  } catch (e) { console.error('GET /api/categories:', e); res.status(500).json({ error: e.message || 'DB fout' }); }
});

// Eén request met alles wat een galerijpagina nodig heeft
app.get('/api/gallery/:slug', async (req, res) => {
  try {
    const [cat] = await sql`
      SELECT c.*, pc.slug AS parent_slug, pc.name AS parent_name
      FROM categories c LEFT JOIN categories pc ON c.parent_id = pc.id
      WHERE c.slug = ${req.params.slug} AND c.visible = 1`;
    if (!cat) return res.status(404).json({ error: 'Niet gevonden' });

    const [subcats, photos, [inherited]] = await Promise.all([
      categoryCards(sql`c.parent_id = ${cat.id}`),
      sql`SELECT id, category_id, url, thumb_url, title, width, height FROM photos
          WHERE category_id = ${cat.id}
          ORDER BY sort_order, created_at`,
      // Instellingen erven van bovenliggende categorieën: is "Evenementen" of een
      // evenement downloadbaar, dan ook alles eronder. De achtergrondkleur komt van
      // de dichtstbijzijnde categorie (zichzelf eerst) die er een heeft.
      sql`
        WITH RECURSIVE anc AS (
          SELECT id, parent_id, downloadable, bg_color, banner_color, 0 AS depth FROM categories WHERE id = ${cat.id}
          UNION ALL
          SELECT c.id, c.parent_id, c.downloadable, c.bg_color, c.banner_color, a.depth + 1
          FROM categories c JOIN anc a ON c.id = a.parent_id
          WHERE a.depth < 10
        )
        SELECT
          COALESCE(BOOL_OR(downloadable = 1), FALSE) AS can_download,
          (SELECT bg_color FROM anc WHERE bg_color <> '' ORDER BY depth LIMIT 1) AS page_bg,
          (SELECT banner_color FROM anc WHERE banner_color <> '' ORDER BY depth LIMIT 1) AS header_bg
        FROM anc`,
    ]);
    cat.can_download = !!inherited?.can_download;
    cat.page_bg = inherited?.page_bg || '';
    cat.header_bg = inherited?.header_bg || '';

    sendCached(res, { cat, subcats, photos });
  } catch (e) { console.error('GET /api/gallery:', e); res.status(500).json({ error: 'DB fout' }); }
});

const readSettings = async () => {
  const rows = await sql`SELECT key, value FROM settings`;
  const obj = {}; rows.forEach(r => (obj[r.key] = r.value));
  return obj;
};

app.get('/api/settings', async (req, res) => {
  try { sendCached(res, await readSettings()); }
  catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.post('/api/contact', contactLimiter, async (req, res) => {
  const { name, email, phone, message } = req.body;
  if (!name?.trim() || !email?.trim() || !message?.trim())
    return res.status(400).json({ error: 'Naam, e-mail en bericht zijn verplicht' });
  try {
    await sql`INSERT INTO contacts (name,email,phone,message) VALUES (${name},${email},${phone||''},${message})`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// ─── Admin login ───────────────────────────────────────────────────────────────
app.post('/api/admin/login', loginLimiter, (req, res) => {
  if (!bcrypt.compareSync(req.body.password || '', ADMIN_HASH))
    return res.status(401).json({ error: 'Verkeerd wachtwoord' });
  res.json({ token: jwt.sign({ admin: true }, JWT_SECRET, { expiresIn: '24h' }) });
});

// ─── Admin: categories ─────────────────────────────────────────────────────────
// Enkel een geldige kleur als #rrggbb bewaren (komt in de CSS van de pagina terecht).
const cleanColor = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : '');

app.get('/api/admin/categories', auth, async (req, res) => {
  try {
    const { parent_id } = req.query;
    if (parent_id !== undefined) {
      res.json(await sql`
        SELECT c.*,
          COALESCE(NULLIF(cp.thumb_url,''),cp.url,(SELECT COALESCE(NULLIF(thumb_url,''),url) FROM photos WHERE category_id=c.id ORDER BY sort_order,created_at LIMIT 1)) AS cover_url,
          COUNT(p.id)::int AS photo_count
        FROM categories c LEFT JOIN photos cp ON c.cover_photo_id=cp.id LEFT JOIN photos p ON p.category_id=c.id
        WHERE c.parent_id=${parent_id} GROUP BY c.id,cp.url,cp.thumb_url ORDER BY c.sort_order,c.name`);
    } else {
      res.json(await sql`
        SELECT c.*, COUNT(p.id)::int AS photo_count,
          (EXISTS (SELECT 1 FROM categories ch WHERE ch.parent_id = c.id)) AS has_children,
          (SELECT COALESCE(NULLIF(cp.thumb_url,''), cp.url) FROM photos cp
            WHERE cp.id = c.cover_photo_id
               OR cp.category_id = c.id
               OR cp.category_id IN (SELECT id FROM categories WHERE parent_id = c.id)
            ORDER BY (cp.id = c.cover_photo_id) IS TRUE DESC, (cp.category_id = c.id) DESC, cp.sort_order, cp.created_at
            LIMIT 1) AS cover_url
        FROM categories c LEFT JOIN photos p ON p.category_id=c.id
        GROUP BY c.id ORDER BY c.sort_order,c.name`);
    }
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.post('/api/admin/categories', auth, async (req, res) => {
  const { name, description, visible, parent_id, event_date, banner_url, banner_position } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Naam vereist' });
  const downloadable = req.body.downloadable ? 1 : 0;
  const bgColor = cleanColor(req.body.bg_color) || '';
  const bannerColor = cleanColor(req.body.banner_color) || '';
  const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    const [{ count }] = await sql`SELECT COUNT(*)::int as count FROM categories`;
    const [row] = await sql`
      INSERT INTO categories (name,slug,description,sort_order,visible,parent_id,event_date,banner_url,banner_position,downloadable,bg_color,banner_color)
      VALUES (${name.trim()},${slug},${description||''},${count+1},${visible!==false?1:0},${parent_id||null},${event_date||''},${banner_url||''},${banner_position||'50%'},${downloadable},${bgColor},${bannerColor})
      RETURNING id,slug`;
    res.json({ id: row.id, name: name.trim(), slug: row.slug });
  } catch (e) {
    res.status(500).json({ error: e.message?.includes('unique') ? 'Naam al in gebruik' : 'DB fout' });
  }
});

app.put('/api/admin/categories/:id', auth, async (req, res) => {
  const { name, description, sort_order, visible, parent_id, event_date, banner_url, banner_position } = req.body;
  try {
    // downloadable/bg_color alleen aanpassen als ze meegestuurd worden
    const downloadable = req.body.downloadable === undefined ? null : (req.body.downloadable ? 1 : 0);
    const bgColor = req.body.bg_color === undefined ? null : (cleanColor(req.body.bg_color) || '');
    const bannerColor = req.body.banner_color === undefined ? null : (cleanColor(req.body.banner_color) || '');
    await sql`UPDATE categories SET name=${name},description=${description},sort_order=${sort_order},visible=${visible?1:0},parent_id=${parent_id||null},event_date=${event_date||''},banner_url=${banner_url||''},banner_position=${banner_position||'50%'},
      downloadable=COALESCE(${downloadable}::int, downloadable), bg_color=COALESCE(${bgColor}::text, bg_color),
      banner_color=COALESCE(${bannerColor}::text, banner_color) WHERE id=${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// Volgorde van categorieën / evenementen / subcategorieën opslaan
app.post('/api/admin/categories/reorder', auth, async (req, res) => {
  const ids = idList(req.body.ids);
  if (!ids.length) return res.status(400).json({ error: 'Geen id\'s' });
  try {
    await sql`UPDATE categories AS c SET sort_order = x.ord
      FROM unnest(${ids}::int[]) WITH ORDINALITY AS x(id, ord) WHERE c.id = x.id`;
    res.json({ success: true });
  } catch (e) { console.error('reorder categories:', e); res.status(500).json({ error: 'DB fout' }); }
});

// Verwijdert de categorie met alles eronder (subcategorieën en hun foto's)
app.delete('/api/admin/categories/:id', auth, async (req, res) => {
  try {
    const ids = (await sql`
      WITH RECURSIVE t AS (
        SELECT id, 0 AS depth FROM categories WHERE id = ${req.params.id}
        UNION ALL
        SELECT c.id, t.depth + 1 FROM categories c JOIN t ON c.parent_id = t.id WHERE t.depth < 10
      ) SELECT id FROM t`).map(r => r.id);
    if (!ids.length) return res.json({ success: true });
    const photos = await sql`SELECT url, thumb_url FROM photos WHERE category_id IN ${sql(ids)}`;
    await deleteFiles(photos);
    await sql`DELETE FROM photos WHERE category_id IN ${sql(ids)}`;
    await sql`DELETE FROM categories WHERE id IN ${sql(ids)}`;
    res.json({ success: true });
  } catch (e) { console.error('delete category:', e); res.status(500).json({ error: 'DB fout' }); }
});

app.put('/api/admin/categories/:id/cover', auth, async (req, res) => {
  try {
    await sql`UPDATE categories SET cover_photo_id=${req.body.photo_id} WHERE id=${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// ─── Admin: foto upload ────────────────────────────────────────────────────────
app.post('/api/admin/upload', auth, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Geen bestand' });
  try {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let mainBuffer = req.file.buffer;
    let thumbBuffer = null;
    let width = null, height = null;
    let contentType = req.file.mimetype || 'image/jpeg';
    let ext = path.extname(req.file.originalname).toLowerCase() || '.jpg';
    try {
      ({ mainBuffer, thumbBuffer, width, height, contentType, ext } = await processImage(req.file.buffer));
    } catch (e) {
      console.error('image processing failed, uploading original:', e.message);
    }
    const filename = `${id}${ext}`;
    const thumbName = `${id}-thumb.webp`;
    if (IS_VERCEL || process.env.BLOB_READ_WRITE_TOKEN) {
      const [blob, thumbBlob] = await Promise.all([
        put(filename, mainBuffer, { access: 'public', contentType }),
        thumbBuffer ? put(thumbName, thumbBuffer, { access: 'public', contentType: 'image/webp' }) : null,
      ]);
      return res.json({ url: blob.url, thumbUrl: thumbBlob?.url || '', width, height });
    }
    await fs.promises.writeFile(path.join(UPLOAD_DIR, filename), mainBuffer);
    let thumbUrl = '';
    if (thumbBuffer) {
      await fs.promises.writeFile(path.join(UPLOAD_DIR, thumbName), thumbBuffer);
      thumbUrl = `/uploads/${thumbName}`;
    }
    res.json({ url: `/uploads/${filename}`, thumbUrl, width, height });
  } catch (e) {
    console.error('upload:', e);
    res.status(500).json({ error: 'Upload mislukt: ' + e.message });
  }
});

// ─── Admin: profielfoto upload ────────────────────────────────────────────────
app.post('/api/admin/upload-profile', auth, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Geen bestand' });
  try {
    let buffer = req.file.buffer;
    let ext = path.extname(req.file.originalname).toLowerCase() || '.jpg';
    let contentType = req.file.mimetype || 'image/jpeg';
    try {
      buffer = await sharp(req.file.buffer, { failOn: 'none' }).rotate()
        .resize({ width: 1000, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      ext = '.webp';
      contentType = 'image/webp';
    } catch (e) {
      console.error('profile image processing failed, uploading original:', e.message);
    }

    const [existing] = await sql`SELECT value FROM settings WHERE key='profile_photo_url'`;

    let url;
    if (IS_VERCEL || process.env.BLOB_READ_WRITE_TOKEN) {
      const blob = await put(`profile${ext}`, buffer, {
        access: 'public',
        contentType,
        addRandomSuffix: false,
      });
      url = blob.url;
    } else {
      await fs.promises.writeFile(path.join(UPLOAD_DIR, `profile${ext}`), buffer);
      url = `/uploads/profile${ext}`;
    }
    if (existing?.value && existing.value !== url) await deleteFile({ url: existing.value });
    await sql`INSERT INTO settings (key,value) VALUES ('profile_photo_url',${url}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`;
    res.json({ url });
  } catch (e) {
    console.error('profile upload:', e);
    res.status(500).json({ error: 'Upload mislukt: ' + e.message });
  }
});

// ─── Admin: bestaande foto's optimaliseren (eenmalige opschoning van oude, ────
// ongecomprimeerde uploads in Blob storage). Verwerkt telkens een klein batchje
// (i.v.m. de 30s functie-timeout) — de admin-UI roept dit herhaaldelijk aan tot
// "remaining" 0 is.
app.post('/api/admin/optimize-storage', auth, async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 6, 20);
  try {
    const [legacyPhotos, legacyPrivate] = await Promise.all([
      sql`SELECT id,url FROM photos WHERE thumb_url='' OR thumb_url IS NULL LIMIT ${limit}`,
      sql`SELECT id,url FROM private_photos WHERE thumb_url='' OR thumb_url IS NULL LIMIT ${limit}`,
    ]);

    let processed = 0, failed = 0, bytesBefore = 0, bytesAfter = 0;

    async function migrateOne(table, row) {
      try {
        const resp = await fetch(row.url);
        if (!resp.ok) throw new Error('download mislukt: ' + resp.status);
        const original = Buffer.from(await resp.arrayBuffer());
        const { mainBuffer, thumbBuffer, width, height } = await processImage(original);

        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        let newUrl, newThumbUrl;
        if (IS_VERCEL || process.env.BLOB_READ_WRITE_TOKEN) {
          const [mainBlob, thumbBlob] = await Promise.all([
            put(`${id}.webp`, mainBuffer, { access: 'public', contentType: 'image/webp' }),
            put(`${id}-thumb.webp`, thumbBuffer, { access: 'public', contentType: 'image/webp' }),
          ]);
          newUrl = mainBlob.url; newThumbUrl = thumbBlob.url;
        } else {
          await fs.promises.writeFile(path.join(UPLOAD_DIR, `${id}.webp`), mainBuffer);
          await fs.promises.writeFile(path.join(UPLOAD_DIR, `${id}-thumb.webp`), thumbBuffer);
          newUrl = `/uploads/${id}.webp`; newThumbUrl = `/uploads/${id}-thumb.webp`;
        }

        if (table === 'photos') {
          await sql`UPDATE photos SET url=${newUrl}, thumb_url=${newThumbUrl}, filename=${newUrl}, width=${width}, height=${height} WHERE id=${row.id}`;
        } else {
          await sql`UPDATE private_photos SET url=${newUrl}, thumb_url=${newThumbUrl}, filename=${newUrl}, width=${width}, height=${height} WHERE id=${row.id}`;
        }
        await deleteFile({ url: row.url });

        bytesBefore += original.length;
        bytesAfter += mainBuffer.length + thumbBuffer.length;
        processed++;
      } catch (e) {
        console.error('optimize-storage item mislukt:', table, row.id, e.message);
        failed++;
        // Voorkom een oneindige lus: markeer als "verwerkt" zonder te comprimeren.
        try {
          if (table === 'photos') await sql`UPDATE photos SET thumb_url=url WHERE id=${row.id}`;
          else await sql`UPDATE private_photos SET thumb_url=url WHERE id=${row.id}`;
        } catch {}
      }
    }

    await Promise.all([
      ...legacyPhotos.map(p => migrateOne('photos', p)),
      ...legacyPrivate.map(p => migrateOne('private_photos', p)),
    ]);

    const [[{ remaining_photos }], [{ remaining_private }]] = await Promise.all([
      sql`SELECT COUNT(*)::int AS remaining_photos FROM photos WHERE thumb_url='' OR thumb_url IS NULL`,
      sql`SELECT COUNT(*)::int AS remaining_private FROM private_photos WHERE thumb_url='' OR thumb_url IS NULL`,
    ]);

    res.json({
      processed, failed,
      remaining: remaining_photos + remaining_private,
      bytesBefore, bytesAfter,
      savedBytes: bytesBefore - bytesAfter,
    });
  } catch (e) {
    console.error('optimize-storage:', e);
    res.status(500).json({ error: e.message || 'Optimalisatie mislukt' });
  }
});

// ─── Admin: afmetingen van bestaande foto's aanvullen ─────────────────────────
// Oudere foto's hebben nog geen breedte/hoogte in de database. De admin roept dit
// op de achtergrond in kleine batches aan tot "remaining" 0 is. Alleen de kleine
// thumbnail wordt gedownload en enkel de header ervan uitgelezen.
app.post('/api/admin/backfill-dimensions', auth, async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 10, 25);
  try {
    const [rows, privateRows] = await Promise.all([
      sql`SELECT id, url, thumb_url FROM photos WHERE width IS NULL LIMIT ${limit}`,
      sql`SELECT id, url, thumb_url FROM private_photos WHERE width IS NULL LIMIT ${limit}`,
    ]);

    async function fillOne(table, row) {
      let width = 0, height = 0; // 0 = onbekend, zodat we het niet blijven proberen
      try {
        const src = row.thumb_url || row.url;
        let buffer;
        if (src.startsWith('/uploads/')) {
          buffer = await fs.promises.readFile(path.join(UPLOAD_DIR, path.basename(src)));
        } else {
          const resp = await fetch(src);
          if (!resp.ok) throw new Error('download mislukt: ' + resp.status);
          buffer = Buffer.from(await resp.arrayBuffer());
        }
        const meta = await sharp(buffer, { failOn: 'none' }).metadata();
        // EXIF-oriëntatie 5–8 = 90° gedraaid
        const rotated = meta.orientation >= 5;
        width = (rotated ? meta.height : meta.width) || 0;
        height = (rotated ? meta.width : meta.height) || 0;
      } catch (e) {
        console.error('backfill-dimensions:', table, row.id, e.message);
      }
      if (table === 'photos') await sql`UPDATE photos SET width=${width}, height=${height} WHERE id=${row.id}`;
      else await sql`UPDATE private_photos SET width=${width}, height=${height} WHERE id=${row.id}`;
    }

    await Promise.all([
      ...rows.map(r => fillOne('photos', r)),
      ...privateRows.map(r => fillOne('private_photos', r)),
    ]);

    const [[{ a }], [{ b }]] = await Promise.all([
      sql`SELECT COUNT(*)::int AS a FROM photos WHERE width IS NULL`,
      sql`SELECT COUNT(*)::int AS b FROM private_photos WHERE width IS NULL`,
    ]);
    res.json({ processed: rows.length + privateRows.length, remaining: a + b });
  } catch (e) {
    console.error('backfill-dimensions:', e);
    res.status(500).json({ error: e.message || 'Mislukt' });
  }
});

// ─── Admin: photos ─────────────────────────────────────────────────────────────
app.get('/api/admin/photos', auth, async (req, res) => {
  try {
    const { category_id } = req.query;
    res.json(category_id
      ? await sql`SELECT * FROM photos WHERE category_id=${category_id} ORDER BY sort_order,created_at`
      : await sql`SELECT * FROM photos ORDER BY created_at DESC`);
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// Breedte/hoogte uit een upload-resultaat (null = onbekend, wordt later aangevuld)
const dims = item => {
  const w = parseInt(item?.width, 10), h = parseInt(item?.height, 10);
  return w > 0 && h > 0 ? { width: w, height: h } : { width: null, height: null };
};

app.post('/api/admin/photos', auth, async (req, res) => {
  const { category_id, urls } = req.body;
  if (!urls?.length) return res.status(400).json({ error: 'Geen URLs' });
  try {
    const [{ max_order }] = category_id
      ? await sql`SELECT COALESCE(MAX(sort_order),0)::int AS max_order FROM photos WHERE category_id=${category_id}`
      : await sql`SELECT COALESCE(MAX(sort_order),0)::int AS max_order FROM photos`;
    const inserted = await Promise.all(urls.map(async (item, i) => {
      const url = typeof item === 'string' ? item : item.url;
      const thumbUrl = typeof item === 'string' ? '' : (item.thumbUrl || '');
      const { width, height } = dims(item);
      const [row] = await sql`INSERT INTO photos (category_id,filename,url,thumb_url,width,height,sort_order) VALUES (${category_id||null},${url},${url},${thumbUrl},${width},${height},${max_order+i+1}) RETURNING id,filename,url,thumb_url`;
      return row;
    }));
    res.json(inserted);
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.put('/api/admin/photos/:id', auth, async (req, res) => {
  const { title, description, sort_order, category_id } = req.body;
  try {
    await sql`UPDATE photos SET title=${title||''},description=${description||''},sort_order=${sort_order||0},category_id=${category_id||null} WHERE id=${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.delete('/api/admin/photos/:id', auth, async (req, res) => {
  try {
    const [photo] = await sql`SELECT * FROM photos WHERE id=${req.params.id}`;
    if (!photo) return res.status(404).json({ error: 'Niet gevonden' });
    await deleteFile(photo);
    await sql`UPDATE categories SET cover_photo_id=NULL WHERE cover_photo_id=${req.params.id}`;
    await sql`DELETE FROM photos WHERE id=${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.post('/api/admin/photos/reorder', auth, async (req, res) => {
  const ids = idList(req.body.photo_ids);
  if (!ids.length) return res.status(400).json({ error: 'Geen foto\'s' });
  try {
    await sql`UPDATE photos AS p SET sort_order = x.ord
      FROM unnest(${ids}::int[]) WITH ORDINALITY AS x(id, ord) WHERE p.id = x.id`;
    res.json({ success: true });
  } catch (e) { console.error('reorder photos:', e); res.status(500).json({ error: 'DB fout' }); }
});

// ─── Admin: settings ───────────────────────────────────────────────────────────
// Ongecachete variant voor de admin, zodat net opgeslagen waarden meteen zichtbaar zijn.
app.get('/api/admin/settings', auth, async (req, res) => {
  try { res.json(await readSettings()); }
  catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.put('/api/admin/settings', auth, async (req, res) => {
  try {
    await Promise.all(Object.entries(req.body).map(([k, v]) =>
      sql`INSERT INTO settings (key,value) VALUES (${k},${v}) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// ─── Admin: contacts ───────────────────────────────────────────────────────────
app.get('/api/admin/contacts', auth, async (req, res) => {
  try { res.json(await sql`SELECT * FROM contacts ORDER BY created_at DESC`); }
  catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.put('/api/admin/contacts/:id/read', auth, async (req, res) => {
  try { await sql`UPDATE contacts SET read=1 WHERE id=${req.params.id}`; res.json({ success: true }); }
  catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.delete('/api/admin/contacts/:id', auth, async (req, res) => {
  try { await sql`DELETE FROM contacts WHERE id=${req.params.id}`; res.json({ success: true }); }
  catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// ─── Admin: private galleries ──────────────────────────────────────────────────
app.get('/api/admin/private-galleries', auth, async (req, res) => {
  try {
    res.json(await sql`
      SELECT g.*, COUNT(p.id)::int AS photo_count
      FROM private_galleries g LEFT JOIN private_photos p ON p.gallery_id=g.id
      GROUP BY g.id ORDER BY g.created_at DESC`);
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// Toegangscode uit het formulier (leeg = niet aanpassen / automatisch). Elke code
// moet uniek zijn, want de klant logt enkel met de code in.
const cleanCode = v => (typeof v === 'string' ? v.trim().slice(0, 64) : '');
const codeInUse = async (code, exceptId = 0) =>
  (await sql`SELECT 1 FROM private_galleries WHERE password = ${code} AND id <> ${exceptId} LIMIT 1`).length > 0;

app.post('/api/admin/private-galleries', auth, async (req, res) => {
  const { name, description, event_date } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Naam is verplicht' });
  const password = cleanCode(req.body.password) || Math.random().toString(36).slice(2, 10);
  if (password.length < 4) return res.status(400).json({ error: 'De toegangscode moet minstens 4 tekens hebben' });
  try {
    if (await codeInUse(password)) return res.status(400).json({ error: 'Deze toegangscode is al in gebruik bij een andere galerij' });
    const [row] = await sql`INSERT INTO private_galleries (name,description,password,event_date) VALUES (${name.trim()},${description||''},${password},${event_date||''}) RETURNING id,password`;
    res.json({ id: row.id, password: row.password });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.put('/api/admin/private-galleries/:id', auth, async (req, res) => {
  const { name, description, event_date } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'Naam is verplicht' });
  try {
    const password = cleanCode(req.body.password);
    if (password) {
      if (password.length < 4) return res.status(400).json({ error: 'De toegangscode moet minstens 4 tekens hebben' });
      if (await codeInUse(password, req.params.id)) return res.status(400).json({ error: 'Deze toegangscode is al in gebruik bij een andere galerij' });
    }
    await sql`UPDATE private_galleries SET name=${name.trim()},description=${description||''},event_date=${event_date||''},
      password=COALESCE(${password || null}::text, password) WHERE id=${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.delete('/api/admin/private-galleries/:id', auth, async (req, res) => {
  try {
    const photos = await sql`SELECT url, thumb_url FROM private_photos WHERE gallery_id=${req.params.id}`;
    await deleteFiles(photos);
    await sql`DELETE FROM private_photos WHERE gallery_id=${req.params.id}`;
    await sql`DELETE FROM private_galleries WHERE id=${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.get('/api/admin/private-galleries/:id/password', auth, async (req, res) => {
  try {
    const [g] = await sql`SELECT password FROM private_galleries WHERE id=${req.params.id}`;
    if (!g) return res.status(404).json({ error: 'Niet gevonden' });
    res.json({ password: g.password });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.post('/api/admin/private-galleries/:id/reset-password', auth, async (req, res) => {
  const newPw = Math.random().toString(36).slice(2, 10);
  try {
    await sql`UPDATE private_galleries SET password=${newPw} WHERE id=${req.params.id}`;
    res.json({ password: newPw });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.get('/api/admin/private-photos', auth, async (req, res) => {
  const { gallery_id } = req.query;
  if (!gallery_id) return res.status(400).json({ error: 'gallery_id vereist' });
  try { res.json(await sql`SELECT * FROM private_photos WHERE gallery_id=${gallery_id} ORDER BY sort_order,created_at`); }
  catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.post('/api/admin/private-photos', auth, async (req, res) => {
  const { gallery_id, urls } = req.body;
  if (!gallery_id) return res.status(400).json({ error: 'gallery_id vereist' });
  if (!urls?.length) return res.status(400).json({ error: 'Geen URLs' });
  try {
    const [{ max_order }] = await sql`SELECT COALESCE(MAX(sort_order),0)::int AS max_order FROM private_photos WHERE gallery_id=${gallery_id}`;
    const inserted = await Promise.all(urls.map(async (item, i) => {
      const url = typeof item === 'string' ? item : item.url;
      const thumbUrl = typeof item === 'string' ? '' : (item.thumbUrl || '');
      const { width, height } = dims(item);
      const [row] = await sql`INSERT INTO private_photos (gallery_id,filename,url,thumb_url,width,height,sort_order) VALUES (${gallery_id},${url},${url},${thumbUrl},${width},${height},${max_order+i+1}) RETURNING id,filename,url,thumb_url`;
      return row;
    }));
    res.json(inserted);
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.post('/api/admin/private-photos/reorder', auth, async (req, res) => {
  const ids = idList(req.body.photo_ids);
  if (!ids.length) return res.status(400).json({ error: 'Geen foto\'s' });
  try {
    await sql`UPDATE private_photos AS p SET sort_order = x.ord
      FROM unnest(${ids}::int[]) WITH ORDINALITY AS x(id, ord) WHERE p.id = x.id`;
    res.json({ success: true });
  } catch (e) { console.error('reorder private photos:', e); res.status(500).json({ error: 'DB fout' }); }
});

app.delete('/api/admin/private-photos/:id', auth, async (req, res) => {
  try {
    const [photo] = await sql`SELECT * FROM private_photos WHERE id=${req.params.id}`;
    if (!photo) return res.status(404).json({ error: 'Niet gevonden' });
    await deleteFile(photo);
    await sql`DELETE FROM private_photos WHERE id=${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// ─── Privé galerij (klant) ────────────────────────────────────────────────────
app.post('/api/private/login', loginLimiter, async (req, res) => {
  const { password } = req.body;
  if (!password?.trim()) return res.status(400).json({ error: 'Wachtwoord vereist' });
  try {
    const [gallery] = await sql`SELECT id FROM private_galleries WHERE password = ${password.trim()}`;
    if (!gallery) return res.status(401).json({ error: 'Ongeldig wachtwoord' });
    const token = jwt.sign({ galleryId: gallery.id }, JWT_SECRET, { expiresIn: '30d' });
    res.json({ token });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.get('/api/private/photos', privateAuth, async (req, res) => {
  try {
    const [gallery] = await sql`SELECT id,name,description,event_date FROM private_galleries WHERE id=${req.galleryId}`;
    if (!gallery) return res.status(404).json({ error: 'Galerij niet gevonden' });
    const photos = await sql`SELECT id, url, thumb_url, width, height FROM private_photos WHERE gallery_id=${req.galleryId} ORDER BY sort_order,created_at`;
    res.json({ gallery, photos });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// ─── 404 fallback ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Niet gevonden' });
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
});

// ─── Export (Vercel) + lokale start ───────────────────────────────────────────
module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`\n🌐 Portfolio:   http://localhost:${PORT}`);
    console.log(`🔧 Admin panel: http://localhost:${PORT}/admin\n`);
  });
}
