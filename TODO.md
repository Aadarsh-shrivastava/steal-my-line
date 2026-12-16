# TODO

## Login and sign up
- Done: full-page login/sign up, per-field errors, show/hide password, loading state, readable API errors, rate limit on auth routes.
- Still open: decide whether to keep handle + password or move to email/magic link, as planned in backend-design.html.
- Still open: session expiry and "log out everywhere".

## Block duplicate lines
- Stop the same line being added twice. Compare a normalized form of the text: lowercase, trimmed, collapsed whitespace, punctuation stripped.
- The real guard is a `UNIQUE` index on a `text_norm` column, so the DB rejects duplicates even under races.
- Add a bloom filter in front of it as a fast "definitely new" check, so most inserts skip the lookup. Rebuild it from the DB on boot, since it cannot handle deletes.
- Return a friendly "Someone already said this" error that links to the existing line.

## Multiple choices when creating a line
- The Add/Edit screen allows only one type. Let people pick several types, plus "Make them" feelings and "Talking to" audiences.
- Server: `type` becomes a JSON array like `feel`/`who`; update the random/search filters to use `json_each`.

## Feed
- Done: personalized feed (interest 60% / popular 25% / discovery 15%), exclusions, 45-day feed history, cursor pages. Settings in `server/lib/feed.js` (`FEED`).
- Still open: new lines can't carry feelings/audiences yet (see "Multiple choices" above), so user-written lines only match on type.
- Still open: popularity decays by line age; use the time of each reaction once reactions store a timestamp.
