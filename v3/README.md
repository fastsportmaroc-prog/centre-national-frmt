# CNE Planning (V3)

App web **responsive** du Centre National FRMT. Même projet Next.js et **même Supabase** que le back-office. Le back-office `/v2` n’est pas modifié.

## Ouvrir en local

Serveur déjà utilisé par le projet :

```
http://localhost:3000/v3
```

Connexion : même écran `/auth/login`. Après login, aller sur `/v3` (ou `?redirect=/v3`).

## Rôles (lus depuis `profiles.role`, sans ALTER)

| Compte FRMT | Menu V3 |
|-------------|---------|
| admin, direction | Programme, Terrains, Hébergement, Repas |
| coach, entraîneur | Programme, Terrains, Aujourd’hui |
| consultation (`app_user_roles`) | Programme + Terrains, lecture seule |
| joueur (et autres) | Aujourd’hui, Semaine, Mon QR |

## Données

Migrations (à coller dans Supabase) : `065_app_cne_planning_phase1.sql`, `066_app_notifications_lecture.sql`, `067_app_user_roles_consultation.sql`

Tables nouvelles : `app_axes`, `app_programmes`, `app_seances`, `app_seance_joueurs`, `app_notifications`, `app_user_roles`.

Lecture seule des tables existantes : `joueurs`, `entraineurs`, `infrastructures`, `reservations_infrastructure`, `profiles`.
