// Development only: when there's no API key, run the request through the `claude` command line and its
// Claude Code login, as scripts/extract.py can. Turn on with STORYMAP_DEV_CLAUDE_CODE=1 in .env.local.
import { spawn } from "node:child_process";
import { z } from "zod";

export const devClaudeCodeEnabled = () => process.env.NODE_ENV === "development" && process.env.STORYMAP_DEV_CLAUDE_CODE === "1";

export function claudeCode(system: string, user: string, schema?: z.ZodType, model = "claude-opus-5-5"): Promise<unknown> {
  const args = ["-p", "--model", model, "--effort", "medium", "--output-format", "json", "--system-prompt", system, "--tools", "",
    "--no-session-persistence", "--disable-slash-commands", "--strict-mcp-config", "--setting-sources", "project"];
  if (schema) {
    // the CLI checks schemas as draft-07, and doesn't know zod's 2020-12 marker
    const { $schema: _drop, ...json } = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
    args.push("--json-schema", JSON.stringify(json));
  }
  return new Promise((resolve, reject) => {
    const p = spawn("claude", args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => {
      try {
        const r = JSON.parse(out);
        if (r.is_error) return reject(new Error(`claude: ${r.subtype} ${String(r.result).slice(0, 300)}`));
        resolve(schema ? r.structured_output : r.result);
      } catch {
        reject(new Error(`claude exited ${code}: ${(err || out).slice(0, 300)}`));
      }
    });
    p.stdin.end(user);
  });
}
