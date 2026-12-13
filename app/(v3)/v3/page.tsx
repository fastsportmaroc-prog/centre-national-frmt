import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3RoleFromSession } from "@/v3/lib/roles.server";

export default async function V3IndexPage() {
  const user = await getAuthUserFromServer();
  redirect(v3HomeForRole(await v3RoleFromSession(user)));
}
