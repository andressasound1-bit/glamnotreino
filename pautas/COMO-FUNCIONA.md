# Sistema de pautas — como funciona

Etapa 1: avaliar ideias de artigo **antes** de escrever. Nada aqui gera ou publica artigo, chama a IA ou mexe no robô de publicação (`publicar.yml`).

## Arquivos

- `data/pautas.json`: o banco de pautas. Cada pauta guarda a palavra-chave, a fonte, os dados coletados e o status (`nova`, `aprovada`, `rejeitada` ou `publicada`).
- `scripts/pautas.mjs`: avalia as pautas. Rode `node scripts/pautas.mjs`.
- `pautas/avaliacao.md`: o resultado em tabela, com o detalhe de cada nota.
- `data/pautas-avaliacao.json`: o mesmo resultado, para o painel (etapa 4).

Para adicionar uma pauta: `node scripts/pautas.mjs adicionar "palavra-chave" --angulo "o que vamos fazer melhor"`.

## Os 8 critérios (100 pontos)

| Critério | Pontos | Como é calculado |
|---|---|---|
| Interesse e crescimento | 15 | Índice do Google Trends (até 8) + variação no período (até 7). O Trends é **relativo** ao grupo comparado: não é volume de buscas. Sem Trends, usa a faixa de volume do Planejador ou do Bing, se houver. |
| Intenção comercial | 15 | Pelas palavras da busca: compra (preço, comprar, oferta) 15; comparação ("melhor", "qual", "vale a pena", "como escolher") 13; informativa com produto da loja ligado 6, sem produto 3; termo amplo 5. |
| Potencial de monetização | 15 | Quantos produtos da loja casam com o tema: 8 ou mais = 15; 4 a 7 = 12; 2 ou 3 = 9; 1 = 5; nenhum = 0. A comissão só foi conferida para os suplementos. |
| Concorrência estimada | 15 | Só com a 1ª página do Google analisada (campo `serp`): fatia de blogs pequenos e fóruns (até 10) + qualidade dos textos: fraca 5, média 3, forte 0. |
| Especificidade | 10 | Palavras com significado: 4 ou mais = 10; 3 = 7; 2 = 4; 1 = 1. |
| Intenção de busca clara | 10 | 10 se a intenção é reconhecível; 3 se é um termo amplo. |
| Adequação ao nicho | 10 | 10 se combina com uma subcategoria da loja; 4 se não combina; 0 se é tema proibido (emagrecimento, remédio, estimulante etc.). |
| Chance de conteúdo original | 10 | Ângulo próprio definido (6) + lacunas dos concorrentes anotadas (4). |

**Sem dado não vira chute.** Um critério sem dado fica de fora da conta e aparece como "sem dado".

- **Nota:** pontos obtidos ÷ pontos possíveis só dos critérios que têm dado.
- **Confiança:** quanto dos 100 pontos tinha dado de verdade.

## Prioridade

- **Não publicar:** a busca já é atendida por um artigo publicado (repetição de tema).
- **Fora das regras:** o tema vai contra as regras do site.
- **Duplicada:** outra pauta já cobre a mesma busca.
- **Alta:** nota 70 ou mais. **Média:** 55 a 69. **Baixa:** abaixo de 55.
- **"(confirmar dados)":** a confiança está abaixo de 70%. Falta Trends ou análise do Google antes de decidir.
- **Desempate:** dentro da mesma prioridade, vêm primeiro as pautas que complementam um artigo já publicado.

## Repetição de tema e links internos

- **Repetição:** a pauta é comparada com o título, a palavra-chave e as palavras-chave secundárias de cada artigo. Se as palavras quase coincidem, ou se todas as palavras da pauta já estão numa palavra-chave do artigo, é repetição.
- **Tema próximo:** a pauta pode virar artigo, desde que tenha outro ângulo e um link para o artigo parecido.
- **Links internos:** o sistema sugere artigos do mesmo assunto e a vitrine da subcategoria na loja. O fim de `avaliacao.md` mostra quais artigos publicados deveriam citar uns aos outros.

## Campos de uma pauta

```json
{
  "keyword": "legging que não fica transparente",
  "fonte": ["ideia editorial (sem dado de busca)"],
  "trends": { "indice": 10, "crescimento": null, "comparadoCom": ["whey", "legging"], "periodo": "últimos 30 dias, Brasil", "data": "2026-12-17" },
  "volume": { "faixa": "1 mil – 10 mil", "fonte": "Planejador de palavras-chave" },
  "serp": { "analisadoEm": "2026-12-18", "grandesPortais": 3, "lojasEMarcas": 5, "blogsPequenos": 2, "foruns": 0, "qualidade": "media", "lacunas": "ninguém mostra o teste do agachamento" },
  "angulo": "teste do agachamento em casa e o que olhar no anúncio",
  "status": "nova"
}
```

## Etapa 2: coleta automática (toda segunda, 7h)

O robô `Pautas (coleta semanal)` roda `scripts/coletar-pautas.mjs` e depois `scripts/pautas.mjs`. Ele só pesquisa e avalia: **não escreve nem publica artigo**. Cada fonte sem chave é pulada; a situação de cada uma aparece no topo de `avaliacao.md`.

| Fonte | Segredo no GitHub | O que traz | Limitação |
|---|---|---|---|
| Google Trends, em alta hoje (RSS público) | nenhum | Buscas que dispararam hoje no Brasil; só entram as que casam com a loja | Traz mais futebol e famosos que o nicho; quase sempre 0 pautas |
| Mercado Livre, mais buscados (API oficial) — **desligada por escolha** | `ML_CLIENT_ID`, `ML_CLIENT_SECRET` | As buscas mais feitas em 10 categorias da loja, com posição | Mostra a posição, não o número de buscas |
| Google Search Console (API oficial) | `GSC_SERVICE_ACCOUNT` | Buscas em que o site já aparece: impressões, cliques, posição | Site novo tem pouco dado no início; atraso de 2 a 3 dias |
| Bing Webmaster (API oficial) — **desligada por escolha** | `BING_WEBMASTER_KEY` | Número de buscas no Bing Brasil em 30 dias e buscas relacionadas | É o Bing, não o Google: serve para comparar pautas entre si |

**Limites por coleta:**
- no máximo 8 pautas novas por fonte;
- uma busca já coberta por artigo publicado não vira pauta;
- tema proibido não entra.

**Buscas do Search Console entre a posição 8 e 30:** aparecem em "Artigos publicados que podem subir no Google". Nesses casos, vale reforçar o artigo que já existe, sem criar outro.
