---
name: Video preview states
description: User expectation for the editor's empty, loading, and paused video preview.
---

The editor should show an upload placeholder before a clip is chosen and display the clip's first decoded frame while paused, before the user presses Play. Keep a visible loading placeholder until that frame has actually been painted; do not auto-play to reveal it.

**Why:** The user explicitly asked for both the pre-selection placeholder and the loaded first-frame preview, and said the preview should not be blank.

**How to apply:** When changing video-stage loading or rendering, preserve the placeholder before selection and reveal the canvas only after a successful first-frame draw.
