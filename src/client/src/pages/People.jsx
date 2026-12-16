/**
 * People (like GroupMe): your profile, people you may know from your school, and your contacts.
 * /people shows the list; /people/:id shows one person's profile.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useData } from '../lib/store.jsx';
import { t } from '../lib/i18n.jsx';
import { Icon } from '../icons.jsx';
import { Face } from './NoteShare.jsx';
import { AvatarPicker } from '../lib/avatar.jsx';

/** Profile backgrounds: gradients, or the student's own wide picture */
const COVER_BG = {
  ocean: 'linear-gradient(135deg,#2193b0,#6dd5ed)', sunset: 'linear-gradient(120deg,#f6d365,#fda085,#f093fb)',
  aurora: 'linear-gradient(120deg,#84fab0,#8fd3f4,#a6c1ee,#fbc2eb)', forest: 'linear-gradient(135deg,#134e5e,#71b280)',
  grape: 'linear-gradient(135deg,#7f53ac,#647dee)', laker: 'linear-gradient(135deg,#0032a0,#00a3e0)',
  peach: 'linear-gradient(135deg,#ffecd2,#fcb69f)', night: 'linear-gradient(135deg,#0f2027,#203a43,#2c5364)',
};
const coverStyle = (c) => (c?.startsWith('data:') ? { backgroundImage: `url(${c})` }
  : COVER_BG[c] ? { background: COVER_BG[c] } : c === 'picture' ? { background: 'linear-gradient(135deg,var(--accent-soft),var(--surface-2))' } : null);

/** A wide background picture made in the browser: 1500 x 500, at most about 380 KB */
async function widePicture(file) {
  if (!file.type.startsWith('image/')) throw new Error(t('Choose a picture (JPG, PNG, WebP or GIF).'));
  if (file.size > 25 * 1024 * 1024) throw new Error(t('That picture is too big (over 25 MB).'));
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(t('That file could not be opened as a picture.')));
      i.src = url;
    });
    const W = 1500; const H = 500;
    const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const sw = W / scale; const sh = H / scale;
    const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, W, H);
    for (const q of [0.82, 0.7, 0.55, 0.4]) {
      let data = canvas.toDataURL('image/webp', q);
      if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', q);
      if (data.length <= 380_000) return data;
    }
    throw new Error(t('That picture is too big. Try another one.'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function CoverBand({ cover, tall }) {
  const st = coverStyle(cover);
  return <div className={`cover-band ${tall ? 'tall' : ''} ${st ? '' : 'empty'}`} style={st || undefined} aria-hidden="true" />;
}

export default function People() {
  const { id } = useParams();
  return id ? <Profile id={id} key={id} /> : <PeopleHome />;
}

/**
 * Makes a whole box open a profile: a click anywhere that isn't a button or link inside it,
 * or Enter / Space when the box has keyboard focus.
 */
function useOpenProfile(id, enabled = true) {
  const navigate = useNavigate();
  if (!enabled) return {};
  const go = () => navigate(`/people/${id}`);
  return {
    role: 'link', tabIndex: 0, 'data-clickable': '',
    onClick: (e) => { if (!e.target.closest('button, a, input, select, textarea, label')) go(); },
    onKeyDown: (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); go(); } },
  };
}

const meta = (p) => [p.major, p.year, p.school].filter(Boolean).join(' · ');

/** The button that adds, accepts, or shows the state of a contact request */
function AddButton({ person, onChange, big }) {
  const { notify } = useData();
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setBusy(true);
    try { const r = await fn(); onChange?.(r.status); window.dispatchEvent(new Event('sa-inbox')); } catch (err) { notify(err.message); } finally { setBusy(false); }
  };
  const cls = `btn ${big ? '' : 'sm'}`;
  if (person.status === 'contact') return <span className="role-chip"><Icon name="tick" size={12} /> {t('Contact')}</span>;
  if (person.status === 'outgoing') {
    return <button type="button" className={cls} disabled={busy} title={t('Cancel the request')} onClick={() => run(() => api.del(`/people/${person.id}`))}>{t('Requested')}</button>;
  }
  if (person.status === 'incoming') {
    return (
      <span className="people-actions">
        <button type="button" className={`${cls} primary`} disabled={busy} onClick={() => run(() => api.post(`/people/${person.id}/accept`))}><Icon name="tick" size={14} /> {t('Accept')}</button>
        <button type="button" className={cls} disabled={busy} onClick={() => run(() => api.del(`/people/${person.id}`))}>{t('Decline')}</button>
      </span>
    );
  }
  return <button type="button" className={`${cls} primary`} disabled={busy} onClick={() => run(() => api.post(`/people/${person.id}/add`, person.byEmail ? { email: person.byEmail } : {}))}><Icon name="plus" size={14} /> {t('Add')}</button>;
}

