import { lstat } from "node:fs/promises";
import path from "node:path";
import { runProgram } from "@kinemate/programs";
import { BusyError, TrashUnavailableError } from "./errors.ts";
import { exists } from "./fs/exists.ts";

/** Wait up to 60 s for a cold PowerShell Add-Type compile on Windows. */
const TRASH_TIMEOUT_MS = 60_000;

/** Exit code returned by the Windows script and test stand-in when a file in the folder is held open. */
const EXIT_BUSY = 4;

/** Fallback for macOS versions without `/usr/bin/trash` (such as macOS 13 Ventura). */
const MAC_JXA_SCRIPT = [
  'ObjC.import("Foundation");',
  "function run(argv) {",
  "  const url = $.NSURL.fileURLWithPath(argv[0]);",
  "  if (!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError(url, $(), $())) throw new Error();",
  "}",
].join("\n");

/**
 * C# 5.0 helper compiled by Windows PowerShell 5.1 (`Add-Type`). Uses `IFileOperation` with
 * `FOFX_RECYCLEONDELETE` and an `IFileOperationProgressSink` that aborts in `PreDeleteItem` when
 * `TSF_DELETE_RECYCLE_IF_POSSIBLE` (`0x80`) is missing and requires a new Recycle Bin item in
 * `PostDeleteItem`. Exit codes: 0 recycled, 4 file in use, 2 Trash unavailable.
 */
