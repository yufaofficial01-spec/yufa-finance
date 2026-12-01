const SUPABASE_ORIGIN = "https://hepnfyfyxjytwvwmwbqo.supabase.co";
const SUPABASE_PROXY_PATH = /^\/supabase\/(?:auth|rest|realtime|storage|functions|graphql)\/v1(?:\/|$)/;
const METAL_TROY_OUNCE_GRAMS = 31.1034768;
const GOLD_API_ORIGIN = "https://api.gold-api.com";
const USD_FX_ORIGIN = "https://open.er-api.com";

function closeSocket(socket, event) {
  if (!socket || socket.readyState > 1) return;
  const code = Number(event && event.code);
  const reason = String(event && event.reason || "").slice(0, 123);
  if (code === 1000 || (code >= 3000 && code <= 4999)) socket.close(code, reason);
  else socket.close();
}

function bridgeWebSockets(serverSocket, upstreamSocket) {
  serverSocket.accept({ allowHalfOpen: true });
  upstreamSocket.accept({ allowHalfOpen: true });

  const bridge = (source, destination) => {
    source.addEventListener("message", (event) => {
      if (destination.readyState === 1) destination.send(event.data);
    });
    source.addEventListener("close", (event) => closeSocket(destination, event));
    source.addEventListener("error", () => {
      if (destination.readyState === 1) destination.close(1011, "Realtime relay error");
    });
  };

  bridge(serverSocket, upstreamSocket);
  bridge(upstreamSocket, serverSocket);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/healthz") {
      return Response.json({
        ok: true,
        service: "yufa-finance",
        runtime: "cloudflare-workers"
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }

    // Read-only precious-metal spot quotes. Fixed upstreams only; this is not an open proxy.
    if (url.pathname === "/market-data/spot") {
      if (request.method !== "GET") {
        return Response.json({ code: "METHOD_NOT_ALLOWED" }, { status: 405, headers: { Allow: "GET" } });
      }
      try {
        const options = { headers: { Accept: "application/json" }, cf: { cacheTtl: 60, cacheEverything: true } };
        const [goldResponse, silverResponse, fxResponse] = await Promise.all([
          fetch(GOLD_API_ORIGIN + "/price/XAU", options),
          fetch(GOLD_API_ORIGIN + "/price/XAG", options),
          fetch(USD_FX_ORIGIN + "/v6/latest/USD", options)
        ]);
        if (!goldResponse.ok || !silverResponse.ok || !fxResponse.ok) throw new Error("Market upstream unavailable");
        const [goldRaw, silverRaw, fxRaw] = await Promise.all([goldResponse.json(), silverResponse.json(), fxResponse.json()]);
        const usdIdr = Number(fxRaw?.rates?.IDR);
        const goldUsdOz = Number(goldRaw?.price);
        const silverUsdOz = Number(silverRaw?.price);
        if (!(usdIdr > 0 && goldUsdOz > 0 && silverUsdOz > 0 && [usdIdr, goldUsdOz, silverUsdOz].every(Number.isFinite))) {
          throw new Error("Market upstream returned invalid values");
        }
        const now = new Date().toISOString();
        const quote = (raw, usdOz) => ({
          priceUsdPerTroyOunce: usdOz,
          priceIdrPerGram: usdOz * usdIdr / METAL_TROY_OUNCE_GRAMS,
          currency: "IDR", unit: "gram", purity: 999.9,
          source: "Gold-API spot", updatedAt: raw?.updatedAt || now
        });
        return Response.json({
          gold: quote(goldRaw, goldUsdOz), silver: quote(silverRaw, silverUsdOz),
          usdIdr, fxUpdatedAt: fxRaw?.time_last_update_utc || now, fetchedAt: now
        }, {
          headers: { "Cache-Control": "public, max-age=60, s-maxage=60", "X-Content-Type-Options": "nosniff" }
        });
      } catch (_) {
        return Response.json({
          code: "METAL_MARKET_UNAVAILABLE",
          message: "Harga spot emas/perak sementara tidak dapat diperbarui."
        }, { status: 502, headers: { "Cache-Control": "no-store" } });
      }
    }

    // Fixed-origin Supabase proxy. The route allow-list prevents this Worker
    // from becoming an arbitrary open proxy; RLS remains enforced by Supabase.
    if (url.pathname.startsWith("/supabase/")) {
      if (!SUPABASE_PROXY_PATH.test(url.pathname)) {
        return Response.json({ code: "NOT_FOUND" }, {
          status: 404,
          headers: { "Cache-Control": "no-store" }
        });
      }

      const upstreamUrl = new URL(
        url.pathname.slice("/supabase".length) + url.search,
        SUPABASE_ORIGIN
      );
      const isWebSocket = request.headers.get("Upgrade")?.toLowerCase() === "websocket";

      try {
        if (isWebSocket) {
          // The Workers runtime generates the upstream handshake fields. Only
          // forward the Upgrade, Origin and optional protocol, not the browser's
          // Sec-WebSocket-Key/Extensions handshake values.
          const wsHeaders = new Headers({ Upgrade: "websocket" });
          const origin = request.headers.get("Origin");
          const protocol = request.headers.get("Sec-WebSocket-Protocol");
          if (origin) wsHeaders.set("Origin", origin);
          if (protocol) wsHeaders.set("Sec-WebSocket-Protocol", protocol);

          const upstreamResponse = await fetch(upstreamUrl.toString(), { headers: wsHeaders });
          const upstreamSocket = upstreamResponse.webSocket;
          if (!upstreamSocket) return upstreamResponse;

          const pair = new WebSocketPair();
          const [clientSocket, serverSocket] = Object.values(pair);
          bridgeWebSockets(serverSocket, upstreamSocket);
          return new Response(null, { status: 101, webSocket: clientSocket });
        }

        const upstreamRequest = new Request(upstreamUrl.toString(), request);
        const upstreamResponse = await fetch(upstreamRequest);
        const headers = new Headers(upstreamResponse.headers);
        headers.set("Cache-Control", "no-store, max-age=0");
        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(upstreamResponse.body, {
          status: upstreamResponse.status,
          statusText: upstreamResponse.statusText,
          headers
        });
      } catch (_) {
        return Response.json({
          code: "SUPABASE_UPSTREAM_UNAVAILABLE",
          message: "Layanan akun sementara tidak dapat dijangkau melalui server YUFA Finance."
        }, {
          status: 502,
          headers: { "Cache-Control": "no-store" }
        });
      }
    }

    return env.ASSETS.fetch(request);
  }
};