function PersonCard({ person, onChange, onHide }) {
  const open = useOpenProfile(person.id);
  return (
    <div className={`person-card ${coverStyle(person.cover) ? 'with-cover' : ''}`} {...open} aria-label={person.name}>
      <CoverBand cover={person.cover} />
      {onHide && <button type="button" className="icon-btn person-hide" onClick={onHide} aria-label={t('Hide this suggestion')} title={t('Hide this suggestion')}><Icon name="close" size={13} /></button>}
      <Link to={`/people/${person.id}`} className="person-link">
        <Face person={person} size={64} />
        <b data-no-translate>{person.name}</b>
        {meta(person) && <span className="muted person-meta" data-no-translate>{meta(person)}</span>}
        {person.reason && <span className="person-reason" data-no-translate>{person.reason}</span>}
      </Link>
      <AddButton person={person} onChange={onChange} />
    </div>
  );
}

function PersonRow({ person, onChange, children }) {
  return (
    <div className="share-row person-row" {...useOpenProfile(person.id, !(person.byEmail && person.status === 'none'))} aria-label={person.name}>
      <Link to={person.byEmail && person.status === 'none' ? '#' : `/people/${person.id}`} onClick={(e) => { if (person.byEmail && person.status === 'none') e.preventDefault(); }} className="person-row-link">
        <Face person={person} size={36} />
        <span className="share-who"><b data-no-translate>{person.name}</b><span className="muted" data-no-translate>{meta(person) || person.byEmail || person.email || ''}</span></span>
      </Link>
      {children || <AddButton person={person} onChange={onChange} />}
    </div>
  );
}

const HIDE_KEY = 'sa-people-hidden';
const readHidden = () => { try { return JSON.parse(localStorage.getItem(HIDE_KEY) || '[]'); } catch { return []; } };