const WINDOWS_CS = [
  "using System;",
  "using System.IO;",
  "using System.Runtime.InteropServices;",
  "namespace KinemateTrash {",
  '  [ComImport, Guid("04b0f1a7-9490-44bc-96e1-4296a31252e2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
  "  public interface IFileOperationProgressSink {",
  "    [PreserveSig] int StartOperations();",
  "    [PreserveSig] int FinishOperations(int hr);",
  "    [PreserveSig] int PreRenameItem(uint f, IntPtr i, [MarshalAs(UnmanagedType.LPWStr)] string n);",
  "    [PreserveSig] int PostRenameItem(uint f, IntPtr i, [MarshalAs(UnmanagedType.LPWStr)] string n, int hr, IntPtr c);",
  "    [PreserveSig] int PreMoveItem(uint f, IntPtr i, IntPtr d, [MarshalAs(UnmanagedType.LPWStr)] string n);",
  "    [PreserveSig] int PostMoveItem(uint f, IntPtr i, IntPtr d, [MarshalAs(UnmanagedType.LPWStr)] string n, int hr, IntPtr c);",
  "    [PreserveSig] int PreCopyItem(uint f, IntPtr i, IntPtr d, [MarshalAs(UnmanagedType.LPWStr)] string n);",
  "    [PreserveSig] int PostCopyItem(uint f, IntPtr i, IntPtr d, [MarshalAs(UnmanagedType.LPWStr)] string n, int hr, IntPtr c);",
  "    [PreserveSig] int PreDeleteItem(uint f, IntPtr i);",
  "    [PreserveSig] int PostDeleteItem(uint f, IntPtr i, int hr, IntPtr c);",
  "    [PreserveSig] int PreNewItem(uint f, IntPtr d, [MarshalAs(UnmanagedType.LPWStr)] string n);",
  "    [PreserveSig] int PostNewItem(uint f, IntPtr d, [MarshalAs(UnmanagedType.LPWStr)] string n, [MarshalAs(UnmanagedType.LPWStr)] string t, uint a, int hr, IntPtr c);",
  "    [PreserveSig] int UpdateProgress(uint total, uint done);",
  "    [PreserveSig] int ResetTimer();",
  "    [PreserveSig] int PauseTimer();",
  "    [PreserveSig] int ResumeTimer();",
  "  }",
  '  [ComImport, Guid("947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
  "  public interface IFileOperation {",
  "    [PreserveSig] int Advise([MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink s, out uint cookie);",
  "    [PreserveSig] int Unadvise(uint cookie);",
  "    [PreserveSig] int SetOperationFlags(uint flags);",
  "    [PreserveSig] int SetProgressMessage([MarshalAs(UnmanagedType.LPWStr)] string m);",
  "    [PreserveSig] int SetProgressDialog(IntPtr p);",
  "    [PreserveSig] int SetProperties(IntPtr p);",
  "    [PreserveSig] int SetOwnerWindow(IntPtr h);",
  "    [PreserveSig] int ApplyPropertiesToItem(IntPtr i);",
  "    [PreserveSig] int ApplyPropertiesToItems(IntPtr i);",
  "    [PreserveSig] int RenameItem(IntPtr i, [MarshalAs(UnmanagedType.LPWStr)] string n, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink s);",
  "    [PreserveSig] int RenameItems(IntPtr i, [MarshalAs(UnmanagedType.LPWStr)] string n);",
  "    [PreserveSig] int MoveItem(IntPtr i, IntPtr d, [MarshalAs(UnmanagedType.LPWStr)] string n, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink s);",
  "    [PreserveSig] int MoveItems(IntPtr i, IntPtr d);",
  "    [PreserveSig] int CopyItem(IntPtr i, IntPtr d, [MarshalAs(UnmanagedType.LPWStr)] string n, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink s);",
  "    [PreserveSig] int CopyItems(IntPtr i, IntPtr d);",
  "    [PreserveSig] int DeleteItem(IntPtr i, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink s);",
  "    [PreserveSig] int DeleteItems(IntPtr i);",
  "    [PreserveSig] int NewItem(IntPtr d, uint a, [MarshalAs(UnmanagedType.LPWStr)] string n, [MarshalAs(UnmanagedType.LPWStr)] string t, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink s);",
  "    [PreserveSig] int PerformOperations();",
  "    [PreserveSig] int GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)] out bool aborted);",
  "  }",
  "  [ComVisible(true), ClassInterface(ClassInterfaceType.None)]",
  "  public class Sink : IFileOperationProgressSink {",
  "    public bool Refused; public bool Recycled; public int LastHr;",
  "    public int StartOperations() { return 0; }",
  "    public int FinishOperations(int hr) { return 0; }",
  "    public int PreRenameItem(uint f, IntPtr i, string n) { return 0; }",
  "    public int PostRenameItem(uint f, IntPtr i, string n, int hr, IntPtr c) { return 0; }",
  "    public int PreMoveItem(uint f, IntPtr i, IntPtr d, string n) { return 0; }",
  "    public int PostMoveItem(uint f, IntPtr i, IntPtr d, string n, int hr, IntPtr c) { return 0; }",
  "    public int PreCopyItem(uint f, IntPtr i, IntPtr d, string n) { return 0; }",
  "    public int PostCopyItem(uint f, IntPtr i, IntPtr d, string n, int hr, IntPtr c) { return 0; }",
  "    public int PreDeleteItem(uint f, IntPtr i) {",
  "      if ((f & 0x80u) == 0u) { Refused = true; return unchecked((int)0x80004004); }",
  "      return 0;",
  "    }",
  "    public int PostDeleteItem(uint f, IntPtr i, int hr, IntPtr c) {",
  "      LastHr = hr;",
  "      if (hr >= 0 && c != IntPtr.Zero) Recycled = true;",
  "      return 0;",
  "    }",
  "    public int PreNewItem(uint f, IntPtr d, string n) { return 0; }",
  "    public int PostNewItem(uint f, IntPtr d, string n, string t, uint a, int hr, IntPtr c) { return 0; }",
  "    public int UpdateProgress(uint total, uint done) { return 0; }",
  "    public int ResetTimer() { return 0; }",
  "    public int PauseTimer() { return 0; }",
  "    public int ResumeTimer() { return 0; }",
  "  }",
  "  public static class SafeTrash {",
  '    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]',
  "    static extern int SHCreateItemFromParsingName([MarshalAs(UnmanagedType.LPWStr)] string path, IntPtr pbc, [In] ref Guid riid, out IntPtr ppv);",
  "    public static int Move(string target) {",
  "      string full = Path.GetFullPath(target).TrimEnd('\\\\');",
  "      if (!Directory.Exists(full)) return 2;",
  '      Guid itemId = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe");',
  "      IntPtr psi = IntPtr.Zero;",
  "      if (SHCreateItemFromParsingName(full, IntPtr.Zero, ref itemId, out psi) < 0 || psi == IntPtr.Zero) return 2;",
  "      object opObj = null; uint cookie = 0; bool advised = false;",
  "      try {",
  '        opObj = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("3ad05575-8857-4850-9277-11b85bdb8e09")));',
  "        IFileOperation op = (IFileOperation)opObj;",
  "        Sink sink = new Sink();",
  "        if (op.Advise(sink, out cookie) < 0) return 2;",
  "        advised = true;",
  "        if (op.SetOperationFlags(0x00080000u | 0x0040u | 0x0614u | 0x00100000u) < 0) return 2;",
  "        if (op.DeleteItem(psi, null) < 0) return 2;",
  "        int hr = op.PerformOperations();",
  "        bool aborted = false;",
  "        op.GetAnyOperationsAborted(out aborted);",
  "        if (sink.Refused) return 2;",
  "        int err = hr < 0 ? hr : sink.LastHr;",
  "        if (err == unchecked((int)0x80270027) || err == unchecked((int)0x80270028) || err == unchecked((int)0x80070020) || err == unchecked((int)0x80070021)) return 4;",
  "        return (hr >= 0 && !aborted && sink.Recycled) ? 0 : 2;",
  "      } finally {",
  "        if (advised && opObj != null) ((IFileOperation)opObj).Unadvise(cookie);",
  "        if (opObj != null) Marshal.ReleaseComObject(opObj);",
  "        if (psi != IntPtr.Zero) Marshal.Release(psi);",
  "      }",
  "    }",
  "  }",
  "}",
].join("\n");

