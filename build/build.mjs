// Builds the Grow Wings website from the canvas design files.
//
//   design/pages/*.dc.html  ->  site/*.html   (pre-rendered, then hydrated in the browser)
//   design/images/*         ->  site/assets/img/
//
// Run: npm run build

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as preact from 'preact';
import { renderToString } from 'preact-render-to-string';
import { parseHTML } from 'linkedom';
import { transformSync } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESIGN = path.join(ROOT, 'design', 'pages');
const IMAGES = path.join(ROOT, 'design', 'images');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'site');

const SITE_NAME = 'Grow Wings';
const SITE_URL = 'https://growwings.in';
// The CRM web app link (Apps Script, ends in /exec). When set, the contact form posts
// enquiries straight into the CRM and /crm redirects to it. Empty = form falls back to email.
const CRM_URL = process.env.CRM_URL || 'https://script.google.com/macros/s/AKfycbyNuXLNOWZWiT1It1TNTfUV4WzRaYU5DMAROBfN-xnBIxcG3-lMdievvSq_AUqAPQTP5w/exec';
const OG_IMAGE = { file: 'assets/og-image.png', width: 1200, height: 630, alt: 'Grow Wings: Grow. Lead. Change the game.' };

// Design artboard -> published file name. Order matches the canvas.
// `priority` is the sitemap hint (0-1) for how important a page is relative to the others.
const PAGES = {
  Main: {
    file: 'index.html', title: 'Corporate & Soft Skills Training Company in India | Grow Wings', priority: 1.0,
    description: 'Corporate training, leadership development, employee engagement and campus placement training. Discover practical, engaging learning programs with Grow Wings.',
  },
  Corporates: { file: 'corporates.html', title: 'Corporate training programs', priority: 0.9 },
  Campus: { file: 'campus.html', title: 'Campus programs', priority: 0.9 },
  YoungMinds: {
    file: 'skills-irl/spoken-english.html', title: 'English as a Skill | SkillsIRL', priority: 0.9,
    description: 'English as a Skill: a 12-week live online spoken English course for working professionals. Small batches by level, three Zoom sessions a week, ₹9,500 + GST. Join the waitlist.',
  },
  CaseStudies: { file: 'case-studies.html', title: 'Case studies', priority: 0.7 },
  Blog: {
    file: 'blog.html', title: 'Blog', priority: 0.6,
    // The page has no long intro paragraph, so the automatic description would fall back to the footer text.
    description: 'Notes on growing people: articles on speaking up at work, leadership mindsets, interview readiness and communication skills, from the Grow Wings team.',
  },
  About: { file: 'about.html', title: 'About us', priority: 0.7 },
  Contact: { file: 'contact.html', title: 'Contact', priority: 0.8 },
  Guides: { file: 'guides.html', title: 'Guides & prints', priority: 0.6 },

  // ---- Blog articles ----
  // One entry per post. Copy BlogSpeakingUp.dc.html to make a new one (see design/BLOG-TEMPLATE.md).
  // `article` turns on the article extras: og:type article, Article + Breadcrumb + FAQ structured data.
  BlogSpeakingUp: {
    file: 'blog/the-art-of-speaking-up.html',
    title: 'The art of speaking up: why most professionals stay silent',
    description: 'Why capable professionals stay quiet in meetings, what it costs them, and five small habits that help you find your voice at work.',
    priority: 0.6,
    article: { published: '2026-11-25', section: 'Communication', image: 'd091fd927b07e6747a87453adb7f012e' },
  },
  BlogManagerToLeader: {
    file: 'blog/manager-to-leader.html',
    title: 'From manager to leader: the one shift that changes everything',
    description: 'Most managers are promoted for being great at the work. The one shift that separates good managers from great leaders, and how to start making it.',
    priority: 0.6,
    article: { published: '2026-11-25', section: 'Leadership', image: '6e6dde74e8f3f46b0f777b17c3c85009' },
  },
  BlogPlacementReady: {
    file: 'blog/placement-ready.html',
    title: 'Placement ready: why your story matters as much as your marks',
    description: 'Your degree shows what you know; interviews also want your story. How students can prepare to speak with confidence before placement season.',
    priority: 0.6,
    article: { published: '2026-11-25', section: 'Campus', image: '4966d1c19c7f3a07f17ab9ceea91b355' },
  },
  BlogEmotionalIntelligence: {
    file: 'blog/emotional-intelligence-at-work.html',
    title: 'Emotional intelligence at work: the real superpower',
    description: 'What emotional intelligence really means at work, why it matters more as AI grows, and five everyday habits to build it.',
    priority: 0.6,
    article: { published: '2026-11-25', section: 'Mindset', image: '5faba6bb5e3137c18b093e588c024695' },
  },
  BlogCefrLevels: {
    file: 'blog/cefr-levels.html',
    title: 'From A1 to C2: how to climb every CEFR level in English',
    description: 'A level-by-level guide to moving up the CEFR scale in English: what changes from A1 to C2, what to practise, and how to check your level free with EF SET.',
    priority: 0.6,
    article: { published: '2026-11-26', section: 'Communication', image: '0f972a7e8e3c92106dc970793209b15d' },
  },
  BlogFtmTrainingPartner: {
    file: 'blog/first-time-manager-training-partner.html',
    title: 'How to choose a first-time manager training partner in India',
    description: 'What to look for in a first-time manager training partner in India: 8 criteria, questions to ask, what drives cost, and how First Chair works.',
    priority: 0.6,
    article: { published: '2026-12-11', section: 'Leadership', image: 'c1fe243d2be17866ec90fdce2306f8a2' },
  },
  BlogFutureOfJobs: {
    file: 'blog/wef-future-of-jobs-report-2027.html',
    title: 'WEF Future of Jobs Report 2027: what it means for India’s workforce',
    description: 'The WEF Future of Jobs Report 2027 in plain words: headline numbers, the top 10 skills, what it says about India, and what HR teams and students can do.',
    priority: 0.6,
    article: { published: '2026-12-30', author: 'Sharanya Ojha', section: 'Mindset', image: '03201a82ecc010837ac14b3a519aeb76' },
  },
  BlogManagerVsLeader: {
    file: 'blog/manager-vs-leader.html',
    title: 'Manager vs leader: what actually changes when you get promoted',
    description: 'The difference between a manager and a leader in plain words: what changes when you are promoted, which skills to build first, and why you need both.',
    priority: 0.6,
    article: { published: '2027-01-02', author: 'Sharanya Ojha', section: 'Leadership', image: '43a8f07543b692e6e70be3d528b26147' },
  },
  BlogCommsNewManagers: {
    file: 'blog/communication-skills-for-new-managers.html',
    title: 'Communication skills every new manager needs',
    description: 'How new managers can introduce themselves, run one-to-ones and give feedback that helps, plus what communication skills training for managers should include.',
    priority: 0.6,
    article: { published: '2027-01-02', author: 'Sharanya Ojha', section: 'Leadership', image: '700921d0c52815d8c5751e63a6a87c63' },
  },
};

