/**
 * Citations for papers in the library: APA 7, IEEE, MLA 9 and BibTeX.
 * A paper: { type, title, authors: [{ given, family }], year, venue, volume, issue, pages, publisher, doi, arxiv, url }
 */
const initials = (given = '') => given.split(/[\s-]+/).filter(Boolean).map((g) => `${g[0].toUpperCase()}.`).join(' ');
const sentence = (s = '') => s.replace(/\.$/, '');
const doiUrl = (p) => (p.doi ? `https://doi.org/${p.doi}` : p.url || '');

function apaAuthors(a) {
  const names = a.map((x) => (x.family ? `${x.family}${x.given ? `, ${initials(x.given)}` : ''}` : x.given));
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  if (names.length <= 20) return `${names.slice(0, -1).join(', ')}, & ${names.at(-1)}`;
  return `${names.slice(0, 19).join(', ')}, … ${names.at(-1)}`;
}
function ieeeAuthors(a) {
  const names = a.map((x) => `${initials(x.given)} ${x.family}`.trim());
  if (names.length > 6) return `${names[0]} et al.`;
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
}
function mlaAuthors(a) {
  if (!a.length) return '';
  const first = `${a[0].family}${a[0].given ? `, ${a[0].given}` : ''}`;
  if (a.length === 1) return first;
  if (a.length === 2) return `${first}, and ${a[1].given} ${a[1].family}`.trim();
  return `${first}, et al`;
}

export function apa(p) {
  const au = apaAuthors(p.authors || []);
  const yr = p.year ? `(${p.year})` : '(n.d.)';
  const vol = p.volume ? `, *${p.volume}*${p.issue ? `(${p.issue})` : ''}` : '';
  const pg = p.pages ? `, ${p.pages.replace(/--?/, '–')}` : '';
  const where = p.type === 'book' ? (p.publisher ? ` ${p.publisher}.` : '') : p.venue ? ` *${p.venue}*${vol}${pg}.` : '';
  const title = p.type === 'book' ? `*${sentence(p.title)}*` : sentence(p.title);
  return `${au ? `${au} ` : ''}${yr}. ${title}.${where}${doiUrl(p) ? ` ${doiUrl(p)}` : ''}`.replace(/\s+/g, ' ').trim();
}

export function ieee(p) {
  const au = ieeeAuthors(p.authors || []);
  const bits = [];
  if (p.venue) bits.push(p.type === 'conference' ? `in *Proc. ${p.venue}*` : `*${p.venue}*`);
  if (p.volume) bits.push(`vol. ${p.volume}`);
  if (p.issue) bits.push(`no. ${p.issue}`);
  if (p.pages) bits.push(`pp. ${p.pages.replace(/--?/, '–')}`);
  if (p.year) bits.push(String(p.year));
  if (p.doi) bits.push(`doi: ${p.doi}`);
  else if (p.arxiv) bits.push(`arXiv:${p.arxiv}`);
  return `${au ? `${au}, ` : ''}“${sentence(p.title)},” ${bits.join(', ')}.`.replace(/\s+/g, ' ').replace(/, \./, '.').trim();
}

export function mla(p) {
  const au = mlaAuthors(p.authors || []);
  const bits = [p.venue && `*${p.venue}*`, p.volume && `vol. ${p.volume}`, p.issue && `no. ${p.issue}`, p.year && String(p.year), p.pages && `pp. ${p.pages.replace(/--?/, '–')}`].filter(Boolean);
  return `${au ? `${au}. ` : ''}“${sentence(p.title)}.” ${bits.join(', ')}${bits.length ? '.' : ''}${doiUrl(p) ? ` ${doiUrl(p).replace(/^https:\/\//, '')}.` : ''}`.replace(/\s+/g, ' ').trim();
}

const bibEsc = (s = '') => String(s).replace(/([&%$#_{}])/g, '\\$1');
export function bibKey(p) {
  const fam = (p.authors?.[0]?.family || 'anon').normalize('NFKD').replace(/[^\w]/g, '').toLowerCase();
  const word = (p.title || '').toLowerCase().split(/\W+/).find((w) => w.length > 3 && !['with', 'from', 'that', 'this', 'towards', 'using'].includes(w)) || 'paper';
  return `${fam}${p.year || ''}${word}`;
}
export function bibtex(p) {
  const kind = { conference: 'inproceedings', book: 'book', chapter: 'incollection', thesis: 'phdthesis', preprint: 'misc' }[p.type] || 'article';
  const f = [
    ['title', `{${bibEsc(p.title)}}`],
    ['author', (p.authors || []).map((a) => `${bibEsc(a.family)}${a.given ? `, ${bibEsc(a.given)}` : ''}`).join(' and ')],
    [kind === 'inproceedings' || kind === 'incollection' ? 'booktitle' : kind === 'article' ? 'journal' : '', bibEsc(p.venue)],
    ['year', p.year || ''], ['volume', p.volume], ['number', p.issue], ['pages', (p.pages || '').replace(/[–-]+/, '--')],
    ['publisher', bibEsc(p.publisher || '')], ['doi', p.doi], ['url', p.doi ? '' : p.url],
    ...(p.arxiv ? [['eprint', p.arxiv], ['archivePrefix', 'arXiv']] : []),
  ].filter(([k, v]) => k && v);
  return `@${kind}{${bibKey(p)},\n${f.map(([k, v]) => `  ${k} = {${v}}`).join(',\n')}\n}`;
}

export const STYLES = [
  { id: 'apa', label: 'APA', fn: apa },
  { id: 'ieee', label: 'IEEE', fn: ieee },
  { id: 'mla', label: 'MLA', fn: mla },
  { id: 'bibtex', label: 'BibTeX', fn: bibtex },
];
/** Plain text (no *italics* marks) for copying */
export const plain = (s) => s.replace(/\*([^*]+)\*/g, '$1');
/** HTML with italics, for showing (and rich copy) */
export const asHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/\*([^*]+)\*/g, '<i>$1</i>');
