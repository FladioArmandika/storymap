// Claude for the studio. The browser sends structured data for one task (read a chapter, check its continuity,
// answer a question); this builds the prompt, calls Claude and returns the result. Nothing is stored.
// The writer's own API key, if they gave one, comes in the x-anthropic-key header and is used for that request only.
// Otherwise the server's ANTHROPIC_API_KEY is used, within a per-visitor limit.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { analyseSystem, analyseUser, askContext, askSystem, continuitySystem, continuityUser, planSystem, planUser } from "@/lib/ai/prompts";
import { AnalysisZ, ContinuityZ, LIMITS, MODEL, PlanCheckZ, type AiRequest } from "@/lib/ai/schema";
import { claudeCode, devClaudeCodeEnabled } from "@/lib/ai/dev-claude-code";

export const runtime = "nodejs";
export const maxDuration = 300;

// a refused request is re-run on the model the API picks for that kind of refusal
const FALLBACK = () => ({ betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const });

// a soft limit on the server's key: per visitor per hour, per server instance
const WINDOW = 60 * 60 * 1000;
const PER_HOUR = Number(process.env.AI_REQUESTS_PER_HOUR || 20);
const seen = new Map<string, number[]>();
function allowed(ip: string): boolean {
  const now = Date.now();
  const recent = (seen.get(ip) || []).filter((t) => now - t < WINDOW);
  if (recent.length >= PER_HOUR) { seen.set(ip, recent); return false; }
  recent.push(now);
  seen.set(ip, recent);
  return true;
}

const fail = (status: number, error: string, message: string) => Response.json({ error, message }, { status });

function tooBig(r: AiRequest): string | null {
  if (r.task === "ask") {
    if (r.question.length > LIMITS.question) return "That question is too long.";
    if (r.bible.length > LIMITS.bibleChars) return "This bible is too large to send in one question.";
    if (r.passages.reduce((n, p) => n + p.text.length, 0) > LIMITS.passagesChars) return "Too much manuscript text in one question.";
    return null;
  }
  if (r.task === "plan" && (!Array.isArray(r.plan) || r.plan.join("\n").length > LIMITS.planChars)) return "This plan is too long to check in one go.";
  if (r.chapter.text.length > LIMITS.chapterChars) return `This chapter is longer than ${LIMITS.chapterChars.toLocaleString()} characters. Split it, then try again.`;
  if (JSON.stringify(r.roster).length > LIMITS.bibleChars) return "This bible is too large to send with a chapter.";
  return null;
}

export async function POST(req: Request) {
  let body: AiRequest;
  try { body = await req.json(); } catch { return fail(400, "bad-request", "That request couldn't be read."); }
  if (!body || !["analyse", "continuity", "ask", "plan"].includes(body.task)) return fail(400, "bad-request", "Unknown task.");
  const big = tooBig(body);
  if (big) return fail(413, "too-large", big);

  const own = req.headers.get("x-anthropic-key")?.trim();
  const apiKey = own || process.env.ANTHROPIC_API_KEY;
  if (!apiKey && devClaudeCodeEnabled()) return viaClaudeCode(body);
  if (!apiKey) return fail(401, "no-key", "Claude isn’t set up here yet. Add your Anthropic API key in Settings to use the AI features.");
  if (!own) {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (!allowed(ip)) return fail(429, "limit", `You’ve used this site’s ${PER_HOUR} Claude requests for the hour. Add your own API key in Settings to keep going.`);
  }
  const client = new Anthropic({ apiKey, maxRetries: 2 });

  try {
    if (body.task === "ask") return await ask(client, body);
    const msg = body.task === "plan"
      ? await client.beta.messages.parse({
        model: MODEL, max_tokens: 8000, ...FALLBACK(),
        output_config: { effort: "medium", format: betaZodOutputFormat(PlanCheckZ) },
        system: planSystem,
        messages: [{ role: "user", content: planUser(body.storyTitle, body.roster, body.chapter, body.plan) }],
      })
      : body.task === "analyse"
      ? await client.beta.messages.parse({
        model: MODEL, max_tokens: 16000, ...FALLBACK(),
        output_config: { effort: "medium", format: betaZodOutputFormat(AnalysisZ) },
        system: analyseSystem(body.mapMode, body.states),
        messages: [{ role: "user", content: analyseUser(body.storyTitle, body.roster, body.chapter) }],
      })
      : await client.beta.messages.parse({
        model: MODEL, max_tokens: 16000, ...FALLBACK(),
        output_config: { effort: "medium", format: betaZodOutputFormat(ContinuityZ) },
        system: continuitySystem,
        messages: [{ role: "user", content: continuityUser(body.storyTitle, body.roster, body.chapter) }],
      });
    if (msg.stop_reason === "refusal") return fail(422, "refused", "Claude declined to read this chapter.");
    if (msg.stop_reason === "max_tokens") return fail(422, "too-long", "Claude’s answer for this chapter ran too long. Try splitting the chapter.");
    if (!msg.parsed_output) return fail(502, "unparsed", "Claude’s answer couldn’t be read. Try again.");
    return Response.json({ result: msg.parsed_output, usage: msg.usage });
  } catch (e) {
    return apiError(e, !!own);
  }
}

