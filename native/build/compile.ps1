#requires -Version 7.4
# Pure compilation via the Roslyn assemblies shipped with PowerShell 7.
# All metadata references point at .NET Framework 4.8 or the WebView2 SDK.
using namespace Microsoft.CodeAnalysis
using namespace Microsoft.CodeAnalysis.CSharp
using namespace System.IO

param([Parameter(Mandatory=$true)][string]$Config)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$job = [File]::ReadAllText($Config) | ConvertFrom-Json
$parse = [CSharpParseOptions]::Default.WithLanguageVersion([LanguageVersion]::CSharp7_3)
$options = [CSharpCompilationOptions]::new([OutputKind]::WindowsApplication)
$options = $options.WithPlatform([Platform]::X64).WithOptimizationLevel([OptimizationLevel]::Release).WithDeterministic($true)
[SyntaxTree[]]$trees = foreach ($file in $job.sources) {
    [CSharpSyntaxTree]::ParseText([File]::ReadAllText($file), $parse, [Path]::GetFileName($file), [Text.Encoding]::UTF8)
}
[MetadataReference[]]$references = foreach ($file in $job.refs) {
    [MetadataReference]::CreateFromFile($file)
}
$name = [Path]::GetFileNameWithoutExtension($job.out)
$compiler = [CSharpCompilation]::Create($name, $trees, $references, $options)
Write-Output ("Roslyn " + [CSharpCompilation].Assembly.GetName().Version + " -> " + $name)
[ResourceDescription[]]$resources = @()
if ($job.payload) {
    $source = [Func[Stream]]{ [File]::OpenRead($job.payload) }
    $resources += [ResourceDescription]::new('Helios.Payload', $source, $true)
}
$manifest = $icon = $native = $target = $null
try {
    $manifest = [File]::OpenRead($job.manifest)
    $icon = [File]::OpenRead($job.icon)
    $native = $compiler.CreateDefaultWin32Resources($true, $false, $manifest, $icon)
    $target = [File]::Create($job.out)
    $result = $compiler.Emit($target, $null, $null, $native, $resources)
    foreach ($item in $result.Diagnostics) {
        if ($item.Severity -ge [DiagnosticSeverity]::Warning) { [Console]::Error.WriteLine($item.ToString()) }
    }
    if (!$result.Success) { throw 'C# compilation failed' }
}
finally {
    foreach ($file in @($target,$native,$icon,$manifest)) {
        if ($null -ne $file) { $file.Dispose() }
    }
}
