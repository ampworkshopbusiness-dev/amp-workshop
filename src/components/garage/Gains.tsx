import { copy } from "../../data/copy";

/** What a setting or a mod is worth, as plus and minus figures against the bike without it. */
export function Gains({ title, rows }: { title: string; rows: { label: string; delta: number; unit: string; digits?: number }[] }) {
  return (
    <dl className="gar-gains" aria-label={title}>
      <dt>{title}</dt>
      {rows.map((r) => {
        const text = Math.abs(r.delta).toFixed(r.digits ?? 0);
        const none = Number(text) === 0;
        return (
          <dd key={r.label} data-way={none ? "none" : r.delta > 0 ? "up" : "down"}>
            <span>{r.label}</span>
            <b>{none ? copy.labs.garage.same : `${r.delta > 0 ? "+" : "−"}${text}${r.unit === "%" ? "%" : ` ${r.unit}`}`}</b>
          </dd>
        );
      })}
    </dl>
  );
}
