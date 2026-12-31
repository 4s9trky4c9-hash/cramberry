# How Cramberry stores cards

`format.js` checks changes, `store.js` saves them, `cards.js` turns items into cards. Test in both engines: `node tests/storage.js` (or add `chromium` or `webkit`).

## The idea

Everything saved is a **change**, and changes are only ever added. Current decks and cards are worked out from the changes, so two devices holding the same changes always agree, in whatever order they arrived.

| Change | About | Keys |
|---|---|---|
| `deck` | a deck | `name`, `subject`, `examDate`, `newPerDay` (5 if missing), `oneBlankADay` (on unless `false`), `deleted` |
| `layout` | a deck's own fields, and which combinations become cards | `name`, `deck`, `fields`, `cards`, `deleted` |
| `item` | one thing written down | `deck`, `layout`, `fields`, `tags`, `notes`, `example`, `source`, `deleted` |
| `card` | one card made from an item | `paused`: a day to come back on, `always`, or `null` |
| `settings` | `main` | nothing yet |
| `review` | one answer | `card`, `grade` 1–4, `mode`, `day`, `ms` |

`day` is the study day, which runs from 4 a.m. to 4 a.m. in the device's own time zone.

Every change also has `v` (format version), `id`, `ref` (what it is about), `device`, `at` (clock time) and `time` (used for ordering; never earlier than a change that device had already seen).

An **item** is written once and makes one or more **cards**. Each field holds `text`, `image` and `sound`. A passage holds `parts`: `[{ text: "A duty of " }, { text: "care", blank: "b1f…" }]`. Parts sharing a blank id are hidden together. Card ids are `<item>/<part>`.

## Rules

- **Two devices edit the same thing:** the latest edit wins, key by key, and older versions are kept. All of an item's `fields` count as one key, so its front and back are never mixed from two versions. Editing text on one device while moving or pausing the card on another keeps both.
- **Reviews are all kept.** When a card is next due is worked out from its reviews, not stored as fact.
- **Deleting moves to the Trash.** It sets `deleted`, and nothing is removed. `trash()` lists what was deleted and `restore()` brings it back with its reviews.
- **Deleted on one device, edited on another:** it stays deleted, whichever came last, and the deleted copy keeps the edit.
- **Deleting a deck** hides its items without marking each one, so restoring the deck brings back exactly the items that were in it.
- **Newer apps:** a change this version does not understand is kept and passed on. After an update that does, raise `STATE` in `store.js` to apply it.
- **Never** reuse or change the id of a field, layout card or blank: reviews are attached to it.
- **Sample data only** in this repository.

## Screens

`app.js` picks the screen, `decks.js` has the library and decks, `trash.js` the Trash, `editor.js` quick add and the card editor, `passage.js` and `blanks.js` the marking of blanks. Test: `node tests/cards.js`.

- **Marking blanks:** click or tap a word; a neighbour with only a space between joins the same blank, while a comma or new line keeps them apart. Selecting makes one blank of whole words.
- **Blanks keep their ids** while the passage is reworded, so reviews stay attached. A blank goes only when its words are deleted.
- **The editor saves only what was changed on the form**, so it does not undo an edit that arrived from another device meanwhile.

## Scheduling

`schedule.js` works out when a card is due, `plan.js` picks today's cards, `study.js` shows them. Test: `node tests/study.js`.

