/**
 * What auth needs on the web beyond the shared calls (shared/lib/supabase/auth.ts): Google through a full-page
 * redirect, reset links that return to this site, and sign-out.
 */
import { forgetPerUser } from "@shared/lib/perUser";
import { friendlyAuthError, requestPasswordReset as requestSharedPasswordReset } from "@shared/lib/supabase/auth";

import { flushActivity, logAuth } from "@/lib/activity/activityLog";
import { forgetChats } from "@/lib/chat/chatStorage";
import { clearDraft } from "@/lib/cookbook/bookSelection";
import { forgetLibrary } from "@/lib/library/libraryCache";
import { forgetPantry } from "@/lib/pantry/pantryCache";
import { rememberNextPath } from "@/lib/nextPath";
import { authRedirectUrl, getSupabase } from "@/lib/supabase";

/**
 * Leaves for Google and comes back to /app/auth-callback, which finishes sign-in and goes to `next`.
 * A popup loses window.opener on Google's pages, so it can't report back; a redirect is more reliable.
 */
export async function signInWithGoogle(next: string): Promise<never> {
  rememberNextPath(next);
  const { data, error } = await getSupabase().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: authRedirectUrl("auth-callback"), skipBrowserRedirect: true },
  });
  if (error) throw friendlyAuthError(error, "social");
  if (!data.url) throw new Error("Google sign-in could not be started. Please try again.");
  window.location.assign(data.url);
  return new Promise<never>(() => {});
}

export async function requestPasswordReset(email: string): Promise<void> {
  await requestSharedPasswordReset(email, authRedirectUrl("reset-password"));
}

export async function signOut(): Promise<void> {
  // Logged and sent before the session goes, so these rows stay with the account (ADR 020).
  logAuth("auth.logout");
  await flushActivity();
  const { error } = await getSupabase().auth.signOut();
  if (error) throw error;
  // Recipes, collections, the list, the pantry and the plan are kept in memory between visits; they don't outlast the session.
  forgetLibrary();
  forgetPerUser();
  // Nor does the copy of the pantry the Library's filter reads (PIN-195).
  forgetPantry();
  // Nor the cookbook being put together, which can have the cook's name on it (PIN-240).
  clearDraft();
  // Nor the Pinchat conversations kept in this browser (PIN-245).
  forgetChats();
}
