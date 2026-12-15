import { useMemo } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { suggestDisplayName } from '@shared/lib/household';

/** The account's first name, as a first guess the person can change: in a household, or on a recipe they share. */
export function useSuggestedDisplayName(): string {
  const { user } = useAuth();
  return useMemo(() => {
    const meta = (user?.user_metadata ?? {}) as { full_name?: unknown; name?: unknown };
    const fullName =
      typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : null;
    return suggestDisplayName({ fullName, email: user?.email ?? null });
  }, [user?.email, user?.user_metadata]);
}
