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
 * The design below is word formatting first - bold figures, italic warmth, a size
 * ramp - because that is what makes an email feel written rather than generated. Every
 * style is inline (email clients discard stylesheets), the layout is tables (Outlook
 * requires them), and the palette is the site's own so a receipt from Stripe and a
 * note from the shop read as one voice. Failures are deliberately quiet in the
 * caller: a mail relay outage must not fail a webhook that has just recorded a
 * payment, and Stripe is the record for money either way.
 */
export interface ShopEmail {
  to: string;
  subject: string;
  /** The plain-text twin: spam filters penalize HTML-only mail. */
  text: string;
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
    url.searchParams.set("text", mail.text.slice(0, 2000));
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

/* ------------------------------------------------------------------ the shell */

/** The site's own palette, hardcoded because an email cannot read the stylesheet. */
const COLORS = {
  bg: "#05090b",
  panel: "#0e1519",
  edge: "#1e2b31",
  text: "#e6f1f0",
  muted: "#8fa5a9",
  /* `volt` is the accent, not the green: the site aliases `--volt: var(--accent)` and the owner set
     the default accent to blue on 2026-12-18, so the lead email has to follow the same value or the
     confirmation a rider gets disagrees with the page that sent it. `onVolt` is `--on-accent`. */
  volt: "#60a5fa",
  onVolt: "#08090c",
};

/* The brand mark, small-size cut. Painted as two solid paths rather than a knockout:
   email clients are the one place an even-odd hole cannot be trusted to show the right colour. */
const BOLT =
  '<svg width="18" height="18" viewBox="0 0 64 64" style="vertical-align:-3px">' +
  '<path d="M4 32 18 8h28l14 24-14 24H18z" fill="' +
  COLORS.volt +
  '"/><path d="M34.16 10.4 19.04 36.32 28.76 36.32 25.52 53.6 44.96 25.52 34.16 25.52 38.48 10.4Z" fill="' +
  COLORS.panel +
  '"/></svg>';

/**
 * One shared frame: hidden preview line, a branded header, the body, and a footer that
 * says why the email arrived. Inline styles and table layout only.
 */
function emailShell(preheader: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>Amp Workshop</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.bg};">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${COLORS.bg};">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bg};">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="540" cellpadding="0" cellspacing="0" style="width:100%;max-width:540px;">

<tr><td style="background:${COLORS.panel};border:1px solid ${COLORS.edge};border-bottom:0;border-radius:14px 14px 0 0;padding:18px 24px;">
<span style="font-size:15px;font-weight:700;color:${COLORS.text};letter-spacing:-0.01em;">${BOLT}&nbsp; Amp Workshop</span>
</td></tr>

<tr><td style="background:${COLORS.panel};border-left:1px solid ${COLORS.edge};border-right:1px solid ${COLORS.edge};padding:28px 26px 10px;">
${bodyHtml}
</td></tr>

<tr><td style="background:${COLORS.panel};border:1px solid ${COLORS.edge};border-top:0;border-radius:0 0 14px 14px;padding:0 26px;">
<div style="height:1px;background:${COLORS.edge};margin:0 -26px 14px;"></div>
<p style="margin:0 0 4px;font-size:12px;line-height:1.6;color:${COLORS.muted};text-align:center;">
Amp Workshop &middot; <a href="https://ampworkshop.pages.dev" style="color:${COLORS.muted};text-decoration:underline;">ampworkshop.pages.dev</a> &middot; reply reaches a person
</p>
<p style="margin:0 0 18px;font-size:11.5px;line-height:1.6;color:${COLORS.muted};text-align:center;opacity:0.75;">
You are receiving this because a membership was bought with this email address.
</p>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

