import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { v3HomeForRole } from "@/v3/lib/nav";
import { v3RoleFromUser } from "@/v3/lib/roles";

export default async function V3IndexPage() {
  const user = await getAuthUserFromServer();
  redirect(v3HomeForRole(v3RoleFromUser(user)));
}
