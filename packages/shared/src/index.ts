import * as v from "valibot";

export const usernameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.toLowerCase(),
  v.regex(/^[0-9_a-z]{3,32}$/u),
);

export const emailSchema = v.pipe(
  v.string(),
  v.trim(),
  v.toLowerCase(),
  v.email(),
  v.maxLength(254),
);
export const credentialsSchema = v.object({
  email: emailSchema,
  password: v.pipe(v.string(), v.minLength(8), v.maxLength(128)),
});
export const inviteSchema = v.object({
  ...credentialsSchema.entries,
  name: usernameSchema,
  token: v.pipe(v.string(), v.length(64)),
});
export interface Profile {
  id: string;
  name: string;
}
export const pageSize = 40;
export const uuidSchema = v.pipe(v.string(), v.uuid());
export const messageId = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2147483647));
export const readSchema = v.object({
  messageIds: v.pipe(v.array(messageId), v.minLength(1), v.maxLength(pageSize)),
});
export interface Receipt {
  conversationId: string;
  messageIds: number[];
}
export const outgoingSchema = v.object({
  conversationId: uuidSchema,
  clientId: uuidSchema,
  attachmentId: v.optional(uuidSchema),
  replyId: v.optional(messageId),
  text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(4000)),
});
export type Outgoing = v.InferOutput<typeof outgoingSchema>;
export const messageActionSchema = v.variant("action", [
  v.strictObject({ action: v.literal("edit"), text: outgoingSchema.entries.text }),
  v.strictObject({ action: v.literal("delete"), scope: v.picklist(["me", "everyone"]) }),
]);
export type MessageAction = v.InferOutput<typeof messageActionSchema>;
export type MessageChange = Pick<Message, "id" | "conversationId"> &
  ({ action: "edit"; text: string; editedAt: string } | { action: "delete" });
export interface Message extends Outgoing {
  id: number;
  seen: boolean | null;
  mime?: string;
  senderId: string;
  quote?: string;
  sentAt: string;
  editedAt: string | null;
}
export interface Conversation {
  id: string;
  peer: Profile;
  latest: number;
  lastText: string | null;
  lastAt: string | null;
  unreadCount: number;
  firstUnreadId: number | null;
}
export interface ConversationPage {
  conversations: Conversation[];
  totalUnread: number;
  next: string | null;
}
export interface Events {
  "limits:changed": () => void;
  "message:created": (message: Message, handled: (notified: boolean) => void) => void;
  "message:changed": (change: MessageChange) => void;
  "message:read": (receipt: Receipt) => void;
}
export interface Commands {
  "message:send": (message: Outgoing, ack: (message: Message | null) => void) => void;
}

export function normalize(text: string) {
  return text.toLowerCase().replaceAll("ي", "ی").replaceAll("ك", "ک");
}

export interface Limits {
  image: number;
  video: number;
  voice: number;
  voiceSeconds: number;
}

const positiveLimit = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10000));
const quota = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(1_000_000_000));
export const mediaSettingsSchema = v.strictObject({
  imageMB: positiveLimit,
  videoMB: positiveLimit,
  voiceSeconds: positiveLimit,
  userMB: quota,
  totalMB: quota,
});
export type MediaSettings = v.InferOutput<typeof mediaSettingsSchema>;
export const userActionSchema = v.variant("action", [
  v.strictObject({ action: v.literal("password"), password: credentialsSchema.entries.password }),
  v.strictObject({ action: v.literal("ban") }),
  v.strictObject({ action: v.literal("unban") }),
  v.strictObject({ action: v.literal("disconnect") }),
]);
export type UserAction = v.InferOutput<typeof userActionSchema>;
export interface ManagedUser extends Profile {
  email: string;
  banned: boolean;
  createdAt: string;
  bytes: number;
  sessions: number;
}
export interface AdminSession {
  email: string;
  mailEnabled: boolean;
}
export interface Invitation {
  email: string;
  expiresAt: string;
}
export interface IssuedInvitation extends Invitation {
  link: string;
  delivery: "sent" | "failed" | "manual";
}
export interface UserList {
  users: ManagedUser[];
  count: number;
  next: string | null;
}
export const adminPageSize = 25;
export interface StorageOverview {
  settings: MediaSettings;
  defaults: MediaSettings;
  usedBytes: number;
}
