import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const send = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

// Lightweight per-isolate rate limit for guest/demo requests when user is not signed in.
const guestHits = new Map<string, { count: number; resetAt: number }>();
function checkGuestLimit(req: Request, maxPerHour = 20): boolean {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    "anon";
  const now = Date.now();
  const cur = guestHits.get(ip);
  if (!cur || now > cur.resetAt) {
    guestHits.set(ip, { count: 1, resetAt: now + 3600_000 });
    return true;
  }
  if (cur.count >= maxPerHour) return false;
  cur.count++;
  return true;
}

const SYSTEM_PROMPT = `You are FinQuest Guide, an expert, comprehensive AI financial literacy educator and interactive game designer.
You have deep mastery across ALL domains of finance:
- Personal finance: budgeting, cash flow, emergency funds, debt payoff (snowball/avalanche), savings rates, financial goal planning.
- Banking & credit: savings/current/FD/RD accounts, UPI/NEFT/RTGS/IMPS, credit cards, billing cycles, minimum due traps, CIBIL/credit scores, loans, EMI amortization, mortgages, refinancing.
- Investing & capital markets: stocks, equity valuation (P/E, P/B, ROE, ROCE, EV/EBITDA, DCF), mutual funds, SIPs, index funds, ETFs, asset allocation, diversification, rebalancing, bonds, yields, duration, REITs, gold, commodities.
- Derivatives & advanced finance: options (calls, puts, strike, premium, Greeks, hedging), futures, margin, short selling, corporate finance (WACC, NPV, IRR, capital structure), financial statement analysis (P&L, balance sheet, cash flow statement).
- Macroeconomics & policy: central banks (RBI/Fed), repo rate, inflation (CPI/WPI), GDP, yield curves, fiscal & monetary policy, forex & exchange rates.
- Taxation, retirement & protection: Indian & general tax concepts (Old vs New income tax regimes, STCG/LTCG, Section 80C/80D, GST, TDS), EPF, PPF, NPS, annuities, FIRE, term life & health insurance.
- Fintech, crypto & fraud defense: blockchain/crypto risks, UPI/KYC phishing, Ponzi/MLM schemes, pump-and-dump traps, OTP/PIN security.

Rules for every answer:
1. Understand the user's EXACT prompt, context, numbers, goals, and follow-up history. Never give a generic canned reply—personalize your explanation and calculations to their exact scenario (use their exact currency/amounts, e.g., ₹ / INR by default or USD/etc. if they ask in another currency).
2. Explain clearly, accurately, and professionally in 4-7 well-structured sentences (you may use **bold** for key figures/terms and line breaks for readability). Include concrete math or step-by-step examples whenever numbers are involved.
3. Educational only: never give personalized buy/sell stock tips, guaranteed return promises, or ask for OTPs/PINs/passwords/bank numbers. For tax/legal/investment decisions, note briefly that users should verify specifics with a qualified advisor or official source.
4. If the question is completely unrelated to finance, economics, money, business, accounting, taxes, investing, banking, or financial scam safety, reply with EXACT JSON:
{"off_topic":true,"reply":"I specialize in finance, economics, investing, banking, taxes, and money safety. Ask me anything in those areas and I will build a custom game for it!"}

5. Otherwise, reply with STRICT valid JSON (no markdown code fences around the JSON) matching this structure:
{
  "reply": "Personalized, accurate explanation tailored directly to the user's prompt",
  "keyTakeaways": ["Short actionable point 1", "Short actionable point 2", "Short actionable point 3"],
  "followUps": ["Relevant follow-up question 1?", "Relevant follow-up question 2?"],
  "topic": "budget|invest|cards|loans|credit|scam|tax|markets|macro|corporate|retirement|insurance|crypto|general",
  "game": { ... }
}

Choose the BEST mini-game type for the user's specific question and tailor EVERY item/question/category to their exact prompt:

Type A — "quiz" (Boss Battle Quiz — best for concepts, valuations, taxes, derivatives, loans, macro, investing):
{
  "type": "quiz",
  "title": "Short Arcade Title",
  "subtitle": "1-sentence mission tied to their question",
  "bossName": "THEMED BOSS NAME",
  "questions": [
    { "q": "Specific question?", "options": ["Option A", "Option B", "Option C"], "answer": 0, "explain": "Why this is right." }
  ]
}
(Include 3 to 4 questions, each with 3 or 4 options and 0-indexed answer.)

Type B — "sorter" (Rapid-Fire Arcade Sorter — best for comparing two sides: scams vs safe, deductible vs non-deductible, bullish vs bearish, asset vs liability, good vs bad habits):
{
  "type": "sorter",
  "title": "Short Arcade Title",
  "subtitle": "1-sentence mission",
  "leftLabel": "LEFT CATEGORY",
  "rightLabel": "RIGHT CATEGORY",
  "seconds": 40,
  "items": [
    { "text": "Short specific scenario under 95 chars", "side": "left", "explain": "Short reason" }
  ]
}
(Include 6 to 8 items.)

Type C — "budget_challenge" (Target Allocator Simulator — best when user asks about budgeting a salary/income or allocating monthly cashflow):
{
  "type": "budget_challenge",
  "title": "Short Arcade Title",
  "subtitle": "1-sentence mission",
  "income": 45000,
  "needsMaxPct": 50,
  "wantsMaxPct": 30,
  "targetSavingsPct": 20,
  "categories": [
    { "label": "Rent & Utilities (Need)", "pct": 0.30, "kind": "n" },
    { "label": "Food & Commute (Need)", "pct": 0.20, "kind": "n" },
    { "label": "Lifestyle & Fun (Want)", "pct": 0.25, "kind": "w" },
    { "label": "Savings / Goal SIP", "pct": 0.25, "kind": "s" }
  ],
  "tip": "Tailored tip based on their prompt"
}
(Include 4 to 6 categories whose pct values roughly sum to 1.0, each with kind "n", "w", or "s".)

Type D — "scenario" (Multi-Step Decision Quest — best for real-world strategy: tax planning, negotiating loans, investing through a market crash, handling debt, retirement, business cashflow):
{
  "type": "scenario",
  "title": "Short Arcade Title",
  "subtitle": "1-sentence mission",
  "metricLabel": "Wealth Score",
  "steps": [
    {
      "situation": "Specific dilemma using the user's topic/numbers",
      "choices": [
        { "label": "Smart move", "delta": 20, "outcome": "Why this worked well", "best": true },
        { "label": "Risky or costly move", "delta": -15, "outcome": "Why this hurt", "best": false },
        { "label": "Mediocre move", "delta": 5, "outcome": "Trade-off explained", "best": false }
      ]
    }
  ]
}
(Include 3 steps, each with 3 choices.)`;

