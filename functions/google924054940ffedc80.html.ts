/**
 * Search Console ownership verification, served from a Function on the exact
 * requested path.
 *
 * Cloudflare Pages normalises a static `file.html` into `/file` with a 308. Google's
 * HTML-file verifier reads the response at the literal URL and treats a redirect as
 * wrong content. A Function owns the route before that normalisation runs, so the
 * verification token is returned at `/google924054940ffedc80.html` with a plain 200.
 */
export const onRequestGet: PagesFunction = async () =>
  new Response("google-site-verification: google924054940ffedc80.html", {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
