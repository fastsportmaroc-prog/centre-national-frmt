export function v3LogError(scope: string, error: { message?: string } | string | null | undefined) {
  const message = typeof error === "string" ? error : error?.message ?? String(error);
  console.error(`[v3] ${scope}: ${message}`);
}