// Clean URLs (no .html): Vercel serves /corporates from corporates.html (cleanUrls in vercel.json).
const pagePath = (file) => (file === 'index.html' ? '/' : `/${file.replace(/\.html$/, '')}`);
const pageUrl = (file) => (file === 'index.html' ? `${SITE_URL}/` : `${SITE_URL}${pagePath(file)}`);

// Structured data for search engines (home page): who Grow Wings is and how to reach them.
const ORG_JSONLD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'EducationalOrganization',
      '@id': `${SITE_URL}/#org`,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/assets/img/ebc6bd594dc2b99c923776fd8ef47649.png`,
      image: `${SITE_URL}/${OG_IMAGE.file}`,
      slogan: 'Grow. Lead. Change the game.',
      description: 'Life skills workshops for corporate teams, college campuses and individuals: building the mind, heart and voice.',
      email: 'hello@growwings.in',
      telephone: '+91-74004-54654',
      address: { '@type': 'PostalAddress', addressLocality: 'Mumbai', addressRegion: 'Maharashtra', addressCountry: 'IN' },
      areaServed: { '@type': 'Country', name: 'India' },
      sameAs: ['https://www.linkedin.com/company/growwingslearning/', 'https://www.instagram.com/skills_irl/'],
    },
    { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: SITE_NAME, publisher: { '@id': `${SITE_URL}/#org` }, inLanguage: 'en-IN' },
  ],
};
const LOADER = 'Loader';

// Minified copies of the CSS and JS we ship (smaller pages, faster loads). The source files stay readable.
const minJs = (code) => transformSync(code, { loader: 'js', minify: true, target: 'es2017' }).code.trim();
const minCss = (code) => transformSync(code, { loader: 'css', minify: true }).code.trim();

// ---------------------------------------------------------------- helpers

const images = Object.fromEntries(
  fs.readdirSync(IMAGES).map((f) => [path.parse(f).name, f]),
);

