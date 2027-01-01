/**
 * The front door (pinch-app.io/app), decided before the page paints (PIN-174).
 *
 * The session lives in localStorage (ADR 026), so the server can't tell who is signed in, and the app's own check
 * (RequireAuth) only runs once the JavaScript has loaded. For a first-time visitor that meant a blank "Loading" page,
 * then the welcome page as a second load: about 2 s before anything showed. This script runs in <head>, reads the
 * same storage synchronously, and sends a signed-out visitor on before the page has drawn anything or fetched its
 * scripts. Signed-in visitors are never sent anywhere by it: only the absence of a stored session moves them on, so a
 * signed-in person can't see the welcome page by mistake. When storage can't be read, the script does nothing and
 * RequireAuth decides, as before.
 *
 * It also tells the welcome page to stay hidden for a stored session, as the page then forwards to the app. See
 * `WELCOME_WAIT_ATTRIBUTE`. (A page whose words are still in the wrong language is held by bootScript, lib/theme.ts.)
 *
 * Kept small and dependency-free; it is inlined as a string in app/layout.tsx, next to the theme's boot script.
 */
import { ONBOARDING_COMPLETE_KEY } from "@shared/lib/onboardingStorage";

import { WELCOME_PATH } from "@/lib/onboarding/paths";

/** The app's base path (next.config.ts). */
export const BASE_PATH = "/app";

/** On <html> while the welcome page must not show yet. globals.css hides the page under it; WelcomeScreen removes it. */
export const WELCOME_WAIT_ATTRIBUTE = "data-welcome-wait";

/** supabase-js keeps the session under `sb-<project>-auth-token` (lib/supabase.ts uses its default key). */
const SESSION_KEY_PATTERN = /^sb-.+-auth-token$/;

export function frontDoorScript(): string {
  return `(function(){try{
var s=localStorage,d=document.documentElement,b=${JSON.stringify(BASE_PATH)};
var signedIn=false;for(var i=0;i<s.length;i++){var k=s.key(i);if(k&&${SESSION_KEY_PATTERN.toString()}.test(k)){signedIn=true;break;}}
var p=location.pathname.replace(/\\/+$/,"");
if(p===b&&!signedIn){
var q=location.search.length>1?location.search:"";
var to=s.getItem(${JSON.stringify(ONBOARDING_COMPLETE_KEY)})==="true"
?b+"/auth?mode=signin"+(q?"&next="+encodeURIComponent("/"+q):"")
:b+${JSON.stringify(WELCOME_PATH)};
d.style.visibility="hidden";if(window.stop)window.stop();location.replace(to);return;}
if(signedIn&&p===b+${JSON.stringify(WELCOME_PATH)})d.setAttribute(${JSON.stringify(WELCOME_WAIT_ATTRIBUTE)},"");
}catch(e){}})();`;
}
