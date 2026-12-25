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

### 3. Авторизация (`GLOVO_SESSION`) — делается один раз

> **Полностью автоматическая работа с токенами (Zero Manual Refresh):**
> - **`refreshToken`** — долгоживущий токен (Glovo выдаёт его на ~100 лет). Именно он (вместе с `deviceUrn` и `deliveryAddress`) сохраняется **один раз** в переменную **`GLOVO_SESSION`**.
> - **`accessToken`** — короткоживущий токен (живёт ровно **20 минут**). Его **не нужно нигде сохранять вручную** (ни в `GLOVO_SESSION`, ни в `mcp_config.json`, ни на GitHub) и **не нужно переносить** на другое железо.
> - **Всё происходит само:** при первом запуске на любом устройстве сервер сам читает `$GLOVO_SESSION`, сам создаёт локальный профиль `browser-profile/` и кэш `tokens.json`, сам получает рабочий 20-минутный `accessToken` и дальше сам автоматически перевыпускает его каждые 20 минут при любом запросе. Просить пользователя логиниться заново или обновлять 20-минутный токен не нужно.

Ниже — как получить готовую строку `GLOVO_SESSION` на **iPhone**, **Android** или **Windows / macOS**.

---

#### Вариант 1: iPhone / iPad (iOS через приложение «Команды» / Apple Shortcuts)

1. **Один раз включите запуск JavaScript в Safari:**
   - Откройте **Настройки** → **Приложения** → **Команды** → **Дополнительно** → включите **«Разрешить запуск скриптов»** (*Allow Running Scripts*).
2. **Создайте Команду (Shortcut):**
   - Откройте приложение **«Команды»** → нажмите **`+`** (новая команда), назовите, например, **«Glovo Session»**.
   - Нажмите на **`(i)`** внизу → включите **«Показать на листе „Поделиться“»** (*Show in Share Sheet*).
   - Вверху команды нажмите на **«Любой»** (*Receive Any input*) → оставьте галочку только на **«Веб-страницы Safari»** (*Safari web pages*).
   - Добавьте 3 действия по порядку:
     1. **«Выполнить JavaScript на веб-странице»** (*Run JavaScript on Safari Web Page*) — вставьте скрипт ниже.
     2. **«Скопировать в буфер обмена»** (*Copy to Clipboard*) — передайте результат предыдущего шага.
     3. **«Показать результат»** (*Show Result*) — чтобы увидеть, что строка скопирована.
3. **Запустите команду на сайте Glovo:**
   - Откройте **`https://glovoapp.com`** в **Safari**, войдите в аккаунт и выберите адрес доставки.
   - Нажмите кнопку **«Поделиться»** (квадрат со стрелкой вверх) → выберите команду **«Glovo Session»**.
   - Готовая JSON-строка сразу скопируется в буфер обмена!

**Скрипт А — сразу готовый `GLOVO_SESSION` (рекомендуется, без 20-минутного токена):**
*(также лежит в [`scripts/extract_ios_shortcut_session.js`](scripts/extract_ios_shortcut_session.js))*
```js
(() => {
  try {
    const rawRefresh = localStorage.getItem("glovo_refresh_token");
    if (!rawRefresh) {
      completion("ERROR: glovo_refresh_token not found. Войдите в аккаунт на glovoapp.com в Safari.");
      return;
    }
    let refreshToken = rawRefresh;
    try { refreshToken = JSON.parse(rawRefresh); } catch {}
    let deviceUrn = "";
    try { deviceUrn = JSON.parse(localStorage.getItem("glv_device") || "{}").urn || ""; } catch {}
    const m = document.cookie.match(/(?:^|;\s*)glovo_delivery_address=([^;]+)/);
    const deliveryAddress = m ? m[1] : "";
    completion(JSON.stringify({ refreshToken, deviceUrn, deliveryAddress }));
  } catch (e) {
    completion("ERROR: " + (e && e.message ? e.message : String(e)));
  }
})();
```

**Скрипт Б — полный сбор всех токенов, storage и cookie (диагностический / для `session.json`):**
*(также лежит в [`scripts/extract_ios_shortcut_full_dump.js`](scripts/extract_ios_shortcut_full_dump.js))*
```js
const found = {};
const re = /token|auth|glovo|session|device|urn|perseus/i;
const valRe = /eyJ[A-Za-z0-9_-]+\.|glv:device:/;
const check = (name, store) => {
  try {
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      const v = store.getItem(k);
      if (re.test(k) || valRe.test(v || "")) found[name + ":" + k] = v;
    }
  } catch (e) {}
};
check("ls", localStorage);
check("ss", sessionStorage);
if (document.cookie) {
  for (const part of document.cookie.split("; ")) {
    if (re.test(part) || valRe.test(part)) {
      const [k, ...rest] = part.split("=");
      found["cookie:" + k] = rest.join("=");
    }
  }
}
completion(Object.keys(found).length ? JSON.stringify(found, null, 2) : "NOT_FOUND");
```

---

#### Вариант 2: Android (Chrome / Kiwi Browser / Lemur / Firefox)

