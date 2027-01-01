export type AccountIdentity = { code: string; name: string };

function normalizeAccountIdentity(value: string): string {
  return value.trim().replace(/\\s+/g, " ").toLocaleLowerCase();
}

/** Validate a new account master row before it is persisted. */
export function validateNewAccount(
  accounts: AccountIdentity[],
  code: string,
  name: string,
  opening: number,
): boolean {
  const normalizedCode = normalizeAccountIdentity(code);
  const normalizedName = normalizeAccountIdentity(name);
  if (!normalizedCode || !normalizedName || !Number.isFinite(opening) || opening < 0) return false;
  return !accounts.some(account =>
    normalizeAccountIdentity(account.code) === normalizedCode
    || normalizeAccountIdentity(account.name) === normalizedName
  );
}
