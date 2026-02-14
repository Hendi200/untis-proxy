# WebUntis Proxy für Stundenplan-App

## Was ist das?

Ein kleiner Server der zwischen deiner Stundenplan-App und WebUntis vermittelt.
Die WebUntis-API funktioniert nicht direkt im Browser (kein CORS), 
deshalb braucht man diesen Proxy.

## Setup in 3 Schritten

### 1. Node.js installieren
Falls noch nicht vorhanden: https://nodejs.org (LTS Version)

### 2. Dependencies installieren
```bash
cd untis-proxy
npm install
```

### 3. Server starten
```bash
npm start
```

Der Server läuft dann auf `http://localhost:3001`.

## Wie es funktioniert

Deine Stundenplan-App sendet die WebUntis-Zugangsdaten an den Proxy.
Der Proxy loggt sich bei WebUntis ein, holt den Stundenplan, und gibt
die Daten formatiert zurück.

### API Endpoints

**POST /api/timetable**
```json
{
  "school": "Schulname",
  "server": "xyz.webuntis.com",
  "username": "dein-username",
  "password": "dein-passwort",
  "weekStart": "2026-02-09"  // optional, default = aktuelle Woche
}
```

Antwort:
```json
{
  "week": 7,
  "year": 2026,
  "monday": "2026-02-09",
  "slots": {
    "mo-1": { "s": "E", "t": "SGEU", "r": "O 1-01" },
    "di-3": { "s": "SP", "t": "MVCR", "r": "O TH1" }
  },
  "cancelled": {
    "mi-5": true
  },
  "changes": {
    "do-2": { "type": "room_change", "oldRoom": "O 1-01", "newRoom": "O 2-03" }
  }
}
```

**POST /api/validate** — Testet ob Login funktioniert

## Deployment

Für dauerhaften Betrieb (damit du den Server nicht immer manuell starten musst):

### Option A: Lokal im Hintergrund
```bash
npx pm2 start server.js --name untis-proxy
```

### Option B: Kostenlos online (Railway/Render)
1. Erstelle einen Account bei https://railway.app oder https://render.com
2. Verbinde dein GitHub-Repo
3. Deploye den `untis-proxy` Ordner
4. Setze in der Stundenplan-App die Server-URL

## Sicherheit

⚠️ Der Proxy speichert KEINE Zugangsdaten. 
Die werden nur für die Dauer der Anfrage verwendet.

Wenn du den Proxy online stellst, solltest du:
- HTTPS verwenden
- Optional: API-Key hinzufügen
- Den Zugriff auf deine eigene App beschränken
