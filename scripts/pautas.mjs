// Sistema de pautas — etapa 1: avalia as pautas de data/pautas.json com regras fixas e transparentes.
// Não gera artigo, não chama IA, não acessa a internet e não mexe no robô de publicação.
//
//   node scripts/pautas.mjs                      → avalia tudo e grava pautas/avaliacao.md e data/pautas-avaliacao.json
//   node scripts/pautas.mjs adicionar "palavra-chave" [--fonte "..."] [--angulo "..."]
//
// Regra de ouro: dado que não existe fica "sem dado". Nada é estimado para preencher buraco.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config, readPosts, slugify, brazilNowIso } from './lib.mjs';

const ARQ = path.join(ROOT, 'data', 'pautas.json');
const hoje = () => brazilNowIso().slice(0, 10);
const lerPautas = () => fs.existsSync(ARQ) ? JSON.parse(fs.readFileSync(ARQ, 'utf8')) : [];
const salvarPautas = a => fs.writeFileSync(ARQ, JSON.stringify(a, null, 2) + '\n');

// ---------- texto (mesma lógica de semelhança do gerador, para os dois concordarem) ----------
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ');
const STOP = new Set('a o as os um uma uns umas de da do das dos em na no nas nos para pra pro por com sem e ou que como qual quais vs x seu sua seus suas voce mais menos ser ter vale pena'.split(' '));
const FILLER = new Set('melhor melhores guia dica dicas completo completa facil faceis simples rapido rapida ideal ideais certo certa escolher escolha comprar 2025 2026 2027 jeito passo'.split(' '));
const stem = w => w.length > 4 && w.endsWith('oes') ? w.slice(0, -3) + 'ao' : w.length > 4 && w.endsWith('ais') ? w.slice(0, -2) + 'l' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const words = s => new Set(norm(s).split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
const tWords = s => new Set([...words(s)].map(stem).filter(w => !FILLER.has(w)));
function similar(a, b) { const A = tWords(a), B = tWords(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(2, Math.min(A.size, B.size)); }
// Igualdade "estrita": divide pelo MAIOR conjunto, para uma cauda longa (ex.: "protetor solar facial com cor") não ser confundida com o tema amplo.
function igual(a, b) { const A = tWords(a), B = tWords(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(A.size, B.size); }

// ---------- dados do site ----------
const posts = readPosts();
const produtos = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'produtos.json'), 'utf8')).filter(p => p.active !== false);
const subs = config.categories.flatMap(c => (c.subs || []).map(s => ({ ...s, cat: c.slug, catName: c.name })));

// Vocabulário de cada subcategoria = nome da sub + tags e nomes dos produtos dela (vem da própria loja).
const vocab = new Map(subs.map(s => {
  const v = new Map();
  const add = (t, peso) => { for (const w of tWords(t)) v.set(w, (v.get(w) || 0) + peso); };
  add(s.name, 3); add(s.slug.replace(/-/g, ' '), 3);
  for (const p of produtos.filter(p => p.category === s.cat && p.sub === s.slug)) { add((p.tags || []).join(' '), 1); add(p.name, 0.5); }
  return [s.cat + '/' + s.slug, v];
}));
// Palavras que, sozinhas, não dizem o assunto (aparecem em quase todo produto).
const GENERICAS = new Set(['feminino', 'feminina', 'academia', 'treino', 'fitnes', 'kit', 'original', 'modelo', 'cor', 'para', 'premium', 'unissex', 'casa', 'dia', 'uso', 'gel', 'cores']);

// Semelhança só pelas palavras que dizem o assunto (sem "academia", "feminino" etc.), usada nos links internos.
function parecido(a, b) { const A = [...tWords(a)].filter(w => !GENERICAS.has(w)), B = new Set([...tWords(b)].filter(w => !GENERICAS.has(w))); if (!A.length || !B.size) return 0; return A.filter(w => B.has(w)).length / Math.max(2, Math.min(A.length, B.size)); }

function cluster(texto) {
  const T = [...tWords(texto)].filter(w => !GENERICAS.has(w));
  let best = null, bestPts = 0;
  for (const s of subs) {
    const v = vocab.get(s.cat + '/' + s.slug);
    const pts = T.reduce((n, w) => n + (v.get(w) || 0), 0);
    if (pts > bestPts) { best = s; bestPts = pts; }
  }
  return bestPts >= 1 ? { ...best, pts: bestPts } : null;
}

