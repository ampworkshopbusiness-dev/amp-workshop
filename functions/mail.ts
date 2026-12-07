import { type Env } from "./lib";

/**
 * The shop's own emails, sent through the owner's Gmail.
 *
 * Pages Functions cannot speak SMTP, and the site owns no mail domain, so the sending
 * happens in an Apps Script web app deployed from the shop's own Google account - it
 * is the one thing allowed to call `GmailApp.sendEmail` from this address. The relay
 * answers only with the relay token in the request, which never reaches the browser.
 *
 * The call is a GET, not a POST, on purpose: Google refuses to forward anonymous POST
 * bodies to an Apps Script web app (the 302 to its echo endpoint eats them), while a
 * GET executes cleanly end to end. The token rides as a URL parameter, which is a
 * header in spirit; these emails are a couple of kilobytes, far under any URL limit.
 *
 * Failures are deliberately quiet in the caller: a mail relay outage must not fail a
 * webhook that has just recorded a payment, and Stripe is the record for money
 * either way.
 */
export interface ShopEmail {
  to: string;
  subject: string;
  html: string;
}

export async function sendMail(env: Env, mail: ShopEmail): Promise<boolean> {
  const relay = env.GMAIL_RELAY_URL;
  if (!relay || !env.GMAIL_RELAY_TOKEN || !mail.to) return false;
  try {
    const url = new URL(relay);
    url.searchParams.set("secret", env.GMAIL_RELAY_TOKEN);
    url.searchParams.set("to", mail.to);
    url.searchParams.set("subject", mail.subject);
    /* A safety margin under URL limits, well above anything these emails reach. */
    url.searchParams.set("html", mail.html.slice(0, 6000));
    const res = await fetch(url.toString(), {
      method: "GET",
      redirect: "follow",
      headers: { accept: "application/json" },
    });
    if (!res.ok) return false;
    /* The relay reports its own failures inside a 200, so the body is the verdict. */
    try {
      const out = (await res.json()) as { ok?: boolean };
      return out.ok === true;
    } catch {
      return false;
    }
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------- the two mails */

/** Everything the buyer needs within an hour of paying, in one screen. */
export function confirmationEmail(origin: string, plan: string, amount: number, currency: string): string {
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "usd" }).format(
    (amount || 0) / 100,
  );
  const labour = plan === "yearly" ? "12% off labour" : "10% off labour";
  return `<!doctype html>
<body style="margin:0;padding:24px;background:#f4f4f2;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1c1c1a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;border:1px solid #e4e4e0;overflow:hidden">
    <div style="padding:20px 24px;border-bottom:1px solid #e4e4e0;font-weight:700;font-size:15px">Amp Workshop</div>
    <div style="padding:24px">
      <h1 style="margin:0 0 10px;font-size:19px">Your membership is active</h1>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6">Payment received: <strong>${money}</strong> for the <strong>${plan}</strong> plan. Every paid teardown on the site is open to you now, plus ${labour} on any repair and email replies on your own diagnosis.</p>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6"><a href="${origin}/account" style="color:#1a7f37">Your account page</a> shows the plan, the renewal date, and the cancel and switch buttons. Nothing else is charged until the renewal.</p>
      <p style="margin:0;font-size:12.5px;line-height:1.6;color:#6b6b66">Stripe sends the receipt and every renewal invoice separately, so there is a paper trail for each payment. Reply to this email if anything looks wrong.</p>
    </div>
  </div>
</body>`;
}

/** The one-time hello: what a new member should click first. */
export function welcomeEmail(origin: string): string {
  return `<!doctype html>
<body style="margin:0;padding:24px;background:#f4f4f2;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1c1c1a;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;border:1px solid #e4e4e0;overflow:hidden">
    <div style="padding:20px 24px;border-bottom:1px solid #e4e4e0;font-weight:700;font-size:15px">Amp Workshop</div>
    <div style="padding:24px">
      <h1 style="margin:0 0 10px;font-size:19px">Welcome to the bench</h1>
      <p style="margin:0 0 14px;font-size:14px;line-height:1.6">Thanks for joining. Three things worth a minute:</p>
      <ol style="margin:0 0 14px;padding-left:22px;font-size:14px;line-height:1.8">
        <li><a href="${origin}/diagnose" style="color:#1a7f37">Diagnose your bike</a> as always - the paid steps inside each guide are open to you now.</li>
        <li><a href="${origin}/account" style="color:#1a7f37">Your account page</a> holds the plan, the renewal date, cancel and switch. On a new computer, sign in there with Google and your membership follows you.</li>
        <li>Hit a wall mid-repair? Reply to this email with what you measured and I will answer.</li>
      </ol>
      <p style="margin:0;font-size:12.5px;line-height:1.6;color:#6b6b66">One person runs this site. Emails are answered in the evening, Pacific time.</p>
    </div>
  </div>
</body>`;
}
