/**
 * Pictures, camera photos and files in every chat (study groups, shared pages, private messages).
 *
 *  - ChatComposer: the message box with 📎 (any file), 📷 (camera) and drag-and-drop / paste.
 *    Files upload as soon as they are picked (pictures are made smaller first), and the message
 *    is sent with their ids.
 *  - MessageContent: a message's pictures (a grid; click to see it big), videos, voice/audio,
 *    and file chips, then its text.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fileLimits, mb } from './fileLimits.js';
import { api } from './api.js';
import { t } from './i18n.jsx';
import { Icon } from '../icons.jsx';

export const MAX_FILE = 10 * 1024 * 1024;
const MAX_PER_MESSAGE = 10;
const RESIZABLE = /^image\/(jpeg|png|webp|bmp|heic|heif)$/;

export const sizeOf = (n) => (n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`);
const kindOf = (type = '') => (type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : type.startsWith('audio/') ? 'audio' : 'file');

/** Makes a big photo smaller (longest side 1600 px) so it sends fast and fits the free database */
async function shrink(file) {
  if (!RESIZABLE.test(file.type)) return { file };
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale); const h = Math.round(bmp.height * scale);
    if (scale === 1 && file.size < 1.5 * 1024 * 1024 && file.type !== 'image/heic' && file.type !== 'image/heif') { bmp.close?.(); return { file, w, h }; }
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d');
    // a transparent PNG stays a PNG; photos become JPEG
    const keepPng = file.type === 'image/png' && file.size < 4 * 1024 * 1024;
    if (!keepPng) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const type = keepPng ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((ok) => canvas.toBlob(ok, type, 0.85));
    if (!blob || blob.size >= file.size) return { file, w, h };
    const name = keepPng ? file.name : file.name.replace(/\.\w+$/, '') + '.jpg';
    return { file: new File([blob], name, { type }), w, h };
  } catch {
    return { file };
  }
}

let seq = 0;
/** The files picked for the next message, uploading in the background */
export function useAttachments(kind, chatRef) {
  const [items, setItems] = useState([]);
  const live = useRef([]);
  const put = (fn) => { live.current = fn(live.current); setItems(live.current); };
  const patch = (key, p) => put((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));

  useEffect(() => () => live.current.forEach((x) => x.preview && URL.revokeObjectURL(x.preview)), []);

  const add = (list, { onError } = {}) => {
    const files = [...list].slice(0, Math.max(0, MAX_PER_MESSAGE - live.current.length));
    if (list.length > files.length) onError?.(t('You can send up to {n} files in one message.', { n: MAX_PER_MESSAGE }));
    for (const raw of files) {
      const key = ++seq;
      const preview = raw.type.startsWith('image/') ? URL.createObjectURL(raw) : '';
      put((l) => [...l, { key, name: raw.name || 'file', size: raw.size, type: raw.type, preview, status: 'up' }]);
      (async () => {
        const { file, w, h } = await shrink(raw);
        const { chat: most } = await fileLimits();
        if (file.size > most) { patch(key, { status: 'err', error: t('Too big ({n} MB at most)', { n: mb(most) }) }); return; }
        const fd = new FormData();
        fd.append('kind', kind); fd.append('ref', chatRef);
        if (w) { fd.append('w', w); fd.append('h', h); }
        fd.append('file', file, file.name);
        try {
          const f = await api.post('/chat-files', fd);
          if (!live.current.some((x) => x.key === key)) { api.del(`/chat-files/${f.id}`).catch(() => {}); return; }   // removed while uploading
          patch(key, { status: 'done', id: f.id, size: f.size });
        } catch (err) {
          patch(key, { status: 'err', error: err.message });
          onError?.(err.message);
        }
      })();
    }
  };
  const remove = (key) => {
    const x = live.current.find((i) => i.key === key);
    if (x?.id) api.del(`/chat-files/${x.id}`).catch(() => {});
    if (x?.preview) URL.revokeObjectURL(x.preview);
    put((l) => l.filter((i) => i.key !== key));
  };
  const clear = () => { live.current.forEach((x) => x.preview && URL.revokeObjectURL(x.preview)); put(() => []); };
  return {
    items, add, remove, clear,
    ids: items.filter((x) => x.status === 'done').map((x) => x.id),
    busy: items.some((x) => x.status === 'up'),
    failed: items.some((x) => x.status === 'err'),
  };
}

