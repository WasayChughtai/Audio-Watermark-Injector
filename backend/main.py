"""
Audio Steganography Studio - Backend Server
FastAPI application for audio processing and file management
"""

import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, JSONResponse
import aiofiles

from processor import SteganographyProcessor, ProcessingParams, TextToImage

# Create FastAPI app
app = FastAPI(
    title="Audio Steganography Studio API",
    description="Backend API for embedding images into audio spectrograms",
    version="1.0.0"
)

# Enable CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Base upload directory
UPLOAD_DIR = Path("./uploads")
UPLOAD_DIR.mkdir(exist_ok=True)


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


@app.get("/")
async def root():
    """Health check endpoint"""
    return {"status": "ok", "message": "Audio Steganography Studio API"}


@app.get("/api/health")
async def health_check():
    """API health check"""
    return {"status": "healthy", "version": "1.0.0"}


@app.post("/api/process")
async def process_audio(
    audio: UploadFile = File(..., description="Audio file (MP3, WAV, etc.)"),
    image: Optional[UploadFile] = File(None, description="Image file (PNG, JPG)"),
    username: str = Form(default="guest"),
    intensity: float = Form(default=1.2),
    freq_start: int = Form(default=6000),
    freq_end: int = Form(default=18000),
    contrast: float = Form(default=2.0),
    blend_mode: str = Form(default="add"),
    invert: bool = Form(default=True),
    # Text mode parameters
    text_mode: bool = Form(default=False),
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
        # Validate inputs
        if not text_mode and image is None:
            raise HTTPException(
                status_code=400,
                detail="Either an image file or text content is required"
            )
        
        if text_mode and not text_content.strip():
            raise HTTPException(
                status_code=400,
                detail="Text content is required in text mode"
            )
        
        # Read audio file
        audio_bytes = await audio.read()
        
        # Get user directory and save original audio
        user_dir = get_user_directory(username)
        unique_audio_name = generate_unique_filename(audio.filename)
        audio_path = user_dir / unique_audio_name
        
        async with aiofiles.open(audio_path, 'wb') as f:
            await f.write(audio_bytes)
        
        # Initialize processor
        processor = SteganographyProcessor(fft_size=4096, hop_size=512)
        
        # Load audio
        duration, sample_rate, channels = processor.load_audio_from_bytes(
            audio_bytes, audio.filename
        )
        
        # Get image bytes (either from upload or generate from text)
        if text_mode:
            image_bytes = TextToImage.generate(
                text=text_content,
                font_size=text_size,
                font_name=text_font,
                layout=text_layout
            )
        else:
            image_bytes = await image.read()
        
        # Create processing parameters
        params = ProcessingParams(
            intensity=intensity,
            freq_start=freq_start,
            freq_end=freq_end,
            contrast=contrast,
            blend_mode=blend_mode,
            invert=invert
        )
        
        # Process audio (embed image)
        def progress_callback(percent, label, detail):
            # In a production app, you might use WebSockets for real-time progress
            print(f"[{percent}%] {label}: {detail}")
        
        processor.process(image_bytes, params, progress_callback)
        
        # Export as WAV
        wav_bytes = processor.export_wav()
        
        # Generate output filename
        output_filename = f"stego_{unique_audio_name.rsplit('.', 1)[0]}.wav"
        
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
        import traceback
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
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
