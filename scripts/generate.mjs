// Escreve um novo guia por execução (o GitHub roda 4 vezes por dia).
// Tema: as categorias se revezam (Treino → Estilo → Cuidados). Primeiro olha as buscas em alta no Google Trends (Brasil);
// se nenhuma combinar, usa uma lista de dúvidas de compra. Nunca repete um assunto já publicado.
// Produtos: só os cadastrados em data/produtos.json (links gerados no painel de afiliados do Mercado Livre).
//   node scripts/generate.mjs        -> escreve um guia
//   node scripts/generate.mjs --dry  -> só mostra o que escolheria
import fs from 'node:fs';
import { conformidade } from './conformidade.mjs';
import path from 'node:path';
import { ROOT, config, slugify, serializeFrontmatter, readPosts, brazilNowIso } from './lib.mjs';
import { askAI, parseJson } from './ia.mjs';

const DRY = process.argv.includes('--dry');
const STATE_FILE = path.join(ROOT, 'data', 'state.json');
const POSTS_DIR = path.join(ROOT, 'content', 'posts');
const FOTOS_DIR = path.join(ROOT, 'content', 'fotos');
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; GlamNoTreinoBot/1.0)' };
const CATS = config.categories.map(c => c.slug);
const catName = s => config.categories.find(c => c.slug === s)?.name || s;

const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {};
state.used ||= []; state.photos ||= []; state.trends ||= [];
const posts = readPosts();
const produtos = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'produtos.json'), 'utf8')).filter(p => p.id && p.url && p.active !== false && /^https:\/\/meli\.la\//.test(p.url));
// TRAVA: todo guia precisa sair com produtos do catálogo (data/produtos.json). Sem produto, nada é publicado.
const MIN_PRODUTOS = 1;
const idsValidos = body => [...new Set([...String(body).matchAll(/\[\[produto:([\w-]+)\]\]/g)].map(m => m[1]).filter(id => produtos.some(x => x.id === id)))];

// ---------------- tema repetido ----------------
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ');
const STOP = new Set('a o as os um uma uns umas de da do das dos em na no nas nos para pra pro por com sem e ou que como qual quais vs x seu sua seus suas voce mais menos ser ter vale pena'.split(' '));
const FILLER = new Set('melhor melhores guia dica dicas completo completa facil faceis simples rapido rapida ideal ideais certo certa escolher escolha comprar 2025 2026 2027 jeito passo'.split(' '));
const stem = w => w.length > 4 && w.endsWith('oes') ? w.slice(0, -3) + 'ao' : w.length > 4 && w.endsWith('ais') ? w.slice(0, -2) + 'l' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const words = s => new Set(norm(s).split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
const tWords = s => new Set([...words(s)].map(stem).filter(w => !FILLER.has(w)));
function similar(a, b) { const A = tWords(a), B = tWords(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(2, Math.min(A.size, B.size)); }
const sameAs = t => posts.find(p => similar(p.title, t) >= 0.6 || similar(p.keyword || '', t) >= 0.67 || similar(p.topic || '', t) >= 0.67);

const strip = s => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&#039;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
async function get(url, ms = 25000) {
  try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms), redirect: 'follow' }); return r.ok ? await r.text() : ''; } catch { return ''; }
}
const NOKEY = !process.env.GEMINI_API_KEY;
const ai = async (sys, user, o) => NOKEY ? '{}' : askAI(sys, user, o);
const today = () => brazilNowIso().slice(0, 10);

