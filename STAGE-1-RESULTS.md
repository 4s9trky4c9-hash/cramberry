# Stage 1 results: device and sync test

Based on what the owner reported from an iPhone and a Mac (Safari was suggested on both), December 2026. Test page versions 1 and 2.

## Decision

- **Storage:** keep a full copy on each device in the browser's database (IndexedDB), in the installed app.
- **Sync:** encrypted sync through a private GitHub repository. No need for the iCloud Drive fallback.
- **Backup:** keep the full export file, separate from sync.
- **Host:** GitHub Pages, with public code and sample data only.

Provisional until the "days later" check passes.

## Results

| Test | iPhone | Mac | Windows |
|---|---|---|---|
| Installs and opens like an app | Pass | Pass | Postponed |
| Opens offline, card intact | Pass | Pass | Postponed |
| Browser agreed to keep data permanently | Pass | Pass | Postponed |
| Sound plays | Pass | Pass | Postponed |
| Sound plays in silent mode | Pass, both methods | n/a | n/a |
| Spanish voice offline | Pass | Pass | Postponed |
| Spanish voice in silent mode | **Fail: no sound** | n/a | n/a |
| Export, erase, import | Pass | Pass | Postponed |
| Encrypted sync, both directions | Pass | Pass | Postponed |
| Conflict: both reviews kept | Pass | Pass | Postponed |
| Still there after a device restart | Not reported | Not reported | Postponed |
| Still there days later | **Pending** | **Pending** | Postponed |
| Storage amounts, voice names | In the app's checklist | In the app's checklist | Postponed |
| iCloud Drive file | Not tested | Not tested | Postponed |

The page also passes automated tests in Chromium, the engine Edge and Chrome use. That is not a test on a real Windows device.

## Lessons for the app

- An installed app can keep its data separately from the browser tab. Always use the installed app.
- The browser's own online/offline answer was wrong on a real device. Check with a real request (fixed in version 2).
- On iPhone, warn that Spanish voices are quiet in silent mode. Recorded clips are not.
- Online-only voices send text to an outside service. Keep them blocked.
- Updating from version 1 to 2 kept the saved data.

## Still to decide or do

- Windows checks, before relying on it there.
- "Days later" check on both devices, before trusting the app with cards that exist nowhere else.
- Key lifetime for the real app: one year is suggested. Allow replacing a key without re-entering the passphrase.
- GitHub recommends staying under 1 GB. The Sync tab shows the current size. Revisit if there is a lot of audio.
- The access key is stored unencrypted on each device. If a device is lost, cancel its key on GitHub.
- The real app should not reuse the test's sync data. Start with an empty sync repository.
