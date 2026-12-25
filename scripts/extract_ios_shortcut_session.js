// Apple Shortcuts (iOS / iPadOS) -> "Run JavaScript on Web Page"
// Extracts ONLY the long-lived GLOVO_SESSION JSON (refreshToken + deviceUrn + deliveryAddress).
// Does NOT include the short-lived 20-minute accessToken (the MCP server auto-refreshes it).

(() => {
  try {
    const rawRefresh = localStorage.getItem("glovo_refresh_token");
    if (!rawRefresh) {
      completion("ERROR: glovo_refresh_token not found. Make sure you are logged in on glovoapp.com in Safari.");
      return;
    }

    let refreshToken = rawRefresh;
    try {
      refreshToken = JSON.parse(rawRefresh);
    } catch {}

    let deviceUrn = "";
    try {
      const dev = JSON.parse(localStorage.getItem("glv_device") || "{}");
      deviceUrn = dev.urn || "";
    } catch {}

    const m = document.cookie.match(/(?:^|;\s*)glovo_delivery_address=([^;]+)/);
    const deliveryAddress = m ? m[1] : "";

    const session = { refreshToken, deviceUrn, deliveryAddress };
    completion(JSON.stringify(session));
  } catch (e) {
    completion("ERROR: " + (e && e.message ? e.message : String(e)));
  }
})();
