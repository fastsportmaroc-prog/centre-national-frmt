"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { marquerNotifsLuesAction } from "@/v3/lib/joueur-actions";
import { jrHeure, type NotifJoueur } from "@/v3/lib/joueur-types";

export function NotificationsJoueur({ notifs }: { notifs: NotifJoueur[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const nonLues = notifs.filter((n) => !n.lu).length;
  const lire = (n: NotifJoueur) => {
    if (n.lu) return;
    void marquerNotifsLuesAction([{ id: n.id, source: n.source }]).then(() => router.refresh());
  };
  return (
    <div className="jr-page">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 className="jr-titre">Notifications {nonLues ? `(${nonLues})` : ""}</h1>
        {nonLues ? (
          <button type="button" className="jr-btn sec" disabled={pending} onClick={() => start(async () => { await marquerNotifsLuesAction("toutes"); router.refresh(); })}>
            Tout marquer comme lu
          </button>
        ) : null}
      </div>
      <div className="jr-card">
        {notifs.length === 0 ? <p className="jr-sub">Aucune notification.</p> : null}
        {notifs.map((n) => (
          <Link key={`${n.source}-${n.id}`} href={n.lien} className="jr-notif" data-lu={n.lu} onClick={() => lire(n)}>
            {n.lu ? <span style={{ width: 9 }} /> : <span className="jr-dot" />}
            <div>
              <div>{n.titre}</div>
              {n.corps ? <p className="jr-sub">{n.corps}</p> : null}
              <p className="jr-sub">{jrHeure(n.createdAt)}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