const WINDOWS_COMMAND = "$ErrorActionPreference='Stop'; Add-Type -TypeDefinition $env:KINEMATE_TRASH_CS; exit ([KinemateTrash.SafeTrash]::Move($env:KINEMATE_TRASH_PATH))";

export type TrashCommand = { program: string; args: string[]; env: Record<string, string | undefined> };

/** The program and environment that move `target` to the system Trash or Recycle Bin. `KINEMATE_TRASH` overrides it for tests. */
export function trashCommand(platform: NodeJS.Platform, target: string, env: Record<string, string | undefined> = process.env): TrashCommand {
  if (env.KINEMATE_TRASH) return { program: env.KINEMATE_TRASH, args: [target], env };
  if (platform === "darwin") return { program: "/usr/bin/trash", args: ["-s", target], env };
  if (platform === "win32") {
    const root = env.SystemRoot ?? env.SYSTEMROOT;
    const program = root ? path.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
    return {
      program,
      args: ["-NoProfile", "-NonInteractive", "-STA", "-Command", WINDOWS_COMMAND],
      env: { ...env, KINEMATE_TRASH_CS: WINDOWS_CS, KINEMATE_TRASH_PATH: target },
    };
  }
  return { program: "gio", args: ["trash", "--", target], env };
}

/** Fallback on macOS versions without `/usr/bin/trash`. */
export function macFallbackCommand(target: string, env: Record<string, string | undefined> = process.env): TrashCommand {
  return { program: "/usr/bin/osascript", args: ["-l", "JavaScript", "-e", MAC_JXA_SCRIPT, target], env };
}

/** Whether nothing stands at `target`, not even a link whose own folder is out of reach. */
const isGone = (target: string) =>
  lstat(target).then(
    () => false,
    (error: NodeJS.ErrnoException) => error.code === "ENOENT",
  );

/** Moves `folder` to the system Trash or Recycle Bin under its own name. Never deletes permanently. */
export async function moveToTrash(folder: string): Promise<void> {
  const target = path.resolve(folder);
  const command = trashCommand(process.platform, target, process.env);
  let result;
  try {
    result = await runProgram(command.program, command.args, { env: command.env, timeoutMs: TRASH_TIMEOUT_MS });
  } catch (error) {
    if (process.platform === "darwin" && !process.env.KINEMATE_TRASH && (error as NodeJS.ErrnoException).code === "ENOENT") {
      const fallback = macFallbackCommand(target, process.env);
      try {
        result = await runProgram(fallback.program, fallback.args, { env: fallback.env, timeoutMs: TRASH_TIMEOUT_MS });
      } catch (fallbackError) {
        throw new TrashUnavailableError(folder, fallbackError);
      }
    } else {
      throw new TrashUnavailableError(folder, error);
    }
  }
  // Look at the folder first: if it is gone, it moved to the Trash even if the command timed out or ended badly.
  // Its parent must still be there: a drive that dropped off takes the folder out of sight too.
  if ((await isGone(target)) && (await exists(path.dirname(target)))) return;
  if (result.timedOut) throw new TrashUnavailableError(folder, new Error("Trash program timed out"));
  if (result.code === 0) throw new TrashUnavailableError(folder, new Error("Folder remained after trash command"));
  const cause = new Error(result.stderr.trim() || `exit ${result.code}`);
  if ((process.platform === "win32" || Boolean(process.env.KINEMATE_TRASH)) && result.code === EXIT_BUSY) throw new BusyError(cause);
  throw new TrashUnavailableError(folder, cause);
}
