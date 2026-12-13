"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  listMesNotificationsAction,
  marquerNotificationLueAction,
} from "@/v3/lib/notifications-actions";
import type { V3Notification } from "@/v3/lib/notifications-types";
import { v3FormatHeureLecture, v3LabelTypeNotification } from "@/v3/lib/notifications-types";
import { V3Empty } from "./V3Empty";

export function NotificationsView() {
  const { user } = useAuth();
  const [items, setItems] = useState<V3Notification[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const result = await listMesNotificationsAction();
    if (result.error) {
      console.error("[v3] NotificationsView list:", result.error);
      setError(result.error);
    } else {
      setError(null);
    }
    setItems(result.notifications);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!user?.id) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      console.error("[v3] NotificationsView: client Supabase navigateur indisponible.");
      return;
    }
    const channel = supabase
      .channel(`app-notifications-page-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "app_notifications",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void refresh();
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("[v3] NotificationsView realtime:", status);
        }
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, refresh]);

  async function markRead(id: string) {
    setOpenId(id);
    const result = await marquerNotificationLueAction(id);
    if (result.error) {
      console.error("[v3] NotificationsView mark:", result.error);
      setError(result.error);
    }
    if (result.notification) {
      setItems((prev) => prev.map((n) => (n.id === id ? result.notification! : n)));
    }
  }

  return (
    <div>
      <h1 className="v3-h1">Notifications</h1>
      <p className="v3-lead">Ouvre une notification pour confirmer la lecture.</p>
      {error && <p className="v3-notice">{error}</p>}
      {items.length === 0 ? (
        <V3Empty title="Aucune notification" text="Les publications et changements apparaîtront ici." />
      ) : (
        <ul className="v3-notif-list">
          {items.map((n) => (
            <li key={n.id} className="v3-card v3-notif" data-lu={n.lu ? "true" : "false"}>
              <button type="button" className="v3-notif-open" onClick={() => void markRead(n.id)}>
                <span className="v3-notif-type">{v3LabelTypeNotification(n.type)}</span>
                <strong>{n.titre}</strong>
                {n.corps ? <span>{n.corps}</span> : null}
                <span className="v3-notif-meta">
                  {n.lu ? `Lu${n.luAt ? ` à ${v3FormatHeureLecture(n.luAt)}` : ""}` : "Non lu"}
                </span>
              </button>
              {(openId === n.id || !n.lu) && (
                <button
                  type="button"
                  className="v3-btn v3-btn-primary v3-notif-ack"
                  onClick={() => void markRead(n.id)}
                >
                  {n.lu ? "Lecture confirmée" : "J’ai bien reçu"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
