param([switch]$Force, [ValidateSet('notice', 'attention')][string]$Kind = 'notice')

# Process names treated as "focused" (sound is suppressed when one of these is in the foreground).
# Add your desktop app process name here if needed.
$focusProcessNames = @('OpenChamber', 'OpenCode')

$source = @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class ForegroundWindowInfo {
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
'@
Add-Type -TypeDefinition $source

$soundPath = Join-Path $env:TEMP "opencode-$Kind.wav"
$logPath = Join-Path $env:TEMP 'opencode-attention-sounds.log'
$sampleRate = 44100
$duration = if ($Kind -eq 'attention') { 0.39 } else { 0.45 }
$sampleCount = [int]($sampleRate * $duration)

function New-NotificationSound([string]$path, [string]$kind) {
    $stream = New-Object System.IO.MemoryStream
    $writer = New-Object System.IO.BinaryWriter($stream)
    $ascii = [System.Text.Encoding]::ASCII

    $writer.Write($ascii.GetBytes('RIFF'))
    $writer.Write([int]0)
    $writer.Write($ascii.GetBytes('WAVE'))
    $writer.Write($ascii.GetBytes('fmt '))
    $writer.Write([int]16)
    $writer.Write([int16]1)
    $writer.Write([int16]1)
    $writer.Write([int]$sampleRate)
    $writer.Write([int]($sampleRate * 2))
    $writer.Write([int16]2)
    $writer.Write([int16]16)
    $writer.Write($ascii.GetBytes('data'))
    $writer.Write([int]($sampleCount * 2))

    for ($i = 0; $i -lt $sampleCount; $i++) {
        $time = $i / $sampleRate
        $frequency = 0.0
        $fade = 0.0

        if ($kind -eq 'attention') {
            $slot = [int][math]::Floor($time / 0.13)
            $within = $time - ($slot * 0.13)

            if ($slot -le 2 -and $within -lt 0.09) {
                $frequency = 1046.5
                $fade = [math]::Min(1.0, [math]::Min($within / 0.01, (0.09 - $within) / 0.01))
            }
        }
        else {
            if ($time -lt 0.15) {
                $frequency = 880.0
                $start = 0.0
                $end = 0.15
            }
            elseif ($time -lt 0.22) {
                $frequency = 0.0
                $start = 0.15
                $end = 0.22
            }
            else {
                $frequency = 1174.66
                $start = 0.22
                $end = 0.45
            }

            $fade = [math]::Min(1.0, [math]::Min(($time - $start) / 0.02, ($end - $time) / 0.02))
        }

        $sample = [int]([math]::Sin(2 * [math]::PI * $frequency * $time) * 30000 * [math]::Max(0.0, $fade))
        $writer.Write([int16]$sample)
    }

    $bytes = $stream.ToArray()
    [System.BitConverter]::GetBytes($bytes.Length - 8).CopyTo($bytes, 4)
    [System.BitConverter]::GetBytes($sampleCount * 2).CopyTo($bytes, 40)
    [System.IO.File]::WriteAllBytes($path, $bytes)
    $writer.Close()
    $stream.Close()
}

if (-not (Test-Path $soundPath)) {
    New-NotificationSound $soundPath $Kind
}

$handle = [ForegroundWindowInfo]::GetForegroundWindow()
$processId = [uint32]0
[void][ForegroundWindowInfo]::GetWindowThreadProcessId($handle, [ref]$processId)
$foregroundProcess = if ($processId) {
    (Get-Process -Id $processId -ErrorAction SilentlyContinue).ProcessName
}
else {
    $null
}

$played = $Force -or ($foregroundProcess -notin $focusProcessNames)

try {
    [System.IO.File]::AppendAllText($logPath, "$(Get-Date -Format o) kind=$Kind foreground=$foregroundProcess played=$played`n")
}
catch {}

if ($played) {
    $player = New-Object System.Media.SoundPlayer($soundPath)
    $player.PlaySync()
}
