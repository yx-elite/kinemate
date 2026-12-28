import path from "node:path";
import { runProgram } from "@kinemate/programs";
import { BusyError, NotAllowedError, TrashUnavailableError } from "./errors.ts";
import { exists } from "./fs/exists.ts";

/** How long moving a folder to the Trash may take before Kinemate stops waiting. */
const TRASH_TIMEOUT_MS = 30_000;

/**
 * Fallback for macOS versions older than `/usr/bin/trash` (such as macOS 13 Ventura, which the desktop
 * app supports). Calls `NSFileManager.trashItemAtURL:resultingItemURL:error:` directly through JXA,
 * so it needs no Finder automation permission and never falls back to permanent deletion.
 */
const MAC_JXA_SCRIPT = [
  'ObjC.import("Foundation");',
  "function run(argv) {",
  "  const url = $.NSURL.fileURLWithPath(argv[0]);",
  "  if (!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError(url, $(), $())) {",
  '    throw new Error("TRASH_UNAVAILABLE");',
  "  }",
  "}",
].join("\n");

/**
 * Moves a folder to the Windows Recycle Bin without ever silently deleting it permanently.
 * Reads the path from `$env:KINEMATE_TRASH_PATH` (never pasted into the script).
 *
 * Before calling `IFileOperation`, refuses UNC paths, non-fixed drives (mapped network drives,
 * removable/optical/RAM drives), SUBST virtual drives, junctions resolving to network or non-fixed
 * volumes, Group Policy `NoRecycleFiles`, `NukeOnDelete`, and folders larger than the volume's
 * Recycle Bin `MaxCapacity` (or Windows's default 10% up to 40 GiB + 5% above).
 *
 * Inside `IFileOperation`, registers an `IFileOperationProgressSink` whose `PreDeleteItem` aborts
 * with `E_ABORT` if Windows clears `TSF_DELETE_RECYCLE_IF_POSSIBLE` (`0x80`), and whose
 * `PostDeleteItem` verifies `psiNewlyCreated` is non-null.
 *
 * Written in C# 5.0 for Windows PowerShell 5.1 (`csc.exe` on .NET Framework 4.x).
 * Exit codes: 0 = recycled, 2 = Trash unavailable (nothing deleted), 3 = not allowed, 4 = busy.
 */
