"use client";

import { useParams } from "next/navigation";

import { EventPage } from "@/components/events/EventPage";

export default function EventRoute() {
  const { id } = useParams<{ id: string }>();
  return <EventPage key={id} id={id} />;
}
