require('dotenv').config();
const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const postgres = require('postgres');
const { del, list, put } = require('@vercel/blob');
const multer = require('multer');
const sharp = require('sharp');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const zlib = require('zlib');
const { headers: HEADER_RULES } = require('../vercel.json');

const app = express();
app.disable('x-powered-by');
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

// ssl 'verify-full' → versleuteld én het certificaat van de databaseserver wordt
// gecontroleerd. Alleen een database op je eigen computer mag zonder.
const LOCAL_DB = !IS_VERCEL && /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '');

// prepare: false → geen server-side prepared statements. Die gaan stuk ("cached plan must not
// change result type") zodra er een kolom bijkomt terwijl een verbinding nog open
// staat, en ze passen ook niet goed bij de connection pooler van Neon.
const sql = postgres(process.env.DATABASE_URL, { max: 1, idle_timeout: 20, connect_timeout: 10, ssl: LOCAL_DB ? false : 'verify-full', prepare: false, onnotice: () => {} });

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ─── Kleine hulpjes voor veilige invoer en sleutels ────────────────────────────
// Invoer van buitenaf kan elk type hebben (getal, object, lijst): maak er altijd
// een tekst met een maximumlengte van, zodat verder niets kan crashen.
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isImageUrl = v => typeof v === 'string' && v.length <= 1000 &&
  (/^https:\/\/[^\s"'<>\\]+$/.test(v) || /^\/uploads\/[\w.-]+$/.test(v));

const fingerprint = v => crypto.createHmac('sha256', JWT_SECRET).update(String(v)).digest('base64url').slice(0, 22);

function safeEqual(a, b) {
  const h = v => crypto.createHash('sha256').update(String(v)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

// Zelfde tekens als de codegenerator in de admin (geen 0/o, 1/l/i)
function randomCode(length = 10) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length }, () => chars[crypto.randomInt(chars.length)]).join('');
}

// ─── Toegangscodes van privégalerijen versleutelen ────────────────────────────
// De fotograaf moet een code kunnen opzoeken, dus versleutelen we ze (AES-256-GCM) in
// plaats van ze te hashen. code_hash dient om een galerij snel op code te vinden.
// De sleutel is CODE_KEY, of anders JWT_SECRET. Wijzigt die, dan zijn bestaande codes
// niet meer leesbaar en moet de fotograaf per galerij een nieuwe code maken.
// Previews delen de database met de live site: die schrijven bewust nog leesbare codes,
// zodat testen nooit iets kapotmaakt op een live versie die versleuteling nog niet kent.
const ENCRYPT_CODES = !IS_VERCEL || process.env.VERCEL_ENV === 'production';
const CODE_PREFIX = 'enc:v1:';
const codeKeyFor = use => Buffer.from(crypto.hkdfSync('sha256', process.env.CODE_KEY || JWT_SECRET, '', `gallery-code-${use}`, 32));
const CODE_KEY = codeKeyFor('encrypt');
const CODE_HASH_KEY = codeKeyFor('lookup');
const hashCode = code => crypto.createHmac('sha256', CODE_HASH_KEY).update(code).digest('base64url');

function encryptCode(code) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', CODE_KEY, iv);
  const body = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return CODE_PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

// Geeft de leesbare code terug, of '' als die met de huidige sleutel niet te lezen is
function readCode(stored) {
  if (!stored?.startsWith(CODE_PREFIX)) return stored || '';
  try {
    const data = Buffer.from(stored.slice(CODE_PREFIX.length), 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', CODE_KEY, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  } catch { return ''; }
}

// Kolomwaarden om een code op te slaan
const codeColumns = code => (ENCRYPT_CODES
  ? { password: encryptCode(code), code_hash: hashCode(code) }
  : { password: code, code_hash: null });

// Voorwaarde "deze galerij heeft deze code", voor versleutelde én nog leesbare rijen
const hasCode = code => sql`((password LIKE ${CODE_PREFIX + '%'} AND code_hash = ${hashCode(code)})
  OR (password NOT LIKE ${CODE_PREFIX + '%'} AND password = ${code}))`;

// Zet nog leesbare codes om. Elke rij wordt alleen aangepast als de code intussen
// niet gewijzigd is, dus dit mag op meerdere servers tegelijk lopen.
async function encryptExistingCodes() {
  if (!ENCRYPT_CODES) return;
  const rows = await sql`SELECT id, password FROM private_galleries WHERE password <> '' AND password NOT LIKE ${CODE_PREFIX + '%'}`;
  for (const { id, password } of rows)
    await sql`UPDATE private_galleries SET ${sql(codeColumns(password))} WHERE id = ${id} AND password = ${password}`;
}

// ─── Rate limiting ─────────────────────────────────────────────────────────────
// Op Vercel draaien er meerdere kopieën van de server naast elkaar, elk met een eigen
// geheugen. Voor de logins en het contactformulier tellen we daarom in de database,
// anders krijgt een bot bij elke kopie opnieuw 5 pogingen. IP-adressen worden enkel
// gehasht bewaard en verdwijnen zodra het tijdvak voorbij is.
class DbRateStore {
  constructor(prefix) { this.prefix = `${prefix}:`; this.localKeys = false; }
  init(options) { this.windowMs = options.windowMs; }
  key(k) { return this.prefix + fingerprint(k); }
  async increment(k) {
    await sql`DELETE FROM rate_limits WHERE reset_at < NOW()`;
    const [row] = await sql`
      INSERT INTO rate_limits (key, hits, reset_at)
      VALUES (${this.key(k)}, 1, NOW() + ${this.windowMs}::int * INTERVAL '1 millisecond')
      ON CONFLICT (key) DO UPDATE SET hits = rate_limits.hits + 1
      RETURNING hits, reset_at`;
    return { totalHits: row.hits, resetTime: row.reset_at };
  }
  async decrement(k) { await sql`UPDATE rate_limits SET hits = GREATEST(hits - 1, 0) WHERE key = ${this.key(k)}`; }
  async resetKey(k) { await sql`DELETE FROM rate_limits WHERE key = ${this.key(k)}`; }
}

// Alleen mislukte pogingen tellen mee: gasten op hetzelfde wifi-netwerk die de juiste
// code invullen, blokkeren elkaar dus niet.
// (Zelf terugtellen vóór het antwoord weg is: daarna kan Vercel de functie pauzeren.)
const loginLimiter = name => {
  const store = new DbRateStore(name);
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    keyGenerator: req => {
      const key = ipKeyGenerator(req.ip);
      req.forgiveAttempt = () => store.decrement(key);
      return key;
    },
    standardHeaders: true,
    legacyHeaders: false,
    store,
    message: { error: 'Te veel inlogpogingen. Probeer het over een kwartier opnieuw.' },
  });
};

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  store: new DbRateStore('contact'),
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

  await sql`ALTER TABLE private_galleries ADD COLUMN IF NOT EXISTS code_hash TEXT`;
  await encryptExistingCodes();

  await sql`CREATE TABLE IF NOT EXISTS private_photos (
    id SERIAL PRIMARY KEY, gallery_id INTEGER REFERENCES private_galleries(id),
    filename TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
    sort_order INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT NOW()
  )`;
  await sql`ALTER TABLE private_photos ADD COLUMN IF NOT EXISTS thumb_url TEXT DEFAULT ''`;
  await sql`ALTER TABLE private_photos ADD COLUMN IF NOT EXISTS width INTEGER`;
  await sql`ALTER TABLE private_photos ADD COLUMN IF NOT EXISTS height INTEGER`;

  // Tellers voor de rate limiting (zie DbRateStore)
  await sql`CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY, hits INTEGER NOT NULL DEFAULT 0, reset_at TIMESTAMPTZ NOT NULL
  )`;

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
    res.status(500).json({ error: 'De website is even niet bereikbaar. Probeer het zo opnieuw.' });
  }
};

