# Cramberry: device and sync test

A small test page, not the study app. It checks installing, offline use, storage, sound, Spanish voices, export and sync on iPhone, Mac and Windows.

**Sample data only.** Never put real cards, personal details, access keys or export files in this repository.

- No analytics. The page's security policy only lets it contact its own host and `api.github.com` (encrypted sync).
- Everything synced is encrypted on the device first (PBKDF2-SHA256, 600,000 rounds, then AES-256-GCM). The sync repository's owner and GitHub can still see file sizes, times and how many devices sync.
- The access key is stored on the device, unencrypted, and is never exported. If a device is lost, cancel that device's key on GitHub.
- Changes are only ever added. Each sync uploads at most one batch file per device, plus any new pictures or sounds. For edits to the same card, the latest wins and older versions are kept. All reviews are kept.

Test: `node tests/e2e.js` (needs Playwright). To release a change, raise `VERSION` in both `sw.js` and `app.js`.

The real app is in `app/`, separately from the test page, and opens at `https://4s9trky4c9-hash.github.io/cramberry/app/`. How it stores cards: `app/STORAGE.md`. **Before every push, run all six test suites: `node tests/all.js`** (about a minute). To run one: `storage`, `sync`, `cards`, `study`, `install` or `e2e`, for example `node tests/study.js`. All but `e2e` run in Chromium and in WebKit, the engine family Safari uses (on Ubuntu: `apt-get install gir1.2-webkit2-4.1 python3-gi xvfb xdotool`).

To release a change to the app: run `node tests/stamp.js` (it lists the app's files and gives the version a new name), run all the tests, then put it on `main`. Devices offer the update the next time they are opened.
