import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const send = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

const EXPLAIN_PROMPT =
  "Explain this finance, economics, investing, tax, banking, corporate finance, or financial scam-safety term clearly in 2-3 plain sentences with a brief practical example when helpful. Do not use the term itself in the explanation. Educational only, no personalized investment advice. If it is completely unrelated to finance, economics, business, or money safety, reply exactly NOT_FINANCE.";

async function explainWithProvider(term: string): Promise<string> {
  const groqKey = Deno.env.get("GROQ_API_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  const openaiKey = Deno.env.get("OPENAI_API_KEY");

  if (groqKey) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${groqKey}` },
      body: JSON.stringify({
        model: Deno.env.get("GROQ_FAST_MODEL") || "llama-3.1-8b-instant",
        max_tokens: 240,
        messages: [
          { role: "system", content: EXPLAIN_PROMPT },
          { role: "user", content: term },
        ],
      }),
    });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()).choices?.[0]?.message?.content?.trim() ?? "";
  }

  if (geminiKey) {
    const models = Deno.env.get("GEMINI_MODEL")
      ? [Deno.env.get("GEMINI_MODEL")!]
      : ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"];
    let lastErr = "Gemini request failed";
    for (const model of models) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: EXPLAIN_PROMPT }] },
            contents: [{ role: "user", parts: [{ text: term }] }],
            generationConfig: { maxOutputTokens: 240, temperature: 0.3 },
          }),
        },
      );
      if (res.ok) return (await res.json()).candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
      lastErr = await res.text();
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
        max_tokens: 240,
        messages: [
          { role: "system", content: EXPLAIN_PROMPT },
          { role: "user", content: term },
        ],
      }),
    });
    if (!res.ok) throw new Error(await res.text());
    return (await res.json()).choices?.[0]?.message?.content?.trim() ?? "";
  }

  throw new Error("NO_AI_KEY");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const { data: { user } } = token ? await db.auth.getUser(token) : { data: { user: null } };
    const allowGuest = Deno.env.get("ALLOW_GUEST_CHAT") !== "false";
    if (!user && !allowGuest) return send({ message: "Sign in first." }, 401);

    const term = String((await req.json()).term ?? "").trim().toLowerCase();
    if (!/^[a-z0-9 &'\/.%+-]{2,50}$/.test(term)) return send({ message: "Enter a short finance word or phrase." }, 400);
    const { data: hit } = await db.from("term_cache").select("definition").eq("term", term).maybeSingle();
    if (hit) return send(hit);

    if (user) {
      const { data: n, error } = await db.rpc("bump_ai_usage", { uid: user.id });
      if (error) throw error;
      if (n > 50) return send({ message: "Daily AI limit reached. Try again tomorrow!" }, 429);
    }

    const definition = await explainWithProvider(term);
    if (!definition) throw new Error("empty reply");
    if (definition.includes("NOT_FINANCE")) return send({ message: "I only explain finance and money terms." }, 422);
    await db.from("term_cache").upsert({ term, definition });
    return send({ definition });
  } catch (e) {
    console.error(e);
    const msg = e instanceof Error && e.message === "NO_AI_KEY"
      ? "No AI API key configured in Supabase secrets."
      : "Could not look that up. Try again later.";
    return send({ message: msg }, 500);
  }
});
