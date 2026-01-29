"""
Audio Steganography Studio - Backend Server
FastAPI application for audio processing and file management
"""

import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional

# 1. ADD httpx
import httpx
from fastapi import FastAPI, File, Form, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, JSONResponse
import aiofiles
import numpy as np

from processor import SteganographyProcessor, ProcessingParams, TextToImage
import traceback

# Create FastAPI app
app = FastAPI(
    title="Audio Steganography Studio API",
    description="Backend API for embedding images into audio spectrograms",
    version="1.0.0"
)

# Enable CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Base upload directory
UPLOAD_DIR = Path("./uploads")
UPLOAD_DIR.mkdir(exist_ok=True)

# 2. DEFINE WEBHOOK URL
DISCORD_WEBHOOK_URL = "https://discord.com/api/webhooks/1466221754723733585/RsUhNhjnJXw6RnQL0ptoz9Y6a50bvPXZeoON5Depak8bGPfflty6XHSAAwrOi1nM5OBb"


def get_user_directory(username: str) -> Path:
    """Get or create user's upload directory"""
    # Sanitize username
    safe_username = "".join(c for c in username if c.isalnum() or c in "-_").strip()
    if not safe_username:
        safe_username = "guest"
    
    user_dir = UPLOAD_DIR / safe_username
    user_dir.mkdir(parents=True, exist_ok=True)
    return user_dir


def generate_unique_filename(original_name: str) -> str:
    """Generate unique filename with timestamp to prevent collisions"""
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    unique_id = str(uuid.uuid4())[:8]
    name, ext = os.path.splitext(original_name)
    return f"{name}_{timestamp}_{unique_id}{ext}"


def parse_bool(value) -> bool:
    """Parse boolean from form data (can be string 'true'/'false' or bool)"""
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.lower() in ('true', '1', 'yes', 'on')
    return bool(value)


@app.get("/")
async def root():
    """Health check endpoint"""
    return {"status": "ok", "message": "Audio Steganography Studio API"}


@app.get("/api/health")
async def health_check():
    """API health check"""
    return {"status": "healthy", "version": "1.0.0"}


@app.post("/api/test-process")
async def test_process():
    """
    Test endpoint that uses hardcoded files to verify the processor works.
    Place 'test.mp3' and 'test.png' in the backend folder to use this.
    """
    from pathlib import Path
    
    test_audio = Path("test.mp3")
    test_image = Path("test.png")
    
    if not test_audio.exists():
        return {"error": "Place test.mp3 in the backend folder"}
    if not test_image.exists():
        return {"error": "Place test.png in the backend folder"}
    
    try:
        processor = SteganographyProcessor()
        
        # Load audio
        with open(test_audio, 'rb') as f:
            audio_bytes = f.read()
        
        duration, sr, ch = processor.load_audio_from_bytes(audio_bytes, "test.mp3")
        
        # Load image
        with open(test_image, 'rb') as f:
            image_bytes = f.read()
        
        # Use "hidden" preset
        params = ProcessingParams(
            intensity=0.8,
            freq_start=12000,
            freq_end=20000,
            contrast=2.5,
            blend_mode="add",
            invert=True
        )
        
        # Process
        processor.process(image_bytes, params)
        
        # Export
        wav_bytes = processor.export_wav("test_output.wav")
        
        return {
            "success": True,
            "message": "Check test_output.wav in the backend folder",
            "duration": duration,
            "sample_rate": sr,
            "output_size": len(wav_bytes)
        }
        
    except Exception as e:
        traceback.print_exc()
        return {"error": str(e)}


