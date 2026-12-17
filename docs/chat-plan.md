# תכנון: צ'אט בין מוכר לקונה / מורה לתלמיד

## Context
היום הכפתור "צור קשר" בכרטיס רק מציג טוסט עם האימייל או הטלפון של המפרסם (`public/students.html:596`). הצוות רוצה שקונה ומוכר (או תלמיד ומורה) יוכלו לדבר ישירות באתר, בצ'אט פרטי שקשור למודעה מסוימת. המשתמשים כבר מתחברים (cookie `session`, `src/lib/session.ts`), כך שאפשר לדעת מי שולח כל הודעה.

התוצאה: לוחצים "צור קשר" ונפתח צ'אט עם המפרסם על המודעה הזו. בדף "ההודעות שלי" רואים את כל השיחות. ההודעות נשמרות במסד הנתונים, ושני הצדדים רואים אותן.

## החלטות (MVP ליום אחד)
- **שיחה = מודעה אחת + שני משתמשים** (המפרסם והפונה). אם פונים שוב לאותה מודעה, ממשיכים את אותה שיחה.
- **רענון כל 3 שניות (polling)** במקום WebSocket. זה פשוט ועובד ב-Vercel בלי שרת נוסף.
- **רק משתמש מחובר** יכול לפתוח צ'אט, ורק שני המשתתפים בשיחה רואים אותה. השרת בודק את זה בכל בקשה.
- אי אפשר לפתוח צ'אט עם עצמך (על מודעה שאת פרסמת).
- טקסט בלבד, עד 500 תווים. בלי תמונות ובלי "נקרא/לא נקרא" בגרסה הראשונה.

## איך מחברים את הצ'אט למסד הנתונים (הסבר)
המסד הוא Postgres ב-Neon, ואותו מסד משרת גם את המחשב שלנו וגם את האתר החי. החיבור עובד בשלוש שכבות:

1. **טבלאות (קובץ SQL חדש ב-`db/`)**: מגדירים איפה נשמרות השיחות וההודעות. מריצים אותו פעם אחת (`npm run db`, או הסקריפט החלופי דרך HTTPS שעובד מהמחשב הזה), ואז הטבלאות קיימות במסד לתמיד.
2. **Route Handlers בשרת (`src/app/api/...`)**: רק הם מדברים עם המסד, דרך `sql` מ-`src/lib/db.ts`. הדפדפן אף פעם לא ניגש למסד ישירות, וכתובת המסד (`DATABASE_URL`) נשארת בשרת.
3. **הדף בדפדפן (`public/chat.html`)**: קורא ל-API עם `fetch` (למשל `GET /api/chats/5/messages`). השרת מזהה מי המשתמש לפי ה-cookie, בודק שהוא משתתף בשיחה, ומחזיר JSON.

### שלב 1: הטבלאות (`db/010_chats.sql`)
```sql
create table if not exists chats (
  id integer generated always as identity primary key,
  unit_uid integer not null references units(uid) on delete cascade,
  seller varchar(20) not null,        -- the listing's author
  buyer  varchar(20) not null,        -- the user who clicked "contact"
  created_at timestamptz not null default now(),
  unique (unit_uid, buyer)
);
create table if not exists messages (
  id integer generated always as identity primary key,
  chat_id integer not null references chats(id) on delete cascade,
  sender varchar(20) not null,
  body varchar(500) not null,
  sent_at timestamptz not null default now()
);
create index if not exists messages_chat_idx on messages (chat_id, id);
```

### שלב 2: ה-API (קבצים חדשים)
| קובץ | מה עושה |
|---|---|
| `src/app/api/chats/route.ts` | `GET`: רשימת השיחות שלי (כותרת המודעה, הצד השני, ההודעה האחרונה). `POST {unitUid}`: פותח שיחה או מחזיר שיחה קיימת (`insert ... on conflict (unit_uid, buyer) do update ... returning id`). |
| `src/app/api/chats/[id]/messages/route.ts` | `GET ?after=<id>`: מחזיר רק הודעות חדשות. `POST {body}`: שולח הודעה. |

מה כל קובץ עושה בכל בקשה:
- מזהה את המשתמש עם `currentUsername()` מ-`src/lib/session.ts`. אם אין משתמש מחובר, מחזיר 401.
- בודק שהמשתמש הוא ה-seller או ה-buyer של השיחה. אם לא, מחזיר 403.
- קורא ל-`await connection()` (חובה בגלל `cacheComponents`), כמו ב-`src/app/api/units/route.ts`.
- מעביר ערכים רק דרך `${...}` בתבנית `sql`.

ב-Next.js 16 הפרמטר `params` הוא Promise (`const { id } = await params`). לפני הכתיבה אבדוק את זה ב-`node_modules/next/dist/docs/`.

### שלב 3: הממשק
- **`public/chat.html`** (דף חדש בעיצוב ובצבעים של האתר):
  - בצד אחד: רשימת השיחות שלי.
  - בצד השני: השיחה הנבחרת, עם בועות הודעה (שלי בצד אחד, של הצד השני בצד השני) ותיבת כתיבה עם כפתור "שליחה".
  - כל 3 שניות הדף שולף הודעות חדשות.
  - במובייל רואים רק את הרשימה או רק את השיחה.
  - קישור ישיר לשיחה: `chat.html?c=<id>`.
- **`public/students.html`**:
  - "צור קשר" שולח `POST /api/chats {unitUid}` ועובר ל-`/chat.html?c=<id>`. אם המשתמש לא מחובר, מוצג טוסט "יש להתחבר כדי לשלוח הודעה".
  - בכרטיס של המודעה שלי הכפתור יהיה "ההודעות שלי".
  - בכותרת העליונה, ליד שם המשתמש, יתווסף קישור "הודעות" עם איקון צ'אט (`--i-chat` כבר קיים).

## קבצים
- חדש: `db/010_chats.sql`, `src/app/api/chats/route.ts`, `src/app/api/chats/[id]/messages/route.ts`, `public/chat.html`
- שינוי: `public/students.html` (כפתור "צור קשר" וקישור "הודעות" בכותרת העליונה)
- שימוש חוזר: `sql` (`src/lib/db.ts`), `currentUsername` (`src/lib/session.ts`), `/api/me`, וה-CSS והאיקונים מ-`students.html`

## בדיקה
1. מריצים את `010_chats.sql` דרך HTTPS ובודקים ב-`npm run db:show` שהטבלאות `chats` ו-`messages` קיימות.
2. סקריפט Node עם שני משתמשי בדיקה:
   - בלי התחברות: 401.
   - משתמש שלישי שמנסה לקרוא שיחה של אחרים: 403.
   - פתיחת שיחה פעמיים על אותה מודעה: אותו `id`.
   - שליחה וקבלה של הודעות.
   - בסוף מוחקים את נתוני הבדיקה.
3. בתצוגה המקדימה ("האתר שלנו"): מתחברים, לוחצים "צור קשר" על מודעה, שולחים הודעה, ובודקים שהיא מופיעה. בודקים גם במצב מובייל.
4. `npm run build` עובר בלי שגיאות. אחר כך `/ship` (ההרצה של ה-SQL כבר בוצעה בשלב 1, כי האתר החי משתמש באותו מסד).
