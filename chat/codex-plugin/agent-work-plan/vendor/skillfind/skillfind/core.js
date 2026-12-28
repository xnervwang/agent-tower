'use strict';
/*
 * Keyword matching and BM25F ranking over already-read skill text: the port of
 * skillfind/core.py. Nothing here touches the file system.
 */
const py = require('./pycompat');

// Bump when the features produced by analyze_field change shape or meaning, so
// stored features from an older version are recomputed.
const ANALYZER_VERSION = 1;

const FIELDS = ['name', 'description', 'headings', 'body'];
const DEFAULT_WEIGHTS = { name: 4.0, description: 3.0, headings: 2.0, body: 1.0 };
const K1 = 1.2;
const B = 0.75;

const WORD = /[a-z0-9]+/g;
const CJK_CLASS =
  '[' +
  '\\u{1100}-\\u{11ff}' + // Hangul Jamo
  '\\u{3040}-\\u{30ff}' + // Hiragana, Katakana
  '\\u{3100}-\\u{312f}' + // Bopomofo
  '\\u{3130}-\\u{318f}' + // Hangul Compatibility Jamo
  '\\u{31a0}-\\u{31ff}' + // Bopomofo Extended, Katakana Phonetic Extensions
  '\\u{3400}-\\u{4dbf}' + // CJK Extension A
  '\\u{4e00}-\\u{9fff}' + // CJK Unified Ideographs
  '\\u{ac00}-\\u{d7af}' + // Hangul Syllables
  '\\u{f900}-\\u{faff}' + // CJK Compatibility Ideographs
  '\\u{20000}-\\u{3134f}' + // CJK Extensions B to G and the compatibility supplement
  ']';
const CJK = new RegExp(CJK_CLASS, 'u');
const CJK_ALL = new RegExp(CJK_CLASS, 'gu');

/* NFKC, then lower case. Applied to both skill text and keywords. */
function normalize(text) {
  return py.lower(String(text || '').normalize('NFKC'));
}

