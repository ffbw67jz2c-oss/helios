#requires -Version 5.1
# One local run. No elevated counters, monitoring service or network requests.
[CmdletBinding()]
param(
    [ValidateRange(4,600)][int]$Seconds = 30,
    [ValidateRange(0,60)][int]$Delay = 8,
    [ValidateSet('Desktop','Fullscreen','Manual')][string]$Mode = 'Manual'
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Helios.ps1')

function Test-HeliosPlayer([int]$ProcessId) {
    # Check only the candidate's version metadata. Ignore unrelated Helios.exe apps.
    try {
        $version = Get-Process -Id $ProcessId -FileVersionInfo -ErrorAction Stop
        return $version.FileDescription -eq 'Гелиос' -and $version.OriginalFilename -eq 'Helios.exe'
    }
    catch { return $false }
}

function Select-LivelyProcess([object[]]$Rows, [int]$SessionId) {
    $selected = @{}
    $other = @()
    foreach ($row in $Rows) {
        if ($row.SessionId -ne $SessionId) { continue }
        if ($row.Name -eq 'Helios.exe') {
            if (Test-HeliosPlayer $row.ProcessId) { $selected[[int]$row.ProcessId] = $row }
            continue
        }
        if ($row.Name -match '^Lively(?:\.UI(?:\.WinUI)?|\.Player\.[\w.]+)?\.exe$') {
            $selected[[int]$row.ProcessId] = $row
        }
        else { $other += $row }
    }
    # Include WebView2 only when descended from a matched player. Check PID reuse.
    do {
        $added = $false
        foreach ($row in $other) {
            $id = [int]$row.ProcessId
            if ($selected.ContainsKey($id)) { continue }
            $parent = $selected[[int]$row.ParentProcessId]
            if ($null -ne $parent -and $parent.CreationDate -le $row.CreationDate) {
                $selected[$id] = $row
                $added = $true
            }
        }
    } while ($added)
    return $selected
}

function Get-LivelyGpuPercent([hashtable]$Processes, [object[]]$Counters) {
    $engines = @{}
    foreach ($row in $Counters) {
        if ($row.Name -notmatch '^pid_(\d+)_(luid_.+?_phys_\d+_eng_\d+)(?:_engtype_.*)?$') { continue }
        if (-not $Processes.ContainsKey([int]$Matches[1]) -or $null -eq $row.UtilizationPercentage) { continue }
        # The same adapter's same physical engine can be shared by multiple processes.
        # Engine IDs, not user-facing labels, identify the engine.
        $engine = $Matches[2]
        $engines[$engine] += [double]$row.UtilizationPercentage
    }
    if ($engines.Count -eq 0) { return $null }
    $peak = ($engines.Values | Measure-Object -Maximum).Maximum
    return [Math]::Round([double]$peak, 2)
}

function Get-LivelyDedicatedGpuByteCount([hashtable]$Processes, [object[]]$Counters) {
    # Raw per-process WDDM counters can count a shared resource more than once.
    # Preserve the byte sum for matched rows only, not a whole-adapter VRAM total.
    $bytes = 0L
    $found = $false
    foreach ($row in $Counters) {
        if ($row.Name -notmatch '^pid_(\d+)_luid_[^_]+_[^_]+_phys_\d+(?:#\d+)?$') { continue }
        if (-not $Processes.ContainsKey([int]$Matches[1]) -or $null -eq $row.DedicatedUsage) { continue }
        $value = 0L
        if (-not [long]::TryParse([string]$row.DedicatedUsage, [ref]$value) -or $value -lt 0) { continue }
        $bytes += $value
        $found = $true
    }
    if ($found) { return $bytes }
    return $null
}

function Format-LivelyAdapter($Adapter) {
    $parts = @("Видеоадаптер  $($Adapter.Name)")
    if ($Adapter.CurrentHorizontalResolution -gt 0 -and $Adapter.CurrentVerticalResolution -gt 0) {
        $parts += "$($Adapter.CurrentHorizontalResolution) × $($Adapter.CurrentVerticalResolution)"
    }
    # Win32_VideoController also returns sentinel values for default and optimal rates.
    $rate = [long]$Adapter.CurrentRefreshRate
    if ($rate -gt 1 -and $rate -lt 4294967295) { $parts += "$rate Гц" }
    if ($Adapter.DriverVersion) { $parts += "драйвер $($Adapter.DriverVersion)" }
    return $parts -join '  ·  '
}

function Get-LivelySample($Previous, $Current, [int]$LogicalCount, $Gpu, $DedicatedBytes) {
    $elapsed = $Current.Time - $Previous.Time
    if ($elapsed -le 0 -or $LogicalCount -le 0) { throw 'Некорректный интервал измерения.' }
    $ticks = 0.0
    $working = 0.0
    $hasWorkingSet = $Current.Processes.Count -gt 0
    $measured = 0
    foreach ($id in $Current.Processes.Keys) {
        $now = $Current.Processes[$id]
        $old = $Previous.Processes[$id]
        if ($null -eq $now.WorkingSetSize) { $hasWorkingSet = $false }
        else { $working += [double]$now.WorkingSetSize }
        if ($null -eq $old -or $now.CreationDate -ne $old.CreationDate) { continue }
        if ($null -in @($now.KernelModeTime, $now.UserModeTime, $old.KernelModeTime, $old.UserModeTime)) { continue }
        $ticks += ([double]$now.KernelModeTime - [double]$old.KernelModeTime)
        $ticks += ([double]$now.UserModeTime - [double]$old.UserModeTime)
        $measured++
    }
    $cpu = $null
    if ($measured -gt 0) {
        # Win32_Process counts processor time in 100 ns units per logical processor.
        $cpu = [Math]::Round(100.0 * $ticks / (10000000.0 * $elapsed * $LogicalCount), 3)
    }
    $players = @()
    if ($Current.Processes.Values.Name -contains 'Helios.exe') { $players += 'Гелиос' }
    if ($Current.Processes.Values.Name -match '^Lively\.') { $players += 'Lively' }
    [pscustomobject][ordered]@{
        LocalTime = $Current.LocalTime
        Seconds = [Math]::Round([double]$elapsed, 3)
        Processes = $Current.Processes.Count
        ProcessesWithCpuDelta = $measured
        CpuPercent = $cpu
        GpuBusiestEnginePercent = $Gpu
        GpuDedicatedProcessSumBytes = $DedicatedBytes
        WorkingSetMiB = if ($hasWorkingSet) { [Math]::Round($working / 1MB, 1) } else { $null }
        Players = $players -join ' + '
    }
}

function Get-LivelyProcessSample([int]$SessionId, $Watch) {
    # Never query command lines or executable paths in the process inventory.
    $fields = 'ProcessId,ParentProcessId,SessionId,CreationDate,Name,UserModeTime,KernelModeTime,WorkingSetSize'
    $query = "SELECT $fields FROM Win32_Process WHERE SessionId=$SessionId"
    $processes = Select-LivelyProcess @(Get-CimInstance -Query $query) $SessionId
    if ($processes.Count -eq 0) { throw 'Не найдены запущенные обои. Сначала запустите «Гелиос» или Lively в этом сеансе.' }
    [pscustomobject]@{
        Time = $Watch.Elapsed.TotalSeconds
        LocalTime = [DateTimeOffset]::Now.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')
        Processes = $processes
    }
}

function Format-LivelySummary([object[]]$Samples, [string]$Field, [double]$Divisor = 1.0) {
    $valid = @($Samples | ForEach-Object { if ($null -ne $_.$Field) { $_.$Field / $Divisor } })
    if ($valid.Count -eq 0) { return 'нет данных' }
    $stat = $valid | Measure-Object -Average -Maximum
    return ('среднее {0:N2}   максимум {1:N2}   выборок {2}/{3}' -f $stat.Average,$stat.Maximum,$valid.Count,$Samples.Count)
}

function Invoke-LivelyMeasurement([int]$Seconds, [int]$Delay, [string]$Mode) {
    $sessionId = [Diagnostics.Process]::GetCurrentProcess().SessionId
    $hardware = Get-CimInstance -ClassName Win32_ComputerSystem -Property NumberOfLogicalProcessors,TotalPhysicalMemory
    $logical = [int]$hardware.NumberOfLogicalProcessors
    if ($logical -lt 1) { $logical = [Environment]::ProcessorCount }
    $cpus = (Get-CimInstance -ClassName Win32_Processor -Property Name).Name -join ', '
    Write-Output "Процессор  $cpus  ·  логических процессоров $logical"
    try {
        $adapters = @(Get-CimInstance -ClassName Win32_VideoController -Property Name,CurrentHorizontalResolution,CurrentVerticalResolution,CurrentRefreshRate,DriverVersion)
        foreach ($adapter in $adapters) { Format-LivelyAdapter $adapter }
    }
    catch { Write-Warning 'Windows не предоставила сведения об адаптере. Замер продолжается.' }
    Write-Output ('ОЗУ компьютера  {0:N1} ГиБ' -f ($hardware.TotalPhysicalMemory / 1GB))
    Write-Output "Начало через $Delay с. Оставьте видимым рабочий стол (Win+D) или откройте приложение на весь экран (F11 в браузере)."
    Write-Output "Замер длится около $Seconds с. Затем вернитесь к этому окну."
    if ($Delay) { Start-Sleep -Seconds $Delay }
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $previous = Get-LivelyProcessSample $sessionId $clock
    $gpuAvailable = $true
    $gpuMemoryAvailable = $true
    $samples = [Collections.Generic.List[object]]::new()
    do {
        Start-Sleep -Seconds 2
        $current = Get-LivelyProcessSample $sessionId $clock
        $gpu = $null
        if ($gpuAvailable) {
            try {
                $gpuRows = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Property Name,UtilizationPercentage)
                $gpu = Get-LivelyGpuPercent $current.Processes $gpuRows
            }
            catch {
                $gpuAvailable = $false
                Write-Warning 'Счётчики GPU недоступны. Используйте столбец «Графический процессор» в Диспетчере задач.'
            }
        }
        $dedicatedBytes = $null
        if ($gpuMemoryAvailable) {
            try {
                $memoryRows = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -Property Name,DedicatedUsage)
                $dedicatedBytes = Get-LivelyDedicatedGpuByteCount $current.Processes $memoryRows
            }
            catch {
                $gpuMemoryAvailable = $false
                Write-Warning 'Счётчики выделенной видеопамяти недоступны. Прочие замеры продолжаются.'
            }
        }
        $samples.Add((Get-LivelySample -Previous $previous -Current $current -LogicalCount $logical -Gpu $gpu -DedicatedBytes $dedicatedBytes))
        $previous = $current
    } while ($clock.Elapsed.TotalSeconds -lt $Seconds)
    $clock.Stop()
    $name = $Mode + '_' + (Get-HeliosFileName 'csv')
    $file = Join-Path (Get-HeliosDataFolder 'Measurements') $name
    $samples | Export-Csv -LiteralPath $file -Encoding UTF8 -NoTypeInformation -NoClobber -Delimiter ';'
    Write-Output ''
    $observed = ($samples.Players | Select-Object -Unique) -join ', '
    Write-Output "Проигрыватели и дочерние процессы  ·  $observed  ·  режим $Mode"
    Write-Output "ЦП, % по всем ядрам             $(Format-LivelySummary $samples 'CpuPercent')"
    Write-Output "GPU, % самого занятого блока   $(Format-LivelySummary $samples 'GpuBusiestEnginePercent')"
    Write-Output "Сумма рабочих наборов, МиБ     $(Format-LivelySummary $samples 'WorkingSetMiB')"
    Write-Output "Видеопамять по процессам, МиБ  $(Format-LivelySummary -Samples $samples -Field 'GpuDedicatedProcessSumBytes' -Divisor 1MB)"
    Write-Output 'Оценка по доступным счётчикам всех адаптеров. Общие ресурсы могут учитываться повторно.'
    Write-Output 'Для всей видеокарты откройте «Диспетчер задач → Производительность → Графический процессор».'
    Write-Output "Временной ряд  $file"
    Write-Output 'Пустое поле означает отсутствие данных. Для отдельного замера оставьте только один проигрыватель и закройте его окно настроек.'
}

if ($MyInvocation.InvocationName -eq '.') { return }
if ($env:OS -ne 'Windows_NT') { throw 'Для замера нужна Windows 11.' }
Invoke-LivelyMeasurement -Seconds $Seconds -Delay $Delay -Mode $Mode