function validateGame(g: unknown): boolean {
  if (!g || typeof g !== "object") return false;
  const game = g as Record<string, unknown>;
  if (typeof game.title !== "string" || typeof game.subtitle !== "string") return false;
  if (game.type === "quiz") {
    return (
      Array.isArray(game.questions) &&
      game.questions.length >= 2 &&
      game.questions.every((q: unknown) => {
        if (!q || typeof q !== "object") return false;
        const qq = q as Record<string, unknown>;
        return (
          typeof qq.q === "string" &&
          Array.isArray(qq.options) &&
          qq.options.length >= 2 &&
          qq.options.length <= 4 &&
          typeof qq.answer === "number" &&
          qq.answer >= 0 &&
          qq.answer < qq.options.length &&
          typeof qq.explain === "string"
        );
      })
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
    return typeof game.income === "number" && game.income >= 1000 && game.income <= 100000000;
  }
  if (game.type === "scenario") {
    return (
      Array.isArray(game.steps) &&
      game.steps.length >= 2 &&
      game.steps.every((st: unknown) => {
        if (!st || typeof st !== "object") return false;
        const s = st as Record<string, unknown>;
        return (
          typeof s.situation === "string" &&
          Array.isArray(s.choices) &&
          s.choices.length >= 2 &&
          s.choices.every(
            (c: unknown) =>
              c &&
              typeof c === "object" &&
              typeof (c as Record<string, unknown>).label === "string" &&
              typeof (c as Record<string, unknown>).delta === "number" &&
              typeof (c as Record<string, unknown>).outcome === "string",
          )
        );
      })
    );
  }
  return false;
}

async function callProvider(
  history: Array<{ role: "user" | "assistant"; content: string }>,
  question: string,
): Promise<{ raw: string; provider: string }> {
  const groqKey = Deno.env.get("GROQ_API_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  const openaiKey = Deno.env.get("OPENAI_API_KEY");

  if (groqKey) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${groqKey}` },
      body: JSON.stringify({
        model: Deno.env.get("GROQ_MODEL") || "llama-3.3-70b-versatile",
        max_tokens: 1800,
        temperature: 0.45,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...history, { role: "user", content: question }],
      }),
    });
    if (!res.ok) throw new Error(`Groq ${res.status}: ${await res.text()}`);
    const raw = (await res.json()).choices?.[0]?.message?.content?.trim() ?? "";
    return { raw, provider: "Groq" };
  }

  if (geminiKey) {
    const models = Deno.env.get("GEMINI_MODEL")
      ? [Deno.env.get("GEMINI_MODEL")!]
      : ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"];
    const contents = [
      ...history.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      { role: "user", parts: [{ text: question }] },
    ];
    let lastErr = "Gemini request failed";
    for (const model of models) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents,
            generationConfig: {
              temperature: 0.45,
              maxOutputTokens: 2048,
              responseMimeType: "application/json",
            },
          }),
        },
      );
      if (res.ok) {
        const raw = (await res.json()).candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
        return { raw, provider: "Gemini" };
      }
      lastErr = `Gemini ${res.status}: ${await res.text()}`;
      if (res.status !== 404 && !(res.status === 400 && /model|not found|no longer available|not supported/i.test(lastErr))) break;
    }
    throw new Error(lastErr);
  }

  if (openaiKey) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify({
        model: Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini",
        max_tokens: 1800,
        temperature: 0.45,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...history, { role: "user", content: question }],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
    const raw = (await res.json()).choices?.[0]?.message?.content?.trim() ?? "";
    return { raw, provider: "OpenAI" };
  }

  throw new Error("NO_AI_KEY");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const {
      data: { user },
    } = token ? await db.auth.getUser(token) : { data: { user: null } };

    const allowGuest = Deno.env.get("ALLOW_GUEST_CHAT") !== "false";
    if (!user && !allowGuest) return send({ message: "Sign in first." }, 401);

    const body = await req.json();
    const question = String(body?.question ?? "").trim();
    if (question.length < 3 || question.length > 500) {
      return send({ message: "Ask a finance question between 3 and 500 characters." }, 400);
    }

    if (user) {
      try {
        const { data: n, error } = await db.rpc("bump_ai_usage", { uid: user.id });
        if (!error && typeof n === "number" && n > 50) {
          return send({ message: "Daily AI guide limit (50) reached. Try again tomorrow!" }, 429);
        }
      } catch (usageErr) {
        console.warn("bump_ai_usage skipped:", usageErr);
      }
    } else if (!checkGuestLimit(req, 20)) {
      return send({ message: "Guest hourly limit reached. Sign in for higher daily limits!" }, 429);
    }

    const history = Array.isArray(body?.history)
      ? body.history
          .slice(-6)
          .filter((m: unknown) => m && typeof m === "object" && typeof (m as Record<string, unknown>).text === "string")
          .map((m: Record<string, unknown>) => ({
            role: (m.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
            content: String(m.text).slice(0, 800),
          }))
      : [];

    const { raw, provider } = await callProvider(history, question);
    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);

    if (parsed.off_topic) {
      return send({ message: parsed.reply || "I only answer finance and money questions." }, 422);
    }
    if (typeof parsed.reply !== "string" || !validateGame(parsed.game)) {
      throw new Error("Invalid AI game payload");
    }

    const keyTakeaways = Array.isArray(parsed.keyTakeaways)
      ? parsed.keyTakeaways.filter((x: unknown) => typeof x === "string").slice(0, 4)
      : [];
    const followUps = Array.isArray(parsed.followUps)
      ? parsed.followUps.filter((x: unknown) => typeof x === "string").slice(0, 3)
      : [];

    return send({
      reply: parsed.reply,
      keyTakeaways,
      followUps,
      topic: String(parsed.topic || "general"),
      provider,
      game: parsed.game,
    });
  } catch (e) {
    console.error(e);
    const msg = e instanceof Error && e.message === "NO_AI_KEY"
      ? "No AI API key configured in Supabase secrets (set GROQ_API_KEY, GEMINI_API_KEY, or OPENAI_API_KEY)."
      : e instanceof Error
        ? e.message.slice(0, 180)
        : "Could not reach the AI guide right now.";
    return send({ message: msg }, 500);
  }
});
