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
 *   6. Google will ask to authorize Gmail sending - approve it. "Anyone" here is not
 *      as bad as it sounds: nothing sends without the RELAY_TOKEN, which only the
 *      website holds. Rotate it by editing the Script Property and redeploying.
 *
 * On the website side (see docs/DEPLOYMENT.md):
 *
 *   wrangler pages secret put GMAIL_RELAY_URL   # the /exec URL
 *   wrangler pages secret put GMAIL_RELAY_TOKEN  # the same RELAY_TOKEN value
 *
 * Then redeploy - a Pages secret only reaches deployments that start after it is set.
 */

function doPost(e) {
  var out = function (body, ok) {
    return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
      ContentService.MimeType.JSON
    );
  };

  try {
    var mail = JSON.parse(e.postData.contents);
    var token = PropertiesService.getScriptProperties().getProperty("RELAY_TOKEN") || "";

    if (!token || mail.secret !== token) {
      return out({ ok: false, error: "not authorized" }, false);
    }
    if (!mail.to || !mail.subject || !mail.html) {
      return out({ ok: false, error: "missing field" }, false);
    }

    GmailApp.sendEmail(mail.to, mail.subject, "", {
      htmlBody: mail.html,
      name: "Amp Workshop",
      replyTo: "ampworkshop.business@gmail.com"
    });
    return out({ ok: true }, true);
  } catch (err) {
    return out({ ok: false, error: String(err) }, false);
  }
}

/* So a browser hitting the URL by accident gets a quiet answer, not an error page. */
function doGet() {
  return ContentService.createTextOutput("ok").setMimeType(ContentService.MimeType.TEXT);
}