function PeopleHome() {
  const { user } = useAuth();
  const openMine = useOpenProfile(user.id);
  const [mine, setMine] = useState(null);
  const [sugg, setSugg] = useState(null);
  const [lists, setLists] = useState({ contacts: [], incoming: [], outgoing: [] });
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const [hidden, setHidden] = useState(readHidden);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => Promise.all([
    api.get('/people/me').then(setMine),
    api.get('/people/suggestions').then(setSugg),
    api.get('/people/contacts').then(setLists),
  ]).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setFound(null); return undefined; }
    const timer = setTimeout(() => api.get(`/people/search?q=${encodeURIComponent(text)}`).then(setFound).catch(() => setFound([])), 250);
    return () => clearTimeout(timer);
  }, [q]);

  // After adding or answering, move the person to the right list
  const changed = (person) => (status) => {
    const p = { ...person, status };
    setSugg((s) => s && { ...s, people: s.people.map((x) => (x.id === p.id ? p : x)) });
    setFound((f) => f && f.map((x) => (x.id === p.id ? p : x)));
    setLists((l) => {
      const rest = { contacts: l.contacts.filter((x) => x.id !== p.id), incoming: l.incoming.filter((x) => x.id !== p.id), outgoing: l.outgoing.filter((x) => x.id !== p.id) };
      if (status === 'contact') rest.contacts = [...rest.contacts, p].sort((a, b) => a.name.localeCompare(b.name));
      if (status === 'outgoing') rest.outgoing = [...rest.outgoing, p];
      return rest;
    });
  };
  const hide = (id) => { const next = [...hidden, id].slice(-300); setHidden(next); try { localStorage.setItem(HIDE_KEY, JSON.stringify(next)); } catch { /* private mode */ } };
  const shown = (sugg?.people || []).filter((p) => !hidden.includes(p.id));

  return (
    <div className="view people">
      {error && <p className="error-box">{error}</p>}
      {mine && (editing
        ? <ProfileForm mine={mine} onDone={(next) => { if (next) setMine(next); setEditing(false); }} />
        : (
          <section className={`panel me-card ${coverStyle(mine.profile.cover) ? 'with-cover' : ''}`} {...openMine} aria-label={t('Your profile')}>
            <CoverBand cover={mine.profile.cover} />
            <Face person={{ ...user, id: user.id }} size={72} ring="var(--surface)" />
            <div className="me-text">
              <b data-no-translate>{user.name}</b>
              <span className="muted" data-no-translate>{meta({ ...mine.profile, school: mine.profile.school || mine.org?.name }) || t('Add your major and year so classmates recognize you.')}</span>
              {mine.profile.bio && <p data-no-translate>{mine.profile.bio}</p>}
              <span className="note">{mine.org
                ? (mine.profile.discoverable ? t('People at {school} can find you.', { school: mine.org.name }) : t('Hidden: only your contacts and group members can see your profile.'))
                : t('Your email isn’t a school email, so people find you through study groups and mutual contacts.')}</span>
            </div>
            <span className="people-actions">
              <Link className="btn sm" to={`/people/${user.id}`}>{t('View')}</Link>
              <button type="button" className="btn sm" onClick={() => setEditing(true)}><Icon name="pencil" size={14} /> {t('Edit profile')}</button>
            </span>
          </section>
        ))}

      {lists.incoming.length > 0 && (
        <section className="panel">
          <h3 className="card-title"><Icon name="mail" size={17} /> {t('Requests')} <span className="muted">{lists.incoming.length}</span></h3>
          {lists.incoming.map((p) => <PersonRow key={p.id} person={p} onChange={changed(p)} />)}
        </section>
      )}

      <div className="people-search">
        <Icon name="search" size={16} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={mine?.org ? t('Search people at {school}, or type an email', { school: mine.org.name }) : t('Search your contacts, or type an email')} aria-label={t('Search people')} />
      </div>
      {found && (
        <section className="panel">
          <h3 className="card-title"><Icon name="search" size={17} /> {t('Results')}</h3>
          {found.length ? found.map((p) => <PersonRow key={p.id} person={p} onChange={changed(p)} />)
            : <p className="muted">{t('No one found. Try their full school email.')}</p>}
        </section>
      )}

      <section className="panel">
        <h3 className="card-title"><Icon name="spark" size={17} /> {t('People you may know')}</h3>
        {sugg === null ? <div className="skeleton" style={{ height: 180 }} />
          : shown.length ? <div className="people-grid">{shown.map((p) => <PersonCard key={p.id} person={p} onChange={changed(p)} onHide={() => hide(p.id)} />)}</div>
            : <p className="muted">{sugg.org ? t('No suggestions right now. When more people from {school} join, they show up here.', { school: sugg.org.name }) : t('No suggestions yet. Join a study group or add a contact, and people they know show up here.')}</p>}
      </section>

      <section className="panel">
        <h3 className="card-title"><Icon name="users" size={17} /> {t('Contacts')} <span className="muted">{lists.contacts.length}</span></h3>
        {lists.contacts.length ? lists.contacts.map((p) => <PersonRow key={p.id} person={p} onChange={changed(p)}><Link className="btn sm" to={`/people/${p.id}`}>{t('Profile')}</Link></PersonRow>)
          : <p className="muted">{t('No contacts yet. Add people above: when they accept, you can see each other’s email and invite each other to study groups.')}</p>}
        {lists.outgoing.length > 0 && (
          <>
            <p className="side-label">{t('Sent requests')}</p>
            {lists.outgoing.map((p) => <PersonRow key={p.id} person={p} onChange={changed(p)} />)}
          </>
        )}
      </section>

      <Blocked />
    </div>
  );
}

function Blocked() {
  const [list, setList] = useState(null);
  const { notify } = useData();
  const open = (e) => { if (e.target.open && list === null) api.get('/people/blocked').then(setList).catch(() => setList([])); };
  const unblock = async (b) => {
    try { await api.del(`/people/${b.id}/block`); setList((l) => l.filter((x) => x.id !== b.id)); notify(t('{name} is unblocked', { name: b.name })); } catch (err) { notify(err.message); }
  };
  return (
    <details className="people-blocked" onToggle={open}>
      <summary className="muted"><Icon name="shield" size={14} /> {t('Blocked people')}</summary>
      {list === null ? null : list.length ? list.map((b) => (
        <div key={b.id} className="share-row"><Face person={b} size={30} /><span className="share-who"><b data-no-translate>{b.name}</b></span>
          <button type="button" className="btn sm" onClick={() => unblock(b)}>{t('Unblock')}</button></div>
      )) : <p className="note">{t('You haven’t blocked anyone.')}</p>}
    </details>
  );
}

