import { useState } from "react";
import type { Friend } from "../../config/friends";
import { copy } from "../../data/copy";
import { friendLink, friendProfile, removeFriend, renewLink, useFriendCard, useFriends, useFriendsOpen } from "../../lib/friends";
import { roomLink, shareLink } from "../../ride/live";
import { Face, GearScore, RiderName, statText } from "./Profile";
import "../../styles/friends.css";

const c = copy.friends;

/** Invites, the rider's own link and everyone on the list. `onInvite` adds an invite button to each row. */
export function FriendsList({ onInvite, invited = [] }: { onInvite?: (id: string) => void; invited?: string[] }) {
  const f = useFriends();
  const card = useFriendCard();
  useFriendsOpen(card);
  const [note, setNote] = useState("");
  if (f.at === "loading") return <p className="fr-note" role="status">{c.loading}</p>;
  if (f.at === "off") return <p className="fr-note" role="alert">{c.errors.off}</p>;
  if (f.at === "out")
    return (
      <div className="fr-out">
        <p>{c.signedOut}</p>
        <a className="btn btn-primary" href="/api/auth/google?to=friends">
          {c.signIn}
        </a>
      </div>
    );
  const share = async () => {
    const did = await shareLink(friendLink(f.code), c.shareText);
    setNote(did === "copied" ? c.copied : did ? "" : c.copyFailed);
  };
  return (
    <div className="fr">
      {f.invites.length ? (
        <ul className="fr-asks">
          {f.invites.map((i) => (
            <li key={i.id}>
              <span>
                <b>{i.name}</b> {c.invitesYou} {c.maps[i.map]}
              </span>
              <a className="btn btn-primary" href={roomLink(i.map, i.room)}>
                {c.join}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="fr-link">
        <button type="button" className="btn btn-primary" onClick={() => void share()}>
          {c.share}
        </button>
        <button type="button" className="btn btn-ghost" disabled={f.busy} onClick={() => void renewLink().then((ok) => ok && setNote(c.renewed))}>
          {c.renew}
        </button>
        <p role="status">{note || c.linkNote}</p>
      </div>
      {f.error ? <p className="fr-error" role="alert">{c.errors[f.error]}</p> : null}
      {f.friends.length ? (
        <ul className="fr-list">
          {[...f.friends].sort((a, b) => b.card.gear - a.card.gear).map((x) => (
            <Row key={x.id} friend={x} onInvite={onInvite} sent={invited.includes(x.id)} />
          ))}
        </ul>
      ) : (
        <p className="fr-note">{c.empty}</p>
      )}
    </div>
  );
}

function Row({ friend, onInvite, sent }: { friend: Friend; onInvite?: (id: string) => void; sent: boolean }) {
  const [sure, setSure] = useState(false);
  const p = friendProfile(friend);
  return (
    <li>
      <Face p={p} />
      <div className="fr-who">
        {/* Badges are on the card, so the name always has room. */}
        <RiderName p={{ ...p, worn: [] }} card={p} />
        <div className="fr-facts">
          <GearScore score={p.gear} size="sm" />
          <small>{p.stats.topMph ? `${statText("topMph", p.stats)} ${c.top}` : c.noRides}</small>
        </div>
      </div>
      {onInvite ? (
        <button type="button" className="btn btn-primary" disabled={sent} onClick={() => onInvite(friend.id)}>
          {sent ? c.invited : c.invite}
        </button>
      ) : (
        <button type="button" className="btn btn-ghost" onBlur={() => setSure(false)} onClick={() => (sure ? void removeFriend(friend.id) : setSure(true))}>
          {sure ? c.removeSure : c.remove}
        </button>
      )}
    </li>
  );
}
