import { Client, ConnectConfig } from "ssh2";
import { decryptSecret } from "@/lib/backupCrypto";
import { getVendorProfile } from "@/lib/backupVendorProfiles";
import { isRestrictedNetworkTarget } from "@/lib/networkSafety";
import { normalizeCliCommands } from "@/lib/aiCommandClassifier";

export interface SshDeviceCredentials {
  id: string;
  name: string;
  host: string;
  port: number;
  vendor: string;
  platform?: string | null;
  username?: string | null;
  password_enc?: string | null;
  enable_password_enc?: string | null;
  ssh_private_key_enc?: string | null;
  custom_command?: string | null;
  pre_command?: string | null;
}

export interface SshPullResult {
  config: string;
  commandUsed: string;
  durationMs: number;
}

export interface SshCommandExecResult {
  output: string;
  commandsExecuted: string[];
  execMode: "exec" | "shell";
  durationMs: number;
}

const SUPPORTED_ALGORITHMS: ConnectConfig["algorithms"] = {
  kex: [
    "curve25519-sha256",
    "curve25519-sha256@libssh.org",
    "ecdh-sha2-nistp256",
    "ecdh-sha2-nistp384",
    "ecdh-sha2-nistp521",
    "diffie-hellman-group-exchange-sha256",
    "diffie-hellman-group14-sha256",
    "diffie-hellman-group16-sha512",
    "diffie-hellman-group14-sha1",
    "diffie-hellman-group1-sha1",
  ],
  serverHostKey: [
    "ssh-ed25519",
    "ecdsa-sha2-nistp256",
    "ecdsa-sha2-nistp384",
    "ecdsa-sha2-nistp521",
    "rsa-sha2-512",
    "rsa-sha2-256",
    "ssh-rsa",
  ],
  cipher: [
    "aes128-gcm@openssh.com",
    "aes256-gcm@openssh.com",
    "aes128-ctr",
    "aes192-ctr",
    "aes256-ctr",
    "aes128-cbc",
    "aes256-cbc",
    "3des-cbc",
  ],
  hmac: [
    "hmac-sha2-256-etm@openssh.com",
    "hmac-sha2-512-etm@openssh.com",
    "hmac-sha2-256",
    "hmac-sha2-512",
    "hmac-sha1",
  ],
};

function stripAnsi(input: string): string {
  return input
    .replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "")
    .replace(/\x1b\][^\x07]*\x07/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "");
}

function stripAnsiAndPager(input: string): string {
  return stripAnsi(input)
    .replace(/----\s*More\s*----[\s\x08]*/gi, "")
    .replace(/--More--[\s\x08]*/gi, "")
    .replace(/---\(more(?:\s+\d+%)?\)---[\s\x08]*/gi, "")
    .replace(/\x08+/g, "");
}

function buildConnectConfig(
  device: SshDeviceCredentials,
  connectTimeoutMs = 20000
): ConnectConfig {
  const password = decryptSecret(device.password_enc) || undefined;
  const privateKey = decryptSecret(device.ssh_private_key_enc) || undefined;

  if (!device.username) {
    throw new Error(`Username SSH untuk perangkat '${device.name}' belum diisi.`);
  }
  if (!password && !privateKey) {
    throw new Error(`Password atau SSH Private Key untuk perangkat '${device.name}' belum diisi.`);
  }

  return {
    host: device.host.trim(),
    port: Number(device.port) || 22,
    username: device.username.trim(),
    password,
    privateKey,
    readyTimeout: connectTimeoutMs,
    keepaliveInterval: 10000,
    tryKeyboard: true,
    algorithms: SUPPORTED_ALGORITHMS,
  };
}

function resolveCommandConfig(device: SshDeviceCredentials) {
  const profile = getVendorProfile(device.vendor);
  const platformPreset = profile.platforms.find((p) => p.label === device.platform);

  const command =
    device.custom_command?.trim() ||
    platformPreset?.command ||
    profile.defaultCommand;

  const preCommand =
    device.pre_command !== undefined && device.pre_command !== null && device.pre_command.trim() !== ""
      ? device.pre_command.trim()
      : platformPreset?.preCommand ?? profile.defaultPreCommand;

  const execMode =
    device.custom_command?.trim() && profile.id === "mikrotik"
      ? "exec"
      : platformPreset?.execMode || profile.execMode;

  return { profile, command, preCommand, execMode };
}

