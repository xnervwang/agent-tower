// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the slash menus match and order commands, as each agent's own panel does:
 *
 *   Codex          codexMatcher scores a name as Codex's slash menu scores its commands, and codexScore a command by
 *                  the best of its names; Codex's home page (codex-home.js) and a Codex conversation's page
 *                  (composer.js) both use them
 *   Claude Code    claudeMenu filters and orders sections of commands as the command menu of Claude Code's panel does
 *                  in its new look; the pages of Claude Code's and OpenCode's conversations use it (composer.js), and
 *                  matchIn to mark the words typed in the rows of their / and @ lists. claudeMenuRegrouped does it from
 *                  the sections the panel registers its rows in, and lists them in those of its new look, as the panel
 *                  does with words typed; a Claude Code conversation's page uses it
 *
 * No DOM, so the tests can require it. The pages load it as window.SlashMatch.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SlashMatch = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* ---------- Codex's ---------- */

  /*
   * How well a name answers the words typed after the "/", as Codex's slash menu scores its commands: the words are a
   * pattern that may start anywhere in the name, each later letter of it either going on from the one before or
   * starting a later word of the name ("pm" is Plan mode, "ic" IDE context), a run started inside a word only when it
   * is three letters long or ends the pattern; a space or * in the words matches any run of letters. score(name) is 0
   * for a name that does not answer; else at least 1, the more for a match at the name's start, at a word's start, in
   * the same case and with fewer runs and skipped words, the less the longer the name.
   */
  const SEPARATORS = ' _-:+./\\';
  const isAlnum = (c) => /[a-z0-9]/i.test(c || '');
  const isUpper = (c) => !!c && c.toUpperCase() === c && c.toLowerCase() !== c;
  const isLower = (c) => !!c && c.toLowerCase() === c && c.toUpperCase() !== c;
  const isDigit = (c) => !!c && c >= '0' && c <= '9';
  const isAny = (c) => c === ' ' || c === '*';
  /* Whether name[i] starts a word: a letter or digit after one that is not, a capital after a small letter (or the last
     capital of a run before a small letter), or a digit after a letter. */
  function wordStart(name, i) {
    if (i < 0 || i >= name.length || !isAlnum(name[i])) return false;
    if (i === 0) return true;
    const before = name[i - 1];
    if (!isAlnum(before)) return true;
    return isUpper(name[i]) ? !isUpper(before) || (i + 1 < name.length && isLower(name[i + 1])) : isDigit(name[i]);
  }
  /* Where the degree counts a word as starting: wordStart, the name's start, or after a digit. */
  const startsHere = (name, i) => i === 0 || isDigit(name[i - 1]) || wordStart(name, i);

  /* The degree to which a name answers `pattern` (the words with a * in front, or as the path form makes them), null
     where it does not. A pattern of more than LONG characters is looked for as it is, case aside, anywhere in the name
     when it starts with *, as Codex's matcher does with one that long. */
  const LONG = 100;
  function patternMatcher(pattern) {
    const whole = pattern.length > LONG ? pattern.replace(/\*/g, '') : '';
    const fold = (s) => s.toLowerCase().replace(/ς/g, 'σ');
    const substring = pattern.length > LONG ? (name) => {
      if (name.length < whole.length) return null;
      if (!whole) return [{ start: 0, end: 0 }];
      const at = fold(name).indexOf(fold(whole));
      return at >= 0 && (pattern.startsWith('*') || at === 0) ? [{ start: at, end: at + whole.length }] : null;
    } : null;
    const pat = (substring ? whole : pattern).split('');
    const n = pat.length;
    const upper = pat.map(isUpper);
    const lower = pat.map(isLower);
    const separator = pat.map((c) => SEPARATORS.includes(c));
    const key = [];
    let anyLetter = false;
    let capitalAfter = false;
    let smallLetter = false;
    pat.forEach((c, i) => {
      if (lower[i]) smallLetter = true;
      if (anyLetter && upper[i]) capitalAfter = true;
      if (!isAny(c)) { anyLetter = true; key.push(c.toLowerCase(), c.toUpperCase()); }
    });
    const mixed = smallLetter && capitalAfter;
    const hasDot = pat.includes('.');
    const any = (i) => i >= 0 && i < n && isAny(pat[i]);
    const is = (i, c) => i >= 0 && i < n && pat[i] === c;
    const same = (i, c) => pat[i] === c || pat[i].toLowerCase() === c || pat[i].toUpperCase() === c;
    const indexOf = (name, from, i) => {
      for (let k = from; k < name.length; k++) if (name[k] === pat[i].toUpperCase() || name[k] === pat[i].toLowerCase()) return k;
      return -1;
    };
    function wordStartOf(name, i, from) {
      if (from >= name.length || (mixed && lower[i] && !(i > 0 && separator[i - 1]))) return -1;
      const plain = !isAlnum(pat[i]);
      for (let k = from; ;) {
        k = indexOf(name, k, i);
        if (k < 0) return -1;
        if (plain || wordStart(name, k)) return k;
        k += 1;
      }
    }
    const nextOf = (name, from, i) => (is(i - 1, '*') || separator[i] ? indexOf(name, from, i) : wordStartOf(name, i, from));
    const noDotBetween = (name, from, to, i) => {
      if (to < 0) return -1;
      if (hasDot && !is(i - 1, '.')) for (let k = from; k < to; k++) if (name[k] === '.') return -1;
      return to;
    };
    const longest = (name, i, at) => {
      if (at >= name.length || !same(i, name[at])) return 0;
      let len = 1;
      while (at + len < name.length && i + len < n) {
        const c = name[at + len];
        if (!same(i + len, c)) { if (isDigit(pat[i + len]) && isDigit(pat[i + len - 1]) && isDigit(c)) return 0; break; }
        len += 1;
      }
      return len;
    };
    const inWord = (name, i, at) => is(i - 1, '*') && !any(i + 1) && isAlnum(name[at]) && !wordStart(name, at);
    /* The runs are kept last first; a run that ends where the next begins becomes one with it. */
    const prepend = (runs, at, len) => {
      if (!runs.length) return [{ start: at, end: at + len }];
      const last = runs[runs.length - 1];
      if (last.start === at + len) runs[runs.length - 1] = { start: at, end: last.end };
      else runs.push({ start: at, end: at + len });
      return runs;
    };
    let failed = null;
    function wildcards(name, i, at) {
      if (at < 0) return null;
      if (!any(i)) return i === n ? [] : fragment(name, i, at);
      let k = i;
      do k += 1; while (any(k));
      return k === n ? [] : skipping(name, k, nextOf(name, at, k), true);
    }
    function skipping(name, i, at, loose) {
      if (at < 0) return null;
      const memo = (i * (name.length + 1) + at) * 2 + (loose ? 1 : 0);
      if (failed && failed.has(memo)) return null;
      let best = 0;
      for (let k = at; k >= 0;) {
        const len = !upper[i] || isUpper(name[k]) || wordStart(name, k) || !mixed ? longest(name, i, k) : 0;
        if (len > best) {
          if (!inWord(name, i, k)) best = len;
          const found = inside(name, i, k, len);
          if (found) return found;
        }
        const next = nextOf(name, k + 1, i);
        k = loose ? next : noDotBetween(name, k + 1, next, i);
      }
      (failed || (failed = new Set())).add(memo);
      return null;
    }
    function fragment(name, i, at) {
      const len = longest(name, i, at);
      return len ? inside(name, i, at, len) : null;
    }
    function inside(name, i, at, len) {
      const least = inWord(name, i, at) ? 3 : 1;
      for (let k = least; k < len; k++) {
        if (upper[i + k] && pat[i + k] !== name[at + k]) {
          const found = wildcards(name, i + k, wordStartOf(name, i + k, at + k));
          if (found) return prepend(found, at, k);
        }
      }
      if (i + len >= n) return [{ start: at, end: at + len }];
      for (let k = len; k >= least || (k > 0 && any(i + k)); k--) {
        let found = null;
        if (any(i + k)) found = wildcards(name, i + k, at + k);
        else {
          const next = noDotBetween(name, at + k, nextOf(name, at + k + 1, i + k), i + k);
          if (next >= 0) found = skipping(name, i + k, next, false);
        }
        if (found) return prepend(found, at, k);
      }
      return null;
    }
    function runs(name) {
      if (substring) return substring(name);
      if (name.length < key.length / 2) return null;
      const lastPair = key.length - 2;
      if (lastPair >= 0 && !name.includes(key[lastPair]) && !name.includes(key[lastPair + 1])) return null;
      let got = 0;
      for (let k = 0; k < name.length && got < key.length; k++) {
        if (name[k] !== key[got] && name[k] !== key[got + 1]) continue;
        const before = n - 2;
        if (got === lastPair && before >= 0 && isAlnum(pat[before + 1]) && !any(before) && (k === 0 || !same(before, name[k - 1])) && !wordStart(name, k)) continue;
        got += 2;
      }
      if (got < key.length) return null;
      failed = null;
      return wildcards(name, 0, 0);
    }
    function caseScore(i, sawCapital, runStart, atWord, c) {
      if (runStart && atWord && lower[i]) return -10;
      if (c === pat[i]) return upper[i] ? 50 : atWord ? 1 : 0;
      return atWord || (lower[i] && sawCapital) ? -1 : 0;
    }
    function degree(name) {
      const found = runs(name);
      if (!found) return null;
      if (!found.length) return 0;
      const first = found[found.length - 1];
      let cases = 0;
      let at = -1;
      let skipped = 0;
      let pos = first.start;
      let sawCapital = false;
      for (let r = found.length - 1; r >= 0; r--) {
        const run = found[r];
        for (let k = pos; k < run.start; k++) skipped += startsHere(name, k) ? 1 : 0;
        for (let k = run.start; k < run.end; k++) {
          pos = k + 1;
          const c = name[k];
          at = substring ? at + 1 : pat.findIndex((p, j) => j > at && (p === c.toLowerCase() || p === c.toUpperCase()));
          if (at < 0) break;
          const word = startsHere(name, k);
          if (word) sawCapital = c === pat[at] && upper[at];
          cases += caseScore(at, sawCapital, k === run.start && run !== first, word, c);
        }
      }
      const s = first.start;
      const pathBefore = /[/\\]/.test(name.slice(0, s));
      const atWordStart = s === 0 || (wordStart(name, s) && !wordStart(name, s - 1));
      return (atWordStart ? 1000 : 0) + cases - found.length - 10 * skipped + (pathBefore ? 0 : 2) + (s === 0 ? 10001 : 0) + (found[0].end === name.length ? 1 : 0);
    }
    return degree;
  }
  /* Words with a / or \ in them are a path, as Codex's matcher takes them: each part may start a later part of the name,
     whose own separators count as the parts' boundaries; failing that, the words' last part alone is matched. */
  const PATH_SEPARATORS = ['/', '\\'];
  function codexMatcher(words) {
    const n = String(words || '').trim();
    if (!n) return () => 0;
    const path = PATH_SEPARATORS.some((c) => n.includes(c));
    let pattern = `*${n}`;
    if (path) for (const c of PATH_SEPARATORS) pattern = pattern.split(c).join('*\0*');
    const main = patternMatcher(pattern);
    let last = -1;
    if (path) for (const c of PATH_SEPARATORS) { const i = n.lastIndexOf(c); if (i >= 0 && i < n.length - 1) last = Math.max(last, i); }
    const base = path ? n.slice(last + 1) : n;
    const fallback = base === n ? null : patternMatcher(base);
    return (name) => {
      const full = String(name || '');
      let t = full;
      if (path) for (const c of PATH_SEPARATORS) t = t.split(c).join('\0');
      let d = main(t);
      if (d == null && fallback) d = fallback(t);
      return d == null ? 0 : Math.max(1, 10 * d - full.length);
    };
  }
  /* A command's score: the best of its names' (its title, its id and any other name Codex searches it by); 0 where
     none answers the words. */
  function codexScore(words, names) {
    const score = codexMatcher(words);
    return (Array.isArray(names) ? names : []).reduce((best, n) => (typeof n === 'string' && n ? Math.max(best, score(n)) : best), 0);
  }
  /* Codex's own ids of the commands the pages name otherwise, which Codex's menu scores in place of those names. */
  const CODEX_IDS = Object.freeze({ ide: 'ide-context', plan: 'plan-mode', review: 'review-mode', approve: 'autoreview' });

  /* ---------- Claude Code's ---------- */

  /*
   * How closely a field's text holds the words, as Claude Code's command menu grades it: the bitap search of Fuse.js
   * with the pattern expected at the text's start, a match `d` places later costing d/DISTANCE and each letter it gets
   * wrong 1/length, up to THRESHOLD. grade() is 0 for the same text, -1 for one that does not answer, else the score of
   * the last place the search tried (at least 0.001), the lower the closer. Words longer than PART letters are graded
   * in parts of PART, the last part the last PART letters, each expected where it starts, and the scores averaged.
   */
  const THRESHOLD = 0.3;
  const DISTANCE = 100;
  const PART = 32;

  function bitap(pattern, text, expected) {
    const len = pattern.length;
    const masks = new Map();
    for (let i = 0; i < len; i++) masks.set(pattern[i], (masks.get(pattern[i]) || 0) | (1 << (len - 1 - i)));
    const whole = 1 << (len - 1);
    let best = THRESHOLD;
    let last = 1;
    let found = false;
    let before = null;
    for (let errors = 0; errors <= len && errors / len <= best; errors++) {
      const wrong = errors / len;
      /* The farthest from `expected` a match with this many errors may start. */
      let reach = Math.floor((best - wrong) * DISTANCE) + 1;
      while (reach > 0 && wrong + reach / DISTANCE > best) reach--;
      let low = Math.max(0, expected - reach);
      const high = Math.min(expected + reach + len, text.length);
      const row = new Int32Array(high + 1);
      row[high] = (1 << errors) - 1;
      for (let j = high - 1; j >= low; j--) {
        let bits = ((row[j + 1] << 1) | 1) & (masks.get(text[j]) || 0);
        if (errors > 0) bits |= ((before[j + 1] | before[j]) << 1) | 1 | before[j + 1];
        row[j] = bits;
        if (!(bits & whole)) continue;
        last = wrong + Math.abs(j - expected) / DISTANCE;
        if (last <= best) {
          best = last;
          found = true;
          if (j <= expected) break;
          low = Math.max(0, 2 * expected - j - 1);
        }
      }
      before = row;
    }
    last = Math.max(0.001, last);
    return found ? last : -last;
  }

  function grade(words, text) {
    const pattern = String(words).toLowerCase();
    const t = String(text).toLowerCase();
    if (t === pattern) return 0;
    let total = 0;
    let found = false;
    const parts = Math.ceil(pattern.length / PART);
    for (let p = 0; p < parts; p++) {
      const from = Math.max(0, Math.min(p * PART, pattern.length - PART));
      const s = bitap(pattern.slice(from, from + PART), t, Math.min(from, t.length));
      found = found || s > 0;
      total += Math.abs(s);
    }
    return found ? total / parts : -1;
  }

  /* A field's weight is scaled by 1/sqrt(the number of its words), to three places, as Fuse.js scales it. */
  function fieldNorm(text) {
    const words = (text.match(/[^ ]+/g) || []).length;
    return Math.round((1 / Math.sqrt(words)) * 1000) / 1000;
  }

  /* The fields Claude Code's command menu searches, with their weights; a list's entries are searched last first. */
  const FIELDS = Object.freeze([
    { of: (c) => c.label, weight: 3 },
    { of: (c) => c.aliases, weight: 2 },
    { of: (c) => c.id, weight: 2 },
    { of: (c) => c.description, weight: 0.5 },
  ]);

  /* The entries any of whose fields answers the words, best first: each answering field multiplies the entry's score
     by its grade (a grade of 0 counting as Number.EPSILON) to the power of its weight times fieldNorm. */
  function fuzzySearch(entries, words) {
    const found = [];
    entries.forEach((entry) => {
      let score = 1;
      let hit = false;
      for (const field of FIELDS) {
        const value = field.of(entry.cmd);
        for (const text of Array.isArray(value) ? value.slice().reverse() : [value]) {
          if (typeof text !== 'string' || !text.trim()) continue;
          const g = grade(words, text);
          if (g < 0) continue;
          hit = true;
          score *= (g || Number.EPSILON) ** (field.weight * fieldNorm(text));
        }
      }
      if (hit) found.push({ entry, score });
    });
    return found.sort((a, b) => a.score - b.score);
  }

  const bare = (label) => (label.startsWith('/') ? label.slice(1) : label);
  const aliasesOf = (cmd) => (Array.isArray(cmd.aliases) ? cmd.aliases.filter((a) => typeof a === 'string') : []);

  /*
   * The sections of commands that answer `q`, as Claude Code's menu orders them: an exact name or alias first, then a
   * name or alias starting with q, then the rest; among those, commands without a sortPriority before those with one,
   * then by the search's order, a command typed in full first and a command as early as the best of its family (a name
   * that goes on after a "-"), then the shorter name. A section comes where its first command does; inside it the
   * commands keep that order but for a higher sortPriority first.
   */
  function claudeOrder(sections, q) {
    const entries = sections.flatMap(([section, list]) => list.map((cmd) => ({ cmd, section })));
    const found = fuzzySearch(entries, q);
    const name = (cmd) => bare(cmd.label.toLowerCase());
    const alias = (cmd, test) => aliasesOf(cmd).some((a) => test(a.toLowerCase()));
    const tier = (cmd) => {
      if (name(cmd) === q || alias(cmd, (a) => a === q)) return 0;
      return name(cmd).startsWith(q) || alias(cmd, (a) => a.startsWith(q)) ? 1 : 2;
    };
    const tiers = new Map(found.map(({ entry }) => [entry.cmd, tier(entry.cmd)]));
    const place = new Map(found.map(({ entry }, i) => [entry.cmd, i]));
    const starting = found.map(({ entry }) => entry.cmd).filter((c) => c.sortPriority === undefined && name(c).startsWith(q));
    for (const a of starting) for (const b of starting) if (b.label.startsWith(`${a.label}-`)) place.set(a, Math.min(place.get(a), place.get(b)));
    for (const a of starting) if (name(a) === q) place.set(a, place.get(a) - found.length);
    const prior = (c) => (c.sortPriority !== undefined ? 1 : 0);
    found.sort((x, y) => {
      const a = x.entry.cmd;
      const b = y.entry.cmd;
      return tiers.get(a) - tiers.get(b) || prior(a) - prior(b) || place.get(a) - place.get(b) || a.label.length - b.label.length;
    });
    const out = new Map();
    for (const { entry } of found) {
      if (!out.has(entry.section)) out.set(entry.section, []);
      out.get(entry.section).push(entry.cmd);
    }
    for (const list of out.values()) list.sort((a, b) => tiers.get(a) - tiers.get(b) || (b.sortPriority || 0) - (a.sortPriority || 0));
    return [...out];
  }

  /* Whether q is a good match for a command: with any ":", "_", "-" or space taken out, the start of its name or of an
     alias from one of their words on. */
  const SPLIT = /[:_\s-]+/g;
  function claudeGood(q, cmd) {
    const want = String(q).toLowerCase().trim().split(SPLIT).join('');
    if (!want) return false;
    return [bare(cmd.label), ...aliasesOf(cmd)].some((n) => {
      const words = n.toLowerCase().split(SPLIT).filter(Boolean);
      return words.some((_, i) => words.slice(i).join('').startsWith(want));
    });
  }

  /* With a good match first, the menu leaves out the commands the search only came near: it keeps those that are a
     good match or whose name, id, description, alias or words beside it in the menu (`hint`) hold q. */
  function withoutNearMisses(sections, q) {
    const first = sections.length ? sections[0][1][0] : undefined;
    if (!first || !claudeGood(q, first)) return sections;
    const keeps = (c) => claudeGood(q, c) || [c.label, String(c.id || '').replace('slash-command-', ''), c.description, c.menuDescription, c.hint, ...aliasesOf(c)]
      .some((s) => typeof s === 'string' && s.toLowerCase().includes(q));
    return sections.map(([section, list]) => [section, list.filter(keeps)]).filter(([, list]) => list.length);
  }

  /*
   * Claude Code's command menu for the words typed after the "/": `sections` [[name, commands]] in the panel's order,
   * each command { label, id, description, menuDescription, aliases, sortPriority } as the panel has them (a slash
   * command's label "/<name>" and id "slash-command-<name>"). Returns the sections that answer, as claudeOrder orders
   * them and withoutNearMisses leaves them; with no words, every section that has a command, in their order.
   */
  function claudeMenu(sections, query) {
    const lower = String(query || '').toLowerCase();
    const q = lower.startsWith('/') ? lower.slice(1) : lower;
    const given = (Array.isArray(sections) ? sections : []).map(([section, list]) => [section, (Array.isArray(list) ? list : [])
      .filter((c) => c && typeof c.label === 'string')]).filter(([, list]) => list.length);
    return q ? withoutNearMisses(claudeOrder(given, q), q) : given;
  }

  /*
   * Claude Code's command menu for the words typed after the "/" (`query`, not empty) as its panel matches them in its
   * new look: `sections` [[name, commands]] are the sections the panel registers its rows in, each in the order the
   * panel keeps it, each command as there (claudeMenu). The commands are searched and ordered as claudeOrder does, then
   * listed in the sections of the new look: each in its `group` (else its own section's name), the sections in the
   * order their first command comes in, going through the ordered sections and their commands in turn, a command
   * keeping that place in its new section; a command with `shown` ({ label, aliases }) is listed by those, the name
   * its new look gives it and the one it is registered by. withoutNearMisses then leaves out the near misses.
   */
  function claudeMenuRegrouped(sections, query) {
    const lower = String(query || '').toLowerCase();
    const q = lower.startsWith('/') ? lower.slice(1) : lower;
    const given = (Array.isArray(sections) ? sections : []).map(([section, list]) => [section, (Array.isArray(list) ? list : [])
      .filter((c) => c && typeof c.label === 'string')]).filter(([, list]) => list.length);
    if (!q) return given;
    const out = new Map();
    for (const [section, list] of claudeOrder(given, q)) {
      for (const c of list) {
        const group = typeof c.group === 'string' && c.group ? c.group : section;
        if (!out.has(group)) out.set(group, []);
        out.get(group).push(c.shown ? { ...c, ...c.shown } : c);
      }
    }
    return withoutNearMisses([...out], q);
  }

  /*
   * Where Claude Code's panel marks the words typed in a row's text: the places in `text` of the letters of `typed`
   * (already in small letters), in order. A run where the text holds the words as they are; failing that, with `apart`
   * (the @ list's file names), each letter at its first place after the one before; else none. None when any letter is
   * missing, or when the text changes length in small letters. With a letter outside ASCII in either, the letters are
   * compared with their accents taken off, and a mark covers the whole character a letter came from.
   */
  const ACCENTS = /[\u0300-\u036f]/;
  function letterMap(s) {
    let letters = '';
    const from = [];
    for (let i = 0; i < s.length; i++) {
      for (const c of s.charAt(i).normalize('NFD').toLowerCase()) {
        if (ACCENTS.test(c)) continue;
        letters += c;
        for (let k = 0; k < c.length; k++) from.push(i);
      }
    }
    return { letters, from };
  }
  function placesIn(text, typed, apart) {
    const lower = text.toLowerCase();
    if (!typed || lower.length !== text.length) return [];
    const at = lower.indexOf(typed);
    if (at >= 0) return Array.from({ length: typed.length }, (_, k) => at + k);
    const out = [];
    for (let i = 0; apart && i < typed.length; i++) {
      const k = lower.indexOf(typed.charAt(i), (out.length ? out[out.length - 1] : -1) + 1);
      if (k < 0) return [];
      out.push(k);
    }
    return out;
  }
  function matchIn(text, typed, apart = false) {
    const t = String(text || '');
    const q = String(typed || '');
    if (!q || !/[^\0-\x7f]/.test(t + q)) return placesIn(t, q, apart);
    const { letters, from } = letterMap(t);
    const out = new Set();
    for (const i of placesIn(letters, letterMap(q).letters, apart)) {
      const start = from[i] !== undefined ? from[i] : 0;
      const end = Math.max(start + 1, from[i + 1] !== undefined ? from[i + 1] : t.length);
      for (let k = start; k < end; k++) out.add(k);
    }
    return [...out];
  }

  return { codexMatcher, codexScore, CODEX_IDS, grade, claudeGood, claudeMenu, claudeMenuRegrouped, matchIn };
}));
