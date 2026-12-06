# Cobalt API source

This service is based on Cobalt API **11.7.1**, from
[imputnet/cobalt](https://github.com/imputnet/cobalt). The source and its
upstream license are included in this directory under **AGPL-3.0**.

The service uses the upstream API behind the existing API server. Its FFmpeg
launcher accepts `FFMPEG_PATH` so the local Replit runtime can use its installed
`ffmpeg` executable; when unset, it keeps Cobalt's `ffmpeg-static` default.
`@imput/version-info` is vendored from the same Cobalt source archive.
YouTube quality selection also falls back to the highest available resolution
at or below the requested ceiling, so a 4K request cannot silently select 8K.

Do not publish a modified Cobalt service without making the corresponding
source available under the AGPL-3.0 terms.