function rewrite(text) {
  return text
    .replace(/\/_blob\/([a-f0-9]{32})/g, (m, id) => {
      if (!images[id]) throw new Error(`Missing image for blob ${id}`);
      return `/assets/img/${images[id]}`;
    })
    .replace(/\b([A-Za-z]+)\.dc\.html/g, (m, name) => {
      if (!PAGES[name]) throw new Error(`Link to unknown page ${m}`);
      return pagePath(PAGES[name].file);
    });
}

function decodeAttr(s) {
  return s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function escAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function parseDc(name) {
  const raw = rewrite(fs.readFileSync(path.join(DESIGN, `${name}.dc.html`), 'utf8'));
  const helmet = (/<helmet>([\s\S]*?)<\/helmet>/.exec(raw) || [, ''])[1];
  const xdc = /<x-dc>([\s\S]*?)<\/x-dc>/.exec(raw);
  if (!xdc) throw new Error(`${name}: no <x-dc> block`);
  const template = xdc[1].replace(/<helmet>[\s\S]*?<\/helmet>/, '').trim();
  const script = /<script\b([^>]*\bdata-dc-script\b[^>]*)>([\s\S]*?)<\/script>/.exec(raw);
  let defaults = {};
  if (script) {
    const dp = /data-props='([^']*)'/.exec(script[1]);
    if (dp) {
      const spec = JSON.parse(decodeAttr(dp[1]));
      for (const [k, v] of Object.entries(spec)) {
        if (k[0] !== '$' && v && 'default' in v) defaults[k] = v.default;
      }
    }
  }
  const links = [...helmet.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]);
  const styles = [...helmet.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1].trim());
  const imports = [...new Set([...template.matchAll(/<dc-import\s+name="([^"]+)"/g)].map((m) => m[1]))];
  return { name, template, logic: script ? script[2].trim() : '', defaults, links, styles, imports };
}

// ---------------------------------------------------------------- runtime (Node side)

globalThis.preact = preact;
const runtimeSrc = fs.readFileSync(path.join(SRC, 'dc-runtime.js'), 'utf8');
vm.runInThisContext(runtimeSrc, { filename: 'dc-runtime.js' });
const DC = globalThis.DC;

const parsed = {};
function load(name) {
  if (parsed[name]) return parsed[name];
  const dc = parseDc(name);
  parsed[name] = dc;
  dc.imports.forEach(load);
  const { document } = parseHTML(`<!doctype html><html><head></head><body>${dc.template}</body></html>`);
  DC.define(name, document.body, dc.logic);
  return dc;
}

function closure(name, seen = new Set()) {
  if (seen.has(name)) return seen;
  seen.add(name);
  parsed[name].imports.forEach((n) => closure(n, seen));
  return seen;
}

function describe(html) {
  for (const m of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)) {
    const text = m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ').trim();
    if (text.length >= 60) return text.length > 160 ? `${text.slice(0, 157).replace(/\s+\S*$/, '')}…` : text;
  }
  return `${SITE_NAME}: life skills training for teams, campuses and individuals.`;
}

// ---------------------------------------------------------------- articles

