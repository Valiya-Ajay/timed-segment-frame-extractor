# Timed Segment Frame Extractor

A local tool for cutting an MP4 video into timed segments and extracting each segment as a sequence of frames, packaged as ready-to-download ZIP files.

You provide a video and a list of time ranges (with optional labels); the app trims each segment, extracts frames at 4 frames per second, optionally sharpens them, and bundles each segment's frames plus metadata into its own ZIP — with an option to download everything at once.

## Features

- Upload an MP4 video through the browser
- Paste segment timings (start/end, optionally labeled) and preview them in a parsed table before processing
- Automatic per-segment processing:
  - Trims the video to the given time range
  - Extracts frames at 4 fps as high-quality PNGs
  - Applies mild contrast normalization and sharpening if ImageMagick is installed
  - Pads frame count if extraction falls short of the expected total
  - Writes a `metadata.json` for each segment (duration, frame count, interval, label)
  - Packages each segment into its own ZIP
- Download individual segment ZIPs or a combined `all_segments.zip`

## Requirements

- Python 3.10+
- Node.js 18+
- FFmpeg (must be available on your system `PATH`)
- ImageMagick (optional — enables frame sharpening/normalization; the app works fine without it)

## Setup

### Backend

1. Install Python dependencies:
```bash
   cd backend
   pip install -r requirements.txt
```

2. Start the backend server:
```bash
   python main.py
```
   The API runs at `http://localhost:8000`.

### Frontend

1. Install npm dependencies:
```bash
   cd frontend
   npm install
```

2. Start the frontend dev server:
```bash
   npm run dev
```
   The app runs at `http://localhost:3000` (Vite will use the next available port, e.g. `3001`, if that one is taken).

> Keep both terminals (backend and frontend) running at the same time while using the app. If you close either one, just repeat its start step to bring it back up.

## Usage

1. Open your browser and go to the local URL shown in the frontend terminal (usually `http://localhost:3000`).
2. Select an MP4 video file and click **Upload Video**.
3. Paste your segment timings into the text box, for example:

1
0:02.5 → 0:08.7
intro shot
2
0:08.7 → 0:12.3
4. Click **Verify Segments** to preview how your input was parsed before processing.
5. Click **Process Video** to trim, extract frames, and package each segment.
6. Download individual segment ZIPs, or click **Download All ZIPs** for everything at once.

## Segment Timing Format

Each segment is written as:
<segment number>
<start time> → <end time>
<optional label>
````

Times can be SS.s, M:SS.s, or H:MM:SS.s.
The separator between start and end can be → or -.
The label line is optional; leave it blank if you don't want one.
Separate segments with a blank line for readability (not required, but recommended).

Notes

Uploading a new video clears any previous processing/download data — the app works on one video at a time.
CORS is fully open in the backend for local development convenience; do not deploy this as-is to a public server without adding proper access controls.