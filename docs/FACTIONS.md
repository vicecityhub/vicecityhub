# World → Factions (`factions.html`)

Страница про группировки GTA VI: кто они, история, где прячутся, что скрывают. Пункт «Factions» (бейдж NEW) в меню World рядом с Guides & Easter Eggs. Добавлена 2027-01-02 по просьбе владельца (2026-12-27): «страница в world с разными группировками из игры с их историей описанием и тайнами, для чёрного мотылька используй это фото, а для других скажи каких ещё нужны».

## Что на странице

- 12 записей: 8 уличных банд (`kind: gang`), 3 сюжетные команды (`crew`), 1 «остальные» (`other`). 34 тайны, 31 укрытие.
- Обзор по секциям (банды → команды → независимые); при поиске или на вкладке выбранного вида плоская сетка по релевантности. Вкладки All / Street Gangs / Story Crews / Independents со счётчиками.
- Поиск по названию, прозвищу, району, промыслу и тексту (`/` ставит курсор в поле), кнопка RANDOM DOSSIER.
- **Щит спойлеров** SHOW ALL / HIDE MAJOR (по умолчанию) / HIDE ALL, уровень в `localStorage` (`vch-factions-shield-v1`), без cookie. Открытая посетителем тайна остаётся открытой до конца визита (так задумано).
- Карточка → досье в окне (WHO THEY ARE, HISTORY, SECRETS, HIDEOUTS; фокус в окне, Esc, стрелки листают список, PREV/NEXT, COPY LINK, ссылка для поправки письмом).
- Адреса: `factions.html#<id>` открывает досье, `#gang`, `#crew`, `#other`, `#all` вкладки.
- У фракции без картинки рисуется неоновая эмблема (шестиугольник, ромб или пунктирный круг + монограмма). Картинка сейчас только у La Polilla Negra.
- Ни одной внешней ссылки на странице. Раздел «обратная связь» ведёт на `mailto`.

## Где что лежит

| Что | Файл |
|---|---|
| Корневая оболочка страницы (как `guides.html`) | `factions.html` |
| Вход React | `src/main-factions.tsx` (`mountPage`, `<Layout activePage="factions">`) |
| Страница | `src/pages/Factions.tsx` |
| Карточка, досье, эмблема | `src/components/factions/{FactionCard,FactionModal,FactionEmblem}.tsx` |
| Логика (поиск, вкладки, щит, хэш-адреса) | `src/lib/factions.ts` (хелперы `fmtDate`, `norm`, `queryTokens`, `getStore`, уровни щита общие с `src/lib/guides.ts`) |
| **Данные страницы** | `src/data/factions.json` `{ updated, entries }` |
| Схема и проверка данных | `scripts/lib/factions-schema.mjs`, `scripts/validate-factions.mjs` |
| **Источники и список нужных фото** | `docs/factions-provenance.json` (не деплоится) |
| Картинки | `public/factions/<id>.webp` |
| Тесты | `tests/factionsData.test.mjs`, `tests/factions.test.mjs`, `tests/factionsPage.test.mjs`, `tests/factionsAssistant.test.mjs` |

Регистрация страницы: `vite.config.ts` (input), `src/lib/nav.json` (группа World), `site.config.json` (`pages[]`, лента `factions`), `vite-plugins/agent-surface.ts` (ItemList + `about: VideoGame` + noscript-список), `scripts/gen-seo-pages.mjs` (строка на `/map/`), `src/components/layout/SitemapModal.tsx`, `src/components/Layout.tsx` (`activePage`), `scripts/verify-dist.mjs` (блок factions), `scripts/e2e-fonts.mjs`, `scripts/e2e-shell.mjs`, `tests/layout.test.mjs`, бот: `supabase/functions/ai-support/index.ts`.

## Правила контента (такие же, как у гайдов)

- Тексты только **своими словами**: собираем факты из нескольких изданий и пишем заново, чужие формулировки не копируем.
- **Ни одной внешней ссылки** на странице; схема запрещает `http(s)://`, HTML и длинное тире в текстах.
- Адреса источников лежат **только** в `docs/factions-provenance.json`. `npm run verify:dist` падает, если любой из них (17 адресов на 2027-01-02) попал в `dist/`.
- Ничего не выдумываем. Где источники молчат, так и написано (например, «никто не называет лидера»). Утверждение, которое держится на одном издании, звучит «one guide» или «one wiki». Догадка это тайна вида `theory`, начинается с «Unconfirmed» или «Rumor».
- `spoiler` про **сюжет**: тайна вида `story` никогда не `none`. Щит прячет `major` по умолчанию.
- Картинка не из игры обязана иметь подпись, что это не скриншот игры.
- Уверенность `high` ставим, только когда факты сошлись минимум у двух изданий, иначе `medium` (сейчас 10 high, 2 medium).

