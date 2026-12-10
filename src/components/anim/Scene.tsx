import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import type { AnimationKey } from "../../data/types";
import type { BuildRigSpec, SceneProps } from "./types";
import { BareScene } from "./kit";
import { getPrefs, subscribe } from "../../lib/prefs";
import { BatteryPack, CircuitFlow, ConnectorCorrosion, Thermal, VoltageSag } from "./power";
import { HubMotor, SensorRing, SignalTrace } from "./drive";
import { BrakeHydraulic, DisplayMock, RotorRub } from "./mech";
import { BluetoothLink, ConfigParams, ControllerBoard, CurrentLimits } from "./control";
import { BearingPlay, ErrorCode, ForkDamping, SteeringLoad } from "./ride";
import { Wheelie } from "./hero";
import { AxleSocket } from "./workshop";
import { ThrottleTwist } from "./throttle";
import { BuildRig } from "./rig";
import { TuneGears } from "./tune";

const registry: Record<AnimationKey, (p: SceneProps) => JSX.Element> = {
  wheelie: Wheelie,
  "battery-pack": BatteryPack,
  "voltage-sag": VoltageSag,
  "circuit-flow": CircuitFlow,
  "connector-corrosion": ConnectorCorrosion,
  thermal: Thermal,
  "hub-motor": HubMotor,
  "sensor-ring": SensorRing,
  "signal-trace": SignalTrace,
  "brake-hydraulic": BrakeHydraulic,
  "rotor-rub": RotorRub,
  "display-mock": DisplayMock,
  "controller-board": ControllerBoard,
  "current-limits": CurrentLimits,
  "config-params": ConfigParams,
  "bluetooth-link": BluetoothLink,
  "fork-damping": ForkDamping,
  "steering-load": SteeringLoad,
  "bearing-play": BearingPlay,
  "error-code": ErrorCode,
  "axle-socket": AxleSocket,
  "throttle-twist": ThrottleTwist,
  "build-rig": BuildRig,
  "tune-gears": TuneGears,
};

/**
 * Which variant of a scene illustrates a given cause.
 *
 * Scenes take a `fault` string that moves the highlight, and the ids are authored
 * alongside the content, so this is the one place that has to know both. A cause
 * that isn't listed still gets its scene - just the neutral framing.
 */
const SCENE_FAULT: Record<string, string> = {
  "weak-group": "weak-group",
  "cutoff-voltage": "cutoff-high",
  "battery-current-low": "battery-capped",
  "phase-limit": "phase-capped",
  "adapter-fault": "port-dead",
  "port-wiring": "port-dead",
  "second-holder": "held-by-other",
  "phone-permission": "no-advertise",
  "board-dead": "mosfet",
};

export function sceneFault(causeId: string): string | undefined {
  return SCENE_FAULT[causeId];
}

