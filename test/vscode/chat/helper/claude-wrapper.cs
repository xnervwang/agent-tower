// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/*
 * Claude Code's process wrapper (claudeCode.claudeProcessWrapper) for the cc-compare steps on Windows. Claude Code's
 * extension starts the wrapper itself, with no shell, and Node cannot start a .cmd that way (EINVAL), so on Windows
 * test/vscode/chat/lib/cc-compare.js compiles this into claude-wrapper.exe with the .NET Framework's csc.exe, beside
 * claude-wrapper.conf, which it reads as it starts: lines of key=value,
 *   calls=<file>      each call's arguments are appended to it, one line per call
 *   session=<program> what a session (arguments holding --input-format) starts instead of the bundled program
 *   arg=<argument>    an argument put before the session's own, one line each
 *   env=<NAME=VALUE>  an environment variable set for the session, one line each
 * Its first argument is the bundled program, which it starts with the rest for anything else (the folder trust check,
 * --version). Like the shell script it stands for, which execs, it gives the program its own standard input, output
 * and error, ends with the program's exit code, and takes the program with it when it is ended (a job object that
 * ends the processes in it once its last handle closes).
 */
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

static class ClaudeWrapper
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct STARTUPINFO
    {
        public int cb;
        public string lpReserved, lpDesktop, lpTitle;
        public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public short wShowWindow, cbReserved2;
        public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PROCESS_INFORMATION
    {
        public IntPtr hProcess, hThread;
        public int dwProcessId, dwThreadId;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    const int STD_INPUT_HANDLE = -10, STD_OUTPUT_HANDLE = -11, STD_ERROR_HANDLE = -12;
    const int STARTF_USESTDHANDLES = 0x100;
    const uint CREATE_SUSPENDED = 0x4, CREATE_NO_WINDOW = 0x08000000, INFINITE = 0xFFFFFFFF, HANDLE_FLAG_INHERIT = 1;
    const int JobObjectExtendedLimitInformation = 9;
    const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CreateProcess(string application, StringBuilder commandLine, IntPtr processAttributes, IntPtr threadAttributes,
        bool inheritHandles, uint flags, IntPtr environment, string directory, ref STARTUPINFO startup, out PROCESS_INFORMATION info);
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
    [DllImport("kernel32.dll", SetLastError = true)] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll", SetLastError = true)] static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION info, int length);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

    static int Main(string[] args)
    {
        string self = System.Reflection.Assembly.GetEntryAssembly().Location;
        string calls = null, session = null;
        List<string> before = new List<string>(), env = new List<string>();
        foreach (string line in File.ReadAllLines(Path.ChangeExtension(self, ".conf"), Encoding.UTF8))
        {
            int at = line.IndexOf('=');
            if (at < 0) continue;
            string key = line.Substring(0, at), value = line.Substring(at + 1);
            if (key == "calls") calls = value;
            else if (key == "session") session = value;
            else if (key == "arg") before.Add(value);
            else if (key == "env") env.Add(value);
        }
        if (calls != null) File.AppendAllText(calls, string.Join(" ", args) + "\r\n", new UTF8Encoding(false));
        if (args.Length == 0)
        {
            Console.Error.WriteLine("claude-wrapper: no program to start (the first argument is the bundled program)");
            return 2;
        }
        bool isSession = false;
        for (int i = 1; i < args.Length; i++) if (args[i] == "--input-format" || args[i].StartsWith("--input-format=")) isSession = true;
        List<string> argv = new List<string>();
        string program = args[0];
        if (isSession && session != null)
        {
            foreach (string pair in env)
            {
                int at = pair.IndexOf('=');
                if (at > 0) Environment.SetEnvironmentVariable(pair.Substring(0, at), pair.Substring(at + 1));
            }
            program = session;
            argv.AddRange(before);
        }
        for (int i = 1; i < args.Length; i++) argv.Add(args[i]);
        return Run(program, argv);
    }

    /* `program` with `argv`, the process given this one's standard handles; resolves to its exit code. */
    static int Run(string program, List<string> argv)
    {
        StringBuilder line = new StringBuilder(Quote(program));
        foreach (string a in argv) line.Append(' ').Append(Quote(a));
        STARTUPINFO startup = new STARTUPINFO();
        startup.cb = Marshal.SizeOf(typeof(STARTUPINFO));
        startup.dwFlags = STARTF_USESTDHANDLES;
        startup.hStdInput = Inheritable(GetStdHandle(STD_INPUT_HANDLE));
        startup.hStdOutput = Inheritable(GetStdHandle(STD_OUTPUT_HANDLE));
        startup.hStdError = Inheritable(GetStdHandle(STD_ERROR_HANDLE));
        PROCESS_INFORMATION info;
        if (!CreateProcess(null, line, IntPtr.Zero, IntPtr.Zero, true, CREATE_SUSPENDED | CREATE_NO_WINDOW, IntPtr.Zero, null, ref startup, out info))
        {
            Console.Error.WriteLine("claude-wrapper: " + program + " could not be started: " + new Win32Exception(Marshal.GetLastWin32Error()).Message);
            return 1;
        }
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job != IntPtr.Zero)
        {
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, ref limits, Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION)))
                || !AssignProcessToJobObject(job, info.hProcess))
                Console.Error.WriteLine("claude-wrapper: " + program + " is not in a job, so it outlives this wrapper if the wrapper is ended: "
                    + new Win32Exception(Marshal.GetLastWin32Error()).Message);
        }
        ResumeThread(info.hThread);
        CloseHandle(info.hThread);
        WaitForSingleObject(info.hProcess, INFINITE);
        uint code;
        if (!GetExitCodeProcess(info.hProcess, out code)) code = 1;
        return unchecked((int)code);
    }

    static IntPtr Inheritable(IntPtr handle)
    {
        if (handle != IntPtr.Zero && handle != new IntPtr(-1)) SetHandleInformation(handle, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT);
        return handle;
    }

    /* `arg` as one argument of a command line, as the C runtime's argument parsing reads it back. */
    static string Quote(string arg)
    {
        if (arg.Length > 0 && arg.IndexOfAny(new char[] { ' ', '\t', '\n', '\v', '"' }) < 0) return arg;
        StringBuilder q = new StringBuilder("\"");
        for (int i = 0; ; i++)
        {
            int slashes = 0;
            while (i < arg.Length && arg[i] == '\\') { i++; slashes++; }
            if (i == arg.Length) { q.Append('\\', slashes * 2); break; }
            if (arg[i] == '"') q.Append('\\', slashes * 2 + 1).Append('"');
            else q.Append('\\', slashes).Append(arg[i]);
        }
        return q.Append('"').ToString();
    }
}
