import { copy } from "../../data/copy";

const d = copy.labs.build.panel.deck;

/**
 * The four numbers that name the machine, in one compact strip.
 *
 * Modelled on the spec bar configurator sites keep above the bike: pack, motor rating,
 * controller and the peak the limits allow. Only what the build model already returns
 * is shown - no new figure is calculated here.
 */
export function BuildDeck({
  pack,
  kit,
  ctrl,
  peakW,
}: {
  pack: { volts: number; ampHours: number; wattHours: number };
  kit: { watts: number; kind: string };
  ctrl: { batteryAmps: number; phaseAmps: number; voltMax: number };
  peakW: number;
}) {
  const ampHours = Number.isInteger(pack.ampHours) ? String(pack.ampHours) : pack.ampHours.toFixed(1);
  const cells = [
    { l: d.pack, v: `${pack.volts}V · ${ampHours}Ah`, n: `${(pack.wattHours / 1000).toFixed(2)} kWh` },
    { l: d.motor, v: `${kit.watts.toLocaleString("en-US")} W`, n: kit.kind === "mid" ? d.mid : d.hub },
    { l: d.controller, v: `${ctrl.batteryAmps} A`, n: `${ctrl.phaseAmps.toLocaleString("en-US")} A ${d.phase} · ${ctrl.voltMax} V` },
    { l: d.peak, v: `${(peakW / 1000).toFixed(1)} kW`, n: d.peakNote },
  ];
  return (
    <div className="build-deck" role="group" aria-label={d.label}>
      {cells.map((c) => (
        <div key={c.l} className="build-deck-cell">
          <span className="build-deck-l">{c.l}</span>
          <b className="build-deck-v">{c.v}</b>
          <span className="build-deck-n">{c.n}</span>
        </div>
      ))}
    </div>
  );
}
