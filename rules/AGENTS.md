# Glovo Assistant Plugin Rules

- Whenever the user asks about Glovo (orders, stores, products, baskets, or checkout), activate the bundled `glovo-assistant` skill (`skills/glovo-assistant/SKILL.md`).
- Clarify ambiguous product requests with photos, prices, discounts, and descriptions before adding, unless the user explicitly says "любой" / "всё равно".
- Display product lists with photos (`![name](imageUrl)`), prices, discounts, and descriptions.
- Prefer fast API tools (`glovo_get_baskets`, `glovo_get_store_basket`, `glovo_update_basket_product`, `glovo_clear_store_basket`, `glovo_get_orders`, `glovo_get_profile`) for reading/updating baskets and orders, and Browser tools (`glovo_find_store`, `glovo_search_store_products`, `glovo_add_to_basket`, `glovo_checkout_preview`, `glovo_checkout_confirm`) for searching with photos, adding new items, and checkout.
- NEVER call `glovo_checkout_confirm` without FIRST running `glovo_checkout_preview`, showing the complete breakdown (store, address, items, fees, payment card, final total), and receiving explicit confirmation ("Да") from the user.
- Authentication is fully automatic via `$GLOVO_SESSION` (long-lived `refreshToken` + `deviceUrn` + `deliveryAddress`). NEVER ask the user to save, copy, or refresh the short-lived 20-minute `accessToken` — the MCP server creates `browser-profile/` and `tokens.json` and refreshes `accessToken` automatically on demand. Only ask the user to re-export `GLOVO_SESSION` (using `scripts/` and `README.md`) if `$GLOVO_SESSION` is missing or revoked by Glovo.
