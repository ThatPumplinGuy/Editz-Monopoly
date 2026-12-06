# Editz' Monopoly

[Open the live editor](https://thatpumplinguy.github.io/Editz-Monopoly/).

Edit videos locally in your browser. Add blur areas, adjust strength and radius, set precise start/end times, and export the finished clip. Video files stay in your browser and are not uploaded.

The YouTube downloader uses the API server to prepare video and audio files. When hosting the interface on GitHub Pages, set the `VITE_API_BASE_URL` repository variable to the deployed API URL; GitHub Pages cannot run the download service itself.

## Run locally

```sh
pnpm install
PORT=18716 BASE_PATH=/ pnpm --filter @workspace/local-video-blurrer run dev
```

## Checks

```sh
pnpm --filter @workspace/local-video-blurrer run typecheck
PORT=18716 BASE_PATH=/Editz-Monopoly/ pnpm --filter @workspace/local-video-blurrer run build
```

GitHub Pages deployment runs from `main` via GitHub Actions.
