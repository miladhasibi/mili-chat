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
export const outgoingSchema = v.object({
  conversationId: uuidSchema,
  clientId: uuidSchema,
  attachmentId: v.optional(uuidSchema),
  replyId: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2147483647))),
  text: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(4000)),
});
export type Outgoing = v.InferOutput<typeof outgoingSchema>;
export interface Message extends Outgoing {
  id: number;
  mime?: string;
  senderId: string;
  quote?: string;
  sentAt: string;
}
export interface Conversation {
  id: string;
  peer: Profile;
  lastText: string | null;
  lastAt: string | null;
}
export interface Events {
  "message:created": (message: Message) => void;
  "conversations:changed": () => void;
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