async function ask(client: Anthropic, body: Extract<AiRequest, { task: "ask" }>) {
  const stream = client.beta.messages.stream({
    model: MODEL,
    max_tokens: 8000,
    ...FALLBACK(),
    output_config: { effort: "medium" },
    system: [
      { type: "text", text: askSystem },
      // the bible changes rarely between questions: cache it
      { type: "text", text: askContext(body.storyTitle, body.bible, body.passages), cache_control: { type: "ephemeral" } },
    ],
    messages: [
      ...body.history.slice(-LIMITS.history).map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: body.question },
    ],
  });
  const enc = new TextEncoder();
  const out = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") controller.enqueue(enc.encode(ev.delta.text));
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") controller.enqueue(enc.encode("\n\n(Claude declined to answer this.)"));
      } catch (e) {
        controller.enqueue(enc.encode(`\n\n(${describe(e)})`));
      } finally {
        controller.close();
      }
    },
    cancel() { stream.abort(); },
  });
  return new Response(out, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

function describe(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "The API key was rejected. Check it in Settings.";
  if (e instanceof Anthropic.PermissionDeniedError) return "This API key isn’t allowed to use that model.";
  if (e instanceof Anthropic.RateLimitError) return "Claude is busy or the key’s rate limit was reached. Try again in a minute.";
  if (e instanceof Anthropic.BadRequestError) return `Claude couldn’t take that request: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return "Couldn’t reach Claude. Check the connection and try again.";
  if (e instanceof Anthropic.APIError) return `Claude returned an error (${e.status ?? "?"}). Try again.`;
  return "Something went wrong talking to Claude. Try again.";
}

function apiError(e: unknown, ownKey: boolean) {
  console.error("ai:", e instanceof Error ? e.message : e);
  const status = e instanceof Anthropic.AuthenticationError ? (ownKey ? 401 : 503)
    : e instanceof Anthropic.RateLimitError ? 429
    : e instanceof Anthropic.BadRequestError ? 400
    : 502;
  return fail(status, "api", describe(e));
}

async function viaClaudeCode(body: AiRequest) {
  try {
    if (body.task === "analyse") return Response.json({ result: AnalysisZ.parse(await claudeCode(analyseSystem(body.mapMode, body.states), analyseUser(body.storyTitle, body.roster, body.chapter), AnalysisZ)) });
    if (body.task === "plan") return Response.json({ result: PlanCheckZ.parse(await claudeCode(planSystem, planUser(body.storyTitle, body.roster, body.chapter, body.plan), PlanCheckZ)) });
    if (body.task === "continuity") return Response.json({ result: ContinuityZ.parse(await claudeCode(continuitySystem, continuityUser(body.storyTitle, body.roster, body.chapter), ContinuityZ)) });
    const convo = [...body.history.map((m) => `${m.role === "user" ? "Writer" : "You"}: ${m.content}`), `Writer: ${body.question}`].join("\n\n");
    const text = await claudeCode(`${askSystem}\n\n${askContext(body.storyTitle, body.bible, body.passages)}`, convo);
    return new Response(String(text), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  } catch (e) {
    return fail(502, "dev", e instanceof Error ? e.message : String(e));
  }
}
