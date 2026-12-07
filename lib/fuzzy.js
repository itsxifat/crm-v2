/**
 * lib/fuzzy.js — typo-tolerant text matching for the universal search (⌘K).
 *
 * Isomorphic (browser + server), no dependencies. A query is scored against a
 * record's texts from 0 (nothing alike) to 1 (the same):
 *   1     the text equals the query (case, accents and separators ignored)
 *   0.97  the text starts with the query
 *   0.9   the text contains it — separators ignored, so 'exp26090012' finds
 *         EXP-2609-0012 and '01711 234567' finds 01711-234567
 *   …     otherwise word by word: every query word is matched to its closest
 *         word in the text — exact, a prefix (still typing), or within a few
 *         typos (Damerau-Levenshtein: 'expnse', 'hosain', 'invocie') — and the
 *         query's score is their length-weighted average, at most 0.88.
 * Scores of 0.6 and above are treated as matches (MATCH_SCORE); below that a
 * result is only "close" — the search still shows the closest ones rather than
 * nothing.
 */

export const MATCH_SCORE = 0.6

const SEP = /[^\p{L}\p{N}]+/gu

/** Lower case, accents dropped (NFKD), Bengali and other scripts kept. */
export function normalize(s) {
  return String(s ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase()
}

/** Words of a text: letters / digits runs. */
export function words(s) {
  return normalize(s).split(SEP).filter(Boolean)
}

/** Letters and digits only. */
export function compact(s) {
  return normalize(s).replace(SEP, '')
}

/**
 * Optimal string alignment distance (Levenshtein + adjacent swaps), or
 * max + 1 as soon as it is certain to exceed `max`.
 */
export function editDistance(a, b, max = Infinity) {
  if (a === b) return 0
  const n = a.length, m = b.length
  if (Math.abs(n - m) > max) return max + 1
  if (!n) return m
  if (!m) return n
  let prev2 = null
  let prev = Array.from({ length: m + 1 }, (_, j) => j)
  for (let i = 1; i <= n; i++) {
    const cur = new Array(m + 1)
    cur[0] = i
    let rowMin = cur[0]
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1)
      cur[j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > max) return max + 1
    prev2 = prev
    prev = cur
  }
  return prev[m]
}

/** Typos allowed in a query word of this length: none up to 2 letters, then 1, 2, 3. */
function typoBudget(len) {
  return len <= 2 ? 0 : len <= 4 ? 1 : len <= 7 ? 2 : 3
}

/** How alike a query word is to one word of the text (0–1). */
export function wordSimilarity(q, w) {
  if (q === w) return 1
  if (w.startsWith(q)) return q.length >= 2 ? 0.92 + 0.08 * (q.length / w.length) : 0.75
  if (q.length >= 3 && w.includes(q)) return 0.8
  const max = typoBudget(q.length)
  if (!max) return 0
  let best = 0
  // A typo in the whole word ('expnse' → expense, 'hosain' → hossain) …
  const full = editDistance(q, w, max)
  if (full <= max) best = 1 - full / Math.max(q.length, w.length)
  // … or in the part typed so far ('invoc' → invoice, 'hossian' → hossain).
  if (w.length > q.length) {
    const pre = editDistance(q, w.slice(0, q.length), max)
    if (pre <= max) best = Math.max(best, 0.9 * (1 - pre / q.length))
  }
  return best
}

/**
 * Score of a query against one text (0–1). `prepared` lets a caller pass the
 * query's normalized / compact / words once for many texts (see prepareQuery).
 */
export function scoreText(query, text, prepared = prepareQuery(query)) {
  const { norm: qn, compact: qc, words: qw } = prepared
  if (!qn || text === null || text === undefined || text === '') return 0
  const tn = normalize(text)
  if (!tn) return 0
  const tc = tn.replace(SEP, '')
  if (qc && tc === qc) return 1
  if (tn.startsWith(qn) || (qc.length >= 2 && tc.startsWith(qc))) return 0.97
  if (qc.length >= 2 && tc.includes(qc)) return 0.9
  if (!qw.length) return 0
  const tw = tn.split(SEP).filter(Boolean)
  if (!tw.length) return 0
  let sum = 0, weight = 0
  for (const q of qw) {
    let best = 0
    for (const w of tw) {
      const s = wordSimilarity(q, w)
      if (s > best) { best = s; if (s === 1) break }
    }
    const wt = Math.min(q.length, 8)
    sum += best * wt
    weight += wt
  }
  return weight ? (sum / weight) * 0.88 : 0
}

/** Letter pairs of a compact text ('mac' → ma, ac); a one-letter text is its own pair. */
function pairs(s) {
  if (s.length < 2) return s ? [s] : []
  const out = []
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2))
  return out
}

/**
 * Loose likeness for ranking the closest results when nothing really matches:
 * the share of the query's letter pairs found in any of the texts (separators
 * ignored), scaled below MATCH_SCORE, or the strict score when that is higher.
 */
export function looseScore(query, fields) {
  const p = typeof query === 'string' ? prepareQuery(query) : query
  const strict = scoreRecord(p, fields)
  const qp = pairs(p.compact)
  if (!qp.length) return strict
  const hay = fields.map(([t]) => (t === null || t === undefined ? '' : compact(t))).join(' ')
  if (!hay) return strict
  const found = qp.filter(x => hay.includes(x)).length
  return Math.max(strict, 0.55 * (found / qp.length))
}

/** The query in the forms scoreText needs. */
export function prepareQuery(query) {
  const norm = normalize(query).trim()
  return { raw: query, norm, compact: norm.replace(SEP, ''), words: norm.split(SEP).filter(Boolean) }
}

/**
 * Score of a record: its best field (text × weight), and the query against all
 * its texts together — so 'sabuj 4000' finds a payment whose payee is Sabuj and
 * amount is 4000 — at 0.9 weight.
 * @param {string|object} query  text, or prepareQuery(text)
 * @param {Array<[string|number|null|undefined, number?]>} fields  [text, weight = 1]
 */
export function scoreRecord(query, fields) {
  const p = typeof query === 'string' ? prepareQuery(query) : query
  if (!p.norm) return 0
  let best = 0
  const all = []
  for (const [text, weight = 1] of fields) {
    if (text === null || text === undefined || text === '') continue
    const s = String(text)
    all.push(s)
    const v = scoreText(p, s, p) * weight
    if (v > best) best = v
  }
  if (p.words.length > 1 && all.length > 1) {
    const v = scoreText(p, all.join(' '), p) * 0.9
    if (v > best) best = v
  }
  return best
}
