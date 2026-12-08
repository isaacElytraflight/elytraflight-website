// Tutor proxy. Secrets, not in the repo: OPENROUTER_API_KEY, TUTOR_IP_HASH_SALT.
// Optional env: TUTOR_DAILY_CAP_USD (default 0.25), TUTOR_IP_DAILY_CAP_USD (default 0.50),
// TUTOR_MAX_TOKENS (default 800), TUTOR_MODEL (default google/gemini-3.7-flash),
// TUTOR_INPUT_USD_PER_TOKEN (default 0.75 per million),
// TUTOR_OUTPUT_USD_PER_TOKEN (default 3.75 per million).
// Requests ask for reasoning effort low.
// Supabase injects SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.
// Do not deploy from CI.
import { handleTutorProxy } from './logic.mjs';

Deno.serve((req: Request) => handleTutorProxy(req, {
  env: {
    SUPABASE_URL: Deno.env.get('SUPABASE_URL') ?? '',
    SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    OPENROUTER_API_KEY: Deno.env.get('OPENROUTER_API_KEY') ?? '',
    TUTOR_DAILY_CAP_USD: Deno.env.get('TUTOR_DAILY_CAP_USD') ?? '',
    TUTOR_IP_DAILY_CAP_USD: Deno.env.get('TUTOR_IP_DAILY_CAP_USD') ?? '',
    TUTOR_IP_HASH_SALT: Deno.env.get('TUTOR_IP_HASH_SALT') ?? '',
    TUTOR_MAX_TOKENS: Deno.env.get('TUTOR_MAX_TOKENS') ?? '',
    TUTOR_MODEL: Deno.env.get('TUTOR_MODEL') ?? '',
    TUTOR_INPUT_USD_PER_TOKEN: Deno.env.get('TUTOR_INPUT_USD_PER_TOKEN') ?? '',
    TUTOR_OUTPUT_USD_PER_TOKEN: Deno.env.get('TUTOR_OUTPUT_USD_PER_TOKEN') ?? ''
  },
  fetch: globalThis.fetch.bind(globalThis)
}));
