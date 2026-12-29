<#
.SYNOPSIS
  Measures Windocker resource usage.

.DESCRIPTION
  Starts a release build of the dock, measures startup time, then records memory,
  CPU, threads, handles, and GDI/USER objects for the idle dock and watchdog.
  The script closes the dock afterward so it restores the taskbar.

  The script does not move the mouse or take focus, so it can run while the
  computer is in use. CPU measurements are more reliable while the computer is idle.

.EXAMPLE
  cargo build --release -p windocker; ./scripts/measure.ps1
#>
param(
    [string]$Exe = (Join-Path $env:USERPROFILE '.cargo-target\windocker\release\windocker.exe'),
    [int]$IdleSeconds = 10,
    # Startup work (icon cache, taskbar, status watches) settles over the first
    # seconds; sampling earlier counts it as idle use.
    [int]$WarmSeconds = 20
)
$ErrorActionPreference = 'Stop'

Add-Type @'
using System; using System.Runtime.InteropServices;
public static class WindockerMeasure {
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetGuiResources(IntPtr p, uint flags);
}
'@

if (-not (Test-Path $Exe)) { throw "No existe $Exe. Compila antes: cargo build --release -p windocker" }
if (Get-Process windocker -ErrorAction SilentlyContinue) { throw 'Ya hay un dock en marcha: ciérralo con `windocker --quit`.' }

$clock = [Diagnostics.Stopwatch]::StartNew()
$dock = Start-Process $Exe -WindowStyle Hidden -PassThru
try {
$visibleMs = $null
while ($clock.ElapsedMilliseconds -lt 10000) {
    if ($dock.HasExited) { throw "Dock exited before measurement" }
    foreach ($class in 'WindockerVisualWindow', 'WindockerWindow') {
        $h = [WindockerMeasure]::FindWindow($class, [NullString]::Value)
        if ($h -ne [IntPtr]::Zero -and [WindockerMeasure]::IsWindowVisible($h)) {
            $visibleMs = $clock.ElapsedMilliseconds
            break
        }
    }
    if ($null -ne $visibleMs) { break }
    Start-Sleep -Milliseconds 5
}

Start-Sleep -Seconds $WarmSeconds   # Let startup and memory trimming finish.
$procs = Get-CimInstance Win32_Process -Filter "Name='windocker.exe'"
$cpuBefore = @{}
foreach ($p in $procs) {
    $sample = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
    if ($sample) { $cpuBefore[$p.ProcessId] = $sample.TotalProcessorTime }
}
Start-Sleep -Seconds $IdleSeconds

$rows = foreach ($p in $procs) {
    $proc = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
    if (-not $proc -or -not $cpuBefore.ContainsKey($p.ProcessId)) { continue }
    $role = if ($proc.Id -eq $dock.Id) { 'dock' }
        elseif ($p.CommandLine -match '--([a-z-]+)') { $Matches[1] }
        else { 'worker' }
    $cpuMs = ($proc.TotalProcessorTime - $cpuBefore[$p.ProcessId]).TotalMilliseconds
    $pws = (Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess=$($p.ProcessId)").WorkingSetPrivate
    [pscustomobject]@{
        Proceso               = $role
        'Privada (MB)'        = [math]::Round($proc.PrivateMemorySize64 / 1MB, 1)
        'WS privado (MB)'     = [math]::Round($pws / 1MB, 1)
        'Working set (MB)'    = [math]::Round($proc.WorkingSet64 / 1MB, 1)
        'CPU en reposo (ms)'  = [math]::Round($cpuMs, 1)
        Hilos                 = $proc.Threads.Count
        Handles               = $proc.HandleCount
        GDI                   = [WindockerMeasure]::GetGuiResources($proc.Handle, 0)
        USER                  = [WindockerMeasure]::GetGuiResources($proc.Handle, 1)
    }
}

"Arranque hasta dock visible: $(if ($visibleMs) { "$visibleMs ms" } else { 'no apareció en 10 s' })"
"Reposo medido: $IdleSeconds s"
$rows | Format-Table -AutoSize | Out-String -Width 200
"Privada = memoria comprometida solo por el proceso (la métrica real)."
"WS privado = lo que muestra el Administrador de tareas en 'Memoria'."

} finally {
    if (-not $dock.HasExited) {
        & $Exe --quit
        if (-not $dock.WaitForExit(10000)) { throw 'Dock shutdown timed out' }
    }
}
