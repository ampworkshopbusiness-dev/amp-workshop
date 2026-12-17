/*
 * Applies the saved motion and quality preferences before the first paint.
 *
 * One theme only (design system v2): the site is always the deep-navy night palette,
 * so the old light/dark and accent branches are gone. Keep the key and the attribute
 * names in step with src/lib/prefs.ts.
 */
(function () {
  try {
    var p = JSON.parse(localStorage.getItem("amp.prefs.v1")) || {};
    var root = document.documentElement;
    root.dataset.theme = "dark";
    root.dataset.accent = "cyan";
    var motions = ["full", "calm", "off"];
    root.dataset.motion = motions.indexOf(p.motion) >= 0 ? p.motion : "full";
    root.dataset.quality = p.quality === "low" ? "low" : "high";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", "#02060f");
  } catch (e) {
    /* A blocked or corrupt localStorage just means the defaults. */
  }
})();
