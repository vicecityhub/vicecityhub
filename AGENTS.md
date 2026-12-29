# AGENTS.md

Любой ИИ-агент, работающий в этом репозитории: **сначала прочитай `docs/AGENT-HANDOFF.md`**
(очередь задач, журнал сессий, правила, запросы к аналитике). После работы обнови его.

Кратко:
- Язык диалога с владельцем: русский. Интерфейс сайта: американский английский (GTA-сарказм; виджет `Ask Hub AI` поддерживает ответы на языке пользователя).
- Пушить **только в `main`**. Перед коммитом: `npm run typecheck && npm run test:unit && npm run build && npm run verify:dist`.
- Секреты (токены, `service_role`, `GEMINI_API_KEY`) в коммит не класть; данные не выдумывать.
- **Шрифты (решение владельца 2026-12-12): крупная шкала, обязательна для любой новой страницы и компонента.** Минимум 12px везде, основной текст `text-sm` (16px); размеры только токенами `text-micro | mini | xs | sm | base | lg | xl` из `tailwind.config.js`, без `text-[Npx]` и `font-size` мельче 12px. Не уменьшать шрифт «чтобы влезло» (сокращай текст, переноси, `truncate`). Охраняет `tests/typography.test.mjs`; шкала и правила: `docs/TYPOGRAPHY.md`.
- ИИ-поддержка и аналитика запросов: `HubAIWidget` (глобально в `Layout.tsx`, `RPHub.tsx`, `main-reset-password.tsx`) + `public/ai-widget.js` на всех статических страницах (`scripts/lib/seo.mjs`) с поддержкой поиска по интернету (`Web: Auto / Web: On / Hub Only`), `HubQueryAnalyticsPanel` (`agents.html#ai-analytics`), Edge Function `supabase/functions/ai-support/index.ts` (`--no-verify-jwt`, секрет `GEMINI_API_KEY`), таблица `public.ai_query_analytics`.

- LIVE-плашки баннера стримов на главной: Edge Function `supabase/functions/stream-status` (`--no-verify-jwt`; секреты `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `YOUTUBE_API_KEY` только в Supabase, не в файлах), клиент `src/lib/streamStatus.ts`. Правила, квоты, проверка: `docs/STREAM-STATUS.md`. Правишь функцию: задеплой её (репозиторий и продакшен должны совпадать).
- **Удалённые разделы (решение владельца 2026-12-23): «GTA 6 Date», «Is It Out Yet?», Dynasty 8 (`realestate.html`) и Highlights.** Не возвращать и не делать похожих без прямой просьбы владельца (причины и что сделано с базой: `docs/decisions/ADR-0007-remove-date-dynasty8-highlights.md`). Стерегут `tests/removedSections.test.mjs` и `scripts/verify-dist.mjs`.
- **Главная, Community Media (решение владельца 2026-12-28): вкладки «Trailers» нет.** Порядок вкладок: Streamers, Fan Videos, Podcasts; первой открывается Streamers. Не возвращать без прямой просьбы владельца; стережёт `tests/homeLogic.test.mjs`. Строки `media_cards` с `type='trailer'` удалены (откат: `supabase/27_media_cards_remove_trailers.sql`).

Память проекта и Repowise: `docs/REPOWISE.md`. Решения (ADR): `docs/decisions/`.
