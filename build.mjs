#!/usr/bin/env node
// Renders the site from src/index.html (layout) + content/*.json (words) into dist/.
// The renderer itself has no dependencies; npm is only used to pin the CMS bundle
// that gets copied into dist/admin and the wrangler version Cloudflare deploys with.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const LANGS = ['th', 'en', 'zh', 'ja'];
const DIST = path.join(ROOT, 'dist');
// Canonical production origin. Used for robots.txt, sitemap.xml and the
// canonical/og URLs in the page. No trailing slash. Change here if the domain moves.
const SITE_URL = 'https://www.pettubtim.com';

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const readJSON = (p) => JSON.parse(read(p));

// content/<section>.json holds that section's editable data. Two-digit keys are
// single translatable strings ({ th, en, zh, ja }); any other key is a list the
// template repeats over with {{#each}}.
const data = {};
const content = {};
for (const f of fs.readdirSync(path.join(ROOT, 'content')).filter((f) => f.endsWith('.json'))) {
  const section = f.replace(/\.json$/, '');
  const obj = readJSON(`content/${f}`);
  data[section] = obj;
  for (const [slot, value] of Object.entries(obj)) {
    if (/^\d\d$/.test(slot)) content[`${section}.${slot}`] = value;
  }
}

// Small PET bottles (300-1000 ml), drawn from their real proportions: `cm` tall and
// `dia` cm across. To match a different bottle, change the two reference sizes here.
const BOTTLE_350 = { cm: 16.5, dia: 6.2 };
const BOTTLE_600 = { cm: 21, dia: 6.8 };
function smallBottle(ml) {
  const mix = (a, b, t) => a + (b - a) * t;
  const n = (v) => +v.toFixed(2);
  const t = (ml - 350) / 250;
  const cm = mix(BOTTLE_350.cm, BOTTLE_600.cm, t);
  const H = n((cm * 44) / mix(BOTTLE_350.dia, BOTTLE_600.dia, t));   // the body is 44 units wide
  const top = n(H * 0.33);                       // where the shoulder meets the body
  const labelY = n(top + H * 0.11);
  const labelH = n(H * 0.35);
  const end = n(labelY + labelH);
  return {
    cm: n(cm), box: `5 0 50 ${H + 1}`, labelY, labelH,
    glass: `M23 14h14v5c0 7 15 9 15 ${n(top - 19)}V${n(H - 12)}c0 7-5 12-12 12H20c-7 0-12-5-12-12V${top}c0-${n(top - 28)} 15-${n(top - 26)} 15-${n(top - 19)}z`,
    grooves: [top + H * 0.035, top + H * 0.075, end + H * 0.05, end + H * 0.1].map((y) => `M9 ${n(y)}h42`).join(''),
    shine: `M14 ${n(top + 5)}V${n(H - 12)}`,
    bands: `M8.6 ${labelY}h42.8v2.4H8.6zM8.6 ${n(end - 2.4)}h42.8v2.4H8.6z`,
    // label artwork is laid out around (30, 101); this moves and scales it to fit
    fit: `translate(30 ${n(labelY + labelH / 2)}) scale(${n(labelH / 47)}) translate(-30 -101)`,
  };
}