function produtosLigados(texto) {
  const T = [...tWords(texto)].filter(w => !GENERICAS.has(w));
  if (!T.length) return [];
  return produtos.filter(p => { const P = tWords([p.name, ...(p.tags || [])].join(' ')); return T.some(w => P.has(w)); });
}

// ---------- intenção de busca (por padrões da própria frase) ----------
const INTENCOES = [
  ['transacional', /\b(comprar|onde comprar|preco|precos|barat[oa]s?|promocao|oferta|cupom|frete)\b/],
  ['comercial', /\b(melhor(es)?|qual|quais|vale a pena|review|resenha|vs|versus|comparativo|como escolher|marcas?|ranking|e bom|top \d+)\b/],
  ['informacional', /\b(o que e|como|por que|porque|para que serve|beneficios?|quando|quanto tempo|pode|dicas?|faz mal|funciona|diferenca)\b/],
];
const intencao = kw => { const k = norm(kw).replace(/\s+/g, ' '); for (const [n, re] of INTENCOES) if (re.test(k)) return n; return 'indefinida'; };

// Temas que o site não cobre (mesmas regras da revisão de conformidade dos artigos).
const PROIBIDO = /\b(termogenic|emagrec|perder peso|secar barriga|remedio|medicamento|anabolizant|bomba|hormonio|ozempic|tirzepatid|semaglutid|diet pill|pre treino|pre-treino|cura|tratamento d[aeo]|doenca)\w*/;

// ---------- pontuação: 8 critérios, 100 pontos ----------
// Cada critério devolve { pts, max, motivo } ou { pts: null, max, motivo: 'sem dado: ...' }.
const CRITERIOS = [
  ['interesse', 'Interesse e crescimento', 15],
  ['comercial', 'Intenção comercial', 15],
  ['monetizacao', 'Potencial de monetização', 15],
  ['concorrencia', 'Concorrência estimada', 15],
  ['especificidade', 'Especificidade (cauda longa)', 10],
  ['clareza', 'Intenção de busca clara', 10],
  ['nicho', 'Adequação ao nicho', 10],
  ['originalidade', 'Chance de conteúdo original', 10],
];