// ---------------- pautas ----------------
// Dúvidas reais de quem está perto de comprar. A IA transforma uma delas num tema específico e novo.
const SEEDS = {
  treino: ['como montar uma academia em casa com pouco dinheiro', 'halteres para treinar em casa: qual peso escolher', 'treino com elástico para iniciantes', 'kettlebell para iniciantes', 'esteira para casa: o que observar', 'bicicleta ergométrica para casa', 'treino de glúteos em casa', 'colchonete ou tapete de yoga', 'corda de pular para emagrecer com saúde', 'treino de 20 minutos em casa', 'caneleira: como usar no treino', 'banco de supino para casa', 'mini band para treino de pernas', 'barra fixa de porta', 'roda abdominal para iniciantes', 'step para treino aeróbico em casa', 'treino funcional em casa', 'pilates em casa com bola', 'rolo de liberação miofascial', 'treino para quem trabalha sentado', 'como começar a correr', 'treino de braço com halteres', 'garrafa térmica para academia', 'luvas de academia vale a pena', 'organizar a academia em casa em espaço pequeno', 'creatina: o que é e como escolher', 'whey protein para iniciantes: o que observar no rótulo', 'shakeira e suplementos na rotina de treino', 'kit de pilates e yoga para casa', 'bosu e treino de equilíbrio'],
  estilo: ['legging que não fica transparente', 'como escolher top de academia pelo tipo de impacto', 'tênis para caminhada: o que observar', 'tênis de corrida para iniciantes', 'tênis para musculação', 'conjunto fitness feminino: como montar looks', 'shorts de academia que não sobe', 'como acertar o tamanho de roupa fitness comprando online', 'bermuda de compressão', 'meia de compressão para corrida', 'mochila para academia', 'look de academia para o calor', 'roupa de academia para o frio', 'macaquinho fitness', 'camiseta dry fit: como escolher', 'bolsa para levar à academia e ao trabalho', 'look athleisure para o dia a dia', 'tênis para crossfit', 'como lavar roupa de academia para durar mais', 'top com bojo ou sem bojo', 'legging cintura alta', 'jaqueta corta-vento para corrida', 'boné e viseira para corrida', 'look de pilates e yoga', 'chinelo e slide pós-treino'],
  cuidados: ['skincare para quem treina', 'protetor solar para atividade ao ar livre', 'como cuidar do cabelo depois do treino', 'shampoo a seco para o pós-treino', 'maquiagem que resiste ao suor', 'desodorante para quem treina', 'hidratante corporal pós-treino', 'cuidados com a pele depois da academia', 'como evitar espinhas causadas pelo suor', 'kit de higiene para a bolsa da academia', 'cuidados com os pés de quem corre', 'protetor labial com FPS para esportes', 'penteados práticos para treinar', 'toalha de microfibra para academia', 'escova secadora para o pós-treino', 'cuidado com as mãos de quem faz musculação', 'massageador para relaxar depois do treino', 'banho relaxante pós-treino', 'skincare masculino para quem treina', 'como proteger o cabelo do sol e da piscina', 'água micelar e limpeza da pele antes do treino', 'cuidados com unhas para quem treina', 'garrafa e hidratação no dia a dia', 'sono e recuperação: rotina noturna de autocuidado', 'perfume e body splash para depois da academia'],
};

async function trendsBR() {
  const xml = await get('https://trends.google.com/trending/rss?geo=BR');
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const it = m[1], g = t => strip((it.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1]);
    return { query: g('title'), traffic: g('ht:approx_traffic'), news: [...it.matchAll(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/g)].map(n => strip(n[1])).slice(0, 2) };
  }).filter(t => t.query && !sameAs(t.query) && !state.trends.some(x => norm(x.q) === norm(t.query)));
}

// ---------------- prompts ----------------
const VOICE = `Você escreve para o ${config.siteName} ("${config.tagline}"), um site brasileiro de guias de treino, estilo fitness e cuidados de beleza para quem vive em movimento (público principal: mulheres e homens de 20 a 45 anos).
Tom: próximo, animado e confiável, como uma amiga que entende do assunto. Português do Brasil, frases curtas, "você".
Nunca: promessas milagrosas ("perca 5 kg em 7 dias"), dietas restritivas, indicação de remédios, diagnósticos, culpa ou body shaming, clickbait que não entrega.
Suplementos (creatina, whey, colágeno etc.) podem aparecer, com estas regras: nunca prometa efeitos ("ganha massa", "emagrece", "cura"); nunca indique dose — diga para seguir a recomendação do rótulo; sempre recomende conversar com nutricionista ou médico antes de usar; nada de termogênicos, pré-treinos estimulantes ou produtos para emagrecer.
Regras do programa de afiliados (obrigatórias):
- NÃO compare produtos entre si nem com marcas concorrentes (nada de "X vs Y", "o produto A é melhor que o B", rankings de marcas).
- Sobre um produto, só diga o que está nos dados dele fornecidos aqui; não invente características, avaliações ou resultados.
- Não cite preços nem promoções no texto (mudam todo dia); diga para conferir o preço atual no anúncio.`;
const CAT_LIST = config.categories.map(c => `- ${c.slug}: ${c.description}`).join('\n');
const prodBlock = list => list.length ? list.map(p => `- id "${p.id}" [${p.category}] ${p.name}${(p.highlights || []).length ? ` — ${p.highlights.join('; ')}` : ''}${(p.tags || []).length ? ` (tags: ${p.tags.join(', ')})` : ''}`).join('\n') : '(nenhum produto cadastrado ainda)';

