#requires -Version 5.1
# One optional screenshot of the primary screen. There is no clipboard or upload step.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Helios.ps1')

function Save-HeliosScreen {
    Write-Output 'Снимок основного монитора будет содержать всё видимое, в том числе значки и уведомления.'
    Write-Output 'Закройте личные данные и отключите всплывающие уведомления. После согласия нажмите Win+D.'
    Write-Output 'Один PNG будет записан локально в %LOCALAPPDATA%\HeliosWallpaper\Screenshots.'
    $answer = Read-Host 'Для снимка через 8 секунд введите 1 и нажмите Enter. Любой другой ответ отменит снимок'
    if ($answer -cne '1') { Write-Output 'Снимок отменён.'; return }

    Add-Type -AssemblyName System.Drawing
    if (-not ('Helios.Screen' -as [type])) {
        # Thread-local DPI awareness avoids cropping a 2560x1440 display at 125% scaling.
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
namespace Helios {
    public static class Screen {
        [DllImport("user32.dll")]
        public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
        [DllImport("user32.dll")]
        public static extern int GetSystemMetrics(int index);
    }
}
'@
    }
    $folder = Get-HeliosDataFolder 'Screenshots'
    Write-Output 'Нажмите Win+D. До снимка 8 секунд. Отмена в этом окне по Ctrl+C.'
    Start-Sleep -Seconds 8
    $oldDpi = [Helios.Screen]::SetThreadDpiAwarenessContext([IntPtr](-4))
    if ($oldDpi -eq [IntPtr]::Zero) { throw 'Не удалось определить масштаб. Воспользуйтесь «Ножницами» Windows.' }
    try {
        $width = [Helios.Screen]::GetSystemMetrics(0)
        $height = [Helios.Screen]::GetSystemMetrics(1)
        $image = [Drawing.Bitmap]::new($width, $height)
        try {
            $graphics = [Drawing.Graphics]::FromImage($image)
            try { $graphics.CopyFromScreen(0, 0, 0, 0, $image.Size) }
            finally { $graphics.Dispose() }
            $file = Join-Path $folder (Get-HeliosFileName 'png')
            $stream = [IO.File]::Open($file, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
            try { $image.Save($stream, [Drawing.Imaging.ImageFormat]::Png) }
            finally { $stream.Dispose() }
        }
        finally { $image.Dispose() }
    }
    finally { [void][Helios.Screen]::SetThreadDpiAwarenessContext($oldDpi) }
    Write-Output "Снимок $width × $height сохранён локально в $file"
    Show-HeliosFile $file
}

if ($MyInvocation.InvocationName -eq '.') { return }
if ($env:OS -ne 'Windows_NT') { throw 'Для снимка нужна Windows 11.' }
Save-HeliosScreen
