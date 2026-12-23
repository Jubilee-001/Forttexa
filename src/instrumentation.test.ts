import { Networks } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { ensureDatabaseReadyMock } = vi.hoisted(() => ({
  ensureDatabaseReadyMock: vi.fn(),
}));

vi.mock("@/lib/storage/db", () => ({
  ensureDatabaseReady: ensureDatabaseReadyMock,
}));

import { register } from "@/instrumentation";

describe("Next.js startup instrumentation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("waits for database migrations in the Node runtime", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    await register();
    expect(ensureDatabaseReadyMock).toHaveBeenCalledOnce();
  });

  it("rejects an insecure cookie override before opening storage", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("FORTEXA_SESSION_COOKIE_SECURE", "false");
    try {
      await expect(register()).rejects.toThrow("Production session cookies must use Secure");
      expect(ensureDatabaseReadyMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("fails startup when database migrations fail", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    ensureDatabaseReadyMock.mockRejectedValueOnce(new Error("migration failed"));
    await expect(register()).rejects.toThrow("migration failed");
  });

  it("does not connect to storage in a non-Node runtime", async () => {
    process.env.NEXT_RUNTIME = "edge";
    await register();
    expect(ensureDatabaseReadyMock).not.toHaveBeenCalled();
  });
});

describe("Next.js startup instrumentation — Stellar network passphrase", () => {
  const PASSPHRASE_KEY = "STELLAR_NETWORK_PASSPHRASE";
  let passphraseSnapshot: string | undefined;
  let runtimeSnapshot: string | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    passphraseSnapshot = process.env[PASSPHRASE_KEY];
    runtimeSnapshot = process.env.NEXT_RUNTIME;
    process.env.NEXT_RUNTIME = "nodejs";
  });

  afterEach(() => {
    if (passphraseSnapshot === undefined) {
      delete process.env[PASSPHRASE_KEY];
    } else {
      process.env[PASSPHRASE_KEY] = passphraseSnapshot;
    }
    if (runtimeSnapshot === undefined) {
      delete process.env.NEXT_RUNTIME;
    } else {
      process.env.NEXT_RUNTIME = runtimeSnapshot;
    }
  });

  it("boots when the configured passphrase is valid", async () => {
    process.env[PASSPHRASE_KEY] = Networks.PUBLIC;
    await register();
    expect(ensureDatabaseReadyMock).toHaveBeenCalledOnce();
  });

  it("fails startup before touching storage when the configured passphrase is invalid", async () => {
    process.env[PASSPHRASE_KEY] = ` ${Networks.TESTNET} `;
    await expect(register()).rejects.toThrow(PASSPHRASE_KEY);
    expect(ensureDatabaseReadyMock).not.toHaveBeenCalled();
  });

  it("fails startup when the configured passphrase is empty", async () => {
    process.env[PASSPHRASE_KEY] = "";
    await expect(register()).rejects.toThrow(PASSPHRASE_KEY);
    expect(ensureDatabaseReadyMock).not.toHaveBeenCalled();
  });
});