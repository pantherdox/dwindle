"use client";
import { useState, useTransition } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  deletePushSubscription,
  getVapidPublicKey,
  savePushSubscription,
  updatePreferences,
} from "@/server/actions/notifications";

type Channels = {
  message?: boolean;
  connectionRequest?: boolean;
  interest?: boolean;
  milestoneVerified?: boolean;
  ndaRequest?: boolean;
};

type Prefs = {
  inApp: Channels;
  email: Channels;
  push: { message?: boolean; interest?: boolean };
  digest: "instant" | "daily" | "weekly" | "off";
};

const CATEGORIES: { key: keyof Channels; label: string; desc: string }[] = [
  { key: "message", label: "Direct messages", desc: "New DMs and chat replies" },
  { key: "connectionRequest", label: "Connection requests", desc: "Someone wants to connect" },
  { key: "interest", label: "Interest in your startup", desc: "Investors express interest" },
  { key: "milestoneVerified", label: "Milestone verifications", desc: "Investors verify your proof" },
  { key: "ndaRequest", label: "NDA / DD room requests", desc: "Access requests on your data room" },
];

export function NotificationPrefsForm({ initial }: { initial: Prefs }) {
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  const save = (next: Prefs) => {
    setPrefs(next);
    setSaved(false);
    start(async () => {
      try {
        await updatePreferences(next);
        setSaved(true);
        setTimeout(() => setSaved(false), 1800);
      } catch {
        // ignore
      }
    });
  };

  const toggleInApp = (key: keyof Channels) =>
    save({ ...prefs, inApp: { ...prefs.inApp, [key]: !(prefs.inApp[key] ?? true) } });
  const toggleEmail = (key: keyof Channels) =>
    save({ ...prefs, email: { ...prefs.email, [key]: !(prefs.email[key] ?? true) } });
  const togglePush = (key: "message" | "interest") =>
    save({ ...prefs, push: { ...prefs.push, [key]: !(prefs.push[key] ?? true) } });
  const setDigest = (digest: Prefs["digest"]) => save({ ...prefs, digest });

  const enablePush = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushStatus("This browser doesn't support web push.");
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus("Permission denied.");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const vapid = await getVapidPublicKey();
      if (!vapid) {
        setPushStatus("Push not configured on the server (VAPID keys missing).");
        return;
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid).buffer as ArrayBuffer,
      });
      await savePushSubscription({
        endpoint: sub.endpoint,
        keys: serialiseKeys(sub),
        userAgent: navigator.userAgent,
      });
      setPushStatus("Push notifications enabled on this device.");
    } catch (err) {
      console.error(err);
      setPushStatus("Failed to enable push.");
    }
  };

  const disablePush = async () => {
    if (!("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await deletePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setPushStatus("Push disabled on this device.");
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <h2 className="font-semibold">In-app notifications</h2>
          <p className="text-xs text-text-muted mt-1">
            Show in the bell icon and update counters in real time.
          </p>
        </CardHeader>
        <CardBody className="space-y-3">
          {CATEGORIES.map((c) => (
            <Row
              key={c.key}
              label={c.label}
              desc={c.desc}
              checked={prefs.inApp[c.key] !== false}
              onChange={() => toggleInApp(c.key)}
            />
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Email</h2>
          <p className="text-xs text-text-muted mt-1">
            Sent via Resend. Digest schedule applies to all enabled categories.
          </p>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap gap-2 mb-2">
            {(["instant", "daily", "weekly", "off"] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDigest(d)}
                disabled={pending}
                className={
                  "px-3 h-8 rounded-md text-xs font-mono uppercase " +
                  (prefs.digest === d
                    ? "bg-primary text-white"
                    : "bg-surface-2 text-text-muted hover:text-text")
                }
              >
                {d}
              </button>
            ))}
          </div>
          {CATEGORIES.map((c) => (
            <Row
              key={c.key}
              label={c.label}
              desc={c.desc}
              checked={prefs.email[c.key] !== false}
              onChange={() => toggleEmail(c.key)}
              disabled={prefs.digest === "off"}
            />
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-semibold">Web push</h2>
          <p className="text-xs text-text-muted mt-1">
            Push notifications work even when Dwindle is closed.
          </p>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={enablePush}>Enable on this device</Button>
            <Button size="sm" variant="outline" onClick={disablePush}>Disable</Button>
            {pushStatus && (
              <span className="text-xs text-text-muted">{pushStatus}</span>
            )}
          </div>
          <Row
            label="New messages"
            desc="Push when a DM lands and the tab isn't focused"
            checked={prefs.push.message !== false}
            onChange={() => togglePush("message")}
          />
          <Row
            label="Interest in your startup"
            desc="Push when an investor expresses interest"
            checked={prefs.push.interest !== false}
            onChange={() => togglePush("interest")}
          />
        </CardBody>
      </Card>

      <div className="h-6 text-xs text-text-muted">
        {pending ? "Saving…" : saved ? "Saved ✓" : ""}
      </div>
    </div>
  );
}

function Row({
  label,
  desc,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={
        "flex items-center justify-between gap-4 " + (disabled ? "opacity-50" : "")
      }
    >
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-text-muted">{desc}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={onChange}
        className={
          "relative inline-flex h-6 w-11 items-center rounded-full transition-colors " +
          (checked ? "bg-primary" : "bg-surface-2")
        }
      >
        <span
          className={
            "inline-block h-5 w-5 transform rounded-full bg-white transition-transform " +
            (checked ? "translate-x-5" : "translate-x-1")
          }
        />
      </button>
    </label>
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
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