function decodeText(s) {
  return s.replace(/<[^>]+>/g, '').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

// FAQ pairs come from the rendered page: elements marked data-faq="q" and data-faq="a", in order.
function faqsFrom(html) {
  const qs = [...html.matchAll(/<[a-z]+\b[^>]*data-faq="q"[^>]*>([\s\S]*?)<\/[a-z]+>/g)].map((m) => decodeText(m[1]));
  const as = [...html.matchAll(/<[a-z]+\b[^>]*data-faq="a"[^>]*>([\s\S]*?)<\/[a-z]+>/g)].map((m) => decodeText(m[1]));
  return qs.map((q, i) => ({ q, a: as[i] })).filter((f) => f.q && f.a);
}

function articleJsonLd(page, title, description, url, html) {
  const a = page.article;
  const image = a.image && images[a.image] ? `${SITE_URL}/assets/img/${images[a.image]}` : `${SITE_URL}/${OG_IMAGE.file}`;
  const graph = [
    {
      '@type': 'BlogPosting',
      '@id': `${url}#article`,
      headline: page.title,
      description,
      image,
      datePublished: a.published,
      dateModified: a.modified || a.published,
      articleSection: a.section,
      inLanguage: 'en-IN',
      mainEntityOfPage: url,
      author: a.author ? { '@type': 'Person', name: a.author, worksFor: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/` } } : { '@type': 'Organization', name: `The ${SITE_NAME} team`, url: `${SITE_URL}/` },
      publisher: { '@type': 'Organization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: `${SITE_URL}/assets/img/ebc6bd594dc2b99c923776fd8ef47649.png` } },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/blog` },
        { '@type': 'ListItem', position: 3, name: page.title, item: url },
      ],
    },
  ];
  const faqs = faqsFrom(html);
  if (faqs.length) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

// ---------------------------------------------------------------- loader

const loader = parseDc(LOADER);
const loaderCss = loader.styles
  .map((css) => {
    const i = css.indexOf('/* ---- Grow Wings loader ---- */');
    return i >= 0 ? css.slice(i) : '';
  })
  .join('\n');

const MOBILE_CSS = fs.readFileSync(path.join(SRC, 'mobile.css'), 'utf8');

const LOADER_CHROME = `
#gw-loader{position:fixed;inset:0;z-index:1000;transition:opacity .55s ease,visibility .55s ease}
html.gw-loaded #gw-loader{opacity:0;visibility:hidden;pointer-events:none}
html.gw-seen #gw-loader{display:none}
html:not(.gw-loaded):not(.gw-seen){overflow:hidden}`;

const HEAD_SCRIPT = `try{if(sessionStorage.getItem('gw-seen')){document.documentElement.classList.add('gw-seen')}else{sessionStorage.setItem('gw-seen','1')}}catch(e){}`;

const BOOT_SCRIPT = `
document.addEventListener('submit',function(e){e.preventDefault()});
document.addEventListener('click',function(e){var f=e.target.closest&&e.target.closest('.gw-flip');if(!f||e.target.closest('a,button'))return;f.classList.toggle('gw-flipped')});
document.addEventListener('keydown',function(e){if(e.key!=='Enter'&&e.key!==' ')return;var f=document.activeElement;if(f&&f.classList&&f.classList.contains('gw-flip')){e.preventDefault();f.classList.toggle('gw-flipped')}});
try{DC.boot()}catch(e){console.error(e)}
(function(){var d=document.documentElement,t0=Date.now();
function done(){setTimeout(function(){d.classList.add('gw-loaded')},Math.max(0,1100-(Date.now()-t0)))}
if(d.classList.contains('gw-seen')){d.classList.add('gw-loaded');return}
if(document.readyState==='complete')done();else{window.addEventListener('load',done);setTimeout(done,3500)}})();`;

// ---------------------------------------------------------------- build

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'assets', 'img'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'assets', 'js'), { recursive: true });

for (const f of Object.values(images)) {
  fs.copyFileSync(path.join(IMAGES, f), path.join(OUT, 'assets', 'img', f));
}
fs.copyFileSync(path.join(ROOT, 'node_modules', 'preact', 'dist', 'preact.min.js'), path.join(OUT, 'assets', 'js', 'preact.min.js'));
for (const js of ['dc-runtime.js', 'eas.js']) {
  fs.writeFileSync(path.join(OUT, 'assets', 'js', js), minJs(fs.readFileSync(path.join(SRC, js), 'utf8')));
}
fs.copyFileSync(path.join(SRC, 'og-image.png'), path.join(OUT, OG_IMAGE.file));
// Downloadable PDFs (brochures, guides) and their cover images, served at /downloads/
fs.cpSync(path.join(ROOT, 'downloads'), path.join(OUT, 'downloads'), { recursive: true });

const favicon = '/assets/img/ebc6bd594dc2b99c923776fd8ef47649.png';

