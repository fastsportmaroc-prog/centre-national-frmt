import "server-only";

import { cache } from "react";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { v3RoleFromSession } from "./roles.server";

/** Une seule lecture session + rôle par requête (layout + page partagent le résultat). */
export const v3GetUser = cache(() => getAuthUserFromServer());

export const v3GetRole = cache(async () => v3RoleFromSession(await v3GetUser()));
