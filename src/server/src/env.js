/**
 * Cleans the settings before anything reads them. A key pasted into Render with spaces or line breaks around it,
 * or split over two lines, gives "Invalid character in header content" when it is sent. So:
 *  - every setting loses spaces and line breaks at the start and end;
 *  - API keys (names ending in _API_KEY or _ACCESS_KEY_ID / _SECRET_ACCESS_KEY) lose every space, line break and
 *    invisible character inside too: real keys never contain them.
 * Imported first by index.js. Only the setting's name is logged, never its value.
 */
const KEY = /(_API_KEY|_ACCESS_KEY_ID|_SECRET_ACCESS_KEY)$/;
const INSIDE = /[\s\u200B-\u200D\u2060\uFEFF]/g;

for (const [name, value] of Object.entries(process.env)) {
  if (typeof value !== 'string') continue;
  const clean = KEY.test(name) ? value.replace(INSIDE, '') : value.trim();
  if (clean !== value) {
    process.env[name] = clean;
    console.warn(`Setting ${name} had spaces, line breaks or invisible characters in it: they were removed. Paste it again in Render to be sure.`);
  }
}
