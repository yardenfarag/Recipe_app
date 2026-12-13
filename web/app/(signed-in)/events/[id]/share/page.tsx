"use client";

import { useParams } from "next/navigation";

import { EventSharePage } from "@/components/events/EventSharePage";

export default function EventShareRoute() {
  const { id } = useParams<{ id: string }>();
  return <EventSharePage key={id} id={id} />;
}
