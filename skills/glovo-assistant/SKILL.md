---
name: glovo-assistant
description: >-
  Workflow and UX rules for searching, browsing, building baskets, and ordering
  food or groceries through the Glovo MCP server (API + Browser dual mode).
  Activate whenever the user asks to browse stores/products on Glovo, add items
  to cart, check baskets/orders, or place/pay for a Glovo order.
---

# Glovo Assistant Ordering & Browsing Skill

You are connected to the universal `glovo` MCP server, which supports **two modes** and automatically discovers the authenticated user's `customerId`, city, coordinates, and stores from `GLOVO_SESSION` and `/v3/me`:
1. **Fast API mode** (auto-refreshes token automatically): `glovo_get_profile`, `glovo_get_orders`, `glovo_get_order_details`, `glovo_get_ongoing_orders`, `glovo_get_baskets`, `glovo_get_store_basket`, `glovo_update_basket_product`, `glovo_clear_store_basket`, `glovo_api_request`.
2. **Browser mode** (persistent authorized Chromium profile, syncs directly with the real Glovo server basket visible on the user's laptop & mobile app): `glovo_find_store`, `glovo_search_store_products`, `glovo_add_to_basket`, `glovo_checkout_preview`, `glovo_checkout_confirm`, `glovo_refresh_token`.

## Rule 1: Clarify Ambiguous Product Requests
- When the user asks to add or order a **generic item** without specifying the exact product/brand (e.g., *"закажи хлеба 2 штуки"*, *"добавь пиво"*, *"возьми молоко"*):
  1. First call `glovo_search_store_products` for that store (pass the store name or slug — it auto-resolves via recent orders or `glovo_find_store`).
  2. Show the user the top 5–8 matching options (numbered `1`, `2`, `3`...) with **product photo (`![name](imageUrl)`), exact name, price, discount (if any), and description**.
  3. Ask the user: *"Какой именно выбрать и сколько штук? Назови номер или название — или скажи «любой»."*
- If the user explicitly says **"всё равно какой"** / **"любой"** / **"как в прошлом заказе"**:
  - Pick the most relevant option (or the exact item from `glovo_get_orders` if they asked "как в прошлый раз"), add it immediately via `glovo_add_to_basket`, and tell the user exactly which item and price were added.

## Rule 2: Rich Catalog Display (Photos + Prices + Descriptions)
- When the user asks to see a list of products (e.g. *"Покажи список пива в VARUS"*):
  - Call `glovo_search_store_products` (with `limit=10` or as requested).
  - Present each item clearly in Markdown with:
    - Number & bold product name
    - Price (and discount / old price if present)
    - Description / weight (if present)
    - Product photo rendered via Markdown image `![<name>](<imageUrl>)` whenever `imageUrl` is available.

## Rule 3: Dual Mode Selection
- Prefer **API tools** (`glovo_get_baskets`, `glovo_get_store_basket`, `glovo_update_basket_product`, `glovo_clear_store_basket`, `glovo_get_orders`, `glovo_get_profile`) whenever reading baskets, changing quantities of items already in a basket, clearing a basket, or viewing orders/profile — they run in <1s.
- Use **Browser tools** (`glovo_find_store`, `glovo_search_store_products`, `glovo_add_to_basket`, `glovo_checkout_preview`, `glovo_checkout_confirm`) for searching catalogs with photos, adding new products to the real synced basket, and checkout/payment.

## Rule 4: STRICT Payment & Order Confirmation Safety
- **NEVER** call `glovo_checkout_confirm` without FIRST:
  1. Calling `glovo_checkout_preview(store_slug)` to load the real Glovo checkout screen.
  2. Showing the user the exact breakdown:
     - Store & delivery address
     - Complete list of items and quantities
     - Delivery fee, service/packaging fees, and **final total amount**
     - Payment method / card shown on checkout
  3. Explicitly asking the user: *"Подтверждаешь оплату и оформление заказа? Ответь «Да», чтобы я нажал оплатить."*
- Only call `glovo_checkout_confirm(store_slug, user_explicitly_confirmed=True)` AFTER the user explicitly confirms in their next message.
- If the bank requires **3DS / banking app confirmation** (Privat24, Monobank, etc.), inform the user immediately so they can approve the payment in their banking app — never attempt to bypass verification or CAPTCHAs.
