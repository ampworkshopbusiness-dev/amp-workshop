import { BADGES, WORN, badgeTier } from "../../config/progress";
import { copy } from "../../data/copy";
import { NAME_MAX, saveCard, useCard, useMyProfile } from "../../lib/progress";
import { THEMES, topBadges } from "../../lib/riders";
import { BadgeMark, ProfileCard } from "./Profile";

const c = copy.ranking.editor;

/** Change your own card: name, background and the badges worn by the name. */
export function CardEditor() {
  const card = useCard();
  const me = useMyProfile();
  const worn = me.worn.map((b) => b.id);
  const have = topBadges(me.stats);
  const toggle = (id: string) => saveCard({ worn: worn.includes(id) ? worn.filter((w) => w !== id) : [...worn, id].slice(-WORN) });
  return (
    <div className="card-edit">
      <ProfileCard p={me} />
      <div className="card-edit-form">
        <label>
          <span>{c.name}</span>
          <input type="text" value={card.name} maxLength={NAME_MAX} placeholder={copy.ranking.you} autoComplete="off" onChange={(e) => saveCard({ name: e.target.value })} />
        </label>
        <fieldset>
          <legend>{c.theme}</legend>
          <div className="card-themes">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="card-theme"
                data-theme={t.id}
                data-member={t.member || undefined}
                aria-pressed={me.theme === t.id}
                disabled={t.member && !me.member}
                onClick={() => saveCard({ theme: t.id })}
              >
                <i aria-hidden="true" />
                {c.themes[t.id]}
              </button>
            ))}
          </div>
          {me.member ? null : <p>{c.memberNote}</p>}
        </fieldset>
        <fieldset>
          <legend>{c.worn}</legend>
          {have.length ? (
            <div className="card-badges">
              {have.map((b) => (
                <button key={b.id} type="button" aria-pressed={worn.includes(b.id)} onClick={() => toggle(b.id)}>
                  <BadgeMark id={b.id} tier={badgeTier(BADGES.find((x) => x.id === b.id)!, me.stats)} size={36} />
                </button>
              ))}
            </div>
          ) : (
            <p>{copy.ranking.profile.noBadges}</p>
          )}
        </fieldset>
        <p>{c.note}</p>
      </div>
    </div>
  );
}
