"use client";

import { useParams } from "next/navigation";

import { ChatThread } from "@/components/ChatThread";

export default function ThreadPage() {
  const { userId } = useParams<{ userId: string }>();
  return <ChatThread key={userId} userId={userId} variant="page" />;
}