/* Fold a plain English plural onto its singular ("skills" -> "skill"). */
function stem(word) {
  if (word.length > 4 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/*
 * Features of one field: normalized text, Latin word counts and length. Length
 * counts Latin words plus CJK characters, so that a field written in either
 * script gets a comparable length.
 */
function analyze_field(text) {
  const norm = normalize(text);
  const words = (norm.match(WORD) || []).map(stem);
  const counts = new Map();
  for (const w of words) counts.set(w, (counts.get(w) || 0) + 1);
  const cjk = norm.match(CJK_ALL);
  return py.ordered_object([
    ['text', norm],
    ['terms', py.ordered_object(counts)],
    ['len', words.length + (cjk ? cjk.length : 0)],
  ]);
}

/*
 * Split keywords into terms. A keyword that contains a CJK character is one
 * term, matched as a substring of the field text with whitespace removed from
 * both; any other keyword is split into Latin words, each matched as a whole word.
 */
function parse_keywords(keywords) {
  const terms = [];
  const seen = new Set();
  for (const raw of keywords) {
    for (const kw of py.ws_split(raw || '')) {
      const norm = normalize(kw);
      const found = CJK.test(norm)
        ? [['sub', py.remove_whitespace(norm)]]
        : (norm.match(WORD) || []).map((w) => ['word', stem(w)]);
      for (const [kind, value] of found) {
        const id = kind + '\u0000' + value;
        if (!seen.has(id)) {
          seen.add(id);
          terms.push(Term(kind, value, kw));
        }
      }
    }
  }
  return terms;
}

/* A namedtuple: an array of the values that also carries them under their names. */
function namedTuple(names, values) {
  const t = values.slice();
  names.forEach((n, i) => {
    t[n] = values[i];
  });
  return t;
}
const Term = (kind, value, keyword) => namedTuple(['kind', 'value', 'keyword'], [kind, value, keyword]);
const Result = (key, payload, score, matched) => namedTuple(['key', 'payload', 'score', 'matched'], [key, payload, score, matched]);

function _count_substring(text, sub) {
  let n = 0;
  let i = text.indexOf(sub);
  while (i >= 0) {
    n++;
    i = text.indexOf(sub, i + sub.length);
  }
  return n;
}

/*
 * BM25F over the four fields of a set of skills. `entries` is a list of
 * [key, features, payload]; a missing field counts as empty. `key` must be
 * unique and breaks ties; `payload` comes back unchanged with each result.
 */
class Index {
  constructor(entries, weights, k1 = K1, b = B) {
    this.weights = Object.assign({}, DEFAULT_WEIGHTS, weights || {});
    this.k1 = k1;
    this.b = b;
    const empty = analyze_field('');
    this.docs = [];
    for (const [key, features, payload] of entries) {
      const fields = {};
      for (const f of FIELDS) fields[f] = (features && features[f]) || empty;
      this.docs.push([key, fields, payload]);
    }
    const n = this.docs.length || 1;
    this.avg = {};
    for (const f of FIELDS) {
      let sum = 0;
      for (const d of this.docs) sum += Number(d[1][f].len);
      this.avg[f] = sum / n || 1.0;
    }
    // Field text without whitespace, for substring terms; built on first use and
    // kept apart from the caller's feature objects so those are never modified.
    this.compact = new Map();
  }

  get length() {
    return this.docs.length;
  }

  __len__() {
    return this.docs.length;
  }

  count(field, term) {
    if (term.kind === 'sub') {
      let compact = this.compact.get(field);
      if (compact === undefined) {
        compact = py.remove_whitespace(field.text);
        this.compact.set(field, compact);
      }
      return _count_substring(compact, term.value);
    }
    const terms = field.terms;
    const v = terms && Object.prototype.hasOwnProperty.call(terms, term.value) ? terms[term.value] : 0;
    return Number(v);
  }

  /* Weighted sum of per-field term counts, each normalized by its own field length. */
  combined_tf(fields, term) {
    let total = 0.0;
    for (const f of FIELDS) {
      const raw = this.count(fields[f], term);
      if (raw) {
        const norm = 1.0 - this.b + (this.b * Number(fields[f].len)) / this.avg[f];
        total += (this.weights[f] * raw) / norm;
      }
    }
    return total;
  }

  /* The `k` best results for `keywords`, best first; k = null returns all matches. */
  search(keywords, k = 5) {
    if (k !== null && typeof k === 'object') ({ k = 5 } = k);
    const terms = parse_keywords(keywords);
    const n = this.docs.length;
    const scores = new Map();
    for (const term of terms) {
      const hits = [];
      this.docs.forEach(([, fields], i) => {
        const tf = this.combined_tf(fields, term);
        if (tf > 0) hits.push([i, tf]);
      });
      if (!hits.length) continue;
      const df = hits.length;
      const idf = py.log(1.0 + (n - df + 0.5) / (df + 0.5));
      for (const [i, tf] of hits) {
        let entry = scores.get(i);
        if (!entry) {
          entry = [0.0, []];
          scores.set(i, entry);
        }
        entry[0] += (idf * tf * (this.k1 + 1.0)) / (tf + this.k1);
        if (!entry[1].includes(term.keyword)) entry[1].push(term.keyword);
      }
    }
    let ranked = Array.from(scores.entries());
    ranked.sort((a, b) => {
      if (a[1][0] !== b[1][0]) return a[1][0] > b[1][0] ? -1 : 1;
      return py.compare_strings(String(this.docs[a[0]][0]), String(this.docs[b[0]][0]));
    });
    if (k !== null && k !== undefined) ranked = ranked.slice(0, Math.max(0, k));
    return ranked.map(([i, [score, matched]]) => Result(this.docs[i][0], this.docs[i][2], score, matched));
  }
}

module.exports = {
  ANALYZER_VERSION,
  FIELDS,
  WORD,
  CJK,
  DEFAULT_WEIGHTS,
  K1,
  B,
  normalize,
  stem,
  analyze_field,
  parse_keywords,
  Term,
  Result,
  Index,
};
