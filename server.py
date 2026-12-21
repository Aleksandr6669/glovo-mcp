#!/usr/bin/env python3
"""Universal multi-user Glovo MCP server v2.2: Dual-mode (fast API + persistent Chromium), auto-discovered customerId/city/location, real synced baskets, auto-refreshing tokens, rich product search with photos, and guarded checkout."""

import base64
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

API_BASE = "https://api.glovoapp.com"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TOKENS_FILE = os.path.join(BASE_DIR, "tokens.json")
BROWSER_SCRIPT = os.path.join(BASE_DIR, "glovo_browser.mjs")


def _load_token_data() -> dict[str, Any]:
    if os.path.exists(TOKENS_FILE):
        try:
            with open(TOKENS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _save_token_data(patch: dict[str, Any]) -> None:
    data = _load_token_data()
    data.update({k: v for k, v in patch.items() if v is not None and v != ""})
    try:
        with open(TOKENS_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.chmod(TOKENS_FILE, 0o600)
    except Exception:
        pass


def _parse_env_session() -> dict[str, Any]:
    raw = os.environ.get("GLOVO_SESSION", "").strip()
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except Exception:
        return {}


def _parse_delivery_address(raw: Any) -> dict[str, Any]:
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    s = str(raw)
    try:
        s = urllib.parse.unquote(s)
    except Exception:
        pass
    try:
        return json.loads(s)
    except Exception:
        return {}


def _jwt_payload(token: str) -> dict[str, Any]:
    try:
        parts = token.split(".")
        if len(parts) < 2:
            return {}
        payload = parts[1] + "=" * (-len(parts[1]) % 4)
        return json.loads(base64.urlsafe_b64decode(payload).decode("utf-8"))
    except Exception:
        return {}


def _refresh_via_browser() -> str:
    try:
        subprocess.run(
            ["node", BROWSER_SCRIPT, "refresh"],
            capture_output=True,
            text=True,
            timeout=65,
        )
    except Exception:
        pass
    data = _load_token_data()
    return data.get("accessToken") or os.environ.get("GLOVO_ACCESS_TOKEN", "")


def _get_token(force_refresh: bool = False) -> str:
    if force_refresh:
        return _refresh_via_browser()
    data = _load_token_data()
    token = data.get("accessToken") or os.environ.get("GLOVO_ACCESS_TOKEN", "")
    if not token and (os.environ.get("GLOVO_SESSION") or os.environ.get("GLOVO_REFRESH_TOKEN")):
        return _refresh_via_browser()
    exp = _jwt_payload(token).get("exp")
    if exp and time.time() > exp - 60:
        refreshed = _refresh_via_browser()
        if refreshed:
            return refreshed
    return token


def _get_location_meta() -> dict[str, str]:
    tok_data = _load_token_data()
    env_sess = _parse_env_session()
    addr = _parse_delivery_address(env_sess.get("deliveryAddress") or tok_data.get("deliveryAddress"))

    city_code = (
        os.environ.get("GLOVO_CITY_CODE")
        or (addr.get("city") or {}).get("code")
        or tok_data.get("cityCode")
        or ""
    ).upper()
    lat = str(
        os.environ.get("GLOVO_LAT")
        or (addr.get("geo") or {}).get("lat", "")
        or tok_data.get("lat")
        or ""
    )
    lng = str(
        os.environ.get("GLOVO_LNG")
        or (addr.get("geo") or {}).get("lng", "")
        or tok_data.get("lng")
        or ""
    )
    lang = (
        os.environ.get("GLOVO_LANGUAGE")
        or tok_data.get("lang")
        or "uk"
    ).lower()

    return {"city_code": city_code, "lat": lat, "lng": lng, "lang": lang}


def _get_headers(token: str) -> dict[str, str]:
    loc = _get_location_meta()
    headers = {
        "Authorization": f"Bearer {token}",
        "Glovo-Api-Version": "14",
        "Glovo-App-Platform": "web",
        "Glovo-App-Type": "customer",
        "Glovo-Language-Code": loc["lang"],
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "Accept": "application/json",
    }
    if loc["city_code"]:
        headers["Glovo-Location-City-Code"] = loc["city_code"]
    if loc["lat"]:
        headers["Glovo-Delivery-Location-Latitude"] = loc["lat"]
    if loc["lng"]:
        headers["Glovo-Delivery-Location-Longitude"] = loc["lng"]
    return headers


def _api_call(path: str, method: str = "GET", body: dict[str, Any] | None = None, retry_auth: bool = True) -> str:
    url = f"{API_BASE}/{path.lstrip('/')}"
    token = _get_token(force_refresh=False)
    headers = _get_headers(token)
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        if e.code == 401 and retry_auth:
            new_token = _get_token(force_refresh=True)
            if new_token and new_token != token:
                return _api_call(path, method=method, body=body, retry_auth=False)
        err_body = e.read().decode("utf-8", errors="replace")
        return json.dumps({"error": f"HTTP {e.code}", "details": err_body}, ensure_ascii=False)
    except Exception as e:
        return json.dumps({"error": str(e)}, ensure_ascii=False)


def _get_customer_id() -> str:
    # 1. Explicit env var
    cid = os.environ.get("GLOVO_CUSTOMER_ID", "").strip()
    if cid:
        return cid
    # 2. GLOVO_SESSION env var
    env_sess = _parse_env_session()
    if env_sess.get("customerId"):
        return str(env_sess["customerId"])
    # 3. Cached tokens.json
    tok_data = _load_token_data()
    if tok_data.get("customerId"):
        return str(tok_data["customerId"])
    # 4. Decode JWT sub claim from accessToken or refreshToken
    for t in (tok_data.get("accessToken"), os.environ.get("GLOVO_ACCESS_TOKEN"), tok_data.get("refreshToken"), env_sess.get("refreshToken")):
        if t:
            sub = _jwt_payload(str(t)).get("sub")
            if sub:
                _save_token_data({"customerId": str(sub)})
                return str(sub)
    # 5. Live lookup from /v3/me
    try:
        me = json.loads(_api_call("v3/me"))
        if me.get("id"):
            cid = str(me["id"])
            _save_token_data({
                "customerId": cid,
                "cityCode": me.get("preferredCityCode") or "",
                "lang": me.get("preferredLanguage") or "",
            })
            return cid
    except Exception:
        pass
    return ""


def _run_browser(args: list[str], timeout: int = 150) -> str:
    try:
        proc = subprocess.run(
            ["node", BROWSER_SCRIPT, *args],
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        out = (proc.stdout or "").strip()
        if out:
            return out
        return json.dumps({"error": proc.stderr.strip() or f"Exit code {proc.returncode}"}, ensure_ascii=False)
    except Exception as e:
        return json.dumps({"error": str(e)}, ensure_ascii=False)


def _resolve_store_slug(store: str) -> str:
    """Resolve a store name or slug dynamically (searches past orders, then live find-store if needed)."""
    s = (store or "").strip()
    if not s:
        return s
    # If it already looks like a Glovo URL slug (ASCII lowercase with hyphen), use as-is
    if "-" in s and s.isascii() and " " not in s:
        return s

    low = s.lower()
    # Check recent orders to match store name -> storeSlug quickly via API
    try:
        orders = json.loads(_api_call("v3/customer/orders-list?offset=0&limit=10")).get("orders", [])
        for o in orders:
            title = (o.get("content") or {}).get("title", "")
            if low in title.lower():
                oid = o.get("orderId")
                if oid:
                    det = json.loads(_api_call(f"v3/customer/orders/{oid}"))
                    if det.get("storeSlug"):
                        return det["storeSlug"]
    except Exception:
        pass

    # Fallback: resolve via browser find-store
    try:
        found = json.loads(_run_browser(["find-store", s], timeout=60))
        stores = found.get("stores") or []
        if stores:
            return stores[0]["slug"]
    except Exception:
        pass
    return s


def _resolve_store_id(store: str) -> str:
    """Resolve a storeId from numeric ID, active baskets, or past orders."""
    s = (store or "").strip()
    if s.isdigit():
        return s
    low = s.lower()
    cid = _get_customer_id()
    if cid:
        try:
            baskets = json.loads(_api_call(f"v1/authenticated/customers/{cid}/baskets"))
            if isinstance(baskets, list):
                for b in baskets:
                    if low in (b.get("storeName") or "").lower():
                        return str(b["storeId"])
                if len(baskets) == 1:
                    return str(baskets[0]["storeId"])
        except Exception:
            pass
    try:
        orders = json.loads(_api_call("v3/customer/orders-list?offset=0&limit=10")).get("orders", [])
        for o in orders:
            title = (o.get("content") or {}).get("title", "")
            if low in title.lower():
                oid = o.get("orderId")
                if oid:
                    det = json.loads(_api_call(f"v3/customer/orders/{oid}"))
                    if det.get("storeId"):
                        return str(det["storeId"])
    except Exception:
        pass
    return s


TOOLS = [
    {
        "name": "glovo_get_profile",
        "description": "[API] Get authenticated Glovo customer profile (id, name, email, phone, preferredCityCode, paymentMethod, order count).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "glovo_get_orders",
        "description": "[API] Get Glovo order history.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "offset": {"type": "integer", "description": "Pagination offset (default 0)", "default": 0},
                "limit": {"type": "integer", "description": "Number of orders (default 10)", "default": 10},
            },
        },
    },
    {
        "name": "glovo_get_order_details",
        "description": "[API] Get details of a specific order by order_id (includes storeId, storeSlug, storeAddressId).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "order_id": {"type": "string", "description": "The Glovo order ID"},
            },
            "required": ["order_id"],
        },
    },
    {
        "name": "glovo_get_ongoing_orders",
        "description": "[API] Get active/ongoing Glovo orders and live delivery status.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "glovo_get_baskets",
        "description": "[API] List all REAL server-synced Glovo baskets across stores (synced with laptop & mobile app).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "glovo_get_store_basket",
        "description": "[API] Get full items, quantities, and prices of the REAL server-synced Glovo basket for a store.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "store_id": {"type": "integer", "description": "Store ID (from glovo_get_baskets or glovo_get_order_details)"},
                "store_address_id": {"type": "integer", "description": "Store address ID"},
            },
            "required": ["store_id", "store_address_id"],
        },
    },
    {
        "name": "glovo_update_basket_product",
        "description": "[API] Fast direct API update of a product's quantity in a store's REAL synced Glovo basket (set quantity=0 to remove).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "store_id": {"type": "integer", "description": "Store ID"},
                "store_address_id": {"type": "integer", "description": "Store address ID"},
                "product_id": {"type": "string", "description": "Product id or externalId/storeProductId from basket"},
                "quantity": {"type": "integer", "description": "New quantity (0 removes the product)"},
            },
            "required": ["store_id", "store_address_id", "product_id", "quantity"],
        },
    },
    {
        "name": "glovo_clear_store_basket",
        "description": "[API] Clear all items from a store's REAL server-synced Glovo basket.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "store_id": {"type": "integer", "description": "Store ID"},
                "store_address_id": {"type": "integer", "description": "Store address ID"},
            },
            "required": ["store_id", "store_address_id"],
        },
    },
    {
        "name": "glovo_find_store",
        "description": "[Browser] Search for stores in the user's city by name to get store_slug, info, URL, and logo.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Store name or keyword"},
            },
            "required": ["query"],
        },
    },
    {
        "name": "glovo_search_store_products",
        "description": "[Browser] Search products inside a store and return rich results with name, price, oldPrice, discount, description, and imageUrl (photo). Accepts either a store slug or store name.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "store_slug": {"type": "string", "description": "Store slug or store name (auto-resolved from orders or search)"},
                "query": {"type": "string", "description": "Product search query"},
                "limit": {"type": "integer", "description": "Max products to return (default 10, max 25)", "default": 10},
            },
            "required": ["store_slug", "query"],
        },
    },
    {
        "name": "glovo_add_to_basket",
        "description": "[Browser] Search a product inside a store and add it to the REAL server-synced Glovo basket (appears on laptop & app). Does NOT pay.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "store_slug": {"type": "string", "description": "Store slug or store name"},
                "query": {"type": "string", "description": "Product search query"},
                "item_index": {"type": "integer", "description": "1-based index from glovo_search_store_products (default 1)", "default": 1},
                "quantity": {"type": "integer", "description": "Quantity to add (default 1)", "default": 1},
            },
            "required": ["store_slug", "query"],
        },
    },
    {
        "name": "glovo_checkout_preview",
        "description": "[Browser] Open the real checkout page for a store's basket to preview final items, delivery address, payment card, fees, and total price WITHOUT paying. ALWAYS call this and ask the user for explicit confirmation before calling glovo_checkout_confirm.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "store_slug": {"type": "string", "description": "Store ID, store name, or store slug"},
            },
            "required": ["store_slug"],
        },
    },
    {
        "name": "glovo_checkout_confirm",
        "description": "[Browser] FINAL PAID ORDER CONFIRMATION. Places the order and initiates payment using the saved card on Glovo checkout. MUST ONLY be called after glovo_checkout_preview was shown to the user AND the user explicitly confirmed ('Да').",
        "inputSchema": {
            "type": "object",
            "properties": {
                "store_slug": {"type": "string", "description": "Store ID, store name, or store slug"},
                "user_explicitly_confirmed": {
                    "type": "boolean",
                    "description": "Must be true ONLY when the user explicitly replied 'Да' / confirmed payment after reviewing the checkout preview.",
                },
            },
            "required": ["store_slug", "user_explicitly_confirmed"],
        },
    },
    {
        "name": "glovo_refresh_token",
        "description": "[Browser] Refresh the Glovo accessToken automatically using the persistent Chromium profile (or GLOVO_SESSION env var).",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "glovo_api_request",
        "description": "[API] Make a raw authenticated request to api.glovoapp.com (auto-refreshes token on 401).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "endpoint": {"type": "string", "description": "API path, e.g. v3/me"},
                "method": {"type": "string", "description": "HTTP method (GET, POST, PUT, PATCH, DELETE)", "default": "GET"},
                "body": {"type": "object", "description": "Optional JSON body"},
            },
            "required": ["endpoint"],
        },
    },
]


