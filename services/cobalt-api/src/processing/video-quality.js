export function selectVideoFormatAtOrBelow(formats, qualityCeiling, getQuality) {
    return formats
        .map(format => ({ format, quality: getQuality(format) }))
        .filter(candidate => Number.isFinite(candidate.quality) && candidate.quality <= qualityCeiling)
        .sort((a, b) => b.quality - a.quality)[0]?.format;
}
