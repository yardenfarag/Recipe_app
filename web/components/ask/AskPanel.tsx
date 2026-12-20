"use client";

import { AskChat } from "@/components/ask/AskChat";
import { Tile } from "@/components/ui/Tile";
import { useAsk } from "@/lib/ask/useAsk";

/** Snap's third mode (PIN-211): a conversation that ends in a recipe. */
export function AskPanel() {
  const flow = useAsk();
  return (
    <Tile as="section" className="flex min-h-[26rem] flex-col p-4 sm:p-5 lg:min-h-[34rem]" data-testid="ask-panel">
      <AskChat flow={flow} />
    </Tile>
  );
}