const SYSTEM_WRITE = `${VOICE}
Escreva UM guia completo e otimizado para SEO. Responda SOMENTE com JSON válido:
{
 "title": "título H1 natural e específico, com a palavra-chave, até 70 caracteres",
 "seoTitle": "title tag até 60 caracteres, com a palavra-chave",
 "description": "meta description de 130-155 caracteres, com a palavra-chave, que responde à busca e convida ao clique",
 "keyword": "palavra-chave principal", "keywords": ["4-6 palavras-chave secundárias"],
 "takeaways": ["3-4 pontos do resumo rápido"],
 "body": "o guia em Markdown (sem H1)",
 "faq": [{"q": "pergunta real que as pessoas buscam", "a": "resposta de 2-4 frases"}],
 "products": ["ids dos produtos citados no body, na ordem"],
 "photoQuery": "2-4 palavras EM INGLÊS para buscar uma foto bonita e realista (pessoas treinando, looks, skincare; sem texto, sem marcas)",
 "imageAlt": "texto alternativo da foto em português (até 120 caracteres) com a palavra-chave",
 "tags": ["3-6 tags de produto/tema"]
}
Regras do body:
- O primeiro parágrafo (2-3 frases) responde direto à busca e contém a palavra-chave. Depois, um parágrafo curto de por que isso importa.
- Seções H2 (##) claras, com H3 (###) quando ajudar; parágrafos curtos; pelo menos uma lista; uma tabela em Markdown quando ajudar a organizar critérios (ex.: "o que observar" × "por quê"), nunca comparando marcas.
- Um H2 do tipo "Como escolher" ou "O que observar antes de comprar" com critérios práticos; em roupas e calçados, inclua dicas de como acertar o tamanho.
- Exemplos do dia a dia e uma seção prática ("como usar", "treino sugerido", "rotina").
- Produtos (OBRIGATÓRIO): insira de 1 a 3 marcadores [[produto:ID]] em linhas próprias, logo depois do parágrafo que explica por que aquele tipo de produto é útil. Use SOMENTE ids da lista fornecida. Não descreva o produto além dos dados fornecidos. Guia sem marcador de produto não é publicado.
- 2 a 4 links internos naturais, SOMENTE para os artigos relacionados fornecidos, no formato [texto](/slug/).
- Feche com uma seção curta e motivadora (sem "Conclusão" como título), sem empurrar venda.
- Não coloque FAQ, avisos legais ou lista de fontes dentro do body (o site adiciona).
- 4-5 perguntas no FAQ. Entre 900 e 1400 palavras.`;

function relatedBlock(category) {
  const rel = [...posts.filter(p => p.category === category), ...posts.filter(p => p.category !== category)].slice(0, 12);
  return rel.length ? rel.map(p => `- ${p.title} → /${p.slug}/`).join('\n') : '(nenhum ainda, pule os links internos)';
}

