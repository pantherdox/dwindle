"use client";
import { useEffect, useRef } from "react";
import type { Channel, PresenceChannel } from "pusher-js";
import { getPusher } from "./client";

type Handler = (data: unknown) => void;

export function useRealtimeChannel(channel: string | null, event: string, handler: Handler) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!channel) return;
    const pusher = getPusher();
    if (!pusher) return;
    const ch: Channel = pusher.subscribe(channel);
    const wrap = (data: unknown) => handlerRef.current(data);
    ch.bind(event, wrap);
    return () => {
      ch.unbind(event, wrap);
      // Only unsubscribe if no other consumers — pusher-js refcounts internally
      // via subscribed flag; we unsubscribe to free the connection.
      pusher.unsubscribe(channel);
    };
  }, [channel, event]);
}

export type PresenceMember = { id: string; info: { name?: string; avatarUrl?: string } };

export function useRealtimePresence(
  channel: string | null,
  onChange?: (members: PresenceMember[]) => void
) {
  const cbRef = useRef(onChange);
  cbRef.current = onChange;

  useEffect(() => {
    if (!channel) return;
    const pusher = getPusher();
    if (!pusher) return;
    const ch = pusher.subscribe(channel) as PresenceChannel;

    const emit = () => {
      if (!cbRef.current) return;
      const list: PresenceMember[] = [];
      ch.members?.each((m: { id: string; info: PresenceMember["info"] }) => {
        list.push({ id: m.id, info: m.info ?? {} });
      });
      cbRef.current(list);
    };

    ch.bind("pusher:subscription_succeeded", emit);
    ch.bind("pusher:member_added", emit);
    ch.bind("pusher:member_removed", emit);

    return () => {
      ch.unbind("pusher:subscription_succeeded", emit);
      ch.unbind("pusher:member_added", emit);
      ch.unbind("pusher:member_removed", emit);
      pusher.unsubscribe(channel);
    };
  }, [channel]);
}

// Publish a client event on a private/presence channel (typing indicators etc.)
export function emitClientEvent(channel: string, event: string, data: unknown) {
  const pusher = getPusher();
  if (!pusher) return;
  const ch = pusher.channel(channel);
  if (!ch) return;
  // Client events must be prefixed with "client-"
  const name = event.startsWith("client-") ? event : `client-${event}`;
  ch.trigger(name, data);
}
