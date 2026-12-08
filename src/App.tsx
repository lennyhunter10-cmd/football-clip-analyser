import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyLabel, extendOpen, labelTargets, pressButton, stopAll } from './core/coding';
import type { Drawing, Instance, Label, PitchLoc, Project } from './core/types';
import { DEFAULT_PITCH, calibrate, clampToPitch, type CalibrationPair, type PitchPoint, type PitchSize } from './core/pitch';
import { newProject, uid } from './core/template';
import { parseXml, toCsv, toXml } from './core/xml';
import { useAppState } from './store';
import { VideoPlayer, type Tool } from './components/VideoPlayer';
import { CodeWindow } from './components/CodeWindow';
import { Timeline } from './components/Timeline';
import { MatrixView } from './components/MatrixView';
import { Playlists } from './components/Playlists';
import { Squad } from './components/Squad';
import { ClipPanel } from './components/ClipPanel';
import { CalibratePanel } from './components/CalibratePanel';
import { PitchMap } from './components/PitchMap';
import { download, fmt, parseTime } from './util';
import {
  ArrowArcLeft, ArrowArcRight, CaretDoubleLeft, CaretDoubleRight, CaretLeft, CaretRight, CheckCircle, Crosshair,
  DownloadSimple, FilmSlate, FolderOpen, FilePlus, FloppyDisk, Pause, Play, Scissors, UploadSimple, WarningCircle, X,
} from '@phosphor-icons/react';

type Tab = 'timeline' | 'matrix' | 'map' | 'playlists' | 'squad';
interface Job { id: string; state: string; progress: number; message: string; output?: string }

const FRAME = 1 / 25;
const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4];

