import assert from "node:assert/strict";
import test from "node:test";

import { selectVideoFormatAtOrBelow } from "../src/processing/video-quality.js";

test("selects the requested quality when it is available", () => {
    const formats = [{ height: 1080 }, { height: 2160 }, { height: 4320 }];
    const selected = selectVideoFormatAtOrBelow(formats, 2160, format => format.height);

    assert.equal(selected?.height, 2160);
});

test("falls back to the highest quality below the ceiling", () => {
    const formats = [{ height: 720 }, { height: 1440 }, { height: 4320 }];
    const selected = selectVideoFormatAtOrBelow(formats, 2160, format => format.height);

    assert.equal(selected?.height, 1440);
});

test("returns no format rather than exceeding the ceiling", () => {
    const formats = [{ height: 4320 }];
    const selected = selectVideoFormatAtOrBelow(formats, 2160, format => format.height);

    assert.equal(selected, undefined);
});
