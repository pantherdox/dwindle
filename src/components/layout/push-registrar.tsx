"use client";
import { useEffect } from "react";
import {
  getVapidPublicKey,
  savePushSubscription,
} from "@/server/actions/notifications";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

// Silently registers the service worker and, if the user previously granted
// notification permission, ensures we have a current push subscription stored.
// We never prompt for permission here — the dedicated settings page does that.
export function PushRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    const run = async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        if (!("PushManager" in window)) return;
        if (Notification.permission !== "granted") return;
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          await savePushSubscription({
            endpoint: existing.endpoint,
            keys: serialiseKeys(existing),
            userAgent: navigator.userAgent,
          });
          return;
        }
        const vapid = await getVapidPublicKey();
        if (!vapid) return;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapid).buffer as ArrayBuffer,
        });
        await savePushSubscription({
          endpoint: sub.endpoint,
          keys: serialiseKeys(sub),
          userAgent: navigator.userAgent,
        });
      } catch (err) {
        console.warn("[push] register failed", err);
      }
    };
    run();
  }, []);
  return null;
}

function serialiseKeys(sub: globalThis.PushSubscription) {
  const p256dh = sub.getKey("p256dh");
  const auth = sub.getKey("auth");
  return {
    p256dh: p256dh ? bufToB64(p256dh) : "",
    auth: auth ? bufToB64(auth) : "",
  };
}

function bufToB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
