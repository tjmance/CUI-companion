# ComfyUI Easy Side Kick

Private creator console for running ComfyUI workflows with a storyboard-first UI, mobile-friendly controls, image prompt analysis, and RunPod-backed generation.

## What this app does

- Imports ComfyUI workflow JSON and groups the main controls into creator-friendly sections.
- Lets you build storyboard shots, run them in order, and lock a winner before advancing.
- Supports the installed `LTX-2.3: Image to Video` template flow for video generation.
- Includes an Image Prompting tab to turn uploaded images into editable prompt packs.
- Works as a private web app on desktop and phone.

## Local development

1. Install dependencies:

```bash
npm install
```

2. Create your env file:

```bash
cp .env.example .env
```

3. Start the app:

```bash
npm run dev
```

The dev server binds to `0.0.0.0`, so devices on your local network can reach it if your firewall allows port `3000`.

## Use it on your phone on the same Wi-Fi

1. Run the app on your PC with `npm run dev` or `npm run start`.
2. Find your PC's local IP address, for example `192.168.1.42`.
3. On your phone, open:

```text
http://192.168.1.42:3000
```

4. Log in with your app password from `.env`.

If it does not load, Windows Firewall is usually the thing to open up first.

## Production self-hosting

This app is best deployed as a persistent Node or Docker service because it stores:

- app state
- uploaded source images
- generated preview assets

under `storage/` by default.

### Option A: plain Node server

```bash
npm install
npm run build
npm run start
```

Recommended environment variables:

```env
APP_PASSWORD=your-private-password
APP_SESSION_SECRET=replace-this-with-a-long-random-secret
APP_STORAGE_ROOT=./storage
```

Use a reverse proxy like Nginx or Caddy in front of the app if you are exposing it publicly.

### Option B: Docker

Build and run:

```bash
docker build -t comfyui-side-kick .
docker run -d \
  -p 3000:3000 \
  -e APP_PASSWORD=your-private-password \
  -e APP_SESSION_SECRET=replace-this-with-a-long-random-secret \
  -e APP_STORAGE_ROOT=/app/storage \
  -v $(pwd)/storage:/app/storage \
  --name comfyui-side-kick \
  comfyui-side-kick
```

Or use Compose:

```bash
docker compose up -d --build
```

## Health check

The app exposes:

```text
/api/health
```

Example:

```text
http://your-host:3000/api/health
```

## RunPod / ComfyUI setup

Inside the app Settings tab, configure:

- `RunPod Base URL`
- `Prompt API Path`: `/prompt`
- `History API Path`: `/history`
- `Media API Path`: `/view`

For LTX image-to-video:

1. Import your installed template JSON such as `video_ltx2_3_i2v.json`.
2. Confirm the Workflow tab shows it as `Installed Template`.
3. Generate a start image and select a winner.
4. Run the LTX clip from the Video tab.

## Notes

- The app currently uses filesystem storage, not cloud object storage.
- It is ideal for a single private user or a tightly controlled small setup.
- If you want public internet access, add HTTPS and a reverse proxy or tunnel.
