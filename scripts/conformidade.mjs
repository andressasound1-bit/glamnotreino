// Regras de conformidade usadas na revisão automática (antes de publicar) e no relatório semanal.
export const REGRAS = [
  ['preço no texto', /R\$\s?\d|\b\d+[.,]?\d*\s?reais\b/i],
  ['comparação entre produtos', /\b(vs\.?|versus)\s|\bmelhor\s+(do\s+)?que\s+(o|a|os|as)\s+(marca|produto|modelo)|\bsuperior\s+(ao|à)\s+(marca|produto|modelo)|\bé\s+melhor\s+que\b/i],
  ['dose de suplemento', /\b\d+([.,]\d+)?\s?(g|mg|gramas?|miligramas?|scoops?|colher(es)?|cápsulas?|doses?)\s+(por\s+dia|ao\s+dia|diári[oa]s?|antes|depois|após)\b|\btome\s+\d|\bdose\s+(ideal|recomendada)\s+(é|de)\s+\d/i],
  ['promessa de resultado', /emagre[cç]|perca?\s+\d+\s?(kg|quilos)|queim(a|ar)\s+gordura|termog[êe]nic|\bcura(r)?\b|milagr|resultado(s)?\s+garantid|garantid[oa]s?\s+(resultado|ganho)|ganhe\s+massa|seca(r)?\s+a\s+barriga/i],
  ['remédio ou diagnóstico', /\b(rem[ée]dio|medicamento)s?\s+(para|pra)\b|\bdiagn[óo]stic(o|ar)\b/i],
];
export function conformidade(texto) {
  // Menções negadas ("não faz milagre", "sem promessa milagrosa", "não é um remédio") são permitidas.
  const t = String(texto).replace(/\b(não|nem|sem|nada\s+de|nunca)\s+((?:\S+\s+){0,3}?)(milagr\S*|emagre\S*|termog\S*|cura\S*|garantid\S*|rem[ée]dio\S*|medicamento\S*|diagn[óo]stic\S*)/gi, '');
  return REGRAS.filter(([, re]) => re.test(t)).map(([n]) => n);
}
