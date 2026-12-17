# Homescreen

Ein Vollbild-Startbildschirm für Windows mit Widgets, Spiele-Schnellstart und dem Sprachassistenten Jarvis. Startet auf Wunsch mit Windows und lässt sich per Tastenkürzel (Strg + Alt + H) ein- und ausblenden.

![Vorschau](docs/vorschau.jpg)

## Funktionen

- **Zwei Hauptdesigns:** „Homescreen“ und „HomescreenPro“ mit Jahreszeiten-Szenen (Advent, Silvester, Geburtstag, Halloween) und Spielejahr.
- **Layouts:** Klassisch, Lounge (große Uhr, Spiele-Reihe mit Tastatur), Kommandozentrale, Gaming-Hub und Tagesplaner.
- **Widgets** lassen sich per Drag & Drop verschieben, in der Größe ändern und ausblenden: Uhr, Wetter, Kalender (auch per ICS-Link), Notizen, To-dos, Gewohnheiten, Timer und Pomodoro, CPU/RAM/GPU, Screenshots, Sound-Pad, Freunde und mehr.
- **Spiele:** Kacheln mit echten Spiel-Logos, Steam-Bibliothek, Spielzeit-Statistik, Game-Modus, Rang für League of Legends und Valorant, dazu ein Match-Verlauf.
- **Jarvis:** Sprachassistent mit lokaler Spracherkennung und Stimmen (Parakeet, Piper). Optional mit KI-Gehirn (Groq, Gemini oder Claude) für normale Sätze, dazu Gedächtnis, Erinnerungen und Morgen-Briefing.
- **Musik und Discord:** Spotify über die Windows-Mediensteuerung (ohne Anmeldung) oder verbunden mit Suche und Playlists, Discord-Status und Discord-Tasten per Sprache.
- **Profile:** Gaming, Arbeit, Chill, jeweils mit eigenem Layout, auch automatisch nach Uhrzeit.
- **Design:** Akzentfarben (auf Wunsch aus dem Album- oder Spielcover), Hintergründe, Jahreszeiten-Effekte, Mini-Leiste.
- **Sicherung:** täglich automatisch, Design-Codes zum Teilen.
- **Sicherheit:** Links, Steam-Spiele, Discord und Spotify starten direkt. Jedes andere Programm startet erst, wenn du es einmal in einem Windows-Fenster freigegeben hast.

Die Bedienung ist in der [ANLEITUNG.md](ANLEITUNG.md) beschrieben.

## Technik

[Tauri 2](https://tauri.app) mit einer Oberfläche in HTML, CSS und JavaScript ohne Framework (`src/`) und einem Windows-Teil in Rust (`src-tauri/`).

Voraussetzungen zum Bauen: [Node.js](https://nodejs.org), [Rust](https://rustup.rs) und die Visual Studio Build Tools (C++).

```bash
npm install
npm run dev     # zum Ausprobieren
npm run build   # erstellt den Installer
cd src-tauri && cargo test   # Tests des Windows-Teils
```

Ohne Tauri lässt sich die Oberfläche auch im Browser ansehen (`src/` mit einem einfachen Webserver öffnen). Sie läuft dann mit Beispieldaten.

## Updates veröffentlichen

Installierte Versionen prüfen beim Start `latest.json` und installieren signierte Updates selbst. Neue Versionen gehören als Dateien in ein [GitHub-Release](https://github.com/Halgoo/HomescreenPro/releases), nicht ins Repository. Der genaue Ablauf steht in [updates/README.md](updates/README.md).
