# نورك / Noor’k

تطبيق كلام حلو وتشجيع، عربي وإنجليزي. اللينك: https://noorak-app.github.io/

An encouragement web app (Arabic and English) that installs to the phone's home screen.

## Handover notes

- **No build step.** The whole app is `index.html` (HTML, CSS and plain JavaScript). GitHub Pages serves the `main` branch, so a push to `main` goes live.
- **Publish** with `./publish.sh "what changed"`. It stamps a new version in `index.html` and `version.txt`, which is how installed phones notice an update and refresh themselves.

| Path | What it is |
|---|---|
| `index.html` | The app |
| `c/` | Page a card link opens; it passes the card on to the app |
| `terms/` | Terms and Conditions, with the data policy |
| `story/` | The animated story (`story.js`, pictures, music). Loaded only when it plays. After changing any of its files, raise `v=1` in `index.html` and `story.js` (`Q`) and the cache name in `sw.js` |
| `sw.js` | Opens the app from the phone at once, then checks `version.txt` and downloads the new page in the background. Raise the cache name when icons or fonts change |
| `server/` | Copies of the Firestore rules and of the notification server (they run elsewhere, not from here) |
| `icons/`, `fonts/`, `manifest.webmanifest` | Logo, fonts, install details |

### How it works

- Everything a person saves stays on their phone, in `localStorage` under `kelma-helwa`.
- «انقل بياناتي» in نوري copies that data as text to paste on another phone or address. Account details are left out.
- **Telling people about an update:** edit `news.json` and raise its `id`, then publish. The app shows the list once to each person, and the Worker sends one notification per device between 11 am and 9 pm in Cairo. For small fixes, leave the `id` alone.
- Text supports gender: `{m|f|group}` for the receiver and `[m|f]` for the sender.
- `AR.R` and `EN.R` are the card templates. They must stay in the same order in both languages. Add templates at the end rather than editing existing ones, because sent card links refer to the ready text.
- «كلام تاني» and most light messages are mixed from three sentences (`MP`, `MC`, `mix3`). Arabic there uses short marks: `%`, `$`, `^` and `&` expand to the endings for a man, a woman or a group (see `short`). Keep both languages in the same order.
- `RG` puts the recipient types into the five tabs. A new type needs an entry there, in `R` for both languages, and in `MC`.
- Interface text is Arabic; `UI` maps each Arabic string to its English.

### Services

- **Firebase** (free plan): Firestore holds card reactions in `r/{id}` and signed-in profiles in `u/{uid}`. Access is controlled by the Firestore rules in the Firebase console.
- **Cards between accounts** («ناسي»): `k/{uid}` holds a person's invite key, `f/{uid}/w/{friend}` says who may send to them, `m/{uid}/in` holds the cards they received, `p/{uid}/d` holds their devices' notification addresses. After changing `server/firestore.rules`, publish it by hand in the Firebase console.
- **Scheduled cards**: a card in `m/{uid}/in` with a time in `a` stays hidden in the receiver's app until then. Controlled by `LATER` in `index.html`; it needs the current `server/firestore.rules`, and the Worker needs a D1 binding named `CARDS` and the cron `* * * * *` for the notification.
- **Reports**: a reported card lands in `x/{card id}` (`f` is the account that sent it, `w` the reason 0-3). Review them in the Firebase console. The button shows only while `REPORT` in `index.html` is true and needs the current rules.
- **Notifications**: `server/notify-worker.js` runs as a Cloudflare Worker with one secret, `VAPID`. The app finds it through `PUSH` in `index.html`; while `PUSH` is empty, the notification controls are hidden.
- **Google sign-in**: every address the app runs on must be listed under *Authorized redirect URIs* of the Web client in Google Cloud, with its final `/`.
- **Android app** (`noorak.app`): a Trusted Web Activity made with PWABuilder that opens this site, so web updates reach it without a new upload. `.well-known/assetlinks.json` lists the certificate fingerprints allowed to open it full screen: the upload key now, and Google's app signing key once Play Console shows it. The keystore stays with the owner, never here.
- The Firebase web key and the client ID in `index.html` are public identifiers. Never put the client secret, a service-account file, a password or a token in this repository: it is public.

## Rights

All rights reserved. See `LICENSE`.
