// Local deterministic embedding engine (hashed bag-of-words).
// Replaces pgvector in this SQLite prototype; cosine similarity identical semantics.

const DIM = 96;

function hashToken(tok: string): number {
  let h = 2166136261;
  for (let i = 0; i < tok.length; i++) {
    h ^= tok.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const STOP = new Set(["the", "a", "an", "of", "in", "at", "on", "and", "or", "to", "was", "were", "is", "are", "for", "with", "by", "this", "that", "it", "as", "be", "from", "which", "had", "has", "have", "while", "during", "between"]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s.\-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export function embed(text: string): number[] {
  const vec = new Array(DIM).fill(0);
  const toks = tokenize(text);
  for (let i = 0; i < toks.length; i++) {
    vec[hashToken(toks[i]) % DIM] += 1;
    // light bigram signal
    if (i > 0) vec[hashToken(toks[i - 1] + "_" + toks[i]) % DIM] += 0.6;
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

export function cosine(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length && i < b.length; i++) s += a[i] * b[i];
  return s;
}

export function serializeEmbedding(vec: number[]): string {
  return JSON.stringify(vec.map((v) => Math.round(v * 10000) / 10000));
}

export function parseEmbedding(json: string | null): number[] | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as number[];
  } catch {
    return null;
  }
}

/** Keyword overlap score 0..1 blended with vector cosine */
export function hybridScore(queryText: string, docText: string, queryVec?: number[], docVec?: number[]): number {
  const q = new Set(tokenize(queryText));
  const d = new Set(tokenize(docText));
  let inter = 0;
  for (const t of q) if (d.has(t)) inter++;
  const kw = q.size === 0 ? 0 : inter / Math.sqrt(q.size);
  const vs = queryVec && docVec ? Math.max(0, cosine(queryVec, docVec)) : 0;
  return kw * 0.65 + vs * 0.55;
}
