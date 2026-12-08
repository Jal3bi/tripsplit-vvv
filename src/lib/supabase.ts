import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { logNonFatalError } from './errors';

let client: SupabaseClient | null = null;

function cleanEnvValue(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']|["']$/g, '');
}

export function getNormalizedSupabaseUrl(): string {
  const raw = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    return parsed.origin;
  } catch (err) {
    logNonFatalError('supabase.urlOrigin', err);
    return raw;
  }
}

export function isSupabaseConfigured(): boolean {
  const url = getNormalizedSupabaseUrl();
  const key = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return Boolean(
    url &&
      key &&
      url.startsWith('http') &&
      !url.includes('your-project-id') &&
      !key.includes('your-supabase-anon-key')
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    client = createClient(
      getNormalizedSupabaseUrl(),
      cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      {
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      }
    );
  }
  return client;
}
