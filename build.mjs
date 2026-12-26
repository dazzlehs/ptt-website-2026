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

// The pack-size shelf shows every size at one scale. The cup and bottles are renders
// (bottle outlines traced from photos, artwork from the print files), PACK_SCALE pixels
// per cm; the 18.9 l bottle in the templates is a photo.
// A size without its own picture borrows the nearest one, scaled to its volume.
const PACK_SCALE = 20;
const PACKS = { 220: [138, 198], 350: [126, 315], 600: [128, 490], 1500: [177, 670] }; // ml: [width, height]
for (const s of data.products?.sizes || []) {
  const ml = parseFloat(String(s.volume).replace(/,/g, '')) * (/^l/i.test(s.unit) ? 1000 : 1);
  const near = Object.keys(PACKS).reduce((a, b) => (Math.abs(Math.log(b / ml)) < Math.abs(Math.log(a / ml)) ? b : a));
  const [w, h] = PACKS[near];
  Object.assign(s, { art: near, w, h, cm: +((h / PACK_SCALE) * Math.cbrt(ml / near)).toFixed(1) });
}
(data.process?.items || []).forEach((s, i) => { s.n = i + 1; });

const escapeHTML = (v) =>
  String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Every page is built in one language; a translatable value is { th, en, zh, ja }.
// All four must be filled in even though a page shows only one.
function pick(value, lang, label) {
  for (const l of LANGS) if (value?.[l] === undefined) throw new Error(`build: ${label} is missing "${l}"`);
  return value[lang];
}

