/**
 * Whether someone is signed in on this phone, for code outside React (the Supabase client's fetch). AuthProvider
 * keeps it. It stays true while an expired session can't be renewed, when supabase-js itself says "nobody".
 */
let signedIn = false;

export const isSignedIn = (): boolean => signedIn;

export function setSignedIn(next: boolean): void {
  signedIn = next;
}
