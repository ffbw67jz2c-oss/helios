#requires -Version 5.1
# Read-only with respect to Windows and Lively. Actions never write back a configuration.
[CmdletBinding()]
param(
    [ValidateSet('Backup','Status','Start','Rollback')]
    [string]$Action = 'Status'
)

$ErrorActionPreference = 'Stop'

function Get-HeliosLocalRoot {
    $root = [Environment]::GetFolderPath('LocalApplicationData')
    if ($root -notmatch '^[A-Za-z]:\\' -or
        [IO.DriveInfo]::new([IO.Path]::GetPathRoot($root)).DriveType -ne 'Fixed') {
        throw 'Нужна локальная папка профиля Windows. Воспользуйтесь ручной инструкцией.'
    }
    return $root
}

function Get-HeliosDataFolder([string]$Folder) {
    $path = Get-HeliosLocalRoot
    foreach ($segment in @('HeliosWallpaper', $Folder)) {
        $path = Join-Path $path $segment
        $dir = [IO.Directory]::CreateDirectory($path)
        if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Вместо локальной папки найдена ссылка $path. Запись отменена."
        }
    }
    return $path
}

function Get-HeliosFileName([string]$Extension) {
    $stamp = [DateTime]::Now.ToString('yyyy-MM-dd_HH-mm-ss-fff')
    return ('{0}_{1}.{2}' -f $stamp, [Guid]::NewGuid().ToString('N').Substring(0,8), $Extension)
}

function Get-HeliosRegistryValue([string]$SubKey, [string]$Name) {
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($SubKey, $false)
    if ($null -eq $key) { return }
    try { return $key.GetValue($Name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames) }
    finally { $key.Dispose() }
}

# Windows DWM and Explorer expose these two values as DWORDs in ABGR order.
function Format-HeliosAccent($Value) {
    if ($null -eq $Value) { return 'нет данных' }
    $n = [long]$Value
    return ('#{0:X2}{1:X2}{2:X2}' -f ($n -band 255), (($n -shr 8) -band 255), (($n -shr 16) -band 255))
}

function Format-HeliosSetting($Value, [string[]]$Labels) {
    if ($null -eq $Value -or [string]$Value -eq '') { return 'нет данных' }
    if ($Value -is [bool]) { $Value = [int]$Value }
    if ([string]$Value -match '^[0-9]$' -and [int]$Value -lt $Labels.Length) {
        return $Labels[[int]$Value]
    }
    return [string]$Value
}

function Read-HeliosJson([string]$File) {
    if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { return }
    try {
        $json = [IO.File]::ReadAllText($File)
        if ([string]::IsNullOrWhiteSpace($json)) { throw 'Empty JSON' }
        $json | ConvertFrom-Json -ErrorAction Stop
    }
    catch {
        # The parser message can include SavedURL or other unrelated private settings.
        throw "Не удалось прочитать $File. Выйдите из Lively и повторите попытку или сохраните настройки вручную."
    }
}

