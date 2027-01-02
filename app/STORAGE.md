# How Cramberry stores cards

`format.js` checks changes, `store.js` saves them, `cards.js` turns items into cards, `tree.js` works out which decks are inside which. Test in both engines: `node tests/storage.js` (or add `chromium` or `webkit`).

## The idea

Everything saved is a **change**, and changes are only ever added. Current decks and cards are worked out from the changes, so two devices holding the same changes always agree, in whatever order they arrived.

| Change | About | Keys |
|---|---|---|
| `deck` | a deck | `name`, `parent` (the deck it is in, if any), `subject`, `examDate`, `newPerDay` (5 if missing), `oneBlankADay` (on unless `false`), `mixOut` (left out of the daily mix), `deleted` |
| `layout` | a deck's own fields, and which combinations become cards | `name`, `deck`, `fields`, `cards`, `deleted` |
| `item` | one thing written down | `deck`, `layout`, `fields`, `tags`, `notes`, `example`, `hint` (the owner's own line; empty means skipped or cleared), `source`, `reverseOff` (the reverse card is in the Trash), `deleted` |
| `card` | one card made from an item | `paused`: a day to come back on, `always`, or `null`; `mixOut`: left out of the daily mix |
| `settings` | `main` | `goalMinutes` (10 if missing, 0 for no goal) |
| `review` | one answer | `card`, `grade` 1–4, `mode`, `day`, `ms`, `said` (what was typed, if it was not right) |
| `undo` | one answer that should not count | `review`: the id of that review |

`day` is the study day, which runs from 4 a.m. to 4 a.m. in the device's own time zone.

Every change also has `v` (format version), `id`, `ref` (what it is about), `device`, `at` (clock time) and `time` (used for ordering; never earlier than a change that device had already seen).

An **item** is written once and makes one or more **cards**. Each field holds `text`, `image` and `sound`. A passage holds `parts`: `[{ text: "A duty of " }, { text: "care", blank: "b1f…" }]`. Parts sharing a blank id are hidden together. Card ids are `<item>/<part>`.

## Rules

- **Two devices edit the same thing:** the latest edit wins, key by key, and older versions are kept. All of an item's `fields` count as one key, so its front and back are never mixed from two versions. Editing text on one device while moving or pausing the card on another keeps both.
- **Reviews are all kept.** When a card is next due is worked out from its reviews, not stored as fact.
- **Undoing an answer** adds an `undo` change. The review it names stays stored, synced and in backups, but no longer counts anywhere. The two can arrive in either order. A version of the app from before this keeps the `undo` and passes it on, but goes on counting the review until it is updated.
- **Deleting moves to the Trash.** It sets `deleted`, and nothing is removed. `trash()` lists what was deleted and `restore()` brings it back with its reviews.
- **Deleted on one device, edited on another:** it stays deleted, whichever came last, and the deleted copy keeps the edit.
- **Changing both directions to one way** asks first, then lists the reverse card in the Trash. No review is touched; restoring it makes the entry both directions again.
- **Decks inside decks:** any deck can hold cards, other decks, or both. Only `parent` says so; moving a deck changes that one key, and no card is touched. A deck without it is at the top. If two devices move decks into each other, the one with the lowest id is shown at the top, the same on every device. A parent that has not arrived yet counts as the top.
- **Study areas, folders and sets** are all stored as decks (`places.js` holds the rules; `mayHold` says what can go where). `kind: "folder"` marks one that holds others; at the top of the library it is an area. A deck without `kind` counts as a folder if it holds decks and no cards of its own, and as a set otherwise. Nothing is converted by itself: `kind` is only added when the owner makes something, or moves something in or out. Older versions of the app keep the key and ignore it. Test: `node tests/places.js`.
- **Limits and exam dates** belong to the cards directly in a deck. Studying a deck includes every deck inside it, each with its own rules.
- **Deleting a deck with decks inside** hides them all without marking them. A deck restored while the one around it is still deleted goes to the top.
- **Deleting a deck** hides its items without marking each one, so restoring the deck brings back exactly the items that were in it.
- **Newer apps:** a change this version does not understand is kept and passed on. After an update that does, raise `STATE` in `store.js` to apply it.
- **Never** reuse or change the id of a field, layout card or blank: reviews are attached to it.
- **Sample data only** in this repository.

## Screens

`app.js` picks the screen, `mix.js` has the Today screen, `decks.js` has the library and decks, `trash.js` the Trash, `editor.js` quick add and "Edit card", `add.js` "Add cards", `form.js` the pieces those two share, `passage.js` and `blanks.js` the marking of blanks. Test: `node tests/cards.js`.

- **Adding several cards:** the list is saved all at once. Until then it is kept on that device only (`adding`), so closing the app loses nothing; saving, or leaving without saving, clears it. The deck, kind, source and tags are for the whole list, an example or a note for one card.
- **One area, folder or set** (`deckScreen` in `decks.js`) always has the same order: name, Review, folders, sets, cards. There is one main button, and one dashed row for everything that adds something. Each folder and set has a berry that ripens as on the progress page, from everything in it. A pale bud means nothing in it has been studied.
- **The progress page** ("Bush"): `stats.js` does the sums, `progress.js` shows them. Test: `node tests/progress.js`.
  - Everything is worked out on the device from the reviews. Nothing about it is stored or sent, except the time range chosen, which stays on the device (`range`).
  - For right and missed, a card counts once a day, by its first answer. A missed card comes back until it is right, and counting those answers too would hide the miss.
  - Memory is the schedule's own number: the days until a card's chance of being remembered drops to 90%. An area shows its middle card, among those already studied.
  - Each area has its own small chart, all on one scale, because some area colours look alike to colour-blind people.
  - New study modes need a name in `WAYS` in `stats.js`; until then they show as "Other".
- **Games** (`play.js`): test: `node tests/play.js`. Berry match uses cards with up to 60 letters on each side, one card of an entry at most, and never two tiles that say the same.
  - Each pair found is stored with the mode `match` and grade 3, for the time spent. That time counts towards the daily goal and the days studied.
  - A `match` review never moves the schedule, and is left out of everything about right, missed and how long a card takes: a wrong turn in this game is often only bad luck.
  - The area last played with stays on the device (`play`).
- **Pictures** (`pictures.js`): each side of a card can hold one. It is stored together with its card, all or nothing (`prepareMedia`, then `save(changes, files)`). Test: `node tests/pictures.js`.
  - A picture over 1,200 dots on its longest side or over 600 KB, or a photo that may say where it was taken, is drawn again as a smaller JPEG without those details. Others stay as they were.
  - Pictures of cards still being added are kept on the device only (`addingPics`).
  - Replacing or removing a picture never erases the old one, because older versions of the card still name it.
- **Import cards** (`import.js`): `#/import`, or `#/import/<deck>` to start with an area or folder chosen. `importLink(deck)` is the way in, and can go on any screen. Pasted text is one card on each line, split at the first tab, comma or chosen mark.
- **Review counter:** counts turns, so a missed card adds one. How far a review is stays on the device (`reviewing`) until another review starts or the study day ends, so a reload goes on counting.
- **Sorted answers** (`sorted.js`): during a review a row counts Didn't know, Guessed it and Knew it, and the end screen lists the cards under those headings. A card is only where its latest answer puts it. A typed answer that was right but for an accent is grade 2 as well, and the heading then says "Guessed or almost". This is kept in `reviewing`, never synced.
- **On a touch screen** a flashcard is pushed aside (`swipe.js`): right is Good (3), left is Again (1). Up is "Guessed it" and gives Hard (2); it can be tapped too. On a card taller than the screen, up scrolls until the end is reached and the scrolling has settled. There is no Easy. The answer is saved as the finger lifts, before the card has left. A slanted or curved swipe counts too; a card that fits on the screen never scrolls. Undo is offered for the last answer only, until the next one. With a mouse, the four buttons and keys 1 to 4 stay.
- **Before an exam** a better grade never brings a card back sooner than a worse one would have (`less` in `schedule.js`). Test for this and other faults found in use: `node tests/round2.js`.
- **Marking blanks:** click or tap a word; a neighbour with only a space between joins the same blank, while a comma or new line keeps them apart. Selecting makes one blank of whole words.
- **Blanks keep their ids** while the passage is reworded, so reviews stay attached. A blank goes only when its words are deleted.
- **The editor saves only what was changed on the form**, so it does not undo an edit that arrived from another device meanwhile.

## Scheduling

`schedule.js` works out when a card is due, `plan.js` picks today's cards, `study.js` shows them. Test: `node tests/study.js`.

- **Method:** FSRS-6 with its standard values and a 90% target. `tests/fsrs-reference.json` holds results from the official library (ts-fsrs, MIT licence) that ours must match. The schedule is always worked out from the reviews, so the method can change later without touching stored data.
- **"Again"** brings a card back the same day until it is remembered.
- **New cards:** each deck has its own daily limit, set when the deck is made. Two suggestions fill in the number: 5 (usual) and 10 (more). Only the number is stored, and the subject plays no part. Decks take turns.
- **The daily mix** on the Today screen takes cards from every deck. An area is a deck at the top of the library, and its sets are the decks in it that hold cards.
  - The app's balance is what the limits, exam dates and due reviews come to. A slider changes one area for one study day, on that device only. It is kept as a total for the day, so finished cards are not given again.
  - Turning an area up adds new cards. Turning it down takes new cards away first, and holds back reviews only when no new ones are left, keeping the ones most at risk of being forgotten.
  - A set or a single card left out (`mixOut`) stays out, on every device, until it is put back. It still comes up when its own deck is reviewed. Nothing about its schedule changes, so its reviews wait.
  - Colours and doodles are worked out from a deck's name and id (`look.js`), and are not stored.
- **Related cards:** one card per entry per day. The one most at risk of being forgotten goes first. A deck can switch this off for blanks; the two directions of a card always stay apart.
- **Exam dates:** the goal is to start every card a week before the exam and use that week for review.
  - The deck's limit is the normal pace. It rises, to at most double, when that is needed to keep the last week free. It goes higher only if cards would otherwise miss the exam altogether. The app says when it has raised it.
  - A passage gets more than one new blank a day only if it would run out of days. The two directions of a card always stay apart; if one cannot start in time, the deck says so.
  - A review that would fall on the exam day or later is brought forward into the last week before it (`dueWith` in `schedule.js`), spread out, and the grade buttons show that. One last look per card: once reviewed in that week, it waits until after the exam, unless that was the day it was learned. It is worked out, never stored, so moving or clearing the date brings the card's own schedule back.
  - Pacing stops on the exam day. A limit of 0 keeps new cards off, exam or not.
  - Nothing about the pace is stored: it is worked out each day from the date and what is left.
- **Exams close together** (each at most 14 days from the next) are added up on the Today screen. It warns when they come to more than 30 new cards a day and at least a quarter above those decks' own limits.
- **A lucky guess** is the grade Hard (2) under a new name, so older Hard reviews and the schedule are unchanged.
- **The owner's own hint** belongs to the item, so both directions and all blanks share it. It is asked for once, right after a miss, when the card has been missed on three different days. "Show my hint" waits under the question. A right answer after opening it is saved as a guess (2); extra practice is not affected. An older version of the app keeps the hint and passes it on.
- **Typed answers** use the same queue and schedule as flashcards, stored with the mode `type`. `typing.js` checks them. Right counts as Good. Only accents off counts as Hard. So does a right answer marked "I guessed", and then what was typed is not kept, because it was no mix-up. Anything else counts as Again, unless the owner chooses "Count it as right". Capitals and sentence punctuation are forgiven, and shown. Answers over 6 words, or with several lines or fields, are flipped instead.
- **Extra practice** of chosen cards is stored with the mode `practice` or `practice-type`, and never moves the schedule.
- **Flashcards and typed answers move the schedule.** Decide for each new study mode whether it should (`COUNTS` in `schedule.js`).

## Sync and backup

`sync.js` sends changes to Supabase, `crypt.js` encrypts them first, `backup.js` writes and reads the backup file. Test: `node tests/sync.js`.

- It uses the same Supabase project and login as GYST, with its own table (`cramberry_files`) and its own private bucket (`cramberry`) for pictures and sounds. `setup/supabase.sql` makes both and touches nothing of GYST's. The database lets a signed-in user read and add their own files, and lets nobody change or delete one.
- Everything is encrypted on the device (PBKDF2-SHA256, 600,000 rounds, then AES-256-GCM). The login only gives access to the scrambled files; the passphrase opens them. Supabase can still see the login email, file sizes, times and how many devices sync.
- The project's address and public key are in the code. Both are public by design.
- It syncs by itself: on opening, on returning to the app, when the connection comes back, after a review, about half a minute after the last change, and every 5 minutes while open. "Sync now" also looks at every file again.
- If the server ends a sign-in, the device keeps its cards and passphrase key and only needs the password again. Today warns about that, and if changes have waited for more than a day.
- Free Supabase projects pause after a week without use. Using GYST or Cramberry keeps the project awake. Cards on the devices are not affected.
- Each sync adds one file per device holding all its new changes, plus one per new picture or sound. Only more than about 2 MB of text at once is split.
- Files are only added, never overwritten. A sync that is interrupted continues next time.
- A backup file holds every change, picture and sound. It is **not encrypted**, and never holds the sign-in or passphrase. Restoring only adds what is missing.

## Installing and offline use

`sw.js` keeps the app's files on the device, `install.js` handles installing and updates. Test: `node tests/install.js`.

- **The app lives at `/cramberry/app/`**, beside the Stage 1 test page, with its own database (`cramberry-app`) and offline copy (`app-cramberry-…`).
- **The test page is not changed.** Its offline copy answers for the app's address in a browser that has opened it. The app notices that, saves its own copy and loads again. After that it answers for itself.
- **A new version is used only when complete:** each file must match its fingerprint in `sw.js`. It then waits for a tap on "Update now".

### Going live

The owner decided on 31 December 2026 to go live before the "days later" check of the test page (from January 2), because sync and backups cover that risk.

1. The app is at `https://4s9trky4c9-hash.github.io/cramberry/app/` (with the last slash). It syncs through Supabase, after `setup/supabase.sql` was run once there.
2. The owner tries it with sample cards on the iPhone and the Mac first. Real cards come after that trial. No new features until then.
3. For the first week, a backup is saved after each session.
4. The test page, its sync repository and its access keys stay as they are until the check on January 2. After that, the owner deletes the old repository and cancels its keys.
5. In Chrome or Edge, do **not** choose to clear data when removing the test page: the app shares its address, so its cards would go too.

## Later

- **Erase old deleted items for good**, mainly pictures and sounds, so the sync data does not grow forever. No format change is needed: each picture or sound is its own sync file, and an "erase" can be a new kind of change so that another device does not upload the file again. Two things to solve then: GitHub keeps old versions of deleted files, so shrinking the repository also means replacing its history; and a file may only go when no other item, or older version worth keeping, uses it. Hard to reverse, so ask first and suggest a backup.

## Set files

One deck to import, as one JSON file. Made by hand or by a tool; the app only reads it. Not a backup: it holds no ids, reviews or settings, and importing it twice makes two decks.

```json
{
  "format": "cramberry-set",
  "version": 1,
  "name": "Sample set",
  "cards": [
    { "front": { "text": "la manzana" },
      "back": { "text": "apple", "picture": { "type": "image/jpeg", "data": "<base64, without a data: prefix>" } } }
  ]
}
```

- `name` is needed, up to 200 letters. It can be changed before importing.
- `cards`: 1 to 5,000, in the order they should be studied. `front` and `back` can each have `text` (up to 50,000 letters), a `picture`, or both. A card with one side only goes under "To finish"; one with neither is refused.
- `type`: `image/jpeg`, `image/png`, `image/webp` or `image/gif`. Up to 10 MB for each picture, and 200 MB for the whole file. Every picture is opened as a check, and made smaller if it is big. The same picture used twice is stored once.
- No other keys, so that a spelling mistake cannot lose anything. If any part is wrong, the card is named and nothing is added.
