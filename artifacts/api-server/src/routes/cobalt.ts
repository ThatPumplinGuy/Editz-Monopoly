import { Readable } from "node:stream";
import { Router, type IRouter } from "express";
import { RequestCobaltDownloadBody, type CobaltDownloadResult } from "@workspace/api-zod";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const cobaltPort = Number(process.env["COBALT_API_PORT"] ?? "9010");
const cobaltBaseUrl = `http://127.0.0.1:${cobaltPort}`;

function errorResult(code: string): CobaltDownloadResult {
  return { status: "error", error: { code } };
}

function isYouTubeUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"].includes(url.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function mapTunnelUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.origin !== cobaltBaseUrl || url.pathname !== "/tunnel") return value;
    return `/api/cobalt/tunnel${url.search}`;
  } catch {
    return value;
  }
}

router.post("/cobalt", async (req, res) => {
  const parsed = RequestCobaltDownloadBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(errorResult("error.api.invalid_body"));
  }
  if (!isYouTubeUrl(parsed.data.url)) {
    return res.status(400).json(errorResult("error.api.link.invalid"));
  }

  try {
    const upstream = await fetch(`${cobaltBaseUrl}/`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Forwarded-For": req.ip,
        "User-Agent": req.get("user-agent") ?? "Editz-Monopoly",
      },
      body: JSON.stringify({
        ...parsed.data,
        ...(parsed.data.downloadMode === "auto"
          ? { youtubeVideoCodec: "h264", youtubeVideoContainer: "auto" }
          : {}),
        filenameStyle: "basic",
        localProcessing: "disabled",
      }),
      signal: AbortSignal.timeout(120_000),
    });

    const result = (await upstream.json()) as CobaltDownloadResult;
    if (result.url) result.url = mapTunnelUrl(result.url);
    if (result.tunnel) result.tunnel = result.tunnel.map(mapTunnelUrl);

    if (
      (result.status === "tunnel" || result.status === "redirect") &&
      !process.env["YOUTUBE_SESSION_SERVER"]
    ) {
      return res.status(200).json(errorResult("cobalt.youtube.session_required"));
    }

    // Cobalt reports link-specific failures in its JSON body; keep those
    // application results readable instead of turning them into fetch errors.
    return res.status(200).json(result);
  } catch (err) {
    logger.warn({ err }, "Cobalt download request failed");
    return res.status(503).json(errorResult("cobalt.unavailable"));
  }
});

router.get("/cobalt/tunnel", async (req, res) => {
  const upstreamUrl = new URL("/tunnel", cobaltBaseUrl);
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value === "string") upstreamUrl.searchParams.set(key, value);
  }

  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

  try {
    const headers: Record<string, string> = {};
    const range = req.get("range");
    if (range) headers.Range = range;

    const upstream = await fetch(upstreamUrl, {
      headers,
      signal: abortController.signal,
    });

    res.status(upstream.status);
    for (const name of [
      "accept-ranges",
      "cache-control",
      "content-disposition",
      "content-length",
      "content-range",
      "content-type",
      "estimated-content-length",
    ]) {
      const value = upstream.headers.get(name);
      if (value) res.setHeader(name, value);
    }

    if (!upstream.body) return res.end();

    const mediaStream = Readable.fromWeb(
      upstream.body as import("node:stream/web").ReadableStream<Uint8Array>,
    );
    mediaStream.on("error", (err) => {
      logger.warn({ err }, "Cobalt download stream failed");
      if (res.headersSent) res.destroy(err);
      else res.status(502).end();
    });
    return mediaStream.pipe(res);
  } catch (err) {
    if (abortController.signal.aborted) return;
    logger.warn({ err }, "Cobalt download stream could not be opened");
    if (!res.headersSent) return res.status(503).json(errorResult("cobalt.unavailable"));
    return res.destroy(err as Error);
  }
});

export default router;
