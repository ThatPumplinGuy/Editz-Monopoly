import app from "./app";
import { logger } from "./lib/logger";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const rawCobaltPort = process.env["COBALT_API_PORT"] ?? "9010";
const cobaltPort = Number(rawCobaltPort);
if (!Number.isInteger(cobaltPort) || cobaltPort <= 0) {
  throw new Error(`Invalid COBALT_API_PORT value: "${rawCobaltPort}"`);
}

const cobaltEntry = fileURLToPath(
  new URL("../../../services/cobalt-api/src/cobalt.js", import.meta.url),
);
const cobaltDirectory = fileURLToPath(
  new URL("../../../services/cobalt-api/", import.meta.url),
);

const sessionPort = Number(process.env["YOUTUBE_SESSION_PORT"] ?? "9020");
if (!Number.isInteger(sessionPort) || sessionPort <= 0) {
  throw new Error(`Invalid YOUTUBE_SESSION_PORT value: "${process.env["YOUTUBE_SESSION_PORT"]}"`);
}

const configuredSessionServer = process.env["YOUTUBE_SESSION_SERVER"];
const sessionServerUrl = configuredSessionServer ?? `http://127.0.0.1:${sessionPort}`;
process.env["YOUTUBE_SESSION_SERVER"] = sessionServerUrl;

let xvfbProcess: ReturnType<typeof spawn> | undefined;
let sessionHelperProcess: ReturnType<typeof spawn> | undefined;

if (!configuredSessionServer) {
  const sessionDirectory = fileURLToPath(
    new URL("../../../services/yt-session-generator/", import.meta.url),
  );
  const sessionEntry = fileURLToPath(
    new URL("../../../services/yt-session-generator/potoken-generator.py", import.meta.url),
  );
  const chromePath = process.env["YOUTUBE_SESSION_CHROME_PATH"] ?? "/repl/tools/bin/chromium";

  xvfbProcess = spawn("Xvfb", [":99", "-ac", "-screen", "0", "1280x720x16", "-nolisten", "tcp"], {
    stdio: "ignore",
  });
  xvfbProcess.on("error", (err) => {
    logger.error({ err }, "Could not start the display service for YouTube sessions");
  });
  await new Promise<void>((resolve) => setTimeout(resolve, 600));

  sessionHelperProcess = spawn(
    process.env["PYTHON_EXECUTABLE"] ?? "python3",
    [sessionEntry, "--bind", "127.0.0.1", "--port", String(sessionPort), "--chrome-path", chromePath],
    {
      cwd: sessionDirectory,
      env: {
        ...process.env,
        DISPLAY: ":99",
        PYTHONUNBUFFERED: "1",
      },
      stdio: "inherit",
    },
  );
  sessionHelperProcess.on("error", (err) => {
    logger.error({ err }, "Could not start the YouTube session helper");
  });
}

const cobaltProcess = spawn(process.execPath, [cobaltEntry], {
  cwd: cobaltDirectory,
  env: {
    ...process.env,
    YOUTUBE_SESSION_SERVER: sessionServerUrl,
    API_URL: `http://127.0.0.1:${cobaltPort}/`,
    API_PORT: String(cobaltPort),
    API_LISTEN_ADDRESS: "127.0.0.1",
    API_INSTANCE_COUNT: "1",
    FFMPEG_PATH: process.env["COBALT_FFMPEG_PATH"] ?? "ffmpeg",
  },
  stdio: "inherit",
});

cobaltProcess.on("error", (err) => {
  logger.error({ err }, "Could not start the Cobalt API process");
});
cobaltProcess.on("exit", (code, signal) => {
  if (code !== 0 && code !== null) {
    logger.error({ code, signal }, "Cobalt API process exited");
  }
});

const server = app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});

const shutdown = () => {
  cobaltProcess.kill("SIGTERM");
  sessionHelperProcess?.kill("SIGTERM");
  xvfbProcess?.kill("SIGTERM");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
