// Gera o site estático em dist/.
// PREVIEW_ADS=1 node scripts/build.mjs  -> mostra caixas onde os anúncios vão ficar
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config, esc, markdown, readPosts, parseFrontmatter } from './lib.mjs';

const DIST = path.join(ROOT, 'dist');
const site = new URL(config.siteUrl.replace(/\/?$/, '/'));
const BASE = site.pathname.replace(/\/$/, '');
const url = p => `${BASE}${p}`;
const abs = p => `${site.origin}${BASE}${p}`;
const PREVIEW_ADS = process.env.PREVIEW_ADS === '1';
const CATS = config.categories;
const catBySlug = Object.fromEntries(CATS.map(c => [c.slug, c]));
const fmtDate = d => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d));
const fmtShort = d => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00-03:00` : d));
const brl = n => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
const readingTime = md => Math.max(2, Math.round(md.split(/\s+/).length / 220));
const fill = s => String(s).replaceAll('{{siteName}}', config.siteName).replaceAll('{{contactEmail}}', config.contactEmail).replaceAll('{{siteUrl}}', abs('/')).replaceAll('{{domain}}', site.hostname);

function write(rel, content) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

// ---------- conteúdo ----------
const posts = readPosts().filter(p => catBySlug[p.category]);
const PRODUTOS_FILE = path.join(ROOT, 'data', 'produtos.json');
const produtos = (fs.existsSync(PRODUTOS_FILE) ? JSON.parse(fs.readFileSync(PRODUTOS_FILE, 'utf8')) : [])
  .filter(p => p.id && p.name && p.url && p.active !== false);
const prodById = Object.fromEntries(produtos.map(p => [p.id, p]));
const postUrl = p => `/${p.slug}/`;
const catUrl = c => `/${c.slug || c}/`;
const isGuide = p => p.type === 'guide';
const foto = p => fs.existsSync(path.join(ROOT, 'content', 'fotos', `${p.slug}.jpg`)) ? `/fotos/${p.slug}.jpg` : null;
const capa = p => fs.existsSync(path.join(ROOT, 'content', 'capas', `${p.slug}.png`)) ? `/capas/${p.slug}.png` : null;
const imagem = p => foto(p) || capa(p);

const PAGE_ORDER = ['sobre', 'publicidade-e-afiliados', 'politica-editorial', 'contato', 'politica-de-privacidade', 'termos-de-uso'];
const PAGES = fs.readdirSync(path.join(ROOT, 'content', 'pages')).filter(f => f.endsWith('.md')).map(f => {
  const { data } = parseFrontmatter(fs.readFileSync(path.join(ROOT, 'content', 'pages', f), 'utf8'));
  return { slug: f.replace(/\.md$/, ''), menu: data.menu || data.title };
}).sort((a, b) => (PAGE_ORDER.indexOf(a.slug) + 1 || 99) - (PAGE_ORDER.indexOf(b.slug) + 1 || 99));

// ---------- anúncios (espaço reservado para a página não "pular") ----------
function ad(pos) {
  const slot = config.adSlots?.[pos];
  if (PREVIEW_ADS) return `<div class="ad ad-${pos}"><span class="ad-label">Publicidade</span><div class="ad-fake">Anúncio · ${pos}</div></div>`;
  if (!config.adsenseClient || !slot) return '';
  return `<div class="ad ad-${pos}"><span class="ad-label">Publicidade</span><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(config.adsenseClient)}" data-ad-slot="${esc(slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>`;
}

const ICON = {
  treino: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  estilo: '<path d="M3 17.5c3 0 5-.5 7-2.5l3.5-4 2.5 1.5c1.5.9 3 1.5 5 1.5v3.5H3z"/><path d="M8 13l1.5 1.5M11 11l1.5 1.5"/>',
  cuidados: '<path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M18.5 15l.8 2 2 .7-2 .8-.8 2-.7-2-2-.8 2-.7z"/>',
  loja: '<path d="M4 8h16l-1.2 11.2a2 2 0 0 1-2 1.8H7.2a2 2 0 0 1-2-1.8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
  sparkle: '<path d="M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z"/>',
  check: '<path d="M5 12l5 5 9-11"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
};
const icon = (n, s = 20) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] || ''}</svg>`;

const publisher = { '@type': 'Organization', name: config.siteName, url: abs('/'), logo: { '@type': 'ImageObject', url: abs('/logo.png'), width: 512, height: 512 } };
const logoHtml = cls => `<a class="logo ${cls || ''}" href="${url('/')}" aria-label="${esc(config.siteName)}, página inicial"><img src="${url('/logo.svg')}" width="40" height="40" alt=""><span>Glam <i>no</i> Treino</span></a>`;
const AVISO = `Publicidade: alguns links desta página são de afiliado. Se você comprar por eles, o ${esc(config.siteName)} pode ganhar uma comissão, sem custo extra pra você.`;

function layout({ title, description, canonical, body, jsonld = [], ogType = 'website', robots = 'index,follow,max-image-preview:large', extraHead = '', current = '', image = null }) {
  const fullTitle = title.includes(config.siteName) ? title : `${title} | ${config.siteName}`;
  const img = image || { src: '/og-image.png', w: 1200, h: 630 };
  const nav = [...CATS.map(c => [catUrl(c), c.name, c.slug]), ['/guias/', 'Guias', 'guias']];
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${robots}">
<meta name="theme-color" content="#ffffff">
${config.googleVerification ? `<meta name="google-site-verification" content="${esc(config.googleVerification)}">\n` : ''}<link rel="canonical" href="${abs(canonical)}">
<meta property="og:locale" content="pt_BR">
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(config.siteName)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(canonical)}">
<meta property="og:image" content="${abs(img.src)}">
<meta property="og:image:width" content="${img.w}">
<meta property="og:image:height" content="${img.h}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${url('/favicon.ico')}" sizes="48x48">
<link rel="icon" href="${url('/favicon.svg')}" type="image/svg+xml">
<link rel="icon" href="${url('/icon-192.png')}" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="${url('/apple-touch-icon.png')}">
<link rel="alternate" type="application/rss+xml" title="${esc(config.siteName)}" href="${url('/rss.xml')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap">
<link rel="stylesheet" href="${url('/style.css')}">
${config.adsenseClient ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(config.adsenseClient)}" crossorigin="anonymous"></script>\n` : ''}${extraHead}${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...j })}</script>`).join('\n')}
</head>
<body>
<div class="topbar">${icon('sparkle', 14)} Achados selecionados de treino, estilo e beleza · <a href="${url('/loja/')}">Ver a loja</a></div>
<header class="site-header"><div class="wrap header-row">${logoHtml()}
<nav class="nav" aria-label="Principal">${nav.map(([h, n, k]) => `<a href="${url(h)}"${current === k ? ' aria-current="page"' : ''}>${esc(n)}</a>`).join('')}</nav>
<a class="btn btn-shop${current === 'loja' ? ' is-on' : ''}" href="${url('/loja/')}">${icon('loja', 18)} Loja</a></div>
</header>
${ad('top')}
<main class="wrap">${body}</main>
<footer class="site-footer"><div class="wrap footer-grid">
<div>${logoHtml('logo-light')}<p class="footer-claim">${esc(config.tagline)} Guias honestos e achados escolhidos a dedo pra quem vive em movimento.</p></div>
<div><h2>Explore</h2>${CATS.map(c => `<a href="${url(catUrl(c))}">${esc(c.name)}</a>`).join('')}<a href="${url('/guias/')}">Guias</a><a href="${url('/loja/')}">Loja</a></div>
<div><h2>Institucional</h2>${PAGES.map(p => `<a href="${url(`/${p.slug}/`)}">${esc(p.menu)}</a>`).join('')}</div>
</div>
<div class="wrap footer-bottom"><p>${AVISO} Os preços e a disponibilidade são definidos pelos vendedores e podem mudar a qualquer momento. O conteúdo deste site é informativo e não substitui a orientação de profissionais de saúde ou de educação física.</p><p>© ${new Date().getFullYear()} ${esc(config.siteName)}</p></div>
</footer>
<div class="cookie" id="cookie" hidden><p>Usamos cookies para entender como o site é usado e, no futuro, exibir anúncios. Saiba mais na <a href="${url('/politica-de-privacidade/')}">Política de Privacidade</a>.</p><button type="button" onclick="localStorage.setItem('cookies-ok','1');this.parentNode.hidden=true">Entendi</button></div>
<script>if(!localStorage.getItem('cookies-ok'))document.getElementById('cookie').hidden=false</script>
</body>
</html>`;
}

const crumbsHtml = cs => `<nav class="crumbs" aria-label="Você está em">${cs.map((c, i) => i < cs.length - 1 ? `<a href="${url(c.path)}">${esc(c.name)}</a>` : `<span>${esc(c.name)}</span>`).join('<span class="sep">/</span>')}</nav>`;
const crumbsLd = cs => ({ '@type': 'BreadcrumbList', itemListElement: cs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: abs(c.path) })) });
const chip = c => `<a class="chip" style="--c:${c.color}" href="${url(catUrl(c))}">${esc(c.name)}</a>`;

function card(p, big = false) {
  const c = catBySlug[p.category], im = imagem(p);
  return `<article class="card${big ? ' card-big' : ''}" style="--c:${c.color}">
${im ? `<a class="card-img" href="${url(postUrl(p))}" tabindex="-1" aria-hidden="true"><img src="${url(im)}" width="1200" height="${foto(p) ? 627 : 675}" alt="" loading="${big ? 'eager' : 'lazy'}" decoding="async"></a>` : ''}
<div class="card-body">${chip(c)}${isGuide(p) ? '<span class="tag-guide">Guia</span>' : ''}
<h3><a href="${url(postUrl(p))}">${esc(p.title)}</a></h3>
${big ? `<p>${esc(p.description)}</p>` : ''}
<p class="card-meta">${readingTime(p.body)} min de leitura</p></div>
</article>`;
}
const grid = (items, cls = '') => `<div class="grid ${cls}">${items.map(p => card(p)).join('')}</div>`;

// ---------- produtos ----------
const ml = p => `<a class="btn btn-buy" href="${esc(p.url)}" target="_blank" rel="sponsored nofollow noopener">Ver oferta ${icon('arrow', 16)}</a><p class="buy-where">no Mercado Livre</p>`;
function priceHtml(p) {
  if (!p.price || precoVencido(p)) return '<p class="price price-none">Confira o preço atual no anúncio</p>';
  const off = p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
  return `<p class="price">${p.oldPrice > p.price ? `<s>${brl(p.oldPrice)}</s>` : ''}<strong>${brl(p.price)}</strong>${off >= 5 ? `<span class="off">${off}% OFF</span>` : ''}</p>${p.priceDate ? `<p class="price-date">Preço visto em ${fmtShort(p.priceDate)} · pode mudar</p>` : ''}`;
}
function prodCard(p, cls = '') {
  const c = catBySlug[p.category];
  return `<article class="prod ${cls}" data-cat="${esc(p.category)}" style="--c:${c?.color || 'var(--brand)'}">
<a class="prod-img" href="${esc(p.url)}" target="_blank" rel="sponsored nofollow noopener" tabindex="-1" aria-hidden="true">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : `<span class="prod-ph">${icon(p.category, 46)}</span>`}${p.badge ? `<span class="prod-badge">${esc(p.badge)}</span>` : ''}</a>
<div class="prod-body">${c ? `<span class="prod-cat">${esc(c.name)}</span>` : ''}
<h3><a href="${esc(p.url)}" target="_blank" rel="sponsored nofollow noopener">${esc(p.name)}</a></h3>
${(p.highlights || []).length ? `<ul class="prod-hl">${p.highlights.slice(0, 3).map(h => `<li>${icon('check', 14)} ${esc(h)}</li>`).join('')}</ul>` : ''}
${priceHtml(p)}${ml(p)}</div>
</article>`;
}
// Produtos de um artigo: os que a IA escolheu + os de mesma categoria/tags.
function produtosDoPost(p) {
  const chosen = (p.products || []).map(id => prodById[id]).filter(Boolean);
  if (chosen.length >= 3) return chosen.slice(0, 6);
  const words = `${p.title} ${p.keyword} ${(p.tags || []).join(' ')}`.toLowerCase();
  const extra = produtos.filter(x => !chosen.includes(x) && x.category === p.category)
    .map(x => ({ x, s: (x.tags || []).filter(t => words.includes(t.toLowerCase())).length })).sort((a, b) => b.s - a.s).map(o => o.x);
  return [...chosen, ...extra].slice(0, 3);
}

// ---------- página inicial ----------
function home() {
  const latest = posts.slice(0, 7);
  const guides = posts.filter(isGuide).slice(0, 6);
  const achados = [...produtos].sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0)).slice(0, 8);
  const body = `<section class="hero">
<div class="hero-text"><p class="eyebrow">${icon('sparkle', 16)} Treino · Estilo · Cuidados</p>
<h1>Treine com <em>glam</em>. Brilhe todo dia.</h1>
<p class="hero-sub">Guias práticos pra treinar em casa, escolher o look e o tênis certos e cuidar da pele e do cabelo, com achados escolhidos a dedo.</p>
<div class="hero-ctas"><a class="btn" href="${url('/loja/')}">${icon('loja', 18)} Ver os achados</a><a class="btn btn-ghost" href="#novidades">Ler os guias</a></div></div>
<div class="hero-cats">${CATS.map(c => `<a class="hero-cat" style="--c:${c.color}" href="${url(catUrl(c))}"><span class="hero-cat-ico">${icon(c.slug, 26)}</span><strong>${esc(c.name)}</strong><small>${esc(c.short)}</small><span class="hero-cat-go">${icon('arrow', 16)}</span></a>`).join('')}</div>
</section>
${achados.length ? `<section class="shelf"><div class="row-head"><h2 class="section-title">${icon('sparkle', 22)} Achados da semana</h2><a href="${url('/loja/')}">Ver todos →</a></div><div class="prod-row">${achados.map(p => prodCard(p)).join('')}</div><p class="shelf-note">${AVISO}</p></section>` : ''}
${latest.length ? `<section id="novidades"><h2 class="section-title">Novidades</h2><div class="latest">${card(latest[0], true)}<div class="latest-list">${latest.slice(1, 5).map(p => card(p)).join('')}</div></div></section>` : '<div class="empty" id="novidades"><p>Os primeiros guias estão chegando. ✨</p></div>'}
${ad('list')}
${CATS.map(c => { const items = posts.filter(p => p.category === c.slug).slice(0, 3); return items.length ? `<section class="cat-row"><div class="row-head"><h2 class="section-title" style="--c:${c.color}">${esc(c.name)}</h2><a href="${url(catUrl(c))}">Ver tudo →</a></div>${grid(items)}</section>` : ''; }).join('')}
${guides.length > 2 ? `<section><h2 class="section-title">Guias mais completos</h2>${grid(guides)}</section>` : ''}
<section class="promise"><div><strong>${icon('check', 18)} Escolhas honestas</strong><p>A gente explica o que observar antes de comprar, sem promessas milagrosas.</p></div>
<div><strong>${icon('check', 18)} Compra segura</strong><p>Os achados levam direto ao anúncio da loja, com frete, avaliações e compra protegida.</p></div>
<div><strong>${icon('check', 18)} Pra vida real</strong><p>Treinos possíveis, looks confortáveis e cuidados que cabem na sua rotina.</p></div></section>`;
  write('index.html', layout({
    title: `${config.siteName}: treino, estilo e cuidados pra brilhar todo dia`, description: config.description, canonical: '/', body,
    jsonld: [{ '@type': 'WebSite', name: config.siteName, url: abs('/'), inLanguage: 'pt-BR', publisher }, publisher],
  }));
}

// Preço com prazo de validade: depois de PRECO_DIAS sem conferir, o site esconde o valor (regra 5.4 do programa de afiliados).
const PRECO_DIAS = config.precoValidadeDias || 7;
function precoVencido(p) {
  if (!p.priceDate) return true;
  return (Date.now() - new Date(`${p.priceDate}T12:00:00-03:00`).getTime()) / 864e5 > PRECO_DIAS;
}

// ---------- loja ----------
const lojaUrl = c => c ? `/loja/${c.slug || c}/` : '/loja/';
const subsDe = c => (c.subs || []).filter(s => produtos.some(p => p.category === c.slug && p.sub === s.slug));
const semSub = c => produtos.filter(p => p.category === c.slug && !(c.subs || []).some(s => s.slug === p.sub));
const catsComProduto = () => CATS.filter(c => produtos.some(p => p.category === c.slug));
const ordem = list => [...list].sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
const shopTabs = cur => `<nav class="filters shop-tabs" aria-label="Categorias da loja"><a href="${url(lojaUrl())}"${!cur ? ' class="is-on" aria-current="page"' : ''}>Tudo</a>${catsComProduto().map(c => `<a href="${url(lojaUrl(c))}" style="--c:${c.color}"${cur === c.slug ? ' class="is-on" aria-current="page"' : ''}>${icon(c.slug, 16)} ${esc(c.name)}</a>`).join('')}</nav>`;
const subNav = c => { const ss = subsDe(c); return ss.length > 1 ? `<nav class="sub-nav" aria-label="Subcategorias de ${esc(c.name)}">${ss.map(s => `<a href="#${s.slug}" style="--c:${c.color}">${esc(s.name)} <small>${produtos.filter(p => p.category === c.slug && p.sub === s.slug).length}</small></a>`).join('')}</nav>` : ''; };
// Todas as subcategorias de uma categoria, cada uma com a sua vitrine.
function shopSections(c, { limit = 0, hTag = 'h2' } = {}) {
  const blocos = subsDe(c).map(s => ({ id: s.slug, name: s.name, items: ordem(produtos.filter(p => p.category === c.slug && p.sub === s.slug)) }));
  const resto = semSub(c); if (resto.length) blocos.push({ id: 'outros', name: 'Outros achados', items: ordem(resto) });
  return blocos.map(b => `<section class="sub-sec" id="${b.id}" style="--c:${c.color}"><div class="row-head"><${hTag} class="sub-title">${esc(b.name)}</${hTag}><span class="sub-count">${b.items.length} ${b.items.length === 1 ? 'produto' : 'produtos'}</span></div><div class="prod-grid">${(limit ? b.items.slice(0, limit) : b.items).map(p => prodCard(p)).join('')}</div></section>`).join('');
}
function loja() {
  const crumbs = [{ name: 'Início', path: '/' }, { name: 'Loja', path: '/loja/' }];
  const cats = catsComProduto();
  const body = `${crumbsHtml(crumbs)}<header class="page-head shop-head"><p class="eyebrow">${icon('loja', 16)} Loja Glam no Treino</p><h1>Achados de treino, estilo e beleza</h1><p>Produtos selecionados pra treinar, se vestir e se cuidar. Escolha uma categoria ou clique em "Ver oferta" pra conferir o preço atual, o frete e as avaliações.</p></header>
${produtos.length ? `${shopTabs('')}
<div class="shop-cats">${cats.map(c => `<a class="shop-cat" style="--c:${c.color}" href="${url(lojaUrl(c))}"><span class="hero-cat-ico">${icon(c.slug, 26)}</span><strong>${esc(c.name)}</strong><small>${subsDe(c).map(s => esc(s.name)).join(' · ')}</small><span class="shop-cat-n">${produtos.filter(p => p.category === c.slug).length} produtos ${icon('arrow', 15)}</span></a>`).join('')}</div>
${cats.map(c => `<section class="shelf shop-shelf" style="--c:${c.color}"><div class="row-head"><h2 class="section-title" style="color:${c.color}">${esc(c.name)}</h2><a href="${url(lojaUrl(c))}">Ver todos de ${esc(c.name)} →</a></div>${subNav(c).replaceAll('href="#', `href="${url(lojaUrl(c))}#`)}<div class="prod-row">${ordem(produtos.filter(p => p.category === c.slug)).slice(0, 4).map(p => prodCard(p)).join('')}</div></section>`).join('')}` : '<div class="empty"><p>Os achados estão chegando. ✨</p></div>'}
<p class="shop-note">${AVISO} Os preços mostrados são os que vimos no anúncio na data indicada; o valor final, o frete e o estoque são definidos pelo vendedor e podem mudar.</p>`;
  write('loja/index.html', layout({
    title: 'Loja: achados de treino, roupas fitness e beleza', description: 'Achados selecionados: equipamentos de treino em casa, leggings, tops, tênis e cuidados de beleza pra quem treina.',
    canonical: '/loja/', body, current: 'loja', jsonld: [crumbsLd(crumbs)], robots: produtos.length ? undefined : 'noindex,follow',
  }));
  for (const c of cats) {
    const cr = [...crumbs, { name: c.name, path: lojaUrl(c) }];
    const n = produtos.filter(p => p.category === c.slug).length;
    const guias = posts.filter(p => p.category === c.slug).slice(0, 3);
    const b = `${crumbsHtml(cr)}<header class="page-head shop-head" style="--c:${c.color}"><p class="eyebrow">${icon(c.slug, 16)} Loja · ${n} produtos</p><h1>${esc(c.name)}</h1><p>${esc(c.description)}</p></header>
${shopTabs(c.slug)}${subNav(c)}
${shopSections(c)}
${guias.length ? `<section class="cat-row"><div class="row-head"><h2 class="section-title" style="--c:${c.color}">Guias de ${esc(c.name)}</h2><a href="${url(catUrl(c))}">Ver todos →</a></div>${grid(guias)}</section>` : ''}
<p class="shop-note">${AVISO} Os preços mostrados são os que vimos no anúncio na data indicada; o valor final, o frete e o estoque são definidos pelo vendedor e podem mudar.</p>`;
    write(path.join('loja', c.slug, 'index.html'), layout({
      title: `Loja de ${c.name}: ${c.short}`, description: `${c.name}: ${subsDe(c).map(s => s.name.toLowerCase()).join(', ')}. Achados mais vendidos e bem avaliados, selecionados pelo ${config.siteName}.`,
      canonical: lojaUrl(c), body: b, current: c.slug, jsonld: [crumbsLd(cr)],
    }));
  }
}

// ---------- listas ----------
function listPage({ heading, intro, items, basePath, title, description, crumbs, current, color }) {
  const per = config.postsPerPage, pages = Math.max(1, Math.ceil(items.length / per));
  for (let n = 1; n <= pages; n++) {
    const slice = items.slice((n - 1) * per, n * per);
    const canonical = n === 1 ? basePath : `${basePath}page/${n}/`;
    const pager = pages > 1 ? `<nav class="pager">${n > 1 ? `<a href="${url(n === 2 ? basePath : `${basePath}page/${n - 1}/`)}">← Mais recentes</a>` : '<span></span>'}<span>Página ${n} de ${pages}</span>${n < pages ? `<a href="${url(`${basePath}page/${n + 1}/`)}">Anteriores →</a>` : '<span></span>'}</nav>` : '';
    const cat = n === 1 && current && catBySlug[current] && produtos.some(p => p.category === current) ? catBySlug[current] : null;
    const body = `${crumbsHtml(crumbs)}<header class="page-head" style="--c:${color || 'var(--brand)'}"><h1>${esc(heading)}</h1><p>${esc(intro)}</p></header>
${cat ? `<section class="shelf cat-shop" id="loja"><div class="row-head"><h2 class="section-title">${icon('loja', 22)} Loja de ${esc(heading)}</h2><a href="${url(lojaUrl(cat))}">Abrir na loja →</a></div>${subNav(cat)}${shopSections(cat, { hTag: 'h3' })}<p class="shelf-note">${AVISO}</p></section>` : ''}
${slice.length ? `${cat ? `<h2 class="section-title guides-title">Guias de ${esc(heading)}</h2>` : ''}${grid(slice)}` : cat ? '' : '<div class="empty"><p>Novos guias chegando em breve. ✨</p></div>'}
${n === 1 ? ad('list') : ''}${pager}`;
    write(path.join(canonical, 'index.html'), layout({ title: n > 1 ? `${title} – Página ${n}` : title, description, canonical, body, current, robots: items.length || cat ? undefined : 'noindex,follow', jsonld: [crumbsLd(crumbs)] }));
  }
}

// ---------- artigo ----------
function related(p) {
  const same = posts.filter(o => o !== p && o.category === p.category);
  const other = posts.filter(o => o !== p && o.category !== p.category);
  return [...same, ...other].slice(0, 3);
}
function postPage(p) {
  const c = catBySlug[p.category];
  const crumbs = [{ name: 'Início', path: '/' }, { name: c.name, path: catUrl(c) }, { name: p.title, path: postUrl(p) }];
  const used = new Set();
  // [[produto:id]] no texto vira um cartão de produto
  let md = p.body.replace(/\[\[produto:([\w-]+)\]\]/g, (_, id) => prodById[id] ? `\n\n@@PROD:${id}@@\n\n` : '');
  let html = markdown(md, BASE).replace(/<p>@@PROD:([\w-]+)@@<\/p>/g, (_, id) => { used.add(id); return prodCard(prodById[id], 'prod-inline'); });
  const toc = [...html.matchAll(/<h2 id="([^"]+)">(.*?)<\/h2>/g)];
  const tocHtml = toc.length >= 3 ? `<nav class="toc" aria-label="Neste guia"><strong>Neste guia</strong><ol>${toc.map(m => `<li><a href="#${m[1]}">${m[2]}</a></li>`).join('')}</ol></nav>` : '';
  let n = 0;
  html = html.replace(/<\/p>/g, m => (++n === 4 ? `</p>\n${ad('inArticle')}` : m));
  const faq = (p.faq || []).filter(f => f.q && f.a);
  const prods = produtosDoPost(p).filter(x => !used.has(x.id));
  const hasProd = used.size || prods.length;
  const im = foto(p), cp = capa(p);
  const shareU = encodeURIComponent(abs(postUrl(p))), shareT = encodeURIComponent(p.title);
  const share = `<div class="share"><span>Compartilhe</span><a class="sh-wa" href="https://wa.me/?text=${shareT}%20${shareU}" target="_blank" rel="noopener">WhatsApp</a><a href="https://pinterest.com/pin/create/button/?url=${shareU}&description=${shareT}${im || cp ? `&media=${encodeURIComponent(abs(im || cp))}` : ''}" target="_blank" rel="noopener">Pinterest</a><a href="https://www.facebook.com/sharer/sharer.php?u=${shareU}" target="_blank" rel="noopener">Facebook</a><a href="https://x.com/intent/post?url=${shareU}&text=${shareT}" target="_blank" rel="noopener">X</a></div>`;
  const body = `${crumbsHtml(crumbs)}
<article class="post" style="--c:${c.color}">
<header class="post-head">${chip(c)}${isGuide(p) ? '<span class="tag-guide">Guia</span>' : ''}
<h1>${esc(p.title)}</h1>
<p class="dek">${esc(p.description)}</p>
<p class="byline"><span>Por <a href="${url('/sobre/')}">Equipe ${esc(config.siteName)}</a></span><span>${p.updated ? `Atualizado em <time datetime="${p.updated}">${fmtDate(p.updated)}</time>` : `<time datetime="${p.date}">${fmtDate(p.date)}</time>`}</span><span>${readingTime(p.body)} min de leitura</span></p>
${hasProd ? `<p class="disclosure">${icon('tag', 14)} ${AVISO} <a href="${url('/publicidade-e-afiliados/')}">Saiba mais</a>.</p>` : ''}
</header>
${im ? `<figure class="hero-photo"><img src="${url(im)}" width="1200" height="627" alt="${esc(p.photo?.alt || p.title)}" fetchpriority="high"><figcaption>Foto: <a href="${esc(p.photo?.pageUrl || 'https://pixabay.com')}" target="_blank" rel="noopener nofollow">${esc(p.photo?.by || 'Pixabay')}</a> / ${esc(p.photo?.source || 'Pixabay')}</figcaption></figure>` : cp ? `<figure class="hero-photo"><img src="${url(cp)}" width="1200" height="675" alt="" fetchpriority="high"></figure>` : ''}
<div class="post-main">
${(p.takeaways || []).length ? `<aside class="takeaways"><strong>${icon('sparkle', 16)} Resumo rápido</strong><ul>${p.takeaways.map(t => `<li>${esc(t)}</li>`).join('')}</ul></aside>` : ''}
${tocHtml}
<div class="content">${html}</div>
${prods.length ? `<section class="post-shelf"><h2 id="achados">${icon('sparkle', 20)} Achados pra você</h2><div class="prod-row prod-row-3">${prods.map(x => prodCard(x)).join('')}</div><p class="shelf-note">Preço e estoque podem mudar: confira sempre o valor atual no anúncio.</p></section>` : ''}
${faq.length ? `<section class="faq"><h2 id="perguntas">Perguntas frequentes</h2>${faq.map((f, i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>` : ''}
${c.slug !== 'estilo' ? `<p class="medical-note"><strong>Importante:</strong> este conteúdo é informativo e não substitui a orientação de um profissional de educação física, nutricionista, médico ou dermatologista. Suplementos: siga a recomendação do rótulo e converse com um nutricionista ou médico antes de usar. Se tiver alguma condição de saúde, estiver grávida ou sentir dor, procure um profissional antes de começar.</p>` : ''}
${share}
</div>
</article>
${ad('endArticle')}
${related(p).length ? `<section class="related"><h2 class="section-title">Continue lendo</h2>${grid(related(p))}</section>` : ''}`;
  const imgMeta = im ? { src: im, w: 1200, h: 627 } : cp ? { src: cp, w: 1200, h: 675 } : null;
  const jsonld = [{
    '@type': 'Article', headline: p.title.slice(0, 110), description: p.description,
    datePublished: p.date, dateModified: p.updated || p.date, mainEntityOfPage: abs(postUrl(p)), inLanguage: 'pt-BR',
    image: [abs(imgMeta?.src || '/og-image.png')], articleSection: c.name, keywords: [p.keyword, ...(p.keywords || [])].filter(Boolean).join(', '),
    author: { '@type': 'Organization', name: `Equipe ${config.siteName}`, url: abs('/sobre/') }, publisher,
  }, crumbsLd(crumbs)];
  if (faq.length) jsonld.push({ '@type': 'FAQPage', mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
  write(path.join(p.slug, 'index.html'), layout({
    title: p.seoTitle || p.title, description: p.description, canonical: postUrl(p), body, jsonld, ogType: 'article', current: c.slug, image: imgMeta,
    extraHead: `<meta property="article:published_time" content="${p.date}">\n<meta property="article:section" content="${esc(c.name)}">\n`,
  }));
}

function staticPages() {
  for (const pg of PAGES) {
    const { data, body } = parseFrontmatter(fs.readFileSync(path.join(ROOT, 'content', 'pages', `${pg.slug}.md`), 'utf8'));
    write(path.join(pg.slug, 'index.html'), layout({
      title: fill(data.title), description: fill(data.description || data.title), canonical: `/${pg.slug}/`,
      body: `<article class="post page"><header class="post-head"><h1>${esc(fill(data.title))}</h1>${data.updated ? `<p class="byline"><span>Atualizado em ${esc(data.updated)}</span></p>` : ''}</header><div class="content">${markdown(fill(body), BASE)}</div></article>`,
    }));
  }
}

function feeds() {
  const x = s => esc(s).replace(/'/g, '&apos;');
  const urls = [{ loc: '/', lastmod: posts[0]?.date }, ...(produtos.length ? [{ loc: '/loja/' }, ...catsComProduto().map(c => ({ loc: lojaUrl(c) }))] : []), ...(posts.some(isGuide) ? [{ loc: '/guias/', lastmod: posts.find(isGuide)?.date }] : []),
    ...CATS.filter(c => posts.some(p => p.category === c.slug)).map(c => ({ loc: catUrl(c), lastmod: posts.find(p => p.category === c.slug).date })),
    ...posts.map(p => ({ loc: postUrl(p), lastmod: p.updated || p.date })), ...PAGES.map(p => ({ loc: `/${p.slug}/` }))];
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${abs(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>`);
  write('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>${x(config.siteName)}</title><link>${abs('/')}</link><description>${x(config.description)}</description><language>pt-br</language><atom:link href="${abs('/rss.xml')}" rel="self" type="application/rss+xml"/>\n${posts.slice(0, 30).map(p => `<item><title>${x(p.title)}</title><link>${abs(postUrl(p))}</link><guid>${abs(postUrl(p))}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${x(p.description)}</description>${imagem(p) ? `<media:content url="${abs(imagem(p))}" medium="image"/>` : ''}</item>`).join('\n')}\n</channel></rss>`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`);
  if (config.adsenseClient) write('ads.txt', `google.com, ${config.adsenseClient.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
  if (!site.hostname.endsWith('github.io')) write('CNAME', site.hostname + '\n');
}

// ---------- build ----------
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });
for (const f of fs.readdirSync(path.join(ROOT, 'assets'))) fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(DIST, f));
for (const d of ['fotos', 'capas']) {
  const src = path.join(ROOT, 'content', d);
  if (!fs.existsSync(src)) continue;
  fs.mkdirSync(path.join(DIST, d), { recursive: true });
  for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(DIST, d, f));
}
home();
loja();
for (const c of CATS) listPage({ heading: c.name, intro: c.description, items: posts.filter(p => p.category === c.slug), basePath: catUrl(c), title: `${c.name}: ${c.short}`, description: c.description, crumbs: [{ name: 'Início', path: '/' }, { name: c.name, path: catUrl(c) }], current: c.slug, color: c.color });
listPage({ heading: 'Guias', intro: 'Guias completos pra treinar melhor, escolher o look e o tênis certos e cuidar de você, passo a passo.', items: posts.filter(isGuide), basePath: '/guias/', title: 'Guias de treino, estilo e cuidados', description: 'Guias completos e práticos sobre treino em casa, roupas e tênis de academia e cuidados de beleza pra quem treina.', crumbs: [{ name: 'Início', path: '/' }, { name: 'Guias', path: '/guias/' }], current: 'guias' });
posts.forEach(postPage);
staticPages();
feeds();
write('404.html', layout({ title: 'Página não encontrada', description: 'Página não encontrada.', canonical: '/404.html', robots: 'noindex', body: `<div class="empty"><h1>Ops, essa página não existe</h1><p><a href="${url('/')}">Voltar para o início</a></p></div>` }));
console.log(`Site gerado em dist/: ${posts.length} artigo(s), ${produtos.length} produto(s).${PREVIEW_ADS ? ' (anúncios de exemplo)' : ''}`);
