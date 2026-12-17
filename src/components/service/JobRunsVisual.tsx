/**
 * The five beats of "How a job runs", each with its own drawing.
 *
 * The shared `Scene` component draws one motor/bike/circuit family per key; reusing those
 * here left several steps with the same picture under different words. These are five
 * distinct line drawings, one per authored step, so the visual matches the subtitle:
 *
 *   0  send the model, the problem and the ZIP
 *   1  the reply: what it is, and what confirming costs
 *   2  the handoff choice: mobile visit or curbside drop-off
 *   3  the clock starts on the bike, not on the trip or overnight storage
 *   4  repair or an honest no - and the notes stay with the rider
 *
 * Motion is transform/opacity only and switches off under reduced motion and the site's
 * Calm/Off motion setting, leaving a complete static drawing. No dependency, no canvas.
 */

const LABELS: Record<number, string> = {
  0: "A message with the bike model, the problem and the ZIP code, next to a map pin.",
  1: "A reply naming the fault and showing the cost to confirm it.",
  2: "Two routes: the mobile bench coming to the rider, or the bike dropped at the curb.",
  3: "A stopwatch that starts only once the bike is on the bench, with the trip and overnight hours outside the clock.",
  4: "A repair that ends in a fix or an honest no, with the job notes kept on a sheet.",
};

function Scene0() {
  return (
    <svg viewBox="0 0 220 150" role="img" aria-label={LABELS[0]} className="jr-svg">
      <rect x="26" y="22" width="108" height="96" rx="12" className="jr-line jr-panel" />
      <path d="M42 22v96" className="jr-line jr-soft" />
      <circle cx="34" cy="38" r="2.4" className="jr-dot" />
      <circle cx="34" cy="52" r="2.4" className="jr-dot jr-pulse" />
      <circle cx="34" cy="66" r="2.4" className="jr-dot jr-pulse2" />
      <path d="M54 42h62M54 58h48M54 74h56" className="jr-line" />
      <rect x="54" y="86" width="32" height="18" rx="5" className="jr-line jr-accent" />
      <text x="70" y="99" textAnchor="middle" className="jr-txt">ZIP</text>
      <g className="jr-pin">
        <path d="M166 24c-10 0-18 8-18 18 0 13 18 32 18 32s18-19 18-32c0-10-8-18-18-18Z" className="jr-line jr-accent" />
        <circle cx="166" cy="42" r="6" className="jr-line" />
      </g>
      <path d="M122 94c16 2 24 14 28 28" className="jr-line jr-dash" />
      <circle r="3.6" className="jr-dot jr-travel" />
      <path d="M118 60h14M126 54l7 6-7 6" className="jr-line jr-soft" />
    </svg>
  );
}

function Scene1() {
  return (
    <svg viewBox="0 0 220 150" role="img" aria-label={LABELS[1]} className="jr-svg">
      <rect x="16" y="20" width="122" height="62" rx="12" className="jr-line jr-panel" />
      <path d="M34 30l-10 84h-18" className="jr-line jr-soft" opacity=".4" />
      <path d="M30 40h78M30 54h58" className="jr-line" />
      <path d="M30 68h40" className="jr-line jr-accent" />
      <rect x="106" y="72" width="96" height="54" rx="11" className="jr-line jr-accent jr-panel" />
      <text x="120" y="92" className="jr-txt jr-txt--accent">CONFIRM</text>
      <path d="M120 102h44" className="jr-line" />
      <text x="120" y="118" className="jr-txt jr-strong">$ 10 + $40/hr</text>
      <circle cx="176" cy="100" r="18" className="jr-line jr-soft" />
      <path d="M176 90v10l7 4" className="jr-line jr-hand" />
      <path d="M140 48l14-14 14 14M154 34v30" className="jr-line jr-soft" />
    </svg>
  );
}

function Scene2() {
  return (
    <svg viewBox="0 0 220 150" role="img" aria-label={LABELS[2]} className="jr-svg">
      <rect x="10" y="18" width="94" height="114" rx="12" className="jr-line jr-panel" />
      <text x="20" y="34" className="jr-txt jr-txt--accent">I COME TO YOU</text>
      <path d="M22 96h68" className="jr-line jr-soft" />
      <g className="jr-ride">
        <rect x="28" y="56" width="46" height="28" rx="6" className="jr-line jr-accent" />
        <path d="M34 84a6 6 0 1 0 12 0 6 6 0 1 0-12 0ZM56 84a6 6 0 1 0 12 0 6 6 0 1 0-12 0Z" className="jr-line" />
        <path d="M38 56l6-12h14l6 12" className="jr-line" />
      </g>
      <path d="M22 112h64" className="jr-line jr-dash" />
      <circle r="3.4" className="jr-dot jr-route-a" />

      <rect x="116" y="18" width="94" height="114" rx="12" className="jr-line jr-panel" />
      <text x="124" y="34" className="jr-txt jr-txt--accent">DROP AT CURB</text>
      <path d="M128 96h70M128 112h70" className="jr-line jr-soft" />
      <g className="jr-curb">
        <circle cx="146" cy="74" r="14" className="jr-line jr-accent" />
        <circle cx="184" cy="74" r="14" className="jr-line jr-accent" />
        <path d="M146 74l14-22h14l10 22M156 56h12M160 52l-4 8M174 60l4 8" className="jr-line" />
      </g>
      <rect x="128" y="44" width="30" height="14" rx="4" className="jr-line jr-soft" />
      <path d="M133 51h12M149 51h4" className="jr-line jr-soft" />
    </svg>
  );
}

