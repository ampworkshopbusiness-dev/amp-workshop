/**
 * The depth wrappers: `<DepthGroup>`, `<DepthLayer>`, `<Tilt>`.
 *
 * Page authors should not have to know that parallax is a damped pointer sample written onto
 * custom properties, or that `src/styles/fx.css` is what turns those into a transform. They should
 * write the stack they mean. So these three components hold the whole contract:
 *
 *   `<DepthGroup>` owns one driver and one `IntersectionObserver` for everything inside it, and
 *   carries the stack's `--fx-sy`. `<DepthLayer>` is one plate in that stack. `<Tilt>` is the
 *   single-element case, in cursor-relative space, gated on hover so a page of twelve cards costs
 *   nothing until the reader points at one.
 *
 * Why a group instead of twelve independent layers: one integrator means the plates cannot drift
 * out of phase with each other, and one visibility watch means a hero stops as a unit rather than
 * twelve observers each deciding separately. Plates registered before the driver exists are queued
 * and connected when it is built, because React runs child effects first — the naive version
 * silently drops every plate on the first pass.
 *
 * Two rules this file keeps, from the locked kernel:
 *
 * 1. IT NEVER WRITES A TRANSFORM. These components set `--fx-*` numbers and the class that reads
 *    them (`.fx-depth`, `.fx-tilt`). How far a plate throws stays a stylesheet value, so the site's
 *    depth is tuned in one file. `dist` exists for the case where one stack needs its own number;
 *    leaving it off means the sheet wins.
 * 2. NOTHING MOVES UNLESS THE POLICY ALLOWS IT. `useDepth` returns a dead handle when
 *    `tier() === "still"`, so reduced motion and `html[data-motion="off"]` leave the markup exactly
 *    as it was pre-rendered: no `--fx-*` properties at all, so `.fx-depth` resolves to its zero
 *    fallbacks and every plate sits in its finished position. `<Tilt>` never engages on a touch
 *    device, and the card is complete without it.
 *
 * Prerender safety: no `window`/`document` access at module scope or during render. Every DOM touch
 * is inside an effect, a ref callback, or an event handler, and the only attributes set during
 * render are plain `data-*` strings.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ElementType,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type RefObject,
} from "react";
import { useDepth, tiltWeight, type DepthHandle, type ParallaxLayer } from "../../lib/depth";

/* ------------------------------------------------------------------ *
 * Small plumbing.
 * ------------------------------------------------------------------ */

const NOOP = () => {};

/** Joins class names without inventing a utility vocabulary for the site. */
function join(...parts: (string | false | null | undefined)[]): string {
  return parts.filter((p): p is string => Boolean(p)).join(" ");
}

/**
 * A ref that stores the node for our effects *and* honours the caller's ref.
 *
 * React 19 lets a ref callback return its own cleanup, so the wrapper runs that rather than
 * dropping it. `onNode` is called last, so a registration sees a settled node.
 */
function useNodeRef<T extends HTMLElement>(
  outer?: Ref<T>,
  onNode?: (el: T | null) => void,
): { node: RefObject<T | null>; set: (el: T | null) => void } {
  const node = useRef<T | null>(null);
  const outerRef = useRef(outer);
  const cbRef = useRef(onNode);
  const clean = useRef<(() => void) | null>(null);
  outerRef.current = outer;
  cbRef.current = onNode;
  const set = useCallback((el: HTMLElement | null) => {
    const typed = el as T | null;
    if (typed === null) {
      clean.current?.();
      clean.current = null;
    }
    node.current = typed;
    const forwarded = outerRef.current;
    if (typeof forwarded === "function") {
      const returned = forwarded(typed);
      clean.current = typeof returned === "function" ? returned : null;
    } else if (forwarded) {
      forwarded.current = typed;
    }
    cbRef.current?.(typed);
  }, []);
  return { node, set };
}

/* ------------------------------------------------------------------ *
 * The stack: a group's driver plus the plates that want one.
 * ------------------------------------------------------------------ */

