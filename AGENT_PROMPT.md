# Готовый промпт для нейронки / Antigravity

Скопируйте текст ниже и отправьте его нейросети в **любом новом чате или на новом устройстве** — она сама развернёт Glovo MCP-сервер из GitHub, подключит вашу переменную `$GLOVO_SESSION` и будет знать все правила работы.

---

```text
Подключи и настрой мой Glovo MCP-сервер из репозитория:
https://github.com/Aleksandr6669/glovo-mcp

Что нужно знать и сделать:
1. Если плагин/MCP-сервер Glovo ещё не установлен на этом устройстве:
   - Склонируй https://github.com/Aleksandr6669/glovo-mcp (как Antigravity Plugin в ~/.gemini/config/plugins/glovo-mcp или как MCP-сервер в ~/.gemini/config/mcp-servers/glovo + скилл skills/glovo-assistant/SKILL.md в ~/.gemini/config/skills/glovo-assistant/SKILL.md).
   - Убедись, что установлены python3, nodejs, npm, chromium (на macOS/Windows укажи CHROMIUM_PATH), и выполни `npm install --no-save playwright-core`.
   - Зарегистрируй MCP-сервер `glovo` (command: python3, args: [путь к server.py]).

2. Как работает авторизация (полностью автоматически, без ручного обновления токенов):
   - Единственное, что нужно от пользователя — переменная окружения `$GLOVO_SESSION` в Environment variables Antigravity (JSON с полями `refreshToken`, `deviceUrn`, `deliveryAddress`).
   - В `$GLOVO_SESSION` хранится ТОЛЬКО долгоживущий `refreshToken` (на 100 лет). Короткий 20-минутный `accessToken` НИГДЕ вручную сохранять, переносить или запрашивать у пользователя НЕ нужно!
   - Если `$GLOVO_SESSION` уже есть в окружении — НЕ проси пользователя логиниться вручную в браузере и НЕ проси `accessToken`. Сервер (`server.py` + `glovo_browser.mjs`) при первом же вызове САМ создаст `browser-profile/` и `tokens.json`, САМ получит свежий 20-минутный `accessToken`, САМ определит `customerId`/город/координаты и дальше будет САМ автоматически перевыпускать `accessToken` каждые 20 минут по требованию.
   - ТОЛЬКО если `$GLOVO_SESSION` отсутствует или сессия сброшена на стороне Glovo — возьми готовый скрипт из папки `scripts/` и инструкции из `README.md` репозитория `https://github.com/Aleksandr6669/glovo-mcp` (для iPhone Shortcuts, Android или Windows/macOS) и помоги мне один раз получить `GLOVO_SESSION`.
   - Никогда не коммить в Git файлы `tokens.json`, `session.json`, `env_export.json` и папку `browser-profile/`.

3. Правила работы с Glovo (активируй `skills/glovo-assistant/SKILL.md`):
   - Для просмотра профиля, заказов, корзин и изменения количества используй быстрые API-инструменты.
   - Для поиска товаров с фото, добавления в реальную синхронизируемую корзину и чекаута используй браузерные инструменты.
   - При неоднозначном запросе показывай варианты с фото, ценами и скидками (если я не сказал «любой» / «всё равно»).
   - НИКОГДА не вызывай `glovo_checkout_confirm` без предварительного `glovo_checkout_preview`, полного расчёта суммы и моего явного подтверждения «Да».

Проверь текущую установку, доступность `$GLOVO_SESSION` и вызови `glovo_get_profile`, чтобы подтвердить, что всё работает.
```
