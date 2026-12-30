/**
 * Which app this code is running in: the web app, or a phone app. Shared code can't tell, so each app says so when
 * it creates its Supabase client (`initSupabaseClient({ app })` in `supabase/client.ts`).
 *
 * For the few things the server opens in one app before the other, such as Pinchat's switch (ADR 046). A phone is
 * the default because the server reads silence as a phone: the builds already on phones tell it nothing.
 */
export type ClientApp = 'web' | 'phone';

let current: ClientApp = 'phone';

export function setClientApp(app: ClientApp): void {
  current = app;
}

export function clientApp(): ClientApp {
  return current;
}
