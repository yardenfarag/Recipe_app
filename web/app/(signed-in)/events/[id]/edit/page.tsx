"use client";

import { useParams } from "next/navigation";

import { EditEventPage } from "@/components/events/EventSetupPages";

export default function EditEventRoute() {
  const { id } = useParams<{ id: string }>();
  return <EditEventPage key={id} id={id} />;
}
