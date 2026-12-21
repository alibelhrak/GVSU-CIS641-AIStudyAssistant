/**
 * Full-screen focus view: the timer big, in the clock style and background the student picks
 * (remembered on this device). Controls fade out after a few seconds without moving the mouse.
 * Opened from the small timer (expand button) or the Focus timer panel. Esc closes it.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons.jsx';

const LOOK = 'sa-focus-look';
export const FACES = [
  { id: 'ring', label: 'Ring' },
  { id: 'flip', label: 'Flip clock' },
  { id: 'digital', label: 'Digital' },
  { id: 'watch', label: 'Watch' },
  { id: 'minimal', label: 'Minimal' },
];
export const SCENES = [
  { id: 'night', label: 'Night' },
  { id: 'paper', label: 'Paper' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'ocean', label: 'Ocean' },
  { id: 'forest', label: 'Forest' },
  { id: 'aurora', label: 'Aurora' },
];
const readLook = () => { try { return { face: 'ring', scene: 'night', seconds: true, ...JSON.parse(localStorage.getItem(LOOK) || '{}') }; } catch { return { face: 'ring', scene: 'night', seconds: true }; } };

const parts = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return { m: Math.floor(s / 60), s: s % 60 }; };
const pad = (n) => String(n).padStart(2, '0');

/* ---------- the clock faces ---------- */
function Ring({ left, total }) {
  const { m, s } = parts(left);
  const r = 46; const c = 2 * Math.PI * r;
  const p = total ? Math.min(1, Math.max(0, left / total)) : 1;
  return (
    <div className="ff-face ff-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs><linearGradient id="ffg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--ff-a)" /><stop offset="1" stopColor="var(--ff-b)" /></linearGradient></defs>
        <circle cx="50" cy="50" r={r} className="track" />
        <circle cx="50" cy="50" r={r} className="glow" stroke="url(#ffg)" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform="rotate(-90 50 50)" />
        <circle cx="50" cy="50" r={r} className="arc" stroke="url(#ffg)" strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform="rotate(-90 50 50)" />
      </svg>
      <div className="ff-digits"><span>{pad(m)}</span><i>:</i><span>{pad(s)}</span></div>
    </div>
  );
}

function FlipDigit({ d }) {
  return (
    <span className="ff-flipcard">
      <span className="ff-flip-num" key={d}>{d}</span>
      <span className="ff-flip-line" />
    </span>
  );
}
function Flip({ left }) {
  const { m, s } = parts(left);
  const mm = pad(m); const ss = pad(s);
  return (
    <div className="ff-face ff-flip">
      <span className="ff-flip-group">{[...mm].map((d, i) => <FlipDigit key={`m${i}`} d={d} />)}</span>
      <span className="ff-flip-colon"><i /><i /></span>
      <span className="ff-flip-group">{[...ss].map((d, i) => <FlipDigit key={`s${i}`} d={d} />)}</span>
    </div>
  );
}

function Digital({ left }) {
  const { m, s } = parts(left);
  return (
    <div className="ff-face ff-digital">
      <div className="ff-lcd">
        <span className="ghost" aria-hidden="true">88:88</span>
        <span className="on">{pad(m)}<i className={s % 2 ? 'dim' : ''}>:</i>{pad(s)}</span>
      </div>
    </div>
  );
}

/** A watch with a red disc that shrinks as the time runs out (60-minute dial, or the whole round if longer) */
function Watch({ left, total }) {
  const { m, s } = parts(left);
  const scale = Math.max(60 * 60000, total || 0);
  const frac = Math.min(0.9999, Math.max(0, left / scale));
  const a = frac * 2 * Math.PI;
  const R = 31;
  const x = 50 + R * Math.sin(a); const y = 50 - R * Math.cos(a);
  const sector = frac > 0 ? `M50 50 L50 ${50 - R} A${R} ${R} 0 ${frac > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)} Z` : '';
  const step = scale / 60000 / 12;
  return (
    <div className="ff-face ff-watch">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="48" className="bezel" />
        <circle cx="50" cy="50" r="44.5" className="dial" />
        {Array.from({ length: 60 }, (_, i) => {
          const t = (i / 60) * 2 * Math.PI; const big = i % 5 === 0;
          const r1 = big ? 41.5 : 43; const r2 = 44;
          return <line key={i} x1={50 + r1 * Math.sin(t)} y1={50 - r1 * Math.cos(t)} x2={50 + r2 * Math.sin(t)} y2={50 - r2 * Math.cos(t)} className={big ? 'tick big' : 'tick'} />;
        })}
        {Array.from({ length: 12 }, (_, i) => {
          const t = (i / 12) * 2 * Math.PI;
          return <text key={i} x={50 + 35.5 * Math.sin(t)} y={50 - 35.5 * Math.cos(t)} className="num">{Math.round(i * step)}</text>;
        })}
        {sector && <path d={sector} className="disc" />}
        <line x1="50" y1="50" x2={50 + 31 * Math.sin(a)} y2={50 - 31 * Math.cos(a)} className="hand" />
        <circle cx="50" cy="50" r="3.2" className="knob" />
      </svg>
      <div className="ff-watch-read">{pad(m)}:{pad(s)}</div>
    </div>
  );
}

function Minimal({ left, total }) {
  const { m, s } = parts(left);
  const p = total ? Math.min(1, Math.max(0, 1 - left / total)) : 0;
  return (
    <div className="ff-face ff-minimal">
      <div className="ff-min-digits">{m}<span>:{pad(s)}</span></div>
      <div className="ff-min-line"><i style={{ width: `${p * 100}%` }} /></div>
    </div>
  );
}
const FACE = { ring: Ring, flip: Flip, digital: Digital, watch: Watch, minimal: Minimal };

