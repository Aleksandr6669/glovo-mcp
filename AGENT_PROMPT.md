# Готовый промпт для нейронки / Antigravity

Подходит **и для переноса на новое устройство**, **и для любого нового пользователя** (другой аккаунт, город или страна — всё определяется автоматически).

Скопируйте текст ниже и отправьте его нейросети в **новом чате**:

---

```text
Подключи и настрой Glovo MCP-сервер из репозитория:
https://github.com/Aleksandr6669/glovo-mcp

Что нужно знать и сделать:
1. Установка:
   - Если плагин/MCP-сервер Glovo ещё не установлен на этом устройстве, склонируй https://github.com/Aleksandr6669/glovo-mcp (как Antigravity Plugin в ~/.gemini/config/plugins/glovo-mcp или как MCP-сервер в ~/.gemini/config/mcp-servers/glovo + скилл skills/glovo-assistant/SKILL.md в ~/.gemini/config/skills/glovo-assistant/SKILL.md).
   - Убедись, что установлены python3, nodejs, npm, chromium (на macOS/Windows укажи CHROMIUM_PATH), и выполни `npm install --no-save playwright-core`.
   - Зарегистрируй MCP-сервер `glovo` (command: python3, args: [путь к server.py]).

2. Авторизация (универсально для любого пользователя, города и страны — полностью автоматически):
   - Для работы нужна ОДНА переменная окружения `$GLOVO_SESSION` (JSON с полями `refreshToken`, `deviceUrn`, `deliveryAddress`).
   - В `$GLOVO_SESSION` хранится ТОЛЬКО долгоживущий `refreshToken` (на ~100 лет). Короткий 20-минутный `accessToken` НИГДЕ вручную сохранять, переносить или запрашивать у пользователя НЕ нужно!
   - Если `$GLOVO_SESSION` уже есть в окружении — НЕ проси пользователя логиниться вручную в браузере и НЕ проси `accessToken`. Сервер (`server.py` + `glovo_browser.mjs`) при первом вызове САМ создаст `browser-profile/` и `tokens.json`, САМ получит свежий 20-минутный `accessToken`, САМ определит `customerId`, город, страну, координаты и язык из `/v3/me` и дальше будет САМ автоматически перевыпускать `accessToken` каждые 20 минут по требованию.
   - Если это новый пользователь (или `$GLOVO_SESSION` отсутствует / сессия сброшена на стороне Glovo) — спроси, с какого устройства пользователь сейчас (iPhone, Android или Windows/macOS), дай ему готовый скрипт и пошаговую инструкцию из `scripts/` и `README.md` репозитория `https://github.com/Aleksandr6669/glovo-mcp`, чтобы он ОДИН раз добавил свой `$GLOVO_SESSION` в Settings → Environment variables (`Key: GLOVO_SESSION`).
   - Никогда не коммить в Git файлы `tokens.json`, `session.json`, `env_export.json` и папку `browser-profile/`.

3. Правила работы с Glovo (активируй `skills/glovo-assistant/SKILL.md`):
   - Для просмотра профиля, заказов, корзин и изменения количества используй быстрые API-инструменты.
   - Для поиска товаров с фото, добавления в реальную синхронизируемую корзину и чекаута используй браузерные инструменты.
   - При неоднозначном запросе показывай варианты с фото, ценами и скидками (если пользователь не сказал «любой» / «всё равно»).
   - НИКОГДА не вызывай `glovo_checkout_confirm` без предварительного `glovo_checkout_preview`, полного расчёта суммы и явного подтверждения «Да».

Проверь текущую установку и наличие `$GLOVO_SESSION`: если он уже задан — сразу вызови `glovo_get_profile`, а если нет — проведи меня через одноразовую настройку `$GLOVO_SESSION`.
```
