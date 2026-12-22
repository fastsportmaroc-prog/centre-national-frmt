import type { V3Permission } from "./modules";

export type V3RoleBase = "admin" | "coach" | "consultation" | "joueur";

export const V3_ROLE_BASE: { value: V3RoleBase; label: string; detail: string }[] = [
  { value: "admin", label: "Administration", detail: "Personnel administratif du Centre" },
  { value: "coach", label: "Encadrement sportif", detail: "Coachs, kinés, préparateurs" },
  { value: "consultation", label: "Consultation / gestion", detail: "Direction, finances, partenaires" },
  { value: "joueur", label: "Joueur", detail: "Accès à ses propres informations" },
];

export type V3PermMap = Record<string, V3Permission>;

export type V3ProfilAdmin = {
  id: string;
  code: string | null;
  libelle: string;
  description: string | null;
  roleBase: V3RoleBase;
  systeme: boolean;
  perms: V3PermMap;
  nbComptes: number;
};

export type V3CompteAdmin = {
  id: string;
  email: string;
  nom: string | null;
  photo: string | null;
  fonction: string | null;
  profilId: string | null;
  personnalise: boolean;
  categories: string[];
  joueurs: string[];
  perms: V3PermMap;
  actif: boolean;
  derniereConnexion: string | null;
  creeLe: string | null;
  notif20h: boolean;
  telephonesPush: number;
  proprietaire: boolean;
  joueurLie: string | null;
};

export type V3LogLigne = { id: number; at: string; par: string | null; cible: string | null; action: string; detail: Record<string, unknown> | null };

export type V3PermAdminLoad = {
  ready: boolean;
  error: string | null;
  comptes: V3CompteAdmin[];
  profils: V3ProfilAdmin[];
  journal: V3LogLigne[];
  categories: string[];
  joueurs: { id: string; nom: string; prenom: string; nomFamille: string; categorie: string | null; email: string | null }[];
};

export type V3PermResult = { ok: boolean; error: string | null; message?: string };