// The pack-size shelf draws every size to one scale, so each gets a drawing and a
// height in cm: cups are squat, the big bottle grows with the cube root of its volume.
let bottleSymbols = '';
for (const s of data.products?.sizes || []) {
  const ml = parseFloat(String(s.volume).replace(/,/g, '')) * (/^l/i.test(s.unit) ? 1000 : 1);
  if (ml >= 300 && ml <= 1000) {
    const b = smallBottle(ml);
    Object.assign(s, { art: `bottle-${ml}`, box: b.box, cm: b.cm });
    bottleSymbols += `<symbol id="pack-bottle-${ml}" viewBox="${b.box}">` +
      '<rect x="21" y="0" width="18" height="12" rx="2.5" fill="url(#pk-cap)"/><rect x="20" y="11" width="20" height="3.5" rx="1.5" fill="#0B4FB3"/>' +
      `<path d="${b.glass}" fill="url(#pk-body)"/><path d="${b.grooves}" stroke="#4FA6DA" stroke-width="1" opacity=".55"/>` +
      `<rect x="8" y="${b.labelY}" width="44" height="${b.labelH}" fill="#fff"/><rect x="8" y="${b.labelY}" width="44" height="5" fill="#1AB1E7"/>` +
      `<g transform="${b.fit}"><path d="M25 90h10l4 5-9 10.500L21 95z" fill="#1AB1E7"/><rect x="18" y="112" width="24" height="3" fill="#06263F" opacity=".6"/></g></symbol>`;
    continue;
  }
  s.art = ml < 300 ? 'cup' : ml > 6000 ? 'gallon' : 'bottle';
  s.box = { cup: '0 0 70 85', bottle: '0 0 60 170', gallon: '0 0 270 490' }[s.art];
  s.cm = s.art === 'cup' ? 8.5 : s.art === 'gallon' ? 49 : +(2.45 * Math.cbrt(ml)).toFixed(1);
}
(data.process?.items || []).forEach((s, i) => { s.n = i + 1; });
for (const s of data.oem?.bottles || []) {
  Object.assign(s, smallBottle(parseFloat(s.volume)), { brand: data.oem['29'].th });
}

const escapeHTML = (v) =>
  String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// src/lang-attrs.json carries the presentational leftovers the words shouldn't
// know about: per-language attributes, non-default language order, and the exact
// whitespace that separated the original spans (it renders as a space, so it matters).
const meta = readJSON('src/lang-attrs.json');

function renderLangSpans(value, m = {}, label = '') {
  const order = m.order || LANGS;
  const seps = m.seps || [];
  return order
    .map((lang, i) => {
      if (value[lang] === undefined) throw new Error(`build: ${label} is missing "${lang}"`);
      const attrs = m.attrs?.[lang] ? ` ${m.attrs[lang]}` : '';
      return (i ? seps[i - 1] ?? '' : '') + `<span data-l="${lang}"${attrs}>${value[lang]}</span>`;
    })
    .join('');
}

function renderGroup(key) {
  const value = content[key];
  if (!value) throw new Error(`build: no content for {{t:${key}}}`);
  return renderLangSpans(value, meta[key] || {}, key);
}

