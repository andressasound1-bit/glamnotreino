// Relatório semanal: abre uma "issue" no GitHub (que chega por e-mail) com a saúde do site e o checklist da semana.
// Uso: GITHUB_TOKEN=... GITHUB_REPOSITORY=dono/repo node scripts/relatorio.mjs   (sem token: só imprime)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config, readPosts } from './lib.mjs';
import { conformidade } from './conformidade.mjs';

const TOKEN = process.env.GITHUB_TOKEN, REPO = process.env.GITHUB_REPOSITORY, DONO = (REPO || '').split('/')[0];
const gh = async (p, opt = {}) => {
  const r = await fetch(`https://api.github.com/repos/${REPO}${p}`, { ...opt, headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', ...(opt.headers || {}) } });
  if (!r.ok) throw new Error(`GitHub ${p}: HTTP ${r.status} ${await r.text()}`);
  return r.json();
};
const DIA = 864e5, agora = Date.now();
const dias = d => Math.floor((agora - new Date(`${d}T12:00:00-03:00`).getTime()) / DIA);
const fmt = d => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(d);
const VALIDADE = config.precoValidadeDias || 7;

const posts = readPosts();
const produtos = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'produtos.json'), 'utf8')).filter(p => p.active !== false);

// 1. Artigos da semana
const semana = posts.filter(p => agora - new Date(p.date).getTime() < 7 * DIA);
const porCat = Object.fromEntries(config.categories.map(c => [c.name, semana.filter(p => p.category === c.slug).length]));
const esperado = 28;

// 2. Conformidade dos artigos da semana (segunda checagem, além da revisão antes de publicar)
const alertas = semana.map(p => ({ p, pr: conformidade(fs.readFileSync(path.join(ROOT, 'content', 'posts', p.file || ''), 'utf8')) })).filter(x => x.pr.length);

// 3. Preços
const vencidos = produtos.filter(p => !p.priceDate || dias(p.priceDate) > VALIDADE);
const vencendo = produtos.filter(p => p.priceDate && dias(p.priceDate) > VALIDADE - 3 && dias(p.priceDate) <= VALIDADE);
const semSub = produtos.filter(p => !(config.categories.find(c => c.slug === p.category)?.subs || []).some(s => s.slug === p.sub));
const usados = new Set(posts.flatMap(p => p.products || []));
const nuncaUsados = produtos.filter(p => !usados.has(p.id));

// 4. Execuções do robô
let falhas = [], execs = 0;
if (TOKEN && REPO) {
  const desde = new Date(agora - 7 * DIA).toISOString().slice(0, 10);
  const runs = (await gh(`/actions/workflows/publicar.yml/runs?per_page=100&created=>=${desde}`)).workflow_runs || [];
  execs = runs.length;
  falhas = runs.filter(r => r.conclusion && !['success', 'skipped', 'cancelled'].includes(r.conclusion));
}

const lista = (arr, f, max = 15) => arr.length ? arr.slice(0, max).map(f).join('\n') + (arr.length > max ? `\n- … e mais ${arr.length - max}` : '') : '- Nenhum 🎉';
const ok = b => b ? '✅' : '⚠️';
const titulo = `Relatório semanal ${config.siteName}: ${fmt(new Date(agora - 6 * DIA))} a ${fmt(new Date(agora))}`;
const corpo = `${DONO ? `@${DONO} ` : ''}aqui está o resumo da semana do **${config.siteName}** (${config.siteUrl}).

## ${ok(semana.length >= esperado * 0.85)} Artigos publicados: ${semana.length} de ${esperado} esperados
${Object.entries(porCat).map(([k, v]) => `- ${k}: ${v}`).join('\n')}

## ${ok(!falhas.length)} Robô de publicação: ${execs} execuções, ${falhas.length} com falha
${falhas.length ? lista(falhas, r => `- ${new Date(r.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}: [ver o erro](${r.html_url})`) : '- Tudo certo.'}

## ${ok(!alertas.length)} Revisão de conformidade dos artigos da semana
${alertas.length ? lista(alertas, x => `- **${x.p.title}**: ${x.pr.join(', ')} → ${config.siteUrl}/${x.p.slug}/`) : '- Nenhum artigo com preço no texto, comparação, dose ou promessa de resultado.'}

## ${ok(!vencidos.length)} Preços (validade: ${VALIDADE} dias)
**Vencidos** (o site já esconde o preço desses e mostra "Confira o preço atual"): ${vencidos.length}
${lista(vencidos, p => `- ${p.name} (visto em ${p.priceDate || '?'})`)}

**Vencem nos próximos dias:** ${vencendo.length}
${lista(vencendo, p => `- ${p.name} (visto em ${p.priceDate})`)}

## Loja: ${produtos.length} produtos
${config.categories.map(c => `- ${c.name}: ${produtos.filter(p => p.category === c.slug).length}`).join('\n')}
${semSub.length ? `\n⚠️ Sem subcategoria (não aparecem nas seções da loja): ${semSub.map(p => p.name).join(', ')}` : ''}
- Ainda não usados em nenhum artigo: ${nuncaUsados.length}

---
## ✍️ Checklist da semana (com o Claude, uns 15 minutos)
- [ ] Atualizar os preços pelo painel de afiliados e tirar produtos pausados ou sem estoque
- [ ] Ver as campanhas "Ganhos extras" e trocar produtos por versões de comissão maior
- [ ] Painel de afiliados: cliques, pedidos e ganhos da semana
- [ ] Search Console: páginas com erro e buscas que já trazem visitas
- [ ] Ler 2 ou 3 artigos da semana por amostragem

## 🗓️ Se for a primeira semana do mês
- [ ] Renovar a vitrine (mais vendidos e produtos da estação)
- [ ] Conferir se as regras ou a tabela de comissões do programa mudaram
- [ ] Acompanhar a validação das vendas e o pagamento (mínimo R$ 30)
- [ ] Ver a cota do Gemini e da Pixabay
`;

if (!TOKEN || !REPO) { console.log(`${titulo}\n\n${corpo}`); process.exit(0); }
try { await gh('/labels', { method: 'POST', body: JSON.stringify({ name: 'relatorio', color: 'ef4f6b', description: 'Relatório semanal automático' }) }); } catch { /* já existe */ }
// Fecha relatórios antigos e abre o novo.
for (const i of await gh('/issues?state=open&labels=relatorio&per_page=50')) await gh(`/issues/${i.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
const nova = await gh('/issues', { method: 'POST', body: JSON.stringify({ title: titulo, body: corpo, labels: ['relatorio'] }) });
console.log(`Relatório aberto: ${nova.html_url}`);
