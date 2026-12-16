// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's Export session, as Claude Code's panel has it: the dialog "Export session · Plain text, N
 * characters" with Copy to clipboard and Save to file, opened by the command menu's Export session and by /export; and
 * /export <name>, which saves at once under that name. The text is the conversation as Claude Code's terminal draws it
 * and its own export writes it, made here from the page's rows (exportText): your messages after ❯, the replies after
 * ●, the model's thinking as one line, the calls that only read, search, list or run commands folded into one line, and
 * the other calls by their names with what they did. The host's side is chat/src/host/claude-extras.js, which copies the
 * text and opens it in an editor to be saved. The page loads it as window.ClaudeExport; chat.js creates it for a Claude
 * Code page only.
 *
 * Messages in:  claudeExportOpen { name, cwd, platform }, from /export or the menu's Export session (`name` the words
 *               typed after /export); claudeExportDone { seq, op: 'copy' | 'save', ok, error }.
 * Messages out: claudeExportCopy { seq, text }; claudeExportSave { seq, text, filename, typed } (`typed` for /export
 *               <name>, whose outcome the host tells in the conversation).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeExport = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* ---------- the text, as Claude Code's terminal draws a session ---------- */

  /* The terminal's width the export is drawn at, the indent under a row's mark, and the mark of a call's result with the
     indent under it. */
  const WIDTH = 80;
  /* Your messages leave the terminal's last column free. */
  const PROMPT_WIDTH = 79;
  const INDENT = '  ';
  const RESULT = '  ⎿  ';
  const UNDER_RESULT = '     ';
  const EXPAND = ' (ctrl+o to expand)';
  /* The most lines of a written file and of an error the text shows. */
  const WRITE_LINES = 10;
  const ERROR_LINES = 10;

  /* How many columns a character takes in a terminal: two for the wide characters of East Asian scripts and most
     emoji, none for a mark that combines with the one before, one for the rest. */
  function charWidth(cp) {
    if (cp === 0x200b || cp === 0x200c || cp === 0x200d || cp === 0xfeff || (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0xfe00 && cp <= 0xfe0f)) return 0;
    if ((cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0x303e) || (cp >= 0x3041 && cp <= 0x33ff) || (cp >= 0x3400 && cp <= 0x4dbf)
      || (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0xa000 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff)
      || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1f64f)
      || (cp >= 0x1f900 && cp <= 0x1f9ff) || (cp >= 0x20000 && cp <= 0x3fffd)) return 2;
    return 1;
  }
  function textWidth(s) {
    let w = 0;
    for (const ch of String(s)) w += charWidth(ch.codePointAt(0));
    return w;
  }

  /* A line broken to `width` columns as the terminal breaks it: between words, a word longer than a line and a run of
     wide characters wherever they reach the end; the lines after the first start with `under`. */
  function wrapLine(line, width, under = '') {
    if (textWidth(line) <= width) return [line];
    const out = [];
    let cur = '';
    let curW = 0;
    const room = () => width - (out.length ? textWidth(under) : 0);
    const flush = () => { out.push(cur.replace(/\s+$/, '')); cur = ''; curW = 0; };
    const parts = String(line).match(/ +|[^ ]+/g) || [];
    for (const part of parts) {
      if (/^ +$/.test(part)) {
        if (curW + part.length <= room()) { cur += part; curW += part.length; } else if (curW) flush();
        continue;
      }
      const w = textWidth(part);
      if (curW + w <= room()) { cur += part; curW += w; continue; }
      const breaks = w > room() || w > [...part].length;
      if (!breaks) { if (curW) flush(); cur = part; curW = w; continue; }
      for (const ch of part) {
        const cw = charWidth(ch.codePointAt(0));
        if (curW + cw > room() && curW) flush();
        cur += ch;
        curW += cw;
      }
    }
    if (cur.trim() || !out.length) out.push(cur.replace(/\s+$/, ''));
    return out.map((l, i) => (i ? under + l.replace(/^ +/, '') : l));
  }

  /* A line's words without Markdown's inline marks, as the terminal shows them: code, emphasis and strikethrough as plain
     words, a link as its words with the address after them in brackets. */
  function inlinePlain(s) {
    let t = String(s);
    const codes = [];
    t = t.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (m, ticks, body) => { codes.push(body.trim() === '' ? body : body.replace(/^ (.*) $/, '$1')); return `\u0000${codes.length - 1}\u0000`; });
    t = t.replace(/!?\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (m, words, url) => (words && words !== url ? `${words} (${url})` : url));
    t = t.replace(/<((?:https?|mailto):[^>\s]+)>/g, '$1');
    t = t.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2');
    t = t.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1');
    t = t.replace(/(^|[^\w*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\w*])/g, '$1$2');
    t = t.replace(/(^|[^\w])_(?=[^\s_])([^_]*?[^\s_])_(?!\w)/g, '$1$2');
    t = t.replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, '$1');
    return t.replace(/\u0000(\d+)\u0000/g, (m, i) => codes[Number(i)]);
  }

  /* A Markdown table's rows (each a list of cells) drawn in a box, its columns as wide as their widest cell. */
  function boxTable(rows) {
    const cols = Math.max(...rows.map((r) => r.length));
    const cells = rows.map((r) => Array.from({ length: cols }, (_, i) => inlinePlain((r[i] || '').trim())));
    const widths = Array.from({ length: cols }, (_, i) => Math.max(1, ...cells.map((r) => textWidth(r[i]))));
    const rule = (l, m, r) => `${l}${widths.map((w) => '─'.repeat(w + 2)).join(m)}${r}`;
    const row = (r) => `│${r.map((c, i) => ` ${c}${' '.repeat(widths[i] - textWidth(c))} `).join('│')}│`;
    const out = [rule('┌', '┬', '┐'), row(cells[0])];
    if (cells.length > 1) out.push(rule('├', '┼', '┤'), ...cells.slice(1).map(row));
    out.push(rule('└', '┴', '┘'));
    return out;
  }
  const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/);
  const TABLE_RULE = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

  /* A message's Markdown as the terminal draws it, line by line without the width: a heading as its words with a blank
     line after it, a quote after ▎, a table in a box, a code block's lines as they are without its fences; every line
     break kept, and the blank lines between parts one each. */
  function markdownLines(text) {
    const src = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let fence = null;
    for (let i = 0; i < src.length; i++) {
      const line = src[i];
      const f = /^\s*(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.trim().slice(f[1].length).trim()) { fence = null; continue; }
        out.push({ text: line, code: true });
        continue;
      }
      if (f) { fence = f[1]; continue; }
      if (/^\s*\|/.test(line) && i + 1 < src.length && TABLE_RULE.test(src[i + 1]) && src[i + 1].includes('-')) {
        const rows = [cellsOf(line)];
        i += 1;
        while (i + 1 < src.length && /^\s*\|/.test(src[i + 1])) rows.push(cellsOf(src[++i]));
        for (const l of boxTable(rows)) out.push({ text: l, code: true });
        continue;
      }
      const h = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
      if (h) {
        out.push({ text: inlinePlain(h[1]) });
        if (i + 1 < src.length && src[i + 1].trim()) out.push({ text: '' });
        continue;
      }
      const q = /^\s{0,3}>\s?(.*)$/.exec(line);
      if (q) { out.push({ text: `▎ ${inlinePlain(q[1])}` }); continue; }
      out.push({ text: line.trim() ? inlinePlain(line).replace(/\s+$/, '') : '' });
    }
    while (out.length && !out[0].text.trim()) out.shift();
    while (out.length && !out[out.length - 1].text.trim()) out.pop();
    return out.filter((l, i) => l.text.trim() || l.code || (i > 0 && out[i - 1].text.trim()));
  }

  /* The indent the rest of a long line takes: its own, and a list item's under the item's words. */
  function hangOf(line) {
    const m = /^(\s*)((?:[-*+]|\d+[.)])\s+)?/.exec(line);
    return m ? ' '.repeat(textWidth(m[1]) + (m[2] ? textWidth(m[2]) : 0)) : '';
  }
  /* A message as a row of the text: `mark` and a space before its first line, every other line under it two columns in,
     broken to `width` columns. */
  function markedRow(mark, text, width = WIDTH) {
    const lines = markdownLines(text);
    if (!lines.length) return [];
    const out = [];
    lines.forEach((l, i) => {
      const lead = i ? INDENT : `${mark} `;
      if (!l.text) { out.push(''); return; }
      wrapLine(l.text, width - INDENT.length, l.code ? '' : hangOf(l.text)).forEach((part, j) => out.push(`${j || i ? INDENT : lead}${part}`));
    });
    return out;
  }

  /* ---------- calls ---------- */

  /* The calls the terminal folds into one line, by what they do, and the shell commands among them it counts as one of
     the others by their first word. */
  const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
  const READ_TOOLS = new Set(['Read', 'NotebookRead']);
  const SEARCH_TOOLS = new Set(['Grep', 'Glob']);
  const LIST_TOOLS = new Set(['LS']);
  const READ_WORDS = new Set(['cat', 'head', 'tail', 'less', 'more', 'bat']);
  const SEARCH_WORDS = new Set(['grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'find', 'fd']);
  const LIST_WORDS = new Set(['ls', 'dir', 'tree']);
  /* The calls the terminal draws no row for: the todo list shows elsewhere, and the tools held back until used. */
  const HIDDEN_TOOLS = new Set(['TodoWrite', 'ToolSearch']);
  /* The names the terminal gives a call. */
  const SHOWN_NAMES = Object.freeze({ Edit: 'Update', MultiEdit: 'Update', NotebookEdit: 'Edit Notebook', WebFetch: 'Fetch', WebSearch: 'Web Search', Task: 'Agent' });

  const inputOf = (it) => {
    if (it && it.input && typeof it.input === 'object') return it.input;
    try { const o = JSON.parse(String((it && it.input) || '')); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; }
  };
  /* What a folded call counts as: 'read', 'search', 'list', 'shell', 'mcp', or '' for a call drawn by its name. */
  function foldOf(it) {
    const name = String(it.name || '');
    if (READ_TOOLS.has(name)) return 'read';
    if (SEARCH_TOOLS.has(name)) return 'search';
    if (LIST_TOOLS.has(name)) return 'list';
    if (/^mcp__[^_]/.test(name)) return 'mcp';
    if (SHELL_TOOLS.has(name)) {
      const word = (/^\s*([^\s;&|]+)/.exec(String(inputOf(it).command || '')) || [])[1] || '';
      const base = word.split('/').pop();
      if (READ_WORDS.has(base)) return 'read';
      if (SEARCH_WORDS.has(base)) return 'search';
      if (LIST_WORDS.has(base)) return 'list';
      return 'shell';
    }
    return '';
  }
  const failedCall = (it) => it.state === 'error' || it.outcome === 'declined' || it.outcome === 'interrupted';
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  /* The line for a run of folded calls: what they did in the terminal's order, how many failed. */
  function foldLine(calls) {
    const n = (k) => calls.filter((c) => c.fold === k).length;
    const parts = [];
    if (n('search')) parts.push(`searched for ${plural(n('search'), 'pattern', 'patterns')}`);
    if (n('read')) parts.push(`read ${plural(n('read'), 'file', 'files')}`);
    if (n('list')) parts.push(`listed ${plural(n('list'), 'directory', 'directories')}`);
    if (n('shell')) parts.push(`ran ${plural(n('shell'), 'shell command', 'shell commands')}`);
    if (n('mcp')) {
      const servers = [...new Set(calls.filter((c) => c.fold === 'mcp').map((c) => String(c.item.name).split('__')[1]))];
      parts.push(`called ${servers.join(', ')}${n('mcp') > 1 ? ` ${n('mcp')} times` : ''}`);
    }
    const failed = calls.filter((c) => failedCall(c.item)).length;
    const line = parts.join(', ');
    return `${INDENT}${line.charAt(0).toUpperCase()}${line.slice(1)}${failed ? ` · ${failed} failed` : ''}${EXPAND}`;
  }

  /* `p` relative to the conversation's folder when it is inside it. */
  function relTo(cwd, p) {
    const s = String(p || '');
    const base = String(cwd || '').replace(/[\\/]+$/, '');
    if (base && (s.startsWith(`${base}/`) || s.startsWith(`${base}\\`))) return s.slice(base.length + 1);
    return s;
  }
  /* The words in brackets after a call's name. */
  function callArgument(it, cwd) {
    const name = String(it.name || '');
    const input = inputOf(it);
    const file = input.file_path || input.filePath || input.path || (it.change && it.change.path) || (it.file && it.file.path) || '';
    if (name === 'Edit' || name === 'MultiEdit' || name === 'Write') return relTo(cwd, file || it.summary);
    if (name === 'NotebookEdit') return `${relTo(cwd, input.notebook_path || file || it.summary)}${input.cell_id ? `@${input.cell_id}` : ''}`;
    if (name === 'WebFetch' && typeof input.url === 'string') return input.url;
    if (name === 'WebSearch' && typeof input.query === 'string') return input.query;
    if ((name === 'Agent' || name === 'Task') && typeof input.description === 'string') return input.description;
    if (name === 'Skill' && typeof input.skill === 'string') return input.skill;
    if (name === 'CronCreate' && typeof input.cron === 'string') return `${input.cron}${typeof input.prompt === 'string' ? `: ${input.prompt}` : ''}`;
    return String(it.summary || '');
  }
  /* The lines under a call's result mark, the first after it and the rest under it, broken to the width. */
  function resultLines(lines, max = Infinity) {
    const out = [];
    for (const l of lines) {
      for (const part of wrapLine(l, WIDTH - RESULT.length)) {
        if (out.length >= max) return out;
        out.push(`${out.length ? UNDER_RESULT : RESULT}${part}`);
      }
    }
    return out;
  }
  /* A changed line as the terminal numbers it: the line's number, then - or + or a space, then the line. */
  function diffLine(num, sign, t) {
    const head = `    ${String(num).padStart(3)} ${sign}`;
    return wrapLine(`${head}${t}`, WIDTH, ' '.repeat(head.length));
  }
  const lineCount = (n, verb) => `${verb} ${plural(n, 'line', 'lines')}`;
  /* What a call that changes a file did: Added and removed lines with the changed lines numbered, or the lines written to
     a new file; [] when the page knows nothing of it. */
  function changeLines(it, cwd) {
    const c = it.change;
    if (!c || !Array.isArray(c.rows) || !c.rows.length) return [];
    const created = String(it.name) === 'Write' && /created/i.test(String(it.result || ''));
    if (created || (c.kind === 'write' && !c.rows.some((r) => r.n || r.o))) {
      const written = c.rows.filter((r) => r.k === '+');
      const n = written.length + (c.more || 0);
      const out = [`${RESULT}Wrote ${plural(n, 'line', 'lines')} to ${relTo(cwd, c.path || callArgument(it, cwd))}`];
      written.slice(0, WRITE_LINES).forEach((r, i) => out.push(...diffLine(i + 1, '', r.t)));
      if (n > WRITE_LINES) out.push(`${UNDER_RESULT}… +${plural(n - WRITE_LINES, 'line', 'lines')}${EXPAND}`);
      return out;
    }
    const added = Number.isInteger(c.added) ? c.added : c.rows.filter((r) => r.k === '+').length;
    const removed = Number.isInteger(c.removed) ? c.removed : c.rows.filter((r) => r.k === '-').length;
    const said = [added ? lineCount(added, 'Added') : '', removed ? lineCount(removed, added ? 'removed' : 'Removed') : ''].filter(Boolean).join(', ');
    if (!said) return [];
    const out = [`${RESULT}${said}`];
    /* The lines only where the result numbered them as in the file. */
    if (c.rows.some((r) => r.n || r.o)) {
      for (const r of c.rows) {
        if (r.k !== ' ' && r.k !== '-' && r.k !== '+') continue;
        const num = r.k === '-' ? r.o : r.n || r.o;
        if (num) out.push(...diffLine(num, r.k === ' ' ? ' ' : r.k, r.t));
      }
    }
    return out;
  }
  /* A call drawn by its name: "● Name(what)" and what it did under it. */
  function callRow(it, mark, cwd) {
    const name = String(it.name || 'tool');
    const shown = SHOWN_NAMES[name] || name;
    const arg = callArgument(it, cwd);
    const out = wrapLine(`${mark} ${shown}${arg ? `(${arg})` : ''}`, WIDTH, INDENT);
    const result = String(it.result || '').trim();
    if (failedCall(it) && it.outcome === 'interrupted') out.push(`${RESULT}Interrupted · What should Claude do instead?`);
    else if (failedCall(it)) {
      const text = result.replace(/^Error:\s*/i, '');
      out.push(...resultLines(text ? `Error: ${text}`.split('\n').filter((l) => l.trim()) : ['Error'], ERROR_LINES));
    } else {
      const changed = changeLines(it, cwd);
      if (changed.length) out.push(...changed);
      else if (result && name !== 'WebFetch' && name !== 'Agent' && name !== 'Task') {
        const first = result.split('\n').find((l) => l.trim()) || '';
        out.push(...resultLines([first.trim()], 1));
      }
    }
    return out;
  }

  /* ---------- the whole text ---------- */

  /*
   * The conversation as Claude Code's export writes it, from the page's rows `items` (chat/src/ui/view-model.js): a blank
   * line first and between rows, your messages after ❯ (a subagent's after "› Message from <name>"), the replies after
   * the mark the terminal draws them with on `platform` (⏺ on macOS, ● elsewhere), "Thought for Ns" for the model's
   * thinking that says how long it took, and the calls as callRow and foldLine draw them, the files they name relative to
   * `cwd`. '' for a conversation with nothing in it.
   */
  function exportText(items, { cwd = '', platform = '' } = {}) {
    const mark = platform === 'darwin' ? '⏺' : '●';
    const rows = [];
    let fold = null;
    const end = () => { if (fold) { rows.push([foldLine(fold)]); fold = null; } };
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || typeof it !== 'object') continue;
      if (it.kind === 'tool') {
        if (HIDDEN_TOOLS.has(String(it.name || ''))) continue;
        const k = foldOf(it);
        if (k) { (fold = fold || []).push({ fold: k, item: it }); continue; }
        end();
        rows.push(callRow(it, mark, cwd));
        continue;
      }
      if (it.kind === 'user') {
        end();
        const s = it.sender && typeof it.sender === 'object' ? it.sender : null;
        if (s && s.kind === 'subagent') {
          /* What a subagent sent shows as it wrote it, Markdown and all. */
          const body = String(it.text || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n')
            .flatMap((l) => (l.trim() ? wrapLine(l.replace(/\s+$/, ''), PROMPT_WIDTH - INDENT.length).map((x) => `${INDENT}${x}`) : ['']));
          rows.push([`› Message from ${String(s.title || 'a subagent')}`, ...body]);
          continue;
        }
        const r = markedRow('❯', it.text, PROMPT_WIDTH);
        if (r.length) rows.push(r);
        continue;
      }
      if (it.kind === 'text') {
        if (it.quiet) continue;
        end();
        const r = markedRow(mark, it.text);
        if (r.length) rows.push(r);
        continue;
      }
      if (it.kind === 'reasoning') {
        if (!Number.isFinite(it.durationMs) || it.durationMs < 0) continue;
        end();
        rows.push([`${INDENT}Thought for ${Math.max(1, Math.round(it.durationMs / 1000))}s${EXPAND}`]);
        continue;
      }
      if (it.kind === 'compaction') {
        end();
        if (rows.length) rows[rows.length - 1].push(`${RESULT}Compacted`);
        else rows.push([`${RESULT}Compacted`]);
      }
    }
    end();
    return rows.length ? `\n${rows.map((r) => r.join('\n')).join('\n\n')}` : '';
  }

  /* ---------- the file's name ---------- */

  const two = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
  /* The name Save to file offers, as Claude Code's export names it: the time, then the first line of your first message
     in lower-case letters, digits and hyphens, its first 49 characters when it has more than 50; "conversation-<time>"
     without one. */
  function defaultFilename(items, date = new Date()) {
    const first = (Array.isArray(items) ? items : []).find((it) => it && it.kind === 'user' && !it.sender && String(it.text || '').trim());
    let line = first ? String(first.text).trim().split('\n')[0].trim() : '';
    if (line.length > 50) line = `${line.slice(0, 49)}…`;
    const slug = line.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    return slug ? `${stamp(date)}-${slug}.txt` : `conversation-${stamp(date)}.txt`;
  }
  /* The name /export <name> saves under: the last part of what was typed without its colons, .txt added when it has no
     extension; `fallback` when nothing of it is left. */
  function typedFilename(words, fallback) {
    const last = String(words || '').trim().split(/[\\/]/).filter(Boolean).pop();
    const name = last ? last.replace(/:/g, '') : '';
    if (!name || name === '.' || name === '..') return fallback;
    /* An extension as Node's path.extname finds one: a dot that does not start the name. */
    return name.lastIndexOf('.') > 0 ? name : `${name}.txt`;
  }

  /* ---------- the dialog ---------- */

  /* What the dialog says, as the panel's new look words it. */
  const WORDS = Object.freeze({
    title: 'Export session',
    size: (n) => `Plain text, ${n.toLocaleString('en-US')} ${n === 1 ? 'character' : 'characters'}`,
    earlier: 'Earlier turns are left out.',
    copied: 'Copied to clipboard',
    copyFailed: 'Couldn’t copy to clipboard',
    saveFailed: (m) => `Couldn’t save the file: ${m}`,
    copy: 'Copy to clipboard',
    save: 'Save to file',
  });

  /* The two marks the dialog draws as the panel's new look draws its marks, in lines rather than the icon font's glyphs:
     the check before "Copied to clipboard" and the close button's cross, each a path in a 16-unit square;
     claude-export.css sizes, strokes and colours them. */
  const SIGNS = Object.freeze({
    check: 'M2.625 8 6.75 12.375 13.375 3.625',
    close: 'M3.625 3.625 12.375 12.375M12.375 3.625 3.625 12.375',
  });
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function sign(name) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', `cl-sign cl-sign-${name}`);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(SVG_NS, 'path');
    line.setAttribute('d', SIGNS[name]);
    svg.append(line);
    return svg;
  }

  /*
   * deps: api (postMessage), el(tag, cls, text), items() the page's rows in order, head() the conversation's head (its
   * `earlier` says the page holds only the latest turns), input (the message box, focused again when the dialog
   * closes), now() the time the file's name takes.
   */
  function create(deps) {
    const { el, api } = deps;
    const post = (m) => { try { api.postMessage(m); } catch (_) { /* the page is going */ } };
    let dialog = null;
    let seq = 0;
    const onKey = (e) => {
      if (!dialog || e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    function close() {
      if (!dialog) return;
      dialog.cover.remove();
      dialog = null;
      document.removeEventListener('keydown', onKey, true);
      if (deps.input && typeof deps.input.focus === 'function') deps.input.focus();
    }
    function status(text, failed) {
      if (!dialog) return;
      dialog.status.replaceChildren(...(failed ? [] : [sign('check')]), text);
      dialog.status.className = `cl-export-status${failed ? ' warn' : ''}`;
      dialog.status.setAttribute('role', failed ? 'alert' : 'status');
      dialog.size.hidden = !failed;
    }
    function open(text, filename) {
      close();
      const cover = el('div', 'cl-cover cl-export-cover');
      const box = el('div', 'cl-dialog-box cl-export-box');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', WORDS.title);
      box.tabIndex = -1;
      const head = el('div', 'cl-dialog-head');
      const x = el('button', 'cl-icon-btn');
      x.type = 'button';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close');
      x.append(sign('close'));
      x.addEventListener('click', close);
      head.append(el('h2', 'cl-dialog-title', WORDS.title), x);
      const lines = el('div', 'cl-export-lines');
      const size = el('p', 'cl-dialog-message cl-export-size', WORDS.size(text.length));
      const st = el('p', 'cl-export-status');
      st.setAttribute('role', 'status');
      lines.append(size, st);
      const h = typeof deps.head === 'function' ? deps.head() : null;
      if (h && h.earlier) lines.append(el('p', 'cl-help cl-export-earlier', WORDS.earlier));
      const actions = el('div', 'cl-export-actions');
      const copy = el('button', 'cl-action primary', WORDS.copy);
      copy.type = 'button';
      const save = el('button', 'cl-action', WORDS.save);
      save.type = 'button';
      actions.append(copy, save);
      box.append(head, lines, actions);
      cover.append(box);
      cover.addEventListener('mousedown', (e) => { if (e.target === cover) close(); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(cover);
      const d = { cover, box, size, status: st, text, filename, saving: false, asked: new Map() };
      dialog = d;
      copy.addEventListener('click', () => {
        const n = ++seq;
        d.asked.set(n, 'copy');
        post({ type: 'claudeExportCopy', seq: n, text });
      });
      save.addEventListener('click', () => {
        if (d.saving) return;
        d.saving = true;
        const n = ++seq;
        d.asked.set(n, 'save');
        post({ type: 'claudeExportSave', seq: n, text, filename, typed: false });
      });
      copy.focus();
    }
    /* /export <name>: saved at once under that name, as the panel's /export does; the host says how it went. */
    function saveTyped(text, filename) {
      post({ type: 'claudeExportSave', seq: ++seq, text, filename, typed: true });
    }
    function done(m) {
      const d = dialog;
      const op = d ? d.asked.get(Number(m.seq)) : '';
      if (!op) return;
      d.asked.delete(Number(m.seq));
      if (op === 'copy') { status(m.ok === true ? WORDS.copied : WORDS.copyFailed, m.ok !== true); return; }
      d.saving = false;
      if (m.ok === true) { close(); return; }
      const why = String((m.error && m.error.message) || m.error || 'failed').split('\n')[0];
      status(WORDS.saveFailed(why), true);
    }
    return {
      handles: (type) => type === 'claudeExportOpen' || type === 'claudeExportDone',
      onMessage(m) {
        if (m.type === 'claudeExportDone') { done(m); return; }
        if (m.type !== 'claudeExportOpen') return;
        const items = typeof deps.items === 'function' ? deps.items() : [];
        const text = exportText(items, { cwd: typeof m.cwd === 'string' ? m.cwd : '', platform: typeof m.platform === 'string' ? m.platform : '' });
        const date = typeof deps.now === 'function' ? new Date(deps.now()) : new Date();
        const filename = defaultFilename(items, date);
        const words = typeof m.name === 'string' ? m.name.trim() : '';
        if (words) saveTyped(text, typedFilename(words, filename));
        else open(text, filename);
      },
      /* The command menu's Export session runs at once, as the panel's action opens its dialog, rather than putting
         /export in the box for words to follow. */
      opensAtOnce: (it) => !!it && it.page === true && it.name === 'export' && it.action === 'export-conversation',
      dialogOpen: () => !!dialog,
      close,
    };
  }

  return { exportText, defaultFilename, typedFilename, markdownLines, wrapLine, textWidth, inlinePlain, foldOf, WORDS, WIDTH, SIGNS, create };
}));
