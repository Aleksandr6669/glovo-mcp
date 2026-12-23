import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROFILE_DIR = path.join(__dirname, "browser-profile");
const SESSION_FILE = path.join(__dirname, "session.json");
const TOKENS_FILE = path.join(__dirname, "tokens.json");
const MCP_CONFIG_FILE = process.env.GLOVO_MCP_CONFIG || "/root/.gemini/config/mcp_config.json";
const CHECKOUT_PREVIEW_PNG = path.join(__dirname, "checkout_preview.png");
const CHECKOUT_RESULT_PNG = path.join(__dirname, "checkout_result.png");

function parseDeliveryAddress(raw) {
  if (!raw) return null;
  let str = String(raw);
  try { str = decodeURIComponent(str); } catch {}
  try { return JSON.parse(str); } catch { return null; }
}

function getLocationConfig() {
  const existing = fs.existsSync(TOKENS_FILE) ? JSON.parse(fs.readFileSync(TOKENS_FILE, "utf-8")) : {};
  let envSession = {};
  if (process.env.GLOVO_SESSION) {
    try { envSession = JSON.parse(process.env.GLOVO_SESSION); } catch {}
  }
  const addr = parseDeliveryAddress(envSession.deliveryAddress || existing.deliveryAddress);

  const countryCode = (
    process.env.GLOVO_COUNTRY_CODE ||
    addr?.city?.countryCode ||
    existing.countryCode ||
    "ua"
  ).toLowerCase();

  const cityCode = (
    process.env.GLOVO_CITY_CODE ||
    addr?.city?.code ||
    existing.cityCode ||
    ""
  ).toUpperCase();

  const cityName = addr?.city?.name || existing.citySlug || "";
  const citySlug = (
    process.env.GLOVO_CITY_SLUG ||
    cityName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") ||
    "dnipro"
  );

  const lang = (process.env.GLOVO_LANGUAGE || existing.lang || "uk").toLowerCase();
  const locale = lang === "uk" ? "uk-UA" : lang === "ru" ? "ru-RU" : lang === "en" ? "en-US" : lang;

  return {
    countryCode,
    cityCode,
    citySlug,
    lang,
    locale,
    lat: String(process.env.GLOVO_LAT || addr?.geo?.lat || existing.lat || ""),
    lng: String(process.env.GLOVO_LNG || addr?.geo?.lng || existing.lng || ""),
  };
}

function decodeJwtPayload(token) {
  try {
    if (!token || !token.includes(".")) return null;
    const part = token.split(".")[1];
    return JSON.parse(Buffer.from(part, "base64url").toString("utf-8"));
  } catch {
    return null;
  }
}

async function ensureSeededInBrowser(context, refreshToken, deviceUrn, deliveryAddress, accessToken, overwrite = false) {
  const expires = Math.floor(Date.now() / 1000) + 86400 * 365;
  const farFutureMs = String(Date.now() + 86400000 * 3650);
  const cookiesToAdd = [];

  if (deliveryAddress) {
    const val = typeof deliveryAddress === "string" ? deliveryAddress : encodeURIComponent(JSON.stringify(deliveryAddress));
    cookiesToAdd.push({ name: "glovo_delivery_address", value: val, domain: ".glovoapp.com", path: "/", expires });
  }

  // Glovo web app only triggers /oauth/refresh if glovo_auth_info cookie is present
  const existingCookies = await context.cookies("https://glovoapp.com").catch(() => []);
  if (!existingCookies.some((c) => c.name === "glovo_auth_info") && accessToken) {
    cookiesToAdd.push({
      name: "glovo_auth_info",
      value: encodeURIComponent(JSON.stringify({ accessToken })),
      domain: ".glovoapp.com",
      path: "/",
      expires,
      httpOnly: false,
      secure: true,
      sameSite: "Lax",
    });
  }
  if (cookiesToAdd.length) {
    await context.addCookies(cookiesToAdd);
  }

  await context.addInitScript(
    ({ rt, urn, expMs, force }) => {
      if (rt && (force || !localStorage.getItem("glovo_refresh_token"))) {
        localStorage.setItem("glovo_refresh_token", JSON.stringify(rt));
        localStorage.setItem("__storejs_expire_mixin_glovo_refresh_token", expMs);
      }
      if (urn && (force || !localStorage.getItem("glv_device"))) {
        localStorage.setItem("glv_device", JSON.stringify({ fingerprintsExpirationTime: Date.now() + 86400000 * 30, urn }));
        localStorage.setItem("__storejs_expire_mixin_glv_device", expMs);
      }
    },
    { rt: refreshToken, urn: deviceUrn, expMs: farFutureMs, force: overwrite }
  );
}