function connectSshClient(
  config: ConnectConfig,
  keyboardPassword?: string,
  connectTimeoutMs = 21000
): Promise<Client> {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        conn.end();
        reject(
          new Error(
            `Timeout koneksi SSH ke ${config.host}:${config.port} (${Math.round(
              connectTimeoutMs / 1000
            )} detik).`
          )
        );
      }
    }, connectTimeoutMs);

    conn
      .on("ready", () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(conn);
        }
      })
      .on("keyboard-interactive", (_name, _instr, _lang, prompts, finish) => {
        finish(prompts.map(() => keyboardPassword || ""));
      })
      .on("error", (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`Koneksi SSH gagal (${config.host}:${config.port}): ${err.message}`));
        }
      })
      .connect(config);
  });
}

function runExecCommand(conn: Client, command: string, timeoutMs = 60000): Promise<string> {
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        reject(new Error(`Eksekusi perintah '${command}' melebihi batas waktu ${timeoutMs / 1000}s.`));
      }
    }, timeoutMs);

    conn.exec(command, (err, stream) => {
      if (err) {
        if (!finished) {
          finished = true;
          clearTimeout(timer);
          reject(err);
        }
        return;
      }

      stream
        .on("close", () => {
          if (!finished) {
            finished = true;
            clearTimeout(timer);
            const cleanedOut = stripAnsiAndPager(stdout).trim();
            const cleanedErr = stripAnsiAndPager(stderr).trim();
            if (!cleanedOut && cleanedErr) {
              reject(new Error(cleanedErr));
              return;
            }
            resolve(cleanedOut || cleanedErr);
          }
        })
        .on("data", (data: Buffer) => {
          stdout += data.toString("utf8");
        })
        .stderr.on("data", (data: Buffer) => {
          stderr += data.toString("utf8");
        });
    });
  });
}

