import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  Aperture,
  ArrowDownToLine,
  CircleHelp,
  Film,
  FileVideo2,
  Pause,
  Play,
  Plus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ToolHome } from './components/tool-home';
import { YouTubeDownloader } from './components/youtube-downloader';
import { ToolHeader } from './components/tool-header';

type BlurRegion = {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  strength: number;
  radius: number;
  start: number;
  end: number;
};
type PointerOp = { kind: 'draw' | 'move' | 'resize'; id?: number; startX: number; startY: number; original?: BlurRegion };
type TimeDrag = { regionId: number; wholeFrame: boolean; edge: 'start' | 'end'; left: number; width: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const formatTimecode = (time: number) => {
  if (!Number.isFinite(time)) return '00:00.000';
  const totalMilliseconds = Math.max(0, Math.round(time * 1000));
  const totalSeconds = Math.floor(totalMilliseconds / 1000);
  const mins = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const secs = (totalSeconds % 60).toString().padStart(2, '0');
  const milliseconds = (totalMilliseconds % 1000).toString().padStart(3, '0');
  return `${mins}:${secs}.${milliseconds}`;
};
const roundMilliseconds = (time: number) => Math.round(time * 1000) / 1000;
const createId = () => Date.now() + Math.floor(Math.random() * 10000);

function BlurEditor({ onHome, active }: { onHome: () => void; active: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const timingTrackRef = useRef<HTMLDivElement>(null);
  const operationRef = useRef<PointerOp | null>(null);
  const timeOperationRef = useRef<TimeDrag | null>(null);
  const currentTimeRef = useRef(0);
  const framePaintedRef = useRef(false);
  const nextId = useRef(1);
  const [videoUrl, setVideoUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState('');
  const [videoReady, setVideoReady] = useState(false);
  const [frameRendered, setFrameRendered] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [regions, setRegions] = useState<BlurRegion[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [wholeFrame, setWholeFrame] = useState(false);
  const [wholeFrameRange, setWholeFrameRange] = useState({ start: 0, end: 0 });
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [toast, setToast] = useState('');
  const [draggingFile, setDraggingFile] = useState(false);
  const [fitRect, setFitRect] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedRegion = useMemo(() => regions.find((region) => region.id === selectedId) ?? null, [regions, selectedId]);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2800);
  }, []);

  const updateFitRect = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video || !video.videoWidth || !video.videoHeight) return;
    const bounds = canvas.getBoundingClientRect();
    const scale = Math.min(bounds.width / video.videoWidth, bounds.height / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    setFitRect({ left: (bounds.width - width) / 2, top: (bounds.height - height) / 2, width, height });
  }, []);

  const loadFile = useCallback((file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      notify('Choose a video file to start editing.');
      return;
    }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setFileName(file.name);
    setFileSize(file.size < 1024 * 1024 ? `${(file.size / 1024).toFixed(0)} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`);
    setVideoReady(false);
    setFrameRendered(false);
    framePaintedRef.current = false;
    setDuration(0);
    setCurrentTime(0);
    currentTimeRef.current = 0;
    setPlaying(false);
    setRegions([]);
    setSelectedId(null);
    setWholeFrame(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [notify, videoUrl]);

  useEffect(() => () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, [videoUrl]);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!active || !video || !canvas || !videoReady) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    let frame = 0;
    const render = () => {
      if (!video.videoWidth || !video.videoHeight) {
        frame = requestAnimationFrame(render);
        return;
      }
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        frame = requestAnimationFrame(render);
        return;
      }
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (!framePaintedRef.current) {
        framePaintedRef.current = true;
        setFrameRendered(true);
      }
      if (wholeFrame && currentTimeRef.current >= wholeFrameRange.start && currentTimeRef.current <= wholeFrameRange.end) {
        context.save();
        context.filter = 'blur(18px)';
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        context.restore();
      } else if (!wholeFrame) {
        regions.forEach((region) => {
          if (currentTimeRef.current < region.start || currentTimeRef.current > region.end) return;
          const x = region.x / 100 * canvas.width;
          const y = region.y / 100 * canvas.height;
          const w = region.w / 100 * canvas.width;
          const h = region.h / 100 * canvas.height;
          context.save();
          context.beginPath();
          context.rect(x, y, w, h);
          context.clip();
          context.filter = `blur(${region.radius}px)`;
          context.globalAlpha = region.strength / 100;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          context.restore();
        });
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [active, videoReady, regions, wholeFrame, wholeFrameRange]);

  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(updateFitRect);
    window.addEventListener('resize', updateFitRect);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateFitRect);
    };
  }, [active, updateFitRect, videoReady]);

  useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => {
      const video = videoRef.current;
      if (video && Number.isFinite(video.currentTime)) {
        currentTimeRef.current = video.currentTime;
        setCurrentTime(video.currentTime);
      }
    }, 100);
    return () => clearInterval(interval);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.code !== 'Space' || target?.matches('input, button, textarea, select')) return;
      event.preventDefault();
      const video = videoRef.current;
      if (!video || !videoReady) return;
      if (video.paused) void video.play().then(() => setPlaying(true)).catch(() => notify('Playback could not start.'));
      else { video.pause(); setPlaying(false); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, videoReady, notify]);

  useEffect(() => {
    const move = (event: globalThis.PointerEvent) => {
      const op = operationRef.current;
      const layer = layerRef.current;
      if (!op || !layer) return;
      const bounds = layer.getBoundingClientRect();
      const px = (event.clientX - bounds.left) / fitRect.width * 100;
      const py = (event.clientY - bounds.top) / fitRect.height * 100;
      const dx = (event.clientX - op.startX) / fitRect.width * 100;
      const dy = (event.clientY - op.startY) / fitRect.height * 100;
      if (op.kind === 'draw') {
        const x = clamp(Math.min(op.startX, px), 0, 100);
        const y = clamp(Math.min(op.startY, py), 0, 100);
        const w = clamp(Math.abs(px - op.startX), 0, 100 - x);
        const h = clamp(Math.abs(py - op.startY), 0, 100 - y);
        const id = op.id!;
        setRegions((current) => current.map((region) => region.id === id ? { ...region, x, y, w, h } : region));
      } else if (op.original) {
        const base = op.original;
        if (op.kind === 'move') {
          setRegions((current) => current.map((region) => region.id === base.id ? {
            ...region, x: clamp(base.x + dx, 0, 100 - base.w), y: clamp(base.y + dy, 0, 100 - base.h),
          } : region));
        } else {
          setRegions((current) => current.map((region) => region.id === base.id ? {
            ...region, w: clamp(base.w + dx, 3, 100 - base.x), h: clamp(base.h + dy, 3, 100 - base.y),
          } : region));
        }
      }
    };
    const up = () => { operationRef.current = null; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [fitRect]);

  useEffect(() => {
    const move = (event: globalThis.PointerEvent) => {
      const operation = timeOperationRef.current;
      if (!operation || !duration) return;
      const position = clamp((event.clientX - operation.left) / operation.width, 0, 1);
      const nextTime = Math.min(duration, roundMilliseconds(position * duration));
      if (operation.wholeFrame) {
        setWholeFrameRange((range) => operation.edge === 'start'
          ? { ...range, start: Math.min(nextTime, Math.max(0, range.end - 0.001)) }
          : { ...range, end: Math.max(nextTime, Math.min(duration, range.start + 0.001)) });
      } else {
        setRegions((current) => current.map((region) => {
          if (region.id !== operation.regionId) return region;
          if (operation.edge === 'start') {
            return { ...region, start: Math.min(nextTime, Math.max(0, region.end - 0.001)) };
          }
          return { ...region, end: Math.max(nextTime, Math.min(duration, region.start + 0.001)) };
        }));
      }
    };
    const up = () => { timeOperationRef.current = null; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [duration]);

  const onVideoMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    const videoDuration = Number.isFinite(video.duration) ? video.duration : 0;
    setDuration(videoDuration);
    setWholeFrameRange({ start: 0, end: videoDuration });
    updateFitRect();
  };

  const onVideoFrameReady = () => {
    const video = videoRef.current;
    if (!video) return;
    currentTimeRef.current = video.currentTime;
    setCurrentTime(video.currentTime);
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (canvas && context && video.videoWidth && video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      framePaintedRef.current = true;
      setFrameRendered(true);
    }
    setVideoReady(true);
    updateFitRect();
  };

  const addRegion = () => {
    if (!videoReady) return;
    const id = nextId.current++;
    setRegions((items) => [...items, {
      id, x: 35, y: 32, w: 22, h: 18, strength: 100, radius: 16,
      start: Math.min(roundMilliseconds(currentTimeRef.current), Math.max(0, duration - 0.001)), end: duration,
    }]);
    setSelectedId(id);
    setWholeFrame(false);
  };

  const beginDraw = (event: PointerEvent<HTMLDivElement>) => {
    if (!videoReady || wholeFrame || event.target !== event.currentTarget || !fitRect.width) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const startX = clamp((event.clientX - bounds.left) / fitRect.width * 100, 0, 100);
    const startY = clamp((event.clientY - bounds.top) / fitRect.height * 100, 0, 100);
    const id = nextId.current++;
    setRegions((items) => [...items, {
      id, x: startX, y: startY, w: 0, h: 0, strength: 100, radius: 16,
      start: Math.min(roundMilliseconds(currentTimeRef.current), Math.max(0, duration - 0.001)), end: duration,
    }]);
    setSelectedId(id);
    operationRef.current = { kind: 'draw', id, startX, startY };
  };

  const beginRegionDrag = (event: PointerEvent<HTMLElement>, region: BlurRegion, kind: 'move' | 'resize') => {
    event.stopPropagation();
    event.preventDefault();
    setSelectedId(region.id);
    operationRef.current = { kind, id: region.id, startX: event.clientX, startY: event.clientY, original: { ...region } };
  };

  const updateSelected = (key: 'strength' | 'radius', value: number) => {
    if (!selectedRegion) return;
    setRegions((items) => items.map((region) => region.id === selectedRegion.id ? { ...region, [key]: value } : region));
  };

  const beginTimeDrag = (event: PointerEvent<HTMLSpanElement>, edge: 'start' | 'end') => {
    event.preventDefault();
    event.stopPropagation();
    if ((!selectedRegion && !wholeFrame) || !timingTrackRef.current || !duration) return;
    const bounds = timingTrackRef.current.getBoundingClientRect();
    timeOperationRef.current = { regionId: selectedRegion?.id ?? -1, wholeFrame, edge, left: bounds.left, width: bounds.width };
  };

  const seekFromTimingTrack = (event: PointerEvent<HTMLDivElement>) => {
    if (!duration || !timingTrackRef.current || !videoRef.current) return;
    const bounds = timingTrackRef.current.getBoundingClientRect();
    const position = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const nextTime = Math.min(duration, roundMilliseconds(position * duration));
    videoRef.current.currentTime = nextTime;
    currentTimeRef.current = nextTime;
    setCurrentTime(nextTime);
  };

  const updateRegionTime = (edge: 'start' | 'end', value: string) => {
    const parsed = Number(value);
    const nextTime = Math.min(duration, roundMilliseconds(clamp(Number.isFinite(parsed) ? parsed : 0, 0, duration)));
    if (wholeFrame) {
      setWholeFrameRange((range) => edge === 'start'
        ? { ...range, start: Math.min(nextTime, Math.max(0, range.end - 0.001)) }
        : { ...range, end: Math.max(nextTime, Math.min(duration, range.start + 0.001)) });
      return;
    }
    if (!selectedRegion) return;
    setRegions((current) => current.map((region) => {
      if (region.id !== selectedRegion.id) return region;
      if (edge === 'start') {
        return { ...region, start: Math.min(nextTime, Math.max(0, region.end - 0.001)) };
      }
      return { ...region, end: Math.max(nextTime, Math.min(duration, region.start + 0.001)) };
    }));
  };

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video || !videoReady) return;
    if (video.paused) {
      try { await video.play(); setPlaying(true); } catch { notify('Playback could not start. Try pressing play again.'); }
    } else {
      video.pause();
      setPlaying(false);
    }
  };

  const goHomeFromEditor = () => {
    videoRef.current?.pause();
    setPlaying(false);
    onHome();
  };

  const onExport = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !videoReady || isExporting) return;
    if (!('MediaRecorder' in window) || !canvas.captureStream) {
      notify('Video export is not supported in this browser. Try a recent desktop browser.');
      return;
    }
    const mediaTypes = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mimeType = mediaTypes.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      notify('This browser cannot create a supported video export.');
      return;
    }
    const isMp4 = mimeType.startsWith('video/mp4');
    const previousTime = video.currentTime;
    const wasPlaying = !video.paused;
    const previousMuted = video.muted;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    const chunks: BlobPart[] = [];
    try {
      video.pause();
      await new Promise<void>((resolve) => {
        const finishWhenReady = () => {
          if (video.currentTime > 0.001 || video.seeking || video.readyState < 2) return;
          cleanup();
          resolve();
        };
        const cleanup = () => {
          video.removeEventListener('seeked', finishWhenReady);
          video.removeEventListener('loadeddata', finishWhenReady);
          video.removeEventListener('canplay', finishWhenReady);
        };
        video.addEventListener('seeked', finishWhenReady);
        video.addEventListener('loadeddata', finishWhenReady);
        video.addEventListener('canplay', finishWhenReady);
        if (video.currentTime > 0.001 || video.seeking) video.currentTime = 0;
        finishWhenReady();
      });
      const canvasStream = canvas.captureStream(30);
      const capture = (video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream });
      const sourceStream = capture.captureStream?.() ?? capture.mozCaptureStream?.();
      const tracks = [...canvasStream.getVideoTracks(), ...(sourceStream?.getAudioTracks() ?? [])];
      stream = new MediaStream(tracks);
      recorder = new MediaRecorder(stream, { mimeType });
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      const completed = new Promise<void>((resolve, reject) => {
        recorder!.onstop = () => resolve();
        recorder!.onerror = () => reject(new Error('Recording interrupted'));
      });
      setIsExporting(true);
      setExportProgress(0);
      recorder.start(250);
      video.muted = true;
      await video.play();
      setPlaying(true);
      const updateProgress = () => {
        if (video.duration) setExportProgress(Math.min(100, video.currentTime / video.duration * 100));
        if (!video.ended && recorder?.state === 'recording') requestAnimationFrame(updateProgress);
      };
      requestAnimationFrame(updateProgress);
      await new Promise<void>((resolve) => {
        video.addEventListener('ended', () => resolve(), { once: true });
      });
      recorder.stop();
      await completed;
      const blob = new Blob(chunks, { type: mimeType });
      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = `${fileName.replace(/\.[^.]+$/, '') || 'blurred-video'}-blurred.${isMp4 ? 'mp4' : 'webm'}`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 3000);
      notify(isMp4
        ? 'MP4 export ready. Your processed video was saved locally.'
        : 'MP4 is not supported here, so the video was exported as WebM.');
    } catch {
      if (recorder?.state === 'recording') recorder.stop();
      notify('Export was interrupted. Check this browser’s recording support and try again.');
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      video.pause();
      video.muted = previousMuted;
      try { video.currentTime = previousTime; } catch { /* source may have changed */ }
      setPlaying(false);
      if (wasPlaying) {
        try { await video.play(); setPlaying(true); } catch { /* leave paused if playback was blocked */ }
      }
      setIsExporting(false);
      setExportProgress(0);
    }
  };

  const selectedTiming = wholeFrame ? wholeFrameRange : selectedRegion;
  const timingLeft = duration && selectedTiming ? selectedTiming.start / duration * 100 : 0;
  const timingWidth = duration && selectedTiming
    ? Math.min(Math.max((selectedTiming.end - selectedTiming.start) / duration * 100, 0.25), Math.max(0, 100 - timingLeft))
    : 0;
  const timingPlayhead = duration ? currentTime / duration * 100 : 0;
  const canExport = videoReady && !isExporting;

  return (
    <div className="app-shell" onDragOver={(event) => { event.preventDefault(); setDraggingFile(true); }}>
      <ToolHeader
        onHome={goHomeFromEditor}
        status="Processed locally"
        brandTestId="button-editor-brand-home"
        homeTestId="button-editor-home"
        statusTestId="status-local"
      />

      <main className="workspace">
        <div className="intro-row">
          <div>
            <div className="eyebrow">LOCAL EDITOR / 01</div>
            <h1 className="page-title">Blur what matters.<br />Keep the rest.</h1>
            <p className="intro-copy">Precise blur controls, processed locally in your browser.</p>
          </div>
          <button className="new-video" onClick={() => fileInputRef.current?.click()} data-testid="button-choose-video">
            <Plus size={15} /> {videoReady ? 'Choose another video' : 'Choose a video'}
          </button>
        </div>

        <div className="editor-grid">
          <section className="stage-card" aria-label="Video preview">
            <div className="stage-head">
              <div className="stage-title">{frameRendered ? 'Preview canvas' : videoUrl ? 'Preparing preview' : 'Workspace preview'}</div>
              <div className="stage-meta">{frameRendered ? 'Live preview' : videoUrl ? 'Loading first frame' : 'Waiting for a clip'}</div>
            </div>
            <div
              className="video-stage"
              onDrop={(event) => { event.preventDefault(); setDraggingFile(false); loadFile(event.dataTransfer.files[0]); }}
              onDragEnter={() => setDraggingFile(true)}
              onDragLeave={(event) => { if (event.currentTarget === event.target) setDraggingFile(false); }}
              data-testid="video-preview"
            >
              <video
                ref={videoRef}
                src={videoUrl || undefined}
                muted={muted}
                preload="auto"
                playsInline
                onLoadedMetadata={onVideoMetadata}
                onLoadedData={onVideoFrameReady}
                onEnded={() => setPlaying(false)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                style={{ display: 'none' }}
              />
              <canvas ref={canvasRef} className="video-canvas" style={{ visibility: frameRendered ? 'visible' : 'hidden' }} />
              {!frameRendered && (
                <div className="empty-stage" style={{ outline: draggingFile ? '2px dashed #63c5ad' : undefined, outlineOffset: '-16px' }}>
                  <div className="empty-content">
                    <div className="upload-icon"><FileVideo2 size={28} strokeWidth={1.4} /></div>
                    <h2 className="empty-title">{draggingFile ? 'Drop your clip here' : videoUrl ? 'Preparing your preview.' : 'Start with a local video.'}</h2>
                    <p className="empty-desc">{draggingFile ? 'Release to load it into the editor.' : videoUrl ? 'Loading the opening frame so it appears before playback.' : 'Choose a video from your device to process it locally in your browser.'}</p>
                    {!videoUrl && <button className="select-video" onClick={() => fileInputRef.current?.click()} data-testid="button-select-video">Select local video</button>}
                    <div className="drop-note">{videoUrl ? 'LOADING FIRST FRAME' : 'MP4 · MOV · WEBM · Drag a file here'}</div>
                  </div>
                </div>
              )}
              {frameRendered && (
                <div
                  ref={layerRef}
                  className="region-layer"
                  style={{ left: fitRect.left, top: fitRect.top, width: fitRect.width, height: fitRect.height, cursor: wholeFrame ? 'default' : 'crosshair' }}
                  onPointerDown={beginDraw}
                >
                  {!wholeFrame && regions.map((region, index) => (
                    <div
                      key={region.id}
                      className={`region-box${selectedId === region.id ? ' selected' : ''}${currentTime < region.start || currentTime > region.end ? ' inactive' : ''}`}
                      style={{ left: `${region.x}%`, top: `${region.y}%`, width: `${region.w}%`, height: `${region.h}%` }}
                      onPointerDown={(event) => beginRegionDrag(event, region, 'move')}
                      data-testid={`region-box-${region.id}`}
                    >
                      <span className="region-tag">AREA {String(index + 1).padStart(2, '0')}</span>
                      {selectedId === region.id && <span className="resize-handle" onPointerDown={(event) => beginRegionDrag(event, region, 'resize')} />}
                    </div>
                  ))}
                  {wholeFrame && <div style={{ position: 'absolute', inset: 0, border: '1px solid #00f58a', background: '#00f58a14', pointerEvents: 'none' }} />}
                </div>
              )}
              {!videoUrl && <span className="stage-empty-overlay">LOCAL FILE / BROWSER PROCESSING</span>}
            </div>
            {videoReady && (
              <div className="file-strip">
                <Film size={13} color="#168674" />
                <span className="file-strip-name" title={fileName}>{fileName}</span>
                <span className="file-strip-info">{fileSize}</span>
                <span className="file-strip-info">{videoRef.current?.videoWidth || '—'} × {videoRef.current?.videoHeight || '—'}</span>
              </div>
            )}
            <div className="timing-editor" data-testid="blur-timing-editor">
                <div className="timing-heading">
                  <div className="timing-heading-main">
                    <button className="icon-button play-button timing-play" onClick={togglePlayback} disabled={!videoReady} aria-label={playing ? 'Pause video' : 'Play video'} data-testid="button-play">
                      {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
                    </button>
                    <div className="timing-heading-copy">
                      <div className="timing-title">Timeline</div>
                      <div className="timing-subtitle">{videoReady ? 'Click to seek · adjust blur length' : 'Choose a video to set blur timing'}</div>
                    </div>
                    <span className="timing-clock" data-testid="text-current-time">
                      {formatTimecode(currentTime)} / {formatTimecode(duration)}
                    </span>
                  </div>
                  <div className="timing-heading-actions">
                    {selectedTiming && (
                      <span className="timing-length">
                        {wholeFrame ? 'Whole frame · ' : ''}{(selectedTiming.end - selectedTiming.start).toFixed(3)} s
                      </span>
                    )}
                    <button className="icon-button volume-button" onClick={() => setMuted((value) => !value)} disabled={!videoReady} aria-label={muted ? 'Unmute preview' : 'Mute preview'} data-testid="button-mute">
                      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                    </button>
                  </div>
                </div>
                {videoReady && (
                  <div className="timing-ruler" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((mark) => (
                      <span key={mark} style={{ left: `${mark * 25}%` }}>{formatTimecode(duration * mark / 4)}</span>
                    ))}
                  </div>
                )}
                <div
                  ref={timingTrackRef}
                  className={`timing-track${selectedTiming ? '' : ' empty'}${videoReady ? '' : ' disabled'}`}
                  onPointerDown={seekFromTimingTrack}
                  aria-label="Blur duration timeline. Click to seek."
                  data-testid="blur-timing-track"
                >
                  <span className="timing-playhead" style={{ left: `${timingPlayhead}%` }} aria-hidden="true" />
                  {selectedTiming ? (
                    <div
                      className="timing-range"
                      style={{ left: `${timingLeft}%`, width: `${timingWidth}%` }}
                    >
                      <span
                        className="timing-handle start"
                        onPointerDown={(event) => beginTimeDrag(event, 'start')}
                        aria-hidden="true"
                      />
                      <span className="timing-range-label">{(selectedTiming.end - selectedTiming.start).toFixed(3)}s</span>
                      <span
                        className="timing-handle end"
                        onPointerDown={(event) => beginTimeDrag(event, 'end')}
                        aria-hidden="true"
                      />
                    </div>
                  ) : (
                    <span className="timing-empty">
                      {videoReady ? 'Select a blur area or full-frame blur to set its duration' : 'Load a clip to show its timeline'}
                    </span>
                  )}
                </div>
                {selectedTiming ? (
                  <div className="timing-fields">
                    <label className="timing-field">
                      <span>Starts at</span>
                      <span className="time-input-wrap">
                        <input
                          type="number"
                          min="0"
                          max={duration}
                          step="0.001"
                          value={selectedTiming.start.toFixed(3)}
                          onChange={(event) => updateRegionTime('start', event.target.value)}
                          aria-label="Blur start time in seconds"
                          data-testid="input-blur-start"
                        />
                        <span>s</span>
                      </span>
                    </label>
                    <label className="timing-field">
                      <span>Ends at</span>
                      <span className="time-input-wrap">
                        <input
                          type="number"
                          min="0"
                          max={duration}
                          step="0.001"
                          value={selectedTiming.end.toFixed(3)}
                          onChange={(event) => updateRegionTime('end', event.target.value)}
                          aria-label="Blur end time in seconds"
                          data-testid="input-blur-end"
                        />
                        <span>s</span>
                      </span>
                    </label>
                    <div className="timing-field timing-duration">
                      <span>Blur length</span>
                      <strong>{(selectedTiming.end - selectedTiming.start).toFixed(3)} s</strong>
                    </div>
                  </div>
                ) : (
                  <p className="timing-help">
                    {videoReady ? 'Add or select a blur area, or turn on full-frame blur, to choose its run time.' : 'Blur timing uses seconds with millisecond precision.'}
                  </p>
                )}
            </div>
          </section>

          <aside className="side-card" aria-label="Blur controls">
            <section className="panel-section">
              <div className="panel-heading-row">
                <h2 className="panel-heading">Blur areas</h2>
                <span className="subtle-count">{String(regions.length).padStart(2, '0')} ADDED</span>
              </div>
              <button className="tool-button" onClick={addRegion} disabled={!videoReady} data-testid="button-add-region">
                <Plus size={14} /> Add blur area
              </button>
              <div className="full-frame">
                <span>Blur entire video</span>
                <button
                  className={`switch${wholeFrame ? ' on' : ''}`}
                  onClick={() => { if (!videoReady) return; setWholeFrame((value) => !value); }}
                  aria-label="Toggle blur entire frame"
                  aria-pressed={wholeFrame}
                  data-testid="switch-full-frame"
                ><span className="switch-knob" /></button>
              </div>
            </section>

            <section className="panel-section">
              <div className="panel-heading-row">
                <h2 className="panel-heading">Blur regions</h2>
                <span className="subtle-count">{regions.length} {regions.length === 1 ? 'AREA' : 'AREAS'}</span>
              </div>
              {regions.length === 0 ? (
                <div className="empty-regions">No blur areas yet. Add one, then drag over the preview to place it precisely.</div>
              ) : (
                <div className="region-list">
                  {regions.map((region, index) => (
                    <div key={region.id} className={`region-item${selectedId === region.id ? ' active' : ''}`} onClick={() => { setSelectedId(region.id); setWholeFrame(false); }} data-testid={`row-region-${region.id}`}>
                      <span className="region-swatch" />
                      <span className="region-name">Area {String(index + 1).padStart(2, '0')} · {Math.round(region.w)} × {Math.round(region.h)}%</span>
                      <button className="remove-region" aria-label={`Remove area ${index + 1}`} onClick={(event) => { event.stopPropagation(); setRegions((items) => items.filter((item) => item.id !== region.id)); if (selectedId === region.id) setSelectedId(null); }} data-testid={`button-remove-region-${region.id}`}><X size={13} /></button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="panel-section">
              <div className="panel-heading-row">
                <h2 className="panel-heading">Refine selected area</h2>
                {selectedRegion && <span className="subtle-count">#{String(regions.findIndex((item) => item.id === selectedRegion.id) + 1).padStart(2, '0')}</span>}
              </div>
              {selectedRegion ? (
                <>
                  <div className="setting-row"><label className="setting-label" htmlFor="strength-range">Blur amount</label><span className="setting-value">{selectedRegion.strength}%</span></div>
                  <input id="strength-range" className="range-input" type="range" min="0" max="100" value={selectedRegion.strength} onChange={(event) => updateSelected('strength', Number(event.target.value))} data-testid="input-blur-strength" />
                  <div className="range-caption"><span>Subtle</span><span>Full</span></div>
                  <div className="setting-row"><label className="setting-label" htmlFor="radius-range">Blur radius</label><span className="setting-value">{selectedRegion.radius}px</span></div>
                  <input id="radius-range" className="range-input" type="range" min="0" max="48" value={selectedRegion.radius} onChange={(event) => updateSelected('radius', Number(event.target.value))} data-testid="input-blur-radius" />
                  <div className="range-caption"><span>Fine</span><span>Wide</span></div>
                </>
              ) : (
                <>
                  <div className="setting-row"><span className="setting-label">Blur controls</span><span className="setting-value">—</span></div>
                  <input className="range-input" type="range" min="2" max="42" value="16" disabled aria-label="Select a blur area to adjust strength" />
                  <p className="hint">Select an area on the canvas or in the list to adjust blur amount and radius.</p>
                </>
              )}
            </section>

            <section className="panel-section">
              <div className="panel-heading-row"><h2 className="panel-heading">Export</h2><span className="subtle-count">LOCAL RENDER</span></div>
              <button className="export-button" onClick={onExport} disabled={!canExport} data-testid="button-export">
                {isExporting ? <><Aperture size={15} className="animate-spin" /> Rendering {Math.round(exportProgress)}%</> : <><ArrowDownToLine size={15} /> Export blurred video</>}
              </button>
              {isExporting && <div className="export-progress"><span style={{ width: `${exportProgress}%` }} /></div>}
              <p className="export-note"><CircleHelp size={12} /> Export saves MP4 when supported, with WebM as a fallback. Audio is included when browser capture allows it.</p>
            </section>
          </aside>
        </div>

        <div className="bottom-note">
          <span><strong>Processed locally.</strong> Your original video is edited in this browser.</span>
          <span className="keyboard-hint"><kbd>Space</kbd> play / pause <span style={{ margin: '0 5px' }}>·</span> Drag canvas to draw a region</span>
        </div>
      </main>
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        hidden
        onChange={(event) => loadFile(event.target.files?.[0])}
        data-testid="input-video-file"
      />
      {toast && <div className="toast-message" role="status" data-testid="status-message">{toast}</div>}
    </div>
  );
}

type ToolPage = 'home' | 'blur' | 'youtube-downloader';

function App() {
  const [page, setPage] = useState<ToolPage>('home');

  const openTool = (id: string) => {
    if (id === 'blur' || id === 'youtube-downloader') {
      setPage(id);
    } else if (id === 'home') {
      setPage('home');
    }
  };

  return (
    <>
      <div hidden={page !== 'home'}>
        <ToolHome onOpenTool={openTool} />
      </div>
      <div hidden={page !== 'blur'}>
        <BlurEditor onHome={() => setPage('home')} active={page === 'blur'} />
      </div>
      <div hidden={page !== 'youtube-downloader'}>
        <YouTubeDownloader onHome={() => setPage('home')} />
      </div>
    </>
  );
}

export default App;