function avaliar(p) {
  const kw = p.keyword;
  const int = intencao(kw);
  const cl = cluster([kw, p.titulo].join(' '));
  const ligados = produtosLigados(kw);
  const c = {};

  // Interesse (15) = nível no Trends (8) + crescimento (7). O Trends é RELATIVO ao grupo comparado, não é volume.
  {
    const t = p.trends || {}, partes = [], motivos = [];
    if (typeof t.indice === 'number') { partes.push([Math.round(Math.min(t.indice, 100) / 100 * 8), 8]); motivos.push(`índice ${t.indice}/100 no Trends, comparado com: ${(t.comparadoCom || []).join(', ') || 'não informado'} (${t.periodo || 'período não informado'})`); }
    else if (typeof p.volume?.valor === 'number') { const v = p.volume.valor; partes.push([v >= 1000 ? 8 : v >= 200 ? 6 : v >= 50 ? 4 : v > 0 ? 2 : 1, 8]); motivos.push(`${v} buscas (${p.volume.fonte || 'fonte não informada'})`); }
    else if (typeof p.gsc?.impressoes === 'number') { const v = p.gsc.impressoes; partes.push([v >= 1000 ? 8 : v >= 100 ? 6 : v >= 20 ? 4 : 2, 8]); motivos.push(`${v} impressões do site no Google em ${p.gsc.dias || 28} dias (é o que o site já aparece, não o volume total)`); }
    else if (p.volume?.faixa) { const f = norm(p.volume.faixa); const v = /100 ?mil|1 ?mi/.test(f) ? 8 : /10 ?mil/.test(f) ? 7 : /1 ?mil/.test(f) ? 5 : /100/.test(f) ? 3 : 1; partes.push([v, 8]); motivos.push(`volume ${p.volume.faixa} (${p.volume.fonte || 'fonte não informada'})`); }
    if (typeof t.crescimento !== 'number' && t.emAltaHoje) { partes.push([7, 7]); motivos.push(`em alta hoje no Google Brasil (${t.emAltaHoje}${t.trafego ? ', ~' + t.trafego + ' buscas' : ''})`); }
    if (typeof t.crescimento === 'number') { const g = t.crescimento; partes.push([g >= 50 ? 7 : g >= 20 ? 5 : g >= 0 ? 3 : 0, 7]); motivos.push(`variação de ${g > 0 ? '+' : ''}${g}% no período`); }
    c.interesse = partes.length ? { pts: partes.reduce((n, x) => n + x[0], 0), max: partes.reduce((n, x) => n + x[1], 0), motivo: motivos.join('; ') + (partes.length < 2 ? ' (falta ' + (typeof t.crescimento === 'number' || t.emAltaHoje ? 'nível de interesse' : 'crescimento') + ')' : '') }
      : { pts: null, max: 15, motivo: 'sem dado: falta Trends, volume ou Search Console' };
  }
  // Intenção comercial (15)
  c.comercial = { pts: { transacional: 15, comercial: 13, informacional: ligados.length ? 6 : 3, indefinida: 5 }[int], max: 15, motivo: `intenção ${int}${int === 'informacional' ? (ligados.length ? ', mas com produtos da loja ligados ao tema' : ', sem produto ligado') : ''}` };
  if (p.ml && c.comercial.pts < 13) c.comercial = { pts: 13, max: 15, motivo: `está entre as mais buscadas do Mercado Livre em ${p.ml.categoria} (posição ${p.ml.posicao}): quem busca lá quer comprar` };
  // Monetização (15): quantos produtos da loja casam com o tema. A comissão só é conhecida dos suplementos.
  { const n = ligados.length; c.monetizacao = { pts: n >= 8 ? 15 : n >= 4 ? 12 : n >= 2 ? 9 : n === 1 ? 5 : 0, max: 15, motivo: `${n} produto(s) da loja ligados ao tema${n ? ' (ex.: ' + ligados.slice(0, 3).map(x => x.id).join(', ') + ')' : ''}; comissão não conferida para todos` }; }
  // Concorrência (15): só com análise da 1ª página do Google registrada em p.serp.
  if (p.serp && (p.serp.grandesPortais ?? null) !== null) {
    const s = p.serp, tot = (s.grandesPortais || 0) + (s.lojasEMarcas || 0) + (s.blogsPequenos || 0) + (s.foruns || 0);
    const abertos = tot ? ((s.blogsPequenos || 0) + (s.foruns || 0)) / tot : 0;
    const q = { fraca: 5, media: 3, forte: 0 }[s.qualidade] ?? 0;
    c.concorrencia = { pts: Math.round(abertos * 10) + q, max: 15, motivo: `1ª página em ${s.analisadoEm || '?'}: ${s.grandesPortais || 0} portais grandes, ${s.lojasEMarcas || 0} lojas/marcas, ${s.blogsPequenos || 0} blogs pequenos, ${s.foruns || 0} fóruns; qualidade ${s.qualidade || 'não avaliada'}` };
  } else c.concorrencia = { pts: null, max: 15, motivo: 'sem dado: 1ª página do Google ainda não analisada' };
  // Especificidade (10)
  { const n = words(kw).size; c.especificidade = { pts: n >= 4 ? 10 : n === 3 ? 7 : n === 2 ? 4 : 1, max: 10, motivo: `${n} palavra(s) com significado` }; }
  // Clareza (10)
  c.clareza = { pts: int === 'indefinida' ? 3 : 10, max: 10, motivo: int === 'indefinida' ? 'termo amplo: não dá pra saber o que a pessoa quer' : `intenção ${int} clara` };
  // Nicho (10)
  if (PROIBIDO.test(norm(kw))) c.nicho = { pts: 0, max: 10, motivo: 'tema fora das regras do site (emagrecimento, remédio, estimulante etc.)' };
  else c.nicho = { pts: cl ? 10 : 4, max: 10, motivo: cl ? `combina com ${cl.catName} › ${cl.name}` : 'não casa com nenhuma subcategoria da loja' };
  // Originalidade (10) = ângulo próprio definido (6) + lacunas dos concorrentes anotadas (4)
  { const partes = []; if (p.angulo) partes.push(6); if (p.serp?.lacunas) partes.push(4);
    c.originalidade = (p.angulo || p.serp?.lacunas) ? { pts: partes.reduce((a, b) => a + b, 0), max: 10, motivo: [p.angulo && `ângulo: ${p.angulo}`, p.serp?.lacunas && `lacunas: ${p.serp.lacunas}`].filter(Boolean).join('; ') + (p.serp?.lacunas ? '' : ' (lacunas dos concorrentes ainda não analisadas)') }
      : { pts: null, max: 10, motivo: 'sem dado: falta definir o ângulo e analisar o que falta nos concorrentes' }; }

  // Nota = pontos obtidos ÷ pontos dos critérios COM dado. Confiança = quanto dos 100 pontos tinha dado.
  const comDado = Object.values(c).filter(x => x.pts !== null);
  const maxDisp = comDado.reduce((n, x) => n + x.max, 0);
  const nota = maxDisp ? Math.round(comDado.reduce((n, x) => n + x.pts, 0) / maxDisp * 100) : 0;
  const confianca = maxDisp; // de 0 a 100

  // Canibalização: compara com o que já foi publicado e com as outras pautas.
  const conflitos = [], proximos = [];
  for (const po of posts) {
    const alvos = [po.keyword, po.title, po.topic, ...(po.keywords || [])];
    const s = Math.max(...alvos.map(k => similar(kw, k))), s2 = Math.max(...alvos.map(k => igual(kw, k)));
    // Também é repetição quando todas as palavras da pauta já estão numa palavra-chave do artigo (ex.: "whey" ⊂ "whey protein").
    const K = [...tWords(kw)], cobre = K.length > 0 && [po.keyword, ...(po.keywords || [])].some(k => { const P = tWords(k); return K.every(w => P.has(w)); });
    if (s2 >= 0.66 || cobre) conflitos.push(po); else if (s >= 0.4) proximos.push(po);
  }
  // Complementa: mesmo assunto (subcategoria) de um artigo publicado, sem repetir o artigo.
  const complementa = !conflitos.length && cl ? posts.filter(po => { const pc = cluster([po.keyword, po.title, ...(po.tags || [])].join(' ')); return pc && pc.slug === cl.slug && pc.cat === cl.cat; }) : [];

  // Links internos sugeridos: artigos do mesmo assunto ou categoria + a vitrine da subcategoria na loja.
  const links = posts.filter(po => !conflitos.includes(po)).map(po => ({ po, s: parecido([kw, ...(p.tags || [])].join(' '), [po.keyword, po.title, ...(po.tags || []), ...(po.keywords || [])].join(' ')) + (cl && po.category === cl.cat ? 0.2 : 0) }))
    .filter(x => x.s >= 0.2).sort((a, b) => b.s - a.s).slice(0, 3).map(x => ({ titulo: x.po.title, url: `/${x.po.category}/${x.po.slug}/` }));
  if (cl) links.push({ titulo: `Loja: ${cl.name}`, url: `/loja/${cl.cat}/#${cl.slug}` });

  let prioridade;
  if (conflitos.length) prioridade = 'Não publicar: já existe artigo';
  else if (c.nicho.pts === 0) prioridade = 'Fora das regras';
  else if (nota >= 70) prioridade = confianca >= 70 ? 'Alta' : 'Alta (confirmar dados)';
  else if (nota >= 55) prioridade = confianca >= 70 ? 'Média' : 'Média (confirmar dados)';
  else prioridade = 'Baixa';

  const just = [];
  if (conflitos.length) just.push(`Repetiria "${conflitos[0].title}".`);
  if (complementa.length) just.push(`Complementa "${complementa[0].title}".`);
  if (proximos.length && !conflitos.length) just.push(`Tema próximo de "${proximos[0].title}": precisa de ângulo diferente e link entre os dois.`);
  const fortes = CRITERIOS.filter(([k, , m]) => c[k].pts !== null && c[k].pts / m >= 0.8).map(([, n]) => n.toLowerCase());
  const fracos = CRITERIOS.filter(([k, , m]) => c[k].pts !== null && c[k].pts / m < 0.4).map(([, n]) => n.toLowerCase());
  const semDado = CRITERIOS.filter(([k]) => c[k].pts === null).map(([, n]) => n.toLowerCase());
  if (fortes.length) just.push('Forte em: ' + fortes.join(', ') + '.');
  if (fracos.length) just.push('Fraco em: ' + fracos.join(', ') + '.');
  if (semDado.length) just.push('Sem dado: ' + semDado.join(', ') + '.');

  return {
    id: p.id, keyword: kw, titulo: p.titulo || null, status: p.status || 'nova',
    categoria: cl ? cl.cat : (p.categoria || null), subcategoria: cl ? cl.slug : null,
    cluster: cl ? `${cl.catName} › ${cl.name}` : 'sem assunto definido',
    tipo: ['transacional', 'comercial'].includes(int) || p.ml ? 'compra' : int === 'informacional' ? 'informativo' : 'indefinido',
    intencao: int, tendencia: p.trends?.emAltaHoje ? 'em alta hoje' : typeof p.trends?.crescimento === 'number' ? `${p.trends.crescimento > 0 ? '+' : ''}${p.trends.crescimento}%` : typeof p.trends?.indice === 'number' ? `índice ${p.trends.indice}` : p.ml ? `ML #${p.ml.posicao}` : 'sem dado',
    volume: typeof p.volume?.valor === 'number' ? `${p.volume.valor} (Bing)` : p.volume?.faixa || (typeof p.gsc?.impressoes === 'number' ? `${p.gsc.impressoes} impr. do site` : 'sem dado'),
    concorrencia: c.concorrencia.pts === null ? 'sem dado' : c.concorrencia.pts >= 10 ? 'baixa' : c.concorrencia.pts >= 6 ? 'média' : 'alta',
    monetizacao: c.monetizacao.pts >= 12 ? 'alta' : c.monetizacao.pts >= 5 ? 'média' : 'baixa',
    nota, confianca, prioridade, justificativa: just.join(' '),
    criterios: Object.fromEntries(CRITERIOS.map(([k, n]) => [k, { nome: n, ...c[k] }])),
    canibaliza: conflitos.map(x => x.slug), proximoDe: proximos.map(x => x.slug), complementa: complementa.map(x => x.slug),
    linksInternos: links, produtosSugeridos: ligados.slice(0, 6).map(x => x.id), fontes: p.fonte || [],
  };
}

