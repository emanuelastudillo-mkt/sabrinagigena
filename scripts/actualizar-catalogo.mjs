import { createHash } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  writeFile,
  unlink
} from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

const CSV_URL = process.env.PROPERTIES_CSV_URL || '';

const SITE_URL = (process.env.SITE_URL || 'https://sabrinagigena.com').replace(/\/+$/, '');
const SITE_ORIGIN = new URL(SITE_URL).origin;
const SITE_BASE_PATH = normalizeSiteBasePath(
  process.env.SITE_BASE_PATH ?? new URL(SITE_URL).pathname
);
const SITE_NAME = 'Sabrina Gigena Servicios Inmobiliarios';
const SITE_VERSION = 'V22.33';
const CONTACT_PHONE = '+54 9 2304 56-7715';
const CONTACT_WHATSAPP = '5492304567715';
const CONTACT_EMAIL = 'sabrinagigena.inmobiliaria@gmail.com';
const META_PIXEL_ID = '1421470373195307';
const MERCADOLIBRE_URL = 'https://inmuebles.mercadolibre.com.ar/_CustId_3248344187';
const APPOINTMENT_URL = 'https://calendar.app.google/SefkdpjA8xZqpVYc9';
const SOCIAL_PROFILES = [
  'https://www.instagram.com/sabrina_gigena_inmobiliaria/',
  'https://www.facebook.com/profile.php?id=61579988094625',
  MERCADOLIBRE_URL
];
const SEO_AREAS = ['Capilla del Señor', 'Parque Sakura', 'Exaltación de la Cruz'];
const HOME_SEO = {
  title: 'Inmobiliaria en Capilla del Señor y Exaltación de la Cruz',
  description: 'Casas, lotes y terrenos en Capilla del Señor, Parque Sakura y Exaltación de la Cruz. Catálogo actualizado y asesoramiento de Sabrina Gigena.',
  path: '/',
  image: '/assets/images/floracion-duraznos-hero.webp'
};
const CATALOG_SEO = {
  title: 'Propiedades en Capilla del Señor y Exaltación de la Cruz',
  description: 'Explorá propiedades disponibles en Capilla del Señor, Parque Sakura y Exaltación de la Cruz: casas, lotes y terrenos con información clara.',
  path: '/propiedades/',
  image: '/assets/images/floracion-duraznos-hero.webp'
};
const IMAGE_WIDTH = 1080;
const IMAGE_HEIGHT = 1350;
const IMAGE_QUALITY = 82;
const MAX_GALLERY_PHOTOS = 12;
const META_MAX_IMAGES = MAX_GALLERY_PHOTOS + 1;
const IMAGE_PIPELINE_VERSION = 'watermark-v1-primary-first';
const WATERMARK_TEXT = 'Sabrina Gigena Inmobiliaria';
const PUBLIC_ROBOTS = 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';
const ARCHIVED_ROBOTS = 'noindex,follow';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const dataDir = path.join(repoRoot, 'data');
const imagesDir = path.join(repoRoot, 'assets', 'images', 'propiedades');
const metaImagesDir = path.join(repoRoot, 'assets', 'images', 'meta');
const aboutImagesDir = path.join(repoRoot, 'assets', 'images', 'atencion-integral');
const metaCatalogPath = path.join(repoRoot, 'meta-catalog.csv');
const stockPath = path.join(dataDir, 'propiedades.json');
const imageStatePath = path.join(dataDir, 'image-sync.json');
const imageManifestPath = path.join(imagesDir, 'manifest.json');
const generatedPagesPath = path.join(dataDir, 'generated-pages.json');
const archivedPropertiesPath = path.join(dataDir, 'propiedades-no-index.json');
const indexPath = path.join(repoRoot, 'index.html');
const catalogIndexPath = path.join(repoRoot, 'propiedades', 'index.html');
const sitemapPath = path.join(repoRoot, 'sitemap.xml');
const robotsPath = path.join(repoRoot, 'robots.txt');

let currentImageManifest = { _version: 'empty' };

function clean(value) {
  return (value ?? '').toString().trim();
}

function normalizeSiteBasePath(value) {
  const normalized = clean(value).replace(/^\/+|\/+$/g, '');
  return normalized ? '/' + normalized : '';
}

