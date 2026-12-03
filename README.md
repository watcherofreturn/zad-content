# zad-content — content updates for «زاد المنتظرين»

This folder is the content of the app (duas, aamal, ziyarat, occasions, daily questions, hadith, months, translations) as JSON files, plus a **signed** list of them (`manifest.json`).
Phones download a file only if `manifest.json` carries your signature, the file matches it byte for byte, its version is newer than the one the phone has, and it contains only the formatting the app allows. Otherwise the phone keeps what it has. The content built into the app always stays.

The Quran text, the interface and the app's code are **not** here, and can never be changed from here.

| File | What it is |
|---|---|
| `files/*.json` | the content, one file per part (do not edit by hand; you receive the changed files) |
| `manifest.json` | made by `sign.js`: each file's version, size and fingerprint, and your signature |
| `public-key.txt` | your public key (safe to share; it is inside the app) |
| `sign.js` | the signing tool (needs Node.js, nothing else) |
| `_headers` | settings for Cloudflare (no caching of old copies, allow the app to read the files) |
| `wrangler.jsonc`, `.assetsignore` | tell Cloudflare to publish the folder as plain files, without the Git and settings files |

**Your private key is not in this folder and must never be.** By default it is `zad-content-private.pem` in your home folder (for example `C:\Users\<you>\zad-content-private.pem`).

---

## A. One-time setup

### 1. Install Node.js
Download the **LTS** version from <https://nodejs.org> and install it with the default options.
Check: open a terminal (Windows: *Command Prompt*; Mac: *Terminal*) and type `node --version`. It must show 18 or higher.

### 2. Make your key
In the terminal, go to this folder, then run:

```
cd path\to\zad-content
node sign.js init
```

- Choose a password (at least 10 characters). It is needed every time you sign. Nothing is shown while you type it.
- The tool saves the private key in your home folder and writes `public-key.txt` here.
- It prints your **public key** (a line of letters ending usually with `=`). **Send that line** so it can be put inside the app.
- Copy `zad-content-private.pem` to a USB stick and keep it somewhere safe. Without it, you cannot publish updates.

### 3. Sign for the first time
```
node sign.js
```
Type the password. It creates `manifest.json` (publish 1). Check it with:
```
node sign.js check
```

### 4. GitHub
1. Sign in to GitHub as **watcherofreturn**, turn on two-factor sign-in (Settings → Password and authentication → an authenticator app).
2. Create a new **public** repository named **`zad-content`** (no README, no licence).
3. Upload everything in this folder. The easiest way is **GitHub Desktop** (<https://desktop.github.com>):
   File → Add local repository → choose this folder → *create a repository* if asked → **Publish repository** (untick *Keep this code private*).
   The files `.gitignore` and `.gitattributes` must go too: they stop a key from being uploaded by mistake and keep the files exactly as signed.

### 5. Cloudflare (done on 2 Dec 2026)
The repository is connected to a Cloudflare **Worker** named `zad-content` that publishes this folder as plain files
(settings in `wrangler.jsonc`; `.assetsignore` keeps the Git and settings files out).
Address: **https://zad-content.watcherofreturn.workers.dev** — every push to `main` is published automatically in a minute or two
(Cloudflare → Workers & Pages → zad-content → Deployments).

Then the app release with your public key and address can be built.

---

## B. Every update (a few minutes)

1. You receive the changed file(s), for example `DATA.json` and `EN.json`. Put them in `files/`, replacing the old ones. **Do not open and save them in an editor** (an editor can change invisible characters).
2. Sign:
   ```
   node sign.js
   ```
   It shows which files got a new version (for example `DATA v2, EN v2`).
3. Check:
   ```
   node sign.js check
   ```
4. Upload with GitHub Desktop: it lists the changed files and `manifest.json` → write a short summary (for example *Correction in Dua Kumayl*) → **Commit to main** → **Push origin**.
5. Cloudflare publishes within a minute or two. Phones take it within a day, or at once with **Settings → تحديث المحتوى → تحقق الآن**. The change appears the next time the app is opened.

### Undo a wrong update
Put the previous version of the file back in `files/` (GitHub keeps every old version: open the file on GitHub → History), then sign and upload again. It gets a **higher** version number, so every phone replaces the wrong one.

### A change that needs a newer app (rare)
If a file uses something only a newer release understands, mark it so older apps ignore it:
```
node sign.js level 2 DATA
```
(only when told to; normally never needed).

---

## B2. Asking users to update the app (rare)

Only after the new version is **live on both Google Play and the App Store**:

```
node sign.js update 65 42          recommended: phones below Android build 65 / iOS build 42 see «يتوفر تحديث جديد» (Update / Later, again after 3 days)
node sign.js update 65 42 force    required: those phones show only «يُرجى تحديث التطبيق» until updated — serious problems only
node sign.js update off            remove the notice
node sign.js update                show the current notice
```
Then upload `manifest.json`. Normal signing (`node sign.js`) keeps the notice as it is. Only app releases 64 (Android) / 41 (iOS) and later understand it.

## C. Rules for the key

- Never upload the `.pem` file, never email or chat it, never put it in a zip of the project.
- Keep the password separate from the USB stick.
- If you think the key or the password has been seen by someone: tell straight away. The next app release will carry a new public key, and the old key stops working on updated phones.
- If the key is lost: nothing breaks, the app keeps working; updates pause until a release with a new key.

## D. What the phone checks (for reference)

1. `manifest.json` signed with the private key that matches the public key inside the app (ECDSA P-256 / SHA-256).
2. The publish number is not lower than the last one the phone accepted (no going back to old files).
3. Each file: newer version than the phone's, exact size, exact SHA-256 fingerprint, same structure as the built-in content, only the allowed formatting (`b em i span a sup br p h2 ul li small` with their known attributes; no scripts, no event attributes, no `javascript:` links).
4. Files are saved on the phone and used from the next opening; if anything fails, the phone keeps what it has.
5. Sources: Cloudflare (`zad-content.watcherofreturn.workers.dev`) first, then `cdn.jsdelivr.net/gh/watcherofreturn/zad-content@main/` as a backup.
