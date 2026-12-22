"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin.server";
import { v3EstProprietaire } from "./admins";
import { V3_MODULE_MAP, type V3Permission } from "./modules";
import type { V3PermMap, V3PermResult, V3RoleBase } from "./permissions-types";
import { v3GetUser } from "./session.server";

type Admin = NonNullable<ReturnType<typeof createSupabaseAdminClient>>;
const PATH = "/v3/parametres";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERIMETRES = new Set(["perso", "attribues", "categorie", "tout"]);

/** Seul l'administrateur principal gère les comptes et les droits. */
async function ctx(): Promise<{ admin: Admin; par: string; parId: string } | { refus: V3PermResult }> {
  const user = await v3GetUser();
  if (!user || !v3EstProprietaire(user.email)) return { refus: { ok: false, error: "Réservé à l'administrateur principal." } };
  const admin = createSupabaseAdminClient();
  if (!admin) return { refus: { ok: false, error: "Clé serveur Supabase absente." } };
  return { admin, par: user.email ?? "?", parId: user.id };
}

async function emailDe(admin: Admin, userId: string): Promise<string | null> {
  const { data } = await admin.auth.admin.getUserById(userId);
  return data.user?.email?.toLowerCase() ?? null;
}

async function journal(admin: Admin, par: string, cibleId: string | null, cibleEmail: string | null, action: string, detail: Record<string, unknown> = {}) {
  await admin.from("app_permission_log").insert({ par_email: par, cible_user_id: cibleId, cible_email: cibleEmail, action, detail });
}

/** Nettoie une matrice reçue du navigateur : rubriques connues, actions autorisées, cohérence. */
function nettoyer(perms: V3PermMap): (V3Permission & { module: string })[] {
  const out: (V3Permission & { module: string })[] = [];
  for (const [code, p] of Object.entries(perms)) {
    const mod = V3_MODULE_MAP.get(code);
    if (!mod || !p?.acces) continue;
    const ok = (a: "voir" | "ajouter" | "modifier" | "supprimer" | "exporter") => mod.actions.includes(a) && Boolean(p[a]);
    out.push({
      module: code,
      acces: true,
      voir: ok("voir") || ok("ajouter") || ok("modifier") || ok("supprimer"),
      ajouter: ok("ajouter"),
      modifier: ok("modifier"),
      supprimer: ok("supprimer"),
      exporter: ok("exporter"),
      perimetre: mod.perimetre && PERIMETRES.has(p.perimetre) ? p.perimetre : "tout",
    });
  }
  return out;
}

function resume(perms: V3PermMap): Record<string, string> {
  const r: Record<string, string> = {};
  for (const p of nettoyer(perms)) {
    r[p.module] = [p.voir && "V", p.ajouter && "A", p.modifier && "M", p.supprimer && "S", p.exporter && "E"].filter(Boolean).join("") + (p.perimetre !== "tout" ? ` (${p.perimetre})` : "");
  }
  return r;
}

/** Valeurs historiques (profiles.role / rôle consultation) alignées sur le type de compte. */
async function appliquerRoleBase(admin: Admin, userId: string, base: V3RoleBase) {
  const p =
    base === "admin" ? { role: "admin", frmt_role: "admin" }
    : base === "coach" ? { role: "coach", frmt_role: "entraineur" }
    : base === "consultation" ? { role: "viewer", frmt_role: "directeur" }
    : { role: "viewer", frmt_role: "joueur" };
  const up = await admin.from("profiles").update(p).eq("id", userId);
  if (up.error) throw new Error(`Profil : ${up.error.message}`);
  const r = base === "consultation"
    ? await admin.from("app_user_roles").upsert({ user_id: userId, role: "consultation" }, { onConflict: "user_id" })
    : await admin.from("app_user_roles").delete().eq("user_id", userId);
  if (r.error) throw new Error(`Rôle : ${r.error.message}`);
}

async function ecrirePerms(admin: Admin, userId: string, perms: V3PermMap) {
  const lignes = nettoyer(perms);
  const del = await admin.from("app_user_permissions").delete().eq("user_id", userId);
  if (del.error) throw new Error(del.error.message);
  if (lignes.length) {
    const ins = await admin.from("app_user_permissions").insert(lignes.map((l) => ({ ...l, user_id: userId })));
    if (ins.error) throw new Error(ins.error.message);
  }
}

