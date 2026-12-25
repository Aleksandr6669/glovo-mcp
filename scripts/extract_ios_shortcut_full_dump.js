// Apple Shortcuts (iOS / iPadOS) -> "Run JavaScript on Web Page"
// Full diagnostic dump of all Glovo auth/session keys from localStorage, sessionStorage, and cookies.
// Useful for debugging or importing a full session.json if Glovo changes storage keys.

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
