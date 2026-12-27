# Сборка программ для Windows 11 x64

Эта папка нужна разработчику. На компьютере с готовыми обоями устанавливать Python, PowerShell 7 и средства сборки не требуется. Среда запуска — .NET Framework 4.8 или 4.8.1 и [Microsoft Edge WebView2 Evergreen Runtime](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution) для x64. Оба компонента обычно уже есть в Windows 11.

Скрипт `build.py` выполняет два отдельных этапа компиляции. Внешняя сборка проекта отвечает за создание локальной страницы обоев, страницы настроек и архива с их ресурсами. Для проверки этапов по отдельности откройте терминал в корне исходного проекта `Helios`. Нужны Python 3.11+ и [PowerShell 7.4+](https://learn.microsoft.com/powershell/scripting/install/installing-powershell), доступный по имени `pwsh` или через параметр `--pwsh`. Проверенные версии — Python 3.12.14, PowerShell 7.4.19 и поставляемый с ним Roslyn 4.9.0.0.

## 1. Приложение

```sh
python native/build/build.py host --out dist/host
```

Программа компилирует все файлы `native/*.cs`, кроме `Launcher.cs`, и использует `native/app.manifest` и `native/Helios.ico`. В пустой выходной папке появятся шесть файлов.

| Файл | Назначение |
|---|---|
| `Helios.exe` | Проигрыватель, Windows GUI x64 |
| `Microsoft.Web.WebView2.Core.dll` | Интерфейс WebView2 для .NET Framework |
| `Microsoft.Web.WebView2.WinForms.dll` | Компонент Windows Forms |
| `WebView2Loader.dll` | Загрузчик x64 |
| `WebView2-LICENSE.txt` | Неизменённая лицензия на SDK Microsoft |
| `WebView2-NOTICE.txt` | Уведомления о сторонних компонентах SDK |

Все шесть файлов передаются вместе. Для работы также нужны локальные страницы и ресурсы сцены из основной сборки.

## 2. Установщик

После подготовки архива с приложением и всеми ресурсами передайте его путь через `--payload`. Например, для архива `dist/payload.zip` команда выглядит так.

```sh
python native/build/build.py launcher --out dist/installer --payload dist/payload.zip
```

Выходной файл — `dist/installer/Helios-Setup.exe`. Установщик собирается отдельно из `native/Launcher.cs`, использует стандартные библиотеки .NET Framework и получает ZIP без изменения байтов в ресурсе `Helios.Payload`. Скрипт проверяет целостность ZIP перед компиляцией, формат Windows GUI PE32+ для x64, наличие метаданных .NET и побайтовое совпадение вложенного архива с исходным. Сам установщик при сборке не запускается.

Используется C# 7.3, режим Release и параметр Roslyn `Deterministic`. Для побайтового повторения нужны одинаковые исходные файлы, ресурсы, версия Roslyn и идентичный ZIP с тем же порядком файлов, сжатием и временными метками. Сценарий не подписывает приложения цифровой подписью. Проверяйте происхождение файлов и соблюдайте системную политику безопасности.

## Зависимости и кэш

При первой сборке Python загружает пакеты через [NuGet API](https://api.nuget.org/v3/index.json). Путь по умолчанию — `~/.cache/helios/nuget`. Можно указать `--cache`, либо задать переменные окружения `HELIOS_NUGET_CACHE` для кэша и `HELIOS_PWSH` для пути к исполняемому файлу PowerShell. Для автономной сборки заранее сохраните в указанной папке следующие два файла с именами в нижнем регистре. Контрольные суммы проверяются при каждой сборке.

| Пакет NuGet | SHA-256 |
|---|---|
| [microsoft.netframework.referenceassemblies.net48.1.0.3.nupkg](https://www.nuget.org/packages/Microsoft.NETFramework.ReferenceAssemblies.net48/1.0.3) | `8a7e348538e7eb91351696911689f49e3d4f63f8bab517432bbe159b8b1104a2` |
| [microsoft.web.webview2.1.0.4443.33.nupkg](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4443.33) | `a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b` |

Справочные сборки .NET Framework нужны только для компиляции. Из WebView2 SDK распространяются две управляемые библиотеки из `lib/net462`, загрузчик из `runtimes/win-x64/native` и сопроводительные тексты. Среда WebView2 Runtime в архив не входит. Тексты Microsoft скопированы из `LICENSE.txt` и `NOTICE.txt` без изменения содержания. Для запуска используйте загрузчик той же архитектуры, что и приложение. [Документация Microsoft о загрузке WebView2](https://learn.microsoft.com/dotnet/api/microsoft.web.webview2.core.corewebview2environment.setloaderdllfolderpath).