// Pautas repetidas entre si: a mais nova vira duplicada da mais antiga.
function marcaDuplicadas(av) {
  for (let i = 0; i < av.length; i++) for (let j = 0; j < i; j++) if (similar(av[i].keyword, av[j].keyword) >= 0.67 && !av[j].duplicadaDe) {
    av[i].duplicadaDe = av[j].id; av[i].prioridade = 'Duplicada'; av[i].justificativa = `Mesma busca que "${av[j].keyword}". ` + av[i].justificativa; break;
  }
  return av;
}

// Mapa de links entre os artigos já publicados (o que cada um deveria citar).
function mapaPublicados() {
  return posts.map(po => {
    const alvo = [po.keyword, po.title, ...(po.tags || []), ...(po.keywords || [])].join(' ');
    const outros = posts.filter(o => o !== po).map(o => ({ o, s: parecido(alvo, [o.keyword, o.title, ...(o.tags || []), ...(o.keywords || [])].join(' ')) + (o.category === po.category ? 0.2 : 0) }))
      .filter(x => x.s >= 0.2).sort((a, b) => b.s - a.s);
    const jaLiga = o => (po.body || '').includes(`/${o.slug}/`);
    return { slug: po.slug, titulo: po.title, deveLigarPara: outros.map(x => ({ slug: x.o.slug, titulo: x.o.title, jaTemLink: jaLiga(x.o) })) };
  });
}

