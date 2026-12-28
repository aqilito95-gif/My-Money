# My Money – standalone web app

A phone-first money tracker with a 50/20/15/15 split (Expenses & Commitment, Savings, Self Rewards, Emergency Fund).
Plain HTML, CSS and JavaScript – no build step, no framework, no server code.

## Files

| File | What it is |
|---|---|
| `index.html` | The page layout |
| `style.css` | All the colours, fonts and layout |
| `app.js` | Everything the app does: calculations, screens, forms, storage, backup |
| `manifest.webmanifest` | Lets iPhone install it as an app (name, icon, colours) |
| `sw.js` | Service worker – makes it work offline |
| `icon-180.png`, `icon-192.png`, `icon-512.png` | App icons |

## 1. Try it on your computer

Open a terminal in this folder and run:

```
python3 -m http.server 8000
```

Then open http://localhost:8000 in your browser. (Opening `index.html` by double-clicking also works, but offline mode needs a server.)

## 2. Put it online (free) so your iPhone can install it

iPhone needs an `https://` address. Any free static host works, for example:

- **GitHub Pages**: create a repository, upload all the files, then Settings → Pages → deploy from the main branch.
- **Netlify** or **Cloudflare Pages**: drag and drop this folder on their website.

## 3. Install on your iPhone

1. Open your `https://` link in **Safari**.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open it from the Home Screen icon. It runs full-screen, like an app, and works offline.

## 4. Where your data lives + iCloud

- Data is saved **on the phone**, inside the app (`localStorage`, key `mymoney.v1`).
- The Home Screen app keeps its own storage, separate from Safari. **Deleting the Home Screen icon deletes its data**, so back up first.
- **Backup to iCloud Drive:** in the app, tap the settings button (top right) → **Export backup** → **Save to Files** → **iCloud Drive** → pick a folder. Do this every week or so.
- **Restore / move to a new phone:** Settings → **Import backup** → pick the `.json` file from iCloud Drive → **Replace my data with this backup**.

## 5. Want automatic iCloud sync? (advanced)

A website can't write to iCloud by itself. Two ways to get automatic sync later:

- **CloudKit JS (stays a web app):** join the paid Apple Developer Program, create a CloudKit container and an API token, load Apple's CloudKit JS library, and sign in with your Apple ID.
- **Wrap it as a native iOS app:** use a tool such as Capacitor with Xcode on a Mac. The native app can then use iCloud through a plugin. This also needs an Apple Developer account to install on your phone long-term.

Either way, you only change **one place** in `app.js`: the `store` object near the top (`put`, `del`, `settings`). Every screen saves through those three functions, so nothing else needs to change.

## Changing things

- **Colours:** top of `style.css` (`--cobalt`, `--lime`, `--pink`, `--aqua`).
- **Default split %, categories, starting values:** `DEFAULTS` in `app.js` (or change them in the app's Settings).
- **After you edit any file:** change `VERSION` in `sw.js` (e.g. `my-money-v2`) so phones download the new version instead of the saved offline copy.
