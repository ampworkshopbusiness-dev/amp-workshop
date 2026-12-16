/**
 * The Gmail relay for Amp Workshop - deploy this once from the shop's own Google
 * account at https://script.google.com, then the website can send the membership
 * confirmation and welcome emails from the owner's Gmail address.
 *
 * Why this exists: the site runs on Cloudflare Pages, which cannot speak SMTP, and
 * the shop owns no mail domain. An Apps Script web app is the one thing allowed to
 * call GmailApp.sendEmail from that address, and Google's own deployment flow grants
 * the permission.
 *
 * IMPORTANT - the contract is a GET, not a POST. Google refuses to forward anonymous
 * POST bodies to a web app (the 302 to the echo endpoint eats them), while a GET
 * executes cleanly. The site therefore builds a URL like
 *   /exec?secret=...&to=...&subject=...&html=...
 * The emails are short enough that URL length is never a problem, and the secret is
 * a header in spirit, just spelled as a parameter.
 *
 * Setup (ten minutes, once):
 *
 *   1. Open https://script.google.com (signed in as ampworkshop.business@gmail.com).
 *   2. New project -> name it "Amp Workshop mail relay".
 *   3. Replace the empty Code.gs with this file's contents, exactly.
 *   4. Project Settings -> Script Properties -> add:
 *        RELAY_TOKEN  = a long random string  (the site must send the same value)
 *   5. Deploy -> New deployment -> type "Web app":
 *        Execute as: Me
 *        Who has access: Anyone
 *      The deployment URL ends in /exec - that is the site's GMAIL_RELAY_URL.
 *   6. Google will ask to authorize Gmail sending - approve it. "Anyone" is not as
 *      open as it sounds: nothing sends without the RELAY_TOKEN, which only the
 *      website holds. Rotate it by editing the Script Property and redeploying.
 *
 * On the website side (see docs/DEPLOYMENT.md):
 *
 *   wrangler pages secret put GMAIL_RELAY_URL    # the /exec URL
 *   wrangler pages secret put GMAIL_RELAY_TOKEN   # the same RELAY_TOKEN value
 *
 * Then redeploy - a Pages secret only reaches deployments that start after it is set.
 */

var RELAY = function () {
  var token = PropertiesService.getScriptProperties().getProperty("RELAY_TOKEN") || "";
  return {
    token: token,
    reply: function (body) {
      return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
        ContentService.MimeType.JSON
      );
    },
    send: function (secret, to, subject, html) {
      return this.sendText(secret, to, subject, html, "");
    },
    /* The text part is not a formality: spam filters penalize HTML-only mail, and some
       readers open mail with rendering off. Same token, same fields, one more part. */
    sendText: function (secret, to, subject, html, text) {
      if (!token || secret !== token) return this.reply({ ok: false, error: "not authorized" });
      if (!to || !subject || !html) return this.reply({ ok: false, error: "missing field" });
      GmailApp.sendEmail(to, subject, text || stripTags(html), {
        htmlBody: html,
        name: "Amp Workshop",
        replyTo: "ampworkshop.business@gmail.com"
      });
      return this.reply({ ok: true });
    }
  };
};

/* A rough plain-text fallback if a caller sends HTML only. */
function stripTags(html) {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
}

/** The path the website calls: everything arrives as URL parameters on a GET. */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.secret) {
    /* A browser hitting the URL by accident gets a quiet answer, not an error page. */
    return ContentService.createTextOutput("ok").setMimeType(ContentService.MimeType.TEXT);
  }
  try {
    /* No decode here on purpose: Apps Script hands parameters over already decoded,
       and decoding again throws "URI malformed" the first time an email body contains
       a percent sign - which both of this site's emails do ("15% off the visit fee"). */
    /* The plain-text twin rides along too: spam filters penalize HTML-only mail. */
    return RELAY().sendText(p.secret, p.to, p.subject, p.html || "", p.text || "");
  } catch (err) {
    return RELAY().reply({ ok: false, error: String(err) });
  }
}

/** Kept for callers that can still reach a POST (OAuth-authenticated, internal tools). */
function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents);
    return RELAY().send(p.secret, p.to, p.subject, p.html);
  } catch (err) {
    return RELAY().reply({ ok: false, error: String(err) });
  }
}
