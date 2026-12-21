import { createClient } from "@supabase/supabase-js";
import { isAuthorizedPushRequest } from "./auth.ts";
import {
  buildPushMessage,
  chunkArray,
  collectInvalidTokens,
  computeNextAttemptIso,
  shouldSuppressNotification,
  type DetailedNotificationPref,
  type OutboxRow,
  type QueuedPushDelivery,
  type UserNotificationPref,
} from "./batch.ts";

const OUTBOX_BATCH_LIMIT = 200;
const EXPO_PUSH_CHUNK_SIZE = 100;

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

async function claimOutboxRows(supabase: ReturnType<typeof createClient>): Promise<{
  rows: OutboxRow[];
  error: string | null;
}> {
  const { data: claimed, error: rpcError } = await supabase.rpc("claim_notification_outbox", {
    p_limit: OUTBOX_BATCH_LIMIT,
  });

  if (!rpcError && Array.isArray(claimed)) {
    return { rows: claimed as OutboxRow[], error: null };
  }

  // Fallback for environments where 20261221000700_claim_notification_outbox.sql is not yet applied.
  const { data: pendingRows, error: selectError } = await supabase
    .from("notification_outbox")
    .select("id,event_id,recipient_id,event_type,payload,attempts")
    .eq("status", "pending")
    .lte("next_attempt_at", new Date().toISOString())
    .lt("attempts", 5)
    .order("next_attempt_at", { ascending: true })
    .limit(OUTBOX_BATCH_LIMIT);

  if (selectError) {
    return { rows: [], error: selectError.message };
  }

  const rows = (pendingRows ?? []) as OutboxRow[];
  if (rows.length === 0) return { rows: [], error: null };

  const ids = rows.map((row) => row.id);
  await supabase.from("notification_outbox").update({ status: "processing" }).in("id", ids);

  return {
    rows: rows.map((row) => ({ ...row, attempts: Number(row.attempts) + 1 })),
    error: null,
  };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({ ok: true });
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Push delivery is not configured" }, 503);
  }

  const expectedSecret = Deno.env.get("PUSH_WEBHOOK_SECRET") || serviceRoleKey;
  if (!isAuthorizedPushRequest(request.headers.get("Authorization"), expectedSecret)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { rows, error: outboxError } = await claimOutboxRows(supabase);
  if (outboxError) return jsonResponse({ error: outboxError }, 500);
  if (rows.length === 0) {
    return jsonResponse({ processed: 0, delivered: 0, suppressed: 0, failed: 0 });
  }

  const recipientIds = [...new Set(rows.map((row) => row.recipient_id))];

  const [
    { data: userPrefs },
    { data: notifPrefs },
    { data: devices, error: deviceError },
  ] = await Promise.all([
    supabase
      .from("user_preferences")
      .select("user_id,notifications_enabled")
      .in("user_id", recipientIds),
    supabase
      .from("notification_preferences")
      .select("*")
      .in("user_id", recipientIds),
    supabase
      .from("push_devices")
      .select("user_id,push_token")
      .in("user_id", recipientIds)
      .eq("active", true),
  ]);

  const userPrefMap = new Map<string, UserNotificationPref>();
  for (const pref of (userPrefs ?? []) as UserNotificationPref[]) {
    userPrefMap.set(pref.user_id, pref);
  }

  const notifPrefMap = new Map<string, DetailedNotificationPref>();
  for (const pref of (notifPrefs ?? []) as DetailedNotificationPref[]) {
    notifPrefMap.set(pref.user_id, pref);
  }

  const devicesByUser = new Map<string, string[]>();
  if (!deviceError) {
    for (const device of (devices ?? []) as { user_id: string; push_token: string }[]) {
      const existing = devicesByUser.get(device.user_id) ?? [];
      existing.push(device.push_token);
      devicesByUser.set(device.user_id, existing);
    }
  }

  const suppressedIds: string[] = [];
  const noDeviceIds: string[] = [];
  const deliveries: QueuedPushDelivery[] = [];
  const now = new Date();

  for (const row of rows) {
    const userPref = userPrefMap.get(row.recipient_id);
    const notifPref = notifPrefMap.get(row.recipient_id);

    if (shouldSuppressNotification(row.event_type, userPref, notifPref, now)) {
      suppressedIds.push(row.id);
      continue;
    }

    const userTokens = devicesByUser.get(row.recipient_id) ?? [];
    if (userTokens.length === 0) {
      noDeviceIds.push(row.id);
      continue;
    }

    for (const token of userTokens) {
      deliveries.push({
        outboxId: row.id,
        recipientId: row.recipient_id,
        pushToken: token,
        attempts: Number(row.attempts),
        message: buildPushMessage(row, token, notifPref),
      });
    }
  }

  const nowIso = now.toISOString();
  if (suppressedIds.length > 0) {
    await supabase
      .from("notification_outbox")
      .update({ status: "suppressed", last_error: "Recipient notification preferences or quiet hours" })
      .in("id", suppressedIds);
  }
  if (noDeviceIds.length > 0) {
    await supabase
      .from("notification_outbox")
      .update({ status: "delivered", delivered_at: nowIso, last_error: null })
      .in("id", noDeviceIds);
  }

  const deliveredIds = new Set<string>();
  const failedRows = new Map<string, { attempts: number; error: string }>();
  const invalidTokensByUser = new Map<string, Set<string>>();

  for (const batch of chunkArray(deliveries, EXPO_PUSH_CHUNK_SIZE)) {
    try {
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(batch.map((item) => item.message)),
      });

      if (!response.ok) {
        throw new Error(`Expo Push HTTP ${response.status}`);
      }

      const receipt = await response.json();
      const receiptEntries = Array.isArray(receipt.data) ? receipt.data : [];

      for (const invalid of collectInvalidTokens(receiptEntries, batch)) {
        const tokens = invalidTokensByUser.get(invalid.recipientId) ?? new Set<string>();
        tokens.add(invalid.pushToken);
        invalidTokensByUser.set(invalid.recipientId, tokens);
      }

      for (const item of batch) {
        deliveredIds.add(item.outboxId);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Push delivery failed";
      for (const item of batch) {
        if (!deliveredIds.has(item.outboxId)) {
          failedRows.set(item.outboxId, { attempts: item.attempts, error: message });
        }
      }
    }
  }

  // Ensure rows that partially succeeded on another device are marked delivered, not retried.
  for (const id of deliveredIds) {
    failedRows.delete(id);
  }

  if (invalidTokensByUser.size > 0) {
    await Promise.all(
      Array.from(invalidTokensByUser.entries()).map(([userId, tokens]) =>
        supabase
          .from("push_devices")
          .update({ active: false })
          .eq("user_id", userId)
          .in("push_token", [...tokens]),
      ),
    );
  }

  if (deliveredIds.size > 0) {
    await supabase
      .from("notification_outbox")
      .update({ status: "delivered", delivered_at: new Date().toISOString(), last_error: null })
      .in("id", [...deliveredIds]);
  }

  if (failedRows.size > 0) {
    const nowMs = Date.now();
    await Promise.all(
      Array.from(failedRows.entries()).map(([id, info]) =>
        supabase
          .from("notification_outbox")
          .update({
            status: info.attempts >= 5 ? "failed" : "pending",
            attempts: info.attempts,
            next_attempt_at: computeNextAttemptIso(info.attempts, nowMs),
            last_error: info.error,
          })
          .eq("id", id),
      ),
    );
  }

  return jsonResponse({
    processed: deliveredIds.size + noDeviceIds.length + suppressedIds.length + failedRows.size,
    delivered: deliveredIds.size + noDeviceIds.length,
    suppressed: suppressedIds.length,
    failed: failedRows.size,
    batches: Math.ceil(deliveries.length / EXPO_PUSH_CHUNK_SIZE),
  });
});
