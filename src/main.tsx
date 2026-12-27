import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { loadPage } from "./App";
import "./index.css";
import "./styles/motion.css";
import "./styles/shell.css";
import "./styles/home.css";
import "./styles/night-city.css";
import "./styles/read.css";
import "./styles/discover.css";
import "./styles/labs.css";
import "./styles/flow.css";
import "./styles/reviews.css";
import "./styles/design-system.css";
import "./styles/refine.css";
import "./styles/drawer.css";
import "./styles/rating.css";
import "./styles/opening.css";
import "./styles/atelier.css";
import "./styles/neon.css";
import "./styles/club.css";
import "./styles/fault.css";

/**
 * The build writes a full static page into `#root` (scripts/prerender.mjs) for
 * crawlers, link previews and people with JavaScript off. React replaces that markup
 * rather than hydrating it: the entitlement flag reads `localStorage`, `useId()`
 * differs between passes, and the animation scenes seed from the clock, so hydration
 * would report mismatches and re-render anyway.
 *
 * The route's component is handed to `App` already loaded so the first render cannot
 * suspend. Awaiting the module alone was not enough - `lazy()` returns a fresh
 * promise on its first call, which committed the "loading…" panel over the
 * pre-rendered article for ~300ms even on a warm cache, and longer on a phone.
 *
 * Published content edits (the /dev panel → KV) arrive after the first paint, never
 * before it. The overlay is a network round trip, and no visitor who clicked a search
 * result should wait on the owner's database to see an answer. The page renders from
 * the values compiled into the bundle, then a second `render` commits the store only
 * when it disagrees - so an edit published while a tab was open shows up on the next
 * load a few hundred milliseconds in, which is invisible, and an unreachable store
 * simply leaves the bundle's own text on screen.
 */
async function mount() {
  const [eager, store] = await Promise.all([
    loadPage(window.location.pathname).catch(() => undefined),
    import("./dev/store"),
  ]);

  // Same tab, second page: the overlay this tab already fetched goes on synchronously,
  // so navigating from an edited page to another one shows no flicker of old wording.
  // Staged-but-unpublished edits go on too, but only while the panel is unlocked, so a
  // visitor never sees a draft and the owner never loses one to a reload.
  store.applyCached();
  store.applyDraft();

  const root = createRoot(document.getElementById("root")!);
  const tree = () => (
    <StrictMode>
      <App eager={eager} />
    </StrictMode>
  );
  root.render(tree());

  const { applied, rejected } = await store.loadLiveContent();
  if (import.meta.env.DEV && (applied || rejected.length)) {
    console.info("[amp] published overlay:", applied, "applied", rejected.length ? `rejected ${rejected}` : "");
  }
  if (applied > 0) root.render(tree());
}

void mount();