- **Method:** FSRS-6 with its standard values and a 90% target. `tests/fsrs-reference.json` holds results from the official library (ts-fsrs, MIT licence) that ours must match. The schedule is always worked out from the reviews, so the method can change later without touching stored data.
- **"Again"** brings a card back the same day until it is remembered.
- **New cards:** each deck has its own daily limit, set when the deck is made. The "Law" preset suggests 10; the usual is 5. Only the number is stored, and the subject plays no part. Decks take turns.
- **Related cards:** one card per entry per day. The one most at risk of being forgotten goes first. A deck can switch this off for blanks; the two directions of a card always stay apart.
- **Exam dates:** the goal is to start every card a week before the exam and use that week for review.
  - The deck's limit is the normal pace. It rises, to at most double, when that is needed to keep the last week free. It goes higher only if cards would otherwise miss the exam altogether. The app says when it has raised it.
  - A passage gets more than one new blank a day only if it would run out of days. The two directions of a card always stay apart; if one cannot start in time, the deck says so.
  - Pacing stops on the exam day. A limit of 0 keeps new cards off, exam or not.
  - Nothing about the pace is stored: it is worked out each day from the date and what is left.
- **Exams close together** (each at most 14 days from the next) are added up on the Today screen. It warns when they come to more than 30 new cards a day and at least a quarter above those decks' own limits.
- **Typed answers** use the same queue and schedule as flashcards, stored with the mode `type`. `typing.js` checks them. Right counts as Good. Only accents off counts as Hard. Anything else counts as Again, unless the owner chooses "Count it as right". Capitals and sentence punctuation are forgiven, and shown. Answers over 6 words, or with several lines or fields, are flipped instead.
- **Flashcards and typed answers move the schedule.** Decide for each new study mode whether it should (`COUNTS` in `schedule.js`).

## Sync and backup

`sync.js` sends changes to a private GitHub repository, `crypt.js` encrypts them first, `backup.js` writes and reads the backup file. Test: `node tests/sync.js`.

- Everything is encrypted on the device (PBKDF2-SHA256, 600,000 rounds, then AES-256-GCM). GitHub and the repository's owner can still see file sizes, times and how many devices sync.
- The access key is stored on the device unencrypted. It can be replaced without the passphrase.
- Each sync adds one file per device holding all its new changes, plus one per new picture or sound. Only more than about 4 MB of text at once is split.
- Files are only added, never overwritten. A sync that is interrupted continues next time.
- A backup file holds every change, picture and sound. It is **not encrypted**, and never holds the access key or passphrase. Restoring only adds what is missing.

## Installing and offline use

`sw.js` keeps the app's files on the device, `install.js` handles installing and updates. Test: `node tests/install.js`.

- **The app lives at `/cramberry/app/`**, beside the Stage 1 test page, with its own database (`cramberry-app`) and offline copy (`app-cramberry-…`).
- **The test page is not changed.** Its offline copy answers for the app's address in a browser that has opened it. The app notices that, saves its own copy and loads again. After that it answers for itself.
- **A new version is used only when complete:** each file must match its fingerprint in `sw.js`. It then waits for a tap on "Update now".

### Going live

1. The owner confirms the "days later" check on the iPhone and the Mac. **Nothing goes to `main` before that.**
2. The owner deletes the old test sync repository and cancels its access keys, then creates a new, empty, private repository for the real app, with one access key per device limited to it. Walk them through both, one step at a time.
3. Put this branch on `main`. GitHub Pages publishes it within a few minutes.
4. On each device, open `https://4s9trky4c9-hash.github.io/cramberry/app/` (with the last slash), install it, and open the installed app. Settings should say it opens offline.
5. Try it with sample cards first: tapping blanks, reviewing offline, saving a backup, typing answers with the phone's keyboard, sync both ways with the real GitHub. **No new features until the owner has tested all this on the iPhone and the Mac.**
6. Keep the test page until then. In Chrome or Edge, do **not** choose to clear its data when removing it: the app shares its address, so its cards would go too.

## Later

- **Erase old deleted items for good**, mainly pictures and sounds, so the sync data does not grow forever. No format change is needed: each picture or sound is its own sync file, and an "erase" can be a new kind of change so that another device does not upload the file again. Two things to solve then: GitHub keeps old versions of deleted files, so shrinking the repository also means replacing its history; and a file may only go when no other item, or older version worth keeping, uses it. Hard to reverse, so ask first and suggest a backup.
