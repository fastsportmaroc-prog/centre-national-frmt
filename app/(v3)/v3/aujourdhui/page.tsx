import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { TodayView } from "@/v3/components/TodayView";
import { v3ExigerModule, v3Peut, v3Perimetre } from "@/v3/lib/acces.server";
import { v3TodayISO } from "@/v3/lib/format";
import { resolveV3JoueurId } from "@/v3/lib/identite.server";
import { loadJourProgramme } from "@/v3/lib/programme.server";

export default async function V3AujourdhuiPage() {
  await v3ExigerModule("programme");
  const user = await getAuthUserFromServer();
  const perso = (await v3Perimetre("programme")) === "perso";
  const staff = !perso && ((await v3Peut("programme", "ajouter")) || (await v3Peut("programme", "modifier")));
  const lecteur = !perso && !staff;
  const joueurId = perso ? await resolveV3JoueurId(user) : null;
  const date = v3TodayISO();
  const load = await loadJourProgramme({ date, joueurId, staff, lecteur });
  return <TodayView date={date} load={load} />;
}
