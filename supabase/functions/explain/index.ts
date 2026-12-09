import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const send = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return send({ message: "Sign in first." }, 401);

    const term = String((await req.json()).term ?? "").trim().toLowerCase();
    if (!/^[a-z0-9 &'\/-]{2,40}$/.test(term)) return send({ message: "Enter a short word or phrase." }, 400);
    const { data: hit } = await db.from("term_cache").select("definition").eq("term", term).maybeSingle();
    if (hit) return send(hit);

    const { data: n, error } = await db.rpc("bump_ai_usage", { uid: user.id });
    if (error) throw error;
    if (n > 10) return send({ message: "Daily limit of 10 new words reached." }, 429);

    const groqKey = Deno.env.get("GROQ_API_KEY");
    if (!groqKey) return send({ message: "GROQ_API_KEY is not configured in Supabase secrets." }, 500);

    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${groqKey}` },
      body: JSON.stringify({
        model: "llama-3.1-8b-instant",
        max_tokens: 200,
        messages: [
          {
            role: "system",
            content: "Explain the finance term to a young adult in India in at most 2 plain sentences. Do not use the term itself in the explanation. No investment advice. If it is not a money, banking or scam-safety term, reply exactly NOT_FINANCE.",
          },
          { role: "user", content: term },
        ],
      }),
    });
    if (!res.ok) throw new Error(await res.text());
    const definition = (await res.json()).choices?.[0]?.message?.content?.trim();
    if (!definition) throw new Error("empty reply");
    if (definition.includes("NOT_FINANCE")) return send({ message: "I only explain money words." }, 422);
    await db.from("term_cache").upsert({ term, definition });
    return send({ definition });
  } catch (e) {
    console.error(e);
    return send({ message: "Could not look that up. Try again later." }, 500);
  }
});
