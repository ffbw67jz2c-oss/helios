# Building the Windows 11 x64 binaries

This directory contains developer tools. Running a prebuilt wallpaper requires only .NET Framework 4.8 or 4.8.1 and the x64 [Microsoft Edge WebView2 Evergreen Runtime](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution). Both are usually present on Windows 11. Users of the prebuilt app can skip Python, PowerShell 7, and the build tools.

`build.py` compiles the player and installer in separate stages. The top-level build prepares the local wallpaper and settings pages and packages them with their assets. To run the compilation stages individually, open a terminal in the `Helios` source root.

You need Python 3.11+ and [PowerShell 7.4+](https://learn.microsoft.com/powershell/scripting/install/installing-powershell). Make `pwsh` available on your path or pass its location with `--pwsh`. The tested toolchain used Python 3.12.14, PowerShell 7.4.19, and its bundled Roslyn 4.9.0.0.

## 1. Player

```sh
python native/build/build.py host --out dist/host
```

The build compiles all `native/*.cs` files except `Launcher.cs` and uses `native/app.manifest` and `native/Helios.ico`. Starting with an empty output directory gives you six files.

| File | Purpose |
|---|---|
| `Helios.exe` | Wallpaper player, Windows x64 GUI application |
| `Microsoft.Web.WebView2.Core.dll` | WebView2 interface for .NET Framework |
| `Microsoft.Web.WebView2.WinForms.dll` | Windows Forms control |
| `WebView2Loader.dll` | x64 loader |
| `WebView2-LICENSE.txt` | Original Microsoft SDK license |
| `WebView2-NOTICE.txt` | Notices for third-party SDK components |

Distribute these six files together. The player also needs the local pages and scene assets produced by the top-level build.

## 2. Installer

Package the player with all its resources in a ZIP and pass its path with `--payload`. This example uses `dist/payload.zip`.

```sh
python native/build/build.py launcher --out dist/installer --payload dist/payload.zip
```

The output is `dist/installer/Helios-Setup.exe`. This stage compiles `native/Launcher.cs` separately against the standard .NET Framework libraries. It embeds the original ZIP bytes as the `Helios.Payload` resource. The build checks ZIP integrity before compilation. It then verifies the Windows x64 PE32+ GUI format, the presence of .NET metadata, and a byte-for-byte match between the embedded ZIP and the input. The build never runs the installer.

The compiler uses C# 7.3, Release optimization, and the Roslyn `Deterministic` option. Reproducing the binaries byte for byte requires identical source files and resources, the same Roslyn version, and an identical ZIP, including file order, compression, and timestamps. The build produces unsigned executables. Verify their provenance and follow your system’s security policy.

## Dependencies and cache

On the first build, Python downloads the packages through the [NuGet API](https://api.nuget.org/v3/index.json). The default cache is `~/.cache/helios/nuget`. Use `--cache` or set `HELIOS_NUGET_CACHE` to change the cache directory. Set `HELIOS_PWSH` to specify the PowerShell executable.

For an offline build, place both of the following files in the cache ahead of time. Keep their filenames lowercase. The build checks the SHA-256 digest of each package every time it uses it.

| NuGet package | SHA-256 |
|---|---|
| [microsoft.netframework.referenceassemblies.net48.1.0.3.nupkg](https://www.nuget.org/packages/Microsoft.NETFramework.ReferenceAssemblies.net48/1.0.3) | `8a7e348538e7eb91351696911689f49e3d4f63f8bab517432bbe159b8b1104a2` |
| [microsoft.web.webview2.1.0.4443.33.nupkg](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4443.33) | `a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b` |

The .NET Framework reference assemblies are compile-time dependencies only. The distribution includes the two managed libraries from `lib/net462` in the WebView2 SDK, the loader from `runtimes/win-x64/native`, and the accompanying license and notices. Install the WebView2 Runtime separately if needed. The build copies Microsoft’s `LICENSE.txt` and `NOTICE.txt` verbatim. The loader architecture must match the application architecture. See [Microsoft’s WebView2 loader documentation](https://learn.microsoft.com/dotnet/api/microsoft.web.webview2.core.corewebview2environment.setloaderdllfolderpath).
