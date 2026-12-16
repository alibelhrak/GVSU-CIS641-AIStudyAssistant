/**
 * The school (organization) of a student, from their verified email address.
 * mail.gvsu.edu and gvsu.edu are the same school. Personal email providers are not a school.
 */
const PERSONAL = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.net', 'gmx.de', 'mail.com',
  'yandex.com', 'yandex.ru', 'zoho.com', 'qq.com', '163.com', '126.com', 'naver.com', 'hey.com', 'fastmail.com', 'tutanota.com',
  'web.de', 'orange.fr', 'free.fr', 'laposte.net', 'hotmail.fr', 'yahoo.fr', 'outlook.fr', 'live.fr', 'example.com', 'test.com']);
const SECOND = new Set(['ac', 'edu', 'co', 'com', 'org', 'gov', 'net', 'sch']);
const NAMES = {
  'gvsu.edu': 'Grand Valley State University', 'umich.edu': 'University of Michigan', 'msu.edu': 'Michigan State University',
  'wmich.edu': 'Western Michigan University', 'cmich.edu': 'Central Michigan University', 'ferris.edu': 'Ferris State University',
  'calvin.edu': 'Calvin University', 'grcc.edu': 'Grand Rapids Community College', 'wayne.edu': 'Wayne State University',
  'mtu.edu': 'Michigan Technological University', 'oakland.edu': 'Oakland University', 'emich.edu': 'Eastern Michigan University',
};

/** { key: 'gvsu.edu', name: 'Grand Valley State University' }, or null for gmail.com and the like */
export function orgOf(email) {
  const domain = String(email || '').toLowerCase().split('@')[1] || '';
  if (!domain || PERSONAL.has(domain) || !domain.includes('.')) return null;
  const parts = domain.split('.');
  const key = parts.length >= 3 && parts.at(-1).length === 2 && SECOND.has(parts.at(-2)) ? parts.slice(-3).join('.') : parts.slice(-2).join('.');
  if (PERSONAL.has(key)) return null;
  return { key, name: NAMES[key] || key };
}

/** Matches every email address at that school (any sub-domain) */
export const orgRegex = (key) => new RegExp(`@([a-z0-9-]+\\.)*${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
