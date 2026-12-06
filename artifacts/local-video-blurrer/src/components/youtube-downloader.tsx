import { useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  AudioLines,
  Check,
  ExternalLink,
  LoaderCircle,
  Music2,
  Video,
} from "lucide-react";
import {
  useRequestCobaltDownload,
  type CobaltDownloadRequest,
  type CobaltDownloadResult,
} from "@workspace/api-client-react";
import { resolveApiUrl } from "../lib/api-base";
import { ToolHeader } from "./tool-header";
import "./youtube-downloader.css";

type YouTubeDownloaderProps = {
  onHome: () => void;
};

const qualityOptions: Array<{ value: NonNullable<CobaltDownloadRequest["videoQuality"]>; label: string }> = [
  { value: "2160", label: "Best available · request up to 4K" },
  { value: "1440", label: "Up to 1440p" },
  { value: "1080", label: "Up to 1080p" },
  { value: "720", label: "Up to 720p" },
  { value: "480", label: "Up to 480p" },
  { value: "360", label: "Up to 360p" },
  { value: "240", label: "Up to 240p" },
  { value: "144", label: "Up to 144p" },
];

const audioFormats: Array<{ value: NonNullable<CobaltDownloadRequest["audioFormat"]>; label: string }> = [
  { value: "mp3", label: "MP3" },
  { value: "opus", label: "Opus" },
  { value: "ogg", label: "OGG" },
  { value: "wav", label: "WAV" },
  { value: "best", label: "Best available" },
];

const audioBitrates: Array<{ value: NonNullable<CobaltDownloadRequest["audioBitrate"]>; label: string }> = [
  { value: "320", label: "320 kbps" },
  { value: "256", label: "256 kbps" },
  { value: "128", label: "128 kbps" },
  { value: "96", label: "96 kbps" },
  { value: "64", label: "64 kbps" },
];

function isYouTubeUrl(value: string): boolean {
  try {
    const hostname = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    return ["youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"].includes(hostname);
  } catch {
    return false;
  }
}

function resultMessage(result: CobaltDownloadResult): string {
  const code = result.error?.code ?? "";
  if (code.includes("session_required")) {
    return "Cobalt could not stream this video, and the backup downloader is not available.";
  }
  if (code.includes("yt_dlp.busy")) {
    return "The download service is busy. Wait a moment and try again.";
  }
  if (code.includes("yt_dlp.file_too_large")) {
    return "This file exceeds the server’s temporary download limit.";
  }
  if (code.includes("yt_dlp.timeout")) {
    return "The download took too long. Try a lower quality or a shorter video.";
  }
  if (code.includes("yt_dlp.unavailable")) {
    return "The backup downloader is unavailable right now.";
  }
  if (code.includes("yt_dlp.download_failed") || code.includes("yt_dlp.empty_file")) {
    return "Neither downloader could prepare this video. It may be restricted or unavailable.";
  }
  if (code.includes("link.invalid") || code.includes("link.missing")) {
    return "That link could not be recognized. Paste a public YouTube video URL and try again.";
  }
  if (code.includes("rate_exceeded")) {
    return "Too many requests were made in a short time. Wait a moment and try again.";
  }
  if (code.includes("unavailable") || code.includes("restricted") || code.includes("drm")) {
    return "This video may be unavailable or restricted. Try a public video you can download.";
  }
  return "The download service could not prepare this video. Check the link or choose a lower quality.";
}

function getDownloadLink(result: CobaltDownloadResult): string | null {
  if ((result.status === "tunnel" || result.status === "redirect") && result.url) {
    return resolveApiUrl(result.url);
  }
  return null;
}

