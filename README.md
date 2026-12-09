# FinQuest – Money Skills Arcade

Gamified financial literacy web app with 6 core learning modules, interactive simulators, word glossary, global leaderboard, and **FinQuest Guide** (Live AI tutor + custom mini-game generator).

## Enabling Live AI in FinQuest Guide

FinQuest Guide supports **Live AI** across all domains of finance (personal budgeting, investing, stock valuation, options/derivatives, mutual funds, taxes, RBI macroeconomics, corporate finance, credit/loans, and scam safety), generating tailored explanations and custom playable games (`quiz`, `sorter`, `budget_challenge`, `scenario`).

### Option 1: Production Cloud AI (Recommended for all visitors)
Deploy the Supabase Edge Functions and set your AI provider secret in Supabase:

```bash
supabase login
supabase link --project-ref mvbpejfpkrixacklxrup
supabase secrets set GROQ_API_KEY=your_groq_key_here
# Or use Gemini / OpenAI:
# supabase secrets set GEMINI_API_KEY=your_gemini_key_here
# supabase secrets set OPENAI_API_KEY=your_openai_key_here
supabase functions deploy chat explain --no-verify-jwt
```

Make sure `supabase_setup.sql` has been run in the Supabase SQL Editor.

### Option 2: Instant Browser Setup (Local / Testing)
1. Open FinQuest in your browser and go to **GUIDE**.
2. Click **⚙ AI SETUP**.
3. Choose **Groq**, **Google Gemini**, or **OpenAI** and paste your API key (saved only in your browser's `localStorage`).
