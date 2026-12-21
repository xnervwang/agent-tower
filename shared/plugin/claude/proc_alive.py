# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
# Source: agent-tower shared/plugin/claude/proc_alive.py; sync-shared.js copies it, so edit it there.

"""os.kill(pid, 0) tells whether a process is running only on Linux and macOS. On Windows 0 is CTRL_C_EVENT, a Ctrl+C
sent to the console process group the pid names, and any other signal terminates the process, so there the process is
opened and its exit code read instead.

A pid names a process only on the machine that wrote it. Several machines can share one home folder (a home on NFS), and
with it every folder these scripts read, so a record that names a pid also says which set of pids it belongs to: its pid
domain. pid_domain() gives this process's, in the form Agent Tower's src/engines/claude/machine.js gives and Claude Code
writes as the `pidDomain` of its sessions/<pid>.json records: "linux:<machine id>:pid:[<inode>]" on Linux (the pid
namespace, so that a container sharing the home folder is a machine of its own), "linux-host:<host name>:pid:[<inode>]"
on Linux without a machine id, and "<platform>:<host name in lower case>" elsewhere. machine_name() turns it into a file
name, for the folders where each machine keeps a file of its own.
"""
import os
import re
import socket
import sys

# Set, it is this process's pid domain: the checks play two machines sharing one home folder on one machine with it.
PID_DOMAIN_ENV = "AGENT_WORK_PLAN_PID_DOMAIN"
MACHINE_ID_FILES = ("/etc/machine-id", "/var/lib/dbus/machine-id")
MACHINE_ID = re.compile(r"^[0-9a-fA-F]{32}$")
LINUX_DOMAIN = re.compile(r"^(linux|linux-host):(.*):pid:\[(\d+)\]$")
_own = []


def _platform():
    """This system's name as Node gives it (process.platform). Both name Windows "win32". Python before 3.13 names
    Android "linux", and only there has sys.getandroidapilevel(). Elsewhere sys.platform can end in the major version
    of the system Python was built on ("freebsd14" before Python 3.14, "openbsd7", "sunos5", "aix7" before 3.8), which
    Node's name leaves out. Cygwin's Python stays "cygwin": its pids are not the Windows pids Node's records hold."""
    name = sys.platform
    if name == "win32":
        return name
    if name == "linux" and hasattr(sys, "getandroidapilevel"):
        return "android"
    return re.sub(r"\d+$", "", name) or name


def _domain():
    host = socket.gethostname() or ""
    platform = _platform()
    if platform != "linux":
        return "%s:%s" % (platform, host.lower())
    ident = ""
    for name in MACHINE_ID_FILES:
        try:
            with open(name, encoding="utf-8") as fh:
                ident = fh.read().strip()
        except (OSError, ValueError):
            ident = ""
        if MACHINE_ID.match(ident):
            break
        ident = ""
    try:
        ns = os.readlink("/proc/self/ns/pid")
    except OSError:
        ns = ""
    return "linux:%s:%s" % (ident, ns) if ident else "linux-host:%s:%s" % (host, ns)


def pid_domain():
    """The set of pids this process sees, as described above; PID_DOMAIN_ENV when it is set."""
    given = os.environ.get(PID_DOMAIN_ENV, "")
    if given:
        return given
    if not _own:
        _own.append(_domain())
    return _own[0]


def machine_name(domain=None):
    """The file name of pid domain `domain` (this process's by default): a Linux domain as <kind>-<machine id or host
    name>-<namespace inode>, any other with each ':' made '-', and then every character but a letter, a digit, '.', '_'
    and '-' made '_'. Agent Tower's chat/src/claude-workplan/pythons.js and run-python.sh give the same."""
    d = pid_domain() if domain is None else str(domain)
    m = LINUX_DOMAIN.match(d)
    s = ("%s-%s-%s" % m.groups() if m else d).replace(":", "-")
    return re.sub(r"[^A-Za-z0-9._-]", "_", s)


def here(domain):
    """Whether a record kept with pid domain `domain` can be checked on this machine: one of this domain, or one without
    a domain (written before records had it, or by a program that does not write one), which is checked as before."""
    return domain is None or domain == "" or str(domain) == pid_domain()


def claude_record_elsewhere(domain):
    """Whether the `pidDomain` of a Claude Code sessions/<pid>.json record names another set of pids, as
    claudeRecordElsewhere() in Agent Tower's src/engines/claude/machine.js decides it: on Linux any value but this
    process's; on other systems, where the form Claude Code writes has not been seen, only a Linux one. A record without
    one is this machine's."""
    if domain is None or domain == "":
        return False
    if _platform() == "linux":
        return str(domain) != pid_domain()
    return str(domain).startswith("linux:")


STILL_ACTIVE = 259
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
ERROR_ACCESS_DENIED = 5


def alive(pid):
    """True when pid is a running process. Anything but a positive int is False."""
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
        return False
    if os.name == "nt":
        return _alive_windows(pid)
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:
        return True
    except (OSError, OverflowError):
        return False


def _alive_windows(pid):
    """A process that cannot be opened for lack of rights exists. If the check itself fails, the process is taken to
    be running: a wrong yes shows a state that is out of date, a wrong no drops a live window or conversation."""
    try:
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.OpenProcess.restype = wintypes.HANDLE
        k.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        k.GetExitCodeProcess.argtypes = (wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD))
        k.CloseHandle.argtypes = (wintypes.HANDLE,)
        handle = k.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        if not handle:
            return ctypes.get_last_error() == ERROR_ACCESS_DENIED
        try:
            code = wintypes.DWORD()
            return bool(k.GetExitCodeProcess(handle, ctypes.byref(code))) and code.value == STILL_ACTIVE
        finally:
            k.CloseHandle(handle)
    except Exception:
        return True
