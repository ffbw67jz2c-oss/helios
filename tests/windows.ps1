#requires -Version 5.1
# Run with pwsh -NoProfile -File tests/windows.ps1 or Windows PowerShell.
# Only synthetic data and a new temporary directory. Never opens Lively or captures a screen.
$ErrorActionPreference = 'Stop'
$count = 0
function Assert-HeliosTest([bool]$Condition, [string]$Label) {
    if (-not $Condition) { throw "FAILED $Label" }
    $script:count++
}

$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'windows'
$temp = Join-Path ([IO.Path]::GetTempPath()) ('Helios [тест] ' + [Guid]::NewGuid().ToString('N'))
$win = Join-Path $temp 'windows'
$oldWin = $env:WINDIR
[void][IO.Directory]::CreateDirectory($win)
try {
    foreach ($file in Get-ChildItem -LiteralPath $source -File) {
        $raw = [IO.File]::ReadAllText($file.FullName)
        if ($file.Extension -eq '.ps1') {
            $bytes = [IO.File]::ReadAllBytes($file.FullName)
            Assert-HeliosTest (($bytes[0..2] -join ',') -eq '239,187,191') "UTF-8 BOM $file"
            $tokens = $null
            $syntax = $null
            [void][Management.Automation.Language.Parser]::ParseFile($file.FullName, [ref]$tokens, [ref]$syntax)
            Assert-HeliosTest ($syntax.Count -eq 0) "parser $file"
            [IO.File]::Copy($file.FullName, (Join-Path $win $file.Name))
        }
        elseif ($file.Extension -eq '.cmd') {
            Assert-HeliosTest ($raw -match '-NoProfile -File "%~dp0.+\.ps1"') "relative script $file"
            Assert-HeliosTest ($raw -notmatch '(?<!\r)\n') "CRLF $file"
        }
        else { continue }
        Assert-HeliosTest ($raw -notmatch '(?i)ExecutionPolicy|Unblock-File|Invoke-Expression|Invoke-WebRequest|Invoke-RestMethod|Set-ItemProperty|reg(\.exe)?\s+import|Start-BitsTransfer|Set-Clipboard|RunAs\b') "no system writes or network tools $file"
    }

    . (Join-Path $win 'Measure-Lively.ps1')
    . (Join-Path $win 'Screenshot.ps1')
    $env:WINDIR = $temp
    $script:launches = @()
    $script:storeFound = $true
    function Get-HeliosLocalRoot { return $temp }
    function Get-HeliosRegistryValue($SubKey, $Name) {
        switch ($Name) {
            'AppsUseLightTheme' { 0 }
            'SystemUsesLightTheme' { 1 }
            'AccentColor' { -16711936 }
            'WallPaper' { 'C:\Users\Пользователь\Лес.jpg' }
        }
    }
    function Start-Process($FilePath, $ArgumentList) {
        $script:launches += "$FilePath $ArgumentList"
    }
    function Get-StartApps {
        if ($script:storeFound) { [pscustomobject]@{AppID='12030rocksdanister.LivelyWallpaper_97hta09mmv6hy!App'} }
        [pscustomobject]@{AppID='OtherLively!App'}
    }
    function Read-Host { 'cancel' }

    $missing = $false
    try { Invoke-HeliosSetup } catch { $missing = $_.Exception.Message -like '*SolarSystem-Lively.zip*' }
    Assert-HeliosTest ($missing -and $launches.Count -eq 0) 'no launch for missing file'
    Assert-HeliosTest (-not (Test-Path -LiteralPath (Join-Path $temp 'HeliosWallpaper'))) 'no new data for missing ZIP'
    Save-HeliosScreen
    Assert-HeliosTest (-not (Test-Path -LiteralPath (Join-Path $temp 'HeliosWallpaper'))) 'cancelled screenshot creates nothing'

    $folder = Join-Path $temp 'Lively Wallpaper'
    [void][IO.Directory]::CreateDirectory($folder)
    $settings = Join-Path $folder 'Settings.json'
    $layout = Join-Path $folder 'WallpaperLayout.json'
    $zip = Join-Path $temp 'SolarSystem-Lively.zip'
    [IO.File]::WriteAllText($zip, 'placeholder, never executed')
    [IO.File]::WriteAllText($settings, '{"SavedURL":"do-not-copy",')
    $badJson = $false
    try { Invoke-HeliosSetup } catch { $badJson = $_.Exception.Message -notmatch 'do-not-copy' }
    Assert-HeliosTest ($badJson -and $launches.Count -eq 0) 'malformed settings stop launch without leaking input'
    $configuration = '{"Startup":false,"AppFullscreenPause":0,"ProcessMonitorAlgorithm":3,"WallpaperArrangement":2,"WebBrowser":1,"SavedURL":"do-not-copy"}'
    [IO.File]::WriteAllText($settings, $configuration)
    [IO.File]::WriteAllText($layout, '[{"LivelyScreen":{"Index":1,"DisplayName":"Экран А"},"LivelyInfoPath":"Горы"},{"LivelyScreen":{"Index":2},"LivelyInfoPath":"Океан"}]')
    $a = Save-HeliosBackup
    $b = Save-HeliosBackup
    $copy = [IO.File]::ReadAllText($a)
    Assert-HeliosTest ($a -ne $b -and [IO.File]::Exists($a) -and [IO.File]::Exists($b)) 'unique backup files'
    Assert-HeliosTest ($copy.Contains('Лес.jpg') -and $copy.Contains('#00FF00')) 'Unicode path and ABGR conversion'
    Assert-HeliosTest ($copy.Contains('Горы') -and $copy.Contains('Океан')) 'multiple displays'
    Assert-HeliosTest ($copy.Contains('выкл.') -and $copy.Contains('приостановить') -and $copy.Contains('WebView2') -and $copy.Contains('Grid')) 'Lively enums'
    Assert-HeliosTest (-not $copy.Contains('do-not-copy')) 'no unrelated URL copied'
    Invoke-HeliosSetup
    Assert-HeliosTest ($launches.Count -eq 2 -and $launches[0].EndsWith('SolarSystem-Lively.zip"') -and $launches[1].EndsWith('97hta09mmv6hy!App')) 'zip selected and exact registered Store app opened'
    $script:storeFound = $false
    Invoke-HeliosSetup
    Assert-HeliosTest ($launches.Count -eq 3) 'no similarly named application launched'
    Show-HeliosRollback
    Assert-HeliosTest ($launches.Count -eq 5 -and $launches[4] -match 'ms-settings:themes') 'guided recovery opens settings'
    Assert-HeliosTest ([IO.File]::ReadAllText($settings) -eq $configuration -and [IO.File]::ReadAllText($a) -eq $copy) 'recovery does not overwrite'

    function New-TestProcess($Id,$Parent,$Name,$Started,$Session=2,$Cpu=0,$Ram=1MB) {
        [pscustomobject]@{ProcessId=$Id;ParentProcessId=$Parent;Name=$Name;CreationDate=$Started;SessionId=$Session;UserModeTime=$Cpu;KernelModeTime=0;WorkingSetSize=$Ram}
    }
    $rows = @(
        New-TestProcess 10 5 'Lively.exe' 4
        New-TestProcess 11 10 'Lively.Player.WebView2.exe' 5
        New-TestProcess 13 12 'msedgewebview2.exe' 7
        New-TestProcess 12 11 'msedgewebview2.exe' 6
        New-TestProcess 21 5 'msedgewebview2.exe' 5
        New-TestProcess 22 10 'msedgewebview2.exe' 1
        New-TestProcess 23 10 'Lively.exe' 6 9
        New-TestProcess 24 11 'msedgewebview2.exe' 6 9
    )
    $before = Select-LivelyProcess $rows 2
    Assert-HeliosTest ($before.Count -eq 4 -and $before.ContainsKey(13)) 'process tree, PID reuse, order, session'
    function Get-Process([int]$Id, [switch]$FileVersionInfo) {
        if (-not $FileVersionInfo -or $Id -eq 35) { throw 'No version information' }
        if ($Id -eq 30) { return [pscustomobject]@{FileDescription='Гелиос';OriginalFilename='Helios.exe'} }
        [pscustomobject]@{FileDescription='Other application';OriginalFilename='Helios.exe'}
    }
    $nativeRows = @(
        New-TestProcess 30 25 'Helios.exe' 4
        New-TestProcess 32 31 'msedgewebview2.exe' 6
        New-TestProcess 31 30 'msedgewebview2.exe' 5
        New-TestProcess 25 0 'Helios-Setup.exe' 2
        New-TestProcess 33 0 'Helios.exe' 2
        New-TestProcess 34 33 'msedgewebview2.exe' 5
        New-TestProcess 35 0 'Helios.exe' 3
        New-TestProcess 36 30 'msedgewebview2.exe' 2
        New-TestProcess 37 30 'msedgewebview2.exe' 8 9
        New-TestProcess 38 0 'HeliosPreview.exe' 4
    )
    $native = Select-LivelyProcess $nativeRows 2
    Assert-HeliosTest (($native.Keys | Sort-Object) -join ',' -eq '30,31,32') 'verified Helios host and its own WebView2 tree only'
    $mixed = Select-LivelyProcess ($nativeRows + $rows) 2
    Assert-HeliosTest ($mixed.Count -eq 7 -and $mixed.ContainsKey(13) -and $mixed.ContainsKey(32)) 'both players included once'
    $nativePoint = Get-LivelySample @{Time=0;Processes=$native} @{Time=2;Processes=$native} 16 $null
    $mixedPoint = Get-LivelySample @{Time=0;Processes=$mixed} @{Time=2;Processes=$mixed} 16 $null
    Assert-HeliosTest ($nativePoint.Players -eq 'Гелиос' -and $nativePoint.WorkingSetMiB -eq 3) 'native labels and memory exclude unrelated processes'
    Assert-HeliosTest ($mixedPoint.Players -eq 'Гелиос + Lively' -and $mixedPoint.WorkingSetMiB -eq 7) 'mixed totals and labels'
    $afterRows = @(
        New-TestProcess 10 5 'Lively.exe' 4 2 10000000 8MB
        New-TestProcess 11 10 'Lively.Player.WebView2.exe' 5 2 10000000 3MB
        New-TestProcess 12 11 'msedgewebview2.exe' 9 2 50000000 5MB
    )
    $after = Select-LivelyProcess $afterRows 2
    $record = Get-LivelySample @{Time=0;Processes=$before} @{Time=2;Processes=$after} 16 $null
    Assert-HeliosTest ($record.CpuPercent -eq 6.25 -and $record.WorkingSetMiB -eq 16 -and $record.ProcessesWithCpuDelta -eq 2) 'normalized CPU, memory, process replaced'
    Assert-HeliosTest ($null -eq $record.GpuBusiestEnginePercent) 'missing GPU preserved'
    $partial = @{Time=2;Processes=@{7=[pscustomobject]@{CreationDate=1;WorkingSetSize=$null}}}
    $unknown = Get-LivelySample @{Time=0;Processes=$before} $partial 16 $null
    Assert-HeliosTest ($null -eq $unknown.WorkingSetMiB -and $null -eq $unknown.CpuPercent) 'unavailable memory and CPU never reported as zero'
    $samples = @(
        [pscustomobject]@{Name='pid_10_luid_0x0000_0x10_phys_0_eng_0_engtype_3D';UtilizationPercentage=5}
        [pscustomobject]@{Name='pid_11_luid_0x0000_0x10_phys_0_eng_0_engtype_3D';UtilizationPercentage=8}
        [pscustomobject]@{Name='pid_12_luid_0x0000_0x10_phys_0_eng_1_engtype_Copy';UtilizationPercentage=9}
        [pscustomobject]@{Name='pid_12_luid_0x0000_0x11_phys_0_eng_0_engtype_3D';UtilizationPercentage=10}
        [pscustomobject]@{Name='pid_21_luid_0x0000_0x10_phys_0_eng_0_engtype_3D';UtilizationPercentage=50}
    )
    Assert-HeliosTest ((Get-LivelyGpuPercent $after $samples) -eq 13) 'busiest engine grouped by adapter and engine, no unrelated apps'
    Assert-HeliosTest ($null -eq (Get-LivelyGpuPercent @{} $samples)) 'unknown engine is not zero'
    $samples[0].UtilizationPercentage = 0
    Assert-HeliosTest ((Get-LivelyGpuPercent $after @($samples[0])) -eq 0) 'measured zero preserved'
    Assert-HeliosTest ((Format-LivelySummary @($record) 'GpuBusiestEnginePercent') -eq 'нет данных') 'missing data in summary'
    $script:memorySamples = @(
        [pscustomobject]@{Name='pid_10_luid_0x00000000_0x00001000_phys_0';DedicatedUsage=[uint64](6GB)}
        [pscustomobject]@{Name='pid_10_luid_0x00000000_0x00001100_phys_1';DedicatedUsage=512KB}
        [pscustomobject]@{Name='pid_11_luid_0x00000000_0x00001000_phys_0';DedicatedUsage=256MB}
        [pscustomobject]@{Name='pid_12_luid_0x00000000_0x00001000_phys_0';DedicatedUsage=$null}
        [pscustomobject]@{Name='pid_21_luid_0x00000000_0x00001000_phys_0';DedicatedUsage=8GB}
        [pscustomobject]@{Name='_Total';DedicatedUsage=16GB}
        [pscustomobject]@{Name='pid_10_luid_0x00000000_0x00001000_phys_0_eng_0_engtype_3D';DedicatedUsage=1GB}
        [pscustomobject]@{Name='pid_12_luid_0x00000000_0x00001000_phys_1';DedicatedUsage=-1}
    )
    Assert-HeliosTest ((Get-LivelyDedicatedGpuByteCount $after $memorySamples) -eq (6GB + 512KB + 256MB)) 'WDDM process bytes across selected PIDs and adapters over 4 GiB'
    Assert-HeliosTest ($null -eq (Get-LivelyDedicatedGpuByteCount @{} $memorySamples)) 'no matching memory counter remains unknown'
    Assert-HeliosTest ($null -eq (Get-LivelyDedicatedGpuByteCount $after $memorySamples[3..7])) 'invalid and missing memory values do not produce a zero'
    $zero = [pscustomobject]@{Name='pid_11_luid_0x00000000_0x00001000_phys_0';DedicatedUsage=0}
    Assert-HeliosTest ((Get-LivelyDedicatedGpuByteCount $after @($zero)) -eq 0) 'reported zero bytes retained'
    foreach ($rate in @(0,1,4294967295)) {
        $adapterText = Format-LivelyAdapter ([pscustomobject]@{Name='No output';CurrentRefreshRate=$rate;CurrentHorizontalResolution=0})
        Assert-HeliosTest ($adapterText -eq 'Видеоадаптер  No output') "refresh sentinel $rate and incomplete dimensions omitted"
    }
    # Exercise the entire collection and export path with no OS queries or delays.
    $script:useNative = $false
    $script:queryCounter = 0
    $script:memoryAvailable = $true
    $script:engineAvailable = $true
    $script:memoryProperties = ''
    function Start-Sleep([int]$Seconds) {}
    function Get-CimInstance($ClassName, $Property, $Query) {
        if ($Query) {
            if ($Query -notmatch 'SessionId=(\d+)$') { throw 'Query must select a single session.' }
            if ($Query -match 'CommandLine|ExecutablePath|SELECT\s+\*') { throw 'Unnecessary process data requested.' }
            $script:queryCounter++
            if ($script:useNative) {
                New-TestProcess 30 0 'Helios.exe' 4 ([int]$Matches[1]) 1 8MB
                New-TestProcess 10 30 'msedgewebview2.exe' 6 ([int]$Matches[1]) 1 32MB
                New-TestProcess 21 0 'msedgewebview2.exe' 6 ([int]$Matches[1]) 1 90MB
            }
            else { New-TestProcess 10 5 'Lively.exe' 4 ([int]$Matches[1]) 1 32MB }
            return
        }
        switch ($ClassName) {
            'Win32_ComputerSystem' { [pscustomobject]@{NumberOfLogicalProcessors=16;TotalPhysicalMemory=32GB} }
            'Win32_Processor' { [pscustomobject]@{Name='Fake CPU'} }
            'Win32_VideoController' {
                [pscustomobject]@{Name='Fake GPU';CurrentHorizontalResolution=2560;CurrentVerticalResolution=1440;CurrentRefreshRate=144;DriverVersion='32.0.1.2345'}
                [pscustomobject]@{Name='Inactive GPU'}
            }
            'Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine' {
                if (-not $script:engineAvailable) { throw 'No engine counter' }
                $script:samples[0]
            }
            'Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory' {
                $script:memoryProperties = $Property -join ','
                if (-not $script:memoryAvailable) { throw 'No memory counter' }
                $script:memorySamples
            }
            default { throw "Unexpected class $ClassName" }
        }
    }
    $report = (Invoke-LivelyMeasurement -Seconds 0 -Delay 0 -Mode 'Desktop') -join ' '
    $csv = @(Get-ChildItem -LiteralPath (Join-Path $temp 'HeliosWallpaper/Measurements') -Filter '*.csv' -File)
    Assert-HeliosTest ($script:queryCounter -eq 2 -and $csv.Count -eq 1) 'process baseline and single export'
    $point = Import-Csv -LiteralPath $csv[0].FullName -Delimiter ';'
    Assert-HeliosTest ($point.WorkingSetMiB -eq '32' -and $point.CpuPercent -eq '0' -and $point.GpuBusiestEnginePercent -eq '0') 'round-trip numeric CSV fields'
    Assert-HeliosTest ($report.Contains('Fake CPU') -and $report.Contains('Fake GPU') -and $report.Contains('выборок 1/1')) 'hardware and summary shown'
    Assert-HeliosTest ($report.Contains('2560 × 1440') -and $report.Contains('144 Гц') -and $report.Contains('32.0.1.2345') -and $report.Contains('Inactive GPU')) 'display and driver fields in console, partial adapters accepted'
    Assert-HeliosTest ([IO.File]::ReadAllText($csv[0].FullName) -notmatch 'Fake CPU|Fake GPU|32.0.1.2345|2560 × 1440') 'hardware identity and display metadata stay outside samples'
    Assert-HeliosTest ($memoryProperties -eq 'Name,DedicatedUsage') 'memory query selects only counter name and dedicated bytes'
    Assert-HeliosTest ([long]$point.GpuDedicatedProcessSumBytes -eq (6GB + 512KB)) 'CSV keeps exact current PID bytes'
    Assert-HeliosTest ($report.Contains(('{0:N2}' -f 6144.5)) -and $report.Contains('Общие ресурсы')) 'console converts bytes to MiB and warns about shared allocations'

    Assert-HeliosTest ($point.Players -eq 'Lively' -and $report.Contains('Lively')) 'Lively player still recognized'
    $script:useNative = $true
    $nativeReport = (Invoke-LivelyMeasurement -Seconds 0 -Delay 0 -Mode 'NativeTest') -join ' '
    $nativeFile = Get-ChildItem -LiteralPath (Join-Path $temp 'HeliosWallpaper/Measurements') -Filter 'NativeTest*.csv' -File
    $nativeCsv = Import-Csv -LiteralPath $nativeFile.FullName -Delimiter ';'
    Assert-HeliosTest ($nativeCsv.Players -eq 'Гелиос' -and $nativeReport.Contains('Гелиос') -and $nativeReport -notmatch 'Lively') 'native-only summary and CSV name'
    Assert-HeliosTest ($nativeCsv.WorkingSetMiB -eq '40' -and $nativeCsv.Processes -eq '2' -and [long]$nativeCsv.GpuDedicatedProcessSumBytes -eq (6GB+512KB)) 'native CPU tree and dedicated GPU bytes exclude unrelated WebView2'
    $script:useNative = $false

    $script:memoryAvailable = $false
    $noMemoryReport = (Invoke-LivelyMeasurement -Seconds 0 -Delay 0 -Mode 'Fullscreen' 3>$null) -join ' '
    $noMemoryFile = Get-ChildItem -LiteralPath (Join-Path $temp 'HeliosWallpaper/Measurements') -Filter 'Fullscreen*.csv' -File
    $noMemorySample = Import-Csv -LiteralPath $noMemoryFile.FullName -Delimiter ';'
    Assert-HeliosTest ($noMemorySample.GpuDedicatedProcessSumBytes -eq '' -and $noMemorySample.GpuBusiestEnginePercent -eq '0' -and $noMemorySample.WorkingSetMiB -eq '32') 'missing memory provider leaves blank field and other counters intact'
    Assert-HeliosTest ($noMemoryReport.Contains('нет данных')) 'unavailable memory identified in console'
    $script:memoryAvailable = $true
    $script:engineAvailable = $false
    $null = Invoke-LivelyMeasurement -Seconds 0 -Delay 0 -Mode 'Manual' 3>$null
    $noEngineFile = Get-ChildItem -LiteralPath (Join-Path $temp 'HeliosWallpaper/Measurements') -Filter 'Manual*.csv' -File
    $noEngineSample = Import-Csv -LiteralPath $noEngineFile.FullName -Delimiter ';'
    Assert-HeliosTest ($noEngineSample.GpuBusiestEnginePercent -eq '' -and [long]$noEngineSample.GpuDedicatedProcessSumBytes -eq (6GB + 512KB)) 'memory counters available independently of engine counters'
    Write-Output "PASS $count checks, parse and simulated Windows data, PowerShell $($PSVersionTable.PSVersion)"
}
finally {
    $env:WINDIR = $oldWin
    [IO.Directory]::Delete($temp, $true)
}
