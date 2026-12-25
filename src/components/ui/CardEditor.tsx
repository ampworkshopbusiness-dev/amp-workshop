import { useState } from "react";
import { WORN } from "../../config/progress";
import { copy } from "../../data/copy";
import { NAME_MAX, saveCard, useCard, useMyProfile } from "../../lib/progress";
import { PICS, THEMES, picOk, topBadges } from "../../lib/riders";
import { Badge, BadgeMark, Face, ProfileCard } from "./Profile";

const c = copy.ranking.editor;

/** A photo cut to a small square and saved as a new picture, so nothing else in the file comes along. It never leaves the device. */
async function shrink(file: File): Promise<string | null> {
  const img = await createImageBitmap(file);
  const box = document.createElement("canvas");
  box.width = box.height = 192;
  const side = Math.min(img.width, img.height);
  box.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192);
  img.close();
  const pic = box.toDataURL("image/jpeg", 0.82);
  return picOk(pic) ? pic : null;
}

/** Change your own card: name, picture, background and the badges worn by the name. */
export function CardEditor() {
  const card = useCard();
  const me = useMyProfile();
  const worn = me.worn.map((b) => b.id);
  const have = topBadges(me.stats);
  const ours = (PICS as readonly string[]).includes(card.pic);
  const [bad, setBad] = useState(false);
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
          <legend>{c.pic}</legend>
          <div className="card-pics">
            <button type="button" aria-pressed={!card.pic} aria-label={c.initial} title={c.initial} onClick={() => saveCard({ pic: "" })}>
              <Face p={{ ...me, pic: "" }} />
            </button>
            {[...(ours || !card.pic ? [] : [card.pic]), ...PICS].map((id) => (
              <button key={id} type="button" aria-pressed={card.pic === id} aria-label={c.pics[id] ?? c.pic} title={c.pics[id] ?? c.pic} onClick={() => saveCard({ pic: id })}>
                <Face p={{ ...me, pic: id }} />
              </button>
            ))}
          </div>
          <label className="btn btn-ghost card-upload">
            {c.upload}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  shrink(file).then(
                    (pic) => {
                      setBad(!pic);
                      if (pic) saveCard({ pic });
                    },
                    () => setBad(true),
                  );
              }}
            />
          </label>
          {bad ? <p role="alert">{c.uploadBad}</p> : null}
        </fieldset>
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
                <Badge key={b.id} id={b.id} stats={me.stats}>
                  <button type="button" aria-pressed={worn.includes(b.id)} onClick={() => toggle(b.id)}>
                    <BadgeMark id={b.id} tier={b.tier} size={36} />
                  </button>
                </Badge>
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