interface Stack {
  /** Null until the group's driver is built, which happens after every child effect has run. */
  driver: DepthHandle | null;
  /** Plates asking for a slot, in registration order. */
  layers: ParallaxLayer[];
  removers: Map<ParallaxLayer, () => void>;
  /** Register a plate, re-attaching it if its weights changed. Returns the remover. */
  use(layer: ParallaxLayer): () => void;
  /** Connect everything queued — called once the driver exists. */
  sync(): void;
  /** Drop every connection (the group is unmounting; the queue survives for a re-mount). */
  release(): void;
}

function createStack(): Stack {
  function connect(layer: ParallaxLayer): void {
    if (!stack.driver || !layer.el || stack.removers.has(layer)) return;
    stack.removers.set(layer, stack.driver.addLayer(layer));
  }
  function detach(layer: ParallaxLayer): void {
    stack.removers.get(layer)?.();
    stack.removers.delete(layer);
    const i = stack.layers.indexOf(layer);
    if (i >= 0) stack.layers.splice(i, 1);
  }
  const stack: Stack = {
    driver: null,
    layers: [],
    removers: new Map<ParallaxLayer, () => void>(),
    use(layer) {
      /* Detach first: the engine copies weights when a plate is added, so a re-render that changed
       * `px`/`py`/`scroll` has to re-register rather than mutate in place. */
      detach(layer);
      if (!layer.el) return NOOP;
      stack.layers.push(layer);
      connect(layer);
      return () => detach(layer);
    },
    sync() {
      for (const layer of stack.layers) connect(layer);
    },
    release() {
      for (const off of stack.removers.values()) off();
      stack.removers.clear();
      stack.driver = null;
    },
  };
  return stack;
}

const DepthContext = createContext<Stack | null>(null);

/* ------------------------------------------------------------------ *
 * <DepthGroup>
 * ------------------------------------------------------------------ */

export interface DepthGroupProps extends Omit<HTMLAttributes<HTMLElement>, "ref" | "className"> {
  /** Any container element. Defaults to `div`. */
  as?: ElementType;
  ref?: Ref<HTMLElement>;
  className?: string;
  /**
   * Stack depth in px, written as the inherited `--fx-kx`/`--fx-ky` on this container. Leave it off
   * and `fx.css` (or the page's own sheet) owns the distance, which is the better answer for
   * anything the site uses more than once.
   */
  dist?: number;
  /** Separate vertical throw. Defaults to `dist`. */
  distY?: number;
  /** How much of the stack's travel through the viewport folds into `--fx-py`. Default 0. */
  scroll?: number;
  /** Set false for a stack that must never follow the cursor. */
  pointer?: boolean;
  /** Pointer half-life in ms. Defaults to the driver's (`--amp-fast`, 130ms). */
  halfLife?: number;
  /** `3d` makes the container a real 3D parent so `.fx-lift` children separate from the plate. */
  mode?: "flat" | "3d";
  /** How far outside the viewport the stack still counts as seen. Default `160px 0px`. */
  rootMargin?: string;
}

/**
 * A bounded parallax stack: one driver, one visibility watch, one shared `--fx-sy`.
 *
 * Put it on the box that actually contains the artwork (`as="section"`, `className="nc-stage"`),
 * not on a wrapper added for the effect — an extra element in the tree is a layout change, and zero
 * layout shift is a hard rule here.
 */
export function DepthGroup(props: DepthGroupProps) {
  const {
    as,
    ref,
    children,
    className,
    style,
    dist,
    distY,
    scroll,
    pointer,
    halfLife,
    mode = "flat",
    rootMargin,
    ...rest
  } = props;

  const stack = useMemo(createStack, []);
  const { node, set } = useNodeRef<HTMLElement>(ref);

  /* The container carries the full signal, so a plate that declares no weights and merely has
   * `.fx-depth` inherits real motion instead of a constant. */
  const driver = useDepth(node, {
    kx: 1,
    ky: 1,
    scroll,
    dist,
    distY,
    pointer,
    halfLife,
    rootMargin,
    space: "viewport",
  });

  useEffect(() => {
    stack.driver = driver;
    stack.sync();
    return () => stack.release();
  }, [stack, driver]);

  const Tag = (as ?? "div") as "div";
  return (
    <DepthContext.Provider value={stack}>
      <Tag
        {...rest}
        ref={set}
        data-fx-depth="group"
        data-fx-depth-mode={mode}
        className={className}
        style={mode === "3d" ? { ...style, transformStyle: "preserve-3d" } : style}
      >
        {children}
      </Tag>
    </DepthContext.Provider>
  );
}

