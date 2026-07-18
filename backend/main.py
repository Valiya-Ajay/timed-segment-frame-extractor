
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
import os
import uuid
import subprocess
import math
import json
import zipfile
import shutil

app = FastAPI()

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Directory setup
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")
PROCESSING_DIR = os.path.join(BASE_DIR, "processing")
DOWNLOADS_DIR = os.path.join(BASE_DIR, "downloads")

os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(PROCESSING_DIR, exist_ok=True)
os.makedirs(DOWNLOADS_DIR, exist_ok=True)

def clean_old_data():
    # Clean processing directory
    for item in os.listdir(PROCESSING_DIR):
        item_path = os.path.join(PROCESSING_DIR, item)
        if os.path.isdir(item_path):
            shutil.rmtree(item_path)
        else:
            os.remove(item_path)
    # Clean downloads directory
    for item in os.listdir(DOWNLOADS_DIR):
        item_path = os.path.join(DOWNLOADS_DIR, item)
        if os.path.isdir(item_path):
            shutil.rmtree(item_path)
        else:
            os.remove(item_path)

def parse_time(time_str):
    """Parse time string like 0:17.2 or 1:23:45.67 into seconds"""
    parts = time_str.split(':')
    if len(parts) == 3:
        hours, minutes, seconds = parts
        return float(hours)*3600 + float(minutes)*60 + float(seconds)
    elif len(parts) == 2:
        minutes, seconds = parts
        return float(minutes)*60 + float(seconds)
    else:
        return float(time_str)