## Как добавить или поправить запись

1. Правь `src/data/factions.json` (порядок записей: сначала все `gang`, потом `crew`, потом `other`, одним блоком на вид) и запись с тем же `id` в `docs/factions-provenance.json` (1-12 разных адресов, имя совпадает).
2. `node scripts/validate-factions.mjs` (должно быть `OK`), затем обычный набор: `npm run typecheck; npm run test:unit; npm run build; npm run verify:dist`.
3. Сдвинь `updated` в обоих файлах на сегодня (тест требует, чтобы `updated` был не старше самой свежей даты `checked`).
4. Если добавил запись, впиши её имя в контекст бота: `supabase/functions/ai-support/index.ts` (`FACTION_NAME_RE` и строка `Pages:` в `hubContext`) и задеплой функцию.

## Как добавить картинку фракции

1. Один широкий кадр 16:9, не уже 1280 px, без интерфейса (HUD), лучше скриншот из игры. Файл `public/factions/<id>.webp` (id смотри в `docs/factions-provenance.json`, там же поле `photo.wanted`: какой именно кадр нужен).
2. В `src/data/factions.json` у записи заполни `image: { src: "factions/<id>.webp", width, height, alt, caption }` (ширина и высота должны совпасть с файлом: это проверяет `tests/factionsData.test.mjs`, там же охрана от файлов без записи). Если картинка не скриншот игры, подпись так и скажет.
3. В провенансе у записи замени `photo` на `{ "status": "supplied", "file": "factions/<id>.webp" }`.
4. Проверки те же, плюс `node scripts/e2e-fonts.mjs --quick --out <папка>`.

Сейчас картинка одна: `la-polilla-negra.webp` (1280×720, 72 КБ). Исходник прислал владелец (файл назван как сгенерированный ИИ), поэтому подпись нейтральная: «Concept image by Vice City Hub, not an in-game screenshot.» Ни один источник не помещает алтарь в укрытия Чёрного мотылька: если владелец захочет, подпись правится в JSON. Список кадров, которые ждут остальные 11 фракций, лежит в провенансе (`photo.wanted`) и в отчёте владельцу.

## Чат-бот

Бот (`ai-support`) **только направляет** на страницу: классификатор по названиям группировок (`factionTopicCluster`: Kingfishers, Kolt, M7, Final Chapter, San4San, PTT Youngin$, Guardia, Polilla/Black Moth, Heder, Bautista, Boobie Ike и т.п.) отдаёт `hubSection = factions.html`, в контексте хаба страница описана строкой `Pages:`. Если в вопросе есть RP, FiveM, сервер, мод, бот НЕ считает это страницей Factions (это фракции игроков RP Hub). **Поискового индекса досье у бота пока нет** (в отличие от гайдов: `data/guides-search.json`); сделать его можно так же, как для гайдов.

## Осознанно не включено

Группы, о которых есть только один источник (вики, собранные ИИ): банда Корделла Гранта, DWNPLY/Cash City, FAP, копы капитана Мендеса, Allied Crystal, High Rollerz, а также непроверяемые «доминиканский картель у особняка Веспуччи» и «бывшие военные в Balsero». Добавлять их, когда появится второе независимое издание. Связь картеля и банка Sinfrontera National Bank держится на одном источнике, на странице она помечена «Unconfirmed».

## Проверки, которые охраняют страницу

`npm run test:unit` (данные, логика, разметка страницы, бот), блок factions в `npm run verify:dist` (страница в sitemap, H1 и canonical, данные и провенанс валидны, noscript-список всех групп, JSON-LD, картинки в `dist/factions`, ни одного адреса источника в `dist/`), `scripts/e2e-shell.mjs` (переходы без перезагрузки, телефонная раскладка), `scripts/e2e-fonts.mjs` (ничего мельче 12 px, без боковой прокрутки).
