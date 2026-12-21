# Glovo MCP Server (API + Browser Dual Mode)

Универсальный MCP-сервер (Model Context Protocol) для **Glovo** с двойным режимом работы (**быстрый API + постоянный Chromium-браузер**), реальной синхронизируемой корзиной, автообновлением токена, поиском товаров с фотографиями и безопасным двухшаговым чекаутом.

Работает для **любого пользователя, города и страны** — `customerId`, город, координаты, язык и магазины определяются автоматически.

---

## Возможности

### Быстрый API-режим (< 1 сек, автообновление токена)
- `glovo_get_profile` — профиль аккаунта (`/v3/me`: имя, почта, телефон, способ оплаты, число заказов)
- `glovo_get_orders` / `glovo_get_order_details` — история заказов и подробности любого заказа
- `glovo_get_ongoing_orders` — текущие активные доставки
- `glovo_get_baskets` / `glovo_get_store_basket` — **реальные серверные корзины** Glovo (синхронизируются с приложением и сайтом!)
- `glovo_update_basket_product` — мгновенное изменение количества товара или удаление из корзины
- `glovo_clear_store_basket` — очистка корзины магазина
- `glovo_api_request` — произвольный авторизованный запрос к `api.glovoapp.com`

### Браузерный режим (постоянный Chromium-профиль)
- `glovo_find_store` — поиск магазинов по названию в городе пользователя
- `glovo_search_store_products` — поиск товаров внутри магазина с **фотографиями (`imageUrl`), ценами, скидками и описаниями**
- `glovo_add_to_basket` — добавление товара в реальную синхронизируемую корзину Glovo (без оплаты)
- `glovo_checkout_preview` — безопасный предпросмотр экрана оплаты (товары, адрес, сборы, карта, итоговая сумма **без списания**)
- `glovo_checkout_confirm` — подтверждение заказа и оплата сохранённой картой (**строго после `glovo_checkout_preview` и явного «Да» от пользователя**; при 3DS подтверждение приходит в приложение банка)
- `glovo_refresh_token` — автоматическое обновление `accessToken` через `POST /oauth/refresh`

### Встроенный скилл ассистента (`skills/glovo-assistant/SKILL.md`)
- Переспрашивает, если запрос неоднозначный («добавь хлеб» → показывает варианты с фото и ценами, кроме случаев «любой» / «всё равно»).
- Выводит каталоги с фотографиями, ценами, старыми ценами и скидками.
- Никогда не подтверждает оплату без предварительного предпросмотра и явного «Да».

---

## Быстрая установка (60 секунд)

### Вариант A: Как Antigravity Plugin (рекомендуется!)
Репозиторий уже оформлен как нативный плагин Antigravity (`plugin.json` + `mcp_config.json` + `rules/AGENTS.md` + `skills/glovo-assistant/SKILL.md`):

```bash
git clone https://github.com/Aleksandr6669/glovo-mcp.git ~/.gemini/config/plugins/glovo-mcp
cd ~/.gemini/config/plugins/glovo-mcp
npm install --no-save playwright-core
```
После этого плагин **glovo-mcp** появится в разделе **Plugins** в Antigravity и автоматически подключит MCP-сервер, скилл и правила!

### Вариант B: Вручную как отдельный MCP-сервер
Требуются `python3`, `nodejs`, `npm` и `chromium`:

```bash
git clone https://github.com/Aleksandr6669/glovo-mcp.git ~/.gemini/config/mcp-servers/glovo
cd ~/.gemini/config/mcp-servers/glovo
npm install --no-save playwright-core
```

Скопируйте скилл поведения (для Antigravity):
```bash
mkdir -p ~/.gemini/config/skills/glovo-assistant
cp skills/glovo-assistant/SKILL.md ~/.gemini/config/skills/glovo-assistant/SKILL.md
```

И добавьте сервер в `~/.gemini/config/mcp_config.json`:
```json
{
  "mcpServers": {
    "glovo": {
      "command": "python3",
      "args": ["/path/to/.gemini/config/mcp-servers/glovo/server.py"]
    }
  }
}
```

### 3. Авторизация (одна строка — делается один раз)
1. Войдите в свой аккаунт на **`https://glovoapp.com`** в браузере и выберите свой адрес доставки.
2. Откройте **F12 → Console (Консоль)** и выполните:
```js
copy(JSON.stringify({refreshToken:JSON.parse(localStorage.getItem("glovo_refresh_token")),deviceUrn:JSON.parse(localStorage.getItem("glv_device")||"{}").urn||"",deliveryAddress:(document.cookie.match(/glovo_delivery_address=([^;]+)/)||[])[1]||""}))
```
*(Если браузер заблокирует вставку, сначала введите `allow pasting` и нажмите Enter.)*

3. Добавьте скопированную строку (`Ctrl+V`) в **Environment variables** вашей среды (например, Antigravity Settings → Environment variables → `+ Add variable`):
   - **Name:** `GLOVO_SESSION`
   - **Value:** вставленный JSON

Готово! При первом вызове сервер сам поднимет постоянный профиль браузера из `$GLOVO_SESSION`, обновит рабочий `accessToken` и автоматически определит ваш `customerId`, город, координаты и язык.

---

## Опциональные переменные окружения
Все параметры определяются автоматически из `GLOVO_SESSION` и `/v3/me`, но при желании их можно переопределить:
- `GLOVO_SESSION` — компактный JSON со своей сессией (`refreshToken`, `deviceUrn`, `deliveryAddress`)
- `GLOVO_LANGUAGE` — язык интерфейса/API (например, `uk`, `ru`, `en`, `es`)
- `GLOVO_CITY_CODE` / `GLOVO_CITY_SLUG` / `GLOVO_COUNTRY_CODE` — город и страна
- `GLOVO_LAT` / `GLOVO_LNG` — координаты доставки
- `CHROMIUM_PATH` — путь к бинарнику Chromium (по умолчанию `/usr/bin/chromium`)

---

## Безопасность
- **Никогда не коммитьте** файлы `tokens.json`, `session.json`, `env_export.json` и папку `browser-profile/` (они уже добавлены в `.gitignore`).
- Оплата через `glovo_checkout_confirm` защищена обязательным флагом `user_explicitly_confirmed: true` и правилом скилла сначала показывать `glovo_checkout_preview`.