// ---------------- foto (Pixabay; Pexels como alternativa) ----------------
async function savePhoto(u, slug) {
  const img = await fetch(u, { signal: AbortSignal.timeout(60000) });
  if (!img.ok) return false;
  fs.mkdirSync(FOTOS_DIR, { recursive: true });
  fs.writeFileSync(path.join(FOTOS_DIR, `${slug}.jpg`), Buffer.from(await img.arrayBuffer()));
  return true;
}
async function pixabay(q, slug) {
  const r = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(process.env.PIXABAY_API_KEY)}&q=${encodeURIComponent(q)}&image_type=photo&orientation=horizontal&safesearch=true&min_width=1200&per_page=30&order=popular`, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) { console.warn(`Pixabay HTTP ${r.status}`); return null; }
  const ph = ((await r.json()).hits || []).find(p => !state.photos.includes(`pb${p.id}`) && p.imageWidth > p.imageHeight * 1.2);
  if (!ph || !(await savePhoto(ph.largeImageURL, slug))) return null;
  state.photos.push(`pb${ph.id}`);
  return { by: ph.user, pageUrl: ph.pageURL, source: 'Pixabay' };
}
async function pexels(q, slug) {
  const r = await fetch(`https://api.pexels.com/v1/search?orientation=landscape&size=large&per_page=20&query=${encodeURIComponent(q)}`, { headers: { Authorization: process.env.PEXELS_API_KEY }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) { console.warn(`Pexels HTTP ${r.status}`); return null; }
  const ph = ((await r.json()).photos || []).find(p => !state.photos.includes(p.id));
  if (!ph || !(await savePhoto(ph.src.landscape, slug))) return null;
  state.photos.push(ph.id);
  return { by: ph.photographer, pageUrl: ph.url, source: 'Pexels' };
}
async function photo(query, slug, category) {
  const fontes = [process.env.PIXABAY_API_KEY && pixabay, process.env.PEXELS_API_KEY && pexels].filter(Boolean);
  if (!fontes.length) { console.log('Sem chave de fotos (PIXABAY_API_KEY): será usada uma capa desenhada.'); return null; }
  const fallback = { treino: 'woman workout home', estilo: 'fitness outfit sneakers', cuidados: 'skincare woman' }[category] || 'fitness woman';
  for (const f of fontes) for (const q of [query, query.split(' ').slice(0, 2).join(' '), fallback]) {
    try { const r = await f(q, slug); if (r) return r; } catch (e) { console.warn(`Foto: ${e.message}`); }
  }
  return null;
}

// ---------------- planejamento ----------------
function nextCategory() {
  const last = state.lastCategory;
  return CATS[(CATS.indexOf(last) + 1) % CATS.length];
}
async function plan(category, tries = 0) {
  const seeds = SEEDS[category].filter(s => !state.used.includes(s) && !sameAs(s));
  const trends = tries === 0 ? (await trendsBR()).slice(0, 25) : [];
  const prods = produtos.filter(p => p.category === category);
  if (!prods.length) { console.log(`Trava de produtos: a categoria "${category}" não tem produtos no catálogo.`); return null; }
  if (NOKEY) {
    const s = seeds[0] || SEEDS[category][0];
    return { category, topic: s, keyword: s, angle: '(teste sem IA)', seed: s, products: prods.slice(0, 2).map(p => p.id) };
  }
  const r = parseJson(await ai(`${VOICE}\nVocê é a editora que planeja o próximo guia. Responda SOMENTE com JSON.`, `Categoria desta vez: ${category} (${catName(category)}).
Categorias do site:
${CAT_LIST}

Buscas em alta no Google agora (Brasil) — use uma SOMENTE se tiver relação clara com treino, roupa/tênis fitness ou beleza/autocuidado de quem treina (nada de notícias, política, futebol, celebridades sem ligação com o tema, doenças ou remédios):
${trends.map((t, i) => `[T${i}] ${t.query}${t.traffic ? ` (${t.traffic} buscas)` : ''}${t.news.length ? ` — ${t.news.join(' | ')}` : ''}`).join('\n') || '(nenhuma)'}

Dúvidas de compra desta categoria ainda não usadas:
${seeds.slice(0, 25).map((s, i) => `[S${i}] ${s}`).join('\n') || '(acabaram: crie um tema novo e específico da categoria)'}

Já publicado no site (NÃO repita o mesmo assunto, nem com outras palavras, plural/singular ou variação do mesmo produto, treino ou cuidado):
${posts.slice(0, 80).map(p => `- ${p.title} (palavra-chave: ${p.keyword || ''})`).join('\n') || '- (nada ainda)'}

Produtos disponíveis nesta categoria:
${prodBlock(prods)}

Escolha o tema do próximo guia. OBRIGATÓRIO: o tema precisa combinar com pelo menos 1 produto da lista acima (o guia vai mostrar esses produtos). Entre os temas que combinam com produtos, prefira uma busca em alta; senão, uma dúvida de compra específica com boa chance de busca no Google.
JSON: {"source": "T3" ou "S5" ou "novo", "topic": "tema do guia", "keyword": "palavra-chave principal como as pessoas buscam no Google", "angle": "o que o guia precisa responder", "products": ["ids de produtos da lista que combinam, até 3"], "format": "guide"}`, { temperature: 0.5 }));
  if (!r.topic || !r.keyword) { console.log('A IA não sugeriu um tema.'); return null; }
  const dup = sameAs(r.keyword) || sameAs(r.topic);
  if (dup) {
    console.log(`"${r.keyword}" repete o assunto de "${dup.title}"; escolhendo outro.`);
    const m = /^S(\d+)$/.exec(r.source || ''); if (m && seeds[+m[1]]) state.used.push(seeds[+m[1]]);
    return tries < 3 ? plan(category, tries + 1) : null;
  }
  const okProds = (r.products || []).filter(id => prods.some(p => p.id === id));
  if (okProds.length < MIN_PRODUTOS) {
    console.log(`Trava de produtos: "${r.keyword}" não tem produto do catálogo; escolhendo outro tema.`);
    return tries < 3 ? plan(category, tries + 1) : null;
  }
  const t = /^T(\d+)$/.exec(r.source || '') ? trends[+r.source.slice(1)] : null;
  const s = /^S(\d+)$/.exec(r.source || '') ? seeds[+r.source.slice(1)] : null;
  return { category, topic: r.topic, keyword: r.keyword, angle: r.angle, trend: t ? { query: t.query, traffic: t.traffic, date: today() } : null, seed: s, products: (r.products || []).filter(id => prods.some(p => p.id === id)) };
}

