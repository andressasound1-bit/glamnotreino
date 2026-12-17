// Publica no Pinterest um pin para cada artigo novo do blog.
// Imagem vertical (1000x1500) com foto do Pixabay + título; o link do pin leva ao ARTIGO do blog (nunca direto ao Mercado Livre).
//
//   node scripts/pinterest.mjs            → publica até PIN_MAX (padrão 2) artigos ainda sem pin
//   node scripts/pinterest.mjs --previa   → só gera as imagens (não publica) e mostra onde ficaram
//
// Segredos (GitHub): PINTEREST_APP_ID, PINTEREST_APP_SECRET, PINTEREST_REFRESH_TOKEN, PIXABAY_API_KEY.
// Opcionais: PINTEREST_BOARD_ID (senão usa o quadro com "glam" no nome), PINTEREST_SANDBOX=1 (ambiente de teste do Pinterest).
// Sem as chaves do Pinterest, não faz nada e não dá erro. Nunca derruba a publicação do site.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { ROOT, config, esc, readPosts } from './lib.mjs';

const PREVIA = process.argv.includes('--previa');
const MAX = +(process.env.PIN_MAX || 2);
const W = 1000, H = 1500;
const ESTADO = path.join(ROOT, 'data', 'pinterest.json');
const estado = fs.existsSync(ESTADO) ? JSON.parse(fs.readFileSync(ESTADO, 'utf8')) : { pins: [], fotos: [] };
const salvar = () => fs.writeFileSync(ESTADO, JSON.stringify(estado, null, 2) + '\n');
const C = { de: '#ff7a8c', para: '#c42d5b', destaque: '#ffe3b0', ...(config.capa || {}) };
const catName = s => (config.categories || []).find(c => c.slug === s)?.name || s;
const site = config.siteUrl.replace(/\/$/, '');
const urlArtigo = p => `${site}/${p.slug}/`;

