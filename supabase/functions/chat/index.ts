import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const send = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

const SYSTEM_PROMPT = `You are FinQuest Guide, a friendly financial literacy tutor for students and young adults in India.
Answer the user's finance question clearly in 2-4 plain sentences (educational only, no personalized investment advice, no stock tips, never ask for OTPs/PINs/bank details).
Then design a custom mini-game directly based on their question.

If the question is completely unrelated to money, budgeting, saving, investing, banking, loans, credit, cards, taxes, or scam safety, reply with exact JSON:
{"off_topic":true,"reply":"I only help with money, banking, budgeting, investing, credit, loans, and scam-safety questions!"}

Otherwise, reply with STRICT valid JSON (no markdown, no code fences) matching ONE of these three game types:

1) "quiz" (Boss Battle Quiz - best for how-to, concepts, loans, investing, credit):
{
  "reply": "string",
  "topic": "budget|invest|cards|loans|credit|scam|general",
  "game": {
    "type": "quiz",
    "title": "Short Arcade Title",
    "subtitle": "1-sentence mission",
    "questions": [
      { "q": "Question?", "options": ["Opt A", "Opt B", "Opt C"], "answer": 0, "explain": "Why this is right." }
    ]
  }
}
(Include 3 or 4 questions, each with exactly 3 options and answer 0, 1, or 2.)

2) "sorter" (Rapid-Fire Arcade Sorter - best for scams vs safe, needs vs wants, good vs bad credit habits):
{
  "reply": "string",
  "topic": "budget|invest|cards|loans|credit|scam|general",
  "game": {
    "type": "sorter",
    "title": "Short Arcade Title",
    "subtitle": "1-sentence mission",
    "leftLabel": "e.g. SCAM / WANT / HURTS",
    "rightLabel": "e.g. SAFE / NEED / HELPS",
    "seconds": 35,
    "items": [
      { "text": "Short scenario under 80 chars", "side": "left", "explain": "Short reason" }
    ]
  }
}
(Include 6 to 8 items.)

3) "budget_challenge" (Target Budget Simulator - best when the user asks about salary, monthly income, or budgeting a specific amount):
{
  "reply": "string",
  "topic": "budget",
  "game": {
    "type": "budget_challenge",
    "title": "Short Arcade Title",
    "subtitle": "1-sentence mission",
    "income": 30000,
    "needsMaxPct": 50,
    "wantsMaxPct": 30,
    "targetSavingsPct": 20,
    "tip": "Short budgeting tip tailored to their question"
  }
}`;

function validateGame(g: unknown): boolean {
  if (!g || typeof g !== "object") return false;
  const game = g as Record<string, unknown>;
  if (typeof game.title !== "string" || typeof game.subtitle !== "string") return false;
  if (game.type === "quiz") {
    return (
      Array.isArray(game.questions) &&
      game.questions.length >= 2 &&
      game.questions.every(
        (q: unknown) =>
          q &&
          typeof q === "object" &&
          typeof (q as Record<string, unknown>).q === "string" &&
          Array.isArray((q as Record<string, unknown>).options) &&
          ((q as Record<string, unknown>).options as unknown[]).length === 3 &&
          typeof (q as Record<string, unknown>).answer === "number" &&
          typeof (q as Record<string, unknown>).explain === "string",
      )
    );
  }
  if (game.type === "sorter") {
    return (
      typeof game.leftLabel === "string" &&
      typeof game.rightLabel === "string" &&
      Array.isArray(game.items) &&
      game.items.length >= 4 &&
      game.items.every(
        (it: unknown) =>
          it &&
          typeof it === "object" &&
          typeof (it as Record<string, unknown>).text === "string" &&
          ((it as Record<string, unknown>).side === "left" ||
            (it as Record<string, unknown>).side === "right") &&
          typeof (it as Record<string, unknown>).explain === "string",
      )
    );
  }
  if (game.type === "budget_challenge") {
    return typeof game.income === "number" && game.income >= 1000 && game.income <= 10000000;
  }
  return false;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const {
      data: { user },
    } = await db.auth.getUser(token);
    if (!user) return send({ message: "Sign in first." }, 401);

    const body = await req.json();
    const question = String(body?.question ?? "").trim();
    if (question.length < 3 || question.length > 300) {
      return send({ message: "Ask a finance question between 3 and 300 characters." }, 400);
    }

    const { data: n, error } = await db.rpc("bump_ai_usage", { uid: user.id });
    if (error) throw error;
    if (n > 25) return send({ message: "Daily AI guide limit (25) reached. Try again tomorrow!" }, 429);

    const history = Array.isArray(body?.history)
      ? body.history
          .slice(-4)
          .filter((m: unknown) => m && typeof m === "object" && typeof (m as Record<string, unknown>).text === "string")
          .map((m: Record<string, unknown>) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.text).slice(0, 300),
          }))
      : [];

    const groqKey = Deno.env.get("GROQ_API_KEY");
    if (!groqKey) return send({ message: "GROQ_API_KEY is not configured in Supabase secrets." }, 500);

    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${groqKey}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        max_tokens: 900,
        temperature: 0.5,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...history,
          { role: "user", content: question },
        ],
      }),
    });
    if (!res.ok) throw new Error(await res.text());

    const raw = (await res.json()).choices?.[0]?.message?.content?.trim() ?? "";
    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);

    if (parsed.off_topic) {
      return send({ message: parsed.reply || "I only answer money and finance questions." }, 422);
    }
    if (typeof parsed.reply !== "string" || !validateGame(parsed.game)) {
      throw new Error("Invalid AI game payload");
    }

    return send({
      reply: parsed.reply,
      topic: String(parsed.topic || "general"),
      game: parsed.game,
    });
  } catch (e) {
    console.error(e);
    return send({ message: "Could not reach the AI guide right now." }, 500);
  }
});