const ORDEM = { 'Alta': 0, 'Alta (confirmar dados)': 1, 'Média': 2, 'Média (confirmar dados)': 3, 'Baixa': 4, 'Fora das regras': 5, 'Duplicada': 6, 'Não publicar: já existe artigo': 7 };

const lerJson = n => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', n), 'utf8')); } catch { return null; } };
function fontesResumo() {
  const c = lerJson('coleta.json');
  if (!c) return ['Fontes: ainda não houve coleta automática.', ''];
  return [`**Última coleta (${c.data}):** ` + Object.entries(c.fontes).map(([n, f]) => `${n}: ${f.status}${f.novas ? ` (+${f.novas} pautas)` : ''}`).join(' · '), ''];
}

function relatorio(av, mapa) {
  const t = s => String(s ?? '').replace(/\|/g, '/');
  const linhas = [
    `# Pautas avaliadas — ${hoje()}`,
    '',
    `Gerado por \`node scripts/pautas.mjs\`. **Nota** = pontos obtidos ÷ pontos dos critérios que têm dado. **Confiança** = quanto dos 100 pontos tinha dado de verdade. O Google Trends é relativo (0–100 dentro do grupo comparado), não é volume de buscas. Critérios explicados em [pautas/COMO-FUNCIONA.md](COMO-FUNCIONA.md).`,
    '',
    ...fontesResumo(),
    '| Prioridade | Nota | Confiança | Palavra-chave | Assunto | Tipo | Tendência | Volume | Concorrência | Monetização |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...av.map(a => `| ${t(a.prioridade)} | ${a.nota} | ${a.confianca}% | ${t(a.keyword)} | ${t(a.cluster)} | ${a.tipo} | ${t(a.tendencia)} | ${t(a.volume)} | ${a.concorrencia} | ${a.monetizacao} |`),
    '',
    '## Detalhe de cada pauta',
  ];
  for (const a of av) {
    linhas.push('', `### ${a.keyword}`, '', `**${a.prioridade}** · nota ${a.nota} · confiança ${a.confianca}% · ${a.cluster} · ${a.tipo}${a.titulo ? `\n\nTítulo sugerido: ${a.titulo}` : ''}`, '', a.justificativa, '');
    for (const [, x] of Object.entries(a.criterios)) linhas.push(`- ${x.nome}: ${x.pts === null ? '—' : `${x.pts}/${x.max}`} — ${x.motivo}`);
    if (a.linksInternos.length) linhas.push('', 'Links internos: ' + a.linksInternos.map(l => `[${t(l.titulo)}](${l.url})`).join(' · '));
    if (a.produtosSugeridos.length) linhas.push('', 'Produtos da loja: ' + a.produtosSugeridos.join(', '));
  }
  const gsc = lerJson('search-console.json');
  if (gsc?.melhorar?.length) { linhas.push('', '## Artigos publicados que podem subir no Google', '', 'Buscas em que o site já aparece entre a posição 8 e 30: vale reforçar o artigo, sem criar outro.', '', '| Busca | Página | Impressões | Posição média |', '|---|---|---|---|'); for (const r of gsc.melhorar) linhas.push(`| ${t(r.busca)} | ${t(r.pagina)} | ${r.impressoes} | ${r.posicao} |`); }
  linhas.push('', '## Links entre os artigos publicados', '');
  for (const m of mapa) linhas.push(`- **${m.titulo}** → ${m.deveLigarPara.length ? m.deveLigarPara.map(x => `${x.titulo} ${x.jaTemLink ? '(já tem link)' : '(**falta link**)'}`).join('; ') : 'nenhum artigo relacionado ainda'}`);
  return linhas.join('\n') + '\n';
}

