// Finds parts as someone types. Every word typed has to match, in any order, against the name, category or
// part number, so "1 1/4 coup" finds Poly coupling 1-1/4". Best matches come first.
const words = s => String(s ?? '').toLowerCase().match(/[\p{L}\p{N}]+(?:[/.][\p{N}]+)*/gu) || [];
const squash = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const index = parts => parts.map(p => ({ p, name: words(p.name), other: words(p.category + ' ' + (p.number || '')), num: squash(p.number) }));
export function match(idx, typed, max = 10) {
  const q = words(typed), flat = squash(typed); if (!q.length) return [];
  const hits = [];
  for (const [i, x] of idx.entries()) {
    let score = 0;
    if (x.num && flat.length > 2 && x.num.startsWith(flat)) score = 1000;
    else for (const w of q) {
      const s = x.name.includes(w) ? 10 : x.name.some(n => n.startsWith(w)) ? 6 : x.other.some(n => n.startsWith(w)) ? 3
        : w.length > 2 && x.name.some(n => n.includes(w)) ? 1 : 0;
      if (!s) { score = 0; break; }
      score += s;
    }
    if (score) hits.push({ p: x.p, i, score: score + (x.name[0]?.startsWith(q[0]) ? 4 : 0) - x.name.length / 100 });
  }
  return hits.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, max).map(h => h.p);
}
