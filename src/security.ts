// Shared security rules — one place, applied at every save boundary.
// Rules:
// 1. User text is sanitized before it is stored/rendered (strip <, > and
//    control characters) so markup typed into a name/field can never become
//    an element later (print views, CSV exports, other users' screens).
// 2. Session storage never holds credentials: stonexa-session-v1 stores only
//    { loggedIn, role, language, page } (see App.tsx) — never password/email.
// 3. Permission checks stay central: canDo(role, page, action) in data.ts.
// NOTE (demo app): these are client-side guardrails only and are bypassable;
// real authentication/authorization must live on a server (e.g. httpOnly
// session cookie). Never put real secrets in localStorage.
export function sanitizeText(v: string): string {
  // eslint-disable-next-line no-control-regex -- intentionally strips control characters
  return v.replace(/[<>\u0000-\u001f]/g, "").trim();
}
