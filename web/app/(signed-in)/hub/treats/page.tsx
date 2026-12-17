import { Suspense } from "react";

import { PetTreatsScreen } from "@/components/hub/PetTreatsScreen";

/** Treats for dogs and cats (PIN-243). A fixed segment, so it wins over /hub/[id]. Like the Hub's list, it needs an account. */
export default function PetTreatsPage() {
  return (
    // useSearchParams needs a boundary; the page itself loads after sign-in, in the browser.
    <Suspense>
      <PetTreatsScreen />
    </Suspense>
  );
}
