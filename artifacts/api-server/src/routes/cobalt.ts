import { Readable } from "node:stream";
import { Router, type IRouter, type Response } from "express";
import {
  RequestCobaltDownloadBody,
  type CobaltDownloadRequest,
  type CobaltDownloadResult,
} from "@workspace/api-zod";
import { logger } from "../lib/logger";
import {
  getYtDlpDownload,
  prepareYtDlpDownload,
  YtDlpDownloadError,
} from "../lib/ytdlp-download";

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

async function runYtDlpFallback(
  request: CobaltDownloadRequest,
  res: Response,
  signal: AbortSignal,
) {
  try {
    const download = await prepareYtDlpDownload(request, signal);
    const result: CobaltDownloadResult = {
      status: "tunnel",
      url: `/api/cobalt/ytdlp/${download.id}`,
      filename: download.filename,
    };
    return res.status(200).json(result);
  } catch (err) {
    if (signal.aborted) return;
    if (err instanceof YtDlpDownloadError) {
      return res.status(200).json(errorResult(err.code));
    }
    logger.warn({ err }, "yt-dlp fallback could not prepare a download");
    return res.status(200).json(errorResult("yt_dlp.unavailable"));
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

  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) abortController.abort();
  });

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
      signal: AbortSignal.any([
        abortController.signal,
        AbortSignal.timeout(120_000),
      ]),
    });

    const result = (await upstream.json()) as CobaltDownloadResult;
    if (result.url) result.url = mapTunnelUrl(result.url);
    if (result.tunnel) result.tunnel = result.tunnel.map(mapTunnelUrl);

    if (
      result.status === "error" ||
      result.status === "local-processing" ||
      ((result.status === "tunnel" || result.status === "redirect") &&
        !process.env["YOUTUBE_SESSION_SERVER"])
    ) {
      return runYtDlpFallback(parsed.data, res, abortController.signal);
    }

    // Cobalt reports link-specific failures in its JSON body; keep those
    // application results readable instead of turning them into fetch errors.
    return res.status(200).json(result);
  } catch (err) {
    if (abortController.signal.aborted) return;
    logger.warn({ err }, "Cobalt download request failed");
    return runYtDlpFallback(parsed.data, res, abortController.signal);
  }
});

router.get("/cobalt/ytdlp/:id", (req, res) => {
  const id = req.params["id"];
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    res.status(404).end();
    return;
  }

  const download = getYtDlpDownload(id);
  if (!download) {
    res.status(404).end();
    return;
  }

  res.download(download.filePath, download.filename, (err) => {
    if (!err) return;
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      logger.info({ downloadId: id }, "Temporary yt-dlp file expired before download");
      res.status(404).end();
      return;
    }
    logger.warn({ err, downloadId: id }, "yt-dlp file could not be sent");
    if (!res.headersSent) res.status(500).end();
  });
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