function Get-HeliosLivelyNote([string]$Folder, [string]$Edition) {
    $settings = Read-HeliosJson (Join-Path $Folder 'Settings.json')
    $layout = (Read-HeliosJson (Join-Path $Folder 'WallpaperLayout.json'))
    if ($null -eq $settings -and -not $layout) { return }
    $onOff = @('выкл.', 'вкл.')
    $play = @('приостановить', 'продолжать', 'завершить')
    ''
    "Lively Wallpaper · $Edition"
    if ($null -ne $settings) {
        "Версия  $($settings.AppVersion)"
        "Запускать с Windows (выбор в Lively)  $(Format-HeliosSetting $settings.Startup $onOff)"
        "Полноэкранные приложения  $(Format-HeliosSetting $settings.AppFullscreenPause $play)"
        "Приложения на переднем плане  $(Format-HeliosSetting $settings.AppFocusPause $play)"
        "От аккумулятора  $(Format-HeliosSetting $settings.BatteryPause $play)"
        "Энергосбережение  $(Format-HeliosSetting $settings.PowerSaveModePause $play)"
        "Тип паузы  $(Format-HeliosSetting $settings.DisplayPauseSettings @('по экранам','все экраны'))"
        "Алгоритм  $(Format-HeliosSetting $settings.ProcessMonitorAlgorithm @('передний план','все процессы','Direct3D','Grid'))"
        "Размещение  $(Format-HeliosSetting $settings.WallpaperArrangement @('экран','перекрывать','копировать'))"
        "Веб-браузер  $(Format-HeliosSetting $settings.WebBrowser @('CEF','WebView2'))"
        "Менять картинку рабочего стола  $(Format-HeliosSetting $settings.DesktopAutoWallpaper $onOff)"
        "Менять картинку блокировки  $(Format-HeliosSetting $settings.LockScreenAutoWallpaper $onOff)"
    }
    if (-not $layout) { 'Сохранённые назначения на экраны не найдены.' }
    foreach ($row in $layout) {
        if ($null -eq $row) { continue }
        "Экран $($row.LivelyScreen.Index) $($row.LivelyScreen.DisplayName)  $($row.LivelyInfoPath)"
    }
}

function Get-HeliosState {
    $base = Get-HeliosLocalRoot
    $themes = 'Software\Microsoft\Windows\CurrentVersion\Themes'
    $personalize = "$themes\Personalize"
    $mode = @('тёмный', 'светлый')
    $bool = @('выкл.', 'вкл.')
    $desk = 'Control Panel\Desktop'
    $accent = Get-HeliosRegistryValue 'Software\Microsoft\Windows\DWM' 'AccentColor'
    $auto = Get-HeliosRegistryValue 'Control Panel\Desktop' 'AutoColorization'
    $store = 'Packages\12030rocksdanister.LivelyWallpaper_97hta09mmv6hy\LocalCache\Local\Lively Wallpaper'
    $notes = @(
        Get-HeliosLivelyNote (Join-Path $base $store) 'Microsoft Store'
        Get-HeliosLivelyNote (Join-Path $base 'Lively Wallpaper') 'обычная установка'
    )
    'ГЕЛИОС   /   Параметры перед изменениями'
    "Время  $([DateTimeOffset]::Now.ToString('yyyy-MM-dd HH:mm:ss zzz'))"
    "Часовой пояс  $([TimeZoneInfo]::Local.Id)"
    ''
    "Тема Windows  $(Get-HeliosRegistryValue $themes 'CurrentTheme')"
    "Путь к фону  $(Get-HeliosRegistryValue $desk 'WallPaper')"
    "Коды положения и мозаики  $(Get-HeliosRegistryValue $desk 'WallpaperStyle') / $(Get-HeliosRegistryValue $desk 'TileWallpaper')"
    "Режим Windows  $(Format-HeliosSetting (Get-HeliosRegistryValue $personalize 'SystemUsesLightTheme') $mode)"
    "Режим приложений  $(Format-HeliosSetting (Get-HeliosRegistryValue $personalize 'AppsUseLightTheme') $mode)"
    "Прозрачность  $(Format-HeliosSetting (Get-HeliosRegistryValue $personalize 'EnableTransparency') $bool)"
    "Цвет в меню «Пуск»  $(Format-HeliosSetting (Get-HeliosRegistryValue $personalize 'ColorPrevalence') $bool)"
    "Системный цвет DWM (ориентир)  $(Format-HeliosAccent $accent)"
    "Автоподбор цвета  $(Format-HeliosSetting $auto $bool)"
    if ($notes.Count) { $notes } else { ''; 'Сохранённые параметры Lively в стандартных папках не найдены.' }
    ''
    'Сверьте с меню Windows и Lively. Фактический автозапуск зависит также от Windows.'
    'Сохраните тему отдельно в «Персонализация → Темы». Для каждого монитора запишите название прежних обоев.'
    'Здесь только значения и пути. Изображения, содержимое библиотеки и профили мониторов не копируются.'
    'Чтобы вернуться, выберите прежние обои и восстановите только те параметры, которые вы меняли.'
}

