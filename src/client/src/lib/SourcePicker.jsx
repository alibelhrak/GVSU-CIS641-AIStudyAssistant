/**
 * "From what?" for the AI study tools (flashcards, practice exams): one of your pages (or one shared
 * with you), a file (PDF, PowerPoint, Word…, read in the browser) or pasted text.
 *
 *   const src = useSource(startNoteId);   <SourcePicker src={src} />   const { text, title, label } = await src.read();
 */
import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { useData } from './store.jsx';
import { readFile } from './fileReaders.js';
import { Icon } from '../icons.jsx';

export function useSource(startNote) {
  const [kind, setKind] = useState('page');   // page | file | text
  const [pages, setPages] = useState(null);
  const [pageId, setPageId] = useState(startNote || '');
  const [file, setFile] = useState(null);     // { name, text, info }
  const [reading, setReading] = useState(false);
  const [text, setText] = useState('');
  useEffect(() => {
    Promise.all([api.get('/notes').catch(() => []), api.get('/notes/shared').catch(() => [])])
      .then(([mine, shared]) => setPages([...mine.filter((n) => !n.db), ...shared.map((n) => ({ ...n, title: `${n.title || 'Untitled'}${n.owner ? ` (${n.owner})` : ''}` }))]));
  }, []);
  const page = pages?.find((p) => p.id === pageId);
  const ready = kind === 'page' ? Boolean(pageId) : kind === 'file' ? Boolean(file) && !reading : text.trim().length >= 40;
  const suggestedTitle = kind === 'page' ? (page?.title || '').replace(/ \([^)]*\)$/, '') : kind === 'file' ? (file?.name || '').replace(/\.\w+$/, '') : '';
  const read = async () => {
    if (kind === 'page') {
      if (!pageId) throw new Error('Choose a page');
      const n = await api.get(`/notes/${pageId}`);
      return { text: n.markdown || n.text || '', title: n.title || 'Untitled', label: `Page: ${n.title || 'Untitled'}` };
    }
    if (kind === 'file') {
      if (!file) throw new Error('Choose a file');
      return { text: file.text, title: file.name.replace(/\.\w+$/, ''), label: `File: ${file.name}` };
    }
    return { text, title: '', label: 'Pasted text' };
  };
  return { kind, setKind, pages, pageId, setPageId, file, setFile, reading, setReading, text, setText, ready, read, suggestedTitle };
}

export function SourcePicker({ src }) {
  const { notify } = useData();
  const input = useRef(null);
  const pick = async (f) => {
    if (!f) return;
    src.setReading(true);
    try {
      const [a] = await readFile(f);
      if (a.type !== 'text') throw new Error(`${f.name} has no text to read (a picture or a scanned PDF).`);
      src.setFile({ name: f.name, text: a.text, info: a.info });
    } catch (err) { notify(err.message); } finally { src.setReading(false); }
  };
  return (
    <>
      <div className="seg fc-src" role="tablist">
        {[['page', 'note', 'A page'], ['file', 'file', 'A file'], ['text', 'text', 'Paste text']].map(([id, icon, label]) => (
          <button key={id} type="button" role="tab" aria-selected={src.kind === id} className={src.kind === id ? 'on' : ''} onClick={() => src.setKind(id)}><Icon name={icon} size={15} /> {label}</button>
        ))}
      </div>
      {src.kind === 'page' && (
        <label className="fc-field">Page
          <select value={src.pageId} onChange={(e) => src.setPageId(e.target.value)}>
            <option value="">{src.pages ? 'Choose a page…' : 'Loading…'}</option>
            {(src.pages || []).map((p) => <option key={p.id} value={p.id}>{p.icon ? `${p.icon} ` : ''}{p.title || 'Untitled'}</option>)}
          </select>
        </label>
      )}
      {src.kind === 'file' && (
        <button type="button" className={`fc-drop ${src.file ? 'has' : ''}`} onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
          <Icon name={src.file ? 'file' : 'upload'} size={22} />
          {src.reading ? <span>Reading…</span> : src.file ? <span><b data-no-translate>{src.file.name}</b><em>{src.file.info} · {Math.round(src.file.text.length / 1000)}k characters</em></span>
            : <span><b>Choose or drop a file</b><em>PDF, PowerPoint, Word, Excel, text…</em></span>}
          <input ref={input} type="file" hidden accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.rtf,.odt,.odp" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
        </button>
      )}
      {src.kind === 'text' && (
        <textarea className="fc-paste" rows={7} value={src.text} onChange={(e) => src.setText(e.target.value)} placeholder="Paste lecture notes, a paper abstract, a chapter…" />
      )}
    </>
  );
}

/** Seconds since `on` became true (for "Writing questions… 12s") */
export function useSeconds(on) {
  const [s, setS] = useState(0);
  useEffect(() => { if (!on) { setS(0); return undefined; } const t0 = Date.now(); const t = setInterval(() => setS(Math.round((Date.now() - t0) / 1000)), 1000); return () => clearInterval(t); }, [on]);
  return s;
}
