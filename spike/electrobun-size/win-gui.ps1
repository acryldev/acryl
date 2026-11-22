# Run in the console session (a /IT scheduled task): screenshot the app's window, then close it the way its close button does (WM_CLOSE).
#   powershell -File win-gui.ps1 shot|close
param([string]$what)
$S = 'C:\Users\alexa\scratch-ebwalk'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public class W {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
}
'@
[W]::SetProcessDPIAware() | Out-Null
$p = Get-Process | Where-Object { $_.MainWindowTitle -like 'ACRYL Blends*' } | Select-Object -First 1
if ($null -eq $p) { "no window" | Out-File "$S\gui.log" -Append; exit 1 }
"window: $($p.ProcessName) $($p.Id) '$($p.MainWindowTitle)'" | Out-File "$S\gui.log" -Append
if ($what -eq 'shot') {
  [W]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
  Start-Sleep -Milliseconds 800
  $r = New-Object W+R
  [W]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
  $bmp = New-Object System.Drawing.Bitmap ($r.Ri - $r.L), ($r.B - $r.T)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  # PrintWindow with PW_RENDERFULLCONTENT (2) asks the window to draw itself, so a covered window (or a locked console) still has its pixels.
  $hdc = $g.GetHdc()
  $ok = [W]::PrintWindow($p.MainWindowHandle, $hdc, 2)
  $g.ReleaseHdc($hdc)
  "PrintWindow $ok" | Out-File "$S\gui.log" -Append
  $bmp.Save("$S\win-x64.png", [System.Drawing.Imaging.ImageFormat]::Png)
  "shot $($r.Ri - $r.L)x$($r.B - $r.T)" | Out-File "$S\gui.log" -Append
}
if ($what -eq 'close') {
  [W]::PostMessage($p.MainWindowHandle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
  "WM_CLOSE sent" | Out-File "$S\gui.log" -Append
}
