/*
 * Applies the saved motion and quality preferences before the first paint.
 *
 * One dark base theme with neutral charcoal surfaces, plus the reader's accent preset
 * (blue by default, including the high-contrast option). Keep the key and the
 * attribute names in step with src/lib/prefs.ts.
 */
(function () {
  try {
    var p = JSON.parse(localStorage.getItem("amp.prefs.v1")) || {};
    var root = document.documentElement;
    var accents = ["blue", "cyan", "violet", "amber", "rose", "emerald", "contrast"];
    root.dataset.theme = "dark";
    root.dataset.accent = accents.indexOf(p.accent) >= 0 ? p.accent : "blue";
    var motions = ["full", "calm", "off"];
    root.dataset.motion = motions.indexOf(p.motion) >= 0 ? p.motion : "full";
    root.dataset.quality = p.quality === "low" ? "low" : "high";
    var texts = ["s", "m", "l"];
    root.dataset.text = texts.indexOf(p.textSize) >= 0 ? p.textSize : "m";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", "#08090c");
  } catch (e) {
    /* A blocked or corrupt localStorage just means the defaults. */
  }
})();
