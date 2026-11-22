# Run in the console session (a /IT scheduled task): list the visible windows and screenshot the one whose title starts with the argument.
param([string]$title, [string]$file)
$S = 'C:\Users\alexa\scratch-ebwalk'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public class W2 {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[W2]::SetProcessDPIAware() | Out-Null
Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | ForEach-Object { "$($_.ProcessName) $($_.Id) '$($_.MainWindowTitle)'" } | Out-File "$S\windows.log"
$p = Get-Process | Where-Object { $_.MainWindowTitle -like "$title*" } | Select-Object -First 1
if ($null -eq $p) { exit 1 }
[W2]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
Start-Sleep -Milliseconds 800
$r = New-Object W2+R
[W2]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
$bmp = New-Object System.Drawing.Bitmap ($r.Ri - $r.L), ($r.B - $r.T)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
$bmp.Save("$S\$file", [System.Drawing.Imaging.ImageFormat]::Png)
