/**
 * Cross-platform `VAR=value command args` runner.
 *
 * POSIX shells accept inline environment assignments; cmd.exe and PowerShell do
 * not, so npm scripts that need an env var would otherwise be OS-specific. Used
 * by `build:e2e` to set NEXT_PUBLIC_E2E=1, which Next inlines at build time.
 *
 *   tsx scripts/with-env.ts NEXT_PUBLIC_E2E=1 next build
 */
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

export interface ParsedInvocation {
  readonly env: Record<string, string>;
  readonly command: string | null;
  readonly args: string[];
}

/** Leading NAME=VALUE pairs become env; the rest is the command. */
export function parseInvocation(argv: readonly string[]): ParsedInvocation {
  const env: Record<string, string> = {};
  let index = 0;
  for (; index < argv.length; index++) {
    const match = ASSIGNMENT.exec(argv[index] ?? "");
    if (!match) break;
    env[match[1] as string] = match[2] as string;
  }
  const [command = null, ...args] = argv.slice(index);
  return { env, command, args };
}

function main(argv: readonly string[]): void {
  const { env, command, args } = parseInvocation(argv);
  if (!command) {
    console.error("usage: with-env.ts NAME=VALUE... <command> [args...]");
    process.exitCode = 1;
    return;
  }
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: { ...process.env, ...env },
    shell: true,
  });
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