function cleanInteractiveCapture(raw: string, command: string): string {
  const cleaned = stripAnsiAndPager(raw);
  const lines = cleaned.split("\n");

  // Drop echoed command line at the very top if present
  while (lines.length > 0) {
    const first = lines[0].trim();
    if (!first || first === command || first.endsWith(command)) {
      lines.shift();
    } else {
      break;
    }
  }

  // Drop trailing device CLI prompt (e.g. "Router#", "<HUAWEI>", "admin@MX240>")
  while (lines.length > 0) {
    const last = lines[lines.length - 1].trim();
    if (
      !last ||
      /^[<\[\w.@()\/:-]+[>#%$]\s*$/.test(last) ||
      last.toLowerCase() === "quit" ||
      last.toLowerCase() === "exit"
    ) {
      lines.pop();
    } else {
      break;
    }
  }

  return lines.join("\n").trim();
}

const CLI_PROMPT_LINE_REGEX = /^[<\[\w.@()\/:-]+[>#%$]\s*$/;
const INITIAL_YN_PROMPT_REGEX = /(\[(?:y\/n|yes\/no)\]|\((?:y\/n|yes\/no)\))\s*:?\s*$/i;
const PASSWORD_CHANGE_PROMPT_REGEX =
  /(password needs to be changed|change now\?\s*\[y\/n\]|enter old password|must change your password)/i;

/** Check whether the trailing non-empty line looks like a network CLI prompt (e.g. `<HUAWEI>`, `Router#`). */
function isCliPromptTail(recentOutput: string): boolean {
  const trimmed = recentOutput.trim();
  if (!trimmed) return false;
  const lastLine = trimmed.split("\n").pop()?.trim() || "";
  return CLI_PROMPT_LINE_REGEX.test(lastLine);
}

/** Check whether the trailing line asks an interactive `[Y/N]` confirmation during SSH login. */
function isInitialYnPrompt(recentOutput: string): boolean {
  const trimmed = recentOutput.trim();
  if (!trimmed) return false;
  const lastLine = trimmed.split("\n").pop()?.trim() || "";
  return INITIAL_YN_PROMPT_REGEX.test(lastLine);
}

export function runInteractiveShell(
  conn: Client,
  params: {
    preCommands: string[];
    command: string;
    additionalCommands?: string[];
    enablePassword?: string | null;
    timeoutMs?: number;
    allowShortOutput?: boolean;
  }
): Promise<string> {
  const timeoutMs = params.timeoutMs || 65000;
  const additionalCommands = params.additionalCommands || [];

  return new Promise((resolve, reject) => {
    conn.shell({ term: "vt100", rows: 500, cols: 240 }, (err, stream) => {
      if (err) {
        reject(err);
        return;
      }

      let rawBuffer = "";
      let captureStartIdx = -1;
      let stage: "INIT" | "ENABLE_PW" | "PRE_CMDS" | "MAIN_CMD" | "DONE" = "INIT";
      let preCmdIdx = 0;
      let additionalIdx = 0;
      let currentCmdOffset = 0;
      let currentCmdLen = params.command.length;
      let initYnReplies = 0;
      let initPendingYnResponse = false;
      let idleTimer: NodeJS.Timeout | null = null;
      let settled = false;

      const cleanup = () => {
        if (idleTimer) clearTimeout(idleTimer);
        clearTimeout(overallTimer);
      };

      const finishSuccess = () => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          stream.write("\rquit\rexit\r");
          stream.end();
        } catch {}

        const strippedRaw = stripAnsiAndPager(rawBuffer);
        if (captureStartIdx < 0) {
          if (PASSWORD_CHANGE_PROMPT_REGEX.test(strippedRaw)) {
            reject(
              new Error(
                "Perangkat meminta penggantian initial password (Change now? [Y/N]) dan menolak melewati prompt dengan 'N'. Silakan ganti initial password user SSH sekali di router lalu perbarui di ACTIS."
              )
            );
            return;
          }
          const preview = strippedRaw.trim().slice(-180);
          reject(
            new Error(
              `Sesi shell SSH tertutup sebelum perintah dijalankan${preview ? `: ${preview}` : "."}`
            )
          );
          return;
        }

        const cleaned = cleanInteractiveCapture(rawBuffer.slice(captureStartIdx), params.command);
        if (
          !params.allowShortOutput &&
          ((cleaned.length < 15 && PASSWORD_CHANGE_PROMPT_REGEX.test(strippedRaw)) ||
            (cleaned.length < 400 && PASSWORD_CHANGE_PROMPT_REGEX.test(cleaned)))
        ) {
          reject(
            new Error(
              "Perangkat meminta penggantian initial password (Change now? [Y/N]) dan menolak melewati prompt dengan 'N'. Silakan ganti initial password user SSH sekali di router lalu perbarui di ACTIS."
            )
          );
          return;
        }
        resolve(cleaned);
      };

      const overallTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          try {
            stream.end();
          } catch {}
          reject(new Error(`Timeout eksekusi perintah shell SSH (${timeoutMs / 1000} detik).`));
        }
      }, timeoutMs);

      const getIdleDelayMs = () => {
        const recent = stripAnsiAndPager(rawBuffer.slice(-260));
        if (stage === "INIT") {
          if (!recent.trim() || initPendingYnResponse) return 3000;
          if (isCliPromptTail(recent)) return 450;
          return 2000;
        }
        if (stage === "PRE_CMDS" || stage === "ENABLE_PW") {
          return isCliPromptTail(recent) ? 450 : 1200;
        }
        const capturedLen = rawBuffer.length - currentCmdOffset;
        if (params.allowShortOutput) {
          return capturedLen <= currentCmdLen + 20 ? 3500 : 1800;
        }
        // Allow slower devices (e.g. Huawei ATN910) time to build config before first lines arrive
        return capturedLen <= currentCmdLen + 30 ? 10000 : 5000;
      };

      const advanceMainOrFinish = () => {
        if (settled) return;
        if (additionalIdx < additionalCommands.length) {
          const nextCmd = additionalCommands[additionalIdx++];
          currentCmdOffset = rawBuffer.length;
          currentCmdLen = nextCmd.length;
          stream.write(`${nextCmd}\r`);
          resetMainIdleTimer();
          return;
        }
        stage = "DONE";
        finishSuccess();
      };

      const resetMainIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer);
        const delay = getIdleDelayMs();
        idleTimer = setTimeout(() => {
          if (settled) return;

          if (stage === "INIT") {
            const tail = stripAnsiAndPager(rawBuffer).slice(-120).trim();
            if (params.enablePassword && tail.endsWith(">")) {
              stage = "ENABLE_PW";
              stream.write("enable\r");
              resetMainIdleTimer();
              return;
            }
            stage = "PRE_CMDS";
          }

          if (stage === "ENABLE_PW") {
            stage = "PRE_CMDS";
          }

          if (stage === "PRE_CMDS") {
            if (preCmdIdx < params.preCommands.length) {
              const cmd = params.preCommands[preCmdIdx++];
              stream.write(`${cmd}\r`);
              resetMainIdleTimer();
              return;
            }
            stage = "MAIN_CMD";
            captureStartIdx = rawBuffer.length;
            currentCmdOffset = rawBuffer.length;
            currentCmdLen = params.command.length;
            stream.write(`${params.command}\r`);
            resetMainIdleTimer();
            return;
          }

          if (stage === "MAIN_CMD") {
            advanceMainOrFinish();
          }
        }, delay);
      };

      stream.on("data", (chunk: Buffer) => {
        if (settled) return;
        const text = chunk.toString("utf8");
        rawBuffer += text;
        const recentRaw = stripAnsi(rawBuffer.slice(-260));
        const recent = stripAnsiAndPager(rawBuffer.slice(-260));

        // Automatically answer "N" to Huawei/VRP initial login [Y/N] prompts (e.g. "Change now? [Y/N]:")
        if (stage === "INIT" && initYnReplies < 3 && isInitialYnPrompt(recent)) {
          initYnReplies += 1;
          initPendingYnResponse = true;
          stream.write("N\r");
          resetMainIdleTimer();
          return;
        }

        if (stage === "INIT" && initPendingYnResponse && isCliPromptTail(recent)) {
          initPendingYnResponse = false;
        }

        // Handle enable password prompt
        if (stage === "ENABLE_PW" && /password[:\s]*$/i.test(recent.trim())) {
          stream.write(`${params.enablePassword || ""}\r`);
          stage = "PRE_CMDS";
          resetMainIdleTimer();
          return;
        }

        // Handle pager prompts automatically just in case paging wasn't disabled
        if (/(----\s*more\s*----|--more--|---\(more(?:\s+\d+%)?\)---)\s*$/i.test(recentRaw.trim())) {
          stream.write(" ");
          resetMainIdleTimer();
          return;
        }

        // Auto-proceed on prompt detection after current command outputs lines
        if (
          stage === "MAIN_CMD" &&
          captureStartIdx >= 0 &&
          rawBuffer.length - currentCmdOffset > currentCmdLen + (params.allowShortOutput ? 2 : 20) &&
          rawBuffer.slice(-140).includes("\n") &&
          isCliPromptTail(stripAnsiAndPager(rawBuffer.slice(-140)))
        ) {
          if (idleTimer) clearTimeout(idleTimer);
          idleTimer = setTimeout(() => {
            if (!settled && stage === "MAIN_CMD") {
              advanceMainOrFinish();
            }
          }, params.allowShortOutput ? 350 : 600);
          return;
        }

        resetMainIdleTimer();
      });

      stream.on("close", () => {
        if (!settled) {
          finishSuccess();
        }
      });

      stream.on("error", (streamErr: Error) => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(streamErr);
        }
      });

      // Kick off initial wait if banner arrives quietly
      resetMainIdleTimer();
    });
  });
}

