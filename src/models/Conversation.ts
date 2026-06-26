import mongoose, { Schema, models, model } from "mongoose";

const ConversationSchema = new Schema(
  {
    participants: [{ type: Schema.Types.ObjectId, ref: "User", required: true, index: true }],
    isGroup: { type: Boolean, default: false },
    title: String,
    lastMessage: String,
    lastMessageAt: Date,
    requestPending: { type: Boolean, default: false },
    requestFrom: { type: Schema.Types.ObjectId, ref: "User" },
    // Phase 6.6 — distinguish booking conversations from generic DMs so the
    // UI can show a private-files badge, and so admins can join as Dwindle
    // support without exposing the conversation publicly.
    kind: {
      type: String,
      enum: ["direct", "booking"],
      default: "direct",
      index: true,
    },
    booking: { type: Schema.Types.ObjectId, ref: "Booking" },
  },
  { timestamps: true }
);

const MessageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
    sender: { type: Schema.Types.ObjectId, ref: "User", required: true },
    content: String,
    attachmentUrl: String,
    attachmentName: String,
    attachmentSize: Number,
    readBy: [{ type: Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

export const Conversation = models.Conversation || model("Conversation", ConversationSchema);
export const Message = models.Message || model("Message", MessageSchema);
