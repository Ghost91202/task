import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface RoadmapTask {
  day: number;
  title: string;
  details: string;
  estimated_minutes: number;
  priority: 1 | 2 | 3 | 4;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function validRoadmap(value: unknown, maxDay: number): RoadmapTask[] | null {
  if (typeof value !== "object" || value === null || !("tasks" in value)) {
    return null;
  }
  const tasks = value.tasks;
  if (
    !Array.isArray(tasks) || tasks.length === 0 || tasks.length > maxDay * 2
  ) return null;
  const parsed: RoadmapTask[] = [];
  for (const task of tasks) {
    if (typeof task !== "object" || task === null) return null;
    const candidate = task as Record<string, unknown>;
    if (
      typeof candidate.day !== "number" ||
      !Number.isInteger(candidate.day) ||
      candidate.day < 1 ||
      candidate.day > maxDay ||
      typeof candidate.title !== "string" ||
      candidate.title.trim().length === 0 ||
      candidate.title.length > 200 ||
      typeof candidate.details !== "string" ||
      candidate.details.length > 1000 ||
      typeof candidate.estimated_minutes !== "number" ||
      !Number.isInteger(candidate.estimated_minutes) ||
      candidate.estimated_minutes < 1 ||
      candidate.estimated_minutes > 360 ||
      typeof candidate.priority !== "number" ||
      !Number.isInteger(candidate.priority) ||
      candidate.priority < 1 ||
      candidate.priority > 4
    ) return null;
    parsed.push({
      day: candidate.day,
      title: candidate.title.trim(),
      details: candidate.details.trim(),
      estimated_minutes: candidate.estimated_minutes,
      priority: candidate.priority as RoadmapTask["priority"],
    });
  }
  return parsed;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 12000) {
    return jsonResponse({ error: "Request is too large." }, 413);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !openAiKey) {
    console.error("Study Coach server environment is incomplete.");
    return jsonResponse({
      error: "Study Coach is not configured on the server.",
    }, 503);
  }

  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return jsonResponse({ error: "Sign in to use Study Coach." }, 401);
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: authError } = await authClient.auth.getUser(
    token,
  );
  if (authError || !userData.user) {
    return jsonResponse({ error: "Your session is invalid or expired." }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON." }, 400);
  }
  if (typeof body !== "object" || body === null) {
    return jsonResponse({
      error: "A learning objective and duration are required.",
    }, 400);
  }
  const objective = "objective" in body && typeof body.objective === "string"
    ? body.objective.trim()
    : "";
  const days = "days" in body && typeof body.days === "number" ? body.days : 0;
  if (objective.length < 5 || objective.length > 1000) {
    return jsonResponse({
      error: "Objective must be between 5 and 1000 characters.",
    }, 400);
  }
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    return jsonResponse(
      { error: "Duration must be between 1 and 30 days." },
      400,
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: allowed, error: quotaError } = await adminClient.rpc(
    "consume_study_coach_quota",
    {
      target_user_id: userData.user.id,
    },
  );
  if (quotaError) {
    console.error("Study Coach rate-limit check failed:", quotaError.message);
    return jsonResponse({
      error: "Unable to verify Study Coach usage. Try again later.",
    }, 503);
  }
  if (allowed !== true) {
    return jsonResponse({
      error: "Daily Study Coach limit reached. Try again tomorrow.",
    }, 429);
  }

  let providerResponse: Response;
  try {
    providerResponse = await fetch(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini",
          temperature: 0.3,
          max_tokens: 5000,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                "Create a realistic learning roadmap. Return only JSON with a plan_title string and tasks array. Each task must have day (1-based), title, details, estimated_minutes (1-360), priority (1-4 where 4 is highest). Use at most 2 tasks per day, spread work across the requested days, include practice and review, avoid guarantees or claims that the learner has already mastered topics.",
            },
            {
              role: "user",
              content: JSON.stringify({ objective, days }),
            },
          ],
        }),
      },
    );
  } catch (error) {
    console.error(
      "Study Coach provider request failed:",
      error instanceof Error ? error.message : "Unknown network error",
    );
    return jsonResponse({
      error:
        "Study Coach could not generate a roadmap right now. Try again later.",
    }, 502);
  }
  if (!providerResponse.ok) {
    console.error(
      "Study Coach provider request failed:",
      providerResponse.status,
    );
    return jsonResponse({
      error:
        "Study Coach could not generate a roadmap right now. Try again later.",
    }, 502);
  }

  let providerBody: unknown;
  try {
    providerBody = await providerResponse.json();
  } catch {
    return jsonResponse(
      { error: "Study Coach returned an invalid response." },
      502,
    );
  }
  if (
    typeof providerBody !== "object" ||
    providerBody === null ||
    !("choices" in providerBody) ||
    !Array.isArray(providerBody.choices)
  ) {
    return jsonResponse(
      { error: "Study Coach returned an invalid response." },
      502,
    );
  }

  const choice = providerBody.choices[0];
  if (typeof choice !== "object" || choice === null || !("message" in choice)) {
    return jsonResponse(
      { error: "Study Coach returned an invalid response." },
      502,
    );
  }
  const message = choice.message;
  if (
    typeof message !== "object" || message === null ||
    !("content" in message) || typeof message.content !== "string"
  ) {
    return jsonResponse(
      { error: "Study Coach returned an invalid response." },
      502,
    );
  }

  let generated: unknown;
  try {
    generated = JSON.parse(message.content);
  } catch {
    return jsonResponse(
      { error: "Study Coach returned an invalid roadmap." },
      502,
    );
  }
  const tasks = validRoadmap(generated, days);
  const planTitle = typeof generated === "object" && generated !== null &&
      "plan_title" in generated &&
      typeof generated.plan_title === "string"
    ? generated.plan_title.trim().slice(0, 160)
    : "";
  if (!tasks || !planTitle) {
    return jsonResponse({
      error: "Study Coach returned an incomplete roadmap.",
    }, 502);
  }

  return jsonResponse({ plan_title: planTitle, tasks });
});
