import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { createHttp } from "@disposabl-kit/server/http.ts";
import { components, internal } from "./_generated/api";
import { env, httpAction } from "./_generated/server";

const http = createHttp(undefined, undefined, { pricingPage: true, spaFallback: false });
registerStaticRoutes(http, components.staticHosting, { pathPrefix: "/dashboard", spaFallback: true });

const pricingPage = httpAction(async (ctx) => {
  const asset = await ctx.runQuery(components.staticHosting.lib.resolveAssetForHttp, {
    path: "/pricing/index.html",
    spaFallback: false,
  });
  if (!asset?.storageUrl) return new Response("Pricing is unavailable", { status: 503 });
  const file = await fetch(asset.storageUrl);
  if (!file.ok || !file.body) return new Response("Pricing is unavailable", { status: 503 });
  return new Response(file.body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

for (const path of ["/pricing", "/pricing/"]) {
  http.route({ path, method: "GET", handler: pricingPage });
}

const publicOrigin = "https://sandbox-v2-without-sol.disposabl.xyz";

function cors(request: Request) {
  const headers = new Headers({ Vary: "Origin" });
  const origin = request.headers.get("Origin");
  if (origin && (origin === publicOrigin || origin === env.CONVEX_SITE_URL)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "POST");
    headers.set("Access-Control-Allow-Headers", "Content-Type, X-Exact-Auth");
  }
  return headers;
}

http.route({
  path: "/api/sandboxes",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, request) => new Response(null, { status: 204, headers: cors(request) })),
});
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

http.route({
  path: "/api/sandboxes",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const headers = cors(request);
    headers.set("Cache-Control", "no-store");
    const json = (body: object, status = 200) => Response.json(body, { status, headers });
    if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
      return json({ error: "invalid" }, 415);
    }

    const payload = await request.text();
    if (payload.length > 512) return json({ error: "invalid" }, 413);
    const body: unknown = await Promise.resolve(payload).then(JSON.parse).catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "invalid" }, 400);
    const { workspace, operation, id, name, size } = body as Record<string, unknown>;
    if (typeof workspace !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(workspace)) {
      return json({ error: "invalid" }, 400);
    }

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(workspace));
    const owner = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    if (operation === "list") {
      await wait(300);
      return json(await ctx.runQuery(internal.sandboxes.list, { owner }));
    }
    if (operation !== "create" && operation !== "edit" && operation !== "delete" &&
        operation !== "start" && operation !== "stop") {
      return json({ error: "invalid" }, 400);
    }
    await wait(operation === "create" ? 600 : 350);
    const result = await ctx.runMutation(internal.sandboxes.change, {
      owner,
      operation,
      id: typeof id === "string" ? id : undefined,
      name: typeof name === "string" ? name : undefined,
      size: size === 2 || size === 4 || size === 8 ? size : undefined,
    });
    const status = result.error === "missing" ? 404
      : result.error === "invalid" ? 400 : result.error ? 409 : 200;
    return json(result, status);
  }),
});

export default http;
