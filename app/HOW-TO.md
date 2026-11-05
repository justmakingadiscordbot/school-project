# School Portal app (Android)

A small Android app that opens the portal full-screen on a phone. The data and
the website still run on the PC; the app just points at it.

Files:

- `school-portal.apk` — the app, signed and ready to install.
- (sources of the wrapper live outside this repo, it only wraps the web app)

## 1. Start the school portal on the PC

```
npm install
npm start
```

Leave the window open. The site runs at `http://localhost:3000`.

## 2. Let the phone reach the PC

- Phone and PC must be on the same Wi-Fi (or same network).
- One time, in an admin PowerShell on the PC:

```
netsh advfirewall firewall add rule name="School Portal 3000" dir=in action=allow protocol=TCP localport=3000
```

- Find the PC's address:

```
ipconfig
```

Use the IPv4 address next to your network card, e.g. `192.168.1.2`.
The address bar inside the app is pre-filled with the machine that built the
APK; change it if your PC has a different address and tap Go (it remembers).

## 3. Install the app on the phone

1. Copy `school-portal.apk` to the phone (send it to yourself on WhatsApp/Telegram
   as a file, or plug a USB cable and copy it).
2. Open it; Android asks to allow "install from unknown sources" once. Accept.
3. Open the app. It loads the portal; log in with any demo account:

| Role    | Email                | Password   |
| ------- | -------------------- | ---------- |
| admin   | admin@school.edu     | admin123   |
| teacher | harperr@school.edu   | teacher123 |
| student | alex@student.edu     | student123 |

Photo-of-paper upload in Teacher Zone opens the phone's camera directly from
the app. The system back button navigates inside the portal normally.

Notes:

Notes:

- The portal is only reachable while the PC is running `npm start` and the
  phone is on the same network. A different Wi-Fi or mobile data on the phone
  will show an error — return to the home network or change the address in
  the blue bar.

## Going public (HTTPS on the internet, any device)

Friends not on the same Wi-Fi? Double-click `host.bat` in the repo root. It
keeps the server running and gives a public `https://…trycloudflare.com`
address with a valid certificate. Anyone on the internet can open that
address, and the app works at that address too (type it in the blue bar,
mobile data included) — as long as the PC stays on and the window stays open.

The manual equivalent, with `npm start` already running:

```
%LOCALAPPDATA%\school-portal\cloudflared.exe tunnel --url http://localhost:3000
```

The address changes every time the tunnel restarts. A permanent name needs a
free Cloudflare account and a one-time `cloudflared login` — ask when needed.
