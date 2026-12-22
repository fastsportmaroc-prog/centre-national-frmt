import { NotificationsJoueur } from "@/v3/components/joueur/NotificationsJoueur";
import { jrContexte, jrNotifications } from "@/v3/lib/joueur.server";

export default async function JoueurNotificationsPage() {
  const ctx = await jrContexte();
  if (!ctx.userId) return null;
  return <NotificationsJoueur notifs={await jrNotifications(ctx.userId)} />;
}
