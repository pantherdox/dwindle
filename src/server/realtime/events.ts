// Event name constants shared by server publishers and client subscribers.
export const RT_EVENTS = {
  message: "message",
  messageRead: "message-read",
  typing: "typing",
  notification: "notification",
  notificationRead: "notification-read",
  connectionAccepted: "connection-accepted",
  scoreChanged: "score-changed",
  threadComment: "thread-comment",
} as const;

export type RtEvent = (typeof RT_EVENTS)[keyof typeof RT_EVENTS];