// ---------- foto vertical do Pixabay ----------
async function fotoPixabay(p) {
  if (process.env.PIN_FOTO_TESTE) return { id: 0, por: 'teste', pagina: '', dados: fs.readFileSync(process.env.PIN_FOTO_TESTE).toString('base64') }; // só para testar o visual
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return null;
  const reserva = { treino: 'woman workout', estilo: 'fitness fashion woman', cuidados: 'skincare woman' }[p.category] || 'fitness woman';
  const buscas = [[p.keyword, 'pt'], [String(p.keyword || '').split(' ').slice(0, 2).join(' '), 'pt'], ...(p.tags || []).slice(0, 2).map(t => [t, 'pt']), [reserva, 'en']];
  for (const [q, lang] of buscas) {
    if (!q) continue;
    try {
      const r = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&lang=${lang}&image_type=photo&orientation=vertical&safesearch=true&min_height=1400&per_page=40&order=popular`, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) continue;
      const ph = ((await r.json()).hits || []).find(h => !estado.fotos.includes(h.id) && h.imageHeight >= h.imageWidth * 1.2);
      if (!ph) continue;
      const img = await fetch(ph.largeImageURL, { signal: AbortSignal.timeout(60000) });
      if (!img.ok) continue;
      return { id: ph.id, por: ph.user, pagina: ph.pageURL, dados: Buffer.from(await img.arrayBuffer()).toString('base64') };
    } catch {}
  }
  return null;
}

// ---------- imagem do pin (HTML "fotografado" pelo Chrome, como as capas) ----------
function navegador() {
  const cands = [process.env.CHROME, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
  for (const c of cands) if (c.includes('/') ? fs.existsSync(c) : spawnSync('which', [c]).status === 0) return c;
  throw new Error('Chrome não encontrado (defina a variável CHROME).');
}
const logo = `data:image/svg+xml;base64,${fs.readFileSync(path.join(ROOT, 'assets', 'logo.svg')).toString('base64')}`;

function html(p, foto) {
  const t = p.seoTitle && p.seoTitle.length < p.title.length ? p.seoTitle : p.title; // o título curto (SEO), quando houver
  const fs_ = t.length > 70 ? 70 : t.length > 50 ? 80 : 92;
  const fundo = foto ? `url(data:image/jpeg;base64,${foto.dados}) center/cover` : `linear-gradient(160deg, ${C.de}, ${C.para})`;
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Plus+Jakarta+Sans:wght@600;800&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
body{width:${W}px;height:${H}px;overflow:hidden;font-family:"Plus Jakarta Sans","Segoe UI",Arial,sans-serif;color:#fff;background:${fundo}}
.vela{position:absolute;inset:0;background:linear-gradient(180deg,rgba(29,24,32,.35) 0%,rgba(29,24,32,0) 22%,rgba(29,24,32,0) 42%,rgba(29,24,32,.82) 68%,rgba(29,24,32,.94) 100%)}
.marca{position:absolute;top:56px;left:56px;display:flex;align-items:center;gap:14px;background:rgba(255,255,255,.94);color:#1d1820;padding:14px 26px 14px 16px;border-radius:999px;font-family:"DM Serif Display",Georgia,serif;font-size:34px}
.marca img{width:46px;height:46px}
.marca em{font-style:italic;color:${C.para}}
.txt{position:absolute;left:64px;right:64px;bottom:96px}
.cat{display:inline-block;font-size:24px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;background:${C.destaque};color:#2a1a12;padding:10px 22px;border-radius:999px}
h1{font-family:"DM Serif Display",Georgia,serif;font-weight:400;font-size:${fs_}px;line-height:1.06;margin:28px 0 30px;text-shadow:0 2px 18px rgba(0,0,0,.25)}
.cta{display:inline-block;font-size:30px;font-weight:800;background:${C.para};padding:18px 30px;border-radius:16px}
.url{margin-top:26px;font-size:22px;font-weight:600;opacity:.85}
</style></head><body><div class="vela"></div>
<div class="marca"><img src="${logo}" alt="">${esc(config.siteName).replace(/ no /, ' <em>no</em> ')}</div>
<div class="txt"><span class="cat">${esc(catName(p.category))}</span><h1>${esc(t)}</h1><span class="cta">Leia o guia completo →</span><div class="url">${esc(site.replace(/^https?:\/\//, ''))}</div></div>
</body></html>`;
}

function fotografar(p, foto) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-'));
  fs.writeFileSync(path.join(tmp, 'pin.html'), html(p, foto));
  const exe = navegador(), png = path.join(tmp, 'pin.png');
  for (const modo of ['--headless=new', '--headless']) {
    spawnSync(exe, [modo, `--user-data-dir=${path.join(tmp, 'perfil')}`, '--no-first-run', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--force-device-scale-factor=1',
      `--window-size=${W},${H}`, '--virtual-time-budget=10000', `--screenshot=${png}`, pathToFileURL(path.join(tmp, 'pin.html')).href], { cwd: tmp, timeout: 120000, stdio: 'ignore' });
    if (fs.existsSync(png)) break;
  }
  if (!fs.existsSync(png)) throw new Error('não consegui gerar a imagem do pin');
  return { png, tmp };
}

// ---------- API do Pinterest ----------
const API = process.env.PINTEREST_SANDBOX ? 'https://api-sandbox.pinterest.com/v5' : 'https://api.pinterest.com/v5';
async function pinApi(metodo, rota, corpo, token) {
  const r = await fetch(API + rota, { method: metodo, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(60000) });
  const txt = await r.text();
  if (!r.ok) throw new Error(`Pinterest HTTP ${r.status}: ${txt.slice(0, 300)}`);
  return txt ? JSON.parse(txt) : {};
}
async function tokenPinterest() {
  const { PINTEREST_APP_ID: id, PINTEREST_APP_SECRET: sec, PINTEREST_REFRESH_TOKEN: ref } = process.env;
  const r = await fetch('https://api.pinterest.com/v5/oauth/token', {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: { Authorization: 'Basic ' + Buffer.from(`${id}:${sec}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: ref, scope: 'boards:read,boards:write,pins:read,pins:write' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Pinterest não renovou o acesso (HTTP ${r.status}): ${JSON.stringify(j).slice(0, 200)}`);
  return j.access_token;
}
async function quadro(token) {
  if (process.env.PINTEREST_BOARD_ID) return process.env.PINTEREST_BOARD_ID;
  const j = await pinApi('GET', '/boards?page_size=100', null, token);
  const b = (j.items || []).find(b => /glam/i.test(b.name)) || (j.items || [])[0];
  if (!b) throw new Error('nenhum quadro encontrado: crie um quadro "Glam no Treino" no Pinterest');
  return b.id;
}

function descricao(p) {
  const tags = (p.tags || []).slice(0, 3).map(t => '#' + t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '')).filter(t => t.length > 2);
  return `${p.description} Leia o guia completo no ${config.siteName}. ${tags.join(' ')}`.slice(0, 500);
}

// ---------- principal ----------
const temChaves = ['PINTEREST_APP_ID', 'PINTEREST_APP_SECRET', 'PINTEREST_REFRESH_TOKEN'].every(k => process.env[k]);
if (!PREVIA && !temChaves) { console.log('Pinterest: sem chaves, nada a fazer.'); process.exit(0); }

const feitos = new Set(estado.pins.map(x => x.slug));
const agora = Date.now();
const fila = readPosts().filter(p => !feitos.has(p.slug) && new Date(p.date).getTime() <= agora).slice(0, MAX);
if (!fila.length) { console.log('Pinterest: nenhum artigo novo.'); process.exit(0); }

let token, board;
if (!PREVIA) { token = await tokenPinterest(); board = await quadro(token); }

for (const p of fila) {
  // Só fixa artigo que já está no ar (o Pinterest visita o link).
  if (!PREVIA) { const r = await fetch(urlArtigo(p), { method: 'HEAD', signal: AbortSignal.timeout(20000) }).catch(() => null); if (!r?.ok) { console.log(`Ainda não está no ar, fica para a próxima: ${p.slug}`); continue; } }
  const foto = await fotoPixabay(p);
  const { png, tmp } = fotografar(p, foto);
  if (PREVIA) {
    const dest = path.join(process.env.PIN_PREVIA_DIR || os.tmpdir(), `pin-${p.slug}.png`);
    fs.copyFileSync(png, dest); fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`Prévia: ${dest}${foto ? ` (foto Pixabay de ${foto.por})` : ' (sem foto: fundo desenhado)'}`);
    continue;
  }
  try {
    const pin = await pinApi('POST', '/pins', {
      board_id: board,
      title: p.title.slice(0, 100),
      description: descricao(p),
      link: `${urlArtigo(p)}?utm_source=pinterest&utm_medium=social`,
      alt_text: (p.photo?.alt || p.title).slice(0, 500),
      media_source: { source_type: 'image_base64', content_type: 'image/png', data: fs.readFileSync(png).toString('base64') },
    }, token);
    estado.pins.push({ slug: p.slug, pin: pin.id, data: new Date().toISOString(), foto: foto ? { id: foto.id, por: foto.por, pagina: foto.pagina } : null });
    if (foto) estado.fotos.push(foto.id);
    salvar();
    console.log(`Pin publicado: ${p.title} → ${pin.id}`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
