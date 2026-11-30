import { createHandler } from './handler.ts';

Deno.serve(createHandler({
  url: Deno.env.get('SUPABASE_URL') ?? '',
  anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  resendKey: Deno.env.get('RESEND_API_KEY') || undefined,
  mailFrom: Deno.env.get('ADMIN_INVITE_MAIL_FROM') || undefined,
}));
