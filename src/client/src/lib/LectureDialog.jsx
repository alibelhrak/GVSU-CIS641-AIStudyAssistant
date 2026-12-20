/**
 * Lecture → notes: record a lecture in the browser (or pick a recording from your phone), and the
 * server transcribes it and writes structured study notes. The result becomes a new page.
 * The audio is never stored: only the transcript and the notes are.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api.js';
import { useData } from './store.jsx';
import { markdown } from '../pages/Chat.jsx';
import { Icon } from '../icons.jsx';

const clock = (s) => `${Math.floor(s / 3600) ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(Math.floor(s / 3600) ? 2 : 1, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const LANGS = [['', 'Detect'], ['en', 'English'], ['ar', 'Arabic'], ['fr', 'French'], ['es', 'Spanish'], ['de', 'German'], ['zh', 'Chinese'], ['hi', 'Hindi']];

function upload(form, onProgress) {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/lectures');
    x.setRequestHeader('Authorization', `Bearer ${localStorage.getItem('study-assistant-token')}`);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* none */ } if (x.status < 300) ok(d); else fail(new Error(d.error || 'The upload failed')); };
    x.onerror = () => fail(new Error('The upload failed. Check your connection and try again.'));
    x.send(form);
  });
}

export default function LectureDialog({ onClose, onCreate }) {
  const { courses, notify } = useData();
  const [mode, setMode] = useState('record');   // record | file
  const [rec, setRec] = useState(null);         // { state: 'recording'|'paused', start, paused }
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState(0);
  const [audio, setAudio] = useState(null);     // { blob, name, url }
  const [title, setTitle] = useState('');
  const [course, setCourse] = useState('');
  const [lang, setLang] = useState('');
  const [job, setJob] = useState(null);         // the server's work
  const [sent, setSent] = useState(null);       // upload progress 0-1
  const media = useRef(null); const chunks = useRef([]); const stream = useRef(null); const tick = useRef(0); const raf = useRef(0); const ctx = useRef(null);
  const fileInput = useRef(null);

  useEffect(() => () => { clearInterval(tick.current); cancelAnimationFrame(raf.current); stream.current?.getTracks().forEach((t) => t.stop()); ctx.current?.close?.(); }, []);
  useEffect(() => {
    const leave = (e) => { if (rec || (sent !== null && sent < 1)) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [rec, sent]);

  const start = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
      const r = new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 });
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        const blob = new Blob(chunks.current, { type: r.mimeType || 'audio/webm' });
        const ext = /mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
        setAudio({ blob, name: `lecture.${ext}`, url: URL.createObjectURL(blob) });
        s.getTracks().forEach((t) => t.stop());
      };
      r.start(10_000);
      media.current = r;
      const begin = Date.now();
      setRec({ state: 'recording', start: begin, paused: 0 }); setSecs(0);
      tick.current = setInterval(() => setRec((x) => { if (x?.state === 'recording') setSecs(Math.floor((Date.now() - x.start - x.paused) / 1000)); return x; }), 500);
      // input level meter
      ctx.current = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.current.createAnalyser(); an.fftSize = 512;
      ctx.current.createMediaStreamSource(s).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const loop = () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); setLevel(m / 128); raf.current = requestAnimationFrame(loop); };
      loop();
    } catch (err) {
      notify(err.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in your browser settings, or upload a recording instead.' : 'No microphone was found. Upload a recording instead.');
    }
  };
  const pause = () => {
    const r = media.current; if (!r) return;
    if (rec.state === 'recording') { r.pause(); setRec({ ...rec, state: 'paused', pausedAt: Date.now() }); } else { r.resume(); setRec({ ...rec, state: 'recording', paused: rec.paused + (Date.now() - rec.pausedAt) }); }
  };
  const stop = () => { media.current?.stop(); clearInterval(tick.current); cancelAnimationFrame(raf.current); ctx.current?.close?.(); setRec(null); setLevel(0); };

  const pick = (f) => {
    if (!f) return;
    if (f.size > 300 * 1024 * 1024) { notify('This recording is larger than 300 MB. Export it as MP3 first.'); return; }
    setAudio({ blob: f, name: f.name, url: URL.createObjectURL(f) });
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  };

  const go = async () => {
    const form = new FormData();
    form.append('audio', audio.blob, audio.name);
    form.append('title', title || `Lecture ${new Date().toLocaleDateString()}`);
    if (course) form.append('course', course);
    if (lang) form.append('lang', lang);
    setSent(0);
    try {
      const j = await upload(form, setSent);
      setSent(1); setJob(j);
    } catch (err) { notify(err.message); setSent(null); }
  };
  // follow the server's progress
  useEffect(() => {
    if (!job || job.status !== 'working') return undefined;
    const t = setInterval(async () => { try { setJob(await api.get(`/lectures/${job.id}`)); } catch { /* try again */ } }, 3000);
    return () => clearInterval(t);
  }, [job?.id, job?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = sent !== null && (!job || job.status === 'working');
  const retryNotes = async () => { try { setJob(await api.post(`/lectures/${job.id}/notes`)); } catch (err) { notify(err.message); } };
  const create = async (withTranscript) => {
    const md = `${job.notes || ''}${withTranscript || !job.notes ? `\n\n## Transcript\n\n${job.transcript}` : ''}`;
    await onCreate({ title: job.title, markdown: md, course: job.course });
    onClose();
  };

  return createPortal(
    <div className="install-overlay" onClick={busy || rec ? undefined : onClose} role="presentation">
      <div className="rem-card lec-card" role="dialog" aria-modal="true" aria-labelledby="lec-title" onClick={(e) => e.stopPropagation()}>
        <div className="rem-head">
          <span className="rem-bell"><Icon name="mic" size={19} /></span>
          <div><h2 id="lec-title">Lecture to notes</h2><p className="muted">Record or upload a lecture. The AI writes a transcript and study notes; the audio isn’t kept.</p></div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close" disabled={Boolean(rec) || busy}><Icon name="close" size={18} /></button>
        </div>

        {job && job.status !== 'working' ? (
          <div className="lec-done">
            {job.status === 'failed' ? <p className="gr-verdict bad">{job.error || 'Something went wrong.'}</p> : (
              <>
                <p className="muted small">{clock(job.seconds || 0)} of audio · {Math.round((job.transcript || '').split(/\s+/).length / 10) * 10} words{job.error ? ` · ${job.error}` : ''}</p>
                {job.notes ? <div className="md lec-preview" dangerouslySetInnerHTML={{ __html: markdown(job.notes) }} /> : <pre className="lec-preview">{job.transcript.slice(0, 3000)}</pre>}
              </>
            )}
            <div className="report-actions">
              {job.status === 'done' && !job.notes && <button className="btn" type="button" onClick={retryNotes}>Write notes again</button>}
              <span style={{ flex: 1 }} />
              {job.status === 'done' && <>
                <button className="btn ghost" type="button" onClick={() => create(true)}>Page with transcript</button>
                <button className="btn primary" type="button" onClick={() => create(false)}><Icon name="note" size={15} /> Make the page</button>
              </>}
            </div>
          </div>
        ) : busy ? (
          <div className="lec-work">
            <div className="export-progress"><i style={{ width: `${Math.max(3, job ? job.progress : Math.round(sent * 20))}%` }} /><span>{job ? job.step : `Uploading… ${Math.round(sent * 100)}%`}</span></div>
            <p className="muted small">An hour of lecture takes a few minutes. You can keep this open, or close it and come back: the page is made when it’s done.</p>
          </div>
        ) : (
          <>
            <div className="seg fc-src" role="tablist">
              <button type="button" role="tab" aria-selected={mode === 'record'} className={mode === 'record' ? 'on' : ''} onClick={() => setMode('record')} disabled={Boolean(rec)}><Icon name="mic" size={15} /> Record</button>
              <button type="button" role="tab" aria-selected={mode === 'file'} className={mode === 'file' ? 'on' : ''} onClick={() => setMode('file')} disabled={Boolean(rec)}><Icon name="upload" size={15} /> Upload a recording</button>
            </div>
            {mode === 'record' && !audio && (
              <div className="lec-rec">
                <div className={`lec-mic ${rec?.state || ''}`} style={{ '--lv': level }}><Icon name="mic" size={28} /></div>
                <b className="lec-time">{clock(secs)}</b>
                <p className="muted small">{rec ? (rec.state === 'paused' ? 'Paused' : 'Recording… keep this tab open.') : 'Put your laptop near the speaker. Recording stays in this browser until you send it.'}</p>
                <div className="lec-btns">
                  {!rec ? <button className="btn primary lg" type="button" onClick={start}><Icon name="mic" size={16} /> Start recording</button> : <>
                    <button className="btn" type="button" onClick={pause}>{rec.state === 'paused' ? 'Resume' : 'Pause'}</button>
                    <button className="btn primary" type="button" onClick={stop}><Icon name="stop" size={14} /> Stop</button>
                  </>}
                </div>
              </div>
            )}
            {mode === 'file' && !audio && (
              <button type="button" className="fc-drop" onClick={() => fileInput.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
                <Icon name="upload" size={22} /><span><b>Choose or drop a recording</b><em>MP3, M4A (phone voice memos), WAV, WebM, or a video. Up to 300 MB.</em></span>
                <input ref={fileInput} type="file" hidden accept="audio/*,video/*,.m4a,.mp3,.wav,.webm,.ogg,.aac,.flac,.mp4,.mov" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
              </button>
            )}
            {audio && (
              <div className="lec-ready">
                <audio controls src={audio.url} />
                <button type="button" className="btn ghost sm" onClick={() => setAudio(null)}><Icon name="trash" size={13} /> Discard</button>
              </div>
            )}
            <label className="fc-field">Title<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lecture 7: Sequence diagrams" maxLength={200} /></label>
            <div className="fc-row">
              <label className="fc-field">Course<select value={course} onChange={(e) => setCourse(e.target.value)}><option value="">None</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></label>
              <label className="fc-field">Language<select value={lang} onChange={(e) => setLang(e.target.value)}>{LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            </div>
            <div className="report-actions">
              <span className="muted small">Only record lectures you are allowed to record.</span>
              <span style={{ flex: 1 }} />
              <button className="btn primary" type="button" onClick={go} disabled={!audio || Boolean(rec)}><Icon name="spark" size={15} /> Make notes</button>
            </div>
          </>
        )}
      </div>
    </div>, document.body);
}