async function bootstrapFromEnvIfNeeded(context) {
  const rawEnv = process.env.GLOVO_SESSION || "";
  const rawRefresh = process.env.GLOVO_REFRESH_TOKEN || "";
  if (!rawEnv && !rawRefresh) return;

  let cfg = {};
  if (rawEnv) {
    try { cfg = JSON.parse(rawEnv); } catch {}
  }
  const refreshToken = cfg.refreshToken || rawRefresh;
  if (!refreshToken) return;

  const marker = path.join(PROFILE_DIR, ".env_bootstrapped");
  const prevMarker = fs.existsSync(marker) ? fs.readFileSync(marker, "utf-8").trim() : "";
  // Re-bootstrap if GLOVO_SESSION's refreshToken changed (e.g. user pasted a new session)
  if (prevMarker === refreshToken && fs.existsSync(TOKENS_FILE)) return;

  const deviceUrn = cfg.deviceUrn || `glv:device:${crypto.randomUUID()}`;
  const deliveryAddress = cfg.deliveryAddress || "";
  const existing = fs.existsSync(TOKENS_FILE) ? JSON.parse(fs.readFileSync(TOKENS_FILE, "utf-8")) : {};

  await ensureSeededInBrowser(context, refreshToken, deviceUrn, deliveryAddress, existing.accessToken || "expired", true);
  try { fs.writeFileSync(marker, refreshToken); } catch {}
}

async function launchBrowser() {
  const loc = getLocationConfig();
  const ctx = await chromium.launchPersistentContext(PROFILE_DIR, {
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    headless: true,
    viewport: { width: 1280, height: 900 },
    locale: loc.locale,
    args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
  });
  await bootstrapFromEnvIfNeeded(ctx);
  return { context: ctx, loc };
}

const POPUP_BUTTON_SELECTORS = [
  "#onetrust-accept-btn-handler",
  // Cookie consent (UK, RU, EN, PL, ES, RO, IT, PT)
  "Прийняти", "Принять", "Принять все", "Accept", "Accept all", "Akceptuj", "Aceptar", "Acceptă", "Accetta", "Aceitar",
  // Age verification 18+ (UK, RU, EN, PL, ES)
  "Мені вже виповнилось 18", "Так, мені 18", "Підтвердити вік",
  "Мне уже исполнилось 18", "Да, мне 18", "Мне есть 18", "Подтвердить возраст",
  "I am over 18", "I'm 18+", "Yes, I am 18", "Confirm age",
  "Mam ukończone 18 lat", "Soy mayor de 18",
].map((s) => (s.startsWith("#") ? s : `button:has-text("${s}")`));

const CHECKOUT_PAY_BUTTONS = [
  // RU
  "Оплатить заказ", "Оплата заказа", "Подтвердить заказ", "Оплатить",
  // UK
  "Оплатити замовлення", "Оплата замовлення", "Підтвердити замовлення", "Оплатити",
  // EN
  "Pay for order", "Confirm and pay", "Confirm order", "Place order", "Pay",
  // PL / ES / RO / IT / PT
  "Zapłać i zamów", "Zamów i zapłać", "Potwierdź zamówienie", "Zapłać",
  "Confirmar y pagar", "Pagar pedido", "Confirmar pedido", "Pagar",
  "Plătește comanda", "Confirmă comanda", "Plătește",
  "Conferma e paga", "Paga ordine", "Paga",
  "Confirmar e pagar",
];

const ADDRESS_CONFIRM_BUTTONS = [
  "Все верно", "Всё верно", "Все вірно", "Усе вірно",
  "Everything is correct", "Yes, that's right", "That's right",
  "Wszystko się zgadza", "Todo correcto", "Totul este corect",
];

