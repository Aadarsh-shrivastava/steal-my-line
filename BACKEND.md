# Steal the Line: Backend Plan

Basic v1 design. The frontend already talks to `web/src/api.js`, where each function
maps one-to-one to an endpoint below. Going live means replacing those function
bodies with `fetch()` calls.

## Layout

```
stealMyLine/
  web/      React + Vite (done)
  server/   Node API (next)
    index.js        routes
    db.js           pg pool
    schema.sql      tables below
```

In dev, Vite proxies `/api` to the server (`server.proxy` in `vite.config.js`). In prod,
the server serves `web/dist` as static files, so there is one deployable and one origin.

## Stack

| Piece    | Choice                              | Why |
|----------|-------------------------------------|-----|
| Runtime  | Node 22 + Fastify                   | Small, fast, schema validation built in |
| DB       | PostgreSQL                          | Relations, constraints, full-text search |
| Queries  | `pg` with plain SQL                 | Few tables, no ORM needed |
| Auth     | Email magic link + httpOnly session cookie | No passwords to store |
| Hosting  | One Render/Fly/Railway service + managed Postgres | Cheap, single deploy |

## Schema

```sql
create table users (
  id          bigserial primary key,
  email       text unique not null,
  username    text unique not null,
  display_name text,
  created_at  timestamptz not null default now()
);

create table sessions (
  token       text primary key,            -- random 32 bytes, hex
  user_id     bigint not null references users on delete cascade,
  expires_at  timestamptz not null
);

create table lines (
  id          bigserial primary key,
  author_id   bigint not null references users,
  text        text not null check (length(text) between 1 and 280),
  type        text,                        -- 'Question' | 'Joke' | ...
  feelings    text[] not null default '{}',-- 'Laugh', 'Blush', ...
  situations  text[] not null default '{}',-- 'First date', ...
  origin      text not null default 'original' check (origin in ('original','adapted','found')),
  visibility  text not null default 'private' check (visibility in ('private','public')),
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  search      tsvector generated always as (to_tsvector('english', text)) stored
);
create index on lines using gin (search);
create index on lines using gin (feelings);
create index on lines (author_id);
create index on lines (created_at desc) where visibility = 'public' and deleted_at is null;

create table collections (
  id          bigserial primary key,
  owner_id    bigint not null references users on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now(),
  unique (owner_id, name)
);

-- A board can hold your own lines and other people's. The line row is never copied,
-- so the original author always stays attached.
create table collection_items (
  collection_id bigint references collections on delete cascade,
  line_id       bigint references lines on delete cascade,
  added_at      timestamptz not null default now(),
  primary key (collection_id, line_id)
);

-- "Used it?" feedback. One reaction per user per line; changing it overwrites.
create table reactions (
  user_id     bigint references users on delete cascade,
  line_id     bigint references lines on delete cascade,
  reaction    text not null,               -- 'Laughed' | 'Blushed' | 'Real talk' | 'Meh' | 'Didn''t work'
  created_at  timestamptz not null default now(),
  primary key (user_id, line_id)
);

create table reports (
  id          bigserial primary key,
  reporter_id bigint not null references users,
  line_id     bigint not null references lines,
  reason      text not null,
  created_at  timestamptz not null default now(),
  unique (reporter_id, line_id)
);
```

Stats on cards (`uses`, `% landed`) come from a query over `reactions`:
`count(*)` and the share of positive reactions. Show the percentage only when there
are at least 5 reactions. If that query gets slow, add a cached counter.

Votes, follows, comments and notifications are left out of v1. The swipe-to-save
already tells us what people like.

## API

All routes are under `/api` and need a session cookie except auth and public reads.

| Method | Path                               | Frontend function       |
|--------|------------------------------------|-------------------------|
| POST   | /auth/link `{email}`               | (login screen, todo)    |
| GET    | /auth/callback?token=              | sets cookie, redirects  |
| GET    | /me                                | `me`                    |
| GET    | /lines/random?exclude=1,2          | `randomLine`            |
| GET    | /lines?q=&feel=&cursor=            | `searchLines`           |
| POST   | /lines `{text,type,visibility}`    | `createLine`            |
| PATCH  | /lines/:id                         | (edit, todo)            |
| DELETE | /lines/:id                         | soft delete             |
| GET    | /users/me/lines                    | `myLines`               |
| GET    | /collections                       | `collections`           |
| POST   | /collections `{name}`              | `createCollection`      |
| PUT    | /collections/:id/items/:lineId     | `toggleInCollection(on)`|
| DELETE | /collections/:id/items/:lineId     | `toggleInCollection(off)`|
| PUT    | /lines/:id/reaction `{reaction}`   | `react`                 |
| DELETE | /lines/:id/reaction                | `react(null)`           |
| POST   | /lines/:id/report `{reason}`       | (todo)                  |

Random pick: `select ... where visibility='public' and deleted_at is null and id <> all($1) order by random() limit 1`.
<!-- ponytail: order by random() scans the table; switch to tablesample or random id ranges past ~100k lines. -->

Search: `search @@ websearch_to_tsquery($q)`, plus `feelings @> array[$feel]` when a
feeling is chosen. Results are ordered by reaction score and then by recency, with
keyset pagination on `(score, id)`.

## Rules that must hold

- **Privacy:** every read of `lines` filters with `visibility = 'public' or author_id = $me`.
  Put that filter in one SQL helper so no route can forget it. Private lines never show up
  in random picks, search or other people's collections.
- **Ownership:** collection writes check `owner_id = $me`. Line edits and deletes check `author_id = $me`.
- **Adding to a collection:** the line must be visible to the person adding it.
- **No duplicates:** primary keys block saving the same line twice to one collection and
  double reactions.
- **Rate limits:** `@fastify/rate-limit`, around 20 new lines per hour and 120 writes per minute per user.
- **Validation:** Fastify JSON schemas on every body. Line text is 1 to 280 characters,
  and reaction and type must come from fixed lists.
- **Moderation v1:** hide a line from public views once it has 3 reports, then review it
  by hand in SQL. Build an admin UI later.

## Build order

1. `schema.sql`, `db.js`, `GET /lines/random`, `GET /lines`: the home screen works on real data.
2. Magic-link auth and sessions.
3. Creating lines, collections and collection items.
4. Reactions and the stats query.
5. Reports, rate limits, deploy.
