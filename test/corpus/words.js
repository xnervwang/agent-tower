// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The made-up words of the test corpus (test/corpus/generate.js): a random generator that a seed fixes, and the text it
 * makes. Nothing here comes from a real conversation: prompts and replies are words drawn from a plain vocabulary,
 * code is built from templates with drawn names, and command output from drawn file names and numbers.
 *
 * rng(...parts) gives a generator fixed by its parts (the corpus seed, an agent, a conversation's number), so that each
 * conversation is the same whatever else the corpus holds. The generator is sfc32 seeded through a 128-bit string hash
 * (cyrb128): quick, and the same on every Node.
 *
 * Long tool output is cut from a pool of blocks made once per seed (blockPool), so that a corpus of gigabytes is not
 * drawn a word at a time.
 */
const crypto = require('crypto');

function cyrb128(str) {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= (h2 ^ h3 ^ h4); h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

function sfc32(a, b, c, d) {
  return () => {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

const VOCAB = ('able about above accept across action active actual add address adjust after again against agent ahead allow almost alone along already also alter always amount angle answer anyone apart appear apply area argument around array arrive aside ask assume attach attempt avoid away back balance bank base basic batch become before begin behind below benefit best better between beyond bind block board body border bottom branch break bridge brief bring broad buffer build bundle button cache call calm card care carry case cause cell center chain change channel chart check choice chunk claim class clean clear click client close cloud code column combine comment common compare complete config connect consider contain content context control copy corner correct count cover create current cursor cycle data date debug decide default define delay delete depend design detail detect device differ direct display divide document domain double draft drive drop during early edge edit effect either element empty enable encode end engine enough enter entry equal error event every exact example except exist expand expect export extend extra fact factor fail fall field figure file fill filter final find finish first fix flag flat float floor flow focus fold follow force form format forward frame free fresh front full function gap gather general give global goal grant graph green grid group grow guard guess half handle happen hash head header height help hidden hint hold hook host hour idea ignore image import include index inner input insert inside install instead issue item join keep kernel key kind label large last later layer layout lead leave left length level limit line link list load local lock log long loop lower main make manage map mark match matter measure member memory merge message method middle minor mode model module moment move name narrow native near need nested network never next node normal note number object offer offset often older open option order origin other outer output owner pack padding page pair panel parent parse part pass patch path pattern pause peak pending period pick piece pixel place plain plan point policy pool port position post power prefer prepare present press prevent print prior private probe process produce program project prompt proper protect prove public pull push query queue quick quiet raise range rate reach read ready reason record reduce refer region release remain remote remove render repeat reply report request require reset resolve rest result return reuse review right root round route rule run safe sample save scale scan scope screen script scroll search second section select send sense series serve session set shape share shift short show side sign signal simple single size skip slice slot small sort source space split stack stage start state status step stop store stream string strong style submit sum support switch symbol sync table tail target task test text theme thread tick time title token tool top total trace track tree trigger trim turn type under unit update upper usage user valid value version view visible wait walk warn watch weight while wide width window word work wrap write yield zone').split(' ');
const NAMES = ['alpha', 'beta', 'gamma', 'delta', 'kappa', 'lumen', 'orbit', 'pivot', 'quartz', 'raven', 'sable', 'tango', 'umber', 'vertex', 'willow', 'xenon', 'yarrow', 'zephyr'];
const EXTS = ['js', 'ts', 'py', 'go', 'rs', 'md', 'json', 'c', 'h', 'sh'];

/* A generator fixed by `parts`: { next() in [0, 1), int(lo, hi) inclusive, pick(list), chance(p), ... }. */
function rng(...parts) {
  const next = sfc32(...cyrb128(parts.join('\u0001')));
  for (let i = 0; i < 12; i++) next();
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = (list) => list[Math.floor(next() * list.length)];
  const r = {
    next, int, pick,
    chance: (p) => next() < p,
    /* An exponential draw with the given mean, cut at `max`. */
    exp: (mean, max = Infinity) => Math.min(max, -Math.log(1 - next()) * mean),
    word: () => pick(VOCAB),
    words: (lo, hi = lo) => { const n = int(lo, hi); const out = new Array(n); for (let i = 0; i < n; i++) out[i] = pick(VOCAB); return out.join(' '); },
    sentence: (lo = 6, hi = 16) => { const s = r.words(lo, hi); return s[0].toUpperCase() + s.slice(1) + '.'; },
    paragraph: (lo = 2, hi = 5) => { const n = int(lo, hi); const out = []; for (let i = 0; i < n; i++) out.push(r.sentence()); return out.join(' '); },
    title: () => { const s = r.words(2, 6); return s[0].toUpperCase() + s.slice(1); },
    ident: () => `${pick(VOCAB)}${pick(VOCAB)[0].toUpperCase()}${pick(VOCAB).slice(1)}`,
    file: () => `${pick(['src', 'lib', 'test', 'docs', 'scripts'])}/${pick(NAMES)}-${pick(VOCAB)}.${pick(EXTS)}`,
    hex: (n) => { let s = ''; while (s.length < n) s += Math.floor(next() * 4294967296).toString(16).padStart(8, '0'); return s.slice(0, n); },
    /* A version 4 UUID made of drawn bits. */
    uuid: () => { const h = r.hex(32); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[int(0, 3)]}${h.slice(17, 20)}-${h.slice(20, 32)}`; },
    /* A version 7 UUID (time first, as Codex's thread ids are) for time `ms`. */
    uuid7: (ms) => { const t = Math.floor(ms).toString(16).padStart(12, '0'); const h = r.hex(20); return `${t.slice(0, 8)}-${t.slice(8, 12)}-7${h.slice(0, 3)}-${'89ab'[int(0, 3)]}${h.slice(4, 7)}-${h.slice(8, 20)}`; },
    code: () => codeOf(r),
  };
  return r;
}

/* A short piece of code in one of a few languages, with drawn names. */
function codeOf(r) {
  const f = r.ident(), a = r.word(), b = r.word(), n = r.int(1, 99);
  switch (r.int(0, 3)) {
    case 0: return `function ${f}(${a}, ${b}) {\n  if (!${a}) return ${n};\n  const ${r.word()}Count = ${a}.length + ${b};\n  return ${r.word()}Count * ${n};\n}\n`;
    case 1: return `def ${f.toLowerCase()}(${a}, ${b}=${n}):\n    """${r.sentence(4, 8)}"""\n    out = [x for x in ${a} if x > ${b}]\n    return sorted(out)\n`;
    case 2: return `fn ${f.toLowerCase()}(${a}: &[u32]) -> u32 {\n    ${a}.iter().filter(|v| **v > ${n}).sum()\n}\n`;
    default: return `const ${f} = (${a}) => ${a}.map((${b}) => ${b} * ${n}).filter(Boolean);\nmodule.exports = { ${f} };\n`;
  }
}

/* Command output of about `bytes` bytes: lines of drawn paths and numbers. */
function outputOf(r, bytes) {
  const lines = [];
  let n = 0;
  while (n < bytes) {
    const l = r.chance(0.5) ? `${r.file()}:${r.int(1, 900)}: ${r.words(3, 9)}` : `${r.int(0, 99999).toString().padStart(6)} ${r.word()} ${r.word()}.${r.pick(EXTS)}`;
    lines.push(l);
    n += l.length + 1;
  }
  return lines.join('\n');
}

/* BLOCKS blocks of BLOCK_BYTES bytes each of drawn output, kept per seed. */
const BLOCKS = 128;
const BLOCK_BYTES = 4096;
const pools = new Map();
function blockPool(seed) {
  const k = String(seed);
  if (!pools.has(k)) {
    const r = rng(k, 'blocks');
    const list = [];
    for (let i = 0; i < BLOCKS; i++) list.push(outputOf(r, BLOCK_BYTES));
    pools.set(k, list);
  }
  return pools.get(k);
}
/* About `bytes` bytes of output from the seed's pool, the blocks drawn with `r`. */
function bigOutput(r, seed, bytes) {
  const pool = blockPool(seed);
  if (bytes <= BLOCK_BYTES) return outputOf(r, bytes);
  const out = [];
  for (let n = 0; n < bytes; n += BLOCK_BYTES) out.push(pool[Math.floor(r.next() * pool.length)]);
  return out.join('\n');
}

/* A stable short hash of text, hex. */
const shortHash = (s, n = 12) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, n);

module.exports = { rng, outputOf, bigOutput, shortHash, VOCAB, NAMES };
