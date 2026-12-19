import { createSupabaseStorage } from './supabase.js';
import { createLocalStorage } from './local.js';

export function getStorage() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return createSupabaseStorage();
  }
  return createLocalStorage();
}
