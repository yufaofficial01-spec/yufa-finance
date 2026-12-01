const SUPABASE_ORIGIN = "https://hepnfyfyxjytwvwmwbqo.supabase.co";
const SUPABASE_PROXY_PATH = /^\/supabase\/(?:auth|rest|realtime|storage|functions|graphql)\/v1(?:\/|$)/;
const METAL_TROY_OUNCE_GRAMS = 31.1034768;
const GOLD_API_ORIGIN = "https://api.gold-api.com";
const USD_FX_ORIGIN = "https://open.er-api.com";

const GALERI24_PRICE_URL = "https://galeri24.co.id/harga-emas/";

function _decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
}

function _htmlToPriceLines(html) {
  return _decodeHtmlEntities(String(html || "")
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\s*(?:br\b|\/p\b|\/div\b|\/h[1-6]\b|\/tr\b|\/td\b|\/th\b|\/li\b|\/section\b|\/article\b)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\r/g, "\n"))
    .split(/\n+/)
    .map(line => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function _priceNumber(value) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  const number = Number(digits);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function _weightNumber(value) {
  const match = String(value || "").match(/^(\d+(?:[.,]\d+)?)\s*(?:gr|gram|g)?$/i);
  if (!match) return null;
  const number = Number(match[1].replace(",", "."));
  return Number.isFinite(number) && number > 0 && number <= 10000 ? number : null;
}

function _galeri24ProductId(label) {
  const key = String(label || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const map = {
    "GALERI 24": "galeri24",
    "DINAR G24": "dinar-g24",
    "BABY GALERI 24": "baby-galeri24",
    "ANTAM": "antam-pegadaian",
    "UBS": "ubs-pegadaian",
    "ANTAM MULIA RETRO": "antam-retro",
    "ANTAM NON PEGADAIAN": "antam",
    "LOTUS ARCHI": "lotus-archi",
    "UBS DISNEY": "ubs-disney",
    "UBS ELSA": "ubs-elsa",
    "UBS ANNA": "ubs-anna",
    "UBS MICKEY FULLBODY": "ubs-mickey",
    "LOTUS ARCHI GIFT": "lotus-archi-gift",
    "UBS HELLO KITTY": "ubs-hello-kitty",
    "BABY SERIES TUMBUHAN": "baby-series-tumbuhan",
    "BABY SERIES INVESTASI": "baby-series-investasi",
    "BATIK SERIES": "batik-series",
    "SENTRA BUYBACK SENTRA BUYBACK": "sentra-buyback"
  };
  return map[key] || null;
}

function _indonesianDateIso(value) {
  const match = String(value || "").match(/(\d{1,2})\s+(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\s+(\d{4})/i);
  if (!match) return null;
  const months = { januari:"01",februari:"02",maret:"03",april:"04",mei:"05",juni:"06",juli:"07",agustus:"08",september:"09",oktober:"10",november:"11",desember:"12" };
  return match[3] + "-" + months[match[2].toLowerCase()] + "-" + String(Number(match[1])).padStart(2, "0");
}

function parseGaleri24PriceCatalog(html, fetchedAt = new Date().toISOString()) {
  const lines = _htmlToPriceLines(html);
  const sections = [];
  let active = null;
  let sourceDate = null;
  for (const line of lines) {
    const dateMatch = line.match(/Diperbarui\s+(.+)/i);
    if (dateMatch && !sourceDate) sourceDate = dateMatch[1].trim();
    const heading = line.match(/^Harga\s+(.+)$/i);
    if (heading && !['jual','buyback'].includes(heading[1].trim().toLowerCase())) {
      if (active) sections.push(active);
      active = { label: heading[1].trim(), lines: [] };
      continue;
    }
    if (active) active.lines.push(line);
  }
  if (active) sections.push(active);

  const products = [];
  for (const section of sections) {
    const id = _galeri24ProductId(section.label);
    if (!id) continue;
    const rows = [];
    const tokens = section.lines.filter(line => !/^(Berat|Harga Jual|Harga Buyback)$/i.test(line));
    for (let i = 0; i < tokens.length - 2; i += 1) {
      const grams = _weightNumber(tokens[i]);
      if (!grams) continue;
      const sell = _priceNumber(tokens[i + 1]);
      const buyback = _priceNumber(tokens[i + 2]);
      if (sell === null && buyback === null) continue;
      rows.push({ grams, sellTotal: sell, buybackTotal: buyback });
      i += 2;
    }
    if (!rows.length) continue;
    const sellRows = rows.filter(row => row.sellTotal !== null);
    const buyRows = rows.filter(row => row.buybackTotal !== null);
    // Only publish a product-side quote when the source explicitly publishes a 1 g row.
    // Do not derive a per-gram quote from larger bars or hide a different reference weight.
    const chooseReference = list => list.find(row => Math.abs(row.grams - 1) < 0.000001) || null;
    const sellRef = chooseReference(sellRows);
    const buyRef = chooseReference(buyRows);
    if (!sellRef && !buyRef) continue;
    products.push({
      id, label: section.label, metal: "gold", source: "Galeri24 official price list",
      sourceUrl: GALERI24_PRICE_URL, sourceDate, sourceDateIso: _indonesianDateIso(sourceDate),
      updatedAt: fetchedAt,
      referenceWeightGrams: sellRef?.grams || buyRef?.grams || null,
      sellPricePerGram: sellRef ? sellRef.sellTotal / sellRef.grams : null,
      buybackPricePerGram: buyRef ? buyRef.buybackTotal / buyRef.grams : null,
      sellReferenceTotal: sellRef?.sellTotal ?? null,
      buybackReferenceTotal: buyRef?.buybackTotal ?? null,
      sellReferenceWeightGrams: sellRef?.grams ?? null,
      buybackReferenceWeightGrams: buyRef?.grams ?? null,
      rows
    });
  }
  return { products, sourceDate };
}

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
        const [goldResponse, silverResponse, fxResponse, catalogResponse] = await Promise.all([
          fetch(GOLD_API_ORIGIN + "/price/XAU", options),
          fetch(GOLD_API_ORIGIN + "/price/XAG", options),
          fetch(USD_FX_ORIGIN + "/v6/latest/USD", options),
          fetch(GALERI24_PRICE_URL, { headers: { Accept: "text/html", "User-Agent": "YUFA-Finance-MarketData/1.0" }, cf: { cacheTtl: 300, cacheEverything: true } }).catch(() => null)
        ]);
        if (!goldResponse.ok || !silverResponse.ok || !fxResponse.ok) throw new Error("Market upstream unavailable");
        const [goldRaw, silverRaw, fxRaw] = await Promise.all([goldResponse.json(), silverResponse.json(), fxResponse.json()]);
        let productCatalog = { products: [], sourceDate: null };
        if (catalogResponse?.ok) {
          try {
            productCatalog = parseGaleri24PriceCatalog(await catalogResponse.text(), new Date().toISOString());
          } catch (_) {
            productCatalog = { products: [], sourceDate: null };
          }
        }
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
          products: productCatalog.products,
          productSource: "Galeri24 official price list",
          productSourceDate: productCatalog.sourceDate,
          productCatalogUpdatedAt: productCatalog.products.length ? now : null,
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