// Beveiligingsheaders (o.a. CSP en HSTS) staan in vercel.json. Vercel zet ze zelf op
// elk antwoord; lokaal doen we dat hier, zodat je met dezelfde regels test.
if (!IS_VERCEL) {
  const rules = HEADER_RULES.map(h => ({ re: new RegExp(`^${h.source}$`), headers: h.headers }));
  app.use((req, res, next) => {
    for (const rule of rules) if (rule.re.test(req.path)) for (const { key, value } of rule.headers) res.set(key, value);
    next();
  });
}

app.use(express.json({ limit: '1mb' }));
// Antwoorden met privégegevens nooit laten bewaren door browser of CDN
app.use(['/api/admin', '/api/private', '/api/cron'], (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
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
const bearer = req => req.headers.authorization?.split(' ')[1];
const readToken = token => jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });

// Controleert handtekening, rol en versie. "v" hangt af van het wachtwoord: wijzigt dat,
// dan vervallen alle bestaande sessies.
const ADMIN_VERSION = fingerprint(`admin:${process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD}`);
const auth = (req, res, next) => {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: 'Niet ingelogd' });
  try {
    const p = readToken(token);
    if (p.admin !== true || p.v !== ADMIN_VERSION) return res.status(401).json({ error: 'Niet ingelogd' });
    next();
  } catch { res.status(401).json({ error: 'Sessie verlopen' }); }
};

