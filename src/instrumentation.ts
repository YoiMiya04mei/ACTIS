export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { ensureBackupSchedulerStarted } = await import("@/lib/backupSchedulerService");
    ensureBackupSchedulerStarted(60);

    const { ensureTacacsServerStarted } = await import("@/lib/tacacs/server");
    ensureTacacsServerStarted().catch((err) => {
      console.error("[TACACS+] Startup bootstrap error:", err);
    });

    const { ensureUpdateHistorySynced } = await import("@/lib/updateService");
    ensureUpdateHistorySynced().catch((err) => {
      console.error("[SystemUpdate] Startup sync error:", err);
    });

    const { ensureWaGatewayAutoConnect } = await import("@/lib/waGatewayBuiltin");
    ensureWaGatewayAutoConnect().catch((err) => {
      console.error("[WA-Builtin] Startup auto-connect error:", err);
    });
  }
}

