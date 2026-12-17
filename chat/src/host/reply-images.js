// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reads the local image files a reply shows and returns each as a data: URL for the chat page, which loads images only
 * from there and its own folder. Using asWebviewUri for the file instead would mean adding its folder to the page's
 * localResourceRoots, and VS Code reloads a webview whose options change.
 *
 * Takes an absolute path or a file:// URL; a relative one is not resolved, since the page cannot tell which folder the
 * reply meant. Over Remote-SSH this runs on the remote machine, where the agent wrote the file.
 */
const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');

/* Each image is read whole into the extension host and sent to the page as a data: URL a third larger, which the page
   keeps while it shows it: MAX_BYTES, Claude Code Plus's limit, keeps that bounded on every page. A Codex
   conversation's page reads a picture you sent up to CODEX_MAX_BYTES. */
const MAX_BYTES = 8 * 1024 * 1024;
const CODEX_MAX_BYTES = 32 * 1024 * 1024;
const BY_EXTENSION = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' });
const NAMES = 'a PNG, JPEG, GIF, WebP or SVG image';
/* An SVG file has no fixed first bytes: an svg element at the start, after an optional XML declaration, doctype or
   comments. */
const SVG_START = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg[\s>]/i;

function sniff(buf) {
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.toString('latin1', 0, 6))) return 'image/gif';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (SVG_START.test(buf.toString('utf8', 0, Math.min(buf.length, 4096)))) return 'image/svg+xml';
  return '';
}

function fileOf(src, platform = process.platform) {
  if (typeof src !== 'string' || !src) return null;
  if (/^file:\/\//i.test(src)) {
    try { return fileURLToPath(src); } catch (_) { return null; }
  }
  if (platform === 'win32') return /^[A-Za-z]:[\\/]/.test(src) ? src : null;
  return src.startsWith('/') ? src : null;
}

/* Why a file is not shown, in the words of the page it is shown on: a Claude Code conversation's page says three of
   them as Claude Code Plus does under the Claude Code panel's replies, the other pages as OpenCode Agent Plus does. */
const WORDS = Object.freeze({
  claude: Object.freeze({
    extension: () => `This is not ${NAMES} file.`,
    size: (mb, max) => `The file is ${mb} MB; images up to ${max} MB are shown.`,
    contents: () => `The file is not ${NAMES}.`,
  }),
  other: Object.freeze({
    extension: () => 'The file name does not end in .png, .jpg, .jpeg, .gif, .webp or .svg.',
    size: (mb, max) => `The file is ${mb} MB, over the ${max} MB limit for images.`,
    contents: () => `The file's contents are not ${NAMES}.`,
  }),
});

/* The page shows `reason` where the image would be; `engine` is the conversation's ('claude' for Claude Code's). */
async function loadImage(src, { platform = process.platform, maxBytes = MAX_BYTES, engine = '' } = {}) {
  const max = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.min(maxBytes, CODEX_MAX_BYTES) : MAX_BYTES;
  const say = engine === 'claude' ? WORDS.claude : WORDS.other;
  const file = fileOf(src, platform);
  if (!file) return { ok: false, reason: 'Only an absolute path or a file:// address is shown as an image.' };
  if (!BY_EXTENSION[path.extname(file).toLowerCase()]) return { ok: false, reason: say.extension() };
  let st;
  try { st = await fs.promises.stat(file); } catch (_) { return { ok: false, reason: 'There is no such file.' }; }
  if (!st.isFile()) return { ok: false, reason: 'This is not a file.' };
  if (st.size > max) return { ok: false, reason: say.size((st.size / 1048576).toFixed(1), max / 1048576) };
  let buf;
  try { buf = await fs.promises.readFile(file); } catch (e) { return { ok: false, reason: `The file could not be read (${(e && e.code) || 'error'}).` }; }
  const type = sniff(buf);
  if (!type) return { ok: false, reason: say.contents() };
  return { ok: true, dataUrl: `data:${type};base64,${buf.toString('base64')}` };
}

/* The bytes of an image the page has as a data: URL, and the extension of a file it is saved to; null for anything
   else, over the size the page is sent images at, or whose contents are not the image type the URL names. */
const EXT_OF = Object.freeze({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' });
function imageBytes(dataUrl) {
  const m = /^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/i.exec(typeof dataUrl === 'string' ? dataUrl : '');
  if (!m || m[2].length > Math.ceil(CODEX_MAX_BYTES * 4 / 3) + 4) return null;
  const bytes = Buffer.from(m[2], 'base64');
  const type = sniff(bytes);
  return type && type === m[1].toLowerCase() ? { bytes, ext: EXT_OF[type] } : null;
}

module.exports = { loadImage, sniff, fileOf, imageBytes, MAX_BYTES, CODEX_MAX_BYTES };
