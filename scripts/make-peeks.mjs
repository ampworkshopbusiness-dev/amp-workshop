/**
 * Takes the small pictures shown when you hover an option in the garage.
 *
 *   npm run peeks            every picture
 *   npm run peeks seatId     one list
 *
 * Writes `public/img/peeks/<list>-<id>.webp`, shot from the site's own 3D bike. Not part of the
 * build: run it after changing the bike or adding an option. Needs Playwright with Chromium,
 * which the site itself does not, so it is not in package.json.
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

let chromium;
for (const from of [import.meta.url, "/opt/"]) {
  try {
    ({ chromium } = createRequire(from)("playwright"));
    break;
  } catch {
    /* Try the next place. */
  }
}
if (!chromium) throw new Error("Install Playwright first: npx playwright install chromium");

const only = process.argv.slice(2);
const server = await createServer({ logLevel: "error", server: { port: 4188, host: "127.0.0.1" } });
await server.listen();
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
mkdirSync("public/img/peeks", { recursive: true });
try {
  const open = async () => {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.log("page error:", e.message.slice(0, 200)));
    await page.route("**/__peeks", (r) => r.fulfill({ contentType: "text/html", body: '<script type="module" src="/scripts/peeks/shoot.ts"></script>' }));
    await page.goto("http://127.0.0.1:4188/__peeks");
    await page.waitForFunction(() => window.shoot, null, { timeout: 60000 });
    return page;
  };
  const pages = [await open(), await open()];
  const shots = (await pages[0].evaluate(() => window.shots)).map((s, i) => ({ ...s, i })).filter((s) => !only.length || only.includes(s.kind));
  let bytes = 0;
  let next = 0;
  await Promise.all(
    pages.map(async (page) => {
      while (next < shots.length) {
        const s = shots[next++];
        const data = Buffer.from((await page.evaluate((i) => window.shoot(i), s.i)).split(",")[1], "base64");
        writeFileSync(`public${s.file}`, data);
        bytes += data.length;
      }
    }),
  );
  console.log(`${shots.length} pictures, ${Math.round(bytes / 1024)} KB`);
} finally {
  await browser.close();
  await server.close();
}