function Scene3() {
  return (
    <svg viewBox="0 0 220 150" role="img" aria-label={LABELS[3]} className="jr-svg">
      <rect x="8" y="18" width="58" height="106" rx="10" className="jr-line jr-soft jr-dim" />
      <text x="37" y="34" textAnchor="middle" className="jr-txt jr-dim">TRIP</text>
      <path d="M22 92h30M24 92a5 5 0 1 0 10 0 5 5 0 1 0-10 0ZM40 92a5 5 0 1 0 10 0 5 5 0 1 0-10 0Z" className="jr-line jr-dim" />
      <path d="M22 62l14-12h10l8 12" className="jr-line jr-dim" />

      <circle cx="162" cy="54" r="38" className="jr-line jr-panel" />
      <circle cx="162" cy="54" r="30" className="jr-line jr-soft" />
      <path d="M162 30v6M162 72v6M138 54h6M180 54h6" className="jr-line" />
      <path d="M162 54V34" className="jr-line jr-accent jr-hand" />
      <path d="M162 54l14 10" className="jr-line jr-hand2" />
      <circle cx="162" cy="54" r="3.4" className="jr-dot" />
      <path d="M150 20l6-8h9l-5 8" className="jr-line" />
      <path d="M128 118c14-8 26-8 38 0" className="jr-line jr-soft" />

      <g className="jr-bike">
        <circle cx="78" cy="98" r="16" className="jr-line jr-accent" />
        <circle cx="122" cy="98" r="16" className="jr-line jr-accent" />
        <path d="M78 98l18-28h16l10 28M96 70h12M104 64l-4 10M112 70l4 10M112 70l10 28" className="jr-line" />
        <path d="M78 98h44" className="jr-line jr-soft" />
      </g>
      <path d="M66 122h68" className="jr-line jr-soft" />
      <path d="M74 122v10M126 122v10" className="jr-line jr-soft" />
      <rect x="70" y="44" width="22" height="14" rx="4" className="jr-line jr-soft jr-dim" />
      <text x="72" y="142" className="jr-txt jr-dim">overnight paused</text>
    </svg>
  );
}

function Scene4() {
  return (
    <svg viewBox="0 0 220 150" role="img" aria-label={LABELS[4]} className="jr-svg">
      <rect x="30" y="18" width="104" height="118" rx="11" className="jr-line jr-panel" />
      <rect x="52" y="12" width="60" height="14" rx="5" className="jr-line" />
      <text x="44" y="40" className="jr-txt jr-txt--accent">JOB NOTES</text>
      <path d="M44 54h74M44 66h58M44 78h66" className="jr-line jr-soft" />
      <path d="M44 98h42M44 110h34" className="jr-line" />
      <circle cx="112" cy="116" r="12" className="jr-line jr-accent" />
      <path d="M106 116l4 4 8-8" className="jr-line jr-accent" />

      <path d="M146 56l22-22M150 46l6 6" className="jr-line jr-wrench" />
      <circle cx="174" cy="32" r="9" className="jr-line jr-wrench" />
      <path d="M150 60l14 14" className="jr-line jr-soft jr-dash" />

      <rect x="152" y="84" width="54" height="44" rx="10" className="jr-line jr-soft jr-panel" />
      <path d="M166 98l26 0M179 98v18" className="jr-line jr-soft" />
      <path d="M164 110l8 8 20-20" className="jr-line jr-accent" />
      <path d="M164 122l12 0" className="jr-line jr-soft" />
    </svg>
  );
}

const SCENES = [Scene0, Scene1, Scene2, Scene3, Scene4];

export function JobRunsScene({ step }: { step: number }) {
  const SceneView = SCENES[Math.max(0, Math.min(SCENES.length - 1, step))];
  return (
    <div className="jr" data-step={step}>
      <SceneView />
    </div>
  );
}
