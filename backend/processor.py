"""
Audio Steganography Processor
Ported from JavaScript SteganographyEngine class
Uses STFT/ISTFT with Hann windowing for high-quality spectral manipulation
"""

import numpy as np
from scipy import signal
from scipy.io import wavfile
from PIL import Image
import librosa
import soundfile as sf
from dataclasses import dataclass
from typing import Tuple, Optional
import io


@dataclass
class ProcessingParams:
    """Parameters for audio steganography processing"""
    intensity: float = 1.2
    freq_start: int = 6000
    freq_end: int = 18000
    contrast: float = 2.0
    blend_mode: str = "add"  # "add", "replace", "max"
    invert: bool = True


class SteganographyProcessor:
    """
    Audio Steganography Engine
    Embeds images into audio spectrograms using STFT-based spectral manipulation
    """
    
    def __init__(self, fft_size: int = 4096, hop_size: int = 512):
        self.fft_size = fft_size
        self.hop_size = hop_size
        self.sample_rate: Optional[int] = None
        self.original_audio: Optional[np.ndarray] = None
        self.processed_audio: Optional[np.ndarray] = None
    
    def load_audio(self, audio_path: str) -> Tuple[float, int, int]:
        """
        Load audio file and return metadata
        Returns: (duration, sample_rate, channels)
        """
        # Load audio with librosa (handles various formats)
        self.original_audio, self.sample_rate = librosa.load(
            audio_path, 
            sr=None,  # Preserve original sample rate
            mono=True  # Convert to mono for processing
        )
        
        duration = len(self.original_audio) / self.sample_rate
        return duration, self.sample_rate, 1
    
    def load_audio_from_bytes(self, audio_bytes: bytes, filename: str) -> Tuple[float, int, int]:
        """
        Load audio from bytes buffer
        Returns: (duration, sample_rate, channels)
        """
        # Write to temporary buffer and load with librosa
        audio_buffer = io.BytesIO(audio_bytes)
        
        # Use soundfile to read from buffer (better format support)
        try:
            self.original_audio, self.sample_rate = sf.read(audio_buffer)
            # Convert to mono if stereo
            if len(self.original_audio.shape) > 1:
                self.original_audio = np.mean(self.original_audio, axis=1)
        except Exception:
            # Fallback: save to temp file and use librosa
            import tempfile
            import os
            suffix = os.path.splitext(filename)[1]
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                tmp.write(audio_bytes)
                tmp_path = tmp.name
            
            self.original_audio, self.sample_rate = librosa.load(tmp_path, sr=None, mono=True)
            os.unlink(tmp_path)
        
        self.original_audio = self.original_audio.astype(np.float32)
        duration = len(self.original_audio) / self.sample_rate
        return duration, self.sample_rate, 1
    
    def process_image(self, image_bytes: bytes, params: ProcessingParams) -> np.ndarray:
        """
        Process image for embedding into spectrogram
        Returns: 2D numpy array of processed image data (0-1 range)
        """
        # Load image
        img = Image.open(io.BytesIO(image_bytes))
        
        # Convert to grayscale
        img = img.convert('L')
        
        # Calculate spectrogram dimensions
        num_samples = len(self.original_audio)
        num_frames = (num_samples - self.fft_size) // self.hop_size + 1
        
        freq_bin_width = self.sample_rate / self.fft_size
        start_bin = int(params.freq_start / freq_bin_width)
        end_bin = min(int(params.freq_end / freq_bin_width), self.fft_size // 2)
        num_bins = end_bin - start_bin
        
        # Resize image to fit spectrogram dimensions
        img_resized = img.resize((num_frames, num_bins), Image.Resampling.LANCZOS)
        
        # Convert to numpy array and normalize
        img_data = np.array(img_resized, dtype=np.float32) / 255.0
        
        # Apply contrast enhancement (power function)
        img_data = np.power(img_data, 1.0 / params.contrast)
        
        # Invert if needed (white on black works better for spectrograms)
        if params.invert:
            img_data = 1.0 - img_data
        
        # Clamp values
        img_data = np.clip(img_data, 0.0, 1.0)
        
        return img_data, start_bin, end_bin, num_frames
    
    def create_hann_window(self, size: int) -> np.ndarray:
        """Create Hann window for STFT"""
        return signal.windows.hann(size, sym=False)
    
    def stft(self, audio: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
        """
        Compute Short-Time Fourier Transform
        Returns: (magnitudes, phases) - both as 2D arrays [frames, bins]
        """
        window = self.create_hann_window(self.fft_size)
        num_samples = len(audio)
        num_frames = (num_samples - self.fft_size) // self.hop_size + 1
        
        magnitudes = []
        phases = []
        
        for frame in range(num_frames):
            start = frame * self.hop_size
            end = start + self.fft_size
            
            # Extract frame and apply window
            frame_data = audio[start:end] * window
            
            # Compute FFT
            spectrum = np.fft.rfft(frame_data)
            
            # Extract magnitude and phase
            mag = np.abs(spectrum)
            phase = np.angle(spectrum)
            
            magnitudes.append(mag)
            phases.append(phase)
        
        return np.array(magnitudes), np.array(phases)
    
    def istft(self, magnitudes: np.ndarray, phases: np.ndarray) -> np.ndarray:
        """
        Compute Inverse Short-Time Fourier Transform with overlap-add
        Returns: Reconstructed audio signal
        """
        window = self.create_hann_window(self.fft_size)
        num_frames = len(magnitudes)
        
        # Output buffer
        output_length = (num_frames - 1) * self.hop_size + self.fft_size
        output = np.zeros(output_length, dtype=np.float32)
        window_sum = np.zeros(output_length, dtype=np.float32)
        
        for frame in range(num_frames):
            # Reconstruct complex spectrum
            spectrum = magnitudes[frame] * np.exp(1j * phases[frame])
            
            # Compute IFFT
            frame_data = np.fft.irfft(spectrum, n=self.fft_size)
            
            # Apply window and overlap-add
            start = frame * self.hop_size
            end = start + self.fft_size
            
            output[start:end] += frame_data * window
            window_sum[start:end] += window ** 2
        
        # Normalize by window sum (COLA condition)
        window_sum = np.maximum(window_sum, 1e-8)
        output /= window_sum
        
        return output
    
    def embed_image(self, magnitudes: np.ndarray, image_data: np.ndarray,
                    start_bin: int, end_bin: int, params: ProcessingParams) -> np.ndarray:
        """
        Embed processed image data into magnitude spectrogram
        """
        num_frames = magnitudes.shape[0]
        img_height, img_width = image_data.shape
        
        # Calculate average magnitude in target frequency range for scaling
        target_mags = magnitudes[:, start_bin:end_bin]
        avg_mag = np.mean(target_mags)
        
        # Scale factor for image injection - significantly increased for visibility
        base_amplitude = avg_mag * params.intensity * 50.0
        
        # Create a copy of magnitudes to modify
        modified_mags = magnitudes.copy()
        
        for frame in range(num_frames):
            # Map frame to image x-coordinate
            img_x = int((frame / num_frames) * img_width)
            img_x = min(img_x, img_width - 1)
            
            for bin_idx in range(start_bin, end_bin):
                # Map bin to image y-coordinate (inverted - higher freq = top of image)
                local_bin = bin_idx - start_bin
                num_bins = end_bin - start_bin
                img_y = (num_bins - 1) - int((local_bin / num_bins) * img_height)
                img_y = max(0, min(img_y, img_height - 1))
                
                # Get pixel brightness
                brightness = image_data[img_y, img_x]
                
                # Calculate injection magnitude
                injection_mag = brightness * base_amplitude
                
                # Apply blend mode
                if params.blend_mode == "add":
                    modified_mags[frame, bin_idx] += injection_mag
                elif params.blend_mode == "replace":
                    modified_mags[frame, bin_idx] = (
                        modified_mags[frame, bin_idx] * (1 - brightness * 0.8) + injection_mag
                    )
                elif params.blend_mode == "max":
                    modified_mags[frame, bin_idx] = max(
                        modified_mags[frame, bin_idx], injection_mag
                    )
        
        return modified_mags
    
    def process(self, image_bytes: bytes, params: ProcessingParams,
                progress_callback=None) -> np.ndarray:
        """
        Main processing pipeline: embed image into audio spectrogram
        Returns: Processed audio signal
        """
        if self.original_audio is None:
            raise ValueError("No audio loaded. Call load_audio first.")
        
        if progress_callback:
            progress_callback(0, "Starting", "Preparing audio data...")
        
        # Step 1: Process image
        if progress_callback:
            progress_callback(5, "Processing Image", "Resizing and enhancing...")
        
        image_data, start_bin, end_bin, num_frames = self.process_image(image_bytes, params)
        
        # Step 2: Compute STFT
        if progress_callback:
            progress_callback(15, "Analyzing", "Computing STFT...")
        
        magnitudes, phases = self.stft(self.original_audio)
        
        # Step 3: Embed image
        if progress_callback:
            progress_callback(40, "Embedding", "Injecting image into spectrum...")
        
        modified_mags = self.embed_image(magnitudes, image_data, start_bin, end_bin, params)
        
        # Step 4: Reconstruct audio
        if progress_callback:
            progress_callback(70, "Synthesizing", "Reconstructing audio via ISTFT...")
        
        reconstructed = self.istft(modified_mags, phases)
        
        # Step 5: Normalize and trim to original length
        if progress_callback:
            progress_callback(90, "Finalizing", "Normalizing output...")
        
        # Trim to original length
        original_length = len(self.original_audio)
        if len(reconstructed) > original_length:
            reconstructed = reconstructed[:original_length]
        
        # Normalize to prevent clipping
        max_val = np.max(np.abs(reconstructed))
        if max_val > 0:
            reconstructed = reconstructed / max_val * 0.95
        
        self.processed_audio = reconstructed
        
        if progress_callback:
            progress_callback(100, "Complete", "Image embedded successfully!")
        
        return reconstructed
    
    def export_wav(self, output_path: str = None) -> bytes:
        """
        Export processed audio as WAV file
        Returns: WAV file as bytes if no output_path specified
        """
        if self.processed_audio is None:
            raise ValueError("No processed audio. Call process first.")
        
        # Convert to 16-bit integer
        audio_int16 = (self.processed_audio * 32767).astype(np.int16)
        
        if output_path:
            wavfile.write(output_path, self.sample_rate, audio_int16)
            return None
        else:
            # Write to bytes buffer
            buffer = io.BytesIO()
            wavfile.write(buffer, self.sample_rate, audio_int16)
            buffer.seek(0)
            return buffer.read()
    
    def generate_spectrogram(self, audio: np.ndarray = None) -> np.ndarray:
        """
        Generate spectrogram image data for visualization
        Returns: 2D array of spectrogram values (dB scale)
        """
        if audio is None:
            audio = self.processed_audio if self.processed_audio is not None else self.original_audio
        
        if audio is None:
            raise ValueError("No audio data available")
        
        # Compute spectrogram using librosa
        S = librosa.stft(audio, n_fft=2048, hop_length=256)
        S_db = librosa.amplitude_to_db(np.abs(S), ref=np.max)
        
        return S_db


# Text to Image converter for text mode
class TextToImage:
    """Convert text to image for spectrogram embedding"""
    
    @staticmethod
    def generate(text: str, font_size: int = 80, 
                 font_name: str = "Impact",
                 layout: str = "center",
                 width: int = 1200, height: int = 300) -> bytes:
        """
        Generate an image from text
        Returns: PNG image as bytes
        """
        from PIL import Image, ImageDraw, ImageFont
        
        # Create black image
        img = Image.new('L', (width, height), color=0)
        draw = ImageDraw.Draw(img)
        
        # Try to load font, fallback to default
        try:
            font = ImageFont.truetype(font_name, font_size)
        except (OSError, IOError):
            try:
                # Try common system fonts
                for fallback in ['arial.ttf', 'Arial.ttf', 'DejaVuSans.ttf', 
                                '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']:
                    try:
                        font = ImageFont.truetype(fallback, font_size)
                        break
                    except (OSError, IOError):
                        continue
                else:
                    font = ImageFont.load_default()
            except:
                font = ImageFont.load_default()
        
        if layout == "center":
            # Center text
            bbox = draw.textbbox((0, 0), text, font=font)
            text_width = bbox[2] - bbox[0]
            text_height = bbox[3] - bbox[1]
            x = (width - text_width) // 2
            y = (height - text_height) // 2
            draw.text((x, y), text, fill=255, font=font)
            
        elif layout == "repeat":
            # Repeat text across image
            bbox = draw.textbbox((0, 0), text + "   ", font=font)
            text_width = bbox[2] - bbox[0]
            line_height = int(font_size * 1.2)
            
            y = 0
            row = 0
            while y < height:
                x = -text_width // 2 if row % 2 else 0
                while x < width:
                    draw.text((x, y), text, fill=255, font=font)
                    x += text_width
                y += line_height
                row += 1
                
        elif layout == "wave":
            # Wave pattern
            import math
            char_spacing = font_size * 0.6
            amplitude = height * 0.3
            x = 0
            i = 0
            while x < width:
                char = text[i % len(text)]
                y = height // 2 + int(math.sin(x * 0.02) * amplitude)
                draw.text((x, y - font_size // 2), char, fill=255, font=font)
                x += char_spacing
                i += 1
        
        # Convert to bytes
        buffer = io.BytesIO()
        img.save(buffer, format='PNG')
        buffer.seek(0)
        return buffer.read()
