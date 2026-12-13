import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isQuietHoursNow(enabled: boolean, startHHMM: string, endHHMM: string, timezone: string): boolean {
  if (!enabled) return false;
  const parseMins = (v: string) => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const s = parseMins(startHHMM);
  const e = parseMins(endHHMM);
  if (s === null || e === null || s === e) return false;

  let curMins = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone || "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const hh = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    const mm = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    curMins = hh * 60 + mm;
  } catch { }

  return s > e ? curMins >= s || curMins < e : curMins >= s && curMins < e;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({ ok: true });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Push delivery is not configured" }, 503);
  }

  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.endsWith(serviceRoleKey)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: rows, error: outboxError } = await supabase
    .from("notification_outbox")
    .select("id,event_id,recipient_id,event_type,payload,attempts")
    .eq("status", "pending")
    .lte("next_attempt_at", new Date().toISOString())
    .lt("attempts", 5)
    .limit(100);

  if (outboxError) return jsonResponse({ error: outboxError.message }, 500);

  let delivered = 0;
  let suppressed = 0;
  let failed = 0;

  for (const row of rows ?? []) {
    await supabase
      .from("notification_outbox")
      .update({ status: "processing", attempts: Number(row.attempts) + 1 })
      .eq("id", row.id);

    const [
      { data: userPref },
      { data: notifPref },
      { data: devices, error: deviceError },
    ] = await Promise.all([
      supabase.from("user_preferences").select("notifications_enabled").eq("user_id", row.recipient_id).maybeSingle(),
      supabase.from("notification_preferences").select("*").eq("user_id", row.recipient_id).maybeSingle(),
      supabase.from("push_devices").select("push_token").eq("user_id", row.recipient_id).eq("active", true),
    ]);

    const isMsgEvent =
      row.event_type === "dm_message" ||
      row.event_type === "group_message" ||
      row.event_type === "message_reply" ||
      row.event_type === "message_accepted";
    const isMsgReqEvent = row.event_type === "message_request";
    const isMentionEvent = row.event_type === "mention";

    const categorySuppressed =
      userPref?.notifications_enabled === false ||
      (notifPref &&
        ((row.event_type.includes("room") && notifPref.study_rooms_enabled === false) ||
          (row.event_type.includes("group") && !isMsgEvent && notifPref.groups_enabled === false) ||
          (row.event_type.includes("achievement") && notifPref.achievements_enabled === false) ||
          (isMsgEvent && notifPref.messages_enabled === false) ||
          (isMsgReqEvent && notifPref.message_requests_enabled === false) ||
          (isMentionEvent && notifPref.mentions_enabled === false) ||
          (!row.event_type.includes("room") &&
            !row.event_type.includes("group") &&
            !row.event_type.includes("achievement") &&
            !isMsgEvent &&
            !isMsgReqEvent &&
            !isMentionEvent &&
            notifPref.social_enabled === false))) ||
      (notifPref &&
        isQuietHoursNow(
          Boolean(notifPref.quiet_hours_enabled),
          notifPref.quiet_hours_start ?? "22:00",
          notifPref.quiet_hours_end ?? "07:00",
          notifPref.timezone ?? "UTC"
        ));

    if (categorySuppressed) {
      await supabase
        .from("notification_outbox")
        .update({ status: "suppressed", last_error: "Recipient notification preferences or quiet hours" })
        .eq("id", row.id);
      suppressed++;
      continue;
    }

    if (deviceError || !devices?.length) {
      await supabase
        .from("notification_outbox")
        .update({ status: "delivered", delivered_at: new Date().toISOString() })
        .eq("id", row.id);
      continue;
    }

    const payload = row.payload as { title?: string; body?: string; entity_type?: string; entity_id?: string };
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

    const messages = devices.map((device) => ({
      to: device.push_token,
      sound: "default",
      title: pushTitle,
      body: pushBody,
      channelId: isMsgEvent || isMsgReqEvent ? "messages" : "default",
      categoryId: isMsgEvent ? "7ask_direct_message" : undefined,
      ...(threadId ? { threadId, collapseId: threadId } : {}),
      data: {
        eventId: row.event_id,
        kind: row.event_type,
        entityType: payload.entity_type ?? null,
        entityId: payload.entity_id ?? null,
      },
    }));

    try {
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(messages),
      });

      if (!response.ok) throw new Error(`Expo Push HTTP ${response.status}`);
      const receipt = await response.json();
      const receiptEntries = Array.isArray(receipt.data) ? receipt.data : [];

      const invalidTokens: string[] = [];
      receiptEntries.forEach((entry: { status?: string; details?: { error?: string } }, index: number) => {
        if (
          entry.status === "error" &&
          ["DeviceNotRegistered", "InvalidCredentials"].includes(entry.details?.error ?? "") &&
          devices[index]?.push_token
        ) {
          invalidTokens.push(devices[index].push_token);
        }
      });

      if (invalidTokens.length > 0) {
        await supabase
          .from("push_devices")
          .update({ active: false })
          .eq("user_id", row.recipient_id)
          .in("push_token", invalidTokens);
      }

      await supabase
        .from("notification_outbox")
        .update({ status: "delivered", delivered_at: new Date().toISOString(), last_error: null })
        .eq("id", row.id);
      delivered++;
    } catch (error) {
      const attempts = Number(row.attempts) + 1;
      const delayMs = Math.min(60_000 * Math.pow(2, attempts), 60 * 60 * 1000);
      await supabase
        .from("notification_outbox")
        .update({
          status: attempts >= 5 ? "failed" : "pending",
          next_attempt_at: new Date(Date.now() + delayMs).toISOString(),
          last_error: error instanceof Error ? error.message : "Push delivery failed",
        })
        .eq("id", row.id);
      failed++;
    }
  }

  return jsonResponse({ processed: delivered + suppressed + failed, delivered, suppressed, failed });
});
