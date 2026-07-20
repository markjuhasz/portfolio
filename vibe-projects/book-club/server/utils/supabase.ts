import { createClient } from '@supabase/supabase-js';

let client:
  | ReturnType<typeof createClient>
  | undefined;

export function getServiceSupabase() {
  const config = useRuntimeConfig();

  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    return null;
  }

  if (!client) {
    client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
      },
    });
  }

  return client;
}