export const WINDOWS_TRASH_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$p = $env:KINEMATE_TRASH_PATH",
  "if (-not $p) { [Console]::Error.WriteLine('TRASH_UNAVAILABLE: missing path'); exit 2 }",
  "Add-Type -Language CSharp -TypeDefinition @'",
  "using System;",
  "using System.Collections.Generic;",
  "using System.IO;",
  "using System.Runtime.InteropServices;",
  "using System.Text;",
  "using Microsoft.Win32;",
  "namespace KinemateTrash {",
  '  [ComImport, Guid("04b0f1a7-9490-44bc-96e1-4296a31252e2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
  "  public interface IFileOperationProgressSink {",
  "    [PreserveSig] int StartOperations();",
  "    [PreserveSig] int FinishOperations(int hrResult);",
  "    [PreserveSig] int PreRenameItem(uint dwFlags, IntPtr psiItem, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName);",
  "    [PreserveSig] int PostRenameItem(uint dwFlags, IntPtr psiItem, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName, int hrRename, IntPtr psiNewlyCreated);",
  "    [PreserveSig] int PreMoveItem(uint dwFlags, IntPtr psiItem, IntPtr psiDestinationFolder, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName);",
  "    [PreserveSig] int PostMoveItem(uint dwFlags, IntPtr psiItem, IntPtr psiDestinationFolder, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName, int hrMove, IntPtr psiNewlyCreated);",
  "    [PreserveSig] int PreCopyItem(uint dwFlags, IntPtr psiItem, IntPtr psiDestinationFolder, [MarshalAs(UnmanagedType.LPWStr)] string pszCopyName);",
  "    [PreserveSig] int PostCopyItem(uint dwFlags, IntPtr psiItem, IntPtr psiDestinationFolder, [MarshalAs(UnmanagedType.LPWStr)] string pszCopyName, int hrCopy, IntPtr psiNewlyCreated);",
  "    [PreserveSig] int PreDeleteItem(uint dwFlags, IntPtr psiItem);",
  "    [PreserveSig] int PostDeleteItem(uint dwFlags, IntPtr psiItem, int hrDelete, IntPtr psiNewlyCreated);",
  "    [PreserveSig] int PreNewItem(uint dwFlags, IntPtr psiDestinationFolder, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName);",
  "    [PreserveSig] int PostNewItem(uint dwFlags, IntPtr psiDestinationFolder, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName, [MarshalAs(UnmanagedType.LPWStr)] string pszTemplateName, uint dwFileAttributes, int hrNew, IntPtr psiNewItem);",
  "    [PreserveSig] int UpdateProgress(uint iWorkTotal, uint iWorkSoFar);",
  "    [PreserveSig] int ResetTimer();",
  "    [PreserveSig] int PauseTimer();",
  "    [PreserveSig] int ResumeTimer();",
  "  }",
  '  [ComImport, Guid("947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
  "  public interface IFileOperation {",
  "    [PreserveSig] int Advise([MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink pfops, out uint pdwCookie);",
  "    [PreserveSig] int Unadvise(uint dwCookie);",
  "    [PreserveSig] int SetOperationFlags(uint dwOperationFlags);",
  "    [PreserveSig] int SetProgressMessage([MarshalAs(UnmanagedType.LPWStr)] string pszMessage);",
  "    [PreserveSig] int SetProgressDialog(IntPtr popd);",
  "    [PreserveSig] int SetProperties(IntPtr pproparray);",
  "    [PreserveSig] int SetOwnerWindow(IntPtr hwndOwner);",
  "    [PreserveSig] int ApplyPropertiesToItem(IntPtr psiItem);",
  "    [PreserveSig] int ApplyPropertiesToItems(IntPtr punkItems);",
  "    [PreserveSig] int RenameItem(IntPtr psiItem, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink pfopsItem);",
  "    [PreserveSig] int RenameItems(IntPtr pUnkItems, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName);",
  "    [PreserveSig] int MoveItem(IntPtr psiItem, IntPtr psiDestinationFolder, [MarshalAs(UnmanagedType.LPWStr)] string pszNewName, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink pfopsItem);",
  "    [PreserveSig] int MoveItems(IntPtr punkItems, IntPtr psiDestinationFolder);",
  "    [PreserveSig] int CopyItem(IntPtr psiItem, IntPtr psiDestinationFolder, [MarshalAs(UnmanagedType.LPWStr)] string pszCopyName, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink pfopsItem);",
  "    [PreserveSig] int CopyItems(IntPtr punkItems, IntPtr psiDestinationFolder);",
  "    [PreserveSig] int DeleteItem(IntPtr psiItem, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink pfopsItem);",
  "    [PreserveSig] int DeleteItems(IntPtr punkItems);",
  "    [PreserveSig] int NewItem(IntPtr psiDestinationFolder, uint dwFileAttributes, [MarshalAs(UnmanagedType.LPWStr)] string pszName, [MarshalAs(UnmanagedType.LPWStr)] string pszTemplateName, [MarshalAs(UnmanagedType.Interface)] IFileOperationProgressSink pfopsItem);",
  "    [PreserveSig] int PerformOperations();",
  "    [PreserveSig] int GetAnyOperationsAborted([MarshalAs(UnmanagedType.Bool)] out bool pfAnyOperationsAborted);",
  "  }",
  "  [ComVisible(true), ClassInterface(ClassInterfaceType.None)]",
  "  public class RecycleGuardSink : IFileOperationProgressSink {",
  "    public bool NotRecyclable;",
  "    public bool Recycled;",
  "    public int LastHr;",
  "    public int StartOperations() { return 0; }",
  "    public int FinishOperations(int hrResult) { return 0; }",
  "    public int PreRenameItem(uint dwFlags, IntPtr psiItem, string pszNewName) { return 0; }",
  "    public int PostRenameItem(uint dwFlags, IntPtr psiItem, string pszNewName, int hrRename, IntPtr psiNewlyCreated) { return 0; }",
  "    public int PreMoveItem(uint dwFlags, IntPtr psiItem, IntPtr psiDestinationFolder, string pszNewName) { return 0; }",
  "    public int PostMoveItem(uint dwFlags, IntPtr psiItem, IntPtr psiDestinationFolder, string pszNewName, int hrMove, IntPtr psiNewlyCreated) { return 0; }",
  "    public int PreCopyItem(uint dwFlags, IntPtr psiItem, IntPtr psiDestinationFolder, string pszCopyName) { return 0; }",
  "    public int PostCopyItem(uint dwFlags, IntPtr psiItem, IntPtr psiDestinationFolder, string pszCopyName, int hrCopy, IntPtr psiNewlyCreated) { return 0; }",
  "    public int PreDeleteItem(uint dwFlags, IntPtr psiItem) {",
  "      if ((dwFlags & 0x0080u) == 0u) { NotRecyclable = true; return unchecked((int)0x80004004); }",
  "      return 0;",
  "    }",
  "    public int PostDeleteItem(uint dwFlags, IntPtr psiItem, int hrDelete, IntPtr psiNewlyCreated) {",
  "      LastHr = hrDelete;",
  "      if (hrDelete >= 0 && psiNewlyCreated != IntPtr.Zero) Recycled = true;",
  "      return 0;",
  "    }",
  "    public int PreNewItem(uint dwFlags, IntPtr psiDestinationFolder, string pszNewName) { return 0; }",
  "    public int PostNewItem(uint dwFlags, IntPtr psiDestinationFolder, string pszNewName, string pszTemplateName, uint dwFileAttributes, int hrNew, IntPtr psiNewItem) { return 0; }",
  "    public int UpdateProgress(uint iWorkTotal, uint iWorkSoFar) { return 0; }",
  "    public int ResetTimer() { return 0; }",
  "    public int PauseTimer() { return 0; }",
  "    public int ResumeTimer() { return 0; }",
  "  }",
  "  public static class SafeTrash {",
  '    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]',
  "    static extern IntPtr CreateFileW(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);",
  '    [DllImport("kernel32.dll", SetLastError = true)]',
  "    [return: MarshalAs(UnmanagedType.Bool)] static extern bool CloseHandle(IntPtr handle);",
  '    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]',
  "    static extern uint GetFinalPathNameByHandleW(IntPtr handle, StringBuilder path, uint len, uint flags);",
  '    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]',
  "    [return: MarshalAs(UnmanagedType.Bool)] static extern bool GetVolumePathNameW(string file, StringBuilder vol, uint len);",
  '    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]',
  "    static extern uint GetDriveTypeW(string root);",
  '    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]',
  "    [return: MarshalAs(UnmanagedType.Bool)] static extern bool GetVolumeNameForVolumeMountPointW(string mount, StringBuilder name, uint len);",
  '    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]',
  "    [return: MarshalAs(UnmanagedType.Bool)] static extern bool GetDiskFreeSpaceExW(string dir, out ulong freeAvail, out ulong total, out ulong totalFree);",
  '    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]',
  "    static extern int SHCreateItemFromParsingName([MarshalAs(UnmanagedType.LPWStr)] string path, IntPtr pbc, [In] ref Guid riid, out IntPtr ppv);",
  "    static int Fail(int code, string msg) { Console.Error.WriteLine(msg); return code; }",
  "    static bool IsPolicyDisabled(RegistryKey root) {",
  '      using (RegistryKey key = root.OpenSubKey(@"Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer")) {',
  '        object val = key == null ? null : key.GetValue("NoRecycleFiles");',
  "        return val != null && Convert.ToInt32(val) != 0;",
  "      }",
  "    }",
  "    static bool CheckVolume(string path, out string volPath, out string volGuid) {",
  "      volPath = null; volGuid = null;",
  '      if (path.StartsWith(@"\\\\")) return false;',
  "      StringBuilder vp = new StringBuilder(1024);",
  "      if (!GetVolumePathNameW(path, vp, (uint)vp.Capacity)) return false;",
  "      volPath = vp.ToString();",
  "      if (GetDriveTypeW(volPath) != 3u) return false;",
  "      StringBuilder vn = new StringBuilder(128);",
  "      if (!GetVolumeNameForVolumeMountPointW(volPath, vn, (uint)vn.Capacity)) return false;",
  "      string raw = vn.ToString();",
  "      int a = raw.IndexOf('{'); int b = raw.IndexOf('}');",
  "      if (a < 0 || b <= a) return false;",
  "      volGuid = raw.Substring(a, b - a + 1);",
  "      return true;",
  "    }",
  "    static int FolderExceeds(string root, long limit, out bool exceeds) {",
  "      exceeds = false;",
  "      long total = 0;",
  "      Stack<string> dirs = new Stack<string>();",
  "      dirs.Push(root);",
  "      while (dirs.Count > 0) {",
  "        string cur = dirs.Pop();",
  "        try {",
  "          foreach (string file in Directory.EnumerateFiles(cur)) {",
  "            total += new FileInfo(file).Length;",
  "            if (total >= limit) { exceeds = true; return 0; }",
  "          }",
  "          foreach (string sub in Directory.EnumerateDirectories(cur)) {",
  "            if ((File.GetAttributes(sub) & FileAttributes.ReparsePoint) == 0) dirs.Push(sub);",
  "          }",
  "        } catch (UnauthorizedAccessException) {",
  '          return Fail(3, "TRASH_NOT_ALLOWED: access denied measuring folder");',
  "        } catch (PathTooLongException) {",
  '          return Fail(2, "TRASH_UNAVAILABLE: path too long");',
  "        } catch (IOException) {",
  '          return Fail(4, "TRASH_BUSY: folder in use");',
  "        }",
  "      }",
  "      return 0;",
  "    }",
  "    public static int MoveToRecycleBin(string target) {",
  "      string full = Path.GetFullPath(target).TrimEnd('\\\\');",
  "      if (!Directory.Exists(full)) return Fail(2, \"TRASH_UNAVAILABLE: folder not found\");",
  "      string volPath; string volGuid;",
  '      if (!CheckVolume(full, out volPath, out volGuid)) return Fail(2, "TRASH_UNAVAILABLE: drive has no Recycle Bin");',
  "      IntPtr handle = CreateFileW(full, 0u, 7u, IntPtr.Zero, 3u, 0x02000000u, IntPtr.Zero);",
  '      if (handle == new IntPtr(-1)) return Fail(3, "TRASH_NOT_ALLOWED: cannot open folder");',
  "      string resolved;",
  "      try {",
  "        StringBuilder sb = new StringBuilder(32768);",
  "        uint len = GetFinalPathNameByHandleW(handle, sb, (uint)sb.Capacity, 0u);",
  '        if (len == 0u) return Fail(2, "TRASH_UNAVAILABLE: cannot resolve path");',
  "        resolved = sb.ToString();",
  "      } finally { CloseHandle(handle); }",
  '      if (resolved.StartsWith(@"\\\\?\\UNC\\", StringComparison.OrdinalIgnoreCase)) return Fail(2, "TRASH_UNAVAILABLE: network path");',
  '      if (resolved.StartsWith(@"\\\\?\\")) resolved = resolved.Substring(4);',
  '      if (!CheckVolume(resolved, out volPath, out volGuid)) return Fail(2, "TRASH_UNAVAILABLE: target drive has no Recycle Bin");',
  '      if (IsPolicyDisabled(Registry.CurrentUser) || IsPolicyDisabled(Registry.LocalMachine)) return Fail(2, "TRASH_UNAVAILABLE: disabled by policy");',
  "      long maxBytes = -1;",
  '      using (RegistryKey vkey = Registry.CurrentUser.OpenSubKey(@"Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket\\Volume\\" + volGuid)) {',
  "        if (vkey != null) {",
  '          object nuke = vkey.GetValue("NukeOnDelete");',
  '          if (nuke != null && Convert.ToInt32(nuke) != 0) return Fail(2, "TRASH_UNAVAILABLE: Recycle Bin disabled");',
  '          object cap = vkey.GetValue("MaxCapacity");',
  "          if (cap != null) {",
  "            long capMb = Convert.ToInt64(cap);",
  '            if (capMb <= 0) return Fail(2, "TRASH_UNAVAILABLE: Recycle Bin size is zero");',
  "            maxBytes = capMb * 1024L * 1024L;",
  "          }",
  "        } else {",
  '          using (RegistryKey gkey = Registry.CurrentUser.OpenSubKey(@"Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket")) {',
  '            object nuke = gkey == null ? null : gkey.GetValue("NukeOnDelete");',
  '            if (nuke != null && Convert.ToInt32(nuke) != 0) return Fail(2, "TRASH_UNAVAILABLE: Recycle Bin disabled");',
  "          }",
  "        }",
  "      }",
  "      if (maxBytes < 0) {",
  "        ulong freeAvail; ulong totalBytes; ulong totalFree;",
  '        if (!GetDiskFreeSpaceExW(volPath, out freeAvail, out totalBytes, out totalFree)) return Fail(2, "TRASH_UNAVAILABLE: cannot read disk size");',
  "        long total = totalBytes > (ulong)long.MaxValue ? long.MaxValue : (long)totalBytes;",
  "        long first40 = Math.Min(total, 40L * 1024L * 1024L * 1024L);",
  "        maxBytes = (first40 / 10L) + ((total - first40) / 20L);",
  '        if (maxBytes <= 0) return Fail(2, "TRASH_UNAVAILABLE: Recycle Bin capacity is zero");',
  "      }",
  "      bool exceeds;",
  "      int sizeRc = FolderExceeds(full, maxBytes, out exceeds);",
  "      if (sizeRc != 0) return sizeRc;",
  '      if (exceeds) return Fail(2, "TRASH_UNAVAILABLE: folder too big for Recycle Bin");',
  '      Guid shellItemGuid = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe");',
  "      IntPtr psi = IntPtr.Zero;",
  "      int hr = SHCreateItemFromParsingName(full, IntPtr.Zero, ref shellItemGuid, out psi);",
  '      if (hr < 0 || psi == IntPtr.Zero) return Fail(2, "TRASH_UNAVAILABLE: cannot parse path");',
  "      object opObj = null;",
  "      uint cookie = 0;",
  "      bool advised = false;",
  "      try {",
  '        Type opType = Type.GetTypeFromCLSID(new Guid("3ad05575-8857-4850-9277-11b85bdb8e09"));',
  "        opObj = Activator.CreateInstance(opType);",
  "        IFileOperation op = (IFileOperation)opObj;",
  "        RecycleGuardSink sink = new RecycleGuardSink();",
  "        hr = op.Advise(sink, out cookie);",
  '        if (hr < 0) return Fail(2, "TRASH_UNAVAILABLE: advise failed");',
  "        advised = true;",
  "        hr = op.SetOperationFlags(0x00080000u | 0x0040u | 0x0004u | 0x0010u | 0x0400u | 0x00100000u);",
  '        if (hr < 0) return Fail(2, "TRASH_UNAVAILABLE: flags failed");',
  "        hr = op.DeleteItem(psi, null);",
  '        if (hr < 0) return Fail(2, "TRASH_UNAVAILABLE: queue failed");',
  "        hr = op.PerformOperations();",
  "        bool aborted = false;",
  "        op.GetAnyOperationsAborted(out aborted);",
  '        if (sink.NotRecyclable) return Fail(2, "TRASH_UNAVAILABLE: shell refused to recycle");',
  "        int err = hr < 0 ? hr : sink.LastHr;",
  "        if (err == unchecked((int)0x80270003) || err == unchecked((int)0x80070020) || err == unchecked((int)0x80070021)) {",
  '          return Fail(4, "TRASH_BUSY: file in use");',
  "        }",
  "        if (err == unchecked((int)0x80070005) || err == unchecked((int)0x80270001)) {",
  '          return Fail(3, "TRASH_NOT_ALLOWED: access denied");',
  "        }",
  '        if (hr < 0 || aborted || !sink.Recycled) return Fail(2, "TRASH_UNAVAILABLE: hr=0x" + err.ToString("X8"));',
  "        return 0;",
  "      } finally {",
  "        if (advised && opObj != null) ((IFileOperation)opObj).Unadvise(cookie);",
  "        if (opObj != null) Marshal.ReleaseComObject(opObj);",
  "        if (psi != IntPtr.Zero) Marshal.Release(psi);",
  "      }",
  "    }",
  "  }",
  "}",
  "'@",
  "$rc = [KinemateTrash.SafeTrash]::MoveToRecycleBin($p)",
  "exit $rc",
].join("\n");