function buttonSelectorFromTexts(texts) {
  return texts.map((t) => `button:has-text("${t}")`).join(", ");
}

async function dismissPopups(page) {
  for (const sel of POPUP_BUTTON_SELECTORS) {
    const loc = page.locator(sel).first();
    if ((await loc.count()) > 0 && (await loc.isVisible().catch(() => false))) {
      await loc.click().catch(() => {});
      await page.waitForTimeout(350);
    }
  }
}

async function syncTokensBack(context, page) {
  let accessToken = null;
  let refreshToken = null;
  let deviceUrn = "";
  let exp = null;
  let customerId = null;
  let deliveryAddressRaw = null;

  try {
    const cookies = await context.cookies("https://glovoapp.com");
    const authCookie = cookies.find((c) => c.name === "glovo_auth_info");
    if (authCookie) {
      let decoded = authCookie.value;
      try { decoded = decodeURIComponent(decoded); } catch {}
      const parsed = JSON.parse(decoded);
      accessToken = parsed.accessToken || null;
      const payload = decodeJwtPayload(accessToken);
      if (payload) {
        exp = payload.exp || null;
        if (payload.sub) customerId = String(payload.sub);
      }
    }
    const addrCookie = cookies.find((c) => c.name === "glovo_delivery_address");
    if (addrCookie) deliveryAddressRaw = addrCookie.value;
  } catch {}

  try {
    const ls = await page.evaluate(() => ({
      refresh: localStorage.getItem("glovo_refresh_token"),
      device: localStorage.getItem("glv_device"),
    }));
    if (ls.refresh) {
      try { refreshToken = JSON.parse(ls.refresh); } catch { refreshToken = ls.refresh; }
      const rPayload = decodeJwtPayload(refreshToken);
      if (!customerId && rPayload?.sub) customerId = String(rPayload.sub);
    }
    if (ls.device) {
      try { deviceUrn = JSON.parse(ls.device).urn || ""; } catch {}
    }
  } catch {}

  const existing = fs.existsSync(TOKENS_FILE) ? JSON.parse(fs.readFileSync(TOKENS_FILE, "utf-8")) : {};
  const addr = parseDeliveryAddress(deliveryAddressRaw || existing.deliveryAddress);

  if (accessToken || refreshToken) {
    const merged = {
      ...existing,
      accessToken: accessToken || existing.accessToken || "",
      refreshToken: refreshToken || existing.refreshToken || "",
      deviceUrn: deviceUrn || existing.deviceUrn || "",
      customerId: customerId || existing.customerId || "",
      exp: exp || existing.exp || null,
      deliveryAddress: deliveryAddressRaw || existing.deliveryAddress || "",
      cityCode: addr?.city?.code || existing.cityCode || "",
      countryCode: (addr?.city?.countryCode || existing.countryCode || "").toLowerCase(),
      citySlug: (addr?.city?.name || existing.citySlug || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      lat: addr?.geo?.lat != null ? String(addr.geo.lat) : (existing.lat || ""),
      lng: addr?.geo?.lng != null ? String(addr.geo.lng) : (existing.lng || ""),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(TOKENS_FILE, JSON.stringify(merged, null, 2));
    try { fs.chmodSync(TOKENS_FILE, 0o600); } catch {}

    if (accessToken && fs.existsSync(MCP_CONFIG_FILE)) {
      try {
        const cfg = JSON.parse(fs.readFileSync(MCP_CONFIG_FILE, "utf-8"));
        if (cfg.mcpServers?.glovo?.env) {
          cfg.mcpServers.glovo.env.GLOVO_ACCESS_TOKEN = accessToken;
          fs.writeFileSync(MCP_CONFIG_FILE, JSON.stringify(cfg, null, 2));
        }
      } catch {}
    }
  }
  return { accessToken, exp, customerId };
}

async function importSession(context, page, sessionPath) {
  const data = JSON.parse(fs.readFileSync(sessionPath || SESSION_FILE, "utf-8"));
  const cookies = [];
  const lsEntries = {};
  const expires = Math.floor(Date.now() / 1000) + 86400 * 365;

  for (const [k, v] of Object.entries(data)) {
    if (k.startsWith("cookie:")) {
      cookies.push({
        name: k.slice("cookie:".length),
        value: String(v),
        domain: ".glovoapp.com",
        path: "/",
        expires,
      });
    } else if (k.startsWith("ls:")) {
      lsEntries[k.slice("ls:".length)] = String(v);
    }
  }

  if (cookies.length > 0) await context.addCookies(cookies);
  await page.goto("https://glovoapp.com/robots.txt", { waitUntil: "domcontentloaded", timeout: 20000 }).catch(() => {});
  await page.evaluate((entries) => {
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
  }, lsEntries);
  return { cookiesCount: cookies.length, lsCount: Object.keys(lsEntries).length };
}

async function extractProductsFromPage(page, limit = 15) {
  await page.evaluate(() => window.scrollBy(0, 400));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);

  return page.evaluate((maxItems) => {
    const btns = Array.from(document.querySelectorAll('button[aria-label="Increase quantity"]'));
    const results = [];
    const seen = new Set();

    for (const btn of btns) {
      const rect = btn.getBoundingClientRect();
      if (rect.x > 850) continue;

      let card = btn.parentElement;
      for (let i = 0; i < 8 && card; i++) {
        const hasImg = card.querySelector("img");
        const hasPrice = /[₴€$£]|PLN|RON|GEL|KZT|MDL|RSD|BGN|EUR|USD|UAH/.test(card.innerText || "");
        if (hasImg && hasPrice && card.getBoundingClientRect().height < 420) break;
        card = card.parentElement;
      }
      if (!card) continue;

      const rawLines = (card.innerText || "")
        .split("\n")
        .map((s) => s.trim())
        .filter((s) => s && !/^\d+$/.test(s));

      const img = card.querySelector("img");
      const imageUrl = img ? (img.currentSrc || img.src || img.getAttribute("data-src") || "") : "";

      const priceRegex = /[₴€$£]|PLN|RON|GEL|KZT|MDL|RSD|BGN|EUR|USD|UAH/;
      const discountLines = rawLines.filter((l) => /^-\d/.test(l));
      const priceLines = rawLines.filter((l) => priceRegex.test(l) && !/^-\d/.test(l));
      const textLines = rawLines.filter((l) => !priceRegex.test(l) && !/^-\d/.test(l));

      const name = textLines[0] || "";
      const description = textLines.slice(1).join(" · ");
      const price = priceLines[0] || "";
      const oldPrice = priceLines[1] || null;
      const discount = discountLines[0] || null;

      const key = `${name}|${price}`;
      if (!name || seen.has(key)) continue;
      seen.add(key);

      results.push({
        index: results.length + 1,
        name,
        price,
        oldPrice,
        discount,
        description: description || null,
        imageUrl: imageUrl || null,
      });

      if (results.length >= maxItems) break;
    }
    return results;
  }, limit);
}

const cmd = process.argv[2] || "refresh";
const arg1 = process.argv[3] || "";
const arg2 = process.argv[4] || "";
const arg3 = process.argv[5] || "";
const arg4 = process.argv[6] || "";

(async () => {
  const { context, loc } = await launchBrowser();
  const page = context.pages()[0] || (await context.newPage());
  const cityBase = `https://glovoapp.com/${loc.lang}/${loc.countryCode}/${loc.citySlug}`;

  try {
    if (cmd === "import") {
      const res = await importSession(context, page, arg1 || SESSION_FILE);
      const synced = await syncTokensBack(context, page);
      console.log(JSON.stringify({ ok: true, imported: res, hasToken: !!synced.accessToken, customerId: synced.customerId, exp: synced.exp }));
    } else if (cmd === "refresh") {
      // Seed from tokens.json if browser profile lost cookies/localStorage
      if (fs.existsSync(TOKENS_FILE)) {
        try {
          const tok = JSON.parse(fs.readFileSync(TOKENS_FILE, "utf-8"));
          if (tok.refreshToken) {
            await ensureSeededInBrowser(context, tok.refreshToken, tok.deviceUrn, tok.deliveryAddress, tok.accessToken || "expired");
          }
        } catch {}
      }
      const refreshPromise = page.waitForResponse(
        (r) => r.url().includes("/oauth/refresh") || r.url().includes("/v3/me"),
        { timeout: 35000 }
      ).catch(() => null);
      // Use cityBase instead of /profile/account so expired accessToken triggers /oauth/refresh instead of /login redirect
      await page.goto(cityBase, { waitUntil: "domcontentloaded", timeout: 35000 }).catch(() => {});
      await refreshPromise;
      await page.waitForTimeout(3000);
      const synced = await syncTokensBack(context, page);
      console.log(JSON.stringify({ ok: !!synced.accessToken, url: page.url(), customerId: synced.customerId, exp: synced.exp }));
    } else if (cmd === "find-store") {
      const query = arg1;
      const url = `${cityBase}/search/${encodeURIComponent(query)}`;
      await page.goto(url, { waitUntil: "networkidle", timeout: 35000 }).catch(() => {});
      await page.waitForTimeout(3000);
      await dismissPopups(page);

      const stores = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[href*="/stores/"]'));
        const seen = new Set();
        const out = [];
        for (const a of links) {
          const href = a.href || "";
          const m = href.match(/\/stores\/([^/?#]+)/);
          if (!m) continue;
          const slug = m[1];
          if (seen.has(slug)) continue;
          seen.add(slug);
          const img = a.querySelector("img");
          const lines = (a.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean);
          out.push({
            slug,
            name: lines[0] || slug,
            info: lines.slice(1).join(" · "),
            url: href,
            imageUrl: img ? (img.currentSrc || img.src || "") : null,
          });
          if (out.length >= 12) break;
        }
        return out;
      });
      await syncTokensBack(context, page);
      console.log(JSON.stringify({ ok: true, cityBase, query, count: stores.length, stores }, null, 2));
    } else if (cmd === "search") {
      const slug = arg1;
      const query = arg2 || "";
      const limit = Math.max(1, Math.min(25, parseInt(arg3 || "12", 10)));
      const url = `${cityBase}/stores/${slug}${query ? `?search=${encodeURIComponent(query)}` : ""}`;
      const basketsLoaded = page.waitForResponse((r) => r.url().includes("/baskets") && r.status() === 200, { timeout: 35000 }).catch(() => null);
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 35000 });
      await basketsLoaded;
      await page.waitForTimeout(2500);
      await dismissPopups(page);

      const products = await extractProductsFromPage(page, limit);
      await syncTokensBack(context, page);
      console.log(JSON.stringify({ ok: true, storeSlug: slug, storeUrl: `${cityBase}/stores/${slug}`, query, count: products.length, products }, null, 2));
    } else if (cmd === "add") {
      const slug = arg1;
      const query = arg2;
      const itemIndex = Math.max(1, parseInt(arg3 || "1", 10));
      const qty = Math.max(1, parseInt(arg4 || "1", 10));
      const url = `${cityBase}/stores/${slug}?search=${encodeURIComponent(query)}`;

      const basketsLoaded = page.waitForResponse((r) => r.url().includes("/baskets") && r.status() === 200, { timeout: 40000 }).catch(() => null);
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 40000 });
      await basketsLoaded;
      await page.waitForTimeout(2500);
      await dismissPopups(page);

      const products = await extractProductsFromPage(page, 20);
      const count = await page.evaluate(() =>
        Array.from(document.querySelectorAll('button[aria-label="Increase quantity"]'))
          .filter((b) => b.getBoundingClientRect().x <= 850).length
      );

      if (count === 0) {
        console.log(JSON.stringify({ ok: false, error: "No matching products found", url: page.url() }));
      } else {
        const targetIdx = Math.min(itemIndex - 1, count - 1);
        const selectedProduct = products[targetIdx] || null;
        let basketResponse = null;

        for (let q = 0; q < qty; q++) {
          const putWait = page.waitForResponse(
            (r) => r.url().includes("/baskets/") && (r.request().method() === "PUT" || r.request().method() === "POST"),
            { timeout: 15000 }
          ).catch(() => null);

          await page.evaluate((idx) => {
            const btns = Array.from(document.querySelectorAll('button[aria-label="Increase quantity"]'))
              .filter((b) => b.getBoundingClientRect().x <= 850);
            if (btns[idx]) btns[idx].click();
          }, targetIdx);

          const res = await putWait;
          if (res) {
            try { basketResponse = await res.json(); } catch {}
          }
          await page.waitForTimeout(900);
        }

        await syncTokensBack(context, page);
        const summary = basketResponse
          ? {
              basketId: basketResponse.basketId,
              storeId: basketResponse.storeId,
              total: basketResponse.basketPrice?.totalFormatted,
              products: (basketResponse.products || []).map((p) => ({
                name: p.name,
                qty: p.quantity?.items,
                price: p.price?.totalFormatted,
              })),
            }
          : null;
        console.log(JSON.stringify({ ok: true, selectedProduct, qtyAdded: qty, basket: summary }, null, 2));
      }
    } else if (cmd === "checkout-preview" || cmd === "checkout-confirm") {
      const storeId = arg1;
      const confirmFlag = arg2;
      const url = `${cityBase}/order-summary?storeId=${encodeURIComponent(storeId)}`;

      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page
        .waitForFunction(
          () => /[₴€$£]|PLN|RON|GEL|KZT|MDL|RSD|BGN|EUR|USD|UAH/.test(document.body.innerText) && document.querySelectorAll("button").length >= 2,
          { timeout: 55000 }
        )
        .catch(() => {});
      await page.waitForTimeout(3000);
      await dismissPopups(page);

      const checkoutText = await page.evaluate(() => document.body.innerText);
      const buttons = await page.evaluate(() =>
        Array.from(document.querySelectorAll("button"))
          .map((b) => b.innerText.trim().replace(/\s+/g, " "))
          .filter(Boolean)
          .slice(0, 25)
      );

      await page.screenshot({ path: CHECKOUT_PREVIEW_PNG });
      await syncTokensBack(context, page);

      if (cmd === "checkout-preview") {
        console.log(
          JSON.stringify(
            {
              ok: true,
              mode: "preview_only_not_paid",
              url: page.url(),
              screenshot: CHECKOUT_PREVIEW_PNG,
              buttons,
              summaryText: checkoutText.slice(0, 3000),
            },
            null,
            2
          )
        );
      } else if (cmd === "checkout-confirm") {
        if (confirmFlag !== "CONFIRM") {
          console.log(JSON.stringify({ ok: false, error: "Safety guard: must pass explicit CONFIRM flag." }));
        } else {
          const finalBtn = page.locator(buttonSelectorFromTexts(CHECKOUT_PAY_BUTTONS)).last();
          if ((await finalBtn.count()) === 0) {
            console.log(JSON.stringify({ ok: false, error: "Final pay/confirm button not found on checkout page.", url: page.url(), buttons }));
          } else {
            const btnText = await finalBtn.innerText().catch(() => "");
            await finalBtn.click();
            await page.waitForTimeout(3000);
            await dismissPopups(page);
            const confirmAddrBtn = page.locator(buttonSelectorFromTexts(ADDRESS_CONFIRM_BUTTONS)).first();
            if ((await confirmAddrBtn.count()) > 0 && (await confirmAddrBtn.isVisible().catch(() => false))) {
              await confirmAddrBtn.click().catch(() => {});
              await page.waitForTimeout(8000);
            } else {
              await page.waitForTimeout(5000);
            }
            await page.screenshot({ path: CHECKOUT_RESULT_PNG });
            const resultText = await page.evaluate(() => document.body.innerText.slice(0, 2500));
            console.log(
              JSON.stringify(
                {
                  ok: true,
                  mode: "confirm_clicked",
                  clickedButton: btnText.trim(),
                  url: page.url(),
                  screenshot: CHECKOUT_RESULT_PNG,
                  resultText,
                  note: "If 3DS / banking app confirmation is required, confirm it in your banking app.",
                },
                null,
                2
              )
            );
          }
        }
      }
    } else {
      console.log(JSON.stringify({ ok: false, error: `Unknown command: ${cmd}` }));
    }
  } finally {
    await context.close();
  }
})();