// {{#each products.sizes}} ... {{/each}} repeats its body once per list item.
// Inside the body: {{it.field}} is an escaped plain value, {{t.field}} is a
// translatable { th, en, zh, ja } object, and {{@n}} is the 1-based position
// zero-padded to two digits. {{#unless field}}...{{/unless}} drops its body when
// the item's (optional) field is true.
function renderEach(listPath, body, lang) {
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
          return pick(item[f], lang, `${listPath}[${i}].${f}`);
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
// to css/style.css or js/*.js is a new URL that has to be downloaded.
const assetVersion = (p) => crypto.createHash('sha1').update(read(p)).digest('hex').slice(0, 10);
const ASSET_VERSIONS = Object.fromEntries(['css/style.css', 'js/main.js', 'js/counter.js'].map((p) => [p, assetVersion(p)]));
const versionAssets = (html) =>
  html.replace(/((?:href|src)="\/?)(css\/style\.css|js\/(?:main|counter)\.js)"/g, (_, pre, p) => `${pre}${p}?v=${ASSET_VERSIONS[p]}"`);

// Tokens: {{t:key}} is the text in the page's language (may hold HTML), {{x:key}}
// the same escaped for attributes and <option>s, {{th:key}} always the escaped Thai
// (form values, so the emailed form reads the same in any language).
// {{#th}}...{{/th}} is kept on Thai pages only, {{>name}} pulls in
// src/partials/name.html, and {{page.oem.link}} is a field from content/pages.json.
function render(template, label, lang = 'th') {
  const text = (key) => pick(content[key], lang, key);
  let src = template;
  while (/\{\{>[\w-]+\}\}/.test(src)) {
    src = src.replace(/\{\{>([\w-]+)\}\}/g, (_, name) => read(`src/partials/${name}.html`).trimEnd());
  }
  const out = versionAssets(src)
    .replace(/\{\{#th\}\}([\s\S]*?)\{\{\/th\}\}/g, (_, inner) => (lang === 'th' ? inner : ''))
    .replace(/\{\{page\.([\w-]+)\.(\w+)\}\}/g, (token, p, f) => escapeHTML(data.pages[p]?.[f] ?? token))
    .replace(/\{\{th:([\w.]+)\}\}/g, (_, key) => escapeHTML(pick(content[key], 'th', key)))
    .replace(/\{\{x:([\w.]+)\}\}/g, (_, key) => escapeHTML(text(key)))
    .replace(/\{\{#each ([\w.]+)\}\}([\s\S]*?)\{\{\/each\}\}/g, (_, listPath, body) => renderEach(listPath, body, lang))
    .replace(/\{\{t:([\w.]+)\}\}/g, (_, key) => text(key));
  const unresolved = out.match(/\{\{[^}]*\}\}/g);
  if (unresolved) throw new Error(`build: ${label}: unresolved tokens: ${[...new Set(unresolved)].join(', ')}`);
  return out;
}

const jsonLD = (obj) => JSON.stringify(obj, null, 2).replace(/</g, '\\u003c');
const faqJSONLD = (items) => ({
  '@type': 'FAQPage',
  mainEntity: items.map((x) => ({
    '@type': 'Question',
    name: x.q,
    acceptedAnswer: { '@type': 'Answer', text: x.a },
  })),
});

// Home page: one URL per language (/ is Thai, then /en/, /zh/, /ja/), linked to
// each other with hreflang so Google can show each reader their own.
const LANG_INFO = {
  th: { path: '/', name: 'ไทย', label: 'ไทย', locale: 'th_TH' },
  en: { path: '/en/', name: 'English', label: 'EN', locale: 'en_US' },
  zh: { path: '/zh/', name: '中文', label: '中文', locale: 'zh_CN' },
  ja: { path: '/ja/', name: '日本語', label: '日本語', locale: 'ja_JP' },
};
const homeURL = (lang) => SITE_URL + LANG_INFO[lang].path;
function renderHome(lang) {
  const info = LANG_INFO[lang];
  const seo = (f) => escapeHTML(pick(data.seo[f], lang, `seo.${f}`));
  const meta = {
    lang,
    title: seo('title'),
    description: seo('description'),
    og_title: seo('og_title'),
    og_description: seo('og_description'),
    url: homeURL(lang),
    lang_label: info.label,
    alternates: [...LANGS.map((l) => [l, l]), ['x-default', 'th']]
      .map(([code, l]) => `<link rel="alternate" hreflang="${code}" href="${homeURL(l)}">`)
      .join('\n'),
    locales: [
      `<meta property="og:locale" content="${info.locale}">`,
      ...LANGS.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${LANG_INFO[l].locale}">`),
    ].join('\n'),
    lang_links: LANGS.map(
      (l) => `<a href="${LANG_INFO[l].path}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="true"' : ''}>${LANG_INFO[l].name}</a>`
    ).join('\n            '),
  };
  const faq = (data.faq?.items || []).map((x) => ({ q: x.q[lang], a: x.a[lang] }));
  const page = read('src/index.html')
    .replace('{{faq.jsonld}}', () => jsonLD({ '@context': 'https://schema.org', ...faqJSONLD(faq) }))
    .replace(/\{\{meta\.(\w+)\}\}/g, (token, f) => meta[f] ?? token);
  return render(page, `src/index.html (${lang})`, lang);
}

// Thai sub-pages share src/page.html: one per service area in content/areas.json
// (/area/<slug>/, each targeting "น้ำดื่ม<area>") and one per product in
// content/pages.json (/oem/, /gallon/). The part that differs is
// src/partials/{area,oem,gallon}-body.html.
const areas = data.areas?.items || [];
const areaPath = (a) => `/area/${a.slug}/`;
const products = Object.entries(data.pages).map(([slug, p]) => ({ slug, path: `/${slug}/`, ...p }));
const AREA_POINTS = data.pages.gallon.points;
const chips = (list) => list.map(([href, name]) => `<li><a href="${href}">${escapeHTML(name)}</a></li>`).join('');
const productChips = (self) => chips(products.filter((p) => p !== self).map((p) => [p.path, p.name]));
const areaChips = (self) => chips(areas.filter((a) => a !== self).map((a) => [areaPath(a), a.name.th]));

// `p` holds the page's own words; `x` what depends on the kind of page.
function renderPage(p, x) {
  for (const f of ['title', 'description', 'h1', 'lead']) {
    if (!p[f]) throw new Error(`build: ${x.label} is missing "${f}"`);
  }
  const url = SITE_URL + x.path;
  const faq = p.faq || [];
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: p.title,
        description: p.description,
        inLanguage: 'th',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        about: { '@id': `${SITE_URL}/#business` },
      },
      {
        '@type': 'Service',
        name: p.h1,
        serviceType: x.service,
        provider: { '@id': `${SITE_URL}/#business` },
        areaServed: x.served.map((name) => ({ '@type': 'Place', name })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'หน้าแรก', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: x.name, item: url },
        ],
      },
      ...(faq.length ? [faqJSONLD(faq)] : []),
    ],
  };
  const fields = {
    title: escapeHTML(p.title),
    description: escapeHTML(p.description),
    h1: escapeHTML(p.h1),
    lead: escapeHTML(p.lead),
    url,
    jsonld: jsonLD(ld),
    crumbs: x.crumbs,
    quote: x.quote,
    paragraphs: (p.paragraphs || []).map((t) => `<p>${escapeHTML(t)}</p>`).join('\n        '),
    body: read(`src/partials/${x.body}.html`).trimEnd(),
    // basename, because the CMS may store the file as "assets/<name>"
    photo: p.photo
      ? `<img class="page-photo page-photo-wide cut-lg" src="/assets/${escapeHTML(path.basename(p.photo))}" width="1400" height="1050" alt="${escapeHTML(p.photo_alt || '')}">`
      : '',
    nearby: (p.nearby || []).map((n) => `<li>${escapeHTML(n)}</li>`).join(''),
    points_title: escapeHTML(x.points_title),
    points: x.points.map((t) => `<li>${escapeHTML(t)}</li>`).join(''),
    faq: faq
      .map((f) => `<details class="faq-item"><summary>${escapeHTML(f.q)}</summary><p>${escapeHTML(f.a)}</p></details>`)
      .join(''),
    products: productChips(p),
    others_title: x.others_title,
    others: areaChips(p),
  };
  // Two passes, because the body itself holds {{a.*}} tokens. Anything left over
  // is caught by render()'s unresolved-token check.
  const fill = (html) => html.replace(/\{\{a\.(\w+)\}\}/g, (token, f) => fields[f] ?? token);
  return render(fill(fill(read('src/page.html'))), x.label);
}
const renderAreaPage = (a, i) => {
  const label = `areas.items[${i}]`;
  if (!/^[a-z0-9-]+$/.test(a.slug || '')) throw new Error(`build: ${label}.slug must be lowercase a-z, 0-9 or "-"`);
  return renderPage(a, {
    label,
    path: areaPath(a),
    name: a.place.th,
    crumbs: `<a href="/#areas">พื้นที่ให้บริการ</a> › <span>${escapeHTML(a.place.th)}</span>`,
    service: 'จัดส่งน้ำดื่ม',
    served: [a.place.th, ...(a.nearby || [])],
    body: 'area-body',
    quote: '/#quote',
    points_title: data.pages.gallon.points_title,
    points: AREA_POINTS,
    others_title: 'พื้นที่ให้บริการอื่น',
  });
};
const renderProductPage = (p) =>
  renderPage(p, {
    label: `pages.${p.slug}`,
    path: p.path,
    name: p.name,
    crumbs: `<span>${escapeHTML(p.name)}</span>`,
    service: p.service,
    served: ['ฉะเชิงเทรา', 'ชลบุรี', 'สมุทรปราการ'],
    body: `${p.slug}-body`,
    // js/main.js picks the matching product in the quote form
    quote: p.slug === 'oem' ? '/?product=oem#quote' : '/#quote',
    points_title: p.points_title,
    points: p.points,
    others_title: 'พื้นที่ให้บริการ',
  });

// URLs of the old site that Google still has. Permanent redirects, written for
// both hosts: .htaccess for Plesk/Apache and _redirects for Cloudflare.
const REDIRECTS = [
  ['/about-us', '/#about'],
  ['/contact-us', '/#contact'],
];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
const pages = [
  ...LANGS.map((l) => ({ path: LANG_INFO[l].path, priority: l === 'th' ? '1.0' : '0.7', html: renderHome(l) })),
  ...products.map((p) => ({ path: p.path, priority: '0.9', html: renderProductPage(p) })),
  ...areas.map((a, i) => ({ path: areaPath(a), priority: '0.8', html: renderAreaPage(a, i) })),
];
for (const p of pages) {
  fs.mkdirSync(path.join(DIST, p.path), { recursive: true });
  fs.writeFileSync(path.join(DIST, p.path, 'index.html'), p.html);
}
for (const dir of ['assets', 'css', 'js', 'admin']) {
  if (fs.existsSync(path.join(ROOT, dir))) {
    fs.cpSync(path.join(ROOT, dir), path.join(DIST, dir), { recursive: true });
  }
}
// Browsers and Google ask for /favicon.ico at the site root regardless of <link rel=icon>.
fs.copyFileSync(path.join(ROOT, 'assets/favicon.ico'), path.join(DIST, 'favicon.ico'));
// Visitor counter; runs on Plesk only (see the file).
fs.copyFileSync(path.join(ROOT, 'src/counter.php'), path.join(DIST, 'counter.php'));
// robots.txt — let every crawler in and point them at the sitemap.
fs.writeFileSync(
  path.join(DIST, 'robots.txt'),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
);

// sitemap.xml — every page built above. lastmod tracks the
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
    pages.map((p) => sitemapEntry(SITE_URL + p.path, p.priority)).join('') +
    `</urlset>\n`
);

// Cloudflare reads _redirects; .assetsignore keeps it from serving the Apache and PHP files.
fs.writeFileSync(
  path.join(DIST, '_redirects'),
  REDIRECTS.map(([from, to]) => `${from} ${to} 301\n${from}/ ${to} 301\n`).join('')
);
fs.writeFileSync(path.join(DIST, '.assetsignore'), '.htaccess\ncounter.php\n');
// Plesk/Apache. Unknown paths get the home page's content with a 404 status, the
// closest match to wrangler.jsonc's not_found_handling (keeps Google Ads Final URLs
// with stray paths usable). HTML is revalidated so a new deploy shows immediately.
fs.writeFileSync(
  path.join(DIST, '.htaccess'),
  `DirectoryIndex index.html
ErrorDocument 404 /index.html
${REDIRECTS.map(([from, to]) => `RedirectMatch 301 ^${from}/?$ ${SITE_URL}${to}`).join('\n')}
<IfModule mod_headers.c>
  <FilesMatch "\\.html$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
`
);

// Serve the CMS from our own origin instead of a CDN. Pinned in package.json.
const cms = path.join(ROOT, 'node_modules/@sveltia/cms/dist/sveltia-cms.js');
if (fs.existsSync(cms)) {
  fs.mkdirSync(path.join(DIST, 'admin'), { recursive: true });
  fs.copyFileSync(cms, path.join(DIST, 'admin/sveltia-cms.js'));
} else {
  console.warn('build: @sveltia/cms not installed - /admin will not load. Run `npm install`.');
}

console.log(`built ${pages.length} pages (${Object.keys(content).length} strings): ${pages.map((p) => p.path).join(' ')}`);
