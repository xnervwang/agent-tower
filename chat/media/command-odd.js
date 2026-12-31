// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The characters of a command that do not show as what they are, found as the Claude Code panel finds them for its
 * request card (media/command-lines.js draws each in a box of its own, and the card then says that the command has
 * unusual characters):
 *
 *   hidden   a character that draws nothing or changes how the text around it shows: a control character but a tab, a
 *            line or paragraph separator, a default ignorable character (a soft hyphen, a zero width space or joiner, a
 *            direction mark, embedding, override or isolate, a variation selector, a tag). One that the text around it
 *            uses is not odd (fitsHere): a joiner or a non-joiner by a letter of a script written with them, a zero
 *            width space between words of Thai, Lao, Khmer or Myanmar, a direction mark on a line with right-to-left
 *            letters, a variation selector after an emoji or a symbol it styles, the joiners of an emoji sequence, the
 *            tags of the flags of England, Scotland and Wales. In a word with plain ASCII in it, or one of characters
 *            that draw nothing alone, only those of an emoji sequence are not odd.
 *   blank    a character that draws as a blank (the braille blank, the object replacement character) beside one that
 *            does not
 *   broken   half of a surrogate pair without its other half
 *   named    an escape that names a direction mark (\u202E), or a hidden character as a request card writes one
 *            («U+200B»)
 *
 * Only a line's first LOOKED_AT characters are looked at one by one: the rest of a longer line is odd from where it has
 * anything but plain ASCII or an escape. The panel also takes a word whose letters all look like ASCII ones (a word of
 * Cyrillic letters that look like Latin ones) for one with plain ASCII in it, from a table of such letters not kept
 * here.
 *
 * A request card shows a command with its hidden characters written as «U+XXXX» (visible): every direction mark,
 * embedding, override and isolate, as the panel writes them, and each other hidden character that is odd where it is.
 *
 * oddRanges, hasOdd and visible have no DOM, so the tests can require them. The pages load the file as
 * window.CommandOdd.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CommandOdd = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const LOOKED_AT = 2000;
  /* The most odd runs a line has: those after them are one run to the line's end. */
  const MOST = 20;
  /* How many characters before one the rules look back through. */
  const SEEN = 16;

  /* The characters, besides the control characters and the line and paragraph separators, that draw nothing or change
     how the text around them shows, as [first, last]: Unicode's default ignorable characters, with the interlinear
     annotation marks, the Brahmi number joiner, the Egyptian hieroglyph format controls and the Khitan filler. */
  const HIDDEN = Object.freeze([
    [0x00ad, 0x00ad], // soft hyphen
    [0x034f, 0x034f], // combining grapheme joiner
    [0x061c, 0x061c], // Arabic letter mark
    [0x115f, 0x1160], // Hangul choseong and jungseong fillers
    [0x17b4, 0x17b5], // Khmer inherent vowels
    [0x180b, 0x180f], // Mongolian free variation selectors and vowel separator
    [0x200b, 0x200f], // zero width space, non-joiner and joiner; left-to-right and right-to-left marks
    [0x202a, 0x202e], // direction embeddings and overrides, pop directional formatting
    [0x2060, 0x206f], // word joiner, invisible operators, direction isolates, deprecated format characters
    [0x3164, 0x3164], // Hangul filler
    [0xfe00, 0xfe0f], // variation selectors
    [0xfeff, 0xfeff], // zero width no-break space
    [0xffa0, 0xffa0], // halfwidth Hangul filler
    [0xfff0, 0xfffb], // unassigned specials, interlinear annotation marks
    [0x1107f, 0x1107f], // Brahmi number joiner
    [0x13430, 0x1343f], // Egyptian hieroglyph format controls
    [0x16fe4, 0x16fe4], // Khitan small script filler
    [0x1bca0, 0x1bca3], // shorthand format controls
    [0x1d173, 0x1d17a], // musical symbol beams, ties, slurs and phrases
    [0xe0000, 0xe0fff], // tags, variation selectors supplement
  ].map(Object.freeze));
  function hidden(cp) {
    if (cp === undefined) return false;
    if (cp < 0xa0) return (cp < 0x20 && cp !== 0x09 && cp !== 0x0a) || cp >= 0x7f;
    if (cp === 0x2028 || cp === 0x2029) return true;
    let lo = 0;
    let hi = HIDDEN.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cp < HIDDEN[mid][0]) hi = mid;
      else if (cp > HIDDEN[mid][1]) lo = mid + 1;
      else return true;
    }
    return false;
  }
  /* The characters that end a line. */
  const breaksLine = (cp) => cp === 0x0a || cp === 0x0b || cp === 0x0c || cp === 0x0d || cp === 0x85 || cp === 0x2028 || cp === 0x2029;
  /* The characters that draw as a blank: the braille blank, the object replacement character, the Egyptian hieroglyph
     blanks, the null notehead and a few more. */
  const BLANK = /[\u{1cbb}\u{1cbc}\u{2800}\u{fffc}\u{133fc}\u{13441}\u{13442}\u{16910}\u{1d159}]/u;

  /* ---------- what a character is ---------- */

  const kind = (re) => (cp) => cp !== undefined && re.test(String.fromCodePoint(cp));
  const isLetter = kind(/^\p{L}$/u);
  const isMark = kind(/^\p{M}$/u);
  const isDigit = kind(/^\p{Nd}$/u);
  const isSpace = kind(/^\p{White_Space}$/u);
  const isPictograph = kind(/^\p{Extended_Pictographic}$/u);
  const isEmoji = kind(/^[\p{Emoji}\p{Extended_Pictographic}]$/u);
  const isMath = kind(/^\p{Sm}$/u);
  const isBrahmi = kind(/^\p{Script=Brahmi}$/u);
  /* The scripts whose letters take the first variation selector. */
  const takesVariant = kind(/^[\p{Script=Myanmar}\p{Script=Phags_Pa}\p{Script=Manichaean}]$/u);
  const isAsciiDigit = (cp) => cp >= 0x30 && cp <= 0x39;
  const isSkinTone = (cp) => cp >= 0x1f3fb && cp <= 0x1f3ff;
  /* What a keycap is made on: a digit, # or *. */
  const isKeycapBase = (cp) => isAsciiDigit(cp) || cp === 0x23 || cp === 0x2a;
  /* The scripts `names`: `base` a character of one of them, `mark` a mark they use; with `own`, a mark of theirs alone.
     Each is made the first time it is asked. */
  function scripts(names, own) {
    const of = (prop) => kind(new RegExp(`^[${names.split(' ').map((n) => `\\p{${prop}=${n}}`).join('')}]$`, 'u'));
    let base = null;
    let mark = null;
    return Object.freeze({
      base: (cp) => (base || (base = of('Script')))(cp),
      mark: (cp) => (mark || (mark = of(own ? 'Script' : 'Script_Extensions')))(cp),
    });
  }
  /* The scripts written with a zero width non-joiner, with a zero width joiner after their letters, and with one
     before them; those whose words a zero width space parts; and four that their own format characters belong to. */
  const NON_JOINED = scripts('Arabic Syriac Nko Mongolian Devanagari Bengali Gurmukhi Gujarati Oriya Tamil Telugu Kannada Malayalam Sinhala Myanmar Khmer Tibetan');
  const JOINED_AFTER = scripts('Devanagari Bengali Gurmukhi Gujarati Oriya Tamil Telugu Kannada Malayalam Sinhala Myanmar Khmer Tibetan Arabic Syriac Tifinagh');
  const JOINED_BEFORE = scripts('Arabic Syriac Mongolian Nko');
  const SPACED = scripts('Khmer Thai Lao Myanmar', true);
  const KHMER = scripts('Khmer', true);
  const MONGOLIAN = scripts('Mongolian', true);
  const EGYPTIAN = scripts('Egyptian_Hieroglyphs', true);
  const DUPLOYAN = scripts('Duployan', true);
  /* The scripts written right to left, and those of them written as Arabic is, whose letters an Arabic letter mark
     goes with; a letter of theirs counts only in the blocks right-to-left scripts are in. */
  const isRtl = kind(/^[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}\p{Script=Yezidi}]$/u);
  const isArabicLike = kind(/^[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Hanifi_Rohingya}]$/u);
  const inRtlBlock = (cp) => (cp >= 0x0590 && cp <= 0x08ff) || (cp >= 0xfb1d && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff)
    || (cp >= 0x10800 && cp <= 0x10fff) || (cp >= 0x1e800 && cp <= 0x1efff);
  /* Whether a letter goes right to left: one of those scripts, or the Arabic tatweel. */
  const goesLeft = (cp) => cp === 0x0640 || isRtl(cp);

  /* ---------- the hidden characters the text around them uses ---------- */

  /* `seen` holds the characters before the one looked at, newest last, each { cp, kept }: `kept` for a hidden one that
     fits where it is. */
  const last = (seen) => (seen.length ? seen[seen.length - 1] : null);
  /* Whether the last character before, past the marks of `set`, is a letter of it (with `anyChar`, any character of
     it); never right after a hidden character kept. */
  function lastOf(seen, set, anyChar) {
    const l = last(seen);
    if (l && l.kept) return false;
    for (let n = seen.length - 1; n >= 0; n--) {
      const cp = seen[n].cp;
      if (isMark(cp)) {
        if (!set.mark(cp)) return false;
        continue;
      }
      return anyChar ? set.base(cp) : isLetter(cp) && set.base(cp);
    }
    return false;
  }
  /* Whether `next`, the character after, is one that shows and is `test`; and a letter of the scripts `set`. */
  const nextIs = (next, test) => next !== undefined && !hidden(next) && test(next);
  const nextLetterOf = (next, set) => nextIs(next, (cp) => isLetter(cp) && set.base(cp));
  /* Whether a zero width joiner goes between two emoji: after an emoji, past an emoji selector and a skin tone, and
     before one. */
  function joinsEmoji(seen, next) {
    const back = (n) => (seen.length > n ? seen[seen.length - 1 - n].cp : undefined);
    const prev = back(0);
    if (prev === undefined || prev === 0x200d) return false;
    let base = prev;
    if (base === 0xfe0f || isSkinTone(base)) {
      base = back(1);
      if (base !== undefined && (base === 0xfe0f || isSkinTone(base))) base = back(2);
    }
    return isPictograph(base) && nextIs(next, isPictograph);
  }
  /* Whether a direction mark before `next` changes nothing: `next` and the last character before it past marks are
     letters going the same way, or digits; or a hidden character comes between them. */
  function pointless(seen, next) {
    const letter = isLetter(next);
    if (!letter && !isDigit(next)) return false;
    for (let n = seen.length - 1; n >= 0; n--) {
      const cp = seen[n].cp;
      if (hidden(cp)) return true;
      if (isMark(cp)) continue;
      return letter ? isLetter(cp) && goesLeft(cp) === goesLeft(next) : isDigit(cp);
    }
    return seen.length >= SEEN;
  }
  /* Whether hidden character `cp` fits where it is: after the characters `seen`, before `next`, on a line that `line`
     tells about (rtl, arabic). */
  function fitsHere(cp, next, seen, line) {
    const l = last(seen);
    const prev = l ? l.cp : undefined;
    /* Not right after a hidden character kept; and with a character before, too. */
    const unkept = !(l && l.kept);
    const free = !!l && unkept;
    if (cp >= 0x180b && cp <= 0x180f) return lastOf(seen, MONGOLIAN) || (unkept && nextLetterOf(next, MONGOLIAN));
    if (cp >= 0x13430 && cp <= 0x1343f) return lastOf(seen, EGYPTIAN) || (unkept && nextLetterOf(next, EGYPTIAN));
    if (cp >= 0x1bca0 && cp <= 0x1bca3) return lastOf(seen, DUPLOYAN) || (unkept && nextLetterOf(next, DUPLOYAN));
    switch (cp) {
      case 0x200c: // zero width non-joiner
        return lastOf(seen, NON_JOINED) || (free && nextLetterOf(next, NON_JOINED) && !isSpace(prev) && !isMark(prev));
      case 0x200d: // zero width joiner
        return lastOf(seen, JOINED_AFTER) || joinsEmoji(seen, next)
          || (free && nextLetterOf(next, JOINED_BEFORE) && !isLetter(prev) && !isDigit(prev) && !isMark(prev));
      case 0x200b: { // zero width space
        const parts = lastOf(seen, SPACED, true);
        const toWord = nextIs(next, SPACED.base) && !isMark(next);
        return (parts && (toWord || nextIs(next, isAsciiDigit))) || (toWord && free && isAsciiDigit(prev));
      }
      case 0xfe0e: // text presentation selector
      case 0xfe0f: // emoji presentation selector
        return free && ((prev >= 0xa9 && isEmoji(prev)) || (isKeycapBase(prev) && next === 0x20e3));
      case 0xfe00:
      case 0xfe01:
      case 0xfe02:
        return free && (EGYPTIAN.base(prev) || (cp === 0xfe00 && ((prev >= 0x2200 && prev <= 0x2aff && isMath(prev)) || takesVariant(prev))));
      case 0x200e: // left-to-right mark
      case 0x200f: // right-to-left mark
      case 0x061c: // Arabic letter mark
        return (cp === 0x061c ? line.arabic() : line.rtl()) && unkept
          && (next === undefined || breaksLine(next) || (!hidden(next) && !isMark(next))) && !pointless(seen, next);
      case 0x034f: // combining grapheme joiner
        return (free && isMark(prev)) || (unkept && nextIs(next, isMark));
      case 0x17b4:
      case 0x17b5:
        return lastOf(seen, KHMER);
      case 0x1107f:
        return free && isBrahmi(prev) && nextIs(next, isBrahmi);
      default:
        return false;
    }
  }

  /* Where the tags after a black flag end, at `from` in `text`, when they spell the flag of England, Scotland or Wales
     and a cancel tag ends them; 0 otherwise. */
  const FLAGS = Object.freeze(['gbeng', 'gbsct', 'gbwls']);
  function flagEnd(text, from) {
    let name = '';
    for (let i = from, n = 0; i < text.length && n < 6; n++) {
      const cp = text.codePointAt(i);
      i += cp > 0xffff ? 2 : 1;
      if (cp === 0xe007f) return FLAGS.includes(name) ? i : 0;
      if (cp < 0xe0061 || cp > 0xe007a) return 0;
      name += String.fromCharCode(cp - 0xe0000);
    }
    return 0;
  }

  /* The offsets in `text` of the characters that do not fit where they are: each hidden character the text around it
     does not use (fitsHere), each that ends a line but a line feed, and each half of a surrogate pair alone. */
  function misfits(text) {
    const out = new Set();
    if (!/[^\t\n -~]/.test(text)) return out;
    /* The character at `i`, a half of a surrogate pair alone as the replacement character. */
    const cpAt = (i) => {
      const cp = text.codePointAt(i);
      return cp >= 0xd800 && cp <= 0xdfff ? 0xfffd : cp;
    };
    const seen = [];
    const push = (cp, kept) => {
      seen.push({ cp, kept });
      if (seen.length > SEEN) seen.shift();
    };
    /* Whether the line from `start` on has a letter of `test`, worked out the first time a mark on it asks. */
    let start = 0;
    let has = {};
    const lineHas = (key, test) => {
      if (has[key] === undefined) {
        has[key] = false;
        for (let j = start; j < text.length;) {
          const cp = cpAt(j);
          if (breaksLine(cp)) break;
          if (inRtlBlock(cp) && isLetter(cp) && test(cp)) { has[key] = true; break; }
          j += cp > 0xffff ? 2 : 1;
        }
      }
      return has[key];
    };
    const line = { rtl: () => lineHas('rtl', isRtl), arabic: () => lineHas('arabic', isArabicLike) };
    for (let i = 0; i < text.length;) {
      const raw = text.codePointAt(i);
      const cp = cpAt(i);
      const end = i + (cp > 0xffff ? 2 : 1);
      if (!hidden(cp)) {
        if (cp === 0x0a) { start = end; has = {}; }
        if (cp === 0x1f3f4) {
          const flag = flagEnd(text, end);
          if (flag) {
            push(cp, false);
            for (let j = end; j < flag; j += 2) push(text.codePointAt(j), true);
            i = flag;
            continue;
          }
        }
        if (raw !== cp) out.add(i);
        push(cp, false);
        i = end;
        continue;
      }
      if (breaksLine(cp)) {
        out.add(i);
        push(0x0a, false);
        start = end;
        has = {};
        i = end;
        continue;
      }
      if (fitsHere(cp, end < text.length ? cpAt(end) : undefined, seen, line)) push(cp, true);
      else out.add(i);
      i = end;
    }
    return out;
  }

  /* The words of a line, and its single spaces: runs between ASCII punctuation (but _) and spaces. */
  const WORDS = /[^`~!@#$%^&*()\-=+[{\]}\\|;:'",.<>/?\s]+|\s/gu;
  /* An emoji's selector, or a joiner after an emoji, a skin tone or an emoji selector: a part of an emoji sequence. */
  const IN_EMOJI = /(?:[\u{fe0e}\u{fe0f}]|[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{fe0f}]\u{200d})$/u;
  /* The characters above ASCII that draw nothing or as a space, as [first, last], as the editor counts them when it
     highlights them: the spaces, the default ignorable characters but a few rare ones, and the blanks. */
  const UNSEEN = Object.freeze([
    [0x00a0, 0x00a0], [0x00ad, 0x00ad], [0x034f, 0x034f], [0x061c, 0x061c], [0x115f, 0x1160], [0x17b4, 0x17b5],
    [0x180b, 0x180e], [0x1cbb, 0x1cbc], [0x2000, 0x200f], [0x202a, 0x202f], [0x205f, 0x206f], [0x2800, 0x2800],
    [0x3000, 0x3000], [0x3164, 0x3164], [0xfe00, 0xfe0f], [0xfeff, 0xfeff], [0xffa0, 0xffa0], [0xfff0, 0xfff8],
    [0xfffc, 0xfffc], [0x133fc, 0x133fc], [0x1d173, 0x1d17a], [0xe0000, 0xe007f], [0xe0100, 0xe01ef],
  ].map(Object.freeze));
  const unseen = (cp) => UNSEEN.some(([a, b]) => cp >= a && cp <= b);
  /* The runs of `text` that are hidden or blank characters out of place, and halves of pairs alone, as [start, end]. */
  function hiddenRuns(text) {
    const out = [];
    if (!/[^\t -~]/.test(text)) return out;
    const misfit = misfits(text);
    for (const m of text.matchAll(WORDS)) {
      const chars = [...m[0]];
      /* A word with no plain ASCII in it, and not of characters that draw nothing alone. */
      const foreign = !/[\t -~]/.test(m[0]) && !chars.every((c) => unseen(c.codePointAt(0)));
      let at = m.index;
      for (const c of chars) {
        const from = at;
        at += c.length;
        const spared = foreign || IN_EMOJI.test(text.slice(Math.max(0, from - 2), at));
        const blank = BLANK.test(c) && /[^\s\u{2800}-\u{28ff}]/u.test(text.charAt(from - 1) + text.charAt(at));
        if (misfit.has(from) || (!spared && hidden(c.codePointAt(0))) || blank) {
          const run = out[out.length - 1];
          if (run && run[1] === from) run[1] = at;
          else out.push([from, at]);
        }
      }
    }
    return out;
  }

  /* An escape as a request card writes a character (claude-command-cap.js), one naming a direction mark, and one in a
     command's own words that names a direction mark. */
  const NAMED = /\u{ab}U\+([0-9A-F]{4,5})\u{bb}/gu;
  const NAMED_MARK = /\u{ab}U\+(?:061C|200[EF]|202[A-E]|206[6-9])\u{bb}/gu;
  const ESCAPED_MARK = /\\u(?:061C|200[EF]|202[A-E]|206[6-9])/g;
  const NAMES_HIDDEN = /^[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u{2028}\u{2029}]$/u;
  const namesHidden = (hex) => NAMES_HIDDEN.test(String.fromCodePoint(parseInt(hex, 16)));
  const spans = (text, re, keep = () => true) => [...text.matchAll(re)].filter(keep).map((m) => [m.index, m.index + m[0].length]);

  /* Where line `line` has odd characters, as [start, end] runs in order: the escapes that name hidden characters, the
     hidden and blank characters out of place (the escapes counted as punctuation, one naming a direction mark as
     punctuation with a letter at its end), and the escapes in its words that name direction marks. A line longer than
     LOOKED_AT is odd from where its rest has anything but plain ASCII or an escape; past `most` runs, the rest is one
     run to the line's end. */
  function oddRanges(line, most = MOST) {
    const text = typeof line === 'string' ? line : String(line == null ? '' : line);
    const head = text.slice(0, LOOKED_AT);
    const looked = head.replace(NAMED_MARK, (m) => `${'/'.repeat(m.length - 1)}a`)
      .replace(NAMED, (m, hex) => (namesHidden(hex) ? '/'.repeat(m.length) : m))
      .replace(/^\u{bb}/u, '/');
    const runs = [
      ...spans(head, NAMED, (m) => namesHidden(m[1])),
      ...hiddenRuns(looked),
      ...spans(head, ESCAPED_MARK),
    ].sort((a, b) => a[0] - b[0]);
    if (text.length > LOOKED_AT) {
      /* The rest starts back where an escape could have been cut in two, and not inside a surrogate pair. */
      let cut = LOOKED_AT - 7;
      if (/^[\u{d800}-\u{dbff}]$/u.test(text.charAt(cut - 1))) cut--;
      if (/[^\t -~]|\\u/.test(text.slice(cut))) {
        const i = runs.findIndex((r) => r[1] > cut);
        const from = i === -1 ? cut : runs.splice(i)[0][0];
        runs.push([Math.min(from, cut), text.length]);
      }
    }
    if (runs.length > most) runs.splice(most, Infinity, [runs[most][0], text.length]);
    return runs;
  }
  /* Whether any line of `command` has an odd character. */
  function hasOdd(command) {
    const text = typeof command === 'string' ? command : String(command == null ? '' : command);
    return text.split('\n').some((l) => oddRanges(l, 0).length > 0);
  }

  /* The characters that turn the direction of the text around them, which the panel writes by their code wherever they
     are. */
  const DIRECTION = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
  const escaped = (ch) => `\u{ab}U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}\u{bb}`;
  /* `command` as a request card shows it: each direction mark, embedding, override and isolate, and each other hidden
     character on a line where the text around it does not use it (a control character but a tab, a zero width or
     other default ignorable character in one of the line's odd runs), written as «U+XXXX», so that what the card shows
     is what runs. A line feed, a tab, and a joiner or a selector that a letter or an emoji uses stay as they are; the
     escape is then an odd run of its own (NAMED). */
  function visible(command) {
    const text = typeof command === 'string' ? command : String(command == null ? '' : command);
    if (!/[^\t\n -~]/.test(text)) return text;
    const plain = (s) => [...s].map((ch) => (DIRECTION.test(ch) ? escaped(ch) : ch)).join('');
    const odd = (s) => [...s].map((ch) => (DIRECTION.test(ch) || hidden(ch.codePointAt(0)) ? escaped(ch) : ch)).join('');
    return text.split('\n').map((line) => {
      let out = '';
      let from = 0;
      for (const [start, end] of oddRanges(line, Infinity)) {
        out += plain(line.slice(from, start)) + odd(line.slice(start, end));
        from = end;
      }
      return out + plain(line.slice(from));
    }).join('\n');
  }

  return { oddRanges, hasOdd, hidden, visible, LOOKED_AT, MOST };
}));
