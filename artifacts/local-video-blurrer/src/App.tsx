import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import {
  Aperture,
  ArrowDownToLine,
  CircleHelp,
  Film,
  FileVideo2,
  LockKeyhole,
  Pause,
  Play,
  Plus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

type BlurRegion = { id: number; x: number; y: number; w: number; h: number; strength: number; radius: number };
type PointerOp = { kind: 'draw' | 'move' | 'resize'; id?: number; startX: number; startY: number; original?: BlurRegion };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const formatTime = (time: number) => {
  if (!Number.isFinite(time)) return '00:00';
  const mins = Math.floor(time / 60).toString().padStart(2, '0');
  const secs = Math.floor(time % 60).toString().padStart(2, '0');
  return `${mins}:${secs}`;
};
const createId = () => Date.now() + Math.floor(Math.random() * 10000);

function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const operationRef = useRef<PointerOp | null>(null);
  const nextId = useRef(1);
  const [videoUrl, setVideoUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState('');
  const [videoReady, setVideoReady] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [regions, setRegions] = useState<BlurRegion[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [wholeFrame, setWholeFrame] = useState(false);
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
    setDuration(0);
    setCurrentTime(0);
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
    if (!video || !canvas || !videoReady) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    let frame = 0;
    const render = () => {
      if (!video.videoWidth || !video.videoHeight) {
        frame = requestAnimationFrame(render);
        return;
      }
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (wholeFrame) {
        context.save();
        context.filter = `blur(${Math.max(1, regions[0]?.strength ?? 18)}px)`;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        context.restore();
      } else {
        regions.forEach((region) => {
          const x = region.x / 100 * canvas.width;
          const y = region.y / 100 * canvas.height;
          const w = region.w / 100 * canvas.width;
          const h = region.h / 100 * canvas.height;
          const radius = region.radius;
          context.save();
          context.beginPath();
          context.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2));
          context.clip();
          context.filter = `blur(${region.strength}px)`;
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          context.restore();
        });
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [videoReady, regions, wholeFrame]);

  useEffect(() => {
    updateFitRect();
    window.addEventListener('resize', updateFitRect);
    return () => window.removeEventListener('resize', updateFitRect);
  }, [updateFitRect, videoReady]);

  useEffect(() => {
    const interval = setInterval(() => {
      const video = videoRef.current;
      if (video && Number.isFinite(video.currentTime)) setCurrentTime(video.currentTime);
    }, 100);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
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
  }, [videoReady, notify]);

  useEffect(() => {
    const move = (event: PointerEvent) => {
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

  const onVideoMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    setDuration(video.duration || 0);
    setVideoReady(true);
    updateFitRect();
  };

  const addRegion = () => {
    if (!videoReady) return;
    const id = nextId.current++;
    setRegions((items) => [...items, { id, x: 35, y: 32, w: 22, h: 18, strength: 16, radius: 6 }]);
    setSelectedId(id);
    setWholeFrame(false);
  };

  const beginDraw = (event: PointerEvent<HTMLDivElement>) => {
    if (!videoReady || wholeFrame || event.target !== event.currentTarget || !fitRect.width) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const startX = clamp((event.clientX - bounds.left) / fitRect.width * 100, 0, 100);
    const startY = clamp((event.clientY - bounds.top) / fitRect.height * 100, 0, 100);
    const id = nextId.current++;
    setRegions((items) => [...items, { id, x: startX, y: startY, w: 0, h: 0, strength: 16, radius: 6 }]);
    setSelectedId(id);
    operationRef.current = { kind: 'draw', id, startX, startY };
  };

  const beginRegionDrag = (event: PointerEvent<HTMLDivElement>, region: BlurRegion, kind: 'move' | 'resize') => {
    event.stopPropagation();
    event.preventDefault();
    setSelectedId(region.id);
    operationRef.current = { kind, id: region.id, startX: event.clientX, startY: event.clientY, original: { ...region } };
  };

  const updateSelected = (key: 'strength' | 'radius', value: number) => {
    if (!selectedRegion) return;
    setRegions((items) => items.map((region) => region.id === selectedRegion.id ? { ...region, [key]: value } : region));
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

  const onExport = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !videoReady || isExporting) return;
    if (!('MediaRecorder' in window) || !canvas.captureStream) {
      notify('Video export is not supported in this browser. Try a recent desktop browser.');
      return;
    }
    const mediaTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mimeType = mediaTypes.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      notify('This browser cannot create a supported WebM export.');
      return;
    }
    const previousTime = video.currentTime;
    const wasPlaying = !video.paused;
    const previousMuted = video.muted;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    const chunks: BlobPart[] = [];
    try {
      video.pause();
      video.currentTime = 0;
      await new Promise<void>((resolve) => {
        if (video.readyState >= 2) resolve();
        else video.addEventListener('seeked', () => resolve(), { once: true });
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
      anchor.download = `${fileName.replace(/\.[^.]+$/, '') || 'blurred-video'}-blurred.webm`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 3000);
      notify('Export ready. Your processed video was saved locally.');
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

  const progress = duration ? currentTime / duration * 100 : 0;
  const canExport = videoReady && !isExporting;

  return (
    <div className="app-shell" onDragOver={(event) => { event.preventDefault(); setDraggingFile(true); }}>
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><Aperture size={19} strokeWidth={2.2} /></div>
          <div>
            <div className="brand-title">Local Video Blurrer</div>
            <div className="brand-sub">A private editing desk</div>
          </div>
        </div>
        <div className="privacy-pill" data-testid="status-private">
          <LockKeyhole size={13} /><span className="privacy-dot" /> Stays on this device
        </div>
      </header>

      <main className="workspace">
        <div className="intro-row">
          <div>
            <div className="eyebrow">LOCAL EDITOR / 01</div>
            <h1 className="page-title">Blur what matters.<br />Keep the rest.</h1>
            <p className="intro-copy">Precise cover-ups, processed entirely in your browser.</p>
          </div>
          <button className="new-video" onClick={() => fileInputRef.current?.click()} data-testid="button-choose-video">
            <Plus size={15} /> {videoReady ? 'Choose another video' : 'Choose a video'}
          </button>
        </div>

        <div className="editor-grid">
          <section className="stage-card" aria-label="Video preview">
            <div className="stage-head">
              <div className="stage-title">{videoReady ? 'Preview canvas' : 'Workspace preview'}</div>
              <div className="stage-meta"><span className="stage-live" /> {videoReady ? 'Live preview' : 'Waiting for a clip'}</div>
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
                playsInline
                onLoadedMetadata={onVideoMetadata}
                onEnded={() => setPlaying(false)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                style={{ display: 'none' }}
              />
              <canvas ref={canvasRef} className="video-canvas" style={{ visibility: videoReady ? 'visible' : 'hidden' }} />
              {!videoReady && (
                <div className="empty-stage" style={{ outline: draggingFile ? '2px dashed #63c5ad' : undefined, outlineOffset: '-16px' }}>
                  <div className="empty-content">
                    <div className="upload-icon"><FileVideo2 size={28} strokeWidth={1.4} /></div>
                    <h2 className="empty-title">{draggingFile ? 'Drop your clip here' : 'Your clip stays yours.'}</h2>
                    <p className="empty-desc">{draggingFile ? 'Release to load it into this private workspace.' : 'Choose a video from your device. Nothing is uploaded, synced, or sent anywhere.'}</p>
                    <button className="select-video" onClick={() => fileInputRef.current?.click()} data-testid="button-select-video">Select local video</button>
                    <div className="drop-note">MP4 · MOV · WEBM · Drag a file here</div>
                  </div>
                </div>
              )}
              {videoReady && (
                <div
                  ref={layerRef}
                  className="region-layer"
                  style={{ left: fitRect.left, top: fitRect.top, width: fitRect.width, height: fitRect.height, cursor: wholeFrame ? 'default' : 'crosshair' }}
                  onPointerDown={beginDraw}
                >
                  {!wholeFrame && regions.map((region, index) => (
                    <div
                      key={region.id}
                      className={`region-box${selectedId === region.id ? ' selected' : ''}`}
                      style={{ left: `${region.x}%`, top: `${region.y}%`, width: `${region.w}%`, height: `${region.h}%` }}
                      onPointerDown={(event) => beginRegionDrag(event, region, 'move')}
                      data-testid={`region-box-${region.id}`}
                    >
                      <span className="region-tag">AREA {String(index + 1).padStart(2, '0')}</span>
                      {selectedId === region.id && <span className="resize-handle" onPointerDown={(event) => beginRegionDrag(event, region, 'resize')} />}
                    </div>
                  ))}
                  {wholeFrame && <div style={{ position: 'absolute', inset: 0, border: '1px solid #f4b779', background: '#e98c4c14', pointerEvents: 'none' }} />}
                </div>
              )}
              {!videoReady && <span className="stage-empty-overlay">LOCAL FILES ONLY / 100% PRIVATE</span>}
            </div>
            {videoReady && (
              <div className="file-strip">
                <Film size={13} color="#168674" />
                <span className="file-strip-name" title={fileName}>{fileName}</span>
                <span className="file-strip-info">{fileSize}</span>
                <span className="file-strip-info">{videoRef.current?.videoWidth || '—'} × {videoRef.current?.videoHeight || '—'}</span>
              </div>
            )}
            <div className="player-controls">
              <button className="icon-button play-button" onClick={togglePlayback} disabled={!videoReady} aria-label={playing ? 'Pause video' : 'Play video'} data-testid="button-play">
                {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
              </button>
              <span className="timecode" data-testid="text-current-time">{formatTime(currentTime)}</span>
              <div className="seek-wrap">
                <input
                  className="seek-input"
                  type="range"
                  min="0"
                  max={duration || 100}
                  step="0.05"
                  value={Math.min(currentTime, duration || 100)}
                  style={{ '--progress': `${progress}%` } as CSSProperties}
                  onChange={(event) => { if (videoRef.current) videoRef.current.currentTime = Number(event.target.value); }}
                  aria-label="Seek video"
                  disabled={!videoReady}
                  data-testid="input-video-seek"
                />
              </div>
              <span className="timecode">{formatTime(duration)}</span>
              <button className="icon-button volume-button" onClick={() => setMuted((value) => !value)} disabled={!videoReady} aria-label={muted ? 'Unmute preview' : 'Mute preview'} data-testid="button-mute">
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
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
                <span>Blur entire frame</span>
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
                <h2 className="panel-heading">On this frame</h2>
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
                  <div className="setting-row"><label className="setting-label" htmlFor="strength-range">Blur strength</label><span className="setting-value">{selectedRegion.strength}px</span></div>
                  <input id="strength-range" className="range-input" type="range" min="2" max="42" value={selectedRegion.strength} onChange={(event) => updateSelected('strength', Number(event.target.value))} data-testid="input-blur-strength" />
                  <div className="range-caption"><span>Soft</span><span>Strong</span></div>
                  <div className="setting-row"><label className="setting-label" htmlFor="radius-range">Corner radius</label><span className="setting-value">{selectedRegion.radius}px</span></div>
                  <input id="radius-range" className="range-input" type="range" min="0" max="36" value={selectedRegion.radius} onChange={(event) => updateSelected('radius', Number(event.target.value))} data-testid="input-blur-radius" />
                  <div className="range-caption"><span>Square</span><span>Rounded</span></div>
                </>
              ) : (
                <>
                  <div className="setting-row"><span className="setting-label">Blur controls</span><span className="setting-value">—</span></div>
                  <input className="range-input" type="range" min="2" max="42" value="16" disabled aria-label="Select a blur area to adjust strength" />
                  <p className="hint">Select an area on the canvas or in the list to tune its blur and corner radius.</p>
                </>
              )}
            </section>

            <section className="panel-section">
              <div className="panel-heading-row"><h2 className="panel-heading">Export</h2><span className="subtle-count">LOCAL RENDER</span></div>
              <button className="export-button" onClick={onExport} disabled={!canExport} data-testid="button-export">
                {isExporting ? <><Aperture size={15} className="animate-spin" /> Rendering {Math.round(exportProgress)}%</> : <><ArrowDownToLine size={15} /> Export blurred video</>}
              </button>
              {isExporting && <div className="export-progress"><span style={{ width: `${exportProgress}%` }} /></div>}
              <p className="export-note"><CircleHelp size={12} /> Exports as WebM in supported browsers. Audio is included when browser capture allows it.</p>
            </section>
          </aside>
        </div>

        <div className="bottom-note">
          <span><strong>Private by design.</strong> Your original video never leaves this browser tab.</span>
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

export default App;