def _handle_tool_call(name: str, args: dict[str, Any]) -> str:
    if name == "glovo_get_profile":
        raw = _api_call("v3/me")
        try:
            me = json.loads(raw)
            if me.get("id"):
                _save_token_data({
                    "customerId": str(me["id"]),
                    "cityCode": me.get("preferredCityCode") or "",
                    "lang": me.get("preferredLanguage") or "",
                })
        except Exception:
            pass
        return raw
    if name == "glovo_get_orders":
        return _api_call(f"v3/customer/orders-list?offset={args.get('offset', 0)}&limit={args.get('limit', 10)}")
    if name == "glovo_get_order_details":
        return _api_call(f"v3/customer/orders/{args['order_id']}")
    if name == "glovo_get_ongoing_orders":
        return _api_call("v3/home/ongoing_orders?origin=orders&includeScheduled=true")
    if name == "glovo_get_baskets":
        cid = _get_customer_id()
        if not cid:
            return json.dumps({"error": "Could not determine customerId. Set GLOVO_SESSION or run glovo_refresh_token."})
        return _api_call(f"v1/authenticated/customers/{cid}/baskets")
    if name == "glovo_get_store_basket":
        return _api_call(f"v2/baskets/stores/{args['store_id']}?storeAddressId={args['store_address_id']}")
    if name == "glovo_update_basket_product":
        sid = args["store_id"]
        said = args["store_address_id"]
        pid = str(args["product_id"])
        qty = int(args["quantity"])
        raw = _api_call(f"v2/baskets/stores/{sid}?storeAddressId={said}")
        try:
            basket = json.loads(raw)
        except Exception:
            return raw
        bid = basket.get("basketId")
        if not bid:
            return raw
        new_products = []
        found = False
        for p in basket.get("products", []):
            ids = p.get("ids", {})
            matches = pid in (str(ids.get("id")), str(ids.get("externalId")), str(ids.get("storeProductId")), str(ids.get("basketProductId")))
            if matches:
                found = True
                if qty > 0:
                    new_products.append({
                        "customizations": p.get("customizations", []),
                        "ids": {
                            "id": str(ids.get("id")),
                            "externalId": str(ids.get("externalId")),
                            "storeProductId": str(ids.get("storeProductId")),
                        },
                        "quantity": {"increments": qty},
                    })
            else:
                new_products.append({
                    "customizations": p.get("customizations", []),
                    "ids": {
                        "id": str(ids.get("id")),
                        "externalId": str(ids.get("externalId")),
                        "storeProductId": str(ids.get("storeProductId")),
                    },
                    "quantity": {"increments": p.get("quantity", {}).get("increments", 1)},
                })
        if not found:
            return json.dumps({"error": f"Product {pid} not found in current basket. Use glovo_add_to_basket to add new products."}, ensure_ascii=False)
        payload = {
            "handlingStrategy": basket.get("handlingStrategy", "DELIVERY"),
            "storeAddressId": said,
            "storeCategoryId": basket.get("storeCategoryId"),
            "storeId": sid,
            "basketId": bid,
            "basketVersion": basket.get("basketVersion", ""),
            "customerId": str(basket.get("customerId") or _get_customer_id()),
            "products": new_products,
        }
        return _api_call(f"v2/baskets/{bid}", method="PUT", body=payload)
    if name == "glovo_clear_store_basket":
        sid = args["store_id"]
        said = args["store_address_id"]
        raw = _api_call(f"v2/baskets/stores/{sid}?storeAddressId={said}")
        try:
            basket = json.loads(raw)
        except Exception:
            return raw
        bid = basket.get("basketId")
        if not bid:
            return raw
        payload = {
            "handlingStrategy": basket.get("handlingStrategy", "DELIVERY"),
            "storeAddressId": said,
            "storeCategoryId": basket.get("storeCategoryId"),
            "storeId": sid,
            "basketId": bid,
            "basketVersion": basket.get("basketVersion", ""),
            "customerId": str(basket.get("customerId") or _get_customer_id()),
            "products": [],
        }
        return _api_call(f"v2/baskets/{bid}", method="PUT", body=payload)
    if name == "glovo_find_store":
        return _run_browser(["find-store", args["query"]])
    if name == "glovo_search_store_products":
        slug = _resolve_store_slug(args["store_slug"])
        limit = str(args.get("limit", 10))
        return _run_browser(["search", slug, args["query"], limit])
    if name == "glovo_add_to_basket":
        slug = _resolve_store_slug(args["store_slug"])
        return _run_browser([
            "add",
            slug,
            args["query"],
            str(args.get("item_index", 1)),
            str(args.get("quantity", 1)),
        ])
    if name == "glovo_checkout_preview":
        sid = _resolve_store_id(args["store_slug"])
        return _run_browser(["checkout-preview", sid])
    if name == "glovo_checkout_confirm":
        if args.get("user_explicitly_confirmed") is not True:
            return json.dumps({
                "ok": False,
                "error": "Blocked: user_explicitly_confirmed must be true after showing glovo_checkout_preview and getting explicit user confirmation.",
            }, ensure_ascii=False)
        sid = _resolve_store_id(args["store_slug"])
        return _run_browser(["checkout-confirm", sid, "CONFIRM"])
    if name == "glovo_refresh_token":
        return _run_browser(["refresh"])
    if name == "glovo_api_request":
        return _api_call(args["endpoint"], method=args.get("method", "GET"), body=args.get("body"))
    return json.dumps({"error": f"Unknown tool: {name}"})


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue

        req_id = req.get("id")
        method = req.get("method")
        params = req.get("params") or {}

        if method == "initialize":
            resp = {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "glovo-mcp", "version": "2.2.0"},
                },
            }
        elif method == "notifications/initialized":
            continue
        elif method == "tools/list":
            resp = {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
        elif method == "tools/call":
            tool_name = params.get("name", "")
            tool_args = params.get("arguments") or {}
            text = _handle_tool_call(tool_name, tool_args)
            resp = {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {"content": [{"type": "text", "text": text}]},
            }
        else:
            if req_id is None:
                continue
            resp = {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32601, "message": f"Method not found: {method}"},
            }

        sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