/* ---------- the full-screen view ---------- */
export default function FocusFull({ left, total, phase, paused, round, label, sub, color, onPause, onResume, onStop, onSkip, onStart, onClose, presetLabel }) {
  const [look, setLook] = useState(readLook);
  const [awake, setAwake] = useState(true);
  const [pick, setPick] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const timer = useRef(null);
  const box = useRef(null);
  // the latest actions, so the listeners below are set up once (the clock redraws twice a second)
  const act = useRef({});
  act.current = { phase, paused, onClose, onPause, onResume };
  const setL = (k, v) => { const n = { ...look, [k]: v }; setLook(n); try { localStorage.setItem(LOOK, JSON.stringify(n)); } catch { /* private mode */ } };

  // controls show on mouse move / touch, then fade (not while choosing a style)
  useEffect(() => {
    const wake = () => { setAwake(true); clearTimeout(timer.current); timer.current = setTimeout(() => setAwake(false), 3500); };
    wake();
    const key = (e) => {
      const a = act.current;
      if (e.key === 'Escape' && !document.fullscreenElement) a.onClose();
      else if (e.key === ' ' && (e.target === document.body || e.target === box.current)) { e.preventDefault(); if (a.phase === 'focus' || a.phase === 'break') (a.paused ? a.onResume : a.onPause)(); }
      wake();
    };
    window.addEventListener('mousemove', wake); window.addEventListener('touchstart', wake); window.addEventListener('keydown', key);
    const tick = setInterval(() => setClock(new Date()), 15_000);
    document.body.classList.add('no-scroll');
    return () => {
      clearTimeout(timer.current); clearInterval(tick);
      window.removeEventListener('mousemove', wake); window.removeEventListener('touchstart', wake); window.removeEventListener('keydown', key);
      document.body.classList.remove('no-scroll');
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const full = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else box.current?.requestFullscreen?.().catch(() => {});
  };
  const Face = FACE[look.face] || Ring;
  const show = awake || pick || paused || phase === 'ready' || phase === 'idle';

  return createPortal(
    <div ref={box} className={`ff ff-scene-${look.scene} ${show ? 'awake' : 'asleep'} ${phase} ${paused ? 'paused' : ''}`} style={{ '--ff-c': color || undefined }} role="dialog" aria-modal="true" aria-label="Focus timer, full screen">
      <div className="ff-top">
        <span className="ff-now">{clock.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="ff-icon" onClick={() => setPick(!pick)} aria-expanded={pick} title="Clock style and background"><Icon name="palette" size={18} /></button>
        {document.fullscreenEnabled && <button type="button" className="ff-icon" onClick={full} title="Fill the whole screen"><Icon name="expand" size={18} /></button>}
        <button type="button" className="ff-icon" onClick={onClose} title="Back (Esc)" aria-label="Close full screen"><Icon name="close" size={18} /></button>
      </div>

      <div className="ff-center">
        <div className="ff-phase">
          <span className="ff-tag">{phase === 'break' ? 'Break' : phase === 'ready' ? 'Break over' : phase === 'idle' ? 'Ready' : paused ? 'Paused' : 'Focus'}</span>
          <span className="ff-rounds" aria-label={`Round ${round}`}>{[1, 2, 3, 4].map((i) => <i key={i} className={i < ((round - 1) % 4) + 1 ? 'done' : i === ((round - 1) % 4) + 1 ? 'now' : ''} />)}</span>
        </div>
        <Face left={left} total={total} />
        <div className="ff-label" data-no-translate>{label}</div>
        {sub && <div className="ff-sub" data-no-translate>{sub}</div>}
      </div>

      <div className="ff-controls">
        {phase === 'idle' ? <button type="button" className="ff-btn main" onClick={onStart}><Icon name="play" size={18} /> Start focusing · {presetLabel}</button>
          : phase === 'ready' ? <button type="button" className="ff-btn main" onClick={onStart}><Icon name="play" size={18} /> Start round {round}</button>
            : (
              <>
                {paused ? <button type="button" className="ff-btn main" onClick={onResume}><Icon name="play" size={18} /> Resume</button>
                  : <button type="button" className="ff-btn main" onClick={onPause}><Icon name="pause" size={18} /> Pause</button>}
                {phase === 'break' && <button type="button" className="ff-btn" onClick={onSkip}>Skip break</button>}
              </>
            )}
        {phase !== 'idle' && <button type="button" className="ff-btn" onClick={onStop} title="The minutes so far are logged">Stop</button>}
      </div>

      {pick && (
        <div className="ff-picker" role="dialog" aria-label="Clock style and background">
          <div className="ff-pick-h">Clock style</div>
          <div className="ff-faces">
            {FACES.map((f) => {
              const F = FACE[f.id];
              return (
                <button key={f.id} type="button" className={`ff-face-btn ${look.face === f.id ? 'on' : ''}`} onClick={() => setL('face', f.id)} aria-pressed={look.face === f.id}>
                  <span className="ff-mini"><F left={(25 * 60 - 7) * 1000} total={25 * 60000} /></span>
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>
          <div className="ff-pick-h">Background</div>
          <div className="ff-scenes">
            {SCENES.map((sc) => (
              <button key={sc.id} type="button" className={`ff-scene-btn ff-scene-${sc.id} ${look.scene === sc.id ? 'on' : ''}`} onClick={() => setL('scene', sc.id)} aria-pressed={look.scene === sc.id} title={sc.label}>
                <span>{sc.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
