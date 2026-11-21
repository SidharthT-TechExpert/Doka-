# 🎵 Spotify Clone (Ad-Free YouTube Music Streaming)

An advanced, full-stack music streaming platform inspired by Spotify. It streams tracks from YouTube & YouTube Music completely **ad-free**, powered by a **NestJS** backend, **MongoDB** database, and a **React Native** cross-platform mobile application.

---

## 🌟 Key Architecture & Highlights

- **Pure Ad-Free Playback**: Uses YouTube InnerTube API with a sandboxed Node VM deciphering engine to extract direct, high-bitrate adaptive Opus/AAC audio streams (`googlevideo.com`) without audio/video advertisements.
- **Audio Proxy with Range Requests (HTTP 206)**: Built-in backend streaming proxy supporting byte-range requests for instant seeking, zero CORS issues, and smooth buffering.
- **MongoDB Database**: Automatically indexes and caches track metadata, album art, audio stream URLs, imported playlists, user libraries, and listening history.
- **Spotify Dark UI Design System**:
  - Mini-Player with live progress bar.
  - Full-Screen Modal Player with high-res artwork, scrub slider, shuffle, repeat, and like buttons.
  - Real-time Synced/Plain Lyrics Viewer.
  - Playlist Detail view with "Play All" and track queue management.
  - Real-time Search across YouTube Music.
- **Swagger Documentation**: Live OpenAPI documentation at `http://localhost:4000/api/docs`.

---

## 🏗️ Project Structure

```text
Spotify/
├── backend/                  # NestJS + MongoDB + YouTube Music Engine
│   ├── src/
│   │   ├── youtube/          # Stream deciphering & playlist parsing
│   │   ├── playlists/        # Playlist management & MongoDB import
│   │   ├── tracks/           # Track caching & play count tracking
│   │   ├── history/          # Listening sessions & recently played
│   │   ├── app.module.ts
│   │   └── main.ts           # Swagger & CORS setup
│   ├── .env
│   └── package.json
│
└── mobile/                   # React Native (Spotify UI + Audio Engine)
    ├── src/
    │   ├── api/              # Typed REST client
    │   ├── components/       # MiniPlayer, FullScreenPlayer, TrackItem, ImportModal
    │   ├── navigation/       # Bottom tabs & stack navigators
    │   ├── screens/          # Home, Search, Library, PlaylistDetail
    │   ├── services/         # Audio engine (expo-av with background mode)
    │   └── store/            # Zustand player store (queue, playback state)
    ├── App.tsx
    └── package.json
```

---

## 🚀 Getting Started

### 1. Prerequisites
- **Node.js** v20+ (Node v24 tested)
- **MongoDB** running locally on port `27017` or a MongoDB Atlas URI

### 2. Backend Setup (NestJS + MongoDB)
```bash
cd backend

# Install dependencies (already completed)
npm install

# Start the backend in development mode
npm run start:dev
```
- API Base URL: `http://localhost:4000`
- Swagger API Docs: `http://localhost:4000/api/docs`

### 3. Mobile App Setup (React Native)
```bash
cd mobile

# Install dependencies
npm install

# Start Expo development server
npm start
```
* Press `a` for Android emulator, `i` for iOS simulator, or scan the QR code with the **Expo Go** app on your physical Android or iPhone.
* **Note for Android Emulators**: The mobile app automatically points to `http://10.0.2.2:4000`.
* **Note for Physical Phones**: Change `BASE_URL` in `mobile/src/api/client.ts` to your computer's local Wi-Fi IP (e.g. `http://192.168.1.50:4000`).

---

## 📡 Core API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/playlists/import` | Import any YouTube playlist (e.g. `PLJaGUvJk-Zpg`) directly into MongoDB |
| `GET` | `/api/playlists` | Fetch all saved and imported playlists |
| `GET` | `/api/playlists/:id` | Get playlist with populated tracks |
| `GET` | `/api/youtube/stream/:videoId` | Get direct ad-free GoogleVideo stream URL |
| `GET` | `/api/youtube/proxy/:videoId` | Stream audio with HTTP Range support (`206 Partial Content`) |
| `GET` | `/api/youtube/search?q=...` | Search YouTube Music catalog |
| `GET` | `/api/youtube/lyrics/:videoId` | Fetch song lyrics |
| `GET` | `/api/tracks/top` | Get top played tracks in database |
| `POST` | `/api/history` | Log a listening session |