const WINDOWS_ENCODED_SCRIPT = Buffer.from(WINDOWS_TRASH_SCRIPT, "utf16le").toString("base64");

export type TrashCommand = { program: string; args: string[]; env: Record<string, string | undefined> };

/**
 * The program that moves `target` to the system Trash or Recycle Bin, and what to pass it.
 * `KINEMATE_TRASH` points at a stand-in program for tests, so tests never fill the real Trash.
 * The folder path is always passed as a single argument or environment variable, never pasted into a script.
 */
export function trashCommand(platform: NodeJS.Platform, target: string, env: Record<string, string | undefined> = process.env): TrashCommand {
  if (env.KINEMATE_TRASH) return { program: env.KINEMATE_TRASH, args: [target], env };
  if (platform === "darwin") return { program: "/usr/bin/trash", args: ["-s", target], env };
  if (platform === "win32") {
    const root = env.SystemRoot ?? env.SYSTEMROOT;
    const program = root ? path.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
    return { program, args: ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", WINDOWS_ENCODED_SCRIPT], env: { ...env, KINEMATE_TRASH_PATH: target } };
  }
  return { program: "gio", args: ["trash", "--", target], env };
}

/** Fallback on macOS versions that don't ship `/usr/bin/trash` (such as macOS 13 Ventura). */
export function macFallbackCommand(target: string, env: Record<string, string | undefined> = process.env): TrashCommand {
  return { program: "/usr/bin/osascript", args: ["-l", "JavaScript", "-e", MAC_JXA_SCRIPT, target], env };
}

/**
 * Moves `folder` to the system Trash (macOS, Linux) or Recycle Bin (Windows) under its own name.
 * Never falls back to permanent deletion: if the Trash can't take the folder, it stays where it is
 * and this rejects with `TrashUnavailableError` (or `BusyError` / `NotAllowedError`).
 */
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
  if (result.timedOut) throw new TrashUnavailableError(folder, new Error("Trash program timed out"));
  if (result.code !== 0) throw failureFor(folder, result.code, result.stderr);
  // Never report success if the folder is still sitting on disk.
  if (await exists(target)) throw new TrashUnavailableError(folder, new Error("Folder remained after trash command"));
}

function failureFor(folder: string, code: number | null, stderr: string): Error {
  const cause = new Error(stderr.trim() || `exit ${code}`);
  if (code === 4 || /TRASH_BUSY|resource busy|in use|EBUSY/i.test(stderr)) return new BusyError(cause);
  if (code === 3 || /TRASH_NOT_ALLOWED|Code=513|Code=257|don['’]?t have permission|permission denied|EACCES|EPERM/i.test(stderr)) return new NotAllowedError(cause);
  return new TrashUnavailableError(folder, cause);
}