function normalize(value) {
  return clean(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function normalizedHeader(value) {
  return normalize(value)
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sitePath(value = '/') {
  const suffix = '/' + clean(value).replace(/^\/+/, '');
  if (!SITE_BASE_PATH) return suffix;
  return suffix === '/' ? SITE_BASE_PATH + '/' : SITE_BASE_PATH + suffix;
}

function logicalInternalPath(value) {
  const input = clean(value);
  if (!input || /^(?:https?:|mailto:|tel:|data:|javascript:|#|\/\/)/i.test(input)) return '';

  const candidate = input.startsWith('/') ? input : '/' + input;
  const match = candidate.match(
    /\/(?=(?:assets\/|favicon\.png(?:[?#]|$)|index\.html(?:[?#]|$)|propiedades(?:-no-index)?(?:\/|$)))/i
  );
  return match ? candidate.slice(match.index) : '';
}

function applyDeploymentPaths(html) {
  const withPaths = html.replace(
    /\b(href|src)=(["'])([^"']+)\2/gi,
    (full, attribute, quote, value) => {
      const logical = logicalInternalPath(value);
      return logical
        ? attribute + '=' + quote + sitePath(logical) + quote
        : full;
    }
  );

  return withPaths.replace(
    /https:\/\/(?:sabrinagigena\.com|emanuelastudillo-mkt\.github\.io\/sabrinagigena)/gi,
    SITE_URL
  );
}

function slugify(value) {
  return clean(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeHtml(value) {
  return clean(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttribute(value) {
  return escapeHtml(clean(value).replace(/\s+/g, ' '));
}

function escapeXml(value) {
  return escapeHtml(value);
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const current = text[index];
    const next = text[index + 1];

    if (current === '"') {
      if (quoted && next === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (current === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((current === '\n' || current === '\r') && !quoted) {
      if (current === '\r' && next === '\n') index += 1;
      row.push(cell);
      if (row.some(value => clean(value))) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += current;
    }
  }

  if (cell.length || row.length) {
    row.push(cell);
    if (row.some(value => clean(value))) rows.push(row);
  }

  if (!rows.length) throw new Error('El CSV está vacío.');

  const headers = rows.shift().map((header, index) =>
    clean(header).replace(/^\uFEFF/, '') || ('col_' + index)
  );

  const seenHeaders = new Set();
  const duplicateHeaders = new Set();
  for (const header of headers) {
    const key = normalizedHeader(header);
    if (seenHeaders.has(key)) duplicateHeaders.add(header);
    seenHeaders.add(key);
  }
  if (duplicateHeaders.size) {
    throw new Error(
      'Hay encabezados duplicados en Google Sheets: ' + [...duplicateHeaders].join(', ')
    );
  }

  return rows.map(values =>
    Object.fromEntries(headers.map((header, index) => [header, clean(values[index])]))
  );
}

function findHeader(headers, expected) {
  const wanted = normalize(expected);
  return headers.find(header => normalize(header) === wanted);
}

function rowValue(row, ...names) {
  for (const name of names) {
    const wanted = normalize(name);
    for (const [key, value] of Object.entries(row || {})) {
      if (normalize(key) === wanted && clean(value)) return clean(value);
    }
  }
  return '';
}

function publicDataRow(row) {
  // Solo campos destinados al catálogo. Una columna nueva no se publica por defecto.
  const publicHeaders = new Set([
    'ID','Estado','Operación','Tipo de propiedad','Nombre','Título','Precio USD','Precio ARS',
    'Mostrar precio','Moneda principal','Apta para Crédito Hipotecario','Localidad','Barrio / Zona',
    'Código postal','Latitud aproximada','Longitud aproximada','Descripción comercial','Frente (mts)','Largo (mts)',
    'Superficie total (m²)','Superficie total (m2)','Superficie cubierta (m²)','Superficie cubierta (m2)',
    'Superficie libre (m²)','Superficie libre (m2)','Superficie semicubierta(m²)',
    'Superficie semicubierta (m²)','Superficie semicubierta(m2)','Superficie semicubierta (m2)',
    'Superficie semicubierta','Ambientes','Dormitorios','Baños','Cocheras','Plantas','Antigüedad (años)',
    'Año de construcción','Estado general','Expensas','Cocina','Living / comedor','Jardín / parque',
    'Pileta','Quincho / parrilla','Servicios disponibles','Destacada en web','Orden de publicación',
    'Imagen principal',...Array.from({length:12},(_,i)=>'Foto '+(i+1))
  ].map(normalizedHeader));
  return Object.fromEntries(Object.entries(row || {}).filter(([header]) => {
    return publicHeaders.has(normalizedHeader(header));
  }));
}

function propertyId(row) {
  return rowValue(row, 'ID')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '');
}

function propertyTitle(row) {
  return rowValue(row, 'Nombre', 'Título', 'Titulo');
}

function validateRows(rows) {
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error('No se encontraron filas en la hoja.');
  }

  const headers = Object.keys(rows[0] || {});
  const required = ['ID', 'Estado', 'Tipo de propiedad', 'Localidad'];
  const missing = required.filter(name => !findHeader(headers, name));
  const hasTitle = findHeader(headers, 'Nombre') || findHeader(headers, 'Título');

  if (!hasTitle) missing.push('Nombre o Título');
  if (missing.length) {
    throw new Error('Faltan columnas requeridas: ' + missing.join(', '));
  }

  const usable = rows.filter(row =>
    propertyId(row) &&
    propertyTitle(row) &&
    rowValue(row, 'Estado')
  );

  if (!usable.length) {
    throw new Error('La hoja no contiene propiedades utilizables.');
  }

  const seen = new Set();
  for (const row of usable) {
    const id = propertyId(row);
    if (seen.has(id)) throw new Error('ID duplicado en el Sheet: ' + id);
    seen.add(id);
  }

  return usable;
}

function propertyStatus(row) {
  return normalizedHeader(rowValue(row, 'Estado'));
}

function isPublicProperty(row) {
  return !['VENDIDA', 'VENDIDO', 'PAUSADA', 'PAUSADO', 'OCULTA', 'OCULTO', 'DE BAJA'].includes(propertyStatus(row));
}

function isSoldProperty(row) {
  const status = propertyStatus(row);
  return status === 'VENDIDA' || status === 'VENDIDO';
}

function statusLabel(row) {
  const status = propertyStatus(row);
  const labels = {
    DISPONIBLE: 'Disponible',
    RESERVADA: 'Reservada',
    RESERVADO: 'Reservada',
    'ULTIMO DISPONIBLE': 'Último disponible',
    'ULTIMA DISPONIBLE': 'Último disponible',
    VENDIDA: 'Vendida',
    VENDIDO: 'Vendida',
    PAUSADA: 'Pausada',
    PAUSADO: 'Pausada',
    OCULTA: 'Oculta',
    OCULTO: 'Oculta',
    'DE BAJA': 'De baja'
  };
  return labels[status] || rowValue(row, 'Estado');
}

function propertySlug(row) {
  return slugify(propertyTitle(row) + '-' + propertyId(row).toLowerCase());
}

function propertyRoute(row) {
  return '/propiedades/' + propertySlug(row) + '/';
}

function propertyOutputPath(row) {
  return path.join('propiedades', propertySlug(row), 'index.html');
}

function archivedPropertyRoute(row) {
  return '/propiedades-no-index/' + propertySlug(row) + '/';
}

function archivedPropertyOutputPath(row) {
  return path.join('propiedades-no-index', propertySlug(row), 'index.html');
}

function numberValue(value) {
  const text = clean(value)
    .replace(/\s/g, '')
    .replace(/[^\d,.-]/g, '');
  if (!text) return 0;

  const commaCount = (text.match(/,/g) || []).length;
  const dotCount = (text.match(/\./g) || []).length;
  let normalized = text;

  if (commaCount && dotCount) {
    normalized = text.replace(/\./g, '').replace(',', '.');
  } else if (commaCount) {
    const decimals = text.length - text.lastIndexOf(',') - 1;
    normalized = commaCount > 1 || decimals === 3
      ? text.replace(/,/g, '')
      : text.replace(',', '.');
  } else if (dotCount) {
    const decimals = text.length - text.lastIndexOf('.') - 1;
    normalized = dotCount > 1 || decimals === 3
      ? text.replace(/\./g, '')
      : text;
  }

  const number = Number(normalized);
  return Number.isFinite(number) ? number : 0;
}

function formatNumber(value, maximumFractionDigits = 2) {
  const number = numberValue(value);
  if (!number) return '';
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits }).format(number);
}

function formatArea(value) {
  const formatted = formatNumber(value, 2);
  return formatted ? formatted + ' m²' : '';
}

function showPrice(row) {
  const setting = normalize(rowValue(row, 'Mostrar precio'));
  return setting !== 'NO' && setting !== 'N';
}

function priceInfo(row) {
  if (!showPrice(row)) {
    return { label: 'Consultar valor', secondaryLabel: '', amount: 0, currency: '' };
  }

  const primary = normalize(rowValue(row, 'Moneda principal'));
  const usd = numberValue(rowValue(row, 'Precio USD'));
  const ars = numberValue(rowValue(row, 'Precio ARS'));
  const usdLabel = usd
    ? 'U$S ' + new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(usd)
    : '';
  const arsLabel = ars
    ? 'ARS $ ' + new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(ars)
    : '';

  if ((primary === 'ARS' && ars) || (!usd && ars)) {
    return {
      label: arsLabel,
      secondaryLabel: usdLabel,
      amount: ars,
      currency: 'ARS'
    };
  }

  if (usd) {
    return {
      label: usdLabel,
      secondaryLabel: arsLabel,
      amount: usd,
      currency: 'USD'
    };
  }

  return { label: 'Consultar valor', secondaryLabel: '', amount: 0, currency: '' };
}

function isDriveFolderUrl(url) {
  return /drive\.google\.com\/(?:drive\/u\/\d+\/)?folders\//i.test(clean(url)) ||
    /\/folders\//i.test(clean(url));
}

function driveFileId(url) {
  const input = clean(url);
  if (!input || isDriveFolderUrl(input)) return '';
  if (/^[a-zA-Z0-9_-]{20,}$/.test(input)) return input;

  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{20,})/i,
    /[?&]id=([a-zA-Z0-9_-]{20,})/i,
    /\/d\/([a-zA-Z0-9_-]{20,})/i
  ];

  for (const pattern of patterns) {
    const match = input.match(pattern);
    if (match) return match[1];
  }

  return '';
}

function isDirectImageReference(url) {
  const input = clean(url);
  if (!input || isDriveFolderUrl(input)) return false;
  return Boolean(driveFileId(input) || /^https?:\/\//i.test(input));
}

function sourceKey(url) {
  const id = driveFileId(url);
  if (id) return 'drive:' + id;
  const input = clean(url);
  if (!input) return '';
  return 'url:' + createHash('sha256').update(input).digest('hex').slice(0, 24);
}

function photoSources(row) {
  const sources = [];
  const primary = rowValue(row, 'Imagen principal');
  if (isDirectImageReference(primary)) {
    sources.push({ order: 1, field: 'Imagen principal', url: primary });
  }

  // La portada ocupa siempre foto-01. Foto 1...Foto 12 forman la galería
  // desde foto-02 en adelante, respetando una relación estable por columna.
  for (let galleryOrder = 1; galleryOrder <= MAX_GALLERY_PHOTOS; galleryOrder += 1) {
    const field = 'Foto ' + galleryOrder;
    const url = rowValue(row, field);
    if (isDirectImageReference(url)) {
      sources.push({ order: galleryOrder + 1, field, url });
    }
  }

  return sources;
}

function imageDownloadCandidates(url) {
  const input = clean(url);
  const id = driveFileId(input);
  if (!id) return [input];

  return [
    'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(id),
    'https://drive.usercontent.google.com/download?id=' + encodeURIComponent(id) + '&export=download&confirm=t',
    'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w2400',
    'https://lh3.googleusercontent.com/d/' + id + '=w2400'
  ];
}

async function downloadImageBuffer(url) {
  const errors = [];
  for (const candidate of imageDownloadCandidates(url)) {
    try {
      const response = await fetch(candidate, {
        redirect: 'follow',
        signal: AbortSignal.timeout(30000),
        headers: {
          'user-agent': 'SabrinaGigenaCatalogSync/1.0',
          'cache-control': 'no-cache',
          accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
        }
      });

      if (!response.ok) {
        errors.push(response.status + ' ' + candidate);
        continue;
      }

      const contentType = clean(response.headers.get('content-type')).toLowerCase();
      if (contentType.includes('text/html')) {
        errors.push('HTML en ' + candidate);
        continue;
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 512) {
        errors.push('archivo demasiado pequeño en ' + candidate);
        continue;
      }

      const metadata = await sharp(buffer, { failOn: 'none' }).metadata();
      if (!metadata.width || !metadata.height) {
        errors.push('imagen inválida en ' + candidate);
        continue;
      }

      return buffer;
    } catch (error) {
      errors.push(error.message + ' en ' + candidate);
    }
  }

  throw new Error(errors.join(' | ') || 'no se pudo descargar la imagen');
}

async function toOptimizedWebp(buffer) {
  const { data, info } = await sharp(buffer, { failOn: 'none' })
    .rotate()
    .resize({
      width: IMAGE_WIDTH,
      height: IMAGE_HEIGHT,
      fit: 'inside',
      withoutEnlargement: true
    })
    .toBuffer({ resolveWithObject: true });

  const shortestSide = Math.min(info.width, info.height);
  const margin = Math.max(14, Math.round(shortestSide * 0.025));
  const maxTextWidth = Math.max(180, info.width - margin * 4);
  const fontSize = Math.max(16, Math.min(38,
    Math.floor(maxTextWidth / (WATERMARK_TEXT.length * 0.59))
  ));
  const horizontalPadding = Math.round(fontSize * 0.9);
  const boxHeight = Math.round(fontSize * 2.15);
  const estimatedTextWidth = Math.round(WATERMARK_TEXT.length * fontSize * 0.59);
  const boxWidth = Math.min(
    info.width - margin * 2,
    estimatedTextWidth + horizontalPadding * 2
  );
  const boxX = Math.round((info.width - boxWidth) / 2);
  const boxY = Math.max(margin, info.height - margin - boxHeight);
  const radius = Math.round(boxHeight / 2);
  const textY = Math.round(boxY + boxHeight / 2);
  const watermark = Buffer.from(
    '<svg width="' + info.width + '" height="' + info.height + '" xmlns="http://www.w3.org/2000/svg">' +
      '<rect x="' + boxX + '" y="' + boxY + '" width="' + boxWidth + '" height="' + boxHeight +
        '" rx="' + radius + '" fill="#071b26" fill-opacity="0.62" stroke="#d4b66c" stroke-opacity="0.62"/>' +
      '<text x="' + Math.round(info.width / 2) + '" y="' + textY +
        '" text-anchor="middle" dominant-baseline="middle" font-family="Arial, Helvetica, sans-serif"' +
        ' font-size="' + fontSize + '" font-weight="700" letter-spacing="0.5"' +
        ' fill="#f7edcf" fill-opacity="0.94">' + WATERMARK_TEXT + '</text>' +
    '</svg>'
  );

  return sharp(data, { failOn: 'none' })
    .composite([{ input: watermark, top: 0, left: 0, blend: 'over' }])
    .webp({ quality: IMAGE_QUALITY, effort: 5 })
    .toBuffer();
}

async function readJson(filePath, fallback) {
  if (!existsSync(filePath)) return fallback;
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function stableJson(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

async function writeTextIfChanged(filePath, content) {
  if (existsSync(filePath)) {
    const current = await readFile(filePath, 'utf8');
    if (current === content) return false;
  }
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content, 'utf8');
  return true;
}

async function writeBufferIfChanged(filePath, content) {
  if (existsSync(filePath)) {
    const current = await readFile(filePath);
    if (current.equals(content)) return false;
  }
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content);
  return true;
}

async function writeJsonIfChanged(filePath, value) {
  return writeTextIfChanged(filePath, stableJson(value));
}

async function syncPropertyImages(row, previousState, report, outputDir = imagesDir) {
  const id = propertyId(row);
  const previousItems = Array.isArray(previousState?.items) ? previousState.items : [];
  const previousByFile = new Map(previousItems.map(item => [clean(item.file), item]));
  const sources = photoSources(row);
  const nextItems = [];
  const downloadedBySource = new Map();
  const optimizedBySource = new Map();

  for (let index = 0; index < sources.length; index += 1) {
    const source = sources[index];
    const file = id + '-foto-' + String(source.order).padStart(2, '0') + '.webp';
    const filePath = path.join(outputDir, file);
    // La versión del procesamiento forma parte de la identidad para que un
    // cambio de marca de agua regenere incluso fotos cuyo enlace no cambió.
    const contentKey = sourceKey(source.url);
    const key = contentKey + '|column:' + normalizedHeader(source.field) +
      '|pipeline:' + IMAGE_PIPELINE_VERSION;
    const previous = previousByFile.get(file);

    try {
      // El ID de Drive no cambia al reemplazar una foto. Comprobamos el
      // contenido en cada ejecución y solo reprocesamos si cambió.
      let downloaded = downloadedBySource.get(contentKey);
      if (!downloaded) {
        const input = await downloadImageBuffer(source.url);
        downloaded = { input, hash: createHash('sha256').update(input).digest('hex') };
        downloadedBySource.set(contentKey, downloaded);
      }
      if (previous && previous.source === key &&
          previous.inputHash === downloaded.hash && existsSync(filePath)) {
        nextItems.push(previous);
        report.unchanged += 1;
        continue;
      }

      let output = optimizedBySource.get(contentKey);
      if (!output) {
        output = await toOptimizedWebp(downloaded.input);
        optimizedBySource.set(contentKey, output);
      }
      let written = true;

      if (existsSync(filePath)) {
        const current = await readFile(filePath);
        written = !current.equals(output);
      }

      if (written) await writeFile(filePath, output);
      nextItems.push({ file, source: key, inputHash: downloaded.hash, logicalOrder: source.order });
      if (written) report.downloaded += 1;
      else report.unchanged += 1;
    } catch (error) {
      report.errors.push(id + ' · ' + file + ': ' + error.message);
      if (previous && existsSync(filePath)) nextItems.push(previous);
    }
  }

  const nextFiles = new Set(nextItems.map(item => item.file));
  for (const previous of previousItems) {
    const file = clean(previous.file);
    if (!file || nextFiles.has(file)) continue;
    const filePath = path.join(outputDir, file);
    if (existsSync(filePath)) {
      await unlink(filePath);
      report.deleted += 1;
    }
  }

  return { items: nextItems };
}

async function buildImageManifest(rows, state) {
  const entries = {};
  const hashParts = [];

  for (const row of rows) {
    const id = propertyId(row);
    const items = Array.isArray(state.properties?.[id]?.items)
      ? state.properties[id].items
      : [];
    const files = [];

    for (const item of items) {
      const file = clean(item.file);
      const filePath = path.join(imagesDir, file);
      if (!file || !existsSync(filePath)) continue;
      files.push(file);
      const buffer = await readFile(filePath);
      const digest = createHash('sha256').update(buffer).digest('hex').slice(0, 16);
      hashParts.push(file + ':' + digest);
    }

    if (files.length) entries[id] = files;
  }

  const version = createHash('sha256')
    .update(hashParts.sort().join('|'))
    .digest('hex')
    .slice(0, 12);

  return { _version: version || 'empty', ...entries };
}

async function syncImages(rows) {
  await mkdir(imagesDir, { recursive: true });
  const previousState = await readJson(imageStatePath, { schemaVersion: 1, properties: {} });
  const nextProperties = {};
  const report = {
    downloaded: 0,
    unchanged: 0,
    deleted: 0,
    foldersOnly: 0,
    errors: []
  };
  const rowIds = new Set(rows.map(propertyId));

  for (const row of rows) {
    const id = propertyId(row);
    const previous = previousState.properties?.[id] || { items: [] };

    const folder = rowValue(row, 'Carpeta Google Drive');
    if (isDriveFolderUrl(folder) && !photoSources(row).length) report.foldersOnly += 1;
    nextProperties[id] = await syncPropertyImages(row, previous, report);
  }

  for (const [id, previous] of Object.entries(previousState.properties || {})) {
    if (rowIds.has(id)) continue;
    for (const item of previous.items || []) {
      const filePath = path.join(imagesDir, clean(item.file));
      if (clean(item.file) && existsSync(filePath)) {
        await unlink(filePath);
        report.deleted += 1;
      }
    }
  }

  const nextState = { schemaVersion: 1, properties: nextProperties };
  await writeJsonIfChanged(imageStatePath, nextState);
  currentImageManifest = await buildImageManifest(rows, nextState);
  await writeJsonIfChanged(imageManifestPath, currentImageManifest);
  return report;
}

function generatedPropertyImages(row) {
  const id = propertyId(row);
  const version = clean(currentImageManifest._version) || '1';
  return Array.isArray(currentImageManifest[id])
    ? currentImageManifest[id].map(file =>
      sitePath('/assets/images/propiedades/' + encodeURIComponent(file) + '?v=' + encodeURIComponent(version))
    )
    : [];
}

function propertyImages(row) {
  // Las fichas y tarjetas usan exclusivamente archivos sincronizados desde
  // Imagen principal y Foto 1...Foto 12 dentro de assets/images/propiedades/.
  // No se agregan
  // respaldos antiguos porque podrían haber sido eliminados del repositorio.
  return generatedPropertyImages(row);
}

function absoluteUrl(relative) {
  const value = clean(relative);
  if (/^https?:\/\//i.test(value)) return value;
  const logical = logicalInternalPath(value);
  return SITE_ORIGIN + (logical ? sitePath(logical) : sitePath(value));
}

function csvCell(value) {
  return '"' + clean(value).replace(/"/g, '""') + '"';
}

function parseCoordinate(rawValue, minimum, maximum) {
  const raw = clean(rawValue)
    .replace(/[−–—]/g, '-')
    .replace(/[°º]/g, '')
    .replace(/\s+/g, '');
  if (!raw) return '';

  const candidates = [raw, raw.replace(',', '.')];
  const groups = raw.split(/[.,]/);
  if (groups.length > 2 && /^[+-]?\d{1,3}$/.test(groups[0]) &&
      groups.slice(1).every(group => /^\d+$/.test(group))) {
    // Google Sheets puede interpretar -34.316898 con configuración regional
    // argentina y exportarlo como -34.316.898. Se recompone el decimal.
    candidates.push(groups[0] + '.' + groups.slice(1).join(''));
  }

  for (const candidate of candidates) {
    const value = Number(candidate);
    if (Number.isFinite(value) && value >= minimum && value <= maximum) {
      return String(value);
    }
  }
  return '';
}

function metaCoordinate(row, minimum, maximum, ...fields) {
  return parseCoordinate(rowValue(row, ...fields), minimum, maximum);
}

function metaAvailability(row) {
  const status = propertyStatus(row);
  if (status === 'RESERVADA' || status === 'RESERVADO') return 'SALE_PENDING';
  return normalize(rowValue(row, 'Operación', 'Operacion')).includes('ALQUILER')
    ? 'FOR_RENT'
    : 'FOR_SALE';
}

function metaListingType(row) {
  return normalize(rowValue(row, 'Operación', 'Operacion')).includes('ALQUILER')
    ? 'FOR_RENT_BY_AGENT'
    : 'FOR_SALE_BY_AGENT';
}

function metaPropertyType(row) {
  const type = normalize(rowValue(row, 'Tipo de propiedad'));
  if (type.includes('DEPARTAMENTO') || type.includes('APARTAMENTO')) return 'APARTMENT';
  if (type.includes('TERRENO') || type.includes('LOTE')) return 'LAND';
  if (type.includes('PH')) return 'CONDO';
  if (type.includes('CASA') || type.includes('QUINTA')) return 'HOUSE';
  return 'OTHER';
}

function metaYearBuilt(row) {
  const explicit = numberValue(rowValue(row, 'Año de construcción', 'Ano de construccion'));
  if (explicit >= 1800 && explicit <= new Date().getUTCFullYear() + 2) return explicit;

  const age = numberValue(rowValue(row, 'Antigüedad (años)', 'Antiguedad (anos)'));
  return age > 0 ? new Date().getUTCFullYear() - age : '';
}

function metaAddress(row) {
  const zone = rowValue(row, 'Barrio / Zona');
  const city = rowValue(row, 'Localidad');
  const postalCode = rowValue(row, 'Código postal', 'Codigo postal');
  return {
    addr1: zone || city,
    city,
    region: 'Buenos Aires',
    country: 'AR',
    postal_code: postalCode
  };
}

async function metaImages(row) {
  const id = propertyId(row);
  const sourceFiles = Array.isArray(currentImageManifest[id])
    ? currentImageManifest[id].slice(0, META_MAX_IMAGES)
    : [];
  const version = clean(currentImageManifest._version) || '1';
  const urls = [];

  for (const sourceFile of sourceFiles) {
    const sourcePath = path.join(imagesDir, sourceFile);
    if (!existsSync(sourcePath)) continue;

    const targetFile = sourceFile.replace(/\.webp$/i, '.jpg');
    const targetPath = path.join(metaImagesDir, targetFile);
    const output = await sharp(sourcePath)
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
      .toBuffer();

    await writeBufferIfChanged(targetPath, output);
    urls.push(
      SITE_URL + '/assets/images/meta/' + encodeURIComponent(targetFile) +
      '?v=' + encodeURIComponent(version)
    );
  }

  return urls;
}

async function generateMetaCatalog(rows) {
  await mkdir(metaImagesDir, { recursive: true });
  const publicRows = publicRowsSorted(rows);

  const headers = [
    'home_listing_id',
    'name',
    'availability',
    'address',
    'latitude',
    'longitude',
    'neighborhood[0]',
    ...Array.from({ length: META_MAX_IMAGES }, (_, index) => 'image[' + index + '].url'),
    'price',
    'url',
    'description',
    'num_beds',
    'num_baths',
    'num_rooms',
    'property_type',
    'listing_type',
    'area_size',
    'area_unit',
    'year_built',
    'agent_name',
    'agent_phone',
    'agent_email'
  ];
  const lines = [headers.map(csvCell).join(',')];
  const expectedImages = new Set();
  const report = {
    items: 0,
    skippedWithoutPrice: 0,
    skippedWithoutImage: 0,
    skippedWithoutLocation: 0
  };

  for (const row of publicRows) {
    const price = priceInfo(row);
    if (!price.amount || !price.currency) {
      report.skippedWithoutPrice += 1;
      continue;
    }

    const address = metaAddress(row);
    const latitude = metaCoordinate(row, -90, 90, 'Latitud aproximada');
    const longitude = metaCoordinate(row, -180, 180, 'Longitud aproximada');
    if (!address.addr1 || !address.city || !address.postal_code || !latitude || !longitude) {
      report.skippedWithoutLocation += 1;
      continue;
    }

    const images = await metaImages(row);
    if (!images.length) {
      report.skippedWithoutImage += 1;
      continue;
    }

    images.forEach(image => {
      const pathname = new URL(image).pathname;
      expectedImages.add(decodeURIComponent(path.basename(pathname)));
    });

    const values = [
      propertyId(row),
      propertyTitle(row).slice(0, 150),
      metaAvailability(row),
      JSON.stringify(address),
      latitude,
      longitude,
      rowValue(row, 'Barrio / Zona').slice(0, 20),
      ...Array.from({ length: META_MAX_IMAGES }, (_, index) => images[index] || ''),
      String(price.amount) + ' ' + price.currency,
      SITE_URL + propertyRoute(row),
      summaryText(row, 5000),
      numberValue(rowValue(row, 'Dormitorios')) || '',
      numberValue(rowValue(row, 'Baños', 'Banos')) || '',
      numberValue(rowValue(row, 'Ambientes')) || '',
      metaPropertyType(row),
      metaListingType(row),
      numberValue(rowValue(row, 'Superficie total (m²)', 'Superficie total (m2)')) || '',
      'SQM',
      metaYearBuilt(row),
      'Sabrina Gigena',
      CONTACT_PHONE,
      CONTACT_EMAIL
    ];

    lines.push(values.map(csvCell).join(','));
    report.items += 1;
  }

  if (publicRows.length && report.items === 0) {
    throw new Error(
      'El catálogo de Meta quedaría vacío. Se conservó el archivo anterior. ' +
      'Revisá el resumen de precio, imágenes y ubicación aproximada.'
    );
  }

  for (const file of await readdir(metaImagesDir)) {
    if (!/\.jpe?g$/i.test(file) || expectedImages.has(file)) continue;
    await unlink(path.join(metaImagesDir, file));
  }

  await writeTextIfChanged(metaCatalogPath, '\uFEFF' + lines.join('\n') + '\n');
  return report;
}

function propertyLocation(row) {
  return [
    rowValue(row, 'Barrio / Zona'),
    rowValue(row, 'Localidad')
  ].filter(Boolean).join(', ');
}

function formatInlineList(items) {
  return new Intl.ListFormat('es-AR', { style: 'long', type: 'conjunction' })
    .format(items.filter(Boolean));
}

function propertyFallbackDescription(row) {
  const typeOperation = [
    rowValue(row, 'Tipo de propiedad'),
    rowValue(row, 'Operación', 'Operacion')
  ].filter(Boolean).join(' en ');
  const introduction = [typeOperation || propertyTitle(row), propertyLocation(row)]
    .filter(Boolean)
    .join(' en ');
  const facts = propertyFacts(row).slice(0, 6);

  return [
    introduction ? introduction + '.' : '',
    facts.length ? 'Entre sus datos publicados se destacan ' + formatInlineList(facts) + '.' : '',
    'La ficha reúne fotografías, características y ubicación aproximada para que puedas evaluar la propuesta con información clara.',
    'Consultá disponibilidad y coordiná una visita con Sabrina Gigena.'
  ].filter(Boolean).join(' ');
}

function summaryText(row, maxLength = 220) {
  const source = rowValue(row, 'Descripción comercial', 'Descripcion comercial') ||
    propertyFallbackDescription(row);

  const compact = clean(source).replace(/\s+/g, ' ');
  if (compact.length <= maxLength) return compact;
  const sliced = compact.slice(0, maxLength - 1);
  const boundary = sliced.lastIndexOf(' ');
  return (boundary > 80 ? sliced.slice(0, boundary) : sliced) + '…';
}

function isYes(value) {
  const normalized = normalize(value);
  return normalized === 'SI' || normalized === 'SÍ' || normalized === 'YES';
}

function hasNoExpenses(row) {
  const raw = rowValue(row, 'Expensas');
  const value = normalize(raw);
  if (value === 'NO' || value === 'SIN EXPENSAS') return true;
  return /^[$€£]?\s*0(?:[.,]0+)?$/.test(clean(raw));
}

function propertyFacts(row) {
  const facts = [];
  const total = formatArea(rowValue(row, 'Superficie total (m²)', 'Superficie total (m2)'));
  const covered = formatArea(rowValue(row, 'Superficie cubierta (m²)', 'Superficie cubierta (m2)'));
  const semiCovered = formatArea(rowValue(
    row,
    'Superficie semicubierta(m²)',
    'Superficie semicubierta (m²)',
    'Superficie semicubierta(m2)',
    'Superficie semicubierta (m2)',
    'Superficie semicubierta'
  ));
  const rooms = numberValue(rowValue(row, 'Ambientes'));
  const bedrooms = numberValue(rowValue(row, 'Dormitorios'));
  const bathrooms = numberValue(rowValue(row, 'Baños', 'Banos'));
  const garages = numberValue(rowValue(row, 'Cocheras'));

  if (total) facts.push(total);
  if (covered) facts.push(covered + ' cubiertos');
  if (semiCovered) facts.push(semiCovered + ' semicubiertos');
  if (isYes(rowValue(row, 'Apta para Crédito Hipotecario', 'Apta para credito hipotecario'))) {
    facts.push('Apta para crédito hipotecario');
  }
  if (rooms) facts.push(formatNumber(rooms, 0) + (rooms === 1 ? ' ambiente' : ' ambientes'));
  if (bedrooms) facts.push(formatNumber(bedrooms, 0) + (bedrooms === 1 ? ' dormitorio' : ' dormitorios'));
  if (bathrooms) facts.push(formatNumber(bathrooms, 0) + (bathrooms === 1 ? ' baño' : ' baños'));
  if (garages) facts.push(formatNumber(garages, 0) + (garages === 1 ? ' cochera' : ' cocheras'));
  if (isYes(rowValue(row, 'Pileta'))) facts.push('Pileta');
  if (hasNoExpenses(row)) facts.push('Sin expensas');

  return facts.slice(0, 8);
}

function propertyTags(row) {
  const tags = [
    rowValue(row, 'Tipo de propiedad'),
    rowValue(row, 'Operación', 'Operacion'),
    rowValue(row, 'Localidad'),
    rowValue(row, 'Barrio / Zona'),
    rowValue(row, 'Servicios disponibles'),
    isYes(rowValue(row, 'Pileta')) ? 'pileta' : '',
    isYes(rowValue(row, 'Jardín / parque', 'Jardin / parque')) ? 'jardin parque' : '',
    hasNoExpenses(row) ? 'sin expensas' : '',
    isYes(rowValue(row, 'Apta para Crédito Hipotecario', 'Apta para credito hipotecario'))
      ? 'apta credito hipotecario'
      : ''
  ];

  const type = normalize(rowValue(row, 'Tipo de propiedad'));
  if (type === 'LOTE') tags.push('terreno lote');
  if (type === 'CASA') tags.push('casa');
  return tags.filter(Boolean).join(' ');
}

function propertySearchText(row) {
  return [
    propertyTitle(row),
    propertyLocation(row),
    rowValue(row, 'Tipo de propiedad'),
    summaryText(row, 600),
    propertyTags(row)
  ].filter(Boolean).join(' ').replace(/\s+/g, ' ');
}

function mapCoordinates(row) {
  if (!isPublicProperty(row)) return '';
  const latitude = metaCoordinate(row, -90, 90, 'Latitud aproximada');
  const longitude = metaCoordinate(row, -180, 180, 'Longitud aproximada');
  if (!latitude || !longitude || latitude === '0' || longitude === '0') return '';

  // El mapa sólo recibe la ubicación aproximada, redondeada a tres decimales.
  return ' data-lat="' + Number(latitude).toFixed(3) +
    '" data-lng="' + Number(longitude).toFixed(3) + '"';
}

function propertyCard(row) {
  const title = propertyTitle(row);
  const location = propertyLocation(row) || rowValue(row, 'Localidad');
  const type = rowValue(row, 'Tipo de propiedad');
  const images = propertyImages(row);
  const imageMarkup = images.length
    ? '<img src="' + escapeAttribute(images[0]) + '" alt="' + escapeAttribute(title) + '" loading="lazy" decoding="async">'
    : '<div class="photo-empty">Fotos próximamente</div>';
  const facts = propertyFacts(row)
    .map(fact => '<span class="fact">' + escapeHtml(fact) + '</span>')
    .join('');
  const status = statusLabel(row);
  const price = priceInfo(row);
  const summary = summaryText(row, 150);

  return '<article class="property-card" data-property-id="' +
    escapeAttribute(propertyId(row)) +
    '" data-search="' + escapeAttribute(propertySearchText(row)) +
    '" data-tags="' + escapeAttribute(propertyTags(row)) + '"' + mapCoordinates(row) +
    '><a href="' + escapeAttribute(sitePath(propertyRoute(row))) +
    '"><div class="card-media">' + imageMarkup +
    '<span class="tag">' + escapeHtml(type) + '</span>' +
    '<span class="status status-' + slugify(status) + '">' + escapeHtml(status) + '</span>' +
    '</div><div class="card-body"><div class="location">' + escapeHtml(location) +
    '</div><h3>' + escapeHtml(title) + '</h3><p class="card-summary">' + escapeHtml(summary) +
    '</p><div class="facts">' + facts +
    '</div><div class="price-label">Valor</div><div class="price">' +
    escapeHtml(price.label) + '</div>' +
    (price.secondaryLabel
      ? '<div class="price-secondary">' + escapeHtml(price.secondaryLabel) + '</div>'
      : '') +
    '<div class="card-action"><span>Ver propiedad</span><span class="arrow" aria-hidden="true">→</span>' +
    '</div></div></a></article>';
}

function publicRowsSorted(rows) {
  return rows
    .filter(isPublicProperty)
    .sort((a, b) => {
      const featuredDiff =
        (isYes(rowValue(b, 'Destacada en web')) ? 1 : 0) -
        (isYes(rowValue(a, 'Destacada en web')) ? 1 : 0);
      if (featuredDiff) return featuredDiff;

      const orderA = numberValue(rowValue(a, 'Orden de publicación', 'Orden de publicacion')) || 999999;
      const orderB = numberValue(rowValue(b, 'Orden de publicación', 'Orden de publicacion')) || 999999;
      if (orderA !== orderB) return orderA - orderB;

      return propertyId(a).localeCompare(propertyId(b), 'es', { numeric: true });
    });
}

function propertyCardsMarkup(rows) {
  return publicRowsSorted(rows).map(propertyCard).join('\n');
}

function replaceMarkedContent(html, markerName, content) {
  const startMarker = '<!-- ' + markerName + '_START -->';
  const endMarker = '<!-- ' + markerName + '_END -->';
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker);

  if (start === -1 || end === -1 || end < start) return '';
  const contentStart = start + startMarker.length;
  return html.slice(0, contentStart) + '\n' + content.trim() + '\n' + html.slice(end);
}

function injectCatalogIntoGrid(html, markerName, content) {
  const marked = replaceMarkedContent(html, markerName, content);
  if (marked) return marked;

  const gridToken = '<div class="property-grid">';
  const gridStart = html.indexOf(gridToken);
  const emptyStart = html.indexOf('<div class="empty-state"', gridStart);

  if (gridStart === -1 || emptyStart === -1) {
    throw new Error('No se encontró la grilla de propiedades para ' + markerName);
  }

  const insertAt = gridStart + gridToken.length;
  const startMarker = '<!-- ' + markerName + '_START -->';
  const endMarker = '<!-- ' + markerName + '_END -->';
  return html.slice(0, insertAt) + '\n' + startMarker + '\n' + content.trim() +
    '\n' + endMarker + '\n' + html.slice(emptyStart);
}

function activeCatalogRotatorImages(rows) {
  return rows.flatMap(row =>
    generatedPropertyImages(row).map((src, index) => ({
      src,
      alt: propertyTitle(row) + ' · foto ' + (index + 1),
      propertyId: propertyId(row)
    }))
  );
}

async function staticAboutRotatorImages() {
  if (!existsSync(aboutImagesDir)) return [];

  const entries = await readdir(aboutImagesDir, { withFileTypes: true });
  return entries
    .filter(entry => entry.isFile() && /\.(?:avif|jpe?g|png|webp)$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }))
    .map(entry => ({
      src: sitePath('/assets/images/atencion-integral/' + encodeURIComponent(entry.name)),
      alt: 'Atención inmobiliaria integral y cercana de Sabrina Gigena'
    }));
}

function injectAboutRotatorData(html, images) {
  const payload = '<script id="about-rotator-images" type="application/json">' +
    JSON.stringify(images).replace(/</g, '\\u003c') + '</script>';
  const withCurrentMarkers = html
    .replace(/<!--\s*SHEET_ABOUT_IMAGES_START\s*-->/gi, '<!-- ABOUT_IMAGES_START -->')
    .replace(/<!--\s*SHEET_ABOUT_IMAGES_END\s*-->/gi, '<!-- ABOUT_IMAGES_END -->');
  const marked = replaceMarkedContent(withCurrentMarkers, 'ABOUT_IMAGES', payload);
  if (marked) return marked;

  const scriptIndex = withCurrentMarkers.lastIndexOf('<script src=');
  const insertAt = scriptIndex === -1 ? withCurrentMarkers.lastIndexOf('</body>') : scriptIndex;
  if (insertAt === -1) throw new Error('No se encontró dónde insertar las imágenes rotativas');

  const block = '<!-- ABOUT_IMAGES_START -->\n' + payload +
    '\n<!-- ABOUT_IMAGES_END -->\n';
  return withCurrentMarkers.slice(0, insertAt) + block + withCurrentMarkers.slice(insertAt);
}

function updateAboutRotatorElement(html, images) {
  const first = images[0];
  const replacement = first
    ? '<img data-about-rotator src="' + escapeAttribute(first.src) + '" alt="' +
      escapeAttribute(first.alt) + '" loading="lazy" decoding="async">'
    : '<img data-about-rotator hidden alt="">';

  return html.replace(/<img\b[^>]*\bdata-about-rotator\b[^>]*>/i, replacement);
}

function topbarMarkup() {
  return '<div class="topbar" aria-hidden="true"><div class="topbar-track">' +
    SEO_AREAS.map(area => '<span>' + escapeHtml(area.toUpperCase()) + '</span>').join('') +
    '</div></div>';
}

function headerExternalLinksMarkup() {
  return '<a data-mercadolibre-link href="' + escapeAttribute(MERCADOLIBRE_URL) +
    '" target="_blank" rel="noopener noreferrer">Mercado Libre</a>' +
    '<a class="header-cta" data-appointment-link href="' + escapeAttribute(APPOINTMENT_URL) +
    '" target="_blank" rel="noopener noreferrer">Agendar reunión</a>' +
    '<button class="header-consult" data-consult-open type="button">Enviar consulta</button>';
}

function footerExternalLinksMarkup() {
  return '<a data-mercadolibre-link href="' + escapeAttribute(MERCADOLIBRE_URL) +
    '" target="_blank" rel="noopener noreferrer">Publicaciones en Mercado Libre</a>' +
    '<a data-appointment-link href="' + escapeAttribute(APPOINTMENT_URL) +
    '" target="_blank" rel="noopener noreferrer">Agendar una reunión</a>' +
    '<button class="footer-consult" data-consult-open type="button">Enviar consulta</button>' +
    '<a data-privacy-link href="' + sitePath('/privacidad/') + '">Privacidad</a>';
}

function aboutActionsMarkup(whatsappUrl) {
  return '<div class="about-actions">' +
    '<a class="btn" href="' + escapeAttribute(whatsappUrl) +
    '" target="_blank" rel="noopener noreferrer">Contanos qué estás buscando</a>' +
    '<a class="btn btn-secondary" data-appointment-link href="' + escapeAttribute(APPOINTMENT_URL) +
    '" target="_blank" rel="noopener noreferrer">Agendar una reunión</a></div>';
}

function updateExternalNavigation(html) {
  const withHeaderLinks = html.replace(
    /<nav class="nav" id="site-nav"[\s\S]*?<\/nav>/i,
    nav => {
      const cleanNav = nav
        .replace(/\s*<a\b[^>]*\bdata-mercadolibre-link\b[^>]*>[\s\S]*?<\/a>/gi, '')
        .replace(/\s*<a\b[^>]*\bdata-appointment-link\b[^>]*>[\s\S]*?<\/a>/gi, '')
        .replace(/\s*<button\b[^>]*\bdata-consult-open\b[^>]*>[\s\S]*?<\/button>/gi, '');
      const headerCta = /<a\b[^>]*class=["'][^"']*\bheader-cta\b[^"']*["'][^>]*>[\s\S]*?<\/a>/i;
      if (headerCta.test(cleanNav)) {
        return cleanNav.replace(headerCta, headerExternalLinksMarkup());
      }
      return cleanNav.replace(/<\/nav>$/i, headerExternalLinksMarkup() + '</nav>');
    }
  );

  return withHeaderLinks.replace(
    /(<div><h4>Contacto<\/h4><div class="footer-links">)([\s\S]*?)(<\/div><\/div>)/gi,
    (_, opening, links, closing) => {
      let cleanLinks = links
        .replace(/\s*<a\b[^>]*\bdata-mercadolibre-link\b[^>]*>[\s\S]*?<\/a>/gi, '')
        .replace(/\s*<a\b[^>]*\bdata-appointment-link\b[^>]*>[\s\S]*?<\/a>/gi, '')
        .replace(/\s*<button\b[^>]*\bdata-consult-open\b[^>]*>[\s\S]*?<\/button>/gi, '')
        .replace(/\s*<a\b[^>]*\bdata-privacy-link\b[^>]*>[\s\S]*?<\/a>/gi, '');
      const whatsappLink = /<a\b[^>]*href=["']https:\/\/wa\.me\/[^"']+["'][^>]*>WhatsApp<\/a>/i;
      if (whatsappLink.test(cleanLinks)) {
        cleanLinks = cleanLinks.replace(
          whatsappLink,
          match => match + footerExternalLinksMarkup()
        );
      } else {
        cleanLinks += footerExternalLinksMarkup();
      }
      return opening + cleanLinks + closing;
    }
  );
}

function businessSchema(seo) {
  const canonical = absoluteUrl(seo.path);
  const image = absoluteUrl(seo.image);
  const isCatalog = seo.path === '/propiedades/';
  const graph = [
    {
      '@type': 'RealEstateAgent',
      '@id': SITE_URL + '/#business',
      name: SITE_NAME,
      url: SITE_URL + '/',
      image,
      logo: {
        '@type': 'ImageObject',
        url: absoluteUrl('/favicon.png')
      },
      description: 'Servicios inmobiliarios en Capilla del Señor, Parque Sakura y Exaltación de la Cruz.',
      telephone: CONTACT_PHONE,
      email: CONTACT_EMAIL,
      sameAs: SOCIAL_PROFILES,
      areaServed: SEO_AREAS.map(name => ({ '@type': 'Place', name }))
    },
    {
      '@type': 'WebSite',
      '@id': SITE_URL + '/#website',
      url: SITE_URL + '/',
      name: SITE_NAME,
      inLanguage: 'es-AR',
      publisher: { '@id': SITE_URL + '/#business' }
    },
    {
      '@type': isCatalog ? 'CollectionPage' : 'WebPage',
      '@id': canonical + '#webpage',
      url: canonical,
      name: seo.title,
      description: seo.description,
      inLanguage: 'es-AR',
      isPartOf: { '@id': SITE_URL + '/#website' },
      about: { '@id': SITE_URL + '/#business' },
      primaryImageOfPage: {
        '@type': 'ImageObject',
        '@id': canonical + '#primaryimage',
        url: image,
        contentUrl: image,
        caption: seo.title
      },
      ...(isCatalog ? { breadcrumb: { '@id': canonical + '#breadcrumb' } } : {})
    }
  ];
  if (isCatalog) {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': canonical + '#breadcrumb',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE_URL + '/' },
        { '@type': 'ListItem', position: 2, name: 'Propiedades', item: canonical }
      ]
    });
  }
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph
  }).replace(/</g, '\\u003c');
}

function upsertRobotsMeta(html, content) {
  const tag = '<meta name="robots" content="' + escapeAttribute(content) + '">';
  const withoutPrevious = html.replace(
    /\s*<meta\s+name=["']robots["'][^>]*>/gi,
    ''
  );
  if (/<meta\s+name=["']description["'][^>]*>/i.test(withoutPrevious)) {
    return withoutPrevious.replace(
      /(<meta\s+name=["']description["'][^>]*>)/i,
      '$1\n' + tag
    );
  }
  return withoutPrevious.replace(/<\/head>/i, tag + '\n</head>');
}

function useCanonicalInternalLinks(html) {
  return html
    .replace(/\bhref=(["'])(?:\.\/)?(?:\/sabrinagigena)?\/?propiedades\/index\.html(#[^"']*)?\1/gi,
      (_, quote, fragment = '') => 'href=' + quote + '/propiedades/' + fragment + quote)
    .replace(/\bhref=(["'])(?:\.\/)?(?:\/sabrinagigena)?\/?index\.html(#[^"']*)?\1/gi,
      (_, quote, fragment = '') => 'href=' + quote + '/' + fragment + quote);
}

function updateStaticSeo(html, seo) {
  const title = escapeHtml(seo.title);
  const description = escapeAttribute(seo.description);
  const canonical = absoluteUrl(seo.path);
  const socialImage = absoluteUrl(seo.image);

  const updated = html
    .replace(/<title>[\s\S]*?<\/title>/i, '<title>' + title + '</title>')
    .replace(/<meta\s+name=["']description["'][^>]*>/i,
      '<meta name="description" content="' + description + '">')
    .replace(/<link\s+rel=["']canonical["'][^>]*>/i,
      '<link rel="canonical" href="' + escapeAttribute(canonical) + '">')
    .replace(/<meta\s+property=["']og:title["'][^>]*>/i,
      '<meta property="og:title" content="' + escapeAttribute(seo.title) + '">')
    .replace(/<meta\s+property=["']og:description["'][^>]*>/i,
      '<meta property="og:description" content="' + description + '">')
    .replace(/<meta\s+property=["']og:url["'][^>]*>/i,
      '<meta property="og:url" content="' + escapeAttribute(canonical) + '">')
    .replace(/<meta\s+property=["']og:image["'][^>]*>/i,
      '<meta property="og:image" content="' + escapeAttribute(socialImage) + '">')
    .replace(/<meta\s+name=["']twitter:title["'][^>]*>/i,
      '<meta name="twitter:title" content="' + escapeAttribute(seo.title) + '">')
    .replace(/<meta\s+name=["']twitter:description["'][^>]*>/i,
      '<meta name="twitter:description" content="' + description + '">')
    .replace(/<meta\s+name=["']twitter:image["'][^>]*>/i,
      '<meta name="twitter:image" content="' + escapeAttribute(socialImage) + '">')
    .replace(/<script\s+type=["']application\/ld\+json["']>[\s\S]*?<\/script>/i,
      '<script type="application/ld+json">' + businessSchema(seo) + '</script>');
  return upsertRobotsMeta(useCanonicalInternalLinks(updated), PUBLIC_ROBOTS);
}

function safeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function metaCatalogEventData(row) {
  const price = priceInfo(row);
  const data = {
    content_type: 'home_listing',
    content_ids: [propertyId(row)],
    content_name: propertyTitle(row)
  };

  if (price.amount && price.currency) {
    data.value = price.amount;
    data.currency = price.currency;
  }

  return data;
}

function metaCatalogSearchTrackingMarkup() {
  return [
    '(function(){',
    '  var searchTimer = 0;',
    '  var lastSearchKey = \'\';',
    '  document.addEventListener(\'DOMContentLoaded\', function(){',
    '    var input = document.querySelector(\'[data-property-search]\');',
    '    if (!input) return;',
    '    input.addEventListener(\'input\', function(){',
    '      window.clearTimeout(searchTimer);',
    '      var query = input.value.trim();',
    '      if (query.length < 2) return;',
    '      searchTimer = window.setTimeout(function(){',
    '        var ids = Array.prototype.map.call(',
    '          document.querySelectorAll(\'.property-card[data-property-id]:not([hidden])\'),',
    '          function(card){ return card.getAttribute(\'data-property-id\'); }',
    '        ).filter(Boolean).slice(0, 10);',
    '        if (!ids.length) return;',
    '        var searchKey = query + \'|\' + ids.join(\',\');',
    '        if (searchKey === lastSearchKey) return;',
    '        lastSearchKey = searchKey;',
    '        fbq(\'track\', \'Search\', {',
    '          content_type: \'home_listing\',',
    '          content_ids: ids,',
    '          search_string: query',
    '        });',
    '      }, 800);',
    '    });',
    '  });',
    '})();'
  ].join('\n');
}

function metaLeadTrackingMarkup(eventData) {
  return [
    '(function(){',
    '  document.addEventListener(\'click\', function(event){',
    '    var target = event.target;',
    '    if (!target || typeof target.closest !== \'function\') return;',
    '    if (!target.closest(\'a[href*="wa.me/"]\')) return;',
    '    fbq(\'track\', \'Lead\', ' + safeInlineJson(eventData) + ');',
    '  });',
    '})();'
  ].join('\n');
}

function metaPixelHeadMarkup(options = {}) {
  const scripts = [
    '!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?' +
      'n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;' +
      'n.push=n;n.loaded=!0;n.version=\'2.0\';n.queue=[];t=b.createElement(e);t.async=!0;' +
      't.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}' +
      '(window,document,\'script\',\'https://connect.facebook.net/en_US/fbevents.js\');',
    'fbq(\'init\', \'' + META_PIXEL_ID + '\');',
    'fbq(\'track\', \'PageView\');'
  ];

  if (options.viewContent) {
    scripts.push('fbq(\'track\', \'ViewContent\', ' + safeInlineJson(options.viewContent) + ');');
  }
  if (options.catalogSearch) scripts.push(metaCatalogSearchTrackingMarkup());
  if (options.lead) scripts.push(metaLeadTrackingMarkup(options.lead));

  return '<!-- Meta Pixel Code -->\n<script>\n' + scripts.join('\n') +
    '\n</script>\n<!-- End Meta Pixel Code -->';
}

function metaPixelNoScriptMarkup() {
  return '<!-- Meta Pixel NoScript -->\n<noscript><img height="1" width="1" style="display:none" ' +
    'src="https://www.facebook.com/tr?id=' + META_PIXEL_ID +
    '&amp;ev=PageView&amp;noscript=1" alt=""></noscript>\n<!-- End Meta Pixel NoScript -->';
}

function updateMetaPixel(html, options = {}) {
  const withoutPreviousPixel = html
    .replace(/\s*<!-- Meta Pixel Code -->[\s\S]*?<!-- End Meta Pixel Code -->\s*/gi, '\n')
    .replace(/\s*<!-- Meta Pixel NoScript -->[\s\S]*?<!-- End Meta Pixel NoScript -->\s*/gi, '');

  return withoutPreviousPixel
    .replace(/<\/head>/i, metaPixelHeadMarkup(options) + '\n</head>')
    .replace(/(<body\b[^>]*>)/i, '$1\n' + metaPixelNoScriptMarkup() + '\n');
}

function updateSharedSeoCopy(html) {
  const updated = html
    .replace(/<div class="topbar"\s+aria-hidden="true"><div class="topbar-track">[\s\S]*?<\/div><\/div>/i,
      topbarMarkup())
    .replace(/(<span class="brand-mark"><img\b[^>]*\balt=)["'][^"']*["']/gi,
      '$1"' + escapeAttribute(SITE_NAME) + '"')
    .replace(/Servicios inmobiliarios con foco en [^<]+\./gi,
      'Servicios inmobiliarios en Capilla del Señor, Parque Sakura y Exaltación de la Cruz.');

  return updateExternalNavigation(updated);
}

function updateHomeSeoCopy(html) {
  const aboutWhatsappUrl = 'https://wa.me/' + CONTACT_WHATSAPP + '?text=' +
    encodeURIComponent('Hola Sabrina, quiero contarte qué estoy buscando.');

  return updateSharedSeoCopy(html)
    .replace(/(<div class="home-hero-copy">[\s\S]*?<h1>)[\s\S]*?(<\/h1>)/i,
      '$1Encontrá tu lugar<br>en <span data-hero-location>Exaltación de la Cruz</span>.$2')
    .replace(/(<div class="home-hero-note"><p>)[\s\S]*?(<\/p><\/div>)/i,
      '$1Casas, lotes y terrenos seleccionados para distintas formas de vivir e invertir.$2')
    .replace(
      /(<section class="section home-catalog"[\s\S]*?<div class="section-head"><div><span class="eyebrow">[^<]*<\/span>)<h2>[\s\S]*?<\/h2>/i,
      '$1'
    )
    .replace(/\s*<section id="servicios" class="section services-band">[\s\S]*?<\/section>/i, '\n')
    .replace(
      /<section(?: id="servicios")? class="section"><div class="container about-strip">/i,
      '<section id="servicios" class="section"><div class="container about-strip">'
    )
    .replace(
      /(<div class="container about-strip">[\s\S]*?<h2>)[\s\S]*?(<\/h2>)/i,
      '$1Menos vueltas. Más información útil para decidir.$2'
    )
    .replace(
      /(<div class="container about-strip">[\s\S]*?<h2>[\s\S]*?<\/h2><p>)[\s\S]*?(<\/p>)/i,
      '$1Te acompañamos de forma integral en cada etapa, con seguimiento personalizado, respuestas claras y la calidez necesaria para que tomes decisiones con seguridad. Brindamos atención inmobiliaria en Capilla del Señor, Parque Sakura y distintas zonas de Exaltación de la Cruz.$2'
    )
    .replace(
      /<div class="about-actions">[\s\S]*?<\/div>|<a class="btn" href="https:\/\/wa\.me\/5492304567715\?text=[^"]*" target="_blank" rel="noopener noreferrer">(?:Contar|Contanos)[^<]*<\/a>/i,
      aboutActionsMarkup(aboutWhatsappUrl)
    );
}

function updateCatalogSeoCopy(html) {
  return updateSharedSeoCopy(html)
    .replace(/(<section class="catalog-hero"[\s\S]*?<h1>)[\s\S]*?(<\/h1>)/i,
      '$1Propiedades en Capilla del Señor, Parque Sakura y Exaltación de la Cruz$2')
    .replace(/(<section class="catalog-hero"[\s\S]*?<h1>[\s\S]*?<\/h1><p>)[\s\S]*?(<\/p>)/i,
      '$1Casas, lotes y terrenos disponibles. Buscá por localidad, tipo de propiedad o característica.$2');
}

async function updateCatalogPages(rows) {
  const publicRows = publicRowsSorted(rows);
  const catalogCards = propertyCardsMarkup(publicRows);
  const rotatorImages = activeCatalogRotatorImages(publicRows);
  const aboutImages = await staticAboutRotatorImages();

  let indexHtml = await readFile(indexPath, 'utf8');
  indexHtml = updateStaticSeo(indexHtml, HOME_SEO);
  indexHtml = updateHomeSeoCopy(indexHtml);
  indexHtml = updateMetaPixel(indexHtml);
  indexHtml = injectCatalogIntoGrid(indexHtml, 'SHEET_FEATURED', catalogCards);
  indexHtml = injectAboutRotatorData(indexHtml, aboutImages);
  indexHtml = updateAboutRotatorElement(indexHtml, aboutImages);
  indexHtml = indexHtml.replace(
    /href=["']\/?propiedades\.html["']/g,
    'href="' + sitePath('/propiedades/') + '"'
  );
  indexHtml = applyDeploymentPaths(indexHtml);
  indexHtml = indexHtml.replace(/Versión V\d+(?:\.\d+)?/g, 'Versión ' + SITE_VERSION);
  await writeTextIfChanged(indexPath, indexHtml);

  let catalogHtml = await readFile(catalogIndexPath, 'utf8');
  const catalogSeo = {
    ...CATALOG_SEO,
    image: rotatorImages[0]?.src || CATALOG_SEO.image
  };
  catalogHtml = updateStaticSeo(catalogHtml, catalogSeo);
  catalogHtml = updateCatalogSeoCopy(catalogHtml);
  catalogHtml = updateMetaPixel(catalogHtml, { catalogSearch: true });
  catalogHtml = injectCatalogIntoGrid(catalogHtml, 'SHEET_CATALOG', catalogCards);
  catalogHtml = catalogHtml.replace(
    /<span class="count-number">\d+<\/span>/,
    '<span class="count-number">' + publicRows.length + '</span>'
  );
  catalogHtml = catalogHtml
    .replace(/https:\/\/sabrinagigena\.com\/propiedades\.html/g, SITE_URL + '/propiedades/')
    .replace(
      /href=["']\/?propiedades\.html["']/g,
      'href="' + sitePath('/propiedades/') + '"'
    );
  catalogHtml = applyDeploymentPaths(catalogHtml);
  catalogHtml = catalogHtml.replace(/Versión V\d+(?:\.\d+)?/g, 'Versión ' + SITE_VERSION);
  await writeTextIfChanged(catalogIndexPath, catalogHtml);

}

function specificationItems(row) {
  const pending = 'A consultar';
  const length = field => {
    const raw = clean(rowValue(row, field));
    if (!/^\d+(?:[.,]\d+)?$/.test(raw)) return pending;
    const value = Number(raw.replace(',', '.'));
    return Number.isFinite(value) && value > 0
      ? new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 }).format(value) + ' m'
      : pending;
  };
  const area = (...fields) => {
    const raw = rowValue(row, ...fields);
    if (!clean(raw)) return pending;
    return formatArea(raw) || (/^0(?:[.,]0+)?$/.test(clean(raw)) ? '0 m²' : clean(raw));
  };
  const quantity = (...fields) => {
    const raw = rowValue(row, ...fields);
    if (!clean(raw)) return pending;
    return formatNumber(raw, 0) || clean(raw);
  };
  const ageRaw = rowValue(row, 'Antigüedad (años)', 'Antiguedad (anos)');
  const age = clean(ageRaw)
    ? (formatNumber(ageRaw, 0) || clean(ageRaw)) + ' años'
    : pending;
  const expenses = rowValue(row, 'Expensas');

  // La cantidad y el orden son fijos: ninguna ficha cambia de geometría
  // cuando un dato todavía no fue cargado en Google Sheets.
  return [
    { label: 'Frente', value: length('Frente (mts)') },
    { label: 'Largo', value: length('Largo (mts)') },
    { label: 'Superficie total', value: area('Superficie total (m²)', 'Superficie total (m2)') },
    { label: 'Superficie cubierta', value: area('Superficie cubierta (m²)', 'Superficie cubierta (m2)') },
    {
      label: 'Superficie semicubierta',
      value: area(
        'Superficie semicubierta(m²)',
        'Superficie semicubierta (m²)',
        'Superficie semicubierta(m2)',
        'Superficie semicubierta (m2)',
        'Superficie semicubierta'
      )
    },
    { label: 'Superficie libre', value: area('Superficie libre (m²)', 'Superficie libre (m2)') },
    { label: 'Ambientes', value: quantity('Ambientes') },
    { label: 'Dormitorios', value: quantity('Dormitorios') },
    { label: 'Baños', value: quantity('Baños', 'Banos') },
    { label: 'Cocheras', value: quantity('Cocheras') },
    { label: 'Plantas', value: quantity('Plantas') },
    { label: 'Antigüedad', value: age },
    { label: 'Estado general', value: rowValue(row, 'Estado general') || pending },
    {
      label: 'Expensas',
      value: expenses ? (hasNoExpenses(row) ? 'Sin expensas' : expenses) : pending
    },
    { label: 'Operación', value: rowValue(row, 'Operación', 'Operacion') || pending }
  ];
}

function featureItems(row) {
  const status = value => {
    const raw = clean(value);
    const normalized = normalize(raw);
    if (!raw) return { value: 'A consultar', tone: 'pending' };
    if (isYes(raw)) return { value: 'Sí', tone: 'yes' };
    if (normalized === 'NO' || normalized === 'N') return { value: 'No', tone: 'no' };
    return { value: raw, tone: 'info' };
  };
  const booleanFields = [
    ['Apta para crédito hipotecario', 'Apta para Crédito Hipotecario'],
    ['Cocina', 'Cocina'],
    ['Living / comedor', 'Living / comedor'],
    ['Jardín / parque', 'Jardín / parque'],
    ['Pileta', 'Pileta'],
    ['Quincho / parrilla', 'Quincho / parrilla']
  ];
  const services = rowValue(row, 'Servicios disponibles');
  return [
    ...booleanFields.map(([label, field]) => ({ label, ...status(rowValue(row, field)) })),
    {
      label: 'Servicios disponibles',
      value: services || 'A consultar',
      tone: services ? 'info' : 'pending'
    }
  ];
}

function featureMarkup(row) {
  return '<div class="feature-grid">' + featureItems(row)
    .map(item => '<div class="feature-item"><span>' + escapeHtml(item.label) +
      '</span><strong class="feature-value is-' + item.tone + '">' +
      escapeHtml(item.value) + '</strong></div>')
    .join('') + '</div>';
}

function siteHeader() {
  return topbarMarkup() + '<header class="site-header"><div class="container header-inner">' +
    '<a class="brand" href="' + sitePath('/') + '" aria-label="' + SITE_NAME + '">' +
    '<span class="brand-mark"><img src="' + sitePath('/favicon.png') + '" alt="' + SITE_NAME + '"></span><span class="brand-copy">' +
    '<strong>Sabrina Gigena</strong><small>Servicios Inmobiliarios</small></span></a>' +
    '<button class="menu-btn" type="button" aria-label="Abrir menú" aria-expanded="false" aria-controls="site-nav">' +
    '<span></span><span></span><span></span></button><nav class="nav" id="site-nav" aria-label="Navegación principal">' +
    '<a href="' + sitePath('/') + '">Inicio</a><a class="active" href="' +
    sitePath('/propiedades/') + '" aria-current="page">Propiedades</a>' +
    '<a href="' + sitePath('/#servicios') + '">Servicios</a>' +
    headerExternalLinksMarkup() + '</nav></div></header>';
}

export function footerCredits() {
  return '<div class="copyright"><span>© 2026 ' + SITE_NAME + '. <span class="site-version">· Versión ' +
    SITE_VERSION + '</span></span>' +
    '<span class="site-credit">Diseño, desarrollo y gestión web ' +
    '<a href="https://emanuelmkt.com.ar/" target="_blank" rel="noopener" aria-label="Emanuel Astudillo (abre en otra pestaña)">' +
    '<span class="credit-mark" aria-hidden="true">e<span>.</span></span>Emanuel Astudillo' +
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 12 4M4 4h8v8"/></svg>' +
    '</a></span></div>';
}

function siteFooter() {
  return '<footer class="footer"><div class="container"><div class="footer-grid"><div>' +
    '<a class="brand footer-brand" href="' + sitePath('/') + '"><span class="brand-mark"><img src="' +
    sitePath('/favicon.png') + '" alt="' + SITE_NAME + '"></span>' +
    '<span class="brand-copy"><strong>Sabrina Gigena</strong><small>Servicios Inmobiliarios</small></span></a>' +
    '<p>Servicios inmobiliarios en Capilla del Señor, Parque Sakura y Exaltación de la Cruz.</p>' +
    '</div><div><h4>Navegación</h4><div class="footer-links"><a href="' + sitePath('/') + '">Inicio</a>' +
    '<a href="' + sitePath('/propiedades/') + '">Propiedades</a><a href="' +
    sitePath('/#servicios') + '">Servicios</a></div></div>' +
    '<div><h4>Contacto</h4><div class="footer-links"><a href="tel:+5492304567715">' + CONTACT_PHONE + '</a>' +
    '<a href="mailto:' + CONTACT_EMAIL + '">' + CONTACT_EMAIL + '</a>' +
    '<a href="https://wa.me/' + CONTACT_WHATSAPP + '" target="_blank" rel="noopener noreferrer">WhatsApp</a>' +
    footerExternalLinksMarkup() +
    '<a href="https://www.instagram.com/sabrina_gigena_inmobiliaria/" target="_blank" rel="noopener noreferrer">Instagram</a>' +
    '<a href="https://www.facebook.com/profile.php?id=61579988094625" target="_blank" rel="noopener noreferrer">Facebook</a>' +
    '</div></div></div>' + footerCredits() + '</div></footer>';
}

function truncateSeoText(value, maxLength = 158) {
  const compact = clean(value).replace(/\s+/g, ' ');
  if (compact.length <= maxLength) return compact;
  const sliced = compact.slice(0, maxLength - 1);
  const boundary = sliced.lastIndexOf(' ');
  return (boundary > 90 ? sliced.slice(0, boundary) : sliced) + '…';
}

function propertySeoTitle(row) {
  const title = propertyTitle(row);
  const area = formatArea(rowValue(row, 'Superficie total (m²)', 'Superficie total (m2)'));
  const qualifier = area || rowValue(row, 'Localidad');
  return qualifier ? title + ' · ' + qualifier : title;
}

function propertyMetaDescription(row) {
  const typeOperation = [
    rowValue(row, 'Tipo de propiedad'),
    rowValue(row, 'Operación', 'Operacion')
  ].filter(Boolean).join(' en ');
  const location = propertyLocation(row);
  const introduction = [typeOperation, location].filter(Boolean).join(' en ');
  const facts = propertyFacts(row).slice(0, 4);
  const price = priceInfo(row);
  return truncateSeoText([
    introduction ? introduction + '.' : '',
    price.label !== 'Consultar valor' ? 'Valor: ' + price.label + '.' : '',
    facts.length ? formatInlineList(facts) + '.' : '',
    'Consultá disponibilidad y coordiná una visita con Sabrina Gigena.'
  ].filter(Boolean).join(' '));
}

function propertySchema(row, canonical, images) {
  const firstImage = images[0] ? absoluteUrl(images[0]) : '';
  const latitude = metaCoordinate(row, -90, 90, 'Latitud aproximada');
  const longitude = metaCoordinate(row, -180, 180, 'Longitud aproximada');
  const postalCode = rowValue(row, 'Código postal', 'Codigo postal');
  const normalizedType = normalize(rowValue(row, 'Tipo de propiedad'));
  const propertyType = normalizedType.includes('CASA')
    ? 'House'
    : (normalizedType.includes('DEPARTAMENTO') ? 'Apartment' : 'Place');
  const price = priceInfo(row);
  const status = propertyStatus(row);
  const availability = !isPublicProperty(row)
    ? 'https://schema.org/OutOfStock'
    : ((status === 'RESERVADA' || status === 'RESERVADO' || status === 'ULTIMO DISPONIBLE' || status === 'ULTIMA DISPONIBLE')
        ? 'https://schema.org/LimitedAvailability'
        : 'https://schema.org/InStock');
  const description = propertyMetaDescription(row);
  const propertyEntity = {
    '@type': propertyType,
    '@id': canonical + '#property',
    name: propertyTitle(row),
    description,
    image: images.map(absoluteUrl),
    address: {
      '@type': 'PostalAddress',
      addressLocality: rowValue(row, 'Localidad'),
      addressRegion: 'Buenos Aires',
      postalCode,
      addressCountry: 'AR'
    },
    ...(latitude && longitude
      ? {
          geo: {
            '@type': 'GeoCoordinates',
            latitude,
            longitude
          }
        }
      : {})
  };
  const offerEntity = {
    '@type': 'Offer',
    '@id': canonical + '#offer',
    url: canonical,
    availability,
    itemOffered: { '@id': canonical + '#property' },
    seller: { '@id': SITE_URL + '/#business' },
    ...(price.amount && price.currency
      ? {
          price: price.amount,
          priceCurrency: price.currency
        }
      : {})
  };
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'RealEstateAgent',
        '@id': SITE_URL + '/#business',
        name: SITE_NAME,
        url: SITE_URL + '/',
        image: absoluteUrl('/favicon.png'),
        logo: {
          '@type': 'ImageObject',
          url: absoluteUrl('/favicon.png')
        },
        description: 'Servicios inmobiliarios en Capilla del Señor, Parque Sakura y Exaltación de la Cruz.',
        telephone: CONTACT_PHONE,
        email: CONTACT_EMAIL,
        sameAs: SOCIAL_PROFILES,
        areaServed: SEO_AREAS.map(name => ({ '@type': 'Place', name }))
      },
      {
        '@type': 'RealEstateListing',
        '@id': canonical + '#webpage',
        url: canonical,
        name: propertySeoTitle(row) + ' | ' + SITE_NAME,
        description,
        inLanguage: 'es-AR',
        about: { '@id': canonical + '#property' },
        mainEntity: { '@id': canonical + '#property' },
        offers: { '@id': canonical + '#offer' },
        breadcrumb: { '@id': canonical + '#breadcrumb' },
        ...(firstImage
          ? {
              primaryImageOfPage: {
                '@type': 'ImageObject',
                '@id': canonical + '#primaryimage',
                url: firstImage,
                contentUrl: firstImage,
                caption: propertyTitle(row)
              }
            }
          : {}),
        isPartOf: { '@id': SITE_URL + '/#website' }
      },
      propertyEntity,
      offerEntity,
      {
        '@type': 'BreadcrumbList',
        '@id': canonical + '#breadcrumb',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: SITE_URL + '/' },
          { '@type': 'ListItem', position: 2, name: 'Propiedades', item: SITE_URL + '/propiedades/' },
          { '@type': 'ListItem', position: 3, name: propertyTitle(row), item: canonical }
        ]
      },
      {
        '@type': 'WebSite',
        '@id': SITE_URL + '/#website',
        url: SITE_URL + '/',
        name: SITE_NAME,
        inLanguage: 'es-AR',
        publisher: { '@id': SITE_URL + '/#business' }
      }
    ]
  };
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}

function heroGallery(title, images) {
  const slot = (index, className) => {
    if (!images[index]) {
      return '<div class="' + className + ' gallery-placeholder" role="img" aria-label="Foto ' +
        (index + 1) + ' no disponible"><span>Foto ' + (index + 1) + '</span><small>Próximamente</small></div>';
    }
    return '<img class="' + className + '" src="' + escapeAttribute(images[index]) + '" alt="' +
      escapeAttribute(index === 0 ? title : title + ' · foto ' + (index + 1)) +
      '" data-lightbox ' + (index === 0
        ? 'fetchpriority="high"'
        : 'loading="lazy" decoding="async"') + '>';
  };

  return '<div class="gallery-hero">' + slot(0, 'gallery-main') +
    '<div class="gallery-side">' + slot(1, 'gallery-slot') + slot(2, 'gallery-slot') +
    '</div></div>';
}

function detailGallery(title, images, startIndex = 3) {
  const galleryImages = images.slice(startIndex);
  const items = galleryImages
    .map((image, index) => '<img src="' + escapeAttribute(image) + '" alt="' +
      escapeAttribute(title + ' · foto ' + (startIndex + index + 1)) +
      '" loading="lazy" decoding="async" data-lightbox>')
    .join('');
  const galleryContent = items ||
    '<div class="detail-gallery-empty"><strong>Sin fotos adicionales</strong>' +
    '<span>La ficha se actualizará cuando se incorporen nuevas imágenes.</span></div>';

  return '<section class="content-block gallery-block"><div class="content-head"><div>' +
    '<span class="eyebrow">Imágenes</span><h2>Galería</h2></div><span class="gallery-count">' +
    images.length + (images.length === 1 ? ' foto total' : ' fotos totales') +
    '</span></div><div class="detail-gallery' + (items ? '' : ' is-empty') + '">' +
    galleryContent + '</div></section>';
}

function contentSections(row) {
  const description = rowValue(row, 'Descripción comercial', 'Descripcion comercial') ||
    propertyFallbackDescription(row);
  const paragraphs = description
      .split(/\n+/)
      .map(clean)
      .filter(Boolean)
      .map(paragraph => '<p>' + escapeHtml(paragraph) + '</p>')
      .join('');
  const location = propertyLocation(row);
  let locationHtml;
  if (location) {
    const approximateQuery = [location, 'Provincia de Buenos Aires', 'Argentina']
      .filter(Boolean)
      .join(', ');
    const encodedQuery = encodeURIComponent(approximateQuery);
    const embedUrl = 'https://www.google.com/maps?q=' + encodedQuery + '&z=13&output=embed';
    const mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodedQuery;
    locationHtml = '<p>' + escapeHtml(location) + '</p>' +
      '<div class="approximate-map"><iframe src="' + escapeAttribute(embedUrl) +
      '" title="Mapa aproximado de ' + escapeAttribute(location) +
      '" loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe></div>' +
      '<p class="map-note">La ubicación indicada es aproximada para proteger la privacidad de la propiedad.</p>' +
      '<p><a class="text-link" href="' + escapeAttribute(mapUrl) +
      '" target="_blank" rel="noopener noreferrer">Abrir zona aproximada en Google Maps →</a></p>';
  } else {
    locationHtml = '<p>Zona a consultar.</p><div class="approximate-map map-unavailable">' +
      '<strong>Ubicación próximamente</strong><span>La zona aproximada todavía no fue cargada.</span></div>' +
      '<p class="map-note">La ubicación exacta nunca se publica para proteger la privacidad de la propiedad.</p>';
  }

  return '<section class="content-block description-block"><h2>Descripción</h2>' +
    paragraphs +
    '</section><section class="content-block features-block"><h2>Características y servicios</h2>' +
    featureMarkup(row) + '</section><section class="content-block location-block">' +
    '<h2>Ubicación aproximada</h2>' + locationHtml + '</section>';
}

function archivedLabel(row) {
  return isSoldProperty(row) ? 'Vendida' : 'Fuera de publicación';
}

function contactCard(row, archived = false) {
  const title = propertyTitle(row);
  const message = archived
    ? 'Hola Sabrina, vi la propiedad ' + title + ' (' + propertyId(row) +
      ') y quiero conocer opciones similares disponibles.'
    : 'Hola Sabrina, quiero consultar por ' + title + ' (' + propertyId(row) + ').';
  const whatsapp = 'https://wa.me/' + CONTACT_WHATSAPP + '?text=' + encodeURIComponent(message);
  const heading = archived ? 'Encontrá una alternativa' : '¿Querés conocerla?';
  const description = archived
    ? 'Esta propiedad ya no está disponible. Escribime y buscamos opciones similares según tu necesidad.'
    : 'Escribime para verificar disponibilidad, recibir información adicional o coordinar una visita.';
  const buttonLabel = archived ? 'Consultar por opciones similares' : 'Consultar por WhatsApp';

  return '<aside class="contact-card"' + (archived ? ' id="contacto-alternativas"' : '') +
    '><div class="contact-person"><span class="contact-person-photo">' +
    '<img src="' + sitePath('/assets/images/sabrina-gigena-persona.webp') +
    '" alt="Sabrina Gigena" loading="lazy"></span>' +
    '<span><strong>Sabrina Gigena</strong><small>Asesoramiento inmobiliario</small></span></div>' +
    '<span class="eyebrow">Consulta directa</span><h3>' + escapeHtml(heading) + '</h3>' +
    '<p>' + escapeHtml(description) + '</p>' +
    '<a class="btn" href="' + escapeAttribute(whatsapp) + '" target="_blank" rel="noopener noreferrer">' +
    escapeHtml(buttonLabel) + '</a>' +
    '<a class="btn btn-secondary appointment-link" data-appointment-link href="' +
    escapeAttribute(APPOINTMENT_URL) + '" target="_blank" rel="noopener noreferrer">Agendar una reunión</a>' +
    '<div class="contact-mini"><a href="tel:+5492304567715">' + CONTACT_PHONE + '</a>' +
    '<a href="mailto:' + CONTACT_EMAIL + '">' + CONTACT_EMAIL + '</a></div></aside>';
}

function similarProperties(row, activeRows, limit = 3) {
  const type = normalize(rowValue(row, 'Tipo de propiedad'));
  const locality = normalize(rowValue(row, 'Localidad'));
  const zone = normalize(rowValue(row, 'Barrio / Zona'));

  return activeRows
    .filter(candidate => propertyId(candidate) !== propertyId(row) &&
      ['Disponible', 'Último disponible'].includes(statusLabel(candidate)))
    .map(candidate => {
      let score = 0;
      if (type && normalize(rowValue(candidate, 'Tipo de propiedad')) === type) score += 4;
      if (locality && normalize(rowValue(candidate, 'Localidad')) === locality) score += 3;
      if (zone && normalize(rowValue(candidate, 'Barrio / Zona')) === zone) score += 2;
      return { candidate, score };
    })
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score;
      return propertyId(a.candidate).localeCompare(propertyId(b.candidate), 'es', { numeric: true });
    })
    .slice(0, limit)
    .map(item => item.candidate);
}

function similarPropertiesSection(row, activeRows) {
  const rows = similarProperties(row, activeRows);
  if (!rows.length) {
    return '<section class="content-block similar-properties"><span class="eyebrow">Alternativas</span>' +
      '<h2>Consultanos por propiedades similares</h2>' +
      '<a class="text-link" href="#contacto-alternativas">Hablar con Sabrina →</a></section>';
  }

  return '<section class="content-block similar-properties"><div class="content-head"><div>' +
    '<h2>Otras propiedades disponibles</h2></div>' +
    '<a class="text-link" href="' + sitePath('/propiedades/') + '">Ver catálogo completo →</a></div>' +
    '<div class="property-grid">' + rows.map(propertyCard).join('') + '</div></section>';
}

function propertyPageHtml(row, activeRows = []) {
  const title = propertyTitle(row);
  const images = propertyImages(row);
  const archived = !isPublicProperty(row);
  const sold = isSoldProperty(row);
  const archiveStatus = archivedLabel(row);
  const canonical = SITE_URL + propertyRoute(row);
  const seoTitle = propertySeoTitle(row);
  const baseDescription = propertyMetaDescription(row) ||
    'Información y consulta sobre esta propiedad con Sabrina Gigena Servicios Inmobiliarios.';
  const leadText = rowValue(row, 'Descripción comercial', 'Descripcion comercial') || propertyFallbackDescription(row);
  const metaDescription = truncateSeoText(archived
    ? archiveStatus + ': ' + baseDescription
    : baseDescription);
  const ogImage = images.length
    ? absoluteUrl(images[0])
    : SITE_URL + '/favicon.png';
  const specs = specificationItems(row)
    .map(item => '<div class="spec"><strong>' + escapeHtml(item.value) +
      '</strong><span>' + escapeHtml(item.label) + '</span></div>')
    .join('');
  const price = priceInfo(row);
  const pageTitle = archived
    ? archiveStatus + ' · ' + seoTitle
    : seoTitle;
  const locationType = [
    propertyLocation(row),
    rowValue(row, 'Tipo de propiedad')
  ].filter(Boolean).join(' · ') || 'Información de la propiedad';

  const html = [
    '<!doctype html><html lang="es-AR"><head>',
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    '<meta name="theme-color" content="#071b26"><meta name="color-scheme" content="dark">',
    '<meta name="robots" content="' + (archived ? ARCHIVED_ROBOTS : PUBLIC_ROBOTS) + '">',
    '<link rel="icon" href="' + sitePath('/favicon.png') + '" type="image/png"><link rel="stylesheet" href="' +
      sitePath('/assets/css/site.css') + '">',
    '<title>' + escapeHtml(pageTitle) + ' | Sabrina Gigena Inmobiliaria</title>',
    '<meta name="description" content="' + escapeAttribute(metaDescription) + '">',
    '<link rel="canonical" href="' + escapeAttribute(canonical) + '">',
    '<meta property="og:type" content="website"><meta property="og:locale" content="es_AR">',
    '<meta property="og:site_name" content="' + SITE_NAME + '">',
    '<meta property="og:title" content="' + escapeAttribute(pageTitle + ' | Sabrina Gigena Inmobiliaria') + '">',
    '<meta property="og:description" content="' + escapeAttribute(metaDescription) + '">',
    '<meta property="og:url" content="' + escapeAttribute(canonical) + '">',
    '<meta property="og:image" content="' + escapeAttribute(ogImage) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + escapeAttribute(pageTitle + ' | Sabrina Gigena Inmobiliaria') + '">',
    '<meta name="twitter:description" content="' + escapeAttribute(metaDescription) + '">',
    '<meta name="twitter:image" content="' + escapeAttribute(ogImage) + '">',
    '<script type="application/ld+json">' + propertySchema(row, canonical, images) + '</script>',
    '</head><body class="property-page' + (archived ? ' is-archived' : '') +
      '" data-property-id="' + escapeAttribute(propertyId(row)) + '">',
    siteHeader(),
    '<main><section class="detail-hero"><div class="container">',
    '<div class="property-nav-row"><button class="back-button" type="button" data-back-button>' +
      '<span aria-hidden="true">←</span> Volver</button><nav class="breadcrumbs" aria-label="Migas de pan">' +
      '<a href="' + sitePath('/') + '">Inicio</a><span>/</span><a href="' +
      sitePath('/propiedades/') + '">Propiedades</a>' +
      '<span>/</span><span aria-current="page">' + escapeHtml(title) + '</span></nav></div>',
    sold
      ? '<header class="sold-notice"><div><strong class="sold-badge">Propiedad vendida</strong>' +
        '<h1>' + escapeHtml(title) + '</h1><p>' + escapeHtml(locationType) + '</p>' +
        '<a class="text-link" href="#ficha-original">Ver ficha original ↓</a></div>' +
        (images[0] ? '<img class="sold-cover" src="' + escapeAttribute(images[0]) + '" alt="">' : '') +
        '</header>' + similarPropertiesSection(row, activeRows)
      : heroGallery(title, images),
    '</div></section><section class="property-detail"><div class="container detail-layout"><article class="detail-main">',
    (sold
      ? '<header class="detail-title" id="ficha-original"><h2>Ficha de la propiedad vendida</h2>'
      : '<header class="detail-title">' +
      (archived
        ? '<div class="sold-alert" role="status"><strong>' + escapeHtml(archiveStatus) +
          '</strong><span>Esta propiedad ya no forma parte del catálogo disponible.</span></div>'
        : '<div class="property-status property-status-' + slugify(statusLabel(row)) + '"><span>Estado</span><strong>' + escapeHtml(statusLabel(row)) + '</strong></div>') +
      '<div class="location">' + escapeHtml(locationType) + '</div><h1>' +
      escapeHtml(title) + '</h1>') +
      '<p class="lead">' + escapeHtml(leadText) + '</p>' +
      (sold ? '' : '<div class="detail-price">' + escapeHtml(archived ? archiveStatus : price.label) + '</div>') +
      (!archived && price.secondaryLabel
        ? '<p class="detail-price-secondary">' + escapeHtml(price.secondaryLabel) + '</p>'
        : '') +
      (archived && price.label !== 'Consultar valor'
        ? '<p class="historic-price">Últimos valores publicados: ' + escapeHtml(price.label) +
          (price.secondaryLabel ? ' · ' + escapeHtml(price.secondaryLabel) : '') + '</p>'
        : '') +
      '</header>',
    '<div class="spec-grid" aria-label="Datos principales">' + specs + '</div>',
    contentSections(row),
    sold && !images.length ? '' : detailGallery(title, images, sold ? 0 : 3),
    archived && !sold ? similarPropertiesSection(row, activeRows) : '',
    '</article>',
    contactCard(row, archived),
    '</div></section></main>',
    '<div class="lightbox" role="dialog" aria-modal="true" aria-label="Galería ampliada" aria-hidden="true">' +
      '<button class="lightbox-close" type="button" aria-label="Cerrar">×</button>' +
      '<button class="lightbox-prev" type="button" aria-label="Imagen anterior">‹</button>' +
      '<img alt="Imagen ampliada"><button class="lightbox-next" type="button" aria-label="Imagen siguiente">›</button></div>',
    siteFooter(),
    '<a class="wa-float" href="https://wa.me/' + CONTACT_WHATSAPP +
      '?text=' + encodeURIComponent(archived
        ? 'Hola Sabrina, vi ' + title + ' (' + propertyId(row) + ') y quiero opciones similares.'
        : 'Hola Sabrina, quiero consultar por ' + title + ' (' + propertyId(row) + ').') +
      '" target="_blank" rel="noopener noreferrer" aria-label="Consultar por WhatsApp">WhatsApp</a>',
    '<script src="' + sitePath('/assets/js/main.js') + '" defer></script></body></html>'
  ].join('\n');

  const catalogEvent = archived ? null : metaCatalogEventData(row);
  return updateMetaPixel(html, {
    viewContent: catalogEvent,
    lead: catalogEvent
  }) + '\n';
}

function normalizedGeneratedPath(file) {
  return clean(file).replace(/\\/g, '/').replace(/^\.\//, '');
}

function isSafeGeneratedPath(file) {
  const normalized = normalizedGeneratedPath(file);
  return /^propiedad-[a-z0-9-]+\.html$/.test(normalized) ||
    /^(?:propiedades|propiedades-no-index)\/[a-z0-9-]+\/index\.html$/.test(normalized);
}

async function generatePropertyPages(rows, archiveRows) {
  const publicRows = publicRowsSorted(rows);
  const previous = await readJson(generatedPagesPath, { schemaVersion: 1, files: [] });
  const desired = new Set();

  for (const row of publicRows) {
    const file = normalizedGeneratedPath(propertyOutputPath(row));
    desired.add(file);
    await writeTextIfChanged(path.join(repoRoot, file), propertyPageHtml(row, publicRows));
  }

  for (const row of archiveRows) {
    const publicFile = normalizedGeneratedPath(propertyOutputPath(row));
    const archiveFile = normalizedGeneratedPath(archivedPropertyOutputPath(row));
    const html = propertyPageHtml(row, publicRows);

    desired.add(publicFile);
    desired.add(archiveFile);
    await writeTextIfChanged(path.join(repoRoot, publicFile), html);
    await writeTextIfChanged(path.join(repoRoot, archiveFile), html);
  }

  for (const file of previous.files || []) {
    const safeFile = normalizedGeneratedPath(file);
    if (!safeFile || desired.has(safeFile)) continue;
    if (!isSafeGeneratedPath(safeFile)) continue;
    const filePath = path.join(repoRoot, safeFile);
    if (existsSync(filePath)) await unlink(filePath);
  }

  await writeJsonIfChanged(generatedPagesPath, {
    schemaVersion: 2,
    files: [...desired].sort(),
    activeRoutes: publicRows.map(propertyRoute),
    archivedRoutes: archiveRows.map(archivedPropertyRoute)
  });

  return { publicRows, archiveRows };
}

function sitemapXml(rows, generatedAt) {
  const lastmod = generatedAt
    ? new Date(generatedAt).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const staticUrls = [
    { loc: SITE_URL + '/', priority: '1.0', changefreq: 'daily' },
    { loc: SITE_URL + '/propiedades/', priority: '0.9', changefreq: 'daily' },
    { loc: SITE_URL + '/privacidad/', priority: '0.3', changefreq: 'yearly' }
  ];
  const propertyUrls = rows.map(row => ({
    loc: SITE_URL + propertyRoute(row),
    priority: '0.8',
    changefreq: 'daily',
    title: propertyTitle(row),
    images: propertyImages(row).map(absoluteUrl)
  }));
  const items = [...staticUrls, ...propertyUrls];

  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n' +
    '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
    items.map(item =>
      '  <url>\n' +
      '    <loc>' + escapeXml(item.loc) + '</loc>\n' +
      '    <lastmod>' + lastmod + '</lastmod>\n' +
      '    <changefreq>' + item.changefreq + '</changefreq>\n' +
      '    <priority>' + item.priority + '</priority>' +
      (Array.isArray(item.images)
        ? item.images.map(image =>
          '\n    <image:image>\n' +
          '      <image:loc>' + escapeXml(image) + '</image:loc>\n' +
          '      <image:title>' + escapeXml(item.title || SITE_NAME) + '</image:title>\n' +
          '    </image:image>'
        ).join('')
        : '') +
      '\n  </url>'
    ).join('\n') +
    '\n</urlset>\n';
}

async function writeRobots() {
  const content = 'User-agent: *\n' +
    'Allow: /\n' +
    'Disallow: /metricas/\n' +
    'Disallow: /visor/\n\n' +
    'Sitemap: ' + SITE_URL + '/sitemap.xml\n';
  await writeTextIfChanged(robotsPath, content);
}

async function loadCsvText() {
  const fixture = process.env.PROPERTIES_CSV_FILE;
  if (fixture) return readFile(path.resolve(fixture), 'utf8');
  if (!CSV_URL) {
    throw new Error('Falta PROPERTIES_CSV_URL con el enlace privado del catálogo.');
  }

  const separator = CSV_URL.includes('?') ? '&' : '?';
  const url = CSV_URL + separator + '_=' + Date.now();
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
    headers: {
      'user-agent': 'Sabrina-Gigena-Catalog-Sync/1.0',
      accept: 'text/csv,text/plain;q=0.9,*/*;q=0.1'
    }
  });

  if (!response.ok) {
    throw new Error('Google Sheets respondió HTTP ' + response.status);
  }

  const text = await response.text();
  const compact = text.slice(0, 5000);
  if (!text || !compact.includes('ID') || !compact.includes('Estado')) {
    throw new Error('La respuesta no parece ser el CSV esperado. Verificá el acceso privado al catálogo.');
  }
  return text;
}

function hashRows(rows) {
  return createHash('sha256')
    .update(JSON.stringify(rows))
    .digest('hex');
}

function buildArchiveState(rows, previousStockRows, previousState) {
  const now = new Date().toISOString();
  const currentById = new Map(rows.map(row => [propertyId(row), row]));
  const archiveById = new Map(
    (previousState?.rows || [])
      .map(row => [propertyId(row), publicDataRow(row)])
      .filter(([id]) => id)
  );

  for (const row of rows) {
    const id = propertyId(row);
    if (isPublicProperty(row)) {
      archiveById.delete(id);
      continue;
    }

    const previous = archiveById.get(id);
    archiveById.set(id, {
      ...publicDataRow(row),
      _archivedAt: previous?._archivedAt || now,
      _archiveReason: statusLabel(row) || 'Fuera de publicación'
    });
  }

  for (const previousRow of previousStockRows || []) {
    const id = propertyId(previousRow);
    if (!id || currentById.has(id) || archiveById.has(id)) continue;

    archiveById.set(id, {
      ...publicDataRow(previousRow),
      Estado: isPublicProperty(previousRow)
        ? 'Pausada'
        : (rowValue(previousRow, 'Estado') || 'Pausada'),
      _archivedAt: now,
      _archiveReason: 'Retirada del catálogo'
    });
  }

  const archiveRows = [...archiveById.values()]
    .sort((a, b) => propertyId(a).localeCompare(propertyId(b), 'es', { numeric: true }));
  const contentHash = hashRows(archiveRows);
  const unchanged = previousState?.contentHash === contentHash;

  return {
    schemaVersion: 1,
    updatedAt: unchanged && previousState?.updatedAt ? previousState.updatedAt : now,
    rowCount: archiveRows.length,
    contentHash,
    rows: archiveRows
  };
}

function rowsForImageSync(rows, archiveRows) {
  const byId = new Map(archiveRows.map(row => [propertyId(row), row]));
  for (const row of rows) byId.set(propertyId(row), row);
  return [...byId.values()];
}

async function main() {
  const csvText = await loadCsvText();
  const rows = validateRows(parseCSV(csvText));
  const storedRows = rows.map(publicDataRow);
  const contentHash = hashRows(storedRows);
  const existing = await readJson(stockPath, null);
  const previousArchive = await readJson(archivedPropertiesPath, {
    schemaVersion: 1,
    rows: []
  });
  const archiveState = buildArchiveState(
    rows,
    Array.isArray(existing?.rows) ? existing.rows : [],
    previousArchive
  );
  const sameStock = Boolean(
    existing &&
    existing.contentHash === contentHash &&
    Array.isArray(existing.rows) &&
    existing.rows.length === rows.length
  );
  const generatedAt = sameStock && existing.generatedAt
    ? existing.generatedAt
    : new Date().toISOString();

  if (!sameStock) {
    await writeJsonIfChanged(stockPath, {
      schemaVersion: 1,
      generatedAt,
      source: 'Google Sheets / Propiedades (acceso privado mediante Apps Script)',
      spreadsheetId: '1Q58K5bHQQWj4rjAZlN9cNZ9LgbY7oj_If36COOmDnsI',
      sheetGid: '779453685',
      rowCount: rows.length,
      contentHash,
      rows: storedRows
    });
  }

  await writeJsonIfChanged(archivedPropertiesPath, archiveState);
  const imageReport = await syncImages(rowsForImageSync(rows, archiveState.rows));
  const generation = await generatePropertyPages(rows, archiveState.rows);
  const publicRows = generation.publicRows;
  await updateCatalogPages(rows);
  const metaReport = await generateMetaCatalog(rows);
  await writeTextIfChanged(sitemapPath, sitemapXml(publicRows, generatedAt));
  await writeRobots();

  console.log(sameStock
    ? 'Catálogo sin cambios: ' + rows.length + ' filas válidas.'
    : 'Catálogo actualizado: ' + rows.length + ' filas válidas.'
  );
  console.log('Propiedades públicas generadas: ' + publicRows.length + '.');
  console.log('Propiedades no index conservadas: ' + archiveState.rowCount + '.');
  console.log(
    'Meta catálogo: ' + metaReport.items + ' propiedades · ' +
    metaReport.skippedWithoutPrice + ' sin precio · ' +
    metaReport.skippedWithoutImage + ' sin imagen · ' +
    metaReport.skippedWithoutLocation + ' sin ubicación aproximada completa.'
  );
  console.log(
    'Imágenes: ' + imageReport.downloaded + ' nuevas/actualizadas · ' +
    imageReport.unchanged + ' sin cambios · ' +
    imageReport.deleted + ' eliminadas.'
  );

  if (imageReport.foldersOnly) {
    console.warn(
      'Aviso: ' + imageReport.foldersOnly +
      ' propiedad(es) tienen solamente una carpeta de Drive. ' +
      'Agregá Imagen principal y enlaces individuales en Foto 1, Foto 2... hasta Foto 12.'
    );
  }

  if (imageReport.errors.length) {
    console.warn('Advertencias de imágenes (' + imageReport.errors.length + '):');
    imageReport.errors.forEach(message => console.warn('- ' + message));
  }

  console.log('Manifest de imágenes: ' + (clean(currentImageManifest._version) || 'empty') + '.');
  console.log('Hash del catálogo: ' + contentHash.slice(0, 12));
}

export { publicDataRow, isPublicProperty, statusLabel, propertyPageHtml, propertyCard, propertyCardsMarkup, propertySchema, metaAvailability, buildArchiveState, publicRowsSorted, sitemapXml, metaCatalogEventData, metaPixelHeadMarkup, syncPropertyImages };

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error('ERROR: ' + error.message);
    process.exitCode = 1;
  });
}
