"use client";
import PusherClient from "pusher-js";

let singleton: PusherClient | null | undefined;

export function getPusher(): PusherClient | null {
  if (singleton !== undefined) return singleton;
  const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
  if (!key || !cluster) {
    singleton = null;
    return null;
  }
  singleton = new PusherClient(key, {
    cluster,
    authEndpoint: "/api/pusher/auth",
    forceTLS: true,
  });
  return singleton;
}

export function realtimeAvailable(): boolean {
  return getPusher() !== null;
}
