// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A picture of the whole screen a window test's VS Code draws on, as the system shows it, for what a page's
 * screenshot cannot hold: a dialog the system draws itself, such as VS Code's modal messages while
 * window.dialogStyle is "native", which is outside every page.
 *
 *   screenShot(file, { display, xauthority })   writes a PNG of the screen to `file`; resolves to
 *                                   { ok: true, width, height } or { ok: false, why }. On Linux `display` is the window's X
 *                                   display and `xauthority` the authority file of that display's server: a run with no
 *                                   display of its own starts each window under an xvfb-run of its own
 *                                   (lib/window.js open()), whose server refuses a client without the cookie in the file
 *                                   xvfb-run made for it.
 *   screenOf(call)                  { display, xauthority } of the window whose extension host `call` runs in
 *                                   (lib/window.js), as screenShot() takes them; {} on macOS and Windows.
 *   xEnv(screen)                    the variables screenShot() adds to the environment of the program that takes the
 *                                   picture on Linux.
 *
 * macOS: screencapture. Windows: .NET's Graphics.CopyFromScreen through PowerShell, in the session the window shows
 * in. Linux: the screen's root window read with libX11's XGetImage through Python's ctypes and written out with zlib,
 * since a test machine's Xvfb comes with no program that takes a picture.
 */
const fs = require('fs');
const { spawnSync } = require('child_process');

const MS = 30000;

/* The X server's root window as a PNG: argv[1] the file. */
const X11 = `
import ctypes, ctypes.util, struct, sys, zlib
x = ctypes.cdll.LoadLibrary(ctypes.util.find_library('X11') or 'libX11.so.6')
class Image(ctypes.Structure):
    _fields_ = [('width', ctypes.c_int), ('height', ctypes.c_int), ('xoffset', ctypes.c_int), ('format', ctypes.c_int),
                ('data', ctypes.c_void_p), ('byte_order', ctypes.c_int), ('bitmap_unit', ctypes.c_int),
                ('bitmap_bit_order', ctypes.c_int), ('bitmap_pad', ctypes.c_int), ('depth', ctypes.c_int),
                ('bytes_per_line', ctypes.c_int), ('bits_per_pixel', ctypes.c_int)]
x.XOpenDisplay.restype = ctypes.c_void_p
x.XOpenDisplay.argtypes = [ctypes.c_char_p]
x.XDefaultScreen.argtypes = [ctypes.c_void_p]
x.XRootWindow.restype = ctypes.c_ulong
x.XRootWindow.argtypes = [ctypes.c_void_p, ctypes.c_int]
x.XDisplayWidth.argtypes = [ctypes.c_void_p, ctypes.c_int]
x.XDisplayHeight.argtypes = [ctypes.c_void_p, ctypes.c_int]
x.XGetImage.restype = ctypes.POINTER(Image)
x.XGetImage.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_uint, ctypes.c_ulong, ctypes.c_int]
d = x.XOpenDisplay(None)
if not d:
    sys.exit('no X display')
s = x.XDefaultScreen(d)
w, h = x.XDisplayWidth(d, s), x.XDisplayHeight(d, s)
p = x.XGetImage(d, x.XRootWindow(d, s), 0, 0, w, h, 0xffffffffffffffff, 2)
if not p:
    sys.exit('XGetImage gave no image')
i = p.contents
if i.bits_per_pixel != 32:
    sys.exit('%d bits per pixel' % i.bits_per_pixel)
raw = ctypes.string_at(i.data, i.bytes_per_line * h)
rows = []
for y in range(h):
    line = raw[y * i.bytes_per_line:y * i.bytes_per_line + w * 4]
    rgb = bytearray(w * 3)
    rgb[0::3], rgb[1::3], rgb[2::3] = line[2::4], line[1::4], line[0::4]
    rows.append(b'\\x00' + bytes(rgb))
def chunk(kind, body):
    return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body) & 0xffffffff)
with open(sys.argv[1], 'wb') as f:
    f.write(b'\\x89PNG\\r\\n\\x1a\\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join(rows), 6)) + chunk(b'IEND', b''))
`;

/* The primary screen as a PNG: $env:SHOT_FILE the file. */
const WINDOWS = [
  'Add-Type -AssemblyName System.Windows.Forms, System.Drawing',
  '$b = [System.Windows.Forms.SystemInformation]::VirtualScreen',
  '$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height',
  '$g = [System.Drawing.Graphics]::FromImage($bmp)',
  '$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)',
  '$bmp.Save($env:SHOT_FILE, [System.Drawing.Imaging.ImageFormat]::Png)',
].join('; ');

function run(prog, args, env) {
  const r = spawnSync(prog, args, { env: { ...process.env, ...env }, encoding: 'utf8', timeout: MS, windowsHide: true });
  if (r.error) return `${prog}: ${r.error.message}`;
  if (r.status !== 0) return `${prog} exited with ${r.status}: ${String(r.stderr || r.stdout || '').trim().slice(0, 400)}`;
  return '';
}

function xEnv({ display = '', xauthority = '' } = {}) {
  return { ...(display ? { DISPLAY: display } : {}), ...(xauthority ? { XAUTHORITY: xauthority } : {}) };
}

async function screenOf(call) {
  if (process.platform !== 'linux') return {};
  const shown = await call('return { display: process.env.DISPLAY || "", xauthority: process.env.XAUTHORITY || "" };').catch(() => null);
  return shown && typeof shown === 'object' ? shown : {};
}

async function screenShot(file, screen = {}) {
  fs.rmSync(file, { force: true });
  let why;
  if (process.platform === 'darwin') why = run('screencapture', ['-x', file]);
  else if (process.platform === 'win32') why = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS], { SHOT_FILE: file });
  else why = run('python3', ['-c', X11, file], xEnv(screen));
  if (why) return { ok: false, why };
  let head;
  try { head = fs.readFileSync(file); } catch (e) { return { ok: false, why: `no picture was written: ${e.message}` }; }
  if (head.length < 24 || head.toString('latin1', 1, 4) !== 'PNG') return { ok: false, why: 'what was written is not a PNG' };
  return { ok: true, width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

module.exports = { screenShot, screenOf, xEnv };
