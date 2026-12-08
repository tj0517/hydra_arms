import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { SHOP_CACHE_TAG } from '@/lib/shop/shopCache';
import { INVENTORY_ID, getCategories, getProductsList, getProductsData } from '@/lib/baselinker/client';
import { isSyncAuthorized, isCronAuthorized } from '@/lib/apiAuth';
import { runShopSync } from '@/lib/shop/shopSync';
import { alertSafe, buildSyncFailureAlert } from '@/lib/alerts/opsAlert';
import { sendOpsAlert } from '@/lib/email/opsAlert';

// Full BL→Supabase sync can take a while on large catalogues
export const maxDuration = 300;

// Vercel cron invokes this path with GET + `Authorization: Bearer $CRON_SECRET`
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return runSync();
}

// Manual trigger (VPS / curl) with x-sync-secret
export async function POST(req: NextRequest) {
  if (!isSyncAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return runSync();
}

// The sync itself (publish gate, error path): src/lib/shop/shopSync.ts
async function runSync() {
  const supabase = createAdminClient();
  const result = await runShopSync({
    inventoryId: INVENTORY_ID,
    getCategories,
    getProductsList,
    getProductsData,
    upsertCategories: async (rows) => {
      const { error } = await supabase.from('shop_categories').upsert(rows, { onConflict: 'id' });
      return error ? error.message : null;
    },
    upsertProducts: async (rows) => {
      const { error } = await supabase
        .from('shop_products')
        .upsert(rows, { onConflict: 'id', ignoreDuplicates: false });
      return error ? error.message : null;
    },
    revalidate: () => revalidateTag(SHOP_CACHE_TAG, 'max'),
    // HA-3.01: a failed sync e-mails ALERT_EMAIL_TO (mock mode: counted only)
    onFailure: async (error) => {
      console.error(`[shop/sync] failed: ${alertSafe(error)}`);
      await sendOpsAlert(buildSyncFailureAlert(error));
    },
  });

  if (result.ok) return NextResponse.json({ ok: true, log: result.log });
  return NextResponse.json({ ok: false, error: result.error, log: result.log }, { status: 500 });
}