/* ------------------------------------------------------------------ *
 * <DepthLayer>
 * ------------------------------------------------------------------ */

export interface DepthLayerProps extends Omit<HTMLAttributes<HTMLElement>, "ref" | "className"> {
  as?: ElementType;
  ref?: Ref<HTMLElement>;
  className?: string;
  /**
   * Pointer weights, `-1..1` of the stack's throw. Negative leans against the rest of the stack —
   * a skyline that drifts opposite the road reads as two objects, not one decal.
   *
   * Omit them and the plate simply inherits the group's `--fx-px`/`--fx-py` and the sheet's
   * `--fx-kx`, which is all most backgrounds need.
   */
  px?: number;
  py?: number;
  /** Share of the stack's scroll travel folded into `--fx-py`. */
  scroll?: number;
  /** This plate's depth in px, overriding the stack's inherited `--fx-kx`. */
  dist?: number;
  /** Separate vertical throw. Defaults to `dist`. */
  distY?: number;
  /**
   * Add `.fx-depth` so the sheet applies the transform. Default true. Pass false for a plate that
   * already owns a transform (anything centred with `translate(-50%, …)`) — it still receives the
   * `--fx-*` numbers and composes them in its own rule.
   */
  fxClass?: boolean;
  /** Emitted as `data-fx-layer`, so a stylesheet can retune one named plate without touching JS. */
  name?: string;
}

/**
 * One plate in a stack.
 *
 * Inside a `<DepthGroup>` it registers with the group's integrator; with no group it drives itself.
 * The resting DOM is the finished DOM either way: numbers only arrive after hydration, and only
 * while the policy allows motion.
 *
 * Decorative by default — a plate with no children is `aria-hidden`. A plate that wraps content is
 * left alone, because a layer holding text or a link belongs to the reader, not to the effect.
 */
export function DepthLayer(props: DepthLayerProps) {
  const {
    as,
    ref,
    children,
    className,
    px,
    py,
    scroll,
    dist,
    distY,
    fxClass = true,
    name,
    "aria-hidden": ariaHidden,
    ...rest
  } = props;

  const stack = useContext(DepthContext);
  /* Does this plate ask for anything inheritance cannot give it? */
  const own = px !== undefined || py !== undefined || scroll !== undefined || dist !== undefined;
  const layer = useRef<ParallaxLayer>({ el: null });

  const { node, set } = useNodeRef<HTMLElement>(ref, (el) => {
    layer.current.el = el;
    if (!stack || !own) return;
    stack.use(layer.current);
  });

  useEffect(() => {
    const l = layer.current;
    l.kx = px;
    l.ky = py;
    l.scroll = scroll;
    l.kxPx = dist;
    l.kyPx = distY;
    if (!stack || !own || !l.el) return;
    const off = stack.use(l);
    return off;
  }, [stack, own, px, py, scroll, dist, distY]);

  /* Self-driving only when there is no ancestor group; otherwise the group owns this element and a
   * second driver would fight it for `--fx-px`. `enabled` keeps the hook order fixed. */
  useDepth(node, {
    enabled: stack === null,
    kx: px,
    ky: py,
    scroll,
    dist,
    distY,
    space: "viewport",
  });

  const decorative = children === undefined || children === null;
  const Tag = (as ?? "div") as "div";
  return (
    <Tag
      {...rest}
      ref={set}
      data-fx-depth="layer"
      data-fx-layer={name}
      aria-hidden={ariaHidden ?? (decorative ? true : undefined)}
      className={join(fxClass && "fx-depth", className)}
    >
      {children}
    </Tag>
  );
}

/* ------------------------------------------------------------------ *
 * <Tilt>
 * ------------------------------------------------------------------ */

/** `fx.css`'s `.fx-tilt` turns 3deg per unit of `--fx-px`; the degrees stay the sheet's number, so
 *  the conversion lives in the driver (`tiltWeight`) and is not restated here. */
const TILT_DEFAULT_DEG = 5;
const LIFT_DEFAULT_PX = 12;
/** The site's own ring, from `index.css` — legible in both themes, never a new colour. */
const FOCUS_RING = "var(--focus-ring)";
const FOCUS_OFFSET = "var(--focus-offset)";

