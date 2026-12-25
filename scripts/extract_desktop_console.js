// Desktop Browser DevTools Console (Windows / macOS / Linux: Chrome, Edge, Brave, Firefox, Safari)
// Extracts ONLY the long-lived GLOVO_SESSION JSON (refreshToken + deviceUrn + deliveryAddress)
// and copies it to clipboard (with console/prompt fallback if copy() is unavailable).

(() => {
  const rawRefresh = localStorage.getItem("glovo_refresh_token");
  if (!rawRefresh) {
    console.error("glovo_refresh_token not found. Log in to https://glovoapp.com first.");
    return;
  }
  let refreshToken = rawRefresh;
  try { refreshToken = JSON.parse(rawRefresh); } catch {}
  let deviceUrn = "";
  try { deviceUrn = JSON.parse(localStorage.getItem("glv_device") || "{}").urn || ""; } catch {}
  const m = document.cookie.match(/(?:^|;\s*)glovo_delivery_address=([^;]+)/);
  const deliveryAddress = m ? m[1] : "";
  const out = JSON.stringify({ refreshToken, deviceUrn, deliveryAddress });

  if (typeof copy === "function") {
    copy(out);
    console.log("GLOVO_SESSION copied to clipboard!");
  } else if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(out).then(
      () => console.log("GLOVO_SESSION copied to clipboard!"),
      () => prompt("Copy GLOVO_SESSION:", out)
    );
  } else {
    prompt("Copy GLOVO_SESSION:", out);
  }
  console.log(out);
})();
