import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { CobaltDownloadRequest } from "@workspace/api-zod";
import { logger } from "./logger";

const MAX_ACTIVE_DOWNLOADS = 2;
const MAX_DOWNLOAD_BYTES = 2 * 1024 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 20 * 60 * 1000;
const DOWNLOAD_TTL_MS = 30 * 60 * 1000;
const OUTPUT_TEMPLATE = "%(title).120B [%(id)s].%(ext)s";

type DownloadJob = {
  directory: string;
  filePath: string;
  filename: string;
  expiresAt: number;
  size: number;
};

export class YtDlpDownloadError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "YtDlpDownloadError";
  }
}

const downloadJobs = new Map<string, DownloadJob>();
let activeDownloads = 0;

function buildArguments(request: CobaltDownloadRequest, directory: string): string[] {
  const args = [
    "--no-warnings",
    "--no-playlist",
    "--no-progress",
    "--no-write-info-json",
    "--no-write-thumbnail",
    "--js-runtimes",
    "node",
    "--max-filesize",
    "2G",
    "--output",
    join(directory, OUTPUT_TEMPLATE),
  ];

  if (request.downloadMode === "audio") {
    args.push("--format", "bestaudio");
    const format = request.audioFormat ?? "best";
    if (format !== "best") {
      const ytDlpFormat = format === "ogg" ? "vorbis" : format;
      args.push(
        "--extract-audio",
        "--audio-format",
        ytDlpFormat,
        "--audio-quality",
        `${request.audioBitrate ?? "128"}K`,
      );
    }
  } else {
    const height = request.videoQuality ?? "2160";
    args.push(
      "--format",
      `bestvideo[height<=${height}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${height}][ext=mp4]/bestvideo[height<=${height}]+bestaudio/best[height<=${height}]`,
      "--merge-output-format",
      "mp4",
      "--remux-video",
      "mp4",
    );
  }

  args.push(request.url);
  return args;
}

function runYtDlp(args: string[], signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.env["YTDLP_PYTHON_EXECUTABLE"] ?? "python3",
      ["-m", "yt_dlp", ...args],
      { stdio: "ignore" },
    );
    let timedOut = false;
    let settled = false;
    let timeout: NodeJS.Timeout | undefined;

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };

    const abort = () => {
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5_000).unref();
    };

    child.once("error", (error: NodeJS.ErrnoException) => {
      finish(
        error.code === "ENOENT"
          ? new YtDlpDownloadError("yt_dlp.unavailable", "The yt-dlp runtime is unavailable.")
          : error,
      );
    });
    child.once("close", (code, processSignal) => {
      if (signal?.aborted) {
        finish(new YtDlpDownloadError("yt_dlp.cancelled", "The download request was cancelled."));
      } else if (timedOut) {
        finish(new YtDlpDownloadError("yt_dlp.timeout", "The download exceeded its time limit."));
      } else if (code !== 0) {
        finish(
          new YtDlpDownloadError(
            "yt_dlp.download_failed",
            `yt-dlp exited with ${code === null ? processSignal ?? "no status" : `code ${code}`}.`,
          ),
        );
      } else {
        finish();
      }
    });

    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) {
      abort();
      finish(new YtDlpDownloadError("yt_dlp.cancelled", "The download request was cancelled."));
      return;
    }

    timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5_000).unref();
    }, DOWNLOAD_TIMEOUT_MS);
    timeout.unref();
  });
}

export async function prepareYtDlpDownload(
  request: CobaltDownloadRequest,
  signal?: AbortSignal,
): Promise<{ id: string; filename: string; size: number }> {
  if (activeDownloads >= MAX_ACTIVE_DOWNLOADS) {
    throw new YtDlpDownloadError("yt_dlp.busy", "The download service is busy.");
  }

  activeDownloads += 1;
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), "editz-monopoly-ytdlp-"));
    await runYtDlp(buildArguments(request, directory), signal);

    const files = await readdir(directory, { withFileTypes: true });
    const output = files.find(
      (file) =>
        file.isFile() &&
        !file.name.endsWith(".part") &&
        !file.name.endsWith(".ytdl") &&
        /\.(mp4|mp3|ogg|opus|wav|m4a|webm)$/i.test(file.name),
    );

    if (!output) {
      throw new YtDlpDownloadError("yt_dlp.download_failed", "yt-dlp did not produce a media file.");
    }

    const filePath = join(directory, output.name);
    const fileInfo = await stat(filePath);
    if (fileInfo.size === 0) {
      throw new YtDlpDownloadError("yt_dlp.empty_file", "yt-dlp produced an empty media file.");
    }
    if (fileInfo.size > MAX_DOWNLOAD_BYTES) {
      throw new YtDlpDownloadError("yt_dlp.file_too_large", "The media file exceeds the server's temporary size limit.");
    }

    const id = randomUUID();
    const filename = basename(output.name);
    downloadJobs.set(id, {
      directory,
      filePath,
      filename,
      expiresAt: Date.now() + DOWNLOAD_TTL_MS,
      size: fileInfo.size,
    });
    return { id, filename, size: fileInfo.size };
  } catch (error) {
    if (directory) await rm(directory, { recursive: true, force: true });
    throw error;
  } finally {
    activeDownloads -= 1;
  }
}

export function getYtDlpDownload(id: string): DownloadJob | undefined {
  const job = downloadJobs.get(id);
  if (!job) return undefined;
  if (job.expiresAt <= Date.now()) {
    void removeYtDlpDownload(id).catch((err) => {
      logger.warn({ err, downloadId: id }, "Temporary yt-dlp file cleanup failed");
    });
    return undefined;
  }
  return job;
}

export async function removeYtDlpDownload(id: string): Promise<void> {
  const job = downloadJobs.get(id);
  if (!job) return;
  await rm(job.directory, { recursive: true, force: true });
  downloadJobs.delete(id);
}

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, job] of downloadJobs) {
    if (job.expiresAt <= now) {
      void removeYtDlpDownload(id).catch((err) => {
        logger.warn({ err, downloadId: id }, "Temporary yt-dlp file cleanup failed");
      });
    }
  }
}, 60_000);
cleanupTimer.unref();
