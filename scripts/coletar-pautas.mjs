// Sistema de pautas — etapa 2: coleta dados de fontes OFICIAIS e gratuitas e alimenta data/pautas.json.
// Não gera artigo e não mexe no robô de publicação. Cada fonte sem chave é pulada e aparece como "sem chave".
//
//   Google Trends "em alta hoje" (RSS público)  → sem chave
//   Mercado Livre — mais buscados por categoria  → ML_CLIENT_ID + ML_CLIENT_SECRET
//   Google Search Console (buscas do próprio site) → GSC_SERVICE_ACCOUNT (JSON da conta de serviço)
//   Bing Webmaster (volume de buscas no Bing)     → BING_WEBMASTER_KEY
//
// Uso: node scripts/coletar-pautas.mjs   (depois rode node scripts/pautas.mjs para reavaliar)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, config, slugify } from './lib.mjs';
import { norm, igual, cluster, PROIBIDO, lerPautas, salvarPautas, hoje, posts } from './pautas.mjs';

const pautas = lerPautas();
const fontes = {};
const LIMITE_NOVAS = 8; // por fonte, por coleta: evita encher o banco de pautas fracas

const UA = { 'User-Agent': 'GlamNoTreino-pautas/1.0 (+' + config.siteUrl + ')' };
async function http(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { ...UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(30000) });
  const txt = await r.text();
  let json = null; try { json = JSON.parse(txt); } catch {}
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${txt.slice(0, 200)}`);
  return json ?? txt;
}

// Acha a pauta igual (ou cria uma nova, se couber no limite). Devolve null se o tema não serve.
function pauta(keyword, fonte, ctx) {
  const kw = String(keyword || '').trim().toLowerCase();
  if (kw.length < 3 || PROIBIDO.test(norm(kw))) return null;
  let p = pautas.find(x => igual(x.keyword, kw) >= 0.66);
  if (!p) {
    if (ctx.novas >= LIMITE_NOVAS) return null;
    p = { id: slugify(kw), keyword: kw, fonte: [], coletadoEm: hoje(), trends: null, volume: null, serp: null, angulo: '', status: 'nova' };
    if (pautas.some(x => x.id === p.id)) return null;
    pautas.push(p); ctx.novas++;
  }
  if (!p.fonte.includes(fonte)) p.fonte.push(fonte);
  return p;
}

// Já está coberto por um artigo publicado? Então não vira pauta nova.
const coberto = kw => posts.some(po => [po.keyword, ...(po.keywords || [])].some(k => igual(kw, k) >= 0.66));

async function rodar(nome, fn) {
  const ctx = { novas: 0 };
  try { const r = await fn(ctx); fontes[nome] = { status: r || 'ok', novas: ctx.novas }; }
  catch (e) { fontes[nome] = { status: 'erro: ' + String(e.message || e).slice(0, 160), novas: ctx.novas }; }
  console.log(`${nome}: ${fontes[nome].status}${ctx.novas ? ` (+${ctx.novas} pautas)` : ''}`);
}

// ---------- 1. Google Trends: em alta hoje no Brasil (RSS público, o mesmo que o gerador já usa) ----------
await rodar('Google Trends (em alta hoje)', async ctx => {
  const xml = await http('https://trends.google.com/trending/rss?geo=BR');
  const itens = [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => ({
    q: (m[1].match(/<title>([\s\S]*?)<\/title>/) || [])[1]?.trim(),
    trafego: (m[1].match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/) || [])[1]?.trim(),
  }));
  let doNicho = 0;
  for (const it of itens) {
    const cl = cluster(it.q);
    if (!cl || cl.pts < 2 || coberto(it.q)) continue; // só o que casa de verdade com a loja (o RSS traz muito futebol e famosos)
    const p = pauta(it.q, 'Google Trends — em alta hoje', ctx); if (!p) continue;
    p.trends = { ...(p.trends || {}), emAltaHoje: hoje(), trafego: it.trafego || null };
    doNicho++;
  }
  return `ok: ${itens.length} buscas em alta, ${doNicho} do nicho`;
});

// ---------- 2. Mercado Livre: termos mais buscados por categoria (API oficial) ----------
const ML_CATS = [
  ['MLB270215', 'Moda fitness'], ['MLB270216', 'Leggings'], ['MLB270229', 'Tops fitness'], ['MLB23332', 'Tênis'],
  ['MLB438178', 'Suplementos'], ['MLB1338', 'Fitness e musculação'], ['MLB199407', 'Cuidados com a pele'],
  ['MLB1263', 'Cuidados com o cabelo'], ['MLB1248', 'Maquiagem'], ['MLB29884', 'Manicure e pedicure'],
];
await rodar('Mercado Livre (mais buscados)', async ctx => {
  const { ML_CLIENT_ID: id, ML_CLIENT_SECRET: sec } = process.env;
  if (!id || !sec) return 'sem chave';
  const tok = await http('https://api.mercadolibre.com/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: sec }),
  });
  let lidas = 0, ultimoErro = null;
  for (const [cat, nome] of ML_CATS) {
    let lista; try { lista = await http(`https://api.mercadolibre.com/trends/MLB/${cat}`, { headers: { Authorization: `Bearer ${tok.access_token}` } }); } catch (e) { ultimoErro = e; continue; }
    lidas++;
    (Array.isArray(lista) ? lista : []).slice(0, 20).forEach((t, i) => {
      const kw = t.keyword; if (!kw || coberto(kw)) return;
      const cl = cluster(kw); if (!cl) return;
      // Só enriquece pautas existentes, ou cria nova para as 5 primeiras de cada categoria.
      const existe = pautas.find(x => igual(x.keyword, kw) >= 0.66);
      if (!existe && i >= 5) return;
      const p = pauta(kw, 'Mercado Livre — mais buscados', ctx); if (!p) return;
      if (!p.ml || i + 1 < p.ml.posicao) p.ml = { categoria: nome, posicao: i + 1, data: hoje() };
    });
  }
  if (!lidas && ultimoErro) throw ultimoErro;
  return `ok: ${lidas} de ${ML_CATS.length} categorias`;
});

