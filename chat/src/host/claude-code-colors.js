// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours a colour theme gives the kinds of code Claude Code's request card colours (media/claude-card-diff.js),
 * as the Claude Code panel's new look reads them: the theme is found by its id among the themes the installed
 * extensions contribute (package.json contributes.themes), its file read with the files it includes, and its
 * tokenColors rules, with the user's editor.tokenColorCustomizations after them, give each kind the colour of the
 * TextMate scope that stands for it (KIND_SCOPES), or of the nearest scope that scope is part of.
 *
 * codeColors() resolves to { colors, boldKeywords }: colors names each kind with a colour (#rgb to #rrggbbaa), or null
 * for one the theme gives none; a theme that is not found names only the kinds the customizations colour. A file read
 * is one in the theme's extension's folder, of FILE_MAX bytes at most, and INCLUDES files at most are followed.
 */
const fs = require('fs');
const path = require('path');

/* A TextMate scope for each kind of code, as a theme colours it. */
const KIND_SCOPES = Object.freeze({
  control: 'keyword.control', declaration: 'storage.type', modifier: 'storage.modifier', keyword: 'keyword.other', constant: 'constant.language.boolean.true',
  self: 'variable.language.this', primitive: 'support.type.primitive', type: 'entity.name.type', function: 'entity.name.function', variable: 'variable.other.readwrite',
  property: 'variable.other.property', string: 'string.quoted', number: 'constant.numeric', regexp: 'string.regexp', comment: 'comment.line',
  operator: 'keyword.operator.assignment', wordOperator: 'keyword.operator.new', tag: 'entity.name.tag', attribute: 'entity.other.attribute-name',
  selector: 'entity.other.attribute-name.class.css', style: 'support.type.property-name.css', key: 'support.type.property-name.json', inserted: 'markup.inserted.diff',
  deleted: 'markup.deleted.diff', header: 'meta.diff.header', styleValue: 'support.constant.property-value.css',
});
/* The scopes each of editor.tokenColorCustomizations' plain keys colours, as the editor reads them. */
const SETTING_SCOPES = Object.freeze({
  comments: ['comment'], strings: ['string'], keywords: ['keyword.control', 'storage', 'storage.type'], numbers: ['constant.numeric'],
  types: ['entity.name.type', 'support.type'], functions: ['entity.name.function'], variables: ['variable'],
});
const INCLUDES = 8;
const FILE_MAX = 1e6;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const listOf = (v) => (Array.isArray(v) ? v : []);

/* The value of JSON text `text` that may have comments and commas before a closing bracket, as theme files do;
   undefined when it is not one. */
function parseLoose(text) {
  const s = String(text || '');
  /* Where the comment starting at `i` ends, or `i` when none starts there. */
  const pastComment = (i) => {
    if (s[i] === '/' && s[i + 1] === '/') { const e = s.indexOf('\n', i); return e < 0 ? s.length : e; }
    if (s[i] === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); return e < 0 ? s.length : e + 2; }
    return i;
  };
  /* The first character from `i` on that is neither a space nor in a comment. */
  const nextChar = (i) => {
    for (;;) {
      while (i < s.length && /\s/.test(s[i])) i++;
      const j = pastComment(i);
      if (j === i) return s[i];
      i = j;
    }
  };
  let out = '';
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
      out += s.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    const past = pastComment(i);
    if (past !== i) { out += ' '; i = past; continue; }
    if (c !== ',' || !/[}\]]/.test(nextChar(i + 1) || '')) out += c;
    i++;
  }
  try { return JSON.parse(out); } catch (_) { return undefined; }
}

/* Whether path `p` is within folder `root`. */
function inside(root, p) {
  const r = path.relative(root, p);
  return !path.isAbsolute(r) && r.split(path.sep)[0] !== '..';
}

/* The tokenColors rules of theme file `file` of the extension in folder `root`, those of the files it includes first;
   [] when one of them is outside the folder, too large or one too many. */
async function fileRules(root, file) {
  let rules = [];
  let at = file;
  for (let n = 0; at; n++) {
    if (n === INCLUDES || !inside(root, at)) return [];
    const real = await fs.promises.realpath(at);
    if (!inside(root, real)) return [];
    const st = await fs.promises.stat(real);
    if (!st.isFile() || st.size > FILE_MAX) return [];
    const doc = parseLoose(await fs.promises.readFile(real, 'utf8'));
    const theme = isObj(doc) ? doc : {};
    rules = listOf(theme.tokenColors).concat(rules);
    at = typeof theme.include === 'string' ? path.join(path.dirname(real), theme.include) : '';
  }
  return rules;
}

/* The tokenColors rules of theme `themeId` among the themes `extensions` contribute; [] for one not found. */
async function themeRules(themeId, extensions) {
  for (const ext of listOf(extensions)) {
    const contributes = ext && isObj(ext.packageJSON) && isObj(ext.packageJSON.contributes) ? ext.packageJSON.contributes : {};
    const theme = listOf(contributes.themes).filter(isObj).find((t) => (t.id || t.label) === themeId);
    if (theme && typeof theme.path === 'string' && typeof ext.extensionPath === 'string') {
      const root = await fs.promises.realpath(ext.extensionPath);
      return fileRules(root, path.join(root, theme.path));
    }
  }
  return [];
}

