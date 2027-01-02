export function getBrowserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readBrowserStorageItem(key: string, storage?: Pick<Storage, "getItem">): string | null {
  try {
    const target = storage ?? getBrowserStorage();
    return target?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