// {{#each products.sizes}} ... {{/each}} repeats its body once per list item.
// Inside the body: {{it.field}} is an escaped plain value, {{t.field}} is a
// translatable { th, en, zh, ja } object, and {{@n}} is the 1-based position
// zero-padded to two digits. {{#unless field}}...{{/unless}} drops its body when
// the item's (optional) field is true.
function renderEach(listPath, body) {
  const [section, key] = listPath.split('.');
  const items = data[section]?.[key];
  if (!Array.isArray(items)) throw new Error(`build: {{#each ${listPath}}} is not a list`);
  return items
    .map((item, i) =>
      body
        .replace(/\{\{#unless ([\w-]+)\}\}([\s\S]*?)\{\{\/unless\}\}/g, (_, f, inner) => (item[f] ? '' : inner))
        .replace(/\{\{@n\}\}/g, String(i + 1).padStart(2, '0'))
        .replace(/\{\{t\.([\w-]+)\}\}/g, (_, f) => {
          if (!item[f]) throw new Error(`build: ${listPath}[${i}] is missing "${f}"`);
          return renderLangSpans(item[f], {}, `${listPath}[${i}].${f}`);
        })
        .replace(/\{\{it\.([\w-]+)\}\}/g, (_, f) => {
          if (item[f] === undefined) throw new Error(`build: ${listPath}[${i}] is missing "${f}"`);
          return escapeHTML(item[f]);
        })
    )
    .join('');
}

// HTML is served no-cache but CSS/JS are not, so a browser can pair fresh HTML
// with a stale stylesheet. Append a content hash to their URLs so every change
// to css/style.css or js/main.js is a new URL that has to be downloaded.
const assetVersion = (p) => crypto.createHash('sha1').update(read(p)).digest('hex').slice(0, 10);
const ASSET_VERSIONS = { 'css/style.css': assetVersion('css/style.css'), 'js/main.js': assetVersion('js/main.js') };
const versionAssets = (html) =>
  html.replace(/((?:href|src)="\/?)(css\/style\.css|js\/main\.js)"/g, (_, pre, p) => `${pre}${p}?v=${ASSET_VERSIONS[p]}"`);

// For text that lives in an attribute or an <option> (which can't hold the
// per-language <span>s): {{th:key}} is the escaped Thai text, and {{a:key}}
// emits data-i18n-<lang> attributes that js/main.js swaps in on language change.
function renderAttrs(key) {
  const value = content[key];
  if (!value) throw new Error(`build: no content for {{a:${key}}}`);
  return LANGS.map((lang) => {
    if (value[lang] === undefined) throw new Error(`build: ${key} is missing "${lang}"`);
    return `data-i18n-${lang}="${escapeHTML(value[lang])}"`;
  }).join(' ');
}
function renderThai(key) {
  const value = content[key];
  if (!value?.th) throw new Error(`build: no Thai content for {{th:${key}}}`);
  return escapeHTML(value.th);
}

function render(template, label) {
  const out = versionAssets(template)
    .replace('{{PACKS}}', () => read('src/packs.svg').replace('</defs>', () => `${bottleSymbols}</defs>`))
    .replace(/\{\{a:([\w.]+)\}\}/g, (_, key) => renderAttrs(key))
    .replace(/\{\{th:([\w.]+)\}\}/g, (_, key) => renderThai(key))
    .replace(/\{\{#each ([\w.]+)\}\}([\s\S]*?)\{\{\/each\}\}/g, (_, listPath, body) => renderEach(listPath, body))
    .replace(/\{\{t:([\w.]+)\}\}/g, (_, key) => renderGroup(key));
  const unresolved = out.match(/\{\{[^}]*\}\}/g);
  if (unresolved) throw new Error(`build: ${label}: unresolved tokens: ${[...new Set(unresolved)].join(', ')}`);
  return out;
}

// FAQPage structured data for the home page FAQ section, in Thai (the page's
// default language) so it matches the text Google indexes.
const faqJSONLD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: (data.faq?.items || []).map((x) => ({
    '@type': 'Question',
    name: x.q.th,
    acceptedAnswer: { '@type': 'Answer', text: x.a.th },
  })),
};
const html = render(
  read('src/index.html').replace('{{faq.jsonld}}', () => JSON.stringify(faqJSONLD, null, 2).replace(/</g, '\\u003c')),
  'src/index.html'
);

// Area landing pages: one Thai page per service area in content/areas.json,
// rendered from src/area.html to dist/area/<slug>/index.html. Each targets a
// local search phrase ("น้ำดื่ม<area>") with its own title, copy and FAQ.
const areas = data.areas?.items || [];
const areaURL = (a) => `${SITE_URL}/area/${a.slug}/`;
function renderAreaPage(a, i) {
  const label = `areas.items[${i}]`;
  for (const f of ['slug', 'title', 'description', 'h1', 'lead']) {
    if (!a[f]) throw new Error(`build: ${label} is missing "${f}"`);
  }
  if (!/^[a-z0-9-]+$/.test(a.slug)) throw new Error(`build: ${label}.slug must be lowercase a-z, 0-9 or "-"`);
  const faq = a.faq || [];
  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${areaURL(a)}#webpage`,
        url: areaURL(a),
        name: a.title,
        description: a.description,
        inLanguage: 'th',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        about: { '@id': `${SITE_URL}/#business` },
      },
      {
        '@type': 'Service',
        name: a.h1,
        serviceType: 'จัดส่งน้ำดื่ม',
        provider: { '@id': `${SITE_URL}/#business` },
        areaServed: [a.place.th, ...(a.nearby || [])].map((name) => ({ '@type': 'Place', name })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'หน้าแรก', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: a.place.th, item: areaURL(a) },
        ],
      },
      ...(faq.length
        ? [{
            '@type': 'FAQPage',
            mainEntity: faq.map((x) => ({
              '@type': 'Question',
              name: x.q,
              acceptedAnswer: { '@type': 'Answer', text: x.a },
            })),
          }]
        : []),
    ],
  };
  const fields = {
    ...a,
    place: a.place.th,
    url: areaURL(a),
    paragraphs: (a.paragraphs || []).map((p) => `<p>${escapeHTML(p)}</p>`).join('\n        '),
    nearby: (a.nearby || []).map((n) => `<li>${escapeHTML(n)}</li>`).join(''),
    faq: faq
      .map((x) => `<details class="faq-item"><summary>${escapeHTML(x.q)}</summary><p>${escapeHTML(x.a)}</p></details>`)
      .join(''),
    others: areas
      .filter((o) => o !== a)
      .map((o) => `<li><a href="/area/${o.slug}/">${escapeHTML(o.name.th)}</a></li>`)
      .join(''),
  };
  const raw = new Set(['paragraphs', 'nearby', 'faq', 'others']);
  // Substitute {{a.*}} first so the shared renderer's unresolved-token check
  // still catches typos. JSON-LD goes in as-is ("<" escaped so it can't close
  // the script tag).
  const page = read('src/area.html')
    .replace('{{a.jsonld}}', () => JSON.stringify(jsonld, null, 2).replace(/</g, '\\u003c'))
    .replace(/\{\{a\.([\w-]+)\}\}/g, (_, f) => {
      if (fields[f] === undefined) throw new Error(`build: ${label} is missing "${f}"`);
      return raw.has(f) ? fields[f] : escapeHTML(fields[f]);
    });
  return render(page, `area/${a.slug}`);
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(path.join(DIST, 'index.html'), html);
areas.forEach((a, i) => {
  const dir = path.join(DIST, 'area', a.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), renderAreaPage(a, i));
});
for (const dir of ['assets', 'css', 'js', 'admin']) {
  if (fs.existsSync(path.join(ROOT, dir))) {
    fs.cpSync(path.join(ROOT, dir), path.join(DIST, dir), { recursive: true });
  }
}
// Browsers and Google ask for /favicon.ico at the site root regardless of <link rel=icon>.
fs.copyFileSync(path.join(ROOT, 'assets/favicon.ico'), path.join(DIST, 'favicon.ico'));
// robots.txt — let every crawler in and point them at the sitemap.
fs.writeFileSync(
  path.join(DIST, 'robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
);

// sitemap.xml — the home page plus every area landing page. lastmod tracks the
// build date so re-deploys tell search engines the pages were refreshed.
const lastmod = new Date().toISOString().slice(0, 10);
const sitemapEntry = (loc, priority) =>
  `  <url>\n` +
  `    <loc>${loc}</loc>\n` +
  `    <lastmod>${lastmod}</lastmod>\n` +
  `    <changefreq>monthly</changefreq>\n` +
  `    <priority>${priority}</priority>\n` +
  `  </url>\n`;
fs.writeFileSync(
  path.join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    sitemapEntry(`${SITE_URL}/`, '1.0') +
    areas.map((a) => sitemapEntry(areaURL(a), '0.8')).join('') +
    `</urlset>\n`
);

// Serve the CMS from our own origin instead of a CDN. Pinned in package.json.
const cms = path.join(ROOT, 'node_modules/@sveltia/cms/dist/sveltia-cms.js');
if (fs.existsSync(cms)) {
  fs.mkdirSync(path.join(DIST, 'admin'), { recursive: true });
  fs.copyFileSync(cms, path.join(DIST, 'admin/sveltia-cms.js'));
} else {
  console.warn('build: @sveltia/cms not installed - /admin will not load. Run `npm install`.');
}

console.log(`built dist/index.html (${Object.keys(content).length} strings, ${html.length} bytes) + ${areas.length} area pages`);