// ---------------- SEO ----------------
const hasKw = (text, kw) => { const t = norm(text); return [...words(kw)].every(w => t.includes(w)); };
const firstPara = body => (body.split(/\n\s*\n/).find(x => x.trim() && !/^#|^\[\[/.test(x.trim())) || '');
function seoProblems(a) {
  const pr = [];
  if (!hasKw(a.title, a.keyword)) pr.push(`o título H1 precisa conter a palavra-chave "${a.keyword}"`);
  if (a.title.length > 70) pr.push(`o título tem ${a.title.length} caracteres (máx. 70)`);
  if (!a.seoTitle || a.seoTitle.length > 60 || !hasKw(a.seoTitle, a.keyword)) pr.push(`seoTitle precisa da palavra-chave e no máximo 60 caracteres (agora ${(a.seoTitle || '').length})`);
  if (!a.description || a.description.length < 120 || a.description.length > 160 || !hasKw(a.description, a.keyword)) pr.push(`description precisa da palavra-chave e de 120-160 caracteres (agora ${(a.description || '').length})`);
  if (!hasKw(firstPara(a.body), a.keyword)) pr.push('o primeiro parágrafo precisa conter a palavra-chave de forma natural');
  return pr;
}
async function seoCheck(a) {
  for (let i = 0; i < 2; i++) {
    const pr = seoProblems(a);
    if (!pr.length) return;
    console.log(`Ajuste de SEO: ${pr.join('; ')}`);
    const fix = parseJson(await ai(`${VOICE}\nVocê revisa SEO. Responda SOMENTE com JSON.`, `Palavra-chave: "${a.keyword}"\nProblemas: ${pr.join('; ')}\n\nTítulo: ${a.title}\nseoTitle: ${a.seoTitle}\nDescription: ${a.description}\nPrimeiro parágrafo: ${firstPara(a.body)}\n\nCorrija SÓ o necessário. JSON: {"title": "...", "seoTitle": "...", "description": "...", "firstParagraph": "..."}`, { temperature: 0.2 }));
    if (fix.title) a.title = fix.title;
    if (fix.seoTitle) a.seoTitle = fix.seoTitle;
    if (fix.description) a.description = fix.description;
    if (fix.firstParagraph && !hasKw(firstPara(a.body), a.keyword)) a.body = a.body.replace(firstPara(a.body), fix.firstParagraph);
  }
  if (a.seoTitle && a.seoTitle.length > 60) a.seoTitle = a.seoTitle.slice(0, 60).replace(/\s+\S*$/, '');
}


// ---------------- revisão de conformidade (regras do programa de afiliados e de saúde) ----------------
// Cada regra: nome legível + expressão. Se algo aparecer, a IA reescreve só o trecho; se continuar, o artigo NÃO é publicado.
async function revisaConformidade(a) {
  const partes = () => [
    ...a.body.split(/\n{2,}/).map((t, i) => ({ t, set: v => { const ps = a.body.split(/\n{2,}/); ps[i] = v; a.body = ps.join('\n\n'); } })),
    { t: a.title, set: v => { a.title = v; } }, { t: a.seoTitle || '', set: v => { a.seoTitle = v; } }, { t: a.description, set: v => { a.description = v; } },
  ];
  for (let rodada = 0; rodada < 2; rodada++) {
    const ruins = partes().filter(x => x.t && conformidade(x.t).length);
    if (!ruins.length) break;
    console.log(`Revisão de conformidade: ${[...new Set(ruins.flatMap(x => conformidade(x.t)))].join(', ')} (${ruins.length} trecho(s))`);
    const fix = parseJson(await ai(`${VOICE}\nVocê é revisora. Reescreva cada trecho mantendo o sentido e o formato markdown, mas removendo o problema indicado. Não cite preços, não compare produtos, não indique doses (diga "siga a recomendação do rótulo e converse com um nutricionista ou médico"), não prometa resultados. Mantenha marcadores [[produto:...]] intactos. Responda SOMENTE com JSON.`,
      `Trechos:\n${ruins.map((x, i) => `#${i + 1} [problema: ${conformidade(x.t).join(', ')}]\n${x.t}`).join('\n\n')}\n\nJSON: {"trechos": ["texto corrigido do #1", "texto corrigido do #2", ...]}`, { temperature: 0.2 }));
    (fix.trechos || []).forEach((v, i) => { if (ruins[i] && typeof v === 'string' && v.trim()) ruins[i].set(v.trim()); });
  }
  // Perguntas, respostas e resumo: o que ainda tiver problema é descartado.
  a.faq = (a.faq || []).filter(f => !conformidade(`${f.q} ${f.a}`).length);
  a.takeaways = (a.takeaways || []).filter(t => !conformidade(t).length);
  const sobrou = conformidade([a.title, a.seoTitle, a.description, a.body].join('\n'));
  if (sobrou.length) { console.warn(`Artigo bloqueado na revisão de conformidade: ${sobrou.join(', ')}. Nada publicado.`); return false; }
  return true;
}

// ---------------- principal ----------------
async function main() {
  let category = nextCategory();
  let p = await plan(category);
  for (let i = 1; !p && i < CATS.length; i++) {
    category = CATS[(CATS.indexOf(category) + 1) % CATS.length];
    console.log(`Tentando a categoria "${category}".`);
    p = await plan(category);
  }
  if (!p) { console.log('Nada publicado desta vez.'); if (!DRY && !NOKEY) { state.lastCategory = category; fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1)); } return; }
  console.log(`Tema [${category}]: ${p.topic}\n  palavra-chave: ${p.keyword}\n  ângulo: ${p.angle}${p.trend ? `\n  em alta no Google: ${p.trend.query}` : ''}\n  produtos: ${p.products.join(', ') || '(nenhum)'}`);
  if (DRY || NOKEY) { console.log('(teste: nada foi salvo)'); return; }

  const prods = produtos.filter(x => x.category === category);
  const a = parseJson(await ai(SYSTEM_WRITE, `Tema: ${p.topic}
Palavra-chave principal: ${p.keyword}
O que o guia precisa responder: ${p.angle}
Categoria: ${catName(category)}
${p.trend ? `Contexto: "${p.trend.query}" está entre as buscas em alta no Google Brasil hoje.\n` : ''}
Produtos que você pode inserir (use só estes ids; prefira estes: ${p.products.join(', ') || 'nenhum'}):
${prodBlock(prods)}

Artigos relacionados para links internos:
${relatedBlock(category)}`, { temperature: 0.6 }));
  if (!a.title || !a.body || a.body.length < 2500) { console.warn('A IA não devolveu um guia completo; nada publicado.'); return; }
  a.keyword ||= p.keyword;
  // Segurança: só links internos que existem e marcadores de produtos que existem.
  const slugs = new Set(posts.map(x => x.slug));
  a.body = a.body.replace(/\[([^\]]+)\]\((\/[^)\s]*|https?:\/\/[^)\s]+)\)/g, (m, t, u) => u.startsWith('/') && slugs.has(u.replace(/^\/|\/$/g, '')) ? m : t)
    .replace(/\[\[produto:([\w-]+)\]\]/g, (m, id) => produtos.some(x => x.id === id) ? m : '');
  if (idsValidos(a.body).length < MIN_PRODUTOS) {
    console.log('Trava de produtos: o guia veio sem produto; pedindo para inserir.');
    const fix = parseJson(await ai(`${VOICE}\nVocê é editora. Responda SOMENTE com JSON.`, `Este guia precisa mostrar de 1 a 3 produtos do catálogo. Escolha os ids que combinam (prefira: ${p.products.join(', ')}) e diga depois de qual parágrafo inserir cada um (copie as primeiras palavras do parágrafo, exatamente).\n\nProdutos:\n${prodBlock(prods)}\n\nGuia:\n${a.body}\n\nJSON: {"inserir": [{"id": "...", "depoisDe": "primeiras palavras do parágrafo"}]}`, { temperature: 0.2 }));
    let ps = a.body.split(/\n{2,}/);
    for (const x of fix.inserir || []) {
      if (!produtos.some(y => y.id === x.id && y.category === category) || !x.depoisDe) continue;
      const i = ps.findIndex(t => !/^#/.test(t.trim()) && t.trim().startsWith(String(x.depoisDe).trim().slice(0, 40)));
      if (i >= 0) ps.splice(i + 1, 0, `[[produto:${x.id}]]`);
    }
    a.body = ps.join('\n\n');
  }
  await seoCheck(a);
  if (!(await revisaConformidade(a))) return;
  if (idsValidos(a.body).length < MIN_PRODUTOS) { console.warn('Guia bloqueado pela trava de produtos: nenhum produto do catálogo no texto. Nada publicado.'); return; }

  const slug = slugify(a.keyword).slice(0, 60).replace(/-+$/, '');
  if (posts.some(x => x.slug === slug)) { console.warn(`Já existe um artigo com o endereço /${slug}/; nada publicado.`); return; }
  const date = brazilNowIso();
  const ph = await photo(a.photoQuery || p.keyword, slug, category);
  const used = [...a.body.matchAll(/\[\[produto:([\w-]+)\]\]/g)].map(m => m[1]);
  const data = {
    title: a.title, seoTitle: a.seoTitle, description: a.description, slug, date, category, type: 'guide',
    keyword: a.keyword, keywords: a.keywords || [], topic: p.topic, takeaways: a.takeaways || [], faq: (a.faq || []).slice(0, 6),
    products: [...new Set([...used, ...(a.products || []), ...p.products])].filter(id => produtos.some(x => x.id === id)),
    tags: a.tags || [], ...(ph ? { photo: { ...ph, alt: a.imageAlt || a.title } } : {}), ...(p.trend ? { trend: p.trend } : {}),
  };
  fs.mkdirSync(POSTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(POSTS_DIR, `${date.slice(0, 10)}-${slug.slice(0, 40)}.md`), serializeFrontmatter(data, a.body));
  state.lastCategory = category;
  if (p.seed) state.used.push(p.seed);
  if (p.trend) state.trends.push({ q: p.trend.query, d: today() });
  state.trends = state.trends.slice(-300); state.photos = state.photos.slice(-2000);
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
  console.log(`Publicado: "${a.title}" (/${slug}/), ${a.body.split(/\s+/).length} palavras, ${data.products.length} produto(s)${ph ? `, foto de ${ph.by}` : ''}.`);
}

main().catch(e => { console.error(e); process.exitCode = 1; });
