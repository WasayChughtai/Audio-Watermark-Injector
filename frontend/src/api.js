/**
 * API utilities for Audio Steganography Studio
 */

const API_BASE = '/api';

/**
 * Process audio with embedded image/text
 * @param {FormData} formData - Form data containing audio, image, and parameters
 * @returns {Promise<{blob: Blob, filename: string, duration: number, sampleRate: number}>}
 */
export async function processAudio(formData) {
  const response = await fetch(`${API_BASE}/process`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: 'Processing failed' }));
    throw new Error(error.detail || 'Processing failed');
  }

  const blob = await response.blob();
  const filename = response.headers.get('Content-Disposition')
    ?.match(/filename="(.+)"/)?.[1] || 'output.wav';
  const duration = parseFloat(response.headers.get('X-Original-Duration') || '0');
  const sampleRate = parseInt(response.headers.get('X-Sample-Rate') || '44100');

  return { blob, filename, duration, sampleRate };
}

/**
 * Generate text image preview
 * @param {Object} params - Text parameters
 * @returns {Promise<Blob>}
 */
export async function generateTextImage(params) {
  const formData = new FormData();
  formData.append('text', params.text);
  formData.append('font_size', params.fontSize);
  formData.append('font_name', params.fontName);
  formData.append('layout', params.layout);

  const response = await fetch(`${API_BASE}/generate-text-image`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error('Failed to generate text image');
  }

  return response.blob();
}

/**
 * Get available presets
 * @returns {Promise<Object>}
 */
export async function getPresets() {
  const response = await fetch(`${API_BASE}/presets`);
  if (!response.ok) {
    throw new Error('Failed to fetch presets');
  }
  return response.json();
}

/**
 * Check API health
 * @returns {Promise<boolean>}
 */
