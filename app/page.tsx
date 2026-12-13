import { redirect } from "next/navigation";
import { getAuthUserFromServer } from "@/lib/auth/server-session";
import { v3PostLoginPath } from "@/v3/lib/roles.server";

export default async function Home() {
  const user = await getAuthUserFromServer();
  if (user) {
    redirect(v3PostLoginPath());
  }
  redirect("/auth/login");
}
