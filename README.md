# quickapps

quickapps is a desktop edge sidebar for launching apps, websites, files, and modular sidedock extensions. It includes searchable shortcuts, quick-add flows, drag-and-drop, keyboard shortcuts, and configurable appearance.

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Run in a browser

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. The browser preview simulates the desktop; launching local apps and paths requires the Electron desktop app.

## Run the desktop app

```sh
npm install
npm run electron:dev
```

The command builds both the web interface and Electron main process before opening the app. `npm start` does the same.

## Build

```sh
npm run lint
npm run build
```

The production interface is written to `dist/`, and the Electron main and preload bundles are written to `dist-electron/`.

## Create a Windows installer

On a Windows x64 machine, run:

```sh
npm install
npm run dist:win
```

The NSIS installer is created in `release/` as `quickapps-Setup-1.0.0.exe`. It installs the app and offers desktop and Start menu shortcuts.