**Способ 1 — через закладку (Bookmarklet) в обычном Chrome на Android (без ПК и без доп. приложений):**
1. В Chrome на Android откройте любую страницу, добавьте её в закладки (**⋮ → звёздочка**), затем нажмите **«Изменить»** (*Edit*).
2. В поле **Название** напишите: `GlovoSession`
3. В поле **URL** вставьте целиком эту строку и сохраните:
```js
javascript:(()=>{try{const r=localStorage.getItem("glovo_refresh_token");if(!r){alert("Сначала войдите на glovoapp.com");return;}let rt=r;try{rt=JSON.parse(r)}catch{}let u="";try{u=JSON.parse(localStorage.getItem("glv_device")||"{}").urn||""}catch{}const m=document.cookie.match(/(?:^|;\s*)glovo_delivery_address=([^;]+)/);const out=JSON.stringify({refreshToken:rt,deviceUrn:u,deliveryAddress:m?m[1]:""});if(navigator.clipboard)navigator.clipboard.writeText(out).catch(()=>{});prompt("Скопируйте GLOVO_SESSION:",out);}catch(e){alert("Error: "+e.message)}})();
```
4. Откройте **`https://glovoapp.com`** в Chrome, войдите в аккаунт и выберите адрес доставки.
5. Нажмите на адресную строку сверху, начните вводить `GlovoSession` и **нажмите на появившуюся закладку со звёздочкой** (не на поиск!).
6. Появится окно с готовой JSON-строкой (и она же скопируется в буфер) — выделите всё и скопируйте.

**Способ 2 — через браузер с DevTools (Kiwi Browser / Lemur Browser):**
1. Войдите на **`https://glovoapp.com`** и выберите адрес доставки.
2. Откройте меню **⋮ → Developer tools → Console** и выполните скрипт из раздела **Windows / macOS** ниже.

---

#### Вариант 3: Windows / macOS / Linux (ПК-браузеры: Chrome, Edge, Brave, Firefox, Safari)

1. Откройте **`https://glovoapp.com`**, войдите в свой аккаунт и выберите адрес доставки.
2. Откройте консоль разработчика (**Console**):
   - **Windows / Linux (Chrome, Edge, Brave, Firefox):** нажмите **`F12`** или **`Ctrl + Shift + J`** (в Firefox — `Ctrl + Shift + K`).
   - **macOS (Chrome, Edge, Brave):** нажмите **`Cmd + Option + J`**.
   - **macOS (Safari):** один раз включите **Safari → Настройки → Дополнения → «Показывать функции для веб-разработчиков»**, затем нажмите **`Cmd + Option + C`**.
3. Вставьте скрипт ниже и нажмите **Enter** *(если Chrome/Firefox заблокирует вставку — сначала введите `allow pasting` и нажмите Enter)*:
*(полная версия с fallback — в [`scripts/extract_desktop_console.js`](scripts/extract_desktop_console.js))*
```js
(() => {
  const raw = localStorage.getItem("glovo_refresh_token");
  if (!raw) return console.error("Сначала войдите на glovoapp.com");
  let refreshToken = raw; try { refreshToken = JSON.parse(raw); } catch {}
  let deviceUrn = ""; try { deviceUrn = JSON.parse(localStorage.getItem("glv_device") || "{}").urn || ""; } catch {}
  const m = document.cookie.match(/(?:^|;\s*)glovo_delivery_address=([^;]+)/);
  const out = JSON.stringify({ refreshToken, deviceUrn, deliveryAddress: m ? m[1] : "" });
  if (typeof copy === "function") { copy(out); console.log("GLOVO_SESSION скопирован в буфер!"); }
  else { prompt("Скопируйте GLOVO_SESSION:", out); }
  console.log(out);
})();
```

---

#### Куда вставить полученную строку (Antigravity Settings)

1. Откройте **Antigravity → Settings → Environment variables → `+ Add variable`** (или **Replace**, если переменная уже есть).
2. Заполните 3 поля:
   - **Name:** `Glovo Session JSON`
   - **Key:** `GLOVO_SESSION` *(без знака `$`)*
   - **Value:** вставьте всю JSON-строку целиком — вместе со всеми `{ ... }` и кавычками `"`.
3. Нажмите **Save Variable**.

Готово! При первом вызове сервер сам поднимет постоянный профиль браузера из `$GLOVO_SESSION`, автоматически получит свежий 20-минутный `accessToken` и определит `customerId`, город, координаты и язык.

---

## Готовый промпт для нейронки / Antigravity

Если вы перешли на новое устройство или открыли чистый чат и хотите, чтобы нейросеть сама развернула и поняла всю эту схему с GitHub — просто отправьте ей промпт из [`AGENT_PROMPT.md`](AGENT_PROMPT.md):

```text
Подключи и настрой мой Glovo MCP-сервер из репозитория:
https://github.com/Aleksandr6669/glovo-mcp

1. Если плагин/MCP-сервер Glovo ещё не установлен на этом устройстве — склонируй репозиторий, установи playwright-core + chromium (на macOS/Windows задай CHROMIUM_PATH) и подключи плагин/MCP-сервер и скилл skills/glovo-assistant/SKILL.md.
2. Для авторизации используется одна переменная окружения $GLOVO_SESSION (только долгоживущий refreshToken, deviceUrn и deliveryAddress; короткий 20-минутный accessToken добавлять не нужно — сервер автообновляет его сам).
3. Если $GLOVO_SESSION отсутствует или сессия сброшена — используй инструкции и скрипты из scripts/ (для iPhone Shortcuts, Android или Windows/macOS) из этого репозитория.
4. Проверь установку, доступность $GLOVO_SESSION и вызови glovo_get_profile.
```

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
