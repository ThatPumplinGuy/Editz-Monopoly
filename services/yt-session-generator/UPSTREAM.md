# Upstream source and local changes

This service is based on
[`imputnet/yt-session-generator`](https://github.com/imputnet/yt-session-generator),
revision `8cf81999d924e44da95dd6af996c9ac8598f8c9c`, licensed under AGPL-3.0.
The upstream license is included in `LICENSE`.

Local integration changes:

- Added `/get_pot` as an alias for the upstream `/token` endpoint because
  Cobalt 11.7.1 requests tokens from `/get_pot`.
- Replaced token-value logging with a generic refresh message so session tokens
  are not written to application logs.
- Removed the unused `undetected-chromedriver` dependency; the service uses
  `nodriver` to control Chromium.

The API server starts this service on loopback beside Cobalt. It does not bind
the token endpoint to a public interface.
