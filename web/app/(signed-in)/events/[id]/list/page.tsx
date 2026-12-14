"use client";

import { useParams } from "next/navigation";

import { EventListPage } from "@/components/events/EventListPage";

export default function EventListRoute() {
  const { id } = useParams<{ id: string }>();
  return <EventListPage key={id} id={id} />;
}