async function permsDuProfil(admin: Admin, profilId: string): Promise<{ perms: V3PermMap; base: V3RoleBase; libelle: string }> {
  const [p, rows] = await Promise.all([
    admin.from("app_profils").select("role_base, libelle").eq("id", profilId).maybeSingle(),
    admin.from("app_profil_permissions").select("module, acces, voir, ajouter, modifier, supprimer, exporter, perimetre").eq("profil_id", profilId),
  ]);
  if (!p.data) throw new Error("Profil introuvable.");
  const perms: V3PermMap = {};
  for (const r of (rows.data ?? []) as (V3Permission & { module: string })[]) {
    const { module, ...rest } = r;
    perms[module] = rest;
  }
  return { perms, base: p.data.role_base as V3RoleBase, libelle: p.data.libelle as string };
}

function echec(e: unknown): V3PermResult {
  return { ok: false, error: e instanceof Error ? e.message : String(e) };
}

/* ------------------------------- Comptes ------------------------------- */

export async function creerCompteAction(input: {
  email: string; prenom: string; nom: string; fonction: string; motDePasse: string; profilId: string; notif20h: boolean; joueurId?: string | null;
}): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Email invalide." };
  if (input.motDePasse.length < 8) return { ok: false, error: "Mot de passe : 8 caractères minimum." };
  try {
    const prof = await permsDuProfil(c.admin, input.profilId);
    // Profil « Joueur » : le compte doit être relié à une fiche joueur existante (une seule fiche, pas de doublon).
    let fiche: { id: string; prenom: string | null; nom: string | null } | null = null;
    if (prof.base === "joueur") {
      if (!input.joueurId) return { ok: false, error: "Choisissez la fiche du joueur à relier à ce compte." };
      const f = await c.admin.from("joueurs").select("id, prenom, nom, email").eq("id", input.joueurId).maybeSingle();
      if (!f.data) return { ok: false, error: "Fiche joueur introuvable." };
      const dejaEmail = String(f.data.email ?? "").trim().toLowerCase();
      if (dejaEmail && dejaEmail !== email) return { ok: false, error: `Cette fiche a déjà l'e-mail ${dejaEmail} : utilisez cet e-mail pour le compte.` };
      const autre = await c.admin.from("joueurs").select("id").ilike("email", email).neq("id", input.joueurId).limit(1);
      if (autre.data?.length) return { ok: false, error: "Cet e-mail est déjà utilisé par une autre fiche joueur." };
      fiche = { id: f.data.id as string, prenom: f.data.prenom as string | null, nom: f.data.nom as string | null };
    }
    const fullName = [input.prenom.trim() || fiche?.prenom, input.nom.trim() || fiche?.nom].filter(Boolean).join(" ") || email;
    const { data, error } = await c.admin.auth.admin.createUser({ email, password: input.motDePasse, email_confirm: true, user_metadata: { full_name: fullName } });
    if (error || !data.user) {
      const msg = error?.message ?? "Création impossible.";
      return { ok: false, error: /already|registered|exists/i.test(msg) ? "Un compte existe déjà avec cet email." : msg };
    }
    const id = data.user.id;
    const up = await c.admin.from("profiles").upsert({ id, email, full_name: fullName, prenom: input.prenom.trim() || null, nom: input.nom.trim() || null, actif: true, role: "viewer", frmt_role: "joueur" }, { onConflict: "id" });
    if (up.error) throw new Error(`Profil : ${up.error.message}`);
    await appliquerRoleBase(c.admin, id, prof.base);
    const acc = await c.admin.from("app_user_access").upsert({ user_id: id, profil_id: input.profilId, fonction: input.fonction.trim() || null, personnalise: false, updated_by: c.par, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (acc.error) throw new Error(acc.error.message);
    await ecrirePerms(c.admin, id, prof.perms);
    if (fiche) {
      const l = await c.admin.from("joueurs").update({ email }).eq("id", fiche.id);
      if (l.error) throw new Error(`Liaison fiche joueur : ${l.error.message}`);
    }
    if (input.notif20h) await setNotif(c.admin, email, true);
    await journal(c.admin, c.par, id, email, "Compte créé", { profil: prof.libelle });
    revalidatePath(PATH);
    return { ok: true, error: null, message: fiche ? `Compte créé pour ${email} et relié à sa fiche joueur : l'espace joueur est activé.` : `Compte créé pour ${email}.` };
  } catch (e) {
    return echec(e);
  }
}

export async function appliquerProfilAction(userId: string, profilId: string): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  const email = await emailDe(c.admin, userId);
  if (v3EstProprietaire(email)) return { ok: false, error: "Le compte administrateur principal est protégé." };
  try {
    const prof = await permsDuProfil(c.admin, profilId);
    await appliquerRoleBase(c.admin, userId, prof.base);
    const acc = await c.admin.from("app_user_access").upsert({ user_id: userId, profil_id: profilId, personnalise: false, updated_by: c.par, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (acc.error) throw new Error(acc.error.message);
    await ecrirePerms(c.admin, userId, prof.perms);
    await journal(c.admin, c.par, userId, email, "Profil appliqué", { profil: prof.libelle });
    revalidatePath(PATH);
    return { ok: true, error: null, message: `Profil « ${prof.libelle} » appliqué.` };
  } catch (e) {
    return echec(e);
  }
}

export async function enregistrerPermissionsAction(userId: string, perms: V3PermMap): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  const email = await emailDe(c.admin, userId);
  if (v3EstProprietaire(email)) return { ok: false, error: "Le compte administrateur principal est protégé." };
  try {
    const avant = await c.admin.from("app_user_permissions").select("module, acces, voir, ajouter, modifier, supprimer, exporter, perimetre").eq("user_id", userId);
    const avantMap: V3PermMap = {};
    for (const r of (avant.data ?? []) as (V3Permission & { module: string })[]) { const { module, ...rest } = r; avantMap[module] = rest; }
    await ecrirePerms(c.admin, userId, perms);
    const acc = await c.admin.from("app_user_access").upsert({ user_id: userId, personnalise: true, updated_by: c.par, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (acc.error) throw new Error(acc.error.message);
    const a = resume(avantMap), b = resume(perms);
    const changes: Record<string, string> = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) changes[V3_MODULE_MAP.get(k)?.libelle ?? k] = `${a[k] ?? "aucun"} → ${b[k] ?? "aucun"}`;
    await journal(c.admin, c.par, userId, email, "Permissions modifiées", changes);
    revalidatePath(PATH);
    return { ok: true, error: null, message: "Permissions enregistrées. Elles s'appliquent immédiatement." };
  } catch (e) {
    return echec(e);
  }
}

export async function infosCompteAction(userId: string, input: { prenom: string; nom: string; fonction: string; categories: string[]; joueurs: string[] }): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  const email = await emailDe(c.admin, userId);
  try {
    const full = [input.prenom.trim(), input.nom.trim()].filter(Boolean).join(" ");
    if (full) {
      const r = await c.admin.from("profiles").update({ prenom: input.prenom.trim() || null, nom: input.nom.trim() || null, full_name: full }).eq("id", userId);
      if (r.error) throw new Error(r.error.message);
    }
    const acc = await c.admin.from("app_user_access").upsert({
      user_id: userId, fonction: input.fonction.trim() || null,
      categories: [...new Set(input.categories)].slice(0, 50), joueurs: [...new Set(input.joueurs)].slice(0, 500),
      updated_by: c.par, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (acc.error) throw new Error(acc.error.message);
    await journal(c.admin, c.par, userId, email, "Fiche et périmètre modifiés", { fonction: input.fonction, categories: input.categories, joueurs: input.joueurs.length });
    revalidatePath(PATH);
    return { ok: true, error: null, message: "Fiche enregistrée." };
  } catch (e) {
    return echec(e);
  }
}

async function setNotif(admin: Admin, email: string, on: boolean) {
  const { data, error } = await admin.from("app_push_config").select("id, digest_emails").limit(1).maybeSingle();
  if (error || !data) throw new Error(`Notifications : ${error?.message ?? "configuration absente"}`);
  const liste = new Set(((data.digest_emails as string[] | null) ?? []).map((e) => e.toLowerCase()));
  if (on) liste.add(email.toLowerCase());
  else liste.delete(email.toLowerCase());
  const r = await admin.from("app_push_config").update({ digest_emails: [...liste].sort() }).eq("id", data.id);
  if (r.error) throw new Error(r.error.message);
}

export async function notifAction(userId: string, on: boolean): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  const email = await emailDe(c.admin, userId);
  if (!email) return { ok: false, error: "Compte introuvable." };
  try {
    await setNotif(c.admin, email, on);
    await journal(c.admin, c.par, userId, email, on ? "Programme 20h activé" : "Programme 20h coupé");
    revalidatePath(PATH);
    return { ok: true, error: null };
  } catch (e) {
    return echec(e);
  }
}

export async function motDePasseAction(userId: string, motDePasse: string): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  if (motDePasse.length < 8) return { ok: false, error: "Mot de passe : 8 caractères minimum." };
  const email = await emailDe(c.admin, userId);
  const { error } = await c.admin.auth.admin.updateUserById(userId, { password: motDePasse });
  if (error) return { ok: false, error: error.message };
  await journal(c.admin, c.par, userId, email, "Mot de passe réinitialisé");
  return { ok: true, error: null, message: "Mot de passe modifié." };
}

export async function actifAction(userId: string, actif: boolean): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  const email = await emailDe(c.admin, userId);
  if (v3EstProprietaire(email)) return { ok: false, error: "Le compte administrateur principal est protégé." };
  const { error } = await c.admin.auth.admin.updateUserById(userId, { ban_duration: actif ? "none" : "876000h" });
  if (error) return { ok: false, error: error.message };
  const r = await c.admin.from("profiles").update({ actif }).eq("id", userId);
  if (r.error) return { ok: false, error: r.error.message };
  await journal(c.admin, c.par, userId, email, actif ? "Compte réactivé" : "Compte désactivé");
  revalidatePath(PATH);
  return { ok: true, error: null, message: actif ? "Compte réactivé." : "Compte désactivé : il ne peut plus se connecter." };
}