function validatePulledConfig(output: string, vendor: string) {
  const trimmed = output.trim();
  if (!trimmed || trimmed.length < 15) {
    throw new Error("Output konfigurasi kosong atau terlalu pendek dari perangkat.");
  }

  const lower = trimmed.toLowerCase();
  if (trimmed.length < 400 && PASSWORD_CHANGE_PROMPT_REGEX.test(trimmed)) {
    throw new Error(
      `Perangkat (${vendor}) meminta penggantian initial password sebelum akses CLI diizinkan: ${trimmed.slice(0, 180)}`
    );
  }

  if (
    trimmed.length < 300 &&
    (lower.includes("syntax error") ||
      lower.includes("invalid input detected") ||
      lower.includes("unrecognized command") ||
      lower.includes("permission denied"))
  ) {
    throw new Error(`Perangkat menolak perintah backup (${vendor}): ${trimmed.slice(0, 180)}`);
  }
}

export async function pullDeviceConfigViaSsh(device: SshDeviceCredentials): Promise<SshPullResult> {
  const startedAt = Date.now();
  const connectCfg = buildConnectConfig(device);
  const plainPassword = decryptSecret(device.password_enc) || undefined;
  const enablePassword = decryptSecret(device.enable_password_enc) || undefined;
  const { profile, command, preCommand, execMode } = resolveCommandConfig(device);

  const conn = await connectSshClient(connectCfg, plainPassword);
  try {
    let config = "";
    let commandUsed = command;

    if (execMode === "exec") {
      try {
        config = await runExecCommand(conn, commandUsed);
        validatePulledConfig(config, profile.id);
      } catch (err: any) {
        // MikroTik ROS v6 fallback if '/export show-sensitive' isn't supported
        if (
          profile.id === "mikrotik" &&
          !device.custom_command?.trim() &&
          commandUsed.includes("show-sensitive")
        ) {
          commandUsed = "/export";
          config = await runExecCommand(conn, commandUsed);
          validatePulledConfig(config, profile.id);
        } else {
          throw err;
        }
      }
    } else {
      const preCommands = preCommand
        ? preCommand
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      config = await runInteractiveShell(conn, {
        preCommands,
        command: commandUsed,
        enablePassword,
      });
      validatePulledConfig(config, profile.id);
    }

    return {
      config,
      commandUsed,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    conn.end();
  }
}

export async function testDeviceSshConnection(
  device: SshDeviceCredentials,
  opts?: { connectTimeoutMs?: number }
): Promise<{ success: boolean; durationMs: number; message: string; preview?: string }> {
  const startedAt = Date.now();
  const connectTimeoutMs = opts?.connectTimeoutMs
    ? Math.min(30000, Math.max(4000, opts.connectTimeoutMs))
    : 20000;
  const connectCfg = buildConnectConfig(device, connectTimeoutMs);
  const plainPassword = decryptSecret(device.password_enc) || undefined;

  const conn = await connectSshClient(connectCfg, plainPassword, connectTimeoutMs + 1000);
  try {
    const profile = getVendorProfile(device.vendor);
    let preview = "";

    // Quick verification command where safe
    if (profile.id === "mikrotik") {
      try {
        preview = await runExecCommand(conn, "/system identity print", Math.min(8000, connectTimeoutMs));
      } catch {
        preview = "SSH authenticated (RouterOS)";
      }
    } else {
      preview = `SSH authenticated ke ${device.host}:${device.port}`;
    }

    return {
      success: true,
      durationMs: Date.now() - startedAt,
      message: `Koneksi SSH berhasil ke ${device.host}:${device.port} (${Date.now() - startedAt} ms).`,
      preview: preview.slice(0, 300),
    };
  } finally {
    conn.end();
  }
}

/**
 * Executes one or more CLI commands on a registered network device over SSH
 * using the appropriate vendor execution mode (MikroTik exec or interactive shell).
 */
export async function executeDeviceCommandsViaSsh(
  device: SshDeviceCredentials,
  rawCommands: string | string[],
  opts?: { timeoutMs?: number; connectTimeoutMs?: number }
): Promise<SshCommandExecResult> {
  if (isRestrictedNetworkTarget(device.host)) {
    throw new Error(
      `Akses target SSH '${device.host}' ditolak: alamat loopback / link-local / metadata diblokir.`
    );
  }

  const commands = normalizeCliCommands(rawCommands);
  if (commands.length === 0) {
    throw new Error("Perintah CLI tidak boleh kosong.");
  }
  if (commands.length > 25) {
    throw new Error("Maksimum 25 baris perintah CLI per satu kali eksekusi.");
  }

  const startedAt = Date.now();
  const timeoutMs = Math.min(120000, Math.max(5000, opts?.timeoutMs || 45000));
  const connectTimeoutMs = opts?.connectTimeoutMs
    ? Math.min(30000, Math.max(4000, opts.connectTimeoutMs))
    : 15000;
  const connectCfg = buildConnectConfig(device, connectTimeoutMs);
  const plainPassword = decryptSecret(device.password_enc) || undefined;
  const enablePassword = decryptSecret(device.enable_password_enc) || undefined;
  const { profile, preCommand, execMode } = resolveCommandConfig(device);

  const conn = await connectSshClient(connectCfg, plainPassword, connectTimeoutMs + 1000);
  try {
    if (execMode === "exec" || profile.id === "mikrotik") {
      if (commands.length === 1) {
        const output = await runExecCommand(conn, commands[0], timeoutMs);
        return {
          output: output || "(Perintah selesai dijalankan tanpa output teks.)",
          commandsExecuted: commands,
          execMode: "exec",
          durationMs: Date.now() - startedAt,
        };
      }

      const chunks: string[] = [];
      for (const cmd of commands) {
        const singleOut = await runExecCommand(conn, cmd, timeoutMs);
        chunks.push(`> ${cmd}\n${singleOut || "(ok)"}`);
      }
      return {
        output: chunks.join("\n\n"),
        commandsExecuted: commands,
        execMode: "exec",
        durationMs: Date.now() - startedAt,
      };
    }

    const preCommands = preCommand
      ? preCommand
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const output = await runInteractiveShell(conn, {
      preCommands,
      command: commands[0],
      additionalCommands: commands.slice(1),
      enablePassword,
      timeoutMs,
      allowShortOutput: true,
    });

    return {
      output: output || "(Perintah selesai dijalankan tanpa output teks.)",
      commandsExecuted: commands,
      execMode: "shell",
      durationMs: Date.now() - startedAt,
    };
  } finally {
    conn.end();
  }
}