const galleryVersion = g => fingerprint(`gallery:${g.id}:${readCode(g.password) || g.password}`);
const privateAuth = async (req, res, next) => {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: 'Niet ingelogd' });
  let p;
  try { p = readToken(token); } catch { return res.status(401).json({ error: 'Sessie verlopen, log opnieuw in' }); }
  if (!Number.isInteger(p.galleryId)) return res.status(401).json({ error: 'Ongeldig token' });
  try {
    const [gallery] = await sql`SELECT * FROM private_galleries WHERE id=${p.galleryId}`;
    // Nieuwe toegangscode ingesteld → wie met de oude code binnen was, moet opnieuw inloggen
    if (!gallery || p.v !== galleryVersion(gallery)) return res.status(401).json({ error: 'Sessie verlopen, log opnieuw in' });
    req.gallery = gallery;
    next();
  } catch (e) { console.error('privateAuth:', e); res.status(500).json({ error: 'DB fout' }); }
};

// Id's in de URL moeten altijd een geheel getal zijn
app.param('id', (req, res, next, id) =>
  (/^\d{1,9}$/.test(id) ? next() : res.status(400).json({ error: 'Ongeldig id' })));
const queryId = v => (/^\d{1,9}$/.test(v) ? Number(v) : null);
const bodyId = v => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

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
  } catch (e) { console.error('GET /api/categories:', e); res.status(500).json({ error: 'DB fout' }); }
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
  const name = str(req.body.name, 120), email = str(req.body.email, 200);
  const phone = str(req.body.phone, 40), message = str(req.body.message, 5000);
  if (!name || !email || !message)
    return res.status(400).json({ error: 'Naam, e-mail en bericht zijn verplicht' });
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email))
    return res.status(400).json({ error: 'Vul een geldig e-mailadres in' });
  try {
    await sql`INSERT INTO contacts (name,email,phone,message) VALUES (${name},${email},${phone},${message})`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// ─── Admin login ───────────────────────────────────────────────────────────────
app.post('/api/admin/login', loginLimiter('admin-login'), async (req, res) => {
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!await bcrypt.compare(password, ADMIN_HASH))
    return res.status(401).json({ error: 'Verkeerd wachtwoord' });
  await req.forgiveAttempt().catch(e => console.error('rate limit:', e.message));
  res.json({ token: jwt.sign({ admin: true, v: ADMIN_VERSION }, JWT_SECRET, { expiresIn: '24h' }) });
});

// ─── Admin: categories ─────────────────────────────────────────────────────────
// Enkel een geldige kleur als #rrggbb bewaren (komt in de CSS van de pagina terecht).
const cleanColor = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : '');