/* ------------------------------- Profils ------------------------------- */

export async function enregistrerProfilAction(input: {
  id: string | null; libelle: string; description: string; roleBase: V3RoleBase; perms: V3PermMap; propager: boolean;
}): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  const libelle = input.libelle.trim();
  if (!libelle) return { ok: false, error: "Nom du profil obligatoire." };
  if (!["admin", "coach", "consultation", "joueur"].includes(input.roleBase)) return { ok: false, error: "Type de compte invalide." };
  try {
    let id = input.id;
    if (id) {
      const r = await c.admin.from("app_profils").update({ libelle, description: input.description.trim() || null, role_base: input.roleBase, updated_at: new Date().toISOString() }).eq("id", id);
      if (r.error) throw new Error(r.error.message);
    } else {
      const r = await c.admin.from("app_profils").insert({ libelle, description: input.description.trim() || null, role_base: input.roleBase, systeme: false }).select("id").single();
      if (r.error) throw new Error(r.error.message);
      id = r.data.id as string;
    }
    const lignes = nettoyer(input.perms);
    const del = await c.admin.from("app_profil_permissions").delete().eq("profil_id", id);
    if (del.error) throw new Error(del.error.message);
    if (lignes.length) {
      const ins = await c.admin.from("app_profil_permissions").insert(lignes.map((l) => ({ ...l, profil_id: id })));
      if (ins.error) throw new Error(ins.error.message);
    }
    let maj = 0;
    if (input.propager && input.id) {
      const { data } = await c.admin.from("app_user_access").select("user_id").eq("profil_id", id).eq("personnalise", false);
      for (const u of (data ?? []) as { user_id: string }[]) {
        const email = await emailDe(c.admin, u.user_id);
        if (v3EstProprietaire(email)) continue;
        await appliquerRoleBase(c.admin, u.user_id, input.roleBase);
        await ecrirePerms(c.admin, u.user_id, input.perms);
        maj++;
      }
    }
    await journal(c.admin, c.par, null, null, input.id ? "Profil modifié" : "Profil créé", { profil: libelle, comptes_mis_a_jour: maj, droits: resume(input.perms) });
    revalidatePath(PATH);
    return { ok: true, error: null, message: input.id ? `Profil enregistré${maj ? `, ${maj} compte(s) mis à jour` : ""}.` : "Profil créé." };
  } catch (e) {
    return echec(e);
  }
}

export async function supprimerProfilAction(id: string): Promise<V3PermResult> {
  const c = await ctx();
  if ("refus" in c) return c.refus;
  const { data } = await c.admin.from("app_profils").select("libelle, systeme").eq("id", id).maybeSingle();
  if (!data) return { ok: false, error: "Profil introuvable." };
  if (data.systeme) return { ok: false, error: "Les profils prédéfinis ne peuvent pas être supprimés." };
  const r = await c.admin.from("app_profils").delete().eq("id", id);
  if (r.error) return { ok: false, error: r.error.message };
  await journal(c.admin, c.par, null, null, "Profil supprimé", { profil: data.libelle });
  revalidatePath(PATH);
  return { ok: true, error: null, message: "Profil supprimé. Les comptes concernés gardent leurs droits actuels." };
}
