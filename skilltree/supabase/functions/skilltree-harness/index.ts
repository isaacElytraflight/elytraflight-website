// Personal progress and learning goals for an outside agent.
// The caller sends the student's login code. A matching active code is the consent.
// Optional env: TUTOR_SITE_ORIGIN (default https://elytraflight.com).
// Public skills, questions, and prerequisites are the static files, not this function.
import { handleHarness } from './logic.mjs';

Deno.serve((req: Request) => handleHarness(req, {
  env: {
    SUPABASE_URL: Deno.env.get('SUPABASE_URL') ?? '',
    SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    TUTOR_SITE_ORIGIN: Deno.env.get('TUTOR_SITE_ORIGIN') ?? ''
  },
  fetch: globalThis.fetch.bind(globalThis)
}));