export function Scene({
  animation,
  fault,
  label,
  compact,
  className = "",
  maxWidth,
  bare,
  thumb,
  rig,
  motorKind,
  sprocketRatio,
  tireTexture,
  tireDiameterIn,
  batteryAmps,
  phaseAmps,
  weightLb,
  speedMph,
  throttleSpin,
}: {
  animation: AnimationKey;
  fault?: string;
  label?: string;
  /** Start with the control strip collapsed - for grids and wizard cards. */
  compact?: boolean;
  className?: string;
  /**
   * Cap the drawn width. A scene is authored in a 320x200 viewBox, so it has no
   * size of its own beyond that ratio and scales to whatever container it lands in -
   * which inside a full-width article on a desktop is a drawing half a metre tall.
   * It still carries an intrinsic *minimum*, which is what `.amp-thumb` in `index.css`
   * pins down.
   */
  maxWidth?: number;
  /**
   * Preview mode: drawing only, no control strip, and SMIL paused while off screen.
   *
   * The pausing has to go through `pauseAnimations()`. These scenes animate with
   * SMIL, not CSS, so `prefers-reduced-motion` and `animation-play-state` have no
   * effect on them - a still frame here is a call, not a stylesheet rule.
   */
  bare?: boolean;
  /**
   * Full-bleed art strip: the drawing cropped to its middle band instead of shown
   * whole. The band itself is set in CSS by aspect ratio.
   *
   * A scene is authored 320x200, so a strip shorter than width/1.6 cannot show all of
   * it. It gets cropped rather than shrunk: what survives is the mechanism in the
   * middle, and what is lost is the caption - which the card already says in its own
   * words underneath.
   */
  thumb?: boolean;
  /** The parts a live drawing is built from - only `build-rig` reads it. */
  rig?: BuildRigSpec;
  /** Motor kind for the tuning lab animation: hub motors grow the wheel, mid-drives shift the sprocket. */
  motorKind?: "hub-dd" | "hub-geared" | "mid";
  /** Sprocket ratio for the tuning lab animation - scales the outer ring radius. */
  sprocketRatio?: number;
  /** Tire texture for the tuning lab animation - changes the wheel's visual tread pattern. */
  tireTexture?: string;
  /** Tire diameter in inches for the tuning lab animation - scales the wheel size. */
  tireDiameterIn?: number;
  /** Battery amps for thermal visualization - higher amps = more heat glow. */
  batteryAmps?: number;
  /** Phase amps for thermal visualization - higher amps = more heat on motor/sprocket. */
  phaseAmps?: number;
  /** Weight for suspension compression visualization. */
  weightLb?: number;
  /** Speed in mph for the tune lab speedometer display. */
  speedMph?: number;
  /** How far the floating throttle grip is open, 0-100 - only `tune-gears` reads it. */
  throttleSpin?: number;
}) {
  const box = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  const Comp = registry[animation];
  const mode = useMemo(() => ({ bare: !!bare, visible }), [bare, visible]);

  /*
   * Cropping is an attribute, not a stylesheet rule, so the strip sets it here rather
   * than in the nineteen scene files that would otherwise each need a `thumb` prop.
   */
  useEffect(() => {
    if (!thumb || !box.current) return;
    for (const svg of Array.from(box.current.querySelectorAll<SVGSVGElement>("svg"))) {
      svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
    }
  }, [thumb, animation, fault]);

  // Hide decorative SVG text from screen readers - the aria-label on the SVG is the accessible name
  useEffect(() => {
    if (!box.current) return;
    for (const svg of Array.from(box.current.querySelectorAll<SVGSVGElement>("svg"))) {
      svg.setAttribute("focusable", "false");
      // Hide all text elements inside from screen readers
      for (const text of Array.from(svg.querySelectorAll("text"))) {
        text.setAttribute("aria-hidden", "true");
      }
    }
  }, [animation, fault]);

  useEffect(() => {
    if (!bare || typeof IntersectionObserver === "undefined") return;
    const host = box.current;
    if (!host) return;

    /** A frame with nothing moving in it is the honest preview of a still scene. */
    const still = () =>
      (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) ||
      getPrefs().motion === "off";
    const art = () => Array.from(host.querySelectorAll<SVGSVGElement>("svg"));
    const set = (run: boolean) => {
      setVisible(run);
      for (const svg of art()) {
        if (run && !still()) svg.unpauseAnimations();
        else svg.pauseAnimations();
      }
    };

    /* Paused first, and off screen until the observer says otherwise. */
    set(false);
    let onScreen = false;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          onScreen = entry.isIntersecting;
          set(onScreen);
        }
      },
      { threshold: 0.2 },
    );
    io.observe(host);
    /*
     * Re-apply the last verdict rather than always pausing: switching motion off
     * stops what is on screen, and switching it back restarts it without making the
     * reader scroll to nudge the observer.
     */
    const off = subscribe(() => set(onScreen));

    return () => {
      io.disconnect();
      off();
    };
  }, [bare]);

  if (!Comp) return null;
  return (
    <BareScene.Provider value={mode}>
      <figure
        ref={box}
        className={`${thumb ? "amp-thumb" : "panel-flat"}${bare ? " amp-bare" : ""} ${className}`}
        /*
         * `pauseAnimations()` cannot reach the parts of a scene drawn from the shared
         * CSS keyframes, so the same verdict goes out as an attribute and `index.css`
         * stills those. Absent rather than "on" for an opened scene: a drawing the
         * reader is looking at has nothing to pause.
         */
        data-run={bare ? (visible ? "on" : "off") : undefined}
        style={{ background: "var(--well-deep)", maxWidth }}
      >
        {/* remounting on a new fault resets the controls to the authored state */}
        <Comp key={fault ?? "neutral"} fault={fault} label={label ?? animation} compact={compact} rig={rig} motorKind={motorKind} sprocketRatio={sprocketRatio} tireTexture={tireTexture} tireDiameterIn={tireDiameterIn} batteryAmps={batteryAmps} phaseAmps={phaseAmps} weightLb={weightLb} speedMph={speedMph} throttleSpin={throttleSpin} />
      </figure>
    </BareScene.Provider>
  );
}

export type { SceneProps };
