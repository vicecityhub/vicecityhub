# Investigations: запуск агента из чата (без API-ключа и без счёта Anthropic)

Когда Ser просит обновить новости хаба (news refresh), сразу после новостей делается этот проход. Исследование делает сам Claude в чате (WebSearch/WebFetch), запись идёт через коннектор Supabase. Скрипт `scripts/investigations-agent.mjs` и workflow остаются для тех, у кого есть предоплаченный API; в этом режиме workflow только ручной.

## Порядок

1. **Контекст** (только чтение), `execute_sql` в проекте `lpglkglhjdqnktybksth`, результат в файл:
   ```sql
   select json_build_object(
     'cases', (select coalesce(json_agg(c order by c.updated_at), '[]') from investigations c where c.status in ('open','in_progress')),
     'items', (select coalesce(json_agg(json_build_object('id',id,'investigation_id',investigation_id,'title',title,'description',description,'verification_tag',verification_tag,'source_type',source_type,'source_url',source_url,'coords_x',coords_x,'coords_y',coords_y,'upvotes',upvotes_count,'disputes',disputes_count,'created_at',created_at)), '[]') from evidence_items),
     'links', (select coalesce(json_agg(json_build_object('investigation_id',investigation_id,'from_item_id',from_item_id,'to_item_id',to_item_id,'label',label)), '[]') from board_links)
   ) as d;
   ```
2. **Исследование**: не больше 5 дел за проход (самые давно обновлявшиеся), не больше 5 поисков на дело. Два метода: прослеживание лора (имена, даты, места, документы в игре, слова Rockstar) и визуально-структурная экспертиза (что именно показывают кадры/скриншоты и чего они доказать не могут). Перепроверить каждую улику с тегом THEORY и пользовательские улики за последние 48 часов: подтверждается, опровергается или не решается.
3. **План** (`plans.json`, массив по одному объекту на дело):
   ```json
   [{"slug": "...", "retrieved_urls": ["только адреса, реально вернувшиеся из поиска или открытые через WebFetch"],
     "verdict": "до 1500 знаков: где дело сейчас, итоги перепроверки THEORY, что открыто",
     "new_items": [{"title": "", "description": "", "item_type": "note|location|screenshot|blueprint", "verification_tag": "CONFIRMED IN-GAME|DEV WORD|THEORY", "source_url": "https://...", "map_coords": ""}],
     "new_links": [{"from": "<id существующей улики или индекс в new_items>", "to": "...", "label": "до 60 знаков"}]}]
   ```
   Теги: `CONFIRMED IN-GAME` (сообщают те, кто играл), `DEV WORD` (слова сотрудников Rockstar), `THEORY` (всё остальное; сомневаешься, значит THEORY). Не больше 3 новых улик и 6 нитей на дело. Ложные посылки в названии дела исправлять в verdict. Американский английский, сухо, без воды.
4. **Проверка и SQL**: `node --experimental-strip-types scripts/investigations-plan-to-sql.mjs context.json plans.json > apply.sql`. Отчёт со списком отброшенного (`dropped`) выводится в stderr. Скрипт сам отбрасывает улики без адреса из `retrieved_urls`, дубли, лишние нити и ставит карточки на свободные места доски.
5. **Запись**: выполнить `apply.sql` через `execute_sql`, группами по одному делу (длинный запрос режется по делам).
6. **Отчёт** в чат по формату проекта (таблица: Модуль / действие / эффект / статус), по каждому делу: сколько улик и нитей добавлено, что перепроверено, что отброшено.

## Жёсткие правила

- Адрес в `source_url` только из реально полученных страниц. Выдумывать или «восстанавливать по памяти» нельзя.
- Не трогать улики и комментарии игроков, только добавлять свои (`source_type = 'agent'`) и обновлять `agent_verdict`.
- Секреты не печатать и не писать в файлы.
