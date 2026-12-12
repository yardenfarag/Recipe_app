const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * A random v4 UUID. A row the app adds gets its id here, so it can be changed or removed before the server has
 * answered (PIN-199). `crypto.randomUUID` is missing in Hermes and on plain-http pages, hence the fallback.
 */
export function newId(): string {
  const cryptoObj = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Ids made before PIN-199 (`list-…`, `guest-col-…`) are not UUIDs, and the database refuses them. */
export function isUuid(id: string): boolean {
  return UUID.test(id);
}
