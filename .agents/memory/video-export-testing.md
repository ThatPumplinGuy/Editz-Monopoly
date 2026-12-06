---
name: Headless video export QA
description: A limitation observed while validating MediaRecorder exports for the local video editor.
---

Headless Chromium produced WebM exports that decoded and included video/audio tracks, but FFmpeg reported non-monotonic video timestamps and the audio stream started about 1.9 seconds after video. This may be specific to headless capture and has not been verified in a regular desktop browser.

**Why:** Headless QA is useful for exercising editor interactions, but the generated capture timing was not reliable enough to certify audio synchronization.

**How to apply:** Do not claim export audio is synchronized based only on headless Chromium tests. Verify the export in a regular desktop browser before treating audio timing as confirmed.
