# AGENTS.md

Любой ИИ-агент, работающий в этом репозитории: **сначала прочитай `docs/AGENT-HANDOFF.md`**
(очередь задач, журнал сессий, правила, запросы к аналитике). После работы обнови его.

Кратко:
- Язык диалога с владельцем: русский. Интерфейс сайта: американский английский (GTA-сарказм; виджет `Ask Hub AI` поддерживает ответы на языке пользователя).
- Пушить **только в `main`**. Перед коммитом: `npm run typecheck && npm run test:unit && npm run build && npm run verify:dist`.
- Секреты (токены, `service_role`, `GEMINI_API_KEY`) в коммит не класть; данные не выдумывать.
- ИИ-поддержка и аналитика запросов: `HubAIWidget` (глобально в `Layout.tsx`, `RPHub.tsx`, `main-reset-password.tsx`) + `public/ai-widget.js` на всех статических страницах (`scripts/lib/seo.mjs`) с поддержкой поиска по интернету (`Web: Auto / Web: On / Hub Only`), `HubQueryAnalyticsPanel` (`agents.html#ai-analytics`), Edge Function `supabase/functions/ai-support/index.ts` (`--no-verify-jwt`, секрет `GEMINI_API_KEY`), таблица `public.ai_query_analytics`.

- LIVE-плашки баннера стримов на главной: Edge Function `supabase/functions/stream-status` (`--no-verify-jwt`; секреты `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `YOUTUBE_API_KEY` только в Supabase, не в файлах), клиент `src/lib/streamStatus.ts`. Правила, квоты, проверка: `docs/STREAM-STATUS.md`. Правишь функцию: задеплой её (репозиторий и продакшен должны совпадать).

Память проекта и Repowise: `docs/REPOWISE.md`. Решения (ADR): `docs/decisions/`.