for (const [name, page] of Object.entries(PAGES)) {
  const dc = load(name);
  const parts = [...closure(name)];

  const links = [...new Set(parts.flatMap((n) => parsed[n].links))];
  const styles = [...new Set(parts.flatMap((n) => parsed[n].styles))];

  const Root = DC.get(name);
  const html = renderToString(preact.h(Root, dc.defaults));

  const title = name === 'Main' ? page.title : `${page.title} | ${SITE_NAME}`;
  const description = page.description || describe(html);
  const url = pageUrl(page.file);
  const ogImage = `${SITE_URL}/${OG_IMAGE.file}`;
  const ld = name === 'Main' ? ORG_JSONLD : page.article ? articleJsonLd(page, title, description, url, html) : null;
  const jsonLd = ld ? `\n<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : '';
  const ogType = page.article ? 'article' : 'website';
  const articleMeta = page.article
    ? `\n<meta property="article:published_time" content="${page.article.published}">\n<meta property="article:section" content="${escAttr(page.article.section)}">`
    : '';

  const templates = parts
    .map((n) => {
      const p = parsed[n];
      const logic = p.logic.replace(/<\/script/gi, '<\\/script');
      // Templates ship as inert script text, not <template> elements: crawlers (Google, Semrush, AI bots)
      // read <template> markup and follow its {{placeholder}} links and images as broken URLs, and count
      // its headings as a second H1. Script text is not crawled as page content.
      const markup = p.template.replace(/<\/script/gi, '<\\/script');
      return `<script type="text/x-dc-template" data-dc="${n}">\n${markup}\n</script>\n<script type="text/x-dc" data-for="${n}">\n${logic}\n</script>`;
    })
    .join('\n');

  const doc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escAttr(title)}</title>
<meta name="description" content="${escAttr(description)}">
<link rel="canonical" href="${url}">
<meta name="google-site-verification" content="ho0oP5tCxttpoMLmcglhdeXGKLLZ3xTuKCxdbhe10Ec">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:locale" content="en_IN">
<meta property="og:type" content="${ogType}">${articleMeta}
<meta property="og:url" content="${url}">
<meta property="og:title" content="${escAttr(title)}">
<meta property="og:description" content="${escAttr(description)}">
<meta property="og:image" content="${ogImage}">
<meta property="og:image:width" content="${OG_IMAGE.width}">
<meta property="og:image:height" content="${OG_IMAGE.height}">
<meta property="og:image:alt" content="${escAttr(OG_IMAGE.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escAttr(title)}">
<meta name="twitter:description" content="${escAttr(description)}">
<meta name="twitter:image" content="${ogImage}">${jsonLd}
<meta name="theme-color" content="#33999b">
<script>window.GW_CRM_URL = ${JSON.stringify(CRM_URL)};</script>
<link rel="icon" type="image/png" href="${favicon}">
<link rel="apple-touch-icon" href="${favicon}">
<script>${minJs(HEAD_SCRIPT)}</script>
${links.join('\n')}
<style>${minCss([...styles, loaderCss, LOADER_CHROME, MOBILE_CSS].join('\n\n'))}</style>
<noscript><style>#gw-loader{display:none}</style></noscript>
</head>
<body>
<div id="gw-loader">
${loader.template}
</div>
<div id="app" data-root="${name}" data-props="${escAttr(JSON.stringify(dc.defaults))}">${html}</div>
${templates}
<script src="/assets/js/preact.min.js"></script>
<script src="/assets/js/dc-runtime.js"></script>
<script>${minJs(BOOT_SCRIPT)}</script>
</body>
</html>
`;
  fs.mkdirSync(path.dirname(path.join(OUT, page.file)), { recursive: true });
  fs.writeFileSync(path.join(OUT, page.file), doc);
  console.log(`  ${page.file.padEnd(18)} ${(doc.length / 1024).toFixed(0).padStart(4)} KB  ${title}`);
}

// ---------------------------------------------------------------- sitemap + robots

const today = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${Object.values(PAGES)
  .map((p) => `  <url>\n    <loc>${pageUrl(p.file)}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${p.priority.toFixed(1)}</priority>\n  </url>`)
  .join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sitemap);
// /crm: a short link to the CRM web app
if (CRM_URL) {
  fs.mkdirSync(path.join(OUT, 'crm'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'crm', 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Grow Wings CRM</title><meta http-equiv="refresh" content="0; url=${CRM_URL}"><script>location.replace(${JSON.stringify(CRM_URL)})</script></head><body style="font-family:sans-serif;padding:24px"><a href="${CRM_URL}">Open the Grow Wings CRM</a></body></html>`);
}
fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);

// ---------------------------------------------------------------- llms.txt
// A plain-text summary of the site for AI assistants (llmstxt.org). The wording lives in
// design/llms.txt; the blog list is filled in from the `article` pages above, newest first,
// so a new post appears here automatically.
const blogPosts = Object.values(PAGES)
  .filter((p) => p.article)
  .sort((a, b) => b.article.published.localeCompare(a.article.published))
  .map((p) => `- [${p.title}](${pageUrl(p.file)}): ${p.description}`)
  .join('\n');
const llms = fs
  .readFileSync(path.join(ROOT, 'design', 'llms.txt'), 'utf8')
  .replaceAll('{{SITE}}', SITE_URL)
  .replace('{{BLOG_POSTS}}', blogPosts);
fs.writeFileSync(path.join(OUT, 'llms.txt'), llms);

console.log(`\nBuilt ${Object.keys(PAGES).length} pages into ${path.relative(ROOT, OUT)}/ (+ sitemap.xml, robots.txt, llms.txt)`);
