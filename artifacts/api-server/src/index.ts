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

const cobaltProcess = spawn(process.execPath, [cobaltEntry], {
  cwd: cobaltDirectory,
  env: {
    ...process.env,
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
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
