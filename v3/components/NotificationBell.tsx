"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  listMesNotificationsAction,
  marquerNotificationLueAction,
} from "@/v3/lib/notifications-actions";
import type { V3Notification } from "@/v3/lib/notifications-types";
import { v3FormatHeureLecture, v3LabelTypeNotification } from "@/v3/lib/notifications-types";

function mapRealtimeRow(row: Record<string, unknown>): V3Notification | null {
  const id = typeof row.id === "string" ? row.id : null;
  const userId = typeof row.user_id === "string" ? row.user_id : null;
  if (!id || !userId) return null;
  const type = String(row.type ?? "changement");
  return {
    id,
    userId,
    type:
      type === "publication" || type === "changement" || type === "annulation" || type === "rappel_matin"
        ? type
        : "changement",
    titre: String(row.titre ?? "Notification"),
    corps: typeof row.corps === "string" ? row.corps : null,
    lu: Boolean(row.lu),
    luAt: typeof row.lu_at === "string" ? row.lu_at : null,
    seanceId: typeof row.seance_id === "string" ? row.seance_id : null,
    programmeId: typeof row.programme_id === "string" ? row.programme_id : null,
    envoyePar: typeof row.envoye_par === "string" ? row.envoye_par : null,
    createdAt: typeof row.created_at === "string" ? row.created_at : new Date().toISOString(),
  };
}

export function NotificationBell() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<V3Notification[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const unread = useMemo(() => items.filter((n) => !n.lu).length, [items]);

  const refresh = useCallback(async () => {
    const result = await listMesNotificationsAction();
    if (result.error) {
      console.error("[v3] listMesNotificationsAction:", result.error);
      setError(result.error);
    } else {
      setError(null);
    }
    setItems(result.notifications);
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    void refresh();
  }, [user?.id, refresh]);

  useEffect(() => {
    if (!user?.id) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      console.error("[v3] NotificationBell: client Supabase navigateur indisponible.");
      return;
    }
    const channel = supabase
      .channel(`app-notifications-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "app_notifications",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as Record<string, unknown> | undefined;
          if (!row) {
            void refresh();
            return;
          }
          const mapped = mapRealtimeRow(row);
          if (!mapped) {
            void refresh();
            return;
          }
          setItems((prev) => {
            if (payload.eventType === "DELETE") return prev.filter((n) => n.id !== mapped.id);
            const next = prev.filter((n) => n.id !== mapped.id);
            next.unshift(mapped);
            return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          });
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("[v3] NotificationBell realtime:", status);
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, refresh]);

  async function markRead(id: string) {
    setActiveId(id);
    const current = items.find((n) => n.id === id);
    if (current && !current.lu) {
      const result = await marquerNotificationLueAction(id);
      if (result.error) {
        console.error("[v3] marquerNotificationLueAction:", result.error);
        setError(result.error);
      }
      if (result.notification) {
        setItems((prev) => prev.map((n) => (n.id === id ? result.notification! : n)));
      } else {
        setItems((prev) =>
          prev.map((n) => (n.id === id ? { ...n, lu: true, luAt: n.luAt ?? new Date().toISOString() } : n))
        );
      }
    }
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!user) return null;

  return (
    <div className="v3-bell-wrap">
      <button
        type="button"
        className="v3-bell"
        aria-label={unread ? `${unread} notifications non lues` : "Notifications"}
        onClick={() => setOpen((v) => !v)}
      >
        🔔
        {unread > 0 ? <span className="v3-bell-badge">{unread > 9 ? "9+" : unread}</span> : null}
      </button>

      {open && <div className="v3-pop-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      {open && (
        <div className="v3-bell-panel" role="dialog" aria-label="Notifications">
          <div className="v3-modal-head">
            <p className="font-semibold">Notifications</p>
            <button type="button" className="v3-btn v3-btn-ghost" onClick={() => setOpen(false)}>
              Fermer
            </button>
          </div>
          {error && <p className="v3-notice">{error}</p>}
          {items.length === 0 ? (
            <p className="v3-lead mb-0">Aucune notification.</p>
          ) : (
            <ul className="v3-notif-list">
              {items.map((n) => {
                const expanded = activeId === n.id;
                return (
                  <li key={n.id} className="v3-notif" data-lu={n.lu ? "true" : "false"}>
                    <button
                      type="button"
                      className="v3-notif-open"
                      onClick={() => void markRead(n.id)}
                    >
                      <span className="v3-notif-type">{v3LabelTypeNotification(n.type)}</span>
                      <strong>{n.titre}</strong>
                      {n.corps ? <span>{n.corps}</span> : null}
                      <span className="v3-notif-meta">
                        {n.lu
                          ? `Lu${n.luAt ? ` à ${v3FormatHeureLecture(n.luAt)}` : ""}`
                          : "Non lu"}
                      </span>
                    </button>
                    {expanded || !n.lu ? (
                      <button
                        type="button"
                        className="v3-btn v3-btn-primary v3-notif-ack"
                        onClick={() => void markRead(n.id)}
                      >
                        {n.lu ? "Lecture confirmée" : "J’ai bien reçu"}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/v3/notifications" className="v3-bell-all" onClick={() => setOpen(false)}>
            Voir toutes les notifications
          </Link>
        </div>
      )}
    </div>
  );
}