/** Takes a photo with the computer's camera (phones open their own camera app instead) */
function CameraDialog({ onShot, onClose, onFallback }) {
  const video = useRef(null);
  const [stream, setStream] = useState(null);
  const [error, setError] = useState('');
  const [facing, setFacing] = useState('user');
  const [shot, setShot] = useState(null);   // { blob, url }

  useEffect(() => {
    let s; let stop = false;
    if (!navigator.mediaDevices?.getUserMedia) { onFallback(); return undefined; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((st) => { if (stop) { st.getTracks().forEach((x) => x.stop()); return; } s = st; setStream(st); if (video.current) video.current.srcObject = st; })
      .catch((err) => setError(err.name === 'NotAllowedError' ? t('Camera access was blocked. Allow the camera for this site in your browser’s settings, or choose a photo instead.') : t('No camera was found.')));
    return () => { stop = true; s?.getTracks().forEach((x) => x.stop()); };
  }, [facing, onFallback]);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, [onClose]);
  useEffect(() => () => shot && URL.revokeObjectURL(shot.url), [shot]);

  const take = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const canvas = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight });
    const ctx = canvas.getContext('2d');
    if (facing === 'user') { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }   // like a mirror, as it was on screen
    ctx.drawImage(v, 0, 0);
    canvas.toBlob((blob) => blob && setShot({ blob, url: URL.createObjectURL(blob) }), 'image/jpeg', 0.9);
  };
  const use = () => {
    const name = `Photo ${new Date().toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }).replace(/[/:]/g, '-')}.jpg`;
    onShot(new File([shot.blob], name, { type: 'image/jpeg' }));
    onClose();
  };

  return createPortal(
    <div className="cam-overlay" role="dialog" aria-modal="true" aria-label={t('Take a photo')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cam">
        <header><b>{t('Take a photo')}</b><button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close')}><Icon name="close" size={17} /></button></header>
        <div className="cam-view">
          {error ? <p className="cam-error">{error}</p>
            : shot ? <img src={shot.url} alt={t('Your photo')} />
              : <video ref={video} autoPlay playsInline muted className={facing === 'user' ? 'mirror' : ''} />}
          {!error && !stream && !shot && <span className="thinking cam-wait"><i /><i /><i /></span>}
        </div>
        <footer>
          {error ? <button type="button" className="btn primary" onClick={() => { onFallback(); onClose(); }}><Icon name="image" size={15} /> {t('Choose a photo')}</button>
            : shot ? <>
              <button type="button" className="btn" onClick={() => setShot(null)}><Icon name="undo" size={15} /> {t('Retake')}</button>
              <button type="button" className="btn primary" onClick={use}><Icon name="tick" size={15} /> {t('Use photo')}</button>
            </> : <>
              <button type="button" className="btn ghost" onClick={() => { setStream(null); setFacing((f) => (f === 'user' ? 'environment' : 'user')); }} title={t('Switch camera')}><Icon name="refresh" size={15} /></button>
              <button type="button" className="cam-shutter" onClick={take} disabled={!stream} aria-label={t('Take photo')} />
              <span style={{ width: 40 }} />
            </>}
        </footer>
      </div>
    </div>, document.body);
}

const touch = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/**
 * The message box for every chat.
 * onSend(text, fileIds) → true when sent (the box is then cleared). chatRef: the chat's id
 * (for a first private message: the person's id).
 */
