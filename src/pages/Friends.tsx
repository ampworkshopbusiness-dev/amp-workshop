import { useEffect, useState } from "react";
import { CornerTabs } from "../components/ui/CornerTabs";
import { FriendsList } from "../components/ui/FriendsList";
import { GearScore } from "../components/ui/Profile";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import { addFriend, clearPending, pendingCode, useFriendCard, useFriends, whoseLink } from "../lib/friends";
import { useSeo } from "../lib/useSeo";

const c = copy.friends;

/** The friends list, and the page a friend link opens. */
export function Friends() {
  useSeo(pageMeta("/friends"));
  return (
    <div className="page-narrow fr-page">
      <CornerTabs />
      <header className="pg-head">
        <h1 className="t-page">{c.title}</h1>
        <p className="t-lead">{c.lead}</p>
      </header>
      <AddCard />
      <FriendsList />
    </div>
  );
}

/** Someone followed a friend link: say whose it is, and ask before adding. */
function AddCard() {
  const f = useFriends();
  const card = useFriendCard();
  const [code, setCode] = useState("");
  const [them, setThem] = useState<{ name: string; gear: number } | null | undefined>();
  useEffect(() => setCode(pendingCode()), []);
  const own = f.code !== "" && f.code === code;
  useEffect(() => {
    if (code && f.at === "ready" && !own) void whoseLink(code).then(setThem);
  }, [code, f.at, own]);
  const done = () => {
    clearPending();
    setCode("");
  };
  if (!code || f.at === "loading" || f.at === "off" || (f.at === "ready" && !own && them === undefined)) return null;
  if (f.at === "out") return <p className="fr-add">{c.addSignIn}</p>;
  if (own || !them)
    return (
      <div className="fr-add">
        <p>{own ? c.errors.self : c.errors.gone}</p>
        <button type="button" className="btn btn-ghost" onClick={done}>
          {c.close}
        </button>
      </div>
    );
  return (
    <div className="fr-add">
      <p>
        {c.addBefore}
        <b>{them.name}</b>
        {c.addAfter} <GearScore score={them.gear} size="sm" />
      </p>
      <button type="button" className="btn btn-primary" disabled={f.busy} onClick={() => void addFriend(code, card).then((ok) => ok && done())}>
        {c.add}
      </button>
      <button type="button" className="btn btn-ghost" onClick={done}>
        {c.notNow}
      </button>
    </div>
  );
}
