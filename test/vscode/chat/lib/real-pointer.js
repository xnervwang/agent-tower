// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Moves the window's own pointer through the X server, as a real mouse does, for the Linux window steps of
 * test/vscode/chat/run.js that need the events a real pointer gives the page. Playwright's moves are handed to the frame
 * under the point alone, so a chat page, a frame of its own, is never told that the pointer has left it
 * (lib/pointer-away.js), while a frame the X server's pointer leaves gets the events for the pointer leaving it.
 * python3 moves that pointer with Xlib's XWarpPointer (libX11, which VS Code's Electron needs), on the display that
 * xvfb-run gave the window.
 *
 *   realPointer(page, call, until)   for workbench page `page` (`call` runs code in its extension host), resolves with
 *                                    { moveTo(x, y) }, which puts the pointer on CSS pixel (x, y) of the page and
 *                                    resolves once the pointer is there. If the pointer cannot be moved, it
 *                                    resolves with { why }: not Linux, no display, python3 or Xlib missing, no status
 *                                    bar to find the window by, or the window not seeing the pointer where it was put.
 */
const { spawnSync } = require('child_process');

const WARP = [
  'import ctypes, sys',
  "x = ctypes.CDLL('libX11.so.6')",
  'x.XOpenDisplay.restype = ctypes.c_void_p',
  'x.XOpenDisplay.argtypes = [ctypes.c_char_p]',
  'x.XDefaultRootWindow.restype = ctypes.c_ulong',
  'x.XDefaultRootWindow.argtypes = [ctypes.c_void_p]',
  'x.XWarpPointer.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint, ctypes.c_int, ctypes.c_int]',
  'x.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]',
  'x.XCloseDisplay.argtypes = [ctypes.c_void_p]',
  'd = x.XOpenDisplay(None)',
  'if not d: sys.exit(3)',
  'x.XWarpPointer(d, 0, x.XDefaultRootWindow(d), 0, 0, 0, 0, int(sys.argv[1]), int(sys.argv[2]))',
  'x.XSync(d, 0)',
  'x.XCloseDisplay(d)',
].join('\n');

/* In the workbench page: records the latest pointer move as [clientX, clientY]. */
function watchMoves() {
  if (!window.__realPointerWatch) {
    window.__realPointerWatch = true;
    window.addEventListener('mousemove', (e) => { window.__realPointerAt = [e.clientX, e.clientY]; }, true);
  }
  window.__realPointerAt = null;
  return [window.screenX, window.screenY, devicePixelRatio];
}

async function realPointer(page, call, until) {
  if (process.platform !== 'linux') return { why: 'not Linux' };
  const shown = await call('return { DISPLAY: process.env.DISPLAY || "", XAUTHORITY: process.env.XAUTHORITY || "" };').catch(() => null);
  if (!shown || !shown.DISPLAY) return { why: 'the window has no X display' };
  const env = { PATH: process.env.PATH || '/usr/bin:/bin', DISPLAY: shown.DISPLAY, ...(shown.XAUTHORITY ? { XAUTHORITY: shown.XAUTHORITY } : {}) };
  const warp = (rx, ry) => {
    const r = spawnSync('python3', ['-I', '-c', WARP, String(Math.round(rx)), String(Math.round(ry))], { env, encoding: 'utf8', timeout: 10000 });
    return r.status === 0 ? '' : `python3 exited ${r.status === null ? r.signal || r.error : r.status}: ${String(r.stderr || '').trim().slice(-300)}`;
  };
  /* The page's place on the screen, found where the pointer lands on the status bar (the workbench's own, not a
     frame's): screen pixels are CSS pixels times the scale, from the page's origin. */
  const bar = await page.locator('#workbench\\.parts\\.statusbar').boundingBox().catch(() => null);
  if (!bar) return { why: 'no status bar to find the window by' };
  const [sx, sy, scale] = await page.evaluate(watchMoves);
  const off = [sx, sy];
  const seen = async (x, y) => {
    await page.evaluate(() => { window.__realPointerAt = null; });
    const failed = warp((x + off[0]) * scale, (y + off[1]) * scale);
    if (failed) return { failed };
    const at = await until(() => page.evaluate(() => window.__realPointerAt), 3000, 50);
    return { at };
  };
  const first = await seen(bar.x + bar.width * 0.4, bar.y + bar.height / 2);
  if (first.failed) return { why: first.failed };
  if (!first.at) return { why: 'the window saw no move of the X pointer' };
  off[0] += bar.x + bar.width * 0.4 - first.at[0];
  off[1] += bar.y + bar.height / 2 - first.at[1];
  const second = await seen(bar.x + bar.width * 0.6, bar.y + bar.height / 2);
  if (!second.at || Math.abs(second.at[0] - (bar.x + bar.width * 0.6)) > 2 || Math.abs(second.at[1] - (bar.y + bar.height / 2)) > 2) {
    return { why: `the pointer was not where it was put: ${JSON.stringify({ want: [bar.x + bar.width * 0.6, bar.y + bar.height / 2], at: second.at, off, scale })}` };
  }
  return {
    moveTo: async (x, y) => {
      const failed = warp((x + off[0]) * scale, (y + off[1]) * scale);
      if (failed) throw new Error(`realPointer.moveTo: ${failed}`);
    },
  };
}

module.exports = { realPointer, WARP };