/** The rounded action button, as the one table Outlook cannot mangle. */
function emailButton(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px auto 8px;">
<tr><td style="background:${COLORS.volt};border-radius:10px;">
<a href="${href}" style="display:inline-block;padding:12px 26px;font-size:14.5px;font-weight:700;color:${COLORS.onVolt};text-decoration:none;border-radius:10px;">${label}</a>
</td></tr>
</table>`;
}

/** A summary row pair, for the numbers a buyer scans for. */
function row(label: string, value: string): string {
  return `<tr>
<td style="padding:7px 0;font-size:13.5px;color:${COLORS.muted};">${label}</td>
<td align="right" style="padding:7px 0;font-size:13.5px;font-weight:700;color:${COLORS.text};">${value}</td>
</tr>`;
}

/* ------------------------------------------------------------- the two mails */

/** Everything the buyer needs within an hour of paying, in one screen. */
export function confirmationEmail(
  origin: string,
  plan: string,
  amount: number,
  currency: string,
  code = "",
): { html: string; text: string } {
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "usd" }).format(
    (amount || 0) / 100,
  );
  const planName = plan === "yearly" ? "Yearly" : "Monthly";
  const visitDiscount = plan === "yearly" ? "15% off the visit fee" : "10% off the visit fee";

  const body = `
<p style="margin:0 0 6px;font-size:13px;font-weight:700;letter-spacing:0.09em;text-transform:uppercase;color:${COLORS.volt};">Payment received</p>
<h1 style="margin:0 0 14px;font-size:26px;line-height:1.25;color:${COLORS.text};font-weight:800;letter-spacing:-0.02em;">Your membership is active</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:${COLORS.text};">
<strong style="color:${COLORS.volt};font-size:16px;">${money}</strong> for the <strong>${planName}</strong> plan.
Every paid teardown on the site is open to you now, plus <strong>${visitDiscount}</strong> on a mobile repair and <em>email replies</em> on your own diagnosis.
</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 6px;border:1px solid ${COLORS.edge};border-radius:10px;padding:6px 14px;">
${row("Plan", planName)}
${row("Amount", money)}
${code ? row("Looks code", code) : ""}
${row("Status", '<span style="color:' + COLORS.volt + ';">Active</span>')}
</table>

${code ? `<p style="margin:14px 0 0;font-size:14px;line-height:1.7;color:${COLORS.text};">Type the looks code in the garage under Looks or Skins to open every color, finish and skin. It works while your membership is active.</p>` : ""}

${emailButton(`${origin}/account`, "Open your account")}

<p style="margin:16px 0 16px;font-size:13px;line-height:1.7;color:${COLORS.muted};">
Stripe sends the card receipt and every renewal invoice separately, so each payment has its own paper trail.
<em>Cancel any time from the account page</em> - access runs to the end of what you paid for.
</p>`;

  return {
    html: emailShell(
      `Your ${planName} membership is active - every paid guide just unlocked.`,
      body,
    ),
    text: [
      `Your membership is active.`,
      ``,
      `${money} for the ${planName} plan. Every paid teardown on the site is open to you now, plus ${visitDiscount} on a mobile repair and email replies on your own diagnosis.`,
      ``,
      ...(code ? [`Your looks code: ${code}. Type it in the garage under Looks or Skins to open every color, finish and skin. It works while your membership is active.`, ``] : []),
      `Open your account: ${origin}/account`,
      ``,
      `Stripe sends the card receipt and every renewal invoice separately. Cancel any time from the account page - access runs to the end of what you paid for.`,
    ].join("\n"),
  };
}

/** The one-time hello. `member` says which promise is honest: a buyer has unlocked
 *  everything, a signer-upper has an account and a free diagnosis, nothing more. */
export function welcomeEmail(origin: string, member = true): { html: string; text: string } {
  const steps = member
    ? [
        { lead: "Diagnose your bike", rest: "as always - the paid steps inside every guide are open to you now." },
        { lead: "Your account page", rest: "runs the membership: plan, renewal date, cancel or switch. On a new computer, sign in with Google and it follows you." },
        { lead: "Hit a wall mid-repair?", rest: "Reply to this email with what you measured and I&rsquo;ll answer." },
      ]
    : [
        { lead: "Diagnose your bike", rest: "the free half walks any symptom, question by question - it always has." },
        { lead: "The membership", rest: "is there when a job needs the teardown: every paid guide, 10% off the visit fee (15% on yearly), and replies from this bench. $12 a month or $99 a year, cancel any time." },
        { lead: "This email is your key", rest: "sign in with it on any device and the account page knows you." },
      ];
  const cta = member ? "Show me around" : "See the membership";
  const ctaHref = member ? `${origin}/account` : `${origin}/passes`;

  const step = (n: number, lead: string, rest: string) =>
    `<tr>
<td style="width:34px;vertical-align:top;padding:10px 12px 10px 0;">
<span style="display:inline-block;width:26px;height:26px;border-radius:999px;background:${COLORS.volt};color:${COLORS.onVolt};font-size:13px;font-weight:800;line-height:26px;text-align:center;">${n}</span>
</td>
<td style="vertical-align:top;padding:12px 0;font-size:14.5px;line-height:1.7;color:${COLORS.text};">
<strong>${lead}</strong> <span style="color:${COLORS.muted};">${rest}</span>
</td>
</tr>`;

  const body = `
<p style="margin:0 0 6px;font-size:13px;font-weight:700;letter-spacing:0.09em;text-transform:uppercase;color:${COLORS.volt};">From the bench</p>
<h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;color:${COLORS.text};font-weight:800;letter-spacing:-0.02em;">Welcome to the bench</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:${COLORS.text};">
Thanks for joining. <em>Three things worth a minute:</em>
</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${steps.map((s, i) => step(i + 1, s.lead, s.rest)).join("\n")}
</table>

${emailButton(ctaHref, cta)}

<p style="margin:16px 0 16px;font-size:13px;line-height:1.7;color:${COLORS.muted};">
<em>One person runs this site.</em> Emails are answered in the evening, Pacific time.
</p>`;

  return {
    html: emailShell("Three things worth a minute, new member.", body),
    text: [
      `Welcome to the bench.`,
      ``,
      member
        ? `Thanks for joining. Three things worth a minute:`
        : `Thanks for signing up. Three things worth a minute:`,
      ``,
      ...steps.map(
        (s, i) => `${i + 1}. ${s.lead.replace(/\?$/, "")} ${s.rest.replace(/&rsquo;/g, "'")}`,
      ),
      ``,
      `${cta}: ${ctaHref}`,
      ``,
      `One person runs this site. Emails are answered in the evening, Pacific time.`,
    ].join("\n"),
  };
}
