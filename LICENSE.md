# Использование и авторство

Сцену «Гелиос» можно установить на другой компьютер, хранить в резервной копии и изменять для своих задач. Исходный код обоев, вспомогательные программы, шейдеры, процедурные поля плазмы и звёзд созданы для этого проекта. При передаче комплекта сохраняйте прилагаемые уведомления об авторстве, ссылки и тексты лицензий сторонних материалов. Правообладатели отдельных ресурсов сохраняют свои права.

## Вычисления

[Astronomy Engine 2.1.19](https://github.com/cosinekitty/astronomy/tree/v2.1.19) © 2019–2023 Don Cross распространяется по лицензии MIT. Оригинальный текст лицензии сохранён в начале `app/vendor/astronomy.browser.min.js` в исходном проекте, в `vendor/astronomy.browser.min.js` в пакете Lively и внутри автономной HTML-страницы. Уведомление об авторских правах и условия MIT должны сопровождать копии библиотеки и её существенных частей.

Контрольные координаты получены через NASA/JPL Horizons. Ориентации проверены с использованием данных NASA/JPL NAIF и ERFA. Источники, версии, параметры и методика приведены в [описании расчёта](docs/astronomy.md). Эти данные служат для проверки визуализации. Модель не предназначена для навигации.

## Карты планет, обои и демонстрационные материалы

[Все авторы, названия работ, ссылки и условия](app/assets/maps/CREDITS.md) приведены рядом с [текстом CC BY 3.0](app/assets/maps/CC-BY-3.0.txt). В пакете для Lively эти два файла лежат в корне. В HTML-просмотре их содержимое хранится в блоке `credits`.

- Карты Меркурия, Венеры, Земли, Марса, Урана и Нептуна основаны на материалах NASA, NOAA и указанных в списке авторов. Соблюдайте [правила NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/) и [условия NOAA](https://sos.noaa.gov/copyright/).
- [Merged Cassini and Juno global map of Jupiter](https://www.planetary.org/space-images/merged-cassini-and-juno) — NASA / JPL-Caltech / SSI / Southwest Research Institute / Malin Space Science Systems / Italian Space Agency (ASI) / Italian National Institute for Astrophysics (INAF) / JIRAM / Björn Jónsson. Публикация The Planetary Society, Bruce Murray Space Image Library. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- [Saturn](https://github.com/CelestiaProject/CelestiaContent/blob/b361bb6d993a48a6e3cbe0284c71585d8de9e5f9/textures/hires/saturn.jpg) — NASA/JPL-Caltech/Björn Jónsson. Обработка и цветокоррекция © 2019 Askaniy Anpilogov. [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

Эти же сведения об источниках относятся к статичному фону, миниатюре, теме Windows, PNG и видео. В сцене карты спроецированы на объёмные тела. Применены фильтрация, цветовая обработка, освещение, тени и атмосферные эффекты. Отдельно построены кольца. При передаче кадров и видео отдельно приложите сведения об авторах карт и условиях использования.

Организации и авторы упомянуты для указания происхождения материалов. Их участие в разработке или одобрение обоев не подразумевается.

## Компоненты Windows

В установщике и переносимой версии находятся `Microsoft.Web.WebView2.Core.dll`, `Microsoft.Web.WebView2.WinForms.dll` и `WebView2Loader.dll` из [Microsoft.Web.WebView2 1.0.4443.33](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4443.33). Лицензия Microsoft и уведомления об авторстве поставляются рядом с этими файлами в `WebView2-LICENSE.txt` и `WebView2-NOTICE.txt`. Лицензии карт лежат в папке `site` проигрывателя. Среда WebView2 Evergreen Runtime устанавливается отдельно, если отсутствует в системе.

## Отдельно устанавливаемые программы

Windows, WebView2 и Lively Wallpaper предоставляются их разработчиками. Их установочные файлы в комплект не входят. Инструменты сборки, научной сверки и тестирования перечислены в [отчёте](docs/verification.md). Для использования готового пакета в Lively они не требуются.