function ProfileForm({ mine, onDone }) {
  const { setUser } = useAuth();
  const { notify } = useData();
  const [f, setF] = useState(mine.profile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await api.patch('/people/me', f);
      if (r.user) setUser(r.user);
      notify(t('Profile saved'));
      onDone({ ...mine, profile: { ...mine.profile, ...r.profile } });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="panel profile-form" onSubmit={save}>
      <h3 className="card-title"><Icon name="user" size={17} /> {t('Your profile')}</h3>
      <div className="cover-edit">
        <CoverBand cover={f.cover} tall />
        <div className="cover-edit-pic"><AvatarPicker flash={(m) => notify(m)} /></div>
      </div>
      <div className="cover-pick">
        <span className="cover-pick-label">{t('Background')}</span>
        <button type="button" className={`cover-swatch none ${!f.cover ? 'on' : ''}`} onClick={() => setF({ ...f, cover: '' })} title={t('No background')} aria-label={t('No background')}><Icon name="close" size={13} /></button>
        {mine.covers.map((c) => <button key={c} type="button" className={`cover-swatch ${f.cover === c ? 'on' : ''}`} style={{ background: COVER_BG[c] }} onClick={() => setF({ ...f, cover: c })} aria-label={c} title={c} />)}
        <label className="btn sm cover-upload"><Icon name="image" size={14} /> {t('Upload photo')}
          <input type="file" accept="image/*" hidden onChange={async (e) => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (!file) return;
            try { setF({ ...f, cover: await widePicture(file) }); } catch (err) { setError(err.message); }
          }} />
        </label>
      </div>
      <p className="note">{t('Your name is changed in Settings → Account. The background is saved when you press Save.')}</p>
      <div className="grid-fields">
        <label>{t('Major')}<input value={f.major} onChange={set('major')} maxLength={80} placeholder={t('e.g. Computer Science')} /></label>
        <label>{t('Year')}
          <select value={f.year} onChange={set('year')}>
            {mine.years.map((y) => <option key={y} value={y}>{y ? t(y) : t('Not shown')}</option>)}
          </select>
        </label>
        <label>{t('School')}<input value={f.school} onChange={set('school')} maxLength={80} placeholder={mine.org?.name || t('e.g. Grand Valley State University')} /></label>
      </div>
      <label>{t('About you')}<textarea value={f.bio} onChange={set('bio')} maxLength={300} rows={3} placeholder={t('What you study, what you’re looking for in a study partner…')} /></label>
      <span className="note">{f.bio.length}/300</span>
      <label className="check-row"><input type="checkbox" checked={f.discoverable} onChange={set('discoverable')} />
        <span><b>{mine.org ? t('Let people at {school} find me', { school: mine.org.name }) : t('Let contacts of my contacts find me')}</b><span className="muted">{t('Off: only your contacts and study group members can see your profile.')}</span></span></label>
      <label className="check-row"><input type="checkbox" checked={f.showCourses} onChange={set('showCourses')} />
        <span><b>{t('Show my course codes on my profile')}</b><span className="muted">{t('Helps classmates find you (“In CIS 641 with you”). Only codes and names, never your tasks or grades.')}</span></span></label>
      {error && <p className="error-box">{error}</p>}
      <span className="people-actions">
        <button type="submit" className="btn primary" disabled={busy}>{t('Save')}</button>
        <button type="button" className="btn" onClick={() => onDone(null)}>{t('Cancel')}</button>
      </span>
    </form>
  );
}

