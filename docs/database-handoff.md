# Database and connections: handoff for a teammate's Claude

Read this file first, then `docs/chat-plan.md` (the chat feature plan). No secrets are written here. Never read, print or commit `.env.local` or `.deploy-key`.

## Stack and connection
- Postgres on Neon. The same database serves local development and the live site (Vercel).
- Code talks to it only from the server (Route Handlers, Server Components, Server Actions) through the `sql` tagged template in `src/lib/db.ts` (`@neondatabase/serverless`, `server-only`).
- Values always go through `${...}` (safe parameters). Never concatenate SQL. Never import `src/lib/db.ts` into client code. Never add an ORM or another client.
- Environment variables (names only; values live in `.env.local` and in Vercel):
  - `DATABASE_URL`: connection string. Server only, never `NEXT_PUBLIC_`.
  - `NEON_AUTH_COOKIE_SECRET`: signs the login cookie in `src/lib/session.ts`.
- `cacheComponents: true` is on: every Route Handler that reads fresh data starts with `await connection()` (from `next/server`). `export const dynamic` is not allowed.
- Route Handler dynamic params are a Promise in Next.js 16: `const { id } = await params`.

## Login (own system, not Neon Auth)
- Cookie `session` = HMAC-signed `<uid>.<expires>.<signature>`, httpOnly, 7 days. In `src/lib/session.ts`: `startSession(uid)`, `endSession()`, `currentUid()` (number or null) and `currentUser()`. People are identified by `users.uid` (usernames can repeat; login is by email).
- Passwords: `src/lib/password.ts` (`hashPassword`, `verifyPassword`, `validatePassword`, scrypt, 8-64 chars).
- Admin: `users.admin` boolean; `src/lib/admin.ts` `adminDelete(kind, request)` is behind `DELETE` on `/api/units` and `/api/posts`. `DELETE` is reserved for admin delete. Unlike uses `PATCH {UID, unlike:true}`.

## Tables (source of truth: the files in `db/`)
| Table | Files | Notes |
|---|---|---|
| `guestbook` | `001` | Leftover connection test. |
| `units` | `002`, `003`, `004`, `009_units_price` | Listings: `uid` (identity PK), `author` varchar(35), `date`, `title` (45), `body` (400), `hits`, `photo_count`, `tags` (comma-separated text), `contact` (55), `price` (lessons only, 0-9999, else null). Photos are files `public/photos/{uid}_{n}.avif`. |
| `posts` | `005_posts` | Notice board. Same shape as `units` without contact and photos. |
| `users` | `005_users`, `006_users_password_hash`, `007_users_avatar`, `009_users_uid` | `username` varchar(20) PK, `password_hash`, `phone`, `email`, `admin`, `avatar` (data URL), `uid` (numeric, in order of creation). |
| `likes` | `008_likes` | PK (`username`, `kind` = 'unit' or 'post', `post_uid`): one like per user. Helpers in `src/lib/likes.ts` (`likeOnce`, `unlikeOnce`). |
| `chats`, `messages` | `010_chats`, `013_chats_uid` | Chat feature (see `docs/chat-plan.md`). `chats`: `unit_uid`, `seller_uid`, `buyer_uid`, unique on (`unit_uid`, `buyer_uid`). `messages`: `chat_id`, `sender_uid`, `body`. |

## API routes (all in `src/app/api/`)
- `units`, `posts`: GET (includes `liked` for the current user), POST (login required; the author is always the session username), PATCH (like or unlike), DELETE (admin).
- `signup`, `login`, `me` (GET current user, DELETE logs out).
- `chats`, `chats/[id]/messages`: chat feature. Every request checks the login (401) and that the user is a participant (403).

## Changing the database
1. Add a new numbered file in `db/` (next number is `011_...`). Never edit a file that was already applied.
2. Apply it: `npm run db` (runs only files not yet recorded in the `_migrations` table, each in a transaction).
3. Inspect: `npm run db:show`, or `npm run db:show -- <table>`.
4. Apply the SQL before pushing code that depends on it: the live site uses the same database.

### Known problem on Shelly's machine
`npm run db` connects over port 5432 and is blocked by the network there. Workaround used so far: a temporary script in `scripts/` that uses `neon()` from `@neondatabase/serverless` with `requireDatabaseUrl()` from `scripts/env.mjs` (HTTPS), runs the SQL in `sql.transaction([...])` and inserts the file name into `_migrations`. Delete the temporary script afterwards. Another teammate's machine may be able to simply run `npm run db`.

## Working rules (from CLAUDE.md)
- Hebrew to the students; code, identifiers and commit messages in English.
- Before pushing: `npm run build` must pass. Then `git pull`, `git push origin main` (never `--force`). Every push to `main` deploys to Vercel.
- Two people must not edit the same file at once. `public/students.html` is the main UI and has the most conflicts: pull often.
