import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseStorageConfigured, supabaseConfig } from './env';

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseStorageConfigured) return null;
  if (!cachedClient) {
    cachedClient = createClient(supabaseConfig.url, supabaseConfig.anonKey);
  }
  return cachedClient;
}

export async function uploadLabReportToStorage(
  orderId: string,
  file: File
): Promise<{ reportPath: string; fileName: string }> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase Storage is not configured in .env (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).');
  }

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectPath = `${year}/${month}/${orderId}/${Date.now()}_${safeName}`;

  const { error } = await client.storage.from('lab-reports').upload(objectPath, file, {
    contentType: file.type || 'application/pdf',
    upsert: true,
  });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  return {
    reportPath: objectPath,
    fileName: file.name,
  };
}
