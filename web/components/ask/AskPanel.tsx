"use client";

import { useEffect } from "react";

import { AskChat } from "@/components/ask/AskChat";
import { Tile } from "@/components/ui/Tile";
import { useAsk } from "@/lib/ask/useAsk";

/** Snap's third mode (PIN-211): a conversation that ends in a recipe. `startWith` is sent as soon as it opens. */
export function AskPanel({ startWith }: { startWith?: string }) {
  const flow = useAsk();
  useEffect(() => {
    if (startWith) flow.start(startWith);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);
  return (
    <Tile as="section" className="flex min-h-[26rem] flex-col p-4 sm:p-5 lg:min-h-[34rem]" data-testid="ask-panel">
      <AskChat flow={flow} />
    </Tile>
  );
}
