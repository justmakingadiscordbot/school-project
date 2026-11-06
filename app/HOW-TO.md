# School Portal app (Android)

A small Android app that opens the portal on a phone exactly like an installed
app: full screen, no address bar, no browser chrome. The data and the website
still run on the PC; the app points at it quietly.

Files:

- `school-portal.apk` — the app, signed and ready to install (updates install
  right over the old one).

## Install on the phone

1. Copy `school-portal.apk` to the phone (send it to yourself on WhatsApp or
   Telegram as a file, or plug a USB cable and copy it).
2. Open it; Android asks to allow "install from unknown sources" once. Accept.
3. Open the School Portal icon. That's it — no setup screen.

Log in with your account — or tap **Create account** and then:

- **Create a school** — you become its admin and get a 6-character join code, or
- **Join a school** — enter the code your school admin shared with you.

There are no demo accounts anymore: every school is built through the portal
itself, and the app always shows the latest portal features the moment the PC
runs the updated site.

Photo-of-paper upload in Teacher Zone opens the phone's camera directly from
the app. The system back button navigates inside the portal normally.

## How it decides where to connect

1. First it tries the public address it was shipped with
   (`https://...trycloudflare.com` HTTPS), for anywhere-in-the-world use.
2. If that is unreachable it silently falls back to the school PC's home
   network address (`http://192.168.1.2:3000`).
3. If both fail you get a paper-style "Can't reach the portal" page — this
   means the PC is off or you are offline. It explains starting `npm start`
   (or `host.bat` for a fresh public address).

After the first success every connection uses the address that worked.

## Changing the address by hand

**Press and hold anywhere** on the portal screen. A small dialog asks for the
address — useful when:

- `host.bat` printed a new public address after a restart (type the new
  `https://...` address in, press Open).
- Someone else's PC is hosting (type their address, e.g.
  `http://192.168.5.10:3000`).

## Hosting reminders

- Everything lives on the PC: the phone side only needs the app.
- The portal is reachable while the PC runs `npm start` (and, for the public
  address, the `host.bat` window stays open).
- The public address changes every time the tunnel restarts — after a restart,
  hold anywhere in the app and enter the fresh address.
- Same Wi-Fi (LAN) mode needs no extra setup beyond the PC running.