export function ChatComposer({ kind, chatRef, onSend, disabled, placeholder, className = '', inputRef, autoFocus, onError, onCall }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [camera, setCamera] = useState(false);
  const [drag, setDrag] = useState(false);
  const files = useAttachments(kind, chatRef);
  const pick = useRef(null);
  const snap = useRef(null);
  const own = useRef(null);
  const box = inputRef || own;
  const add = (list) => list?.length && files.add(list, { onError });

  const ready = files.items.length > 0 && !files.busy;
  const canSend = !disabled && !sending && !files.busy && (text.trim() || files.ids.length);
  const send = async (e) => {
    e?.preventDefault();
    if (!canSend) return;
    setSending(true);
    try {
      if (await onSend(text.trim(), files.ids)) { setText(''); files.clear(); }
    } finally { setSending(false); box.current?.focus(); }
  };
  const openCamera = () => (touch() ? snap.current?.click() : setCamera(true));

  return (
    <form className={`gchat-compose has-files ${drag ? 'drag' : ''} ${className}`} onSubmit={send}
      onDragOver={(e) => { if (!disabled && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
      onDrop={(e) => { setDrag(false); if (disabled || !e.dataTransfer.files.length) return; e.preventDefault(); add(e.dataTransfer.files); }}>
      {files.items.length > 0 && (
        <div className="att-tray">
          {files.items.map((x) => (
            <span key={x.key} className={`att-item ${x.status}`} title={x.error || `${x.name} · ${sizeOf(x.size)}`}>
              {x.preview ? <img src={x.preview} alt="" /> : <span className="att-file"><Icon name={kindOf(x.type) === 'video' ? 'video' : kindOf(x.type) === 'audio' ? 'volume' : 'file'} size={16} /><em data-no-translate>{x.name}</em></span>}
              {x.status === 'up' && <span className="att-spin" aria-label={t('Uploading')} />}
              {x.status === 'err' && <span className="att-err">!</span>}
              <button type="button" onClick={() => files.remove(x.key)} aria-label={t('Remove {name}', { name: x.name })}><Icon name="close" size={11} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="cmp-row">
        <button type="button" className="icon-btn att-btn" onClick={() => pick.current?.click()} disabled={disabled} title={t('Attach files or pictures')} aria-label={t('Attach files or pictures')}><Icon name="clip" size={17} /></button>
        <button type="button" className="icon-btn att-btn" onClick={openCamera} disabled={disabled} title={t('Take a photo')} aria-label={t('Take a photo')}><Icon name="camera" size={17} /></button>
        {onCall && <button type="button" className="icon-btn att-btn" onClick={onCall} disabled={disabled} title={t('Start a video call (free, opens in a new tab)')} aria-label={t('Start a video call')}><Icon name="video" size={17} /></button>}
        <input ref={pick} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        <input ref={snap} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        <textarea ref={box} rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder || t('Message…')} maxLength={2000} aria-label={t('Message')}
          disabled={disabled} autoFocus={autoFocus}
          onPaste={(e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); add(f); } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <button className="btn primary" type="submit" disabled={!canSend} aria-label={t('Send')} title={files.busy ? t('Waiting for files to upload…') : t('Send')}>
          {files.busy ? <span className="att-spin small" /> : <Icon name="send" size={16} />}
        </button>
      </div>
      {drag && <div className="att-drop"><Icon name="upload" size={22} /> {t('Drop to attach')}</div>}
      {ready && files.failed && <p className="att-note">{t('Some files could not be added. Remove them to send the rest.')}</p>}
      {camera && <CameraDialog onShot={(f) => add([f])} onClose={() => setCamera(false)} onFallback={() => snap.current?.click()} />}
    </form>
  );
}

/** A picture shown big, over the page */
function Lightbox({ list, start, onClose }) {
  const [i, setI] = useState(start);
  const f = list[i];
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'ArrowRight') setI((n) => Math.min(list.length - 1, n + 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [list.length, onClose]);
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={f.name} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <img src={f.url} alt={f.name} />
      <div className="lightbox-bar">
        <span data-no-translate>{f.name}</span>
        {list.length > 1 && <span>{i + 1} / {list.length}</span>}
        <a className="icon-btn" href={`${f.url}&download`} download={f.name} aria-label={t('Download')} title={t('Download')}><Icon name="download" size={17} /></a>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close')}><Icon name="close" size={17} /></button>
      </div>
      {i > 0 && <button type="button" className="lightbox-nav prev" onClick={() => setI(i - 1)} aria-label={t('Previous')}><Icon name="chevron" size={22} /></button>}
      {i < list.length - 1 && <button type="button" className="lightbox-nav next" onClick={() => setI(i + 1)} aria-label={t('Next')}><Icon name="chevron" size={22} /></button>}
    </div>, document.body);
}

/** A picture that finishes loading at the bottom of a chat keeps the chat scrolled to the end */
function keepAtBottom(e) {
  const list = e.currentTarget.closest('.gchat-list');
  if (list && list.scrollHeight - list.scrollTop - list.clientHeight < e.currentTarget.clientHeight + 120) list.scrollTop = list.scrollHeight;
}

/** Web addresses in a message become links */
const URL_RX = /(https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?])/g;
export function linkify(text) {
  const parts = String(text).split(URL_RX);
  return parts.map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p.length > 60 ? `${p.slice(0, 57)}…` : p}</a> : p));
}

/** A free video call link (Jitsi Meet) for a chat */
export function newCallLink(name = 'Chat') {
  const slug = String(name).normalize('NFKD').replace(/[^\w]+/g, '').slice(0, 24) || 'Chat';
  const rand = [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `https://meet.jit.si/StudyPilot-${slug}-${rand}`;
}

// A message of only one to three emoji is shown big, without a bubble
const JUMBO = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*\s*){1,3}$/u;

/** A message's pictures, videos, audio and files, then its text */
export function MessageContent({ m }) {
  const [open, setOpen] = useState(null);
  const files = m.files || [];
  const call = (m.text || '').match(/https:\/\/meet\.jit\.si\/[\w-]+/)?.[0];
  const pics = files.filter((f) => kindOf(f.mimeType) === 'image');
  const rest = files.filter((f) => kindOf(f.mimeType) !== 'image');
  return (
    <>
      {pics.length > 0 && (
        <div className={`msg-pics n${Math.min(pics.length, 4)}`}>
          {pics.slice(0, 4).map((f, i) => (
            <button type="button" key={f.id} onClick={() => setOpen(i)} aria-label={t('Open picture {name}', { name: f.name })}
              style={pics.length === 1 && f.w ? { aspectRatio: `${f.w} / ${f.h}` } : undefined}>
              <img src={f.url} alt={f.name} loading="lazy" onLoad={keepAtBottom} />
              {i === 3 && pics.length > 4 && <span className="msg-more">+{pics.length - 4}</span>}
            </button>
          ))}
        </div>
      )}
      {rest.map((f) => {
        const k = kindOf(f.mimeType);
        if (k === 'video') return <video key={f.id} className="msg-video" src={f.url} controls preload="metadata" onLoadedMetadata={keepAtBottom} />;
        if (k === 'audio') return <audio key={f.id} className="msg-audio" src={f.url} controls preload="metadata" />;
        return (
          <a key={f.id} className="msg-file" href={f.mimeType === 'application/pdf' ? f.url : `${f.url}&download`} target="_blank" rel="noreferrer" download={f.mimeType === 'application/pdf' ? undefined : f.name}>
            <span className="msg-file-icon"><Icon name="file" size={18} /></span>
            <span className="msg-file-text"><b data-no-translate>{f.name}</b><em>{sizeOf(f.size)}{f.mimeType === 'application/pdf' ? ' · PDF' : ''}</em></span>
            <Icon name="download" size={15} />
          </a>
        );
      })}
      {m.text && <div className={`gchat-bubble ${JUMBO.test(m.text) ? 'jumbo' : ''}`} data-no-translate>{linkify(m.text)}</div>}
      {call && <a className="msg-call" href={call} target="_blank" rel="noopener noreferrer"><Icon name="video" size={16} /> {t('Join the video call')}</a>}
      {open !== null && <Lightbox list={pics} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}
