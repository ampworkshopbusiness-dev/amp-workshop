/*
 * Applies the saved theme and accent before the first paint.
 *
 * This used to be inline in the head of index.html. It is a file now so the site's
 * Content-Security-Policy can omit `script-src 'unsafe-inline'`, which is the difference
 * between a policy that stops an injected script and one that permits any script an
 * attacker can get pasted into the page. It stays a blocking, same-origin script in the
 * head rather than a module in the bundle: reading the preference from React would mean
 * the page had already been drawn in the other theme, so every light-mode reader would
 * get a dark flash on every page view.
 *
 * Keep the key and the attribute names in step with src/lib/prefs.ts.
 */
(function () {
  try {
    var p = JSON.parse(localStorage.getItem("amp.prefs.v1")) || {};
    var light =
      p.theme === "light" || (p.theme !== "dark" && matchMedia("(prefers-color-scheme: light)").matches);
    var root = document.documentElement;
    root.dataset.theme = light ? "light" : "dark";
    var accents = ["volt", "cyan", "amber", "violet", "rose", "blue"];
    root.dataset.accent = accents.indexOf(p.accent) >= 0 ? p.accent : "volt";
    var motions = ["full", "calm", "off"];
    root.dataset.motion = motions.indexOf(p.motion) >= 0 ? p.motion : "full";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", light ? "#f2f6f7" : "#05090b");
  } catch (e) {
    /* A blocked or corrupt localStorage just means the device theme. */
  }
})();
