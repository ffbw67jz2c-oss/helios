# Сборка и проверка Гелиоса

Для полного выпуска с приложением Windows x64 запустите `python tools/build.py --desktop`. Нужны Python 3.11+, PowerShell 7.4+ и два пакета NuGet. При первом запуске сборщик загружает их и проверяет SHA-256. [Версии, кэш и автономная сборка](../native/build/README.md). Помимо версии Lively получатся `Helios-Setup.exe`, `Helios-Install.zip`, `Helios-Portable-x64.zip` и полный комплект с исходным кодом `Helios-Windows.zip`. Собственные бинарные файлы проекта без цифровой подписи.

Для упаковки веб-версии отдельно нужна только стандартная библиотека Python 3.11 или новее. Все команды запускаются из корня проекта.

```powershell
py -3.12 tools/build.py
```

В Linux вместо `py -3.12` используйте `python3`. Команда генерирует `app/resources.js` с исходными изображениями в формате data URI и `app/settings.js` с параметрами Lively, затем создаёт в папке `dist` готовый пакет, автономную страницу, статичную тему, исходный и переносимый архивы. Команда `python tools/build.py --player-only` пропускает внешние архивы. При сборке файлы с теми же именами заменяются. Изображения и библиотека уже включены, загрузки не нужны.

Во время разработки после `python tools/pack_resources.py` откройте `app/index.html?preview` через локальный тестовый сервер или собранный HTML двойным щелчком. При изменении изображений или `LivelyProperties.json` обновите встроенные данные этой же командой. Для нового импорта в Lively соберите ZIP заново. Исходный архив не содержит дублирующий файл `resources.js`.

## Проверки

Команда `python tools/desktop.py dist/SolarSystem-Lively.zip view-test --site-only` создаёт локальные страницы проигрывателя. Для проверки обмена сообщениями выполните `python tests/native_bridge.py view-test/site --report docs/native-checks.json` с Playwright и Chromium. Логику выбора окна и паузы проверяет `pwsh -NoProfile -File native/tests/Layer.Tests.ps1`. Эти тесты используют имитацию системных служб. Подключение к Проводнику проверяется отдельно на Windows 11.

Откройте в браузере `dist/Helios-Report.html`. Страница использует тот же вычислительный модуль, что и обои. Можно выбрать один из 18 моментов, увидеть расположение восьми планет и сравнить исходные координаты с данными NASA/JPL Horizons. При выборе планеты в таблице выделяется её орбита.

После сборки команда `python tests/release_check.py dist` проверяет контрольные суммы, состав вложенных архивов, пути, ссылки и побайтовое совпадение встроенных ресурсов. Нужна только стандартная библиотека Python.

Node.js 20 или новее выполняет тесты без сторонних пакетов. В Windows PowerShell используйте полные имена файлов.

```powershell
node --test tests/astro.test.cjs tests/geometry-qa.test.cjs tests/maps.test.cjs tests/calendar.test.cjs
powershell.exe -NoProfile -File tests/windows.ps1
```

Вторая команда работает с тестовыми данными, без установки обоев или снимка экрана. Если локальная политика не разрешает выполнение скриптов, оставьте её без изменений. На Linux этот тест выполняется через `pwsh`.

Дополнительные браузерные проверки требуют Playwright с Chromium. Для сверки карт по пикселям нужна Pillow. Для замеров в Linux нужна psutil. При первом развёртывании этих средств разработки потребуется интернет. Тестовые моменты вводятся внутри страницы. Часовой пояс и часы ОС не изменяются.

```sh
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/browser_check.py --package dist/SolarSystem-Lively.zip --preview dist/Helios-Preview.html
python tests/guide_check.py dist
python tools/maps_verify.py --pixels
```

Путь к установленному Chromium можно передать в переменной окружения `CHROMIUM`. Вместо отдельного сервера Playwright подаёт локальные файлы по тестовому адресу и блокирует посторонние запросы. Для замера на Linux выполните `python tests/profile.py --package dist/SolarSystem-Lively.zip`. Скрипт `python tests/cab_check.py dist/Helios.deskthemepack dist/fallback.jpg` требует системной библиотеки libarchive. В Windows используйте средства из папки `windows`.

`tools/capture.py --out samples` сохраняет кадры и обновляет `still/fallback.jpg` и миниатюру по текущему UTC. Для демонстрации панели запустите `python tools/gear_demo.py dist shots`. Запуск `python tools/showcase.py --frames shots --target demo.mp4 --width 1920` требует FFmpeg с libx264 и около 1 ГБ свободного места для кадров. Запись показывает тестовые даты. В состав проигрывателя эти скрипты не входят.

## GitHub Actions

В [шаблоне CI](ci.yml) собраны команды для Ubuntu 24.04. Для автопроверки активируйте GitHub Actions в своём репозитории и скопируйте файл в `.github/workflows/ci.yml`. Проверки выполняются при обновлении `main` и в запросах на слияние. Задача получает только чтение исходников, собирает веб-версию и запускает тесты архивов, Node.js и PowerShell. Сборка на Ubuntu не проверяет поведение Проводника Windows.
