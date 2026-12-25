// The sample script as a small web function. It needs no key, keeps nothing and logs
// nothing. A visitor's own key never comes here: with a key, the page talks straight to
// the visitor's AI provider.
import { stream } from "./sample-model.js";

const MAX_BYTES = 300_000;
const OPEN = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "X-Nsdeploy-LLM-Route": "mock", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const problem = (status, message) => Response.json({ error: { message } }, { status, headers: OPEN });

export const OPTIONS = () => new Response(null, { status: 204, headers: OPEN });
export const GET = () => Response.json({ object: "list", data: [{ id: "mock-1", object: "model" }] }, { headers: OPEN });

export async function POST(request) {
  if (request.headers.get("authorization")) return problem(400, "This sample script takes no key. Never send one here.");
  const text = await request.text();
  if (text.length > MAX_BYTES) return problem(413, "That is too long for the sample script.");
  try {
    return new Response(stream(JSON.parse(text)), { headers: { ...OPEN, "Content-Type": "text/event-stream; charset=utf-8" } });
  } catch {
    return problem(400, "The sample script could not read that request.");
  }
}