const categoryInput = b => ({
  name: str(b.name, 120),
  description: str(b.description, 2000),
  event_date: str(b.event_date, 40),
  banner_url: isImageUrl(b.banner_url) ? b.banner_url : '',
  banner_position: /^\d{1,3}%$/.test(b.banner_position) ? b.banner_position : '50%',
  parent_id: bodyId(b.parent_id),
});

app.get('/api/admin/categories', auth, async (req, res) => {
  try {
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
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.post('/api/admin/categories', auth, async (req, res) => {
  const { name, description, event_date, banner_url, banner_position, parent_id } = categoryInput(req.body);
  const { visible } = req.body;
  if (!name) return res.status(400).json({ error: 'Naam vereist' });
  const downloadable = req.body.downloadable ? 1 : 0;
  const bgColor = cleanColor(req.body.bg_color) || '';
  const bannerColor = cleanColor(req.body.banner_color) || '';
  const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    const [{ count }] = await sql`SELECT COUNT(*)::int as count FROM categories`;
    const [row] = await sql`
      INSERT INTO categories (name,slug,description,sort_order,visible,parent_id,event_date,banner_url,banner_position,downloadable,bg_color,banner_color)
      VALUES (${name},${slug},${description},${count+1},${visible!==false?1:0},${parent_id},${event_date},${banner_url},${banner_position},${downloadable},${bgColor},${bannerColor})
      RETURNING id,slug`;
    res.json({ id: row.id, name: name, slug: row.slug });
  } catch (e) {
    res.status(500).json({ error: e.message?.includes('unique') ? 'Naam al in gebruik' : 'DB fout' });
  }
});

app.put('/api/admin/categories/:id', auth, async (req, res) => {
  const { name, description, event_date, banner_url, banner_position, parent_id } = categoryInput(req.body);
  const { visible } = req.body;
  const sort_order = parseInt(req.body.sort_order, 10) || 0;
  if (!name) return res.status(400).json({ error: 'Naam vereist' });
  try {
    // downloadable/bg_color alleen aanpassen als ze meegestuurd worden
    const downloadable = req.body.downloadable === undefined ? null : (req.body.downloadable ? 1 : 0);
    const bgColor = req.body.bg_color === undefined ? null : (cleanColor(req.body.bg_color) || '');
    const bannerColor = req.body.banner_color === undefined ? null : (cleanColor(req.body.banner_color) || '');
    await sql`UPDATE categories SET name=${name},description=${description},sort_order=${sort_order},visible=${visible?1:0},parent_id=${parent_id},event_date=${event_date},banner_url=${banner_url},banner_position=${banner_position},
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
    await sql`UPDATE categories SET cover_photo_id=${bodyId(req.body.photo_id)} WHERE id=${req.params.id}`;
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// Lukt het omzetten naar WebP niet, dan bewaren we het origineel alleen als het een
// van deze fototypes is. Zo komt er nooit een HTML- of SVG-bestand (met code erin) online.
const RAW_IMAGE_TYPES = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
  'image/avif': '.avif', 'image/heic': '.heic', 'image/heif': '.heif',
};

// ─── Admin: foto upload ────────────────────────────────────────────────────────
app.post('/api/admin/upload', auth, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Geen bestand' });
  try {
    const id = crypto.randomUUID();
    let mainBuffer = req.file.buffer;
    let thumbBuffer = null;
    let width = null, height = null;
    let contentType = req.file.mimetype;
    let ext = RAW_IMAGE_TYPES[contentType];
    try {
      ({ mainBuffer, thumbBuffer, width, height, contentType, ext } = await processImage(req.file.buffer));
    } catch (e) {
      console.error('image processing failed:', e.message);
      if (!ext) return res.status(400).json({ error: 'Dit bestand is geen geldige foto' });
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
    res.status(500).json({ error: 'Upload mislukt. Probeer het opnieuw.' });
  }
});

// ─── Admin: profielfoto upload ────────────────────────────────────────────────
app.post('/api/admin/upload-profile', auth, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Geen bestand' });
  try {
    let buffer = req.file.buffer;
    let contentType = req.file.mimetype;
    let ext = RAW_IMAGE_TYPES[contentType];
    try {
      buffer = await sharp(req.file.buffer, { failOn: 'none' }).rotate()
        .resize({ width: 1000, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
      ext = '.webp';
      contentType = 'image/webp';
    } catch (e) {
      console.error('profile image processing failed:', e.message);
      if (!ext) return res.status(400).json({ error: 'Dit bestand is geen geldige foto' });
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
    res.status(500).json({ error: 'Upload mislukt. Probeer het opnieuw.' });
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

        const id = crypto.randomUUID();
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
    res.status(500).json({ error: 'Optimalisatie mislukt' });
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
    res.status(500).json({ error: 'Mislukt' });
  }
});

// ─── Admin: photos ─────────────────────────────────────────────────────────────
app.get('/api/admin/photos', auth, async (req, res) => {
  try {
    const category_id = queryId(req.query.category_id);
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

// Lijst met geüploade foto's uit een request; alles zonder geldige foto-URL valt weg
const photoList = v => (Array.isArray(v) ? v : []).slice(0, 5000)
  .filter(item => isImageUrl(item?.url))
  .map(item => ({ url: item.url, thumbUrl: isImageUrl(item.thumbUrl) ? item.thumbUrl : '', ...dims(item) }));

app.post('/api/admin/photos', auth, async (req, res) => {
  const category_id = bodyId(req.body.category_id), urls = photoList(req.body.urls);
  if (!urls.length) return res.status(400).json({ error: 'Geen URLs' });
  try {
    const [{ max_order }] = category_id
      ? await sql`SELECT COALESCE(MAX(sort_order),0)::int AS max_order FROM photos WHERE category_id=${category_id}`
      : await sql`SELECT COALESCE(MAX(sort_order),0)::int AS max_order FROM photos`;
    const inserted = await Promise.all(urls.map(async (item, i) => {
      const { url, thumbUrl, width, height } = item;
      const [row] = await sql`INSERT INTO photos (category_id,filename,url,thumb_url,width,height,sort_order) VALUES (${category_id},${url},${url},${thumbUrl},${width},${height},${max_order+i+1}) RETURNING id,filename,url,thumb_url`;
      return row;
    }));
    res.json(inserted);
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.put('/api/admin/photos/:id', auth, async (req, res) => {
  const title = str(req.body.title, 200), description = str(req.body.description, 2000);
  const sort_order = parseInt(req.body.sort_order, 10) || 0, category_id = bodyId(req.body.category_id);
  try {
    await sql`UPDATE photos SET title=${title},description=${description},sort_order=${sort_order},category_id=${category_id} WHERE id=${req.params.id}`;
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

// Alleen deze instellingen kunnen aangepast worden (met hun maximumlengte)
const SETTING_KEYS = {
  site_name: 120, hero_title: 200, hero_subtitle: 300, about_title: 200, about_text: 20000, about_quote: 500,
  contact_email: 200, contact_phone: 40, contact_location: 200, instagram_url: 500, facebook_url: 500,
};

app.put('/api/admin/settings', auth, async (req, res) => {
  const rows = Object.entries(SETTING_KEYS)
    .filter(([key]) => typeof req.body[key] === 'string')
    .map(([key, max]) => ({ key, value: str(req.body[key], max) }));
  if (rows.some(r => r.key.endsWith('_url') && r.value && !/^https?:\/\/[^\s"'<>]+$/i.test(r.value)))
    return res.status(400).json({ error: 'Een link naar sociale media moet beginnen met https://' });
  if (!rows.length) return res.status(400).json({ error: 'Niets om op te slaan' });
  try {
    await sql`INSERT INTO settings ${sql(rows, 'key', 'value')} ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`;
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
    const rows = await sql`
      SELECT g.*, COUNT(p.id)::int AS photo_count
      FROM private_galleries g LEFT JOIN private_photos p ON p.gallery_id=g.id
      GROUP BY g.id ORDER BY g.created_at DESC`;
    res.json(rows.map(({ code_hash, ...g }) => ({ ...g, password: readCode(g.password) })));
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// Toegangscode uit het formulier (leeg = niet aanpassen / automatisch). Elke code
// moet uniek zijn, want de klant logt enkel met de code in.
const cleanCode = v => str(v, 64);
const MIN_CODE = 6;
const codeInUse = async (code, exceptId = 0) =>
  (await sql`SELECT 1 FROM private_galleries WHERE ${hasCode(code)} AND id <> ${exceptId} LIMIT 1`).length > 0;

app.post('/api/admin/private-galleries', auth, async (req, res) => {
  const name = str(req.body.name, 120), description = str(req.body.description, 2000), event_date = str(req.body.event_date, 40);
  if (!name) return res.status(400).json({ error: 'Naam is verplicht' });
  const password = cleanCode(req.body.password) || randomCode();
  if (password.length < MIN_CODE) return res.status(400).json({ error: `De toegangscode moet minstens ${MIN_CODE} tekens hebben` });
  try {
    if (await codeInUse(password)) return res.status(400).json({ error: 'Deze toegangscode is al in gebruik bij een andere galerij' });
    const [row] = await sql`INSERT INTO private_galleries ${sql({ name, description, event_date, ...codeColumns(password) })} RETURNING id`;
    res.json({ id: row.id, password });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.put('/api/admin/private-galleries/:id', auth, async (req, res) => {
  const name = str(req.body.name, 120), description = str(req.body.description, 2000), event_date = str(req.body.event_date, 40);
  if (!name) return res.status(400).json({ error: 'Naam is verplicht' });
  try {
    const password = cleanCode(req.body.password);
    const [current] = await sql`SELECT password FROM private_galleries WHERE id=${req.params.id}`;
    // Bestaande (kortere) codes blijven werken; de minimumlengte geldt voor nieuwe codes
    const changed = password && password !== readCode(current?.password);
    if (changed) {
      if (password.length < MIN_CODE) return res.status(400).json({ error: `De toegangscode moet minstens ${MIN_CODE} tekens hebben` });
      if (await codeInUse(password, req.params.id)) return res.status(400).json({ error: 'Deze toegangscode is al in gebruik bij een andere galerij' });
    }
    await sql`UPDATE private_galleries SET ${sql({ name, description, event_date, ...(changed ? codeColumns(password) : {}) })} WHERE id=${req.params.id}`;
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

app.post('/api/admin/private-galleries/:id/reset-password', auth, async (req, res) => {
  const newPw = randomCode();
  try {
    await sql`UPDATE private_galleries SET ${sql(codeColumns(newPw))} WHERE id=${req.params.id}`;
    res.json({ password: newPw });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.get('/api/admin/private-photos', auth, async (req, res) => {
  const gallery_id = queryId(req.query.gallery_id);
  if (!gallery_id) return res.status(400).json({ error: 'gallery_id vereist' });
  try { res.json(await sql`SELECT * FROM private_photos WHERE gallery_id=${gallery_id} ORDER BY sort_order,created_at`); }
  catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.post('/api/admin/private-photos', auth, async (req, res) => {
  const gallery_id = bodyId(req.body.gallery_id), urls = photoList(req.body.urls);
  if (!gallery_id) return res.status(400).json({ error: 'gallery_id vereist' });
  if (!urls.length) return res.status(400).json({ error: 'Geen URLs' });
  try {
    const [{ max_order }] = await sql`SELECT COALESCE(MAX(sort_order),0)::int AS max_order FROM private_photos WHERE gallery_id=${gallery_id}`;
    const inserted = await Promise.all(urls.map(async (item, i) => {
      const { url, thumbUrl, width, height } = item;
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
app.post('/api/private/login', loginLimiter('private-login'), async (req, res) => {
  const password = cleanCode(req.body.password);
  if (!password) return res.status(400).json({ error: 'Wachtwoord vereist' });
  try {
    const [gallery] = await sql`SELECT id, password FROM private_galleries WHERE ${hasCode(password)}`;
    if (!gallery) return res.status(401).json({ error: 'Ongeldig wachtwoord' });
    const token = jwt.sign({ galleryId: gallery.id, v: galleryVersion(gallery) }, JWT_SECRET, { expiresIn: '30d' });
    await req.forgiveAttempt();
    res.json({ token });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

app.get('/api/private/photos', privateAuth, async (req, res) => {
  try {
    const { id, name, description, event_date } = req.gallery;
    const photos = await sql`SELECT id, url, thumb_url, width, height FROM private_photos WHERE gallery_id=${id} ORDER BY sort_order,created_at`;
    res.json({ gallery: { id, name, description, event_date }, photos });
  } catch (e) { res.status(500).json({ error: 'DB fout' }); }
});

// ─── Back-up van de database ──────────────────────────────────────────────────
// Dagelijks om ~3u via de cron in vercel.json (alleen op de live site, en alleen als
// CRON_SECRET is ingesteld). De foto's zelf staan in Blob storage en zitten er niet in.
// De back-up bevat berichten en toegangscodes, en Blob-bestanden zijn openbaar voor wie
// de link kent: daarom is hij versleuteld (AES-256-GCM). Ontsleutelen: zie
// scripts/decrypt-backup.js. De sleutel is BACKUP_KEY, of anders JWT_SECRET.
const BACKUP_KEEP = 14;
const BACKUP_TABLES = ['categories', 'photos', 'settings', 'contacts', 'private_galleries', 'private_photos'];

async function dumpDatabase() {
  const tables = {};
  for (const t of BACKUP_TABLES) tables[t] = await sql`SELECT * FROM ${sql(t)} ORDER BY 1`;
  return { created_at: new Date().toISOString(), tables };
}

function encryptBackup(data) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(process.env.BACKUP_KEY || JWT_SECRET, salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(zlib.gzipSync(JSON.stringify(data))), cipher.final()]);
  return Buffer.concat([salt, iv, cipher.getAuthTag(), body]);
}

app.get('/api/cron/backup', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.authorization || '', `Bearer ${secret}`))
    return res.status(401).json({ error: 'Niet toegestaan' });
  try {
    const day = new Date().toISOString().slice(0, 10);
    await put(`backups/${day}.bin`, encryptBackup(await dumpDatabase()),
      { access: 'public', addRandomSuffix: true, contentType: 'application/octet-stream' });
    const { blobs } = await list({ prefix: 'backups/', limit: 1000 });
    const old = blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)).slice(BACKUP_KEEP);
    if (old.length) await del(old.map(b => b.url));
    res.json({ success: true });
  } catch (e) { console.error('backup:', e); res.status(500).json({ error: 'Back-up mislukt' }); }
});

// Zelf een (leesbare) kopie downloaden vanuit de admin
app.get('/api/admin/backup', auth, async (req, res) => {
  try { res.json(await dumpDatabase()); }
  catch (e) { console.error('backup download:', e); res.status(500).json({ error: 'Back-up mislukt' }); }
});

// ─── 404 fallback ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Niet gevonden' });
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
});

// ─── Fouten ───────────────────────────────────────────────────────────────────
// Details gaan naar de serverlogs, de bezoeker krijgt enkel een algemene melding.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const tooBig = err.code === 'LIMIT_FILE_SIZE' || err.status === 413;
  const status = tooBig ? 413 : (err instanceof multer.MulterError ? 400 : (err.status >= 400 && err.status < 500 ? err.status : 500));
  if (status === 500) console.error('Onverwachte fout:', err);
  res.status(status).json({ error: tooBig ? 'Het bestand is te groot (max. 10 MB)' : status === 500 ? 'Er ging iets mis. Probeer opnieuw.' : 'Ongeldig verzoek' });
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