export function YouTubeDownloader({ onHome }: YouTubeDownloaderProps) {
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<"video" | "audio">("video");
  const [quality, setQuality] = useState<NonNullable<CobaltDownloadRequest["videoQuality"]>>("2160");
  const [audioFormat, setAudioFormat] = useState<NonNullable<CobaltDownloadRequest["audioFormat"]>>("mp3");
  const [audioBitrate, setAudioBitrate] = useState<NonNullable<CobaltDownloadRequest["audioBitrate"]>>("128");
  const [validationError, setValidationError] = useState("");
  const [lastRequest, setLastRequest] = useState<CobaltDownloadRequest | null>(null);
  const downloadRequest = useRequestCobaltDownload();
  const result = downloadRequest.data;
  const downloadLink = result ? getDownloadLink(result) : null;

  const sendRequest = (request: CobaltDownloadRequest) => {
    setLastRequest(request);
    setValidationError("");
    downloadRequest.reset();
    downloadRequest.mutate({ data: request });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanUrl = url.trim();
    if (!isYouTubeUrl(cleanUrl)) {
      setValidationError("Enter a valid YouTube video link.");
      return;
    }

    const request: CobaltDownloadRequest = mode === "video"
      ? { url: cleanUrl, downloadMode: "auto", videoQuality: quality }
      : {
          url: cleanUrl,
          downloadMode: "audio",
          audioFormat,
          audioBitrate,
        };
    sendRequest(request);
  };

  return (
    <main className="downloader-page" data-testid="youtube-downloader">
      <ToolHeader
        onHome={onHome}
        status="Cobalt + yt-dlp"
        brandTestId="button-downloader-brand-home"
        homeTestId="button-downloader-home"
        statusTestId="status-cobalt-powered"
      />

      <section className="downloader-main">
        <div className="downloader-title-block">
          <span className="downloader-eyebrow">BRING IN YOUR SOURCE</span>
          <h1>4K YouTube<br /><em>Video Downloader</em></h1>
          <p>Choose a video quality or extract audio in the format you need.</p>
        </div>

        <div className="downloader-layout">
          <form className="download-card" onSubmit={handleSubmit}>
            <label className="download-label" htmlFor="youtube-url">YouTube link</label>
            <input
              id="youtube-url"
              className="download-url-input"
              type="url"
              value={url}
              onChange={(event) => { setUrl(event.target.value); setValidationError(""); }}
              placeholder="https://www.youtube.com/watch?v=..."
              autoComplete="url"
              required
              data-testid="input-youtube-url"
            />
            {validationError && <p className="download-error" role="alert" data-testid="error-youtube-url">{validationError}</p>}

            <div className="download-mode-row" role="group" aria-label="Download type">
              <button
                type="button"
                className={`download-mode-button${mode === "video" ? " is-selected" : ""}`}
                onClick={() => { setMode("video"); downloadRequest.reset(); }}
                aria-pressed={mode === "video"}
                data-testid="button-mode-video"
              >
                <Video size={16} aria-hidden="true" />
                Video
              </button>
              <button
                type="button"
                className={`download-mode-button${mode === "audio" ? " is-selected" : ""}`}
                onClick={() => { setMode("audio"); downloadRequest.reset(); }}
                aria-pressed={mode === "audio"}
                data-testid="button-mode-audio"
              >
                <AudioLines size={16} aria-hidden="true" />
                Audio only
              </button>
            </div>

            {mode === "video" ? (
              <label className="download-field" htmlFor="video-quality">
                <span>Maximum quality</span>
                <select
                  id="video-quality"
                  value={quality}
                  onChange={(event) => setQuality(event.target.value as typeof quality)}
                  data-testid="select-video-quality"
                >
                  {qualityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <small>Choose a maximum; the source must offer that quality. Temporary server staging is limited to 2 GB and clears after 30 minutes.</small>
              </label>
            ) : (
              <div className="audio-options">
                <label className="download-field" htmlFor="audio-format">
                  <span>Audio format</span>
                  <select
                    id="audio-format"
                    value={audioFormat}
                    onChange={(event) => setAudioFormat(event.target.value as typeof audioFormat)}
                    data-testid="select-audio-format"
                  >
                    {audioFormats.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
                <label className="download-field" htmlFor="audio-bitrate">
                  <span>Audio bitrate</span>
                  <select
                    id="audio-bitrate"
                    value={audioBitrate}
                    onChange={(event) => setAudioBitrate(event.target.value as typeof audioBitrate)}
                    data-testid="select-audio-bitrate"
                  >
                    {audioBitrates.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
              </div>
            )}

            <button type="submit" className="download-submit" disabled={downloadRequest.isPending} data-testid="button-fetch-youtube">
              {downloadRequest.isPending
                ? <><LoaderCircle size={16} className="download-spinner" aria-hidden="true" /> Preparing download…</>
                : <><ArrowDownToLine size={16} aria-hidden="true" /> Fetch download</>}
            </button>
            <p className="download-rights">
              Download only videos you own or have permission to use. Respect copyright and YouTube’s terms.
            </p>
          </form>

          <aside className="download-info-card">
            <div className="download-info-top">
              <span className="download-info-number">02</span>
              <span className="download-info-icon"><Music2 size={18} aria-hidden="true" /></span>
            </div>
            <h2>Ready for your next edit.</h2>
            <p>Cobalt is tried first. If its stream is unavailable, yt-dlp prepares the file on the API server, then your browser downloads it. Staged files are limited to 2 GB and clear after 30 minutes. The blur editor still processes clips locally.</p>
            <div className="download-info-rule" />
            <div className="download-info-facts">
              <div><span>DOWNLOADS</span><strong>Cobalt + yt-dlp</strong></div>
              <div><span>AUDIO</span><strong>5 formats</strong></div>
              <div><span>QUALITY</span><strong>144p–2160p request</strong></div>
            </div>
          </aside>
        </div>

        {downloadRequest.isError && (
          <div className="download-result is-error" role="alert" data-testid="error-cobalt-service">
            <div><strong>Couldn’t reach the downloader.</strong><p>Check that the API service is running, then try again.</p></div>
          </div>
        )}

        {result && result.status === "error" && (
          <div className="download-result is-error" role="alert" data-testid="error-cobalt-result">
            <div><strong>Download not available</strong><p>{resultMessage(result)}</p></div>
          </div>
        )}

        {result && result.status === "local-processing" && (
          <div className="download-result is-error" role="status" data-testid="status-cobalt-processing">
            <div><strong>This link needs another processing mode.</strong><p>Try a regular public YouTube video instead.</p></div>
          </div>
        )}

        {result && downloadLink && (
          <div className="download-result is-ready" role="status" data-testid="result-cobalt-download">
            <span className="download-result-mark"><Check size={16} aria-hidden="true" /></span>
            <div className="download-result-copy">
              <strong>Download ready</strong>
              <p title={result.filename}>{result.filename ?? "Your file is ready."}</p>
            </div>
            {result.status === "redirect" ? (
              <a className="download-result-action" href={downloadLink} target="_blank" rel="noreferrer" data-testid="link-cobalt-download">
                Open download <ExternalLink size={14} aria-hidden="true" />
              </a>
            ) : (
              <a className="download-result-action" href={downloadLink} download={result.filename ?? undefined} data-testid="link-cobalt-download">
                Download file <ArrowDownToLine size={14} aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {result && result.status === "picker" && result.picker && (
          <section className="download-picker" aria-label="Choose a video" data-testid="picker-cobalt-items">
            <h2>Choose a video</h2>
            <div>
              {result.picker.map((item, index) => (
                <button
                  key={`${item.url ?? "item"}-${index}`}
                  type="button"
                  disabled={!item.url || !lastRequest || downloadRequest.isPending}
                  onClick={() => item.url && lastRequest && sendRequest({ ...lastRequest, url: item.url })}
                  data-testid={`button-cobalt-picker-${index}`}
                >
                  {item.thumb ? <img src={item.thumb} alt="" /> : <Video size={17} aria-hidden="true" />}
                  <span>{item.filename ?? item.type ?? `Video ${index + 1}`}</span>
                  <ArrowDownToLine size={14} aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}
      </section>
    </main>
  );
}

export default YouTubeDownloader;
