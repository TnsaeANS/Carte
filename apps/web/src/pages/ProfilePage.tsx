import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMe, useProfile, useUserItems } from "../api/hooks";
import { CardGrid, ItemCard } from "../components/ItemCard";
import { ErrorText } from "../components/ErrorText";

/** Someone's public items. Pick cards here, then propose a trade. */
export function ProfilePage() {
  const { id = "" } = useParams();
  const { data: profile, error } = useProfile(id);
  const { data: items } = useUserItems(id);
  const { data: me } = useMe();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<string[]>([]);
  const isMe = me?.id === id;

  if (error) return <ErrorText error={error} />;
  if (!profile) return <p className="muted">Loading…</p>;
  const toggle = (itemId: string) =>
    setSelected((s) => (s.includes(itemId) ? s.filter((x) => x !== itemId) : [...s, itemId]));

  return (
    <>
      <section className="panel profile-head">
        <div className="avatar">{profile.displayName.slice(0, 1).toUpperCase()}</div>
        <div>
          <h1>{profile.displayName}</h1>
          {profile.bio && <p>{profile.bio}</p>}
          <p className="muted">
            ✅ {profile.stats.confirmedPartners} confirmed trade partner{profile.stats.confirmedPartners === 1 ? "" : "s"} ·{" "}
            {profile.stats.completedTrades} completed trade{profile.stats.completedTrades === 1 ? "" : "s"} · joined{" "}
            {new Date(profile.createdAt).toLocaleDateString()}
          </p>
        </div>
      </section>

      <div className="section-head">
        <h2>{isMe ? "Your public items" : "Public items"}</h2>
        {!isMe && me && (
          <button
            className="btn primary"
            disabled={selected.length === 0}
            onClick={() => navigate(`/trades/new?with=${id}&${selected.map((s) => `request=${s}`).join("&")}`)}
          >
            Propose trade ({selected.length} selected)
          </button>
        )}
      </div>
      {!isMe && me && <p className="muted">Tap cards to select what you want, then propose a trade.</p>}
      {isMe && (
        <p className="muted">
          This is what others see. Manage everything in <Link to="/inventory">Inventory</Link>.
        </p>
      )}

      {items && items.length > 0 ? (
        <CardGrid>
          {items.map((item) =>
            !isMe && me && !item.inTrade ? (
              <ItemCard key={item.id} item={item} selected={selected.includes(item.id)} onClick={() => toggle(item.id)} />
            ) : (
              <ItemCard key={item.id} item={item} to={`/items/${item.id}`} dimmed={item.inTrade} tag={item.inTrade ? "In a trade" : undefined} tagTone="sky" />
            ),
          )}
        </CardGrid>
      ) : (
        <p className="muted">No public cards yet.</p>
      )}
    </>
  );
}