export interface TiltProps extends Omit<HTMLAttributes<HTMLElement>, "ref" | "className"> {
  as?: ElementType;
  ref?: Ref<HTMLElement>;
  className?: string;
  /** Degrees of rotation at the furthest corner of the element. Clamped to 12. */
  max?: number;
  /** How far a `.fx-lift` child comes toward the reader while engaged, in px. 0 turns it off. */
  lift?: number;
  /** Add `.fx-tilt`. Default true; pass false to read `--fx-px`/`--fx-py`/`--fx-lift` yourself. */
  fxClass?: boolean;
}

/**
 * A card that turns toward the cursor.
 *
 * Cursor-relative, not viewport-relative: `space="element"` means the reader's position *inside*
 * the card drives it, so twelve cards do not lean in lockstep and a card at the screen edge still
 * answers. The driver is hover-gated, so it exists only between `pointerenter` and the frame where
 * the card has finished returning — and returning means `park()` removes the properties rather than
 * writing zeros, which leaves the transform exactly identity instead of a value that merely reads
 * as flat.
 *
 * Inert on touch (there is no cursor to follow, and the driver refuses to build). Under reduced
 * motion or `html[data-motion="off"]` it refuses too. A keyboard focus is not a tilt: the card
 * flattens and takes the site's `--focus-ring`, because an effect that fires on hover alone is
 * something a keyboard reader never gets to see.
 */
export function Tilt(props: TiltProps) {
  const {
    as,
    ref,
    children,
    className,
    max = TILT_DEFAULT_DEG,
    lift = LIFT_DEFAULT_PX,
    fxClass = true,
    onFocus,
    onBlur,
    onPointerEnter,
    onPointerLeave,
    ...rest
  } = props;

  /* `--fx-px` is unitless and `.fx-tilt` multiplies it by 3deg, so asking for `max` degrees is a
   * signal of `max / 3` units. The rotation constant stays the sheet's, in one place. */
  const units = tiltWeight(max);

  const hover = useRef(false);
  const focused = useRef(false);
  const { node, set } = useNodeRef<HTMLElement>(ref, (el) => {
    if (el === null) {
      hover.current = false;
      focused.current = false;
    }
  });

  const driver = useDepth(node, {
    gated: true,
    space: "element",
    kx: units,
    ky: units,
    lift,
    sy: false,
  });

  const state = (value: "idle" | "live" | "focus"): void => {
    node.current?.setAttribute("data-fx-tilt", value);
  };

  const Tag = (as ?? "div") as "div";
  return (
    <Tag
      {...rest}
      ref={set}
      data-fx-tilt="idle"
      className={join(fxClass && "fx-tilt", className)}
      onPointerEnter={(e: ReactPointerEvent<HTMLElement>) => {
        onPointerEnter?.(e);
        /* A finger is not a cursor: nothing to follow and no reason to composite. */
        if (e.pointerType === "touch" || focused.current || !driver.live()) return;
        hover.current = true;
        state("live");
        driver.engage(true);
      }}
      onPointerLeave={(e: ReactPointerEvent<HTMLElement>) => {
        onPointerLeave?.(e);
        if (e.pointerType === "touch") return;
        hover.current = false;
        state(focused.current ? "focus" : "idle");
        driver.engage(false);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        const el = node.current;
        if (!el) return;
        /* Only a keyboard focus earns the treatment; a clicked control is already being looked at. */
        let shown = true;
        try {
          shown = el.matches(":focus-visible") || el.querySelector(":focus-visible") !== null;
        } catch {
          shown = true;
        }
        if (!shown) return;
        focused.current = true;
        hover.current = false;
        state("focus");
        driver.engage(false);
        el.style.setProperty("outline", FOCUS_RING);
        el.style.setProperty("outline-offset", FOCUS_OFFSET);
      }}
      onBlur={(e) => {
        onBlur?.(e);
        focused.current = false;
        const el = node.current;
        el?.style.removeProperty("outline");
        el?.style.removeProperty("outline-offset");
        state(hover.current ? "live" : "idle");
        if (hover.current) driver.engage(true);
      }}
    >
      {children}
    </Tag>
  );
}