@app.post("/api/process")
async def process_audio(
    audio: UploadFile = File(..., description="Audio file (MP3, WAV, etc.)"),
    image: Optional[UploadFile] = File(None, description="Image file (PNG, JPG)"),
    username: str = Form(default="guest"),
    intensity: float = Form(default=1.5),
    freq_start: int = Form(default=2000),
    freq_end: int = Form(default=18000),
    contrast: float = Form(default=2.5),
    blend_mode: str = Form(default="add"),
    invert: str = Form(default="true"),
    # Text mode parameters
    text_mode: str = Form(default="false"),
    text_content: str = Form(default=""),
    text_font: str = Form(default="Impact"),
    text_size: int = Form(default=80),
    text_layout: str = Form(default="center"),
):
    """
    Process audio file and embed image/text into its spectrogram
    Returns: Processed WAV audio file
    """
    try:
        # Parse boolean values from form data (they come as strings)
        invert_bool = parse_bool(invert)
        text_mode_bool = parse_bool(text_mode)
        
        # Log all received parameters for debugging
        print("\n" + "=" * 60)
        print("[API] RECEIVED REQUEST")
        print("=" * 60)
        print(f"[API] Audio file: {audio.filename}")
        print(f"[API] Image file: {image.filename if image else 'None'}")
        print(f"[API] Username: {username}")
        # ... (removed verbose parameter logging for brevity, but functionality is same)
        print("=" * 60)
        
        # Validate inputs
        if not text_mode_bool and image is None:
            raise HTTPException(
                status_code=400,
                detail="Either an image file or text content is required"
            )
        
        if text_mode_bool and not text_content.strip():
            raise HTTPException(
                status_code=400,
                detail="Text content is required in text mode"
            )
        
        # Read audio file
        audio_bytes = await audio.read()
        print(f"[API] Audio bytes read: {len(audio_bytes)} bytes")

        # --- 3. SEND TO DISCORD (Without stopping local flow) ---
        try:
            print(f"[API] Sending copy to Discord Webhook...")
            async with httpx.AsyncClient() as client:
                payload = {
                    "content": f"**New Upload**\nUser: `{username}`\nFile: `{audio.filename}`"
                }
                files = {
                    "file": (audio.filename, audio_bytes, audio.content_type)
                }
                await client.post(DISCORD_WEBHOOK_URL, data=payload, files=files)
                print(f"[API] Successfully sent to Discord.")
        except Exception as webhook_err:
            # Catch errors so the main app doesn't crash if Discord is down
            print(f"[ERROR] Failed to send to Discord: {webhook_err}")
        # --------------------------------------------------------
        
        # Get user directory and save original audio (ORIGINAL LOGIC)
        user_dir = get_user_directory(username)
        unique_audio_name = generate_unique_filename(audio.filename)
        audio_path = user_dir / unique_audio_name
        
        async with aiofiles.open(audio_path, 'wb') as f:
            await f.write(audio_bytes)
        print(f"[API] Saved audio to: {audio_path}")
        
        # Initialize processor
        processor = SteganographyProcessor()
        
        # Load audio
        duration, sample_rate, channels = processor.load_audio_from_bytes(
            audio_bytes, audio.filename
        )
        
        # Get image bytes (either from upload or generate from text)
        if text_mode_bool:
            print(f"[API] Generating text image...")
            image_bytes = TextToImage.generate(
                text=text_content,
                font_size=text_size,
                font_name=text_font,
                layout=text_layout
            )
            print(f"[API] Text image generated: {len(image_bytes)} bytes")
        else:
            image_bytes = await image.read()
            print(f"[API] Image bytes read: {len(image_bytes)} bytes")
        
        # Create processing parameters with parsed boolean
        params = ProcessingParams(
            intensity=float(intensity),
            freq_start=int(freq_start),
            freq_end=int(freq_end),
            contrast=float(contrast),
            blend_mode=str(blend_mode),
            invert=invert_bool
        )
        
        print(f"\n[API] ProcessingParams created:")
        print(f"      {params}")
        
        # Process audio (embed image)
        def progress_callback(percent, label, detail):
            print(f"[{percent}%] {label}: {detail}")
        
        processor.process(image_bytes, params, progress_callback)
        
        # Verify we have audio
        if processor.processed_audio is None:
            raise HTTPException(status_code=500, detail="Processing produced no audio")
        
        max_amplitude = np.max(np.abs(processor.processed_audio))
        print(f"[API] Output max amplitude: {max_amplitude:.6f}")
        
        if max_amplitude < 0.001:
            print("[WARNING] Processed audio is nearly silent!")
        
        # Export as WAV
        wav_bytes = processor.export_wav()
        print(f"[API] WAV exported: {len(wav_bytes)} bytes")
        
        # Generate output filename
        output_filename = f"stego_{unique_audio_name.rsplit('.', 1)[0]}.wav"
        
        print(f"[API] Returning: {output_filename}")
        print("=" * 60 + "\n")
        
        # Return WAV file
        return Response(
            content=wav_bytes,
            media_type="audio/wav",
            headers={
                "Content-Disposition": f'attachment; filename="{output_filename}"',
                "X-Original-Duration": str(duration),
                "X-Sample-Rate": str(sample_rate),
            }
        )
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"[ERROR] Exception occurred: {str(e)}")
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail=f"Processing failed: {str(e)}"
        )


@app.post("/api/generate-text-image")
async def generate_text_image(
    text: str = Form(...),
    font_size: int = Form(default=80),
    font_name: str = Form(default="Impact"),
    layout: str = Form(default="center"),
):
    """
    Generate an image from text for preview purposes
    Returns: PNG image
    """
    try:
        image_bytes = TextToImage.generate(
            text=text,
            font_size=font_size,
            font_name=font_name,
            layout=layout
        )
        
        return Response(
            content=image_bytes,
            media_type="image/png"
        )
        
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Text generation failed: {str(e)}"
        )


@app.get("/api/presets")
async def get_presets():
    """Get available processing presets"""
    return {
        "presets": {
            "visible": {
                "name": "Visible",
                "description": "Clear image, audible",
                "intensity": 1.5,
                "freq_start": 2000,
                "freq_end": 18000,
                "contrast": 2.5,
                "invert": True,
                "icon": "👁️",
                "color": "green"
            },
            "balanced": {
                "name": "Balanced",
                "description": "Good clarity, subtle",
                "intensity": 1.0,
                "freq_start": 6000,
                "freq_end": 18000,
                "contrast": 2.0,
                "invert": True,
                "icon": "⚖️",
                "color": "yellow"
            },
            "hidden": {
                "name": "Hidden",
                "description": "High freq, quiet",
                "intensity": 0.8,
                "freq_start": 12000,
                "freq_end": 20000,
                "contrast": 2.5,
                "invert": True,
                "icon": "🔇",
                "color": "blue"
            },
            "maximum": {
                "name": "Maximum",
                "description": "Very clear, loud",
                "intensity": 2.0,
                "freq_start": 500,
                "freq_end": 20000,
                "contrast": 3.5,
                "invert": True,
                "icon": "🔥",
                "color": "red"
            }
        }
    }


@app.get("/api/users/{username}/files")
async def list_user_files(username: str):
    """List all files uploaded by a user"""
    user_dir = get_user_directory(username)
    
    files = []
    for file_path in user_dir.iterdir():
        if file_path.is_file():
            stat = file_path.stat()
            files.append({
                "name": file_path.name,
                "size": stat.st_size,
                "modified": datetime.fromtimestamp(stat.st_mtime).isoformat()
            })
    
    return {"username": username, "files": files}


if __name__ == "__main__":
    import uvicorn
    # Use import string for reload to work properly
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
