# AI Pulse

An installable app for daily AI news, new AI tools, lab announcements and research.
Works on Android phones and on laptops (Windows / Mac / Linux) from one codebase.

- **Sections:** Top, News, AI Tools, Lab Updates, Research, Saved
- **Read in full view:** clean reader with adjustable text size, plus a button to the original article
- **Save:** bookmark any story; saved stories stay readable offline. Export / Import moves them between phone and laptop
- **Share:** your phone's own share sheet (WhatsApp, Telegram, Gmail…), or WhatsApp, Telegram, LinkedIn, X, Facebook, Reddit, Email, Copy link on a laptop
- **Search**, dark / light mode, "new since last visit" dots, works offline
- **Auto-updates** every 2 hours from ~20 trusted sources (edit `scripts/sources.mjs` to change them)

## Put it online (free, one time, ~5 minutes)

The app needs a web address so your phone can install it. GitHub Pages hosts it free
and refreshes the news every 2 hours by itself.

1. Create a new **public** repository on github.com, e.g. `ai-pulse`.
2. Push this folder to it:
   ```
   git remote add origin https://github.com/<your-user>/ai-pulse.git
   git push -u origin main
   ```
3. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Open **Actions → Refresh feed and deploy → Run workflow** once.
5. Your app is at `https://<your-user>.github.io/ai-pulse/`.

## Install it

- **Android:** open the link in Chrome → menu ⋮ → **Install app** (or "Add to Home screen").
  It gets its own icon and opens full-screen like any other app.
- **Laptop:** open the link in Chrome or Edge → click the install icon in the address bar
  (or the **Install** button inside the app). It opens in its own window and appears in the Start menu.

## Run it on this computer

```
npm run feed    # fetch the latest stories into data/feed.json
npm start       # http://localhost:5173
```