function Profile({ id }) {
  const { user } = useAuth();
  const { notify } = useData();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [groups, setGroups] = useState([]);
  const [menu, setMenu] = useState(false);
  const self = id === user.id;

  useEffect(() => {
    if (self) {
      api.get('/people/me').then((m) => setP({ id: m.id, name: m.name, avatar: m.avatar, email: m.email, ...m.profile, cover: m.profile.cover, school: m.profile.school || m.org?.name || '', org: m.org?.name || '', self: true, groups: [], courses: [], mutual: { count: 0, people: [] } })).catch((err) => setError(err.message));
    } else {
      api.get(`/people/${id}`).then(setP).catch((err) => setError(err.message));
      api.get('/groups').then(setGroups).catch(() => {});
    }
  }, [id, self]);

  const invite = async (g) => {
    try {
      await api.post(`/groups/${g.id}/members`, { email: p.email });
      notify(t('Invitation sent. {name} joins {group} if they accept.', { name: p.name.split(' ')[0], group: g.name }));
      setMenu(false);
    } catch (err) { notify(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(t('Remove {name} from your contacts?', { name: p.name }))) return;
    try { await api.del(`/people/${p.id}`); setP({ ...p, status: 'none', email: p.groups.length ? p.email : undefined }); } catch (err) { notify(err.message); }
  };
  const block = async () => {
    if (!window.confirm(t('Block {name}? You won’t see each other in People, and they can’t add you. They are not told.', { name: p.name }))) return;
    try { await api.post(`/people/${p.id}/block`); notify(t('{name} is blocked. You can unblock them at the bottom of the People page.', { name: p.name })); navigate('/people'); } catch (err) { notify(err.message); }
  };

  if (error) return <div className="view"><p className="error-box">{error}</p><Link to="/people" className="btn">{t('Back to People')}</Link></div>;
  if (!p) return <div className="view"><div className="skeleton" style={{ height: 260 }} /></div>;
  const notIn = groups.filter((g) => !p.groups.some((x) => x.id === g.id));

  return (
    <div className="view people">
      <Link to="/people" className="btn ghost sm people-back"><Icon name="back" size={14} /> {t('People')}</Link>
      {params.get('request') && p.status === 'incoming' && <p className="note">{t('{name} wants to add you.', { name: p.name })}</p>}
      <section className={`panel profile-card ${coverStyle(p.cover) ? 'with-cover' : ''}`}>
        <CoverBand cover={p.cover} tall />
        <Face person={p} size={112} ring="var(--surface)" />
        <h2 data-no-translate>{p.name}</h2>
        {meta(p) && <p className="muted" data-no-translate>{meta(p)}</p>}
        {p.email && <p className="muted" data-no-translate><Icon name="mail" size={13} /> {p.email}</p>}
        {!p.self && (
          <div className="people-actions">
            <AddButton person={p} big onChange={(status) => setP({ ...p, status })} />
            <Link className="btn" to={`/messages/new/${p.id}`}><Icon name="mail" size={15} /> {t('Message')}</Link>
            {p.email && notIn.length > 0 && (
              <span className="menu-wrap">
                <button type="button" className="btn" onClick={() => setMenu((m) => !m)}><Icon name="users" size={15} /> {t('Invite to a group')}</button>
                {menu && (
                  <span className="people-menu" role="menu">
                    {notIn.map((g) => <button key={g.id} type="button" role="menuitem" onClick={() => invite(g)}><span className="dot" style={{ background: g.color }} /> <span data-no-translate>{g.name}</span></button>)}
                  </span>
                )}
              </span>
            )}
            {p.status === 'contact' && <button type="button" className="btn ghost" onClick={remove}>{t('Remove')}</button>}
            <button type="button" className="btn ghost" onClick={block} title={t('Block')}><Icon name="shield" size={15} /> {t('Block')}</button>
          </div>
        )}
        {p.self && <p className="note">{t('This is how classmates see your profile.')} <Link to="/people">{t('Edit it on the People page.')}</Link></p>}
      </section>

      {p.bio && <section className="panel"><h3 className="card-title"><Icon name="user" size={17} /> {t('About')}</h3><p className="profile-bio" data-no-translate>{p.bio}</p></section>}

      {(p.groups.length > 0 || p.mutual.count > 0) && (
        <section className="panel">
          <h3 className="card-title"><Icon name="users" size={17} /> {t('In common')}</h3>
          {p.groups.map((g) => <Link key={g.id} to={`/groups/${g.id}`} className="share-row"><span className="dot" style={{ background: g.color }} /><span data-no-translate>{g.name}</span></Link>)}
          {p.mutual.count > 0 && (
            <div className="mutual">
              <span className="faces">{p.mutual.people.map((m) => <Link key={m.id} to={`/people/${m.id}`}><Face person={m} size={26} /></Link>)}</span>
              <span className="muted">{p.mutual.count === 1 ? t('1 mutual contact') : t('{n} mutual contacts', { n: p.mutual.count })}</span>
            </div>
          )}
        </section>
      )}

      {p.courses.length > 0 && (
        <section className="panel">
          <h3 className="card-title"><Icon name="book" size={17} /> {t('Courses')}</h3>
          <div className="course-chips">{p.courses.map((c) => <span key={c.code + c.name} className={`chip ${c.shared ? 'on' : ''}`} title={c.shared ? t('You take this too') : c.name} data-no-translate>{c.code}{c.shared ? ' ✓' : ''}</span>)}</div>
        </section>
      )}
    </div>
  );
}