// ---------- 3. Google Search Console: buscas em que o site já aparece (API oficial) ----------
async function googleToken(sa) {
  const agora = Math.floor(Date.now() / 1000);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const corpo = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/webmasters.readonly', aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 })}`;
  const jwt = `${corpo}.${crypto.createSign('RSA-SHA256').update(corpo).sign(sa.private_key, 'base64url')}`;
  const r = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  return r.access_token;
}
await rodar('Google Search Console', async ctx => {
  if (!process.env.GSC_SERVICE_ACCOUNT) return 'sem chave';
  const sa = JSON.parse(process.env.GSC_SERVICE_ACCOUNT);
  const tok = await googleToken(sa);
  const site = process.env.GSC_SITE || config.siteUrl.replace(/\/?$/, '/');
  const dia = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
  const r = await http(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ startDate: dia(31), endDate: dia(3), dimensions: ['query', 'page'], rowLimit: 1000 }),
  });
  const linhas = (r.rows || []).map(x => ({ busca: x.keys[0], pagina: x.keys[1].replace(config.siteUrl, ''), impressoes: x.impressions, cliques: x.clicks, posicao: Math.round(x.position * 10) / 10 }));
  // Buscas que já trazem o site entre a posição 8 e 30: reforçar o artigo existente.
  const melhorar = linhas.filter(x => x.posicao >= 8 && x.posicao <= 30 && x.impressoes >= 10).sort((a, b) => b.impressoes - a.impressoes).slice(0, 30);
  fs.writeFileSync(path.join(ROOT, 'data', 'search-console.json'), JSON.stringify({ data: hoje(), periodo: `${dia(31)} a ${dia(3)}`, total: linhas.length, melhorar, linhas: linhas.slice(0, 300) }, null, 2) + '\n');
  // Buscas que ninguém do site atende ainda → pauta nova (com as impressões que o site já tem nelas).
  for (const x of linhas.filter(x => x.impressoes >= 5 && !coberto(x.busca)).sort((a, b) => b.impressoes - a.impressoes)) {
    if (!cluster(x.busca)) continue;
    const p = pauta(x.busca, 'Google Search Console', ctx); if (!p) continue;
    p.gsc = { impressoes: x.impressoes, cliques: x.cliques, posicao: x.posicao, pagina: x.pagina, dias: 28, data: hoje() };
  }
  return `ok: ${linhas.length} buscas com impressões`;
});

// ---------- 4. Bing Webmaster: volume de buscas no Bing e buscas relacionadas (API oficial) ----------
await rodar('Bing Webmaster', async ctx => {
  const key = process.env.BING_WEBMASTER_KEY;
  if (!key) return 'sem chave';
  const fim = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), ini = new Date(Date.now() - 32 * 864e5).toISOString().slice(0, 10);
  const api = (m, q) => http(`https://ssl.bing.com/webmaster/api.svc/json/${m}?q=${encodeURIComponent(q)}&country=br&language=pt-BR&startDate=${ini}&endDate=${fim}&apikey=${key}`).then(r => r?.d);
  let medidas = 0, ultimoErro = null;
  const alvo = pautas.filter(p => p.status !== 'rejeitada' && !(typeof p.volume?.valor === 'number' && p.volume.data && (Date.now() - new Date(p.volume.data)) < 25 * 864e5)).slice(0, 40);
  for (const p of alvo) {
    const d = await api('GetKeyword', p.keyword).catch(e => { ultimoErro = e; return null; });
    if (!medidas && ultimoErro && alvo.indexOf(p) >= 2) throw ultimoErro; // chave ou formato errado: não insiste
    if (d && typeof d.Impressions === 'number') { p.volume = { valor: d.Impressions, fonte: 'Bing, buscas no Brasil em 30 dias', data: hoje() }; medidas++; }
  }
  // Relacionadas das 5 pautas mais promissoras (as que já têm produto e não repetem artigo).
  for (const p of pautas.filter(p => p.status === 'nova' && cluster(p.keyword)).slice(0, 5)) {
    const rel = await api('GetRelatedKeywords', p.keyword).catch(() => null);
    for (const k of (Array.isArray(rel) ? rel : []).sort((a, b) => b.Impressions - a.Impressions).slice(0, 5)) {
      if (!k.Query || coberto(k.Query) || !cluster(k.Query)) continue;
      const n = pauta(k.Query, 'Bing — buscas relacionadas', ctx); if (!n) continue;
      if (typeof k.Impressions === 'number') n.volume = { valor: k.Impressions, fonte: 'Bing, buscas no Brasil em 30 dias', data: hoje() };
    }
  }
  return `ok: volume medido em ${medidas} de ${alvo.length} pautas`;
});

salvarPautas(pautas);
fs.writeFileSync(path.join(ROOT, 'data', 'coleta.json'), JSON.stringify({ data: hoje(), fontes }, null, 2) + '\n');
console.log(`Banco de pautas: ${pautas.length}`);
