# Audio Steganography Studio

A full-stack application for embedding images into audio spectrograms! Made with love (and a great usecase)

![Architecture](https://img.shields.io/badge/Architecture-Client%2FServer-blue)
![Frontend](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB)
![Backend](https://img.shields.io/badge/Backend-FastAPI%20%2B%20Python-009688)

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Frontend (React)                         │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ File Upload │  │  Controls   │  │  Spectrogram Canvas     │  │
│  │ (Audio/Img) │  │  (Sliders)  │  │  (Client-side FFT)      │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
│                            │                                     │
│                    POST /api/process                             │
│                    (FormData: audio, image, params)              │
└────────────────────────────┼────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Backend (FastAPI)                           │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ File Storage│  │  STFT/ISTFT │  │  Image Embedding        │  │
│  │ ./uploads/  │  │  (NumPy)    │  │  (Spectral Injection)   │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
│                            │                                     │
│                    Response: WAV Blob                            │
└─────────────────────────────────────────────────────────────────┘
```

## Features

- **Image Embedding**: Inject images into audio spectrograms using STFT-based spectral manipulation
- **Text Mode**: Generate text images to embed messages in spectrograms
- **Real-time Visualization**: Client-side spectrogram generation for instant verification
- **Adjustable Parameters**: Intensity, frequency range, contrast, blend modes
- **Presets**: Quick settings for different use cases (Visible, Balanced, Hidden, Maximum)
- **Lossless Export**: WAV output to preserve embedded visual data
- **User File Storage**: Organized file storage by username

## Project Structure

```
├── backend/
│   ├── main.py           # FastAPI application & routes
│   ├── processor.py      # DSP logic (STFT, image embedding, ISTFT)
│   └── requirements.txt  # Python dependencies
│
├── frontend/
│   ├── src/
│   │   ├── App.jsx       # Main React component
│   │   ├── api.js        # API utilities & Spectrogram generator
│   │   ├── main.jsx      # React entry point
│   │   └── index.css     # Tailwind CSS styles
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── tailwind.config.js
│
└── README.md
```

## Prerequisites

- **Python 3.9+**
- **Node.js 18+**
- **npm** or **yarn**

## Installation & Running

### 1. Backend Setup

```bash
# Navigate to backend directory
cd backend

# Create virtual environment (recommended)
python -m venv venv

# Activate virtual environment
# On Windows:
venv\Scripts\activate
# On macOS/Linux:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Run the server
python main.py
# Or with uvicorn directly:
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The backend will be available at: `http://localhost:8000`

### 2. Frontend Setup

```bash
# Navigate to frontend directory (in a new terminal)
cd frontend

# Install dependencies
npm install

# Run the development server
npm run dev
```

The frontend will be available at: `http://localhost:5173`

## Usage

1. **Open the frontend** at `http://localhost:5173`

2. **Enter your username** (optional, defaults to "guest")

3. **Upload an audio file** (MP3, WAV, OGG, etc.)

4. **Choose input type:**
   - **Image Mode**: Upload a PNG/JPG image
   - **Text Mode**: Enter text and click "Generate Text Image"

5. **Adjust parameters:**
   - **Intensity**: How strong the image appears (0.1 - 2.0)
   - **Frequency Start**: Lower bound (higher = less audible)
   - **Frequency End**: Upper bound
   - **Contrast**: Enhance image visibility
   - **Blend Mode**: How image is mixed with audio
   - **Invert**: Toggle for dark images

6. **Use Quick Presets** for common configurations:
   -  **Visible**: Maximum clarity (audible)
   -  **Balanced**: Good clarity, subtle sound
   -  **Hidden**: High frequencies, nearly inaudible
   -  **Maximum**: Extreme clarity

7. **Click "Process & Embed"** to send to server

8. **Verify the output** by viewing the processed spectrogram

9. **Download the WAV file** to preserve the visual data

## API Endpoints

### `POST /api/process`
Process audio with embedded image/text.

**Form Data:**
- `audio`: Audio file (required)
- `image`: Image file (optional if text_mode)
- `username`: String (default: "guest")
- `intensity`: Float (0.1 - 2.0)
- `freq_start`: Integer (Hz)
- `freq_end`: Integer (Hz)
- `contrast`: Float (1.0 - 4.0)
- `blend_mode`: "add" | "replace" | "max"
- `invert`: Boolean
- `text_mode`: Boolean
- `text_content`: String
- `text_font`: String
- `text_size`: Integer
- `text_layout`: "center" | "repeat" | "wave"

**Response:** WAV audio file blob

### `POST /api/generate-text-image`
Generate a preview image from text.

### `GET /api/presets`
Get available processing presets.

### `GET /api/users/{username}/files`
List uploaded files for a user.

### `GET /api/health`
Health check endpoint.

## DSP Algorithm

The steganography algorithm uses Short-Time Fourier Transform (STFT) for spectral manipulation:

1. **Load Audio**: Decode audio to mono float32 samples
2. **Compute STFT**: 
   - FFT size: 4096 samples
   - Hop size: 512 samples (87.5% overlap)
   - Window: Hann (raised cosine)
3. **Process Image**:
   - Resize to match spectrogram dimensions (frames × frequency bins)
   - Convert to grayscale
   - Apply contrast enhancement
   - Optional inversion
4. **Embed Image**:
   - Map image pixels to frequency bins in target range
   - Scale by intensity factor relative to average magnitude
   - Apply blend mode (additive, replace, or maximum)
5. **Reconstruct Audio**:
   - Apply ISTFT with overlap-add synthesis
   - Normalize to prevent clipping

## Tips for Best Results

- **Use high-contrast images** (logos, text, simple shapes)
- **Impact font** works best for text mode
- **Higher frequencies (10kHz+)** are less audible
- **Start with "Visible" preset** to verify, then reduce intensity
- **Always export as WAV** - MP3/AAC compression destroys the image
- **Enable "Invert"** for images with dark backgrounds

## Troubleshooting

### Backend won't start
- Ensure Python 3.9+ is installed
- Check that all dependencies are installed: `pip install -r requirements.txt`
- Make sure port 8000 is not in use

### Frontend can't connect to backend
- Verify backend is running on port 8000
- Check the Vite proxy configuration in `vite.config.js`
- Look for CORS errors in browser console

### Processing fails
- Check backend terminal for error messages
- Ensure audio file is valid and not corrupted
- Try a smaller audio file for testing

### Image not visible in spectrogram
- Increase intensity to 1.5+
- Lower the frequency start to 2000 Hz
- Enable invert if image has dark background
- Use the "Visible" or "Maximum" preset

## License

MIT License - Feel free to use and modify for your projects.
"# effective-octo-parakeet" 
