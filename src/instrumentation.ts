import { assertSafeSessionCookieConfig } from "@/lib/auth/session-cookie";
import { getStellarNetworkPassphrase } from "@/lib/stellar/network-config";
import { ensureDatabaseReady } from "@/lib/storage/db";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Validate the configured Stellar network passphrase before the server
    // binds its port or serves any request, so a malformed value fails fast
    // at boot instead of the first decision that touches Stellar.
    getStellarNetworkPassphrase();
    assertSafeSessionCookieConfig();
    await ensureDatabaseReady();
  }
}
