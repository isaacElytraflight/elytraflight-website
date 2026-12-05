// Tutor proxy. Secrets, not in the repo: OPENROUTER_API_KEY.
// Optional env: TUTOR_DAILY_CAP_USD (default 0.10), TUTOR_CALL_HOLD_USD (default 0.02),
// TUTOR_MODEL (default openrouter/auto).
// Supabase injects SUPABASE_URL and SUPABASE_ANON_KEY. Do not deploy from CI.
import { handleTutorProxy } from './logic.mjs';

Deno.serve((req: Request) => handleTutorProxy(req, {
  env: {
    SUPABASE_URL: Deno.env.get('SUPABASE_URL') ?? '',
    SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    OPENROUTER_API_KEY: Deno.env.get('OPENROUTER_API_KEY') ?? '',
    TUTOR_DAILY_CAP_USD: Deno.env.get('TUTOR_DAILY_CAP_USD') ?? '',
    TUTOR_CALL_HOLD_USD: Deno.env.get('TUTOR_CALL_HOLD_USD') ?? '',
    TUTOR_MODEL: Deno.env.get('TUTOR_MODEL') ?? ''
  },
  fetch: globalThis.fetch.bind(globalThis)
}));