export async function checkHealth() {
  try {
    const response = await fetch(`${API_BASE}/health`);
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * List user files
 * @param {string} username 
 * @returns {Promise<Object>}
 */
export async function listUserFiles(username) {
  const response = await fetch(`${API_BASE}/users/${encodeURIComponent(username)}/files`);
  if (!response.ok) {
    throw new Error('Failed to list files');
  }
  return response.json();
}

/**
 * Spectrogram Generator (Client-side)
 * Generates spectrogram visualization from audio data
 */
export class SpectrogramGenerator {
  constructor() {
    this.audioContext = null;
    this.fftSize = 2048;
  }

  async init() {
    if (!this.audioContext) {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    return this;
  }

  async decodeAudio(blob) {
    const arrayBuffer = await blob.arrayBuffer();
    return this.audioContext.decodeAudioData(arrayBuffer);
  }

  // Hann window
  hann(n, N) {
    return 0.5 * (1 - Math.cos(2 * Math.PI * n / (N - 1)));
  }

  // In-place FFT (Cooley-Tukey)
  fft(real, imag) {
    const n = real.length;

    // Bit reversal
    for (let i = 0, j = 0; i < n; i++) {
      if (j > i) {
        [real[i], real[j]] = [real[j], real[i]];
        [imag[i], imag[j]] = [imag[j], imag[i]];
      }
      let m = n >> 1;
      while (m >= 1 && j >= m) {
        j -= m;
        m >>= 1;
      }
      j += m;
    }

    // FFT
    for (let mmax = 1; mmax < n; mmax <<= 1) {
      const theta = -Math.PI / mmax;

      for (let m = 0; m < mmax; m++) {
        const angle = m * theta;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);

        for (let i = m; i < n; i += mmax << 1) {
          const j = i + mmax;
          const tr = wr * real[j] - wi * imag[j];
          const ti = wr * imag[j] + wi * real[j];
          real[j] = real[i] - tr;
          imag[j] = imag[i] - ti;
          real[i] += tr;
          imag[i] += ti;
        }
      }
    }
  }

  // Color map functions
  colorMap(value, name = 'inferno') {
    const v = Math.max(0, Math.min(1, value));

    switch (name) {
      case 'inferno':
        if (v < 0.25) {
          const t = v / 0.25;
          return [Math.floor(t * 80), Math.floor(t * 18), Math.floor(50 + t * 80)];
        } else if (v < 0.5) {
          const t = (v - 0.25) / 0.25;
          return [Math.floor(80 + t * 120), Math.floor(18 + t * 30), Math.floor(130 - t * 80)];
        } else if (v < 0.75) {
          const t = (v - 0.5) / 0.25;
          return [Math.floor(200 + t * 55), Math.floor(48 + t * 100), Math.floor(50 - t * 50)];
        } else {
          const t = (v - 0.75) / 0.25;
          return [255, Math.floor(148 + t * 107), Math.floor(t * 100)];
        }

      case 'viridis':
        if (v < 0.33) {
          const t = v / 0.33;
          return [Math.floor(68 - t * 20), Math.floor(1 + t * 80), Math.floor(84 + t * 40)];
        } else if (v < 0.66) {
          const t = (v - 0.33) / 0.33;
          return [Math.floor(48 + t * 80), Math.floor(81 + t * 80), Math.floor(124 - t * 40)];
        } else {
          const t = (v - 0.66) / 0.34;
          return [Math.floor(128 + t * 125), Math.floor(161 + t * 70), Math.floor(84 - t * 60)];
        }

      case 'magma':
        if (v < 0.25) {
          const t = v / 0.25;
          return [Math.floor(t * 50), Math.floor(t * 10), Math.floor(20 + t * 60)];
        } else if (v < 0.5) {
          const t = (v - 0.25) / 0.25;
          return [Math.floor(50 + t * 130), Math.floor(10 + t * 20), Math.floor(80 + t * 50)];
        } else if (v < 0.75) {
          const t = (v - 0.5) / 0.25;
          return [Math.floor(180 + t * 60), Math.floor(30 + t * 80), Math.floor(130 - t * 30)];
        } else {
          const t = (v - 0.75) / 0.25;
          return [Math.floor(240 + t * 15), Math.floor(110 + t * 120), Math.floor(100 + t * 100)];
        }

      case 'grayscale':
      default:
        const g = Math.floor(v * 255);
        return [g, g, g];
    }
  }

  generateSpectrogram(buffer, canvas, colorMapName = 'inferno') {
    const ctx = canvas.getContext('2d');
    const data = buffer.getChannelData(0);
    const sampleRate = buffer.sampleRate;

    const fftSize = this.fftSize;
    const hopSize = 256;
    const numFrames = Math.floor((data.length - fftSize) / hopSize);

    // Set canvas size
    canvas.width = Math.min(numFrames, 2000);
    canvas.height = 512;

    const window = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      window[i] = this.hann(i, fftSize);
    }

    // Compute spectrogram data
    const specData = [];
    let maxVal = 0;

    for (let frame = 0; frame < numFrames; frame++) {
      const start = frame * hopSize;
      const real = new Float32Array(fftSize);
      const imag = new Float32Array(fftSize);

      for (let i = 0; i < fftSize; i++) {
        real[i] = (data[start + i] || 0) * window[i];
      }

      this.fft(real, imag);

      const mags = new Float32Array(fftSize / 2);
      for (let i = 0; i < fftSize / 2; i++) {
        mags[i] = Math.sqrt(real[i] * real[i] + imag[i] * imag[i]);
        if (mags[i] > maxVal) maxVal = mags[i];
      }
      specData.push(mags);
    }

    // Render to canvas
    const imgData = ctx.createImageData(canvas.width, canvas.height);

    for (let x = 0; x < canvas.width; x++) {
      const frameIdx = Math.floor((x / canvas.width) * specData.length);
      const frame = specData[frameIdx];

      for (let y = 0; y < canvas.height; y++) {
        const binIdx = Math.floor(((canvas.height - 1 - y) / canvas.height) * (fftSize / 2));
        const mag = frame[binIdx] || 0;

        // Log scale with dB
        const db = 20 * Math.log10(mag / maxVal + 1e-10);
        const normalized = Math.max(0, Math.min(1, (db + 80) / 80));

        const [r, g, b] = this.colorMap(normalized, colorMapName);

        const idx = (y * canvas.width + x) * 4;
        imgData.data[idx] = r;
        imgData.data[idx + 1] = g;
        imgData.data[idx + 2] = b;
        imgData.data[idx + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // Draw frequency labels
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '10px monospace';
    const nyquist = sampleRate / 2;
    [20000, 15000, 10000, 5000, 2000, 500].forEach(freq => {
      if (freq <= nyquist) {
        const yPos = canvas.height - (freq / nyquist) * canvas.height;
        ctx.fillText(`${freq >= 1000 ? (freq / 1000) + 'k' : freq}`, 5, yPos + 3);
        ctx.fillRect(0, yPos, 3, 1);
      }
    });

    return { numFrames, sampleRate };
  }
}
