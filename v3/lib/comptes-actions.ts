"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3EstProprietaire } from "./admins";
import type { V3CompteResult, V3CompteRole } from "./comptes-types";
import { v3LogError } from "./log";
import { v3GetUser } from "./session.server";

const PATH = "/v3/parametres";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function contexte() {
  const user = await v3GetUser();
  if (!user || !v3EstProprietaire(user.email)) return { refus: { ok: false, error: "Réservé au propriétaire du compte Paramètres." } as V3CompteResult };
  const admin = createSupabaseAdminClient();
  if (!admin) return { refus: { ok: false, error: "Clé serveur Supabase absente." } as V3CompteResult };
  return { user, admin };
}

/** Valeurs profiles.role / frmt_role cohérentes avec les contraintes existantes. */
function profilPourRole(role: V3CompteRole): { role: string; frmt_role: string } {
  if (role === "admin") return { role: "admin", frmt_role: "admin" };
  if (role === "coach") return { role: "coach", frmt_role: "entraineur" };
  if (role === "consultation") return { role: "viewer", frmt_role: "directeur" };
  return { role: "viewer", frmt_role: "joueur" };
}

async function appliquerRole(admin: NonNullable<ReturnType<typeof createSupabaseAdminClient>>, userId: string, role: V3CompteRole) {
  const p = profilPourRole(role);
  const { error } = await admin.from("profiles").update(p).eq("id", userId);
  if (error) throw new Error(`Profil : ${error.message}`);
  if (role === "consultation") {
    const r = await admin.from("app_user_roles").upsert({ user_id: userId, role: "consultation" }, { onConflict: "user_id" });
    if (r.error) throw new Error(`Rôle consultation : ${r.error.message}`);
  } else {
    const r = await admin.from("app_user_roles").delete().eq("user_id", userId);
    if (r.error) throw new Error(`Rôle consultation : ${r.error.message}`);
  }
}

async function setNotif(admin: NonNullable<ReturnType<typeof createSupabaseAdminClient>>, email: string, on: boolean) {
  const { data, error } = await admin.from("app_push_config").select("id, digest_emails").limit(1).maybeSingle();
  if (error || !data) throw new Error(`Notifications : ${error?.message ?? "configuration absente"}`);
  const liste = new Set(((data.digest_emails as string[] | null) ?? []).map((e) => e.toLowerCase()));
  if (on) liste.add(email.toLowerCase());
  else liste.delete(email.toLowerCase());
  const r = await admin.from("app_push_config").update({ digest_emails: [...liste].sort() }).eq("id", data.id);
  if (r.error) throw new Error(`Notifications : ${r.error.message}`);
}

export async function creerCompteAction(input: {
  email: string;
  prenom: string;
  nom: string;
  motDePasse: string;
  role: V3CompteRole;
  notif20h: boolean;
}): Promise<V3CompteResult> {
  const ctx = await contexte();
  if ("refus" in ctx) return ctx.refus!;
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Email invalide." };
  if (input.motDePasse.length < 8) return { ok: false, error: "Mot de passe : 8 caractères minimum." };
  const prenom = input.prenom.trim();
  const nom = input.nom.trim();
  const fullName = [prenom, nom].filter(Boolean).join(" ") || email;
  const { admin } = ctx;
  try {
    const p = profilPourRole(input.role);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: input.motDePasse,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: p.role, frmt_role: p.frmt_role },
    });
    if (error || !data.user) {
      const msg = error?.message ?? "Création impossible.";
      return { ok: false, error: /already|registered|exists/i.test(msg) ? "Un compte existe déjà avec cet email." : msg };
    }
    const up = await admin.from("profiles").upsert(
      { id: data.user.id, email, full_name: fullName, prenom: prenom || null, nom: nom || null, actif: true, ...p },
      { onConflict: "id" }
    );
    if (up.error) throw new Error(`Profil : ${up.error.message}`);
    await appliquerRole(admin, data.user.id, input.role);
    if (input.notif20h) await setNotif(admin, email, true);
    revalidatePath(PATH);
    return { ok: true, error: null, message: `Compte créé pour ${email}.` };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    v3LogError("creerCompte", msg);
    return { ok: false, error: msg };
  }
}

export async function changerRoleAction(userId: string, role: V3CompteRole): Promise<V3CompteResult> {
  const ctx = await contexte();
  if ("refus" in ctx) return ctx.refus!;
  if (userId === ctx.user.id) return { ok: false, error: "Vous ne pouvez pas changer votre propre rôle." };
  try {
    const { data } = await ctx.admin.auth.admin.getUserById(userId);
    if (v3EstProprietaire(data.user?.email)) return { ok: false, error: "Ce compte est toujours administrateur." };
    await appliquerRole(ctx.admin, userId, role);
    revalidatePath(PATH);
    return { ok: true, error: null, message: "Rôle mis à jour. Il s'applique à la prochaine page ouverte par l'utilisateur." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function changerMotDePasseAction(userId: string, motDePasse: string): Promise<V3CompteResult> {
  const ctx = await contexte();
  if ("refus" in ctx) return ctx.refus!;
  if (motDePasse.length < 8) return { ok: false, error: "Mot de passe : 8 caractères minimum." };
  const { error } = await ctx.admin.auth.admin.updateUserById(userId, { password: motDePasse });
  if (error) return { ok: false, error: error.message };
  return { ok: true, error: null, message: "Mot de passe modifié." };
}

export async function changerActifAction(userId: string, actif: boolean): Promise<V3CompteResult> {
  const ctx = await contexte();
  if ("refus" in ctx) return ctx.refus!;
  if (userId === ctx.user.id) return { ok: false, error: "Vous ne pouvez pas désactiver votre propre compte." };
  const { error } = await ctx.admin.auth.admin.updateUserById(userId, { ban_duration: actif ? "none" : "876000h" });
  if (error) return { ok: false, error: error.message };
  const r = await ctx.admin.from("profiles").update({ actif }).eq("id", userId);
  if (r.error) return { ok: false, error: r.error.message };
  revalidatePath(PATH);
  return { ok: true, error: null, message: actif ? "Compte réactivé." : "Compte désactivé : il ne peut plus se connecter." };
}

export async function changerNotifAction(email: string, on: boolean): Promise<V3CompteResult> {
  const ctx = await contexte();
  if ("refus" in ctx) return ctx.refus!;
  try {
    await setNotif(ctx.admin, email, on);
    revalidatePath(PATH);
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function changerNomAction(userId: string, prenom: string, nom: string): Promise<V3CompteResult> {
  const ctx = await contexte();
  if ("refus" in ctx) return ctx.refus!;
  const full = [prenom.trim(), nom.trim()].filter(Boolean).join(" ");
  if (!full) return { ok: false, error: "Nom obligatoire." };
  const r = await ctx.admin.from("profiles").update({ prenom: prenom.trim() || null, nom: nom.trim() || null, full_name: full }).eq("id", userId);
  if (r.error) return { ok: false, error: r.error.message };
  revalidatePath(PATH);
  return { ok: true, error: null, message: "Nom mis à jour." };
}