export default function App() {
  const { state, update, undo, redo } = useAppState();
  const { project, open, selectedId } = state;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [tab, setTab] = useState<Tab>('timeline');
  const [tool, setTool] = useState<Tool>('none');
  const [penColor, setPenColor] = useState('#ffeb3b');
  const [ffmpeg, setFfmpeg] = useState<string | null | undefined>(undefined);
  const [queue, setQueue] = useState<{ ids: number[]; k: number } | null>(null);
  const [activePlaylist, setActivePlaylist] = useState<string | null>(project.playlists[0]?.id ?? null);
  const [job, setJob] = useState<Job | null>(null);
  const [toast, setToast] = useState<string>('');
  const [toastOn, setToastOn] = useState(false);
  const [calibDraft, setCalibDraft] = useState<{ pairs: CalibrationPair[]; active: string | null; size: PitchSize } | null>(null);
  const [showLines, setShowLines] = useState(false);
  // One orchestrated moment on first load only; afterwards the code window never animates.
  const [ready, setReady] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setReady(false), 1200);
    return () => clearTimeout(t);
  }, []);

  const toastTimer = useRef(0);
  const say = (msg: string) => {
    setToast(msg);
    setToastOn(true);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastOn(false), 3500);
  };

  const setProject = useCallback((fn: (p: Project) => Project, undoable = true) => update((s) => ({ ...s, project: fn(s.project) }), undoable), [update]);

  // --- Server status and video --------------------------------------------------------------
  useEffect(() => {
    fetch('/api/status').then((r) => r.json()).then((s) => setFfmpeg(s.ffmpeg)).catch(() => setFfmpeg(null));
  }, []);

  const useVideo = (path: string) => {
    setVideoSrc(`/video?path=${encodeURIComponent(path)}`);
    setProject((p) => ({ ...p, videoPath: path, name: p.name === 'Untitled match' ? path.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '') : p.name }), false);
  };

  const openVideo = async () => {
    try {
      const r = await fetch('/api/pick-video', { method: 'POST' }).then((r) => r.json());
      if (r.error) throw new Error(r.error);
      if (r.cancelled) return;
      useVideo(r.path);
    } catch (e: any) {
      const p = window.prompt(`Couldn't open the file picker (${e.message}). Paste the full path to the video file:`);
      if (p) openVideoPath(p);
    }
  };
  const openVideoPath = async (p: string) => {
    const r = await fetch('/api/open-video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p }) }).then((r) => r.json());
    if (r.error) return say(`Can't open video: ${r.error}`);
    useVideo(r.path);
  };

  // Reopen the last video after a restart.
  useEffect(() => {
    if (project.videoPath && !videoSrc) {
      fetch('/api/open-video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: project.videoPath }) })
        .then((r) => r.json())
        .then((r) => !r.error && setVideoSrc(`/video?path=${encodeURIComponent(r.path)}`))
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Playback clock -----------------------------------------------------------------------
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onMeta = () => setDuration(v.duration || 0);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onSeek = () => setTime(v.currentTime);
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('seeked', onSeek);
    let raf = 0;
    const tick = () => {
      // Only re-render when the playhead actually moved (not 60 times a second while paused).
      setTime((prev) => (prev === v.currentTime ? prev : v.currentTime));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener('loadedmetadata', onMeta);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('seeked', onSeek);
    };
  }, [videoSrc]);

  // Grow recording clips with the playhead.
  useEffect(() => {
    if (!open.length) return;
    update((s) => {
      const next = extendOpen(s, time);
      return next === s ? s : { ...s, ...next };
    }, false);
  }, [time, open.length, update]);

  const seek = (t: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(duration || t, t));
    setTime(v.currentTime);
  };
  const togglePlay = () => {
    const v = videoRef.current;
    if (!v || !videoSrc) return;
    v.paused ? v.play() : v.pause();
  };
  const setSpeed = (r: number) => {
    setRate(r);
    if (videoRef.current) videoRef.current.playbackRate = r;
  };

  // Clip queue: play a list of clips back to back.
  const playClips = (ids: number[]) => {
    const list = ids.filter((id) => project.instances.some((i) => i.id === id));
    if (!list.length || !videoRef.current) return;
    setQueue({ ids: list, k: 0 });
    const first = project.instances.find((i) => i.id === list[0])!;
    update((s) => ({ ...s, selectedId: first.id }), false);
    seek(first.start);
    videoRef.current.play();
  };
  useEffect(() => {
    if (!queue) return;
    const cur = project.instances.find((i) => i.id === queue.ids[queue.k]);
    if (!cur) return setQueue(null);
    if (time >= cur.end) {
      const k = queue.k + 1;
      if (k >= queue.ids.length) {
        videoRef.current?.pause();
        setQueue(null);
        return;
      }
      const next = project.instances.find((i) => i.id === queue.ids[k]);
      if (!next) return setQueue(null);
      setQueue({ ...queue, k });
      update((s) => ({ ...s, selectedId: next.id }), false);
      seek(next.start);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [time]);

  // --- Coding -------------------------------------------------------------------------------
  const press = (buttonId: string) => {
    if (!videoSrc) return say('Open a video first.');
    const t = videoRef.current?.currentTime ?? 0;
    update((s) => {
      const r = pressButton(s, buttonId, t, duration);
      return { project: r.project, open: r.open, selectedId: r.touched.length ? r.touched[r.touched.length - 1] : s.selectedId };
    });
  };
  const label = (l: Label) => update((s) => ({ ...s, ...applyLabel(s, l, s.selectedId) }));
  const stopEverything = () => {
    const t = videoRef.current?.currentTime ?? 0;
    update((s) => {
      const r = stopAll(s, t, duration);
      return { ...s, project: r.project, open: r.open };
    });
  };

  const updateInstance = (id: number, patch: Partial<Instance>, undoable = true) =>
    setProject((p) => ({ ...p, instances: p.instances.map((i) => (i.id === id ? { ...i, ...patch } : i)) }), undoable);
  const deleteInstance = (id: number) =>
    update((s) => ({
      ...s,
      selectedId: null,
      open: s.open.filter((o) => o.instanceId !== id),
      project: {
        ...s.project,
        instances: s.project.instances.filter((i) => i.id !== id),
        playlists: s.project.playlists.map((pl) => ({ ...pl, items: pl.items.filter((it) => it.instanceId !== id) })),
      },
    }));

  const trimStart = useRef<Project | null>(null);
  const trim = (id: number, start: number, end: number, commit: boolean) => {
    if (!commit) {
      if (!trimStart.current) trimStart.current = project;
      updateInstance(id, { start: +start.toFixed(3), end: +end.toFixed(3) }, false);
    } else if (trimStart.current) {
      const before = trimStart.current;
      trimStart.current = null;
      // Record a single undo step for the whole drag.
      update((s) => ({ ...s, project: { ...before } }), false);
      update((s) => ({ ...s, project: { ...s.project, instances: s.project.instances.map((i) => (i.id === id ? { ...i, start: +start.toFixed(3), end: +end.toFixed(3) } : i)) } }));
    }
  };

  const addToPlaylist = (ids: number[]) => {
    let target = activePlaylist && project.playlists.find((p) => p.id === activePlaylist);
    if (!target) {
      const name = window.prompt('New playlist name', `Playlist ${project.playlists.length + 1}`);
      if (!name) return;
      target = { id: uid('p'), name, items: [] };
      const created = target;
      setProject((p) => ({ ...p, playlists: [...p.playlists, created] }));
      setActivePlaylist(created.id);
    }
    const tid = target.id;
    setProject((p) => ({
      ...p,
      playlists: p.playlists.map((pl) => (pl.id === tid ? { ...pl, items: [...pl.items, ...ids.map((instanceId) => ({ instanceId }))] } : pl)),
    }));
    say(`Added ${ids.length} clip${ids.length === 1 ? '' : 's'} to "${target.name}"`);
  };

  // --- Drawing ------------------------------------------------------------------------------
  const selected = project.instances.find((i) => i.id === selectedId) ?? null;
  const drawTarget = selected ?? project.instances.find((i) => time >= i.start && time <= i.end) ?? null;
  const visibleDrawings =
    !playing && selected?.drawings?.length && Math.abs(time - (selected.drawingTime ?? selected.start)) < 0.6 ? selected.drawings : [];
  const addDrawing = (d: Drawing) => {
    if (!drawTarget) return say('Select or code a clip first: drawings are saved on a clip.');
    const keepTime = drawTarget.drawingTime != null && Math.abs(drawTarget.drawingTime - time) < 0.6;
    updateInstance(drawTarget.id, {
      drawings: keepTime ? [...(drawTarget.drawings ?? []), d] : [d],
      drawingTime: keepTime ? drawTarget.drawingTime : +time.toFixed(3),
    });
    if (drawTarget.id !== selectedId) update((s) => ({ ...s, selectedId: drawTarget.id }), false);
  };

  // --- Pitch calibration and locations -------------------------------------------------------
  const pitchSize = project.pitch ?? DEFAULT_PITCH;
  const videoAspect = () => {
    const v = videoRef.current;
    return v && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
  };
  const calibResult = useMemo(
    () => (calibDraft ? calibrate(calibDraft.pairs, calibDraft.size, videoAspect(), time) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calibDraft],
  );
  const startCalibration = () => {
    if (!videoSrc) return say('Open a video first.');
    videoRef.current?.pause();
    setTool('none');
    setCalibDraft({ pairs: project.calibration?.pairs ?? [], active: null, size: pitchSize });
  };
  const placePoint = (landmark: string, image: { x: number; y: number }) =>
    setCalibDraft((d) => d && { ...d, active: landmark, pairs: [...d.pairs.filter((p) => p.landmark !== landmark), { landmark, image }] });
  const saveCalibration = () => {
    if (!calibDraft || !calibResult?.ok) return;
    const { calibration } = calibResult;
    setProject((p) => ({ ...p, pitch: calibDraft.size, calibration }));
    setCalibDraft(null);
    setShowLines(true);
    say(`Pitch calibrated. Points are off by ${calibration.rms.toFixed(2)} m on average.`);
  };
  const setLoc = (id: number, loc: PitchLoc | undefined) => {
    updateInstance(id, { loc });
    if (id !== selectedId) update((s) => ({ ...s, selectedId: id }), false);
  };
  const locate = (a: PitchPoint | null, b?: PitchPoint) => {
    if (!a) return say('Calibrate the pitch first, or place the clip by hand on the Pitch map tab.');
    if (!drawTarget) return say('Select or code a clip first: the location is saved on a clip.');
    const A = clampToPitch(a, pitchSize);
    if (!A) return say('That point is off the pitch.');
    const B = b && clampToPitch(b, pitchSize);
    const r = (v: number) => +v.toFixed(2);
    setLoc(drawTarget.id, B ? { x: r(A.x), y: r(A.y), x2: r(B.x), y2: r(B.y) } : { x: r(A.x), y: r(A.y) });
  };
  const liveCalibration = calibDraft ? (calibResult?.ok ? calibResult.calibration : null) : project.calibration ?? null;
  const groundMarks = !playing && selected?.loc ? [selected.loc] : [];

  // --- Files --------------------------------------------------------------------------------
  const saveProject = () => download(`${project.name || 'match'}.fca.json`, JSON.stringify(project, null, 2), 'application/json');
  const openProject = (f: File) =>
    f.text().then((t) => {
      const p = JSON.parse(t) as Project;
      if (p.version !== 1 || !Array.isArray(p.instances)) throw new Error('Not a Football Clip Analyser project');
      // Never trust nextId from a file: a stale value would reuse clip IDs.
      const nextId = Math.max(p.nextId || 1, ...p.instances.map((i) => i.id + 1));
      update(() => ({ project: { ...newProject(), ...p, nextId }, open: [], selectedId: null }));
      setVideoSrc(null);
      if (p.videoPath) openVideoPath(p.videoPath);
    }).catch((e) => say(e.message));
  const importXml = (f: File) =>
    f.text().then((t) => {
      const r = parseXml(t);
      setProject((p) => {
        let nextId = p.nextId;
        const added = r.instances.map((i) => ({ ...i, id: nextId++ }));
        return { ...p, nextId, instances: [...p.instances, ...added], rowColors: { ...p.rowColors, ...r.rowColors } };
      });
      say(`Imported ${r.instances.length} clips from ${f.name}`);
    }).catch((e) => say(`XML import failed: ${e.message}`));
  const newMatch = () => {
    if (!window.confirm('Start a new match? Save this one first if you want to keep it. Your buttons and squad are kept.')) return;
    const base = newProject();
    update((s) => ({ project: { ...base, buttons: s.project.buttons, labelButtons: s.project.labelButtons, players: s.project.players, teams: s.project.teams }, open: [], selectedId: null }));
    setVideoSrc(null);
    setDuration(0);
  };

  // --- Export through FFmpeg ----------------------------------------------------------------
  const exportClips = async (ids: number[], name: string, mode: 'reel' | 'separate') => {
    if (!project.videoPath) return say('Open the match video first.');
    const clips = ids.map((id) => project.instances.find((i) => i.id === id)).filter(Boolean).map((i) => ({
      start: i!.start,
      end: i!.end,
      title: `${i!.code} ${fmt(i!.start, false).replace(/:/g, '-')}`,
    }));
    const r = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ videoPath: project.videoPath, clips, mode, name }) }).then((r) => r.json());
    if (r.error) return say(r.error);
    setJob(r);
  };
  useEffect(() => {
    if (!job || job.state !== 'running') return;
    const t = setTimeout(async () => setJob(await fetch(`/api/export/${job.id}`).then((r) => r.json())), 700);
    return () => clearTimeout(t);
  }, [job]);

  // --- Keyboard -----------------------------------------------------------------------------
  const keyHandler = useRef<(e: KeyboardEvent) => void>();
  keyHandler.current = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const k = e.key.toLowerCase();
    const mod = e.metaKey || e.ctrlKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 's') { e.preventDefault(); saveProject(); return; }
    if (mod || e.altKey) return;
    const v = videoRef.current;
    switch (k) {
      case ' ': e.preventDefault(); togglePlay(); return;
      case 'k': v?.pause(); return;
      case 'l': if (v) { if (v.paused) v.play(); else setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(rate) + 1)]); } return;
      case 'j': seek(time - 5); return;
      case 'arrowleft': e.preventDefault(); seek(time - (e.shiftKey ? 10 : 2)); return;
      case 'arrowright': e.preventDefault(); seek(time + (e.shiftKey ? 10 : 2)); return;
      case ',': v?.pause(); seek(time - FRAME); return;
      case '.': v?.pause(); seek(time + FRAME); return;
      case 'enter': stopEverything(); return;
      case 'escape': setTool('none'); setQueue(null); return;
      case 'i': if (selected && time < selected.end) updateInstance(selected.id, { start: +time.toFixed(3) }); return;
      case 'o': if (selected && time > selected.start) updateInstance(selected.id, { end: +time.toFixed(3) }); return;
      case 'delete': case 'backspace': if (selected) { e.preventDefault(); deleteInstance(selected.id); } return;
    }
    const b = project.buttons.find((x) => x.hotkey === k);
    if (b) { e.preventDefault(); press(b.id); return; }
    const lb = project.labelButtons.find((x) => x.hotkey === k);
    if (lb) {
      e.preventDefault();
      if (!labelTargets(state, selectedId).length) return say('Code or select a clip first, then add labels.');
      label({ group: lb.group || undefined, text: lb.text });
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyHandler.current?.(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const targets = labelTargets(state, selectedId);
  const targetLabels = useMemo(() => project.instances.filter((i) => targets.includes(i.id)).flatMap((i) => i.labels), [project.instances, targets.join(',')]);
  const openIds = useMemo(() => new Set(open.map((o) => o.instanceId)), [open]);
  const queueInfo = queue ? `Playing clip ${queue.k + 1} of ${queue.ids.length}` : null;

  return (
    <div className={`app ${ready ? 'app-ready' : ''}`}>
      <header className="topbar">
        <div className="brand" aria-label="Football Clip Analyser">
          <span className="brand-mark"><Scissors size={16} weight="bold" /></span>
          <span className="brand-name">Clip Analyser</span>
        </div>
        <input className="match-name" aria-label="Match name" value={project.name} onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }), false)} />
        <nav className="toolbar" aria-label="File">
          <button className="primary" onClick={openVideo}><FilmSlate size={16} weight="bold" />Open video</button>
          <span className="tool-group">
            <button className="ghost" onClick={newMatch}><FilePlus size={16} />New</button>
            <label className="ghost file-btn"><FolderOpen size={16} />Open<input type="file" accept=".json" onChange={(e) => { e.target.files?.[0] && openProject(e.target.files[0]); e.target.value = ''; }} /></label>
            <button className="ghost" onClick={saveProject} title="Cmd/Ctrl+S"><FloppyDisk size={16} />Save</button>
          </span>
          <span className="tool-group">
            <label className="ghost file-btn"><UploadSimple size={16} />Import XML<input type="file" accept=".xml" onChange={(e) => { e.target.files?.[0] && importXml(e.target.files[0]); e.target.value = ''; }} /></label>
            <button className="ghost" onClick={() => download(`${project.name}.xml`, toXml(project), 'application/xml')} disabled={!project.instances.length}><DownloadSimple size={16} />XML</button>
            <button className="ghost" onClick={() => download(`${project.name}.csv`, toCsv(project), 'text/csv')} disabled={!project.instances.length}><DownloadSimple size={16} />CSV</button>
          </span>
          <span className="tool-group">
            <button className="ghost icon" onClick={undo} title="Undo (Cmd/Ctrl+Z)" aria-label="Undo"><ArrowArcLeft size={16} /></button>
            <button className="ghost icon" onClick={redo} title="Redo (Shift+Cmd/Ctrl+Z)" aria-label="Redo"><ArrowArcRight size={16} /></button>
          </span>
        </nav>
        <div className={`ffmpeg ${ffmpeg ? 'ok' : ffmpeg === null ? 'bad' : ''}`} title={ffmpeg ?? 'Install FFmpeg to export video (macOS: brew install ffmpeg)'}>
          {ffmpeg === undefined ? 'Checking FFmpeg' : ffmpeg ? <><CheckCircle size={14} weight="fill" />Video export ready</> : <><WarningCircle size={14} weight="fill" />Install FFmpeg to export video</>}
        </div>
      </header>

      <main className="main">
        <section className="left">
          <div className="video-shell">
            <VideoPlayer
              src={videoSrc}
              videoRef={videoRef}
              drawings={calibDraft ? [] : visibleDrawings || []}
              tool={calibDraft ? 'none' : tool}
              color={penColor}
              onDraw={addDrawing}
              onOpen={openVideo}
              pitch={{ calibration: liveCalibration, size: calibDraft?.size ?? pitchSize, showLines, marks: groundMarks }}
              calib={calibDraft && { pairs: calibDraft.pairs, active: calibDraft.active, onPlace: placePoint }}
              onLocate={locate}
            />
          </div>
          <div className="transport">
            <div className="scoreboard" aria-live="off">
              <span className="clock">{fmt(time)}</span>
              <span className="clock-total">{fmt(duration, false)}</span>
            </div>
            <div className="transport-buttons">
              <button className="ghost icon" onClick={() => seek(time - 5)} title="Back 5 s (J)" aria-label="Back 5 seconds"><CaretDoubleLeft size={18} /></button>
              <button className="ghost icon" onClick={() => { videoRef.current?.pause(); seek(time - FRAME); }} title="Previous frame (,)" aria-label="Previous frame"><CaretLeft size={18} /></button>
              <button className="play" onClick={togglePlay} title="Play or pause (Space)" aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}</button>
              <button className="ghost icon" onClick={() => { videoRef.current?.pause(); seek(time + FRAME); }} title="Next frame (.)" aria-label="Next frame"><CaretRight size={18} /></button>
              <button className="ghost icon" onClick={() => seek(time + 5)} title="Forward 5 s" aria-label="Forward 5 seconds"><CaretDoubleRight size={18} /></button>
            </div>
            <input className="scrub" type="range" min={0} max={duration || 0} step={0.04} value={time} onChange={(e) => seek(Number(e.target.value))} />
            <select className="speed" aria-label="Playback speed" value={rate} onChange={(e) => setSpeed(Number(e.target.value))} title="Speed (L = faster)">
              {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
            </select>
            <input className="goto" aria-label="Go to time" placeholder="Go to 45:00" onKeyDown={(e) => { if (e.key === 'Enter') { const t = parseTime((e.target as HTMLInputElement).value); if (t != null) seek(t); (e.target as HTMLInputElement).blur(); } }} />
          </div>
          <div className="drawbar">
            <span className="drawbar-title">Draw</span>
            <div className="segmented" role="group" aria-label="Drawing tool">
              {(['none', 'pen', 'arrow', 'line', 'circle', 'text', 'loc'] as Tool[]).map((t) => (
                <button key={t} className={tool === t ? 'on' : ''} aria-pressed={tool === t} disabled={!!calibDraft} onClick={() => setTool(t)} title={t === 'loc' ? 'Click where the event happened; drag from start to end for a pass' : undefined}>
                  {t === 'none' ? 'Off' : t === 'loc' ? 'Location' : t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
            <input className="swatch-input" type="color" aria-label="Drawing colour" value={penColor} onChange={(e) => setPenColor(e.target.value)} />
            <span className="pitch-tools">
              <span className="drawbar-title">Pitch</span>
              <button className="small" onClick={startCalibration} disabled={!!calibDraft}><Crosshair size={14} />{project.calibration ? 'Recalibrate' : 'Calibrate'}</button>
              <button className={`small ${showLines ? 'on' : ''}`} aria-pressed={showLines} disabled={!project.calibration} onClick={() => setShowLines(!showLines)} title={project.calibration ? 'Show the calibrated pitch lines over the video' : 'Calibrate the pitch first'}>Lines</button>
            </span>
            {tool === 'loc' && <span className="muted">{project.calibration ? `Click where it happened, or drag from start to end. Saved on ${drawTarget ? `clip #${drawTarget.id}` : 'the selected clip'}.` : 'Calibrate the pitch first to tag locations on the video.'}</span>}
            {tool !== 'none' && tool !== 'loc' && <span className="muted">Pauses the video. Drawings are saved on {drawTarget ? `clip #${drawTarget.id}` : 'the selected clip'}.</span>}
            {queueInfo && <span className="queue">{queueInfo}<button className="tiny" onClick={() => { setQueue(null); videoRef.current?.pause(); }}>Stop</button></span>}
          </div>
          {calibDraft && (
            <CalibratePanel
              size={calibDraft.size}
              pairs={calibDraft.pairs}
              active={calibDraft.active}
              result={calibResult}
              onPick={(id) => setCalibDraft((d) => d && { ...d, active: id })}
              onSize={(size) => setCalibDraft((d) => d && { ...d, size })}
              onUndo={() => setCalibDraft((d) => d && { ...d, pairs: d.pairs.slice(0, -1) })}
              onClear={() => setCalibDraft((d) => d && { ...d, pairs: [], active: null })}
              onCancel={() => setCalibDraft(null)}
              onSave={saveCalibration}
            />
          )}
          {selected && !calibDraft && (
            <ClipPanel
              project={project}
              inst={selected}
              isOpen={openIds.has(selected.id)}
              ffmpegOk={!!ffmpeg}
              onUpdate={(patch) => updateInstance(selected.id, patch)}
              onDelete={() => deleteInstance(selected.id)}
              onPlay={() => playClips([selected.id])}
              onAddToPlaylist={() => addToPlaylist([selected.id])}
              onExport={() => exportClips([selected.id], `${selected.code} ${selected.id}`, 'reel')}
              pitchSize={pitchSize}
              onClearLoc={() => updateInstance(selected.id, { loc: undefined })}
            />
          )}
        </section>
        <aside className="right">
          <CodeWindow
            project={project}
            open={open}
            hasTarget={targets.length > 0}
            targetLabels={targetLabels}
            onPress={press}
            onLabel={label}
            onStopAll={stopEverything}
            onChange={(fn) => setProject(fn)}
          />
        </aside>
      </main>

      <section className="bottom">
        <nav className="tabs" role="tablist">
          {(['timeline', 'matrix', 'map', 'playlists', 'squad'] as Tab[]).map((t) => {
            const count = t === 'timeline' ? project.instances.length : t === 'playlists' ? project.playlists.length : t === 'squad' ? project.players.length : t === 'map' ? project.instances.filter((i) => i.loc).length : null;
            return (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
                {t === 'timeline' ? 'Timeline' : t === 'matrix' ? 'Matrix' : t === 'map' ? 'Pitch map' : t === 'playlists' ? 'Playlists' : 'Squads'}
                {count != null && <span className="count">{count}</span>}
              </button>
            );
          })}
        </nav>
        <div className="tab-body">
          {tab === 'timeline' && (
            <Timeline project={project} duration={duration} time={time} selectedId={selectedId} openIds={openIds} onSeek={seek} onSelect={(id) => update((s) => ({ ...s, selectedId: id }), false)} onPlay={playClips} onTrim={trim} />
          )}
          {tab === 'matrix' && (
            <MatrixView project={project} halfTime={project.halfTime ?? null} onSetHalfTime={(t) => setProject((p) => ({ ...p, halfTime: t ?? undefined }))} onPlay={playClips} onAddToPlaylist={addToPlaylist} />
          )}
          {tab === 'map' && (
            <PitchMap project={project} selectedId={selectedId} onSelect={(id) => { update((s) => ({ ...s, selectedId: id }), false); const i = project.instances.find((x) => x.id === id); if (i) seek(i.start); }} onPlay={playClips} onSetLoc={setLoc} />
          )}
          {tab === 'playlists' && (
            <Playlists project={project} activeId={activePlaylist} setActiveId={setActivePlaylist} onChange={setProject} onPlay={playClips} onExport={exportClips} ffmpegOk={!!ffmpeg} />
          )}
          {tab === 'squad' && <Squad project={project} onChange={setProject} />}
        </div>
      </section>

      <div className={`job ${job ? 'show' : ''}`} role="status" aria-live="polite">
        {job?.state === 'running' && <><div className="bar"><div style={{ transform: `scaleX(${job.progress || 0.02})` }} /></div><span>{job.message}</span></>}
        {job?.state === 'done' && <><CheckCircle size={18} weight="fill" className="ok-icon" /><span>Export finished</span><button className="small" onClick={() => fetch('/api/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: job.output }) })}>Show file</button><button className="ghost icon" aria-label="Dismiss" onClick={() => setJob(null)}><X size={14} /></button></>}
        {job?.state === 'error' && <><WarningCircle size={18} weight="fill" className="bad-icon" /><span>Export failed: {job.message}</span><button className="ghost icon" aria-label="Dismiss" onClick={() => setJob(null)}><X size={14} /></button></>}
      </div>
      <div className={`toast ${toastOn ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