def process_segment(video_path, segment_num, start_time, end_time, processing_dir, label=None):
    segment_dir = os.path.join(processing_dir, f"segment_{segment_num:03d}")
    # Clean up old segment directory if it exists
    if os.path.exists(segment_dir):
        shutil.rmtree(segment_dir)
    os.makedirs(segment_dir, exist_ok=True)
    
    frames_dir = os.path.join(segment_dir, "frames")
    os.makedirs(frames_dir, exist_ok=True)
    
    # Step 1: Trim video
    segment_video_path = os.path.join(segment_dir, "segment.mp4")
    trim_cmd = [
        "ffmpeg", "-ss", str(start_time), "-to", str(end_time),
        "-i", video_path, "-c", "copy", segment_video_path, "-y"
    ]
    subprocess.run(trim_cmd, check=True, capture_output=True)
    
    # Step 2: Calculate duration
    actual_duration = end_time - start_time
    ceil_duration = math.ceil(actual_duration)
    required_frames = ceil_duration * 4
    
    # Step 3: Extract frames with highest quality PNG settings
    frame_pattern = os.path.join(frames_dir, "frame_%03d.png")
    # Use FFmpeg's PNG codec with maximum quality
    frames_cmd = [
        "ffmpeg", "-i", segment_video_path, 
        "-vf", "fps=4", 
        "-c:v", "png", 
        "-pix_fmt", "rgb24",  # Use full RGB color space for better quality
        "-compression_level", "0",  # 0 = no compression (max quality)
        frame_pattern, "-y"
    ]
    subprocess.run(frames_cmd, check=True, capture_output=True)
    
    # Optional: Enhance frames using ImageMagick if available
    try:
        # Try magick (ImageMagick 7+ recommended command, works on Windows) first
        magick_cmd = "magick"
        # Check if ImageMagick is available
        subprocess.run([magick_cmd, "--version"], check=True, capture_output=True)
        # Enhance each extracted frame
        extracted_frames = sorted([f for f in os.listdir(frames_dir) if f.startswith("frame_") and f.endswith(".png")])
        for frame in extracted_frames:
            frame_path = os.path.join(frames_dir, frame)
            # Apply mild enhancement: normalize contrast and sharpen slightly
            enhance_cmd = [
                magick_cmd, frame_path,
                "-normalize",  # Adjust contrast to full range
                "-unsharp", "0x0.5",  # Mild sharpening
                frame_path
            ]
            subprocess.run(enhance_cmd, check=True, capture_output=True)
    except (subprocess.CalledProcessError, FileNotFoundError):
        # If magick fails, try convert (for older ImageMagick versions)
        try:
            convert_cmd = "convert"
            subprocess.run([convert_cmd, "--version"], check=True, capture_output=True)
            extracted_frames = sorted([f for f in os.listdir(frames_dir) if f.startswith("frame_") and f.endswith(".png")])
            for frame in extracted_frames:
                frame_path = os.path.join(frames_dir, frame)
                enhance_cmd = [
                    convert_cmd, frame_path,
                    "-normalize",
                    "-unsharp", "0x0.5",
                    frame_path
                ]
                subprocess.run(enhance_cmd, check=True, capture_output=True)
        except (subprocess.CalledProcessError, FileNotFoundError):
            # ImageMagick not available at all, skip enhancement
            pass
    
    # Step 4: Check and duplicate frames if needed
    extracted_frames = sorted([f for f in os.listdir(frames_dir) if f.startswith("frame_") and f.endswith(".png")])
    num_extracted = len(extracted_frames)
    
    if num_extracted < required_frames and num_extracted > 0:
        last_frame = extracted_frames[-1]
        last_frame_path = os.path.join(frames_dir, last_frame)
        for i in range(num_extracted + 1, required_frames + 1):
            new_frame_name = f"frame_{i:03d}.png"
            shutil.copy(last_frame_path, os.path.join(frames_dir, new_frame_name))
    
    # Rename frames to frame001.png format (without underscore)
    final_frames = sorted([f for f in os.listdir(frames_dir) if f.startswith("frame_") and f.endswith(".png")])
    for i, frame in enumerate(final_frames, 1):
        old_path = os.path.join(frames_dir, frame)
        new_path = os.path.join(frames_dir, f"frame{i:03d}.png")
        # Delete new_path if it already exists
        if os.path.exists(new_path):
            os.remove(new_path)
        os.rename(old_path, new_path)
    
    # Step 5: Create metadata
    metadata = {
        "segment": segment_num,
        "duration": round(actual_duration, 2),
        "ceil_duration": ceil_duration,
        "frames": required_frames,
        "interval_ms": 250,
        "label": label
    }
    metadata_path = os.path.join(segment_dir, "metadata.json")
    with open(metadata_path, "w") as f:
        json.dump(metadata, f)
    
    # Step 6: Create ZIP
    zip_path = os.path.join(processing_dir, f"segment_{segment_num:03d}.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zipf:
        for root, dirs, files in os.walk(segment_dir):
            for file in files:
                file_path = os.path.join(root, file)
                arcname = os.path.relpath(file_path, segment_dir)
                zipf.write(file_path, os.path.join(f"segment_{segment_num:03d}", arcname))
    
    return zip_path

@app.post("/upload")
async def upload_video(file: UploadFile = File(...)):
    if not file.filename.endswith(".mp4"):
        raise HTTPException(status_code=400, detail="Only MP4 files are accepted")
    
    # Clean old data before processing new video
    clean_old_data()
    
    # Also clean old uploads (optional, but keeps things tidy)
    for item in os.listdir(UPLOADS_DIR):
        item_path = os.path.join(UPLOADS_DIR, item)
        if os.path.isfile(item_path):
            os.remove(item_path)
    
    video_id = str(uuid.uuid4())
    file_path = os.path.join(UPLOADS_DIR, f"{video_id}.mp4")
    
    with open(file_path, "wb") as f:
        content = await file.read()
        f.write(content)
    
    return {"video_id": video_id}

@app.post("/process")
async def process_video(data: dict):
    video_id = data.get("video_id")
    segments_text = data.get("segments", "")
    
    if not video_id:
        raise HTTPException(status_code=400, detail="video_id is required")
    
    video_path = os.path.join(UPLOADS_DIR, f"{video_id}.mp4")
    if not os.path.exists(video_path):
        raise HTTPException(status_code=404, detail="Video not found")
    
    # Parse segments
    lines = [line.strip() for line in segments_text.split("\n") if line.strip()]
    segments = []
    current_segment = None
    time_buffer = []  # To collect parts of split time ranges
    
    for line in lines:
        # Ignore header lines
        if line.lower().startswith("label each segment") or line.lower().startswith("segments (") or line.lower().startswith("click a segment"):
            continue
        # Check if line is just (X.Xs) - ignore it
        if line.startswith("(") and line.endswith("s)"):
            continue
        # Check if line starts with a segment number (digits only)
        if line.isdigit():
            # Process any pending time_buffer for previous segment
            if current_segment and time_buffer:
                # Join buffer and parse
                full_time_line = " ".join(time_buffer).strip()
                if "→" in full_time_line or "-" in full_time_line:
                    parts = full_time_line.split("→") if "→" in full_time_line else full_time_line.split("-")
                    if len(parts) >= 2:
                        start_part = parts[0].strip()
                        end_part = parts[1].split("(")[0].strip()
                        current_segment["start"] = parse_time(start_part)
                        current_segment["end"] = parse_time(end_part)
            # Save previous segment
            if current_segment:
                segments.append(current_segment)
            # Start new segment
            current_segment = {"number": int(line), "start": None, "end": None, "label": None}
            time_buffer = []
        # If we're in a segment and don't have start/end yet, collect time parts
        elif current_segment and current_segment["start"] is None:
            # Add to time buffer if it's part of a time range
            if line == "→" or line == "-" or any(c.isdigit() for c in line):
                time_buffer.append(line)
                # Check if buffer has enough to parse
                full_time_line = " ".join(time_buffer).strip()
                if "→" in full_time_line or "-" in full_time_line:
                    parts = full_time_line.split("→") if "→" in full_time_line else full_time_line.split("-")
                    if len(parts) >= 2 and parts[0].strip() and parts[1].strip():
                        start_part = parts[0].strip()
                        end_part = parts[1].split("(")[0].strip()
                        current_segment["start"] = parse_time(start_part)
                        current_segment["end"] = parse_time(end_part)
                        time_buffer = []
        # Check for label line
        elif line.startswith("type label here...") or line.startswith("No label yet"):
            continue
        elif current_segment and current_segment["start"] is not None:
            # It's a label
            if current_segment["label"] is None:
                current_segment["label"] = line.strip()
            else:
                current_segment["label"] += " " + line.strip()
    
    # Add last segment
    if current_segment:
        segments.append(current_segment)
    
    segment_results = []
    
    # Process segments from new format (always try this first, even if we had header lines)
    if segments:
        for seg in segments:
            try:
                if seg["start"] is None or seg["end"] is None:
                    raise ValueError("Missing start or end time")
                
                zip_path = process_segment(
                    video_path, 
                    seg["number"], 
                    seg["start"], 
                    seg["end"], 
                    PROCESSING_DIR,
                    seg["label"]
                )
                segment_results.append({
                    "segment": seg["number"],
                    "label": seg["label"],
                    "success": True,
                    "zip_path": zip_path
                })
            except Exception as e:
                segment_results.append({
                    "segment": seg["number"],
                    "label": seg["label"],
                    "success": False,
                    "error": str(e)
                })
    else:
        # Fall back to old format
        for i, line in enumerate(lines, 1):
            try:
                times = line.split("-")
                if len(times) != 2:
                    raise ValueError(f"Invalid segment format: {line}")
                start_time = parse_time(times[0].strip())
                end_time = parse_time(times[1].strip())
                
                zip_path = process_segment(video_path, i, start_time, end_time, PROCESSING_DIR)
                segment_results.append({
                    "segment": i,
                    "success": True,
                    "zip_path": zip_path
                })
            except Exception as e:
                segment_results.append({
                    "segment": i,
                    "success": False,
                    "error": str(e)
                })
    
    # Create all_segments.zip
    all_zips = [res["zip_path"] for res in segment_results if res["success"]]
    all_zip_path = os.path.join(DOWNLOADS_DIR, "all_segments.zip")
    with zipfile.ZipFile(all_zip_path, "w", zipfile.ZIP_DEFLATED) as zipf:
        for zip_file in all_zips:
            arcname = os.path.basename(zip_file)
            zipf.write(zip_file, arcname)
    
    return {"results": segment_results}

@app.get("/download/all")
async def download_all():
    zip_path = os.path.join(DOWNLOADS_DIR, "all_segments.zip")
    if not os.path.exists(zip_path):
        raise HTTPException(status_code=404, detail="All segments ZIP not found")
    return FileResponse(zip_path, filename="all_segments.zip")

@app.get("/download/{segment_num}")
async def download_segment(segment_num: int):
    zip_path = os.path.join(PROCESSING_DIR, f"segment_{segment_num:03d}.zip")
    if not os.path.exists(zip_path):
        raise HTTPException(status_code=404, detail="Segment not found")
    return FileResponse(zip_path, filename=f"segment_{segment_num:03d}.zip")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
