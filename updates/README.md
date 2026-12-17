# Updates

Hier liegt `latest.json`. Jeder installierte Homescreen liest diese Datei beim Start und bietet neue Versionen zum Installieren an. Der Installer selbst gehört nicht ins Repository, sondern als Datei in ein GitHub-Release.

So veröffentlichst du ein Update:
1. Die Versionsnummer in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` und `package.json` erhöhen.
2. Mit gesetztem Signatur-Schlüssel (`TAURI_SIGNING_PRIVATE_KEY`) bauen: `npm run build`.
3. Auf GitHub ein Release mit dem Tag `vX.Y.Z` anlegen und den Installer (`Homescreen_X.Y.Z_x64-setup.exe`) und seine `.sig`-Datei hochladen.
4. In `latest.json` die Version, die Notizen, das Datum, die Signatur (Inhalt der `.sig`-Datei) und den Link auf den Installer im Release eintragen:
   `https://github.com/Halgoo/HomescreenPro/releases/download/vX.Y.Z/Homescreen_X.Y.Z_x64-setup.exe`
5. `latest.json` committen und pushen, und dieselbe Datei auch ins Release hochladen.
