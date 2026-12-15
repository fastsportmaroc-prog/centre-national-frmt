import { redirect } from "next/navigation";
import { v3GetAcces, v3HomeFromAcces } from "@/v3/lib/acces.server";

export default async function V3IndexPage() {
  redirect(v3HomeFromAcces(await v3GetAcces()));
}
