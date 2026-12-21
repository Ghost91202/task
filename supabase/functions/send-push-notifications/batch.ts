export interface OutboxRow {
  id: string;
  event_id: string;
  recipient_id: string;
  event_type: string;
  payload: {
    title?: string;
    body?: string;
    entity_type?: string;
    entity_id?: string;
  } | null;
  attempts: number;
}

export interface UserNotificationPref {
  user_id: string;
  notifications_enabled?: boolean | null;
}

export interface DetailedNotificationPref {
  user_id: string;
  study_rooms_enabled?: boolean | null;
  groups_enabled?: boolean | null;
  achievements_enabled?: boolean | null;
  messages_enabled?: boolean | null;
  message_requests_enabled?: boolean | null;
  mentions_enabled?: boolean | null;
  social_enabled?: boolean | null;
  quiet_hours_enabled?: boolean | null;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
  timezone?: string | null;
  preview_privacy?: string | null;
}

export interface ExpoPushMessage {
  to: string;
  sound: "default";
  title: string;
  body: string;
  channelId: string;
  categoryId?: string;
  threadId?: string;
  collapseId?: string;
  data: {
    eventId: string;
    kind: string;
    entityType: string | null;
    entityId: string | null;
  };
}

export interface QueuedPushDelivery {
  outboxId: string;
  recipientId: string;
  pushToken: string;
  attempts: number;
  message: ExpoPushMessage;
}

export function isQuietHoursNow(
  enabled: boolean,
  startHHMM: string,
  endHHMM: string,
  timezone: string,
  now: Date = new Date(),
): boolean {
  if (!enabled) return false;
  const parseMins = (v: string) => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const s = parseMins(startHHMM);
  const e = parseMins(endHHMM);
  if (s === null || e === null || s === e) return false;

  let curMins = now.getUTCHours() * 60 + now.getUTCMinutes();
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone || "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const hh = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    const mm = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    curMins = hh * 60 + mm;
  } catch {
    // Fallback to UTC if timezone string is invalid.
  }

  return s > e ? curMins >= s || curMins < e : curMins >= s && curMins < e;
}

export function isMessageEvent(eventType: string): boolean {
  return (
    eventType === "dm_message" ||
    eventType === "group_message" ||
    eventType === "message_reply" ||
    eventType === "message_accepted"
  );
}

export function shouldSuppressNotification(
  eventType: string,
  userPref: UserNotificationPref | undefined,
  notifPref: DetailedNotificationPref | undefined,
  now: Date = new Date(),
): boolean {
  if (userPref?.notifications_enabled === false) return true;
  if (!notifPref) return false;

  const isMsgEvent = isMessageEvent(eventType);
  const isMsgReqEvent = eventType === "message_request";
  const isMentionEvent = eventType === "mention";

  const categoryDisabled =
    (eventType.includes("room") && notifPref.study_rooms_enabled === false) ||
    (eventType.includes("group") && !isMsgEvent && notifPref.groups_enabled === false) ||
    (eventType.includes("achievement") && notifPref.achievements_enabled === false) ||
    (isMsgEvent && notifPref.messages_enabled === false) ||
    (isMsgReqEvent && notifPref.message_requests_enabled === false) ||
    (isMentionEvent && notifPref.mentions_enabled === false) ||
    (!eventType.includes("room") &&
      !eventType.includes("group") &&
      !eventType.includes("achievement") &&
      !isMsgEvent &&
      !isMsgReqEvent &&
      !isMentionEvent &&
      notifPref.social_enabled === false);

  if (categoryDisabled) return true;

  return isQuietHoursNow(
    Boolean(notifPref.quiet_hours_enabled),
    notifPref.quiet_hours_start ?? "22:00",
    notifPref.quiet_hours_end ?? "07:00",
    notifPref.timezone ?? "UTC",
    now,
  );
}

export function buildPushMessage(
  row: OutboxRow,
  pushToken: string,
  notifPref: DetailedNotificationPref | undefined,
): ExpoPushMessage {
  const payload = row.payload ?? {};
  const isMsgEvent = isMessageEvent(row.event_type);
  const isMsgReqEvent = row.event_type === "message_request";
  const privacyMode = notifPref?.preview_privacy ?? "hide_sensitive";

  const pushTitle = privacyMode === "generic" ? "7ask" : payload.title ?? "7ask notification";
  const pushBody =
    privacyMode === "generic"
      ? isMsgEvent || isMsgReqEvent
        ? "You have a new message."
        : "Open 7ask to view your activity."
      : privacyMode === "hide_sensitive" &&
          (payload.entity_type === "journal" ||
            payload.entity_type === "group" ||
            payload.entity_type === "conversation")
        ? isMsgEvent
          ? "New message"
          : "Open 7ask to view this private study update."
        : payload.body ?? "Open 7ask for the latest update.";

  const threadId =
    payload.entity_type === "conversation" && payload.entity_id
      ? `conv_${payload.entity_id}`
      : undefined;

  return {
    to: pushToken,
    sound: "default",
    title: pushTitle,
    body: pushBody,
    channelId: isMsgEvent || isMsgReqEvent ? "messages" : "default",
    ...(isMsgEvent ? { categoryId: "7ask_direct_message" } : {}),
    ...(threadId ? { threadId, collapseId: threadId } : {}),
    data: {
      eventId: row.event_id,
      kind: row.event_type,
      entityType: payload.entity_type ?? null,
      entityId: payload.entity_id ?? null,
    },
  };
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  if (size <= 0) throw new Error("Chunk size must be positive");
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function collectInvalidTokens(
  receiptEntries: { status?: string; details?: { error?: string } }[],
  deliveries: Pick<QueuedPushDelivery, "recipientId" | "pushToken">[],
): { recipientId: string; pushToken: string }[] {
  const invalid: { recipientId: string; pushToken: string }[] = [];
  receiptEntries.forEach((entry, index) => {
    const target = deliveries[index];
    if (
      target &&
      entry.status === "error" &&
      ["DeviceNotRegistered", "InvalidCredentials"].includes(entry.details?.error ?? "")
    ) {
      invalid.push({ recipientId: target.recipientId, pushToken: target.pushToken });
    }
  });
  return invalid;
}

export function computeNextAttemptIso(attempts: number, nowMs: number = Date.now()): string {
  const delayMs = Math.min(60_000 * Math.pow(2, attempts), 60 * 60 * 1000);
  return new Date(nowMs + delayMs).toISOString();
}
