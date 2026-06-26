"use client";
import { useRealtimePresence } from "@/lib/realtime/use-channel";

// Subscribes the current user to the global presence-online channel so
// other tabs/users see them as online. No UI — purely a side-effect.
export function PresenceBinder() {
  useRealtimePresence("presence-online");
  return null;
}