/* Whether a key of editor.tokenColorCustomizations, "[Name]" or several of them, any with "*" at an end, names
   theme `themeId`. */
function namesTheme(key, themeId) {
  if (!/^\[.*\]$/.test(key)) return false;
  return key.slice(1, -1).split(/\]\s*\[/).some((n) => {
    const core = n.replace(/^\*|\*$/g, '');
    if (n.startsWith('*') && n.endsWith('*') && n.length > 1) return themeId.includes(core);
    if (n.startsWith('*')) return themeId.endsWith(core);
    if (n.endsWith('*')) return themeId.startsWith(core);
    return themeId === n;
  });
}

/* The rules editor.tokenColorCustomizations `value` gives theme `themeId`: those for every theme, then those of the
   keys that name it. */
function customRules(themeId, value) {
  const all = isObj(value) ? value : {};
  const parts = [all, ...Object.keys(all).filter((k) => namesTheme(k, themeId)).map((k) => (isObj(all[k]) ? all[k] : {}))];
  return parts.flatMap((p) => [
    ...Object.entries(SETTING_SCOPES).map(([key, scope]) => ({ scope, settings: typeof p[key] === 'string' && HEX.test(p[key]) ? { foreground: p[key] } : p[key] })),
    ...listOf(p.textMateRules),
  ]);
}

/* The `field` of each scope `rules` set it for, the last rule winning. */
function scopeMap(rules, field, valid) {
  const out = new Map();
  for (const rule of rules) {
    if (!isObj(rule) || !isObj(rule.settings) || !valid(rule.settings[field])) continue;
    const scopes = typeof rule.scope === 'string' ? rule.scope.split(',') : listOf(rule.scope);
    for (const s of scopes) if (typeof s === 'string' && s.trim()) out.set(s.trim(), rule.settings[field]);
  }
  return out;
}

/* What `map` gives scope `scope`, or the nearest scope it is part of ("string.quoted" then "string"). */
function lookup(map, scope) {
  for (let s = scope; s; s = s.includes('.') ? s.slice(0, s.lastIndexOf('.')) : '') if (map.has(s)) return map.get(s);
  return undefined;
}

/*
 * The colours of the kinds of code in theme `themeId`, from the themes `extensions` (vscode.extensions.all) contribute
 * and the user's editor.tokenColorCustomizations in `editorConfig` (the "editor" configuration). Never rejects.
 */
async function codeColors(themeId, extensions, editorConfig) {
  if (typeof themeId !== 'string' || !themeId) return { colors: {}, boldKeywords: false };
  const theme = await themeRules(themeId, extensions).catch(() => []);
  let custom = {};
  try {
    const seen = editorConfig && typeof editorConfig.inspect === 'function' ? editorConfig.inspect('tokenColorCustomizations') : null;
    custom = seen && isObj(seen.globalValue) ? seen.globalValue : {};
  } catch (_) { custom = {}; }
  const rules = [...theme, ...customRules(themeId, custom)];
  const fg = scopeMap(rules, 'foreground', (v) => typeof v === 'string' && HEX.test(v));
  const colors = {};
  for (const [kind, scope] of Object.entries(KIND_SCOPES)) {
    const c = lookup(fg, scope);
    if (c !== undefined || theme.length > 0) colors[kind] = c === undefined ? null : c;
  }
  const style = lookup(scopeMap(rules, 'fontStyle', (v) => typeof v === 'string'), KIND_SCOPES.modifier);
  return { colors, boldKeywords: typeof style === 'string' && /\bbold\b/.test(style) };
}

/*
 * Answers a page's 'codeColors' message `msg` ({ themeId, ask }) by `post`ing { type: 'codeColors', ask, colors,
 * boldKeywords }, with `vscode`'s extensions and configuration; a page that names no theme gets those of the theme
 * workbench.colorTheme names.
 */
function answer(vscode, msg, post) {
  const ask = Number.isInteger(msg && msg.ask) ? msg.ask : 0;
  let themeId = msg && typeof msg.themeId === 'string' ? msg.themeId : '';
  let extensions = [];
  let editor = null;
  try {
    if (!themeId) themeId = String(vscode.workspace.getConfiguration('workbench').get('colorTheme') || '');
    extensions = (vscode.extensions && vscode.extensions.all) || [];
    editor = vscode.workspace.getConfiguration('editor');
  } catch (_) { /* no theme to read */ }
  return codeColors(themeId, extensions, editor).then((r) => post({ type: 'codeColors', ask, ...r }), () => post({ type: 'codeColors', ask, colors: {}, boldKeywords: false }));
}

module.exports = { codeColors, answer, KIND_SCOPES, parseLoose, namesTheme, customRules, lookup, INCLUDES, FILE_MAX };
