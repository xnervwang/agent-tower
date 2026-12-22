'use strict';
/*
 * A small parser for the YAML frontmatter of SKILL.md files: the port of
 * skillfind/frontmatter.py. It reads top-level `key: value` pairs as strings and
 * reports what it cannot read in `problems` instead of throwing.
 */
const py = require('./pycompat');

// `.` in Python's re matches anything but "\n"; JavaScript's also stops at "\r",
// U+2028 and U+2029, so the patterns spell out [^\n].
const KEY = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)[ \t]*:(?:[ \t]+([^\n]*))?$/;
const BLOCK = /^([>|])([+-]?)(\p{Nd}*)([+-]?)[ \t]*(?:#[^\n]*)?$/u;
const HEX4 = /^[0-9a-fA-F]{4}$/;
const DQ_ESCAPES = { '"': '"', '\\': '\\', '/': '/', n: '\n', t: '\t', r: '\r', 0: '\0', ' ': ' ' };

function _unescape_double(s) {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) {
      const next = s[i + 1];
      if (Object.prototype.hasOwnProperty.call(DQ_ESCAPES, next)) {
        out += DQ_ESCAPES[next];
        i += 2;
        continue;
      }
      if (next === 'u' && HEX4.test(s.slice(i + 2, i + 6))) {
        out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
        i += 6;
        continue;
      }
    }
    out += c;
    i += 1;
  }
  return out;
}

/* Index of the quote that closes a value opened with `quote` (s starts after it), or -1. */
function _closing_quote(s, quote) {
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (quote === '"' && c === '\\') {
      i += 2;
      continue;
    }
    if (c === quote) {
      if (quote === "'" && s.slice(i + 1, i + 2) === "'") {
        i += 2;
        continue;
      }
      return i;
    }
    i += 1;
  }
  return -1;
}

function _strip_comment(value) {
  const m = /[ \t]#/.exec(value);
  return m ? value.slice(0, m.index) : value;
}

function _is_continuation(line) {
  return line.slice(0, 1) === ' ' || line.slice(0, 1) === '\t' || !py.strip(line);
}

/* Parse the text between the `---` lines. Returns [fields, problems]. */
function parse(block) {
  const lines = block.split('\n');
  const fields = new Map();
  const problems = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const lineno = i + 1;
    i += 1;
    if (!py.strip(line) || py.lstrip(line).startsWith('#')) continue;
    if (line[0] === ' ' || line[0] === '\t') {
      problems.push('frontmatter line ' + lineno + ' is indented but follows no key');
      continue;
    }
    const m = KEY.exec(line);
    if (!m) {
      problems.push('frontmatter line ' + lineno + " is not 'key: value'");
      continue;
    }
    const key = m[1];
    let value = py.strip(m[2] || '');

    const blockM = BLOCK.exec(value);
    if (blockM) {
      const folded = blockM[1] === '>';
      const body = [];
      while (i < lines.length && _is_continuation(lines[i])) {
        body.push(py.strip(lines[i]));
        i += 1;
      }
      while (body.length && !body[body.length - 1]) body.pop();
      value = folded ? body.filter((part) => part).join(' ') : body.join('\n');
    } else if (value[0] === '"' || value[0] === "'") {
      const quote = value[0];
      let text = value.slice(1);
      let end = _closing_quote(text, quote);
      while (end < 0 && i < lines.length && _is_continuation(lines[i])) {
        text += ' ' + py.strip(lines[i]);
        i += 1;
        end = _closing_quote(text, quote);
      }
      if (end < 0) {
        problems.push("frontmatter key '" + key + "' has an unclosed quote");
        value = py.strip(text);
      } else {
        const inner = text.slice(0, end);
        value = quote === '"' ? _unescape_double(inner) : inner.split("''").join("'");
      }
    } else {
      value = py.strip(_strip_comment(value));
      while (i < lines.length && _is_continuation(lines[i])) {
        const extra = py.strip(_strip_comment(py.strip(lines[i])));
        if (extra && !extra.startsWith('#')) value = py.strip(value + ' ' + extra);
        i += 1;
      }
    }
    if (fields.has(key)) problems.push("frontmatter key '" + key + "' appears more than once; the last one is used");
    fields.set(key, value);
  }
  return [py.ordered_object(fields), problems];
}

// ^---[ \t]*$ with re.M, where only "\n" ends a line.
const CLOSING = /(?:^|(?<=\n))---[ \t]*(?=\n|$)/;

/*
 * Split a SKILL.md into [fields, body, problems]. A file without frontmatter
 * returns empty fields and the whole text as body; a frontmatter block that
 * never closes is reported and treated as body.
 */
function split(text) {
  text = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (text.startsWith('\ufeff')) text = text.slice(1);
  const nl = text.indexOf('\n');
  const first = nl < 0 ? text : text.slice(0, nl);
  const rest = nl < 0 ? '' : text.slice(nl + 1);
  if (py.rstrip(first) !== '---') return [py.ordered_object([]), text, []];
  const m = CLOSING.exec(rest);
  if (!m) return [py.ordered_object([]), text, ["frontmatter has no closing '---' line"]];
  const [fields, problems] = parse(rest.slice(0, m.index).replace(/\n+$/, ''));
  let body = rest.slice(m.index + m[0].length);
  if (body.startsWith('\n')) body = body.slice(1);
  return [fields, body, problems];
}

module.exports = { parse, split };