function Save-HeliosBackup {
    $lines = @(Get-HeliosState)
    $path = Join-Path (Get-HeliosDataFolder 'Backups') (Get-HeliosFileName 'txt')
    $stream = [IO.File]::Open($path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
    try {
        $writer = [IO.StreamWriter]::new($stream, [Text.UTF8Encoding]::new($true))
        try { foreach ($line in $lines) { $writer.WriteLine($line) } }
        finally { $writer.Dispose() }
    }
    finally { $stream.Dispose() }
    if ([IO.File]::ReadAllLines($path).Length -ne $lines.Count) {
        throw 'Не удалось проверить сохранённые значения. Запуск отменён.'
    }
    return $path
}

function Show-HeliosFile([string]$Path) {
    Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') -ArgumentList ('/select,"{0}"' -f $Path)
}

function Invoke-HeliosSetup {
    $zip = Join-Path (Split-Path -Parent $PSScriptRoot) 'SolarSystem-Lively.zip'
    if (-not (Test-Path -LiteralPath $zip -PathType Leaf)) {
        throw 'Не найден SolarSystem-Lively.zip. Извлеките внешний архив целиком, не распаковывая внутренний ZIP.'
    }
    $saved = Save-HeliosBackup
    Write-Output "Прежние значения записаны в $saved"
    Write-Output 'Сохраните тему Windows и запишите название прежних обоев на каждом экране.'
    Write-Output 'В Lively проверьте, что замена фона Windows и экрана блокировки отключена.'
    Write-Output 'Перетащите выделенный ZIP в Lively и нажмите на новую карточку в библиотеке.'
    Show-HeliosFile $zip
    # Only open the exact Store registration. Do not execute files found on PATH or in a library.
    $appId = '12030rocksdanister.LivelyWallpaper_97hta09mmv6hy!App'
    $registered = $false
    try { $registered = $null -ne (Get-StartApps | Where-Object { $_.AppID -eq $appId }) }
    catch { Write-Output 'Не удалось проверить регистрацию приложения из Store.' }
    if ($registered) {
        Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') -ArgumentList "shell:AppsFolder\$appId"
    }
    else {
        Write-Output 'Откройте Lively Wallpaper через «Пуск». Если его нет, установите бесплатную версию rocksdanister из Microsoft Store.'
        Write-Output 'https://apps.microsoft.com/detail/9ntm2qc6qws7'
    }
}

function Show-HeliosRollback {
    Write-Output '1. В Lively выберите прежние обои на нужном экране или отключите обои на нём.'
    Write-Output '2. Восстановите прежние параметры запуска и паузы, если меняли их.'
    Write-Output '3. Если меняли оформление Windows, верните сохранённую тему и проверьте цвета.'
    Write-Output 'Помощник не меняет параметры автоматически. Выберите запись до первого запуска.'
    $folder = Join-Path (Get-HeliosLocalRoot) 'HeliosWallpaper\Backups'
    if (Test-Path -LiteralPath $folder -PathType Container) {
        $records = @(Get-ChildItem -LiteralPath $folder -Filter '*.txt' -File)
        if ($records.Count) {
            Write-Output "Записи с датами находятся в $folder"
            Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') -ArgumentList ('"{0}"' -f $folder)
        }
        else { Write-Output 'Записей пока нет. Используйте сохранённую тему и свои заметки.' }
    }
    else { Write-Output 'Записей пока нет. Используйте сохранённую тему и свои заметки.' }
    Start-Process -FilePath 'ms-settings:themes'
}

if ($MyInvocation.InvocationName -eq '.') { return }
if ($env:OS -ne 'Windows_NT') { throw 'Этот помощник предназначен для Windows 11.' }
switch ($Action) {
    'Status'   { Get-HeliosState }
    'Backup'   { Save-HeliosBackup }
    'Start'    { Invoke-HeliosSetup }
    'Rollback' { Show-HeliosRollback }
}