// ---------- comandos ----------
export { norm, tWords, similar, igual, cluster, PROIBIDO, lerPautas, salvarPautas, hoje, posts };
const principal = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const [cmd, ...args] = principal ? process.argv.slice(2) : ['--lib'];
if (cmd === 'adicionar') {
  const kw = args.find(a => !a.startsWith('--'));
  if (!kw) { console.error('Uso: node scripts/pautas.mjs adicionar "palavra-chave" [--fonte "..."] [--angulo "..."]'); process.exit(1); }
  const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
  const all = lerPautas();
  const id = slugify(kw);
  if (all.some(p => p.id === id)) { console.log(`Já existe a pauta "${kw}".`); process.exit(0); }
  all.push({ id, keyword: kw, fonte: [opt('fonte') || 'ideia editorial (sem dado de busca)'], coletadoEm: hoje(), trends: null, volume: null, serp: null, angulo: opt('angulo') || '', status: 'nova' });
  salvarPautas(all);
  console.log(`Pauta adicionada: ${kw}`);
} else if (cmd !== '--lib') {
  const av = marcaDuplicadas(lerPautas().filter(p => p.status !== 'rejeitada').map(avaliar))
    .sort((a, b) => (ORDEM[a.prioridade] ?? 9) - (ORDEM[b.prioridade] ?? 9) || (b.complementa.length > 0) - (a.complementa.length > 0) || b.nota - a.nota);
  const mapa = mapaPublicados();
  fs.mkdirSync(path.join(ROOT, 'pautas'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'data', 'pautas-avaliacao.json'), JSON.stringify({ geradoEm: brazilNowIso(), pautas: av, linksPublicados: mapa }, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'pautas', 'avaliacao.md'), relatorio(av, mapa));
  console.log(`${av.length} pauta(s) avaliada(s):`);
  for (const a of av) console.log(`  ${String(a.nota).padStart(3)} (conf. ${String(a.confianca).padStart(3)}%) ${a.prioridade.padEnd(30)} ${a.keyword}  [${a.cluster}]`);
}
