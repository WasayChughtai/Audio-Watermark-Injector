import React, { useState, useRef, useEffect, useCallback } from 'react';
import { processAudio, generateTextImage, SpectrogramGenerator } from './api';

// Preset configurations
const PRESETS = {
  visible: {
    name: 'Visible', icon: '👁️', color: 'text-green-400',
    description: 'Clear image, audible',
    settings: { intensity: 1.5, freqStart: 2000, freqEnd: 18000, contrast: 2.5, invert: true }
  },
  balanced: {
    name: 'Balanced', icon: '⚖️', color: 'text-yellow-400',
    description: 'Good clarity, subtle',
    settings: { intensity: 1.0, freqStart: 6000, freqEnd: 18000, contrast: 2.0, invert: true }
  },
  hidden: {
    name: 'Hidden', icon: '🔇', color: 'text-blue-400',
    description: 'High freq, quiet',
    settings: { intensity: 0.8, freqStart: 12000, freqEnd: 20000, contrast: 2.5, invert: true }
  },
  maximum: {
    name: 'Maximum', icon: '🔥', color: 'text-red-400',
    description: 'Very clear, loud',
    settings: { intensity: 2.0, freqStart: 500, freqEnd: 20000, contrast: 3.5, invert: true }
  }
};

function App() {
  // State
  const [username, setUsername] = useState('guest');
  const [audioFile, setAudioFile] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [inputMode, setInputMode] = useState('image'); // 'image' or 'text'
  const [textContent, setTextContent] = useState('');
  const [textFont, setTextFont] = useState('Impact');
  const [textSize, setTextSize] = useState(80);
  const [textLayout, setTextLayout] = useState('center');
  const [textImageBlob, setTextImageBlob] = useState(null);
  
  // Processing parameters
  const [params, setParams] = useState({
    intensity: 1.2,
    freqStart: 6000,
    freqEnd: 18000,
    contrast: 2.0,
    blendMode: 'add',
    invert: true
  });
  const [colorMap, setColorMap] = useState('inferno');
  const [activePreset, setActivePreset] = useState(null);
  
  // Processing state
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, label: '', detail: '' });
  const [status, setStatus] = useState({ text: 'Ready', type: 'idle' });
  const [error, setError] = useState(null);
  
  // Results
  const [processedBlob, setProcessedBlob] = useState(null);
  const [processedUrl, setProcessedUrl] = useState(null);
  const [originalUrl, setOriginalUrl] = useState(null);
  
  // Refs
  const originalCanvasRef = useRef(null);
  const outputCanvasRef = useRef(null);
  const spectrogramGenerator = useRef(null);
  const originalAudioRef = useRef(null);
  const processedAudioRef = useRef(null);

  // Initialize spectrogram generator
  useEffect(() => {
    spectrogramGenerator.current = new SpectrogramGenerator();
    spectrogramGenerator.current.init();
  }, []);

  // Handle audio file selection
  const handleAudioSelect = useCallback(async (file) => {
    if (!file) return;
    setAudioFile(file);
    setError(null);
    
    // Create URL for audio playback
    const url = URL.createObjectURL(file);
    setOriginalUrl(url);
    
    // Generate spectrogram
    setStatus({ text: 'Generating spectrogram...', type: 'working' });
    try {
      await spectrogramGenerator.current.init();
      const buffer = await spectrogramGenerator.current.decodeAudio(file);
      spectrogramGenerator.current.generateSpectrogram(buffer, originalCanvasRef.current, colorMap);
      setStatus({ text: 'Audio loaded', type: 'success' });
    } catch (err) {
      setStatus({ text: 'Error loading audio', type: 'error' });
      console.error(err);
    }
  }, [colorMap]);

  // Handle image file selection
  const handleImageSelect = useCallback((file) => {
    if (!file) return;
    setImageFile(file);
    setError(null);
    
    const reader = new FileReader();
    reader.onload = (e) => {
      setImagePreview(e.target.result);
    };
    reader.readAsDataURL(file);
    setStatus({ text: 'Image loaded', type: 'success' });
  }, []);

  // Generate text image
  const handleGenerateTextImage = useCallback(async () => {
    if (!textContent.trim()) {
      setError('Please enter some text');
      return;
    }
    
    setStatus({ text: 'Generating text image...', type: 'working' });
    try {
      const blob = await generateTextImage({
        text: textContent,
        fontSize: textSize,
        fontName: textFont,
        layout: textLayout
      });
      
      setTextImageBlob(blob);
      setImagePreview(URL.createObjectURL(blob));
      setStatus({ text: 'Text image generated', type: 'success' });
    } catch (err) {
      setError('Failed to generate text image');
      setStatus({ text: 'Error', type: 'error' });
    }
  }, [textContent, textSize, textFont, textLayout]);

  // Apply preset
  const applyPreset = useCallback((presetKey) => {
    const preset = PRESETS[presetKey];
    if (!preset) return;
    
    setActivePreset(presetKey);
    setParams(prev => ({ ...prev, ...preset.settings }));
  }, []);

  // Update single param
  const updateParam = useCallback((key, value) => {
    setParams(prev => ({ ...prev, [key]: value }));
    setActivePreset(null);
  }, []);

  // Process audio
  const handleProcess = useCallback(async () => {
    if (!audioFile) {
      setError('Please select an audio file');
      return;
    }
    
    if (inputMode === 'image' && !imageFile) {
      setError('Please select an image file');
      return;
    }
    
    if (inputMode === 'text' && !textImageBlob && !textContent.trim()) {
      setError('Please enter text and generate an image');
      return;
    }
    
    setIsProcessing(true);
    setError(null);
    setProgress({ percent: 0, label: 'Starting', detail: 'Preparing files...' });
    setStatus({ text: 'Processing...', type: 'working' });
    
    try {
      const formData = new FormData();
      formData.append('audio', audioFile);
      formData.append('username', username);
      formData.append('intensity', params.intensity);
      formData.append('freq_start', params.freqStart);
      formData.append('freq_end', params.freqEnd);
      formData.append('contrast', params.contrast);
      formData.append('blend_mode', params.blendMode);
      formData.append('invert', params.invert);
      
      if (inputMode === 'text') {
        formData.append('text_mode', 'true');
        formData.append('text_content', textContent);
        formData.append('text_font', textFont);
        formData.append('text_size', textSize);
        formData.append('text_layout', textLayout);
      } else {
        formData.append('image', imageFile);
      }
      
      setProgress({ percent: 30, label: 'Uploading', detail: 'Sending to server...' });
      
      const result = await processAudio(formData);
      
      setProgress({ percent: 80, label: 'Finalizing', detail: 'Generating spectrogram...' });
      
      // Store processed blob
      setProcessedBlob(result.blob);
      const url = URL.createObjectURL(result.blob);
      setProcessedUrl(url);
      
      // Generate output spectrogram
      await spectrogramGenerator.current.init();
      const buffer = await spectrogramGenerator.current.decodeAudio(result.blob);
      spectrogramGenerator.current.generateSpectrogram(buffer, outputCanvasRef.current, colorMap);
      
      setProgress({ percent: 100, label: 'Complete', detail: 'Image embedded successfully!' });
      setStatus({ text: 'Complete!', type: 'success' });
      
    } catch (err) {
      setError(err.message || 'Processing failed');
      setStatus({ text: 'Error', type: 'error' });
    } finally {
      setIsProcessing(false);
    }
  }, [audioFile, imageFile, inputMode, textContent, textFont, textSize, textLayout, textImageBlob, username, params, colorMap]);

  // Download processed audio
  const handleDownload = useCallback(() => {
    if (!processedBlob) return;
    
    const url = URL.createObjectURL(processedBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stego_${audioFile?.name?.replace(/\.[^.]+$/, '')}.wav`;
    a.click();
    URL.revokeObjectURL(url);
  }, [processedBlob, audioFile]);

  // Drag and drop handlers
  const handleDrop = useCallback((e, type) => {
    e.preventDefault();
    e.stopPropagation();
    
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    
    if (type === 'audio') {
      handleAudioSelect(file);
    } else {
      handleImageSelect(file);
    }
  }, [handleAudioSelect, handleImageSelect]);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  // Format time
  const formatTime = (seconds) => {
    if (!seconds) return '--:--';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen p-4 md:p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <header className="mb-6 flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-lg shadow-violet-500/30">
              <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"/>
              </svg>
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold bg-gradient-to-r from-violet-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
                Audio Steganography Studio
              </h1>
              <p className="text-sm text-gray-400">Hide images in audio spectrograms with precision</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            {/* Username input */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-400">User:</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value || 'guest')}
                className="bg-gray-800/50 border border-gray-700 rounded-lg px-3 py-1.5 text-sm w-24"
                placeholder="guest"
              />
            </div>
            
            {/* Status indicator */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-800/50">
              <div className={`w-2 h-2 rounded-full ${
                status.type === 'success' ? 'bg-green-500' :
                status.type === 'working' ? 'bg-yellow-500 animate-pulse' :
                status.type === 'error' ? 'bg-red-500' : 'bg-gray-500'
              }`} />
              <span className="text-sm text-gray-300">{status.text}</span>
            </div>
          </div>
        </header>

        {/* Error display */}
        {error && (
          <div className="mb-4 p-4 bg-red-500/20 border border-red-500/50 rounded-xl text-red-400 fade-in">
            <span className="font-semibold">Error: </span>{error}
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left Sidebar - Controls */}
          <div className="xl:col-span-3 space-y-4">
            {/* File Inputs */}
            <div className="bg-[#12121a] border border-violet-500/20 rounded-2xl p-4 shadow-lg shadow-violet-500/5">
              <h3 className="text-sm font-semibold text-gray-200 mb-4 flex items-center gap-2">
                <svg className="w-4 h-4 text-violet-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/>
                </svg>
                Input Sources
              </h3>
              
              {/* Audio Input */}
              <div className="mb-4">
                <label className="block text-xs text-gray-400 mb-2">Audio File (MP3, WAV, OGG)</label>
                <label
                  className="border-2 border-dashed border-violet-500/40 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer hover:border-violet-500 hover:bg-violet-500/10 transition-all"
                  onDrop={(e) => handleDrop(e, 'audio')}
                  onDragOver={handleDragOver}
                >
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => handleAudioSelect(e.target.files?.[0])}
                  />
                  <svg className="w-8 h-8 text-violet-400 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z"/>
                  </svg>
                  <span className="text-sm text-gray-300">
                    {audioFile ? audioFile.name : 'Click or drop audio'}
                  </span>
                </label>
              </div>
              
              {/* Input Mode Tabs */}
              <div className="mb-4">
                <label className="block text-xs text-gray-400 mb-2">📌 Choose Input Type</label>
                <div className="flex bg-gray-800/80 rounded-xl p-1.5 border border-violet-500/30">
                  <button
                    onClick={() => setInputMode('image')}
                    className={`flex-1 py-2.5 px-3 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                      inputMode === 'image'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg'
                        : 'text-gray-400 hover:text-white hover:bg-violet-500/20'
                    }`}
                  >
                    📷 Image
                  </button>
                  <button
                    onClick={() => setInputMode('text')}
                    className={`flex-1 py-2.5 px-3 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                      inputMode === 'text'
                        ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg'
                        : 'text-gray-400 hover:text-white hover:bg-violet-500/20'
                    }`}
                  >
                    ✏️ Text
                  </button>
                </div>
              </div>
              
              {/* Image Input Panel */}
              {inputMode === 'image' && (
                <div className="fade-in">
                  <label className="block text-xs text-gray-400 mb-2">Image File (PNG, JPG)</label>
                  <label
                    className="border-2 border-dashed border-pink-500/40 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer hover:border-pink-500 hover:bg-pink-500/10 transition-all"
                    onDrop={(e) => handleDrop(e, 'image')}
                    onDragOver={handleDragOver}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageSelect(e.target.files?.[0])}
                    />
                    {imagePreview ? (
                      <img src={imagePreview} alt="Preview" className="max-h-24 rounded-lg border border-violet-500/30 mb-2" />
                    ) : (
                      <>
                        <svg className="w-8 h-8 text-pink-400 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                        </svg>
                        <span className="text-sm text-gray-300">Click or drop image</span>
                      </>
                    )}
                  </label>
                </div>
              )}
              
              {/* Text Input Panel */}
              {inputMode === 'text' && (
                <div className="fade-in space-y-3">
                  <div className="bg-gradient-to-r from-pink-500/10 to-violet-500/10 border border-pink-500/30 rounded-xl p-3">
                    <div className="flex items-center gap-2 text-pink-400 text-sm font-semibold mb-1">
                      <span>✨</span> Text Mode Active
                    </div>
                    <p className="text-xs text-gray-400">Type your message below and click "Generate Text Image".</p>
                  </div>
                  
                  <textarea
                    value={textContent}
                    onChange={(e) => setTextContent(e.target.value)}
                    className="w-full bg-gray-900 border-2 border-violet-500/50 rounded-xl p-4 text-white text-base resize-none focus:border-violet-400 focus:outline-none"
                    rows={3}
                    placeholder="Type your secret message here..."
                  />
                  
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Font</label>
                      <select
                        value={textFont}
                        onChange={(e) => setTextFont(e.target.value)}
                        className="w-full bg-[#1a1a25] border border-gray-600 rounded-lg px-3 py-2 text-sm"
                      >
                        <option value="Impact">Impact</option>
                        <option value="Arial Black">Arial Black</option>
                        <option value="Courier New">Courier New</option>
                        <option value="Georgia">Georgia</option>
                        <option value="Verdana">Verdana</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">Layout</label>
                      <select
                        value={textLayout}
                        onChange={(e) => setTextLayout(e.target.value)}
                        className="w-full bg-[#1a1a25] border border-gray-600 rounded-lg px-3 py-2 text-sm"
                      >
                        <option value="center">Center</option>
                        <option value="repeat">Repeat</option>
                        <option value="wave">Wave</option>
                      </select>
                    </div>
                  </div>
                  
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-gray-400">Font Size</span>
                      <span className="text-violet-400 font-mono">{textSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={200}
                      step={5}
                      value={textSize}
                      onChange={(e) => setTextSize(parseInt(e.target.value))}
                    />
                  </div>
                  
                  <button
                    onClick={handleGenerateTextImage}
                    className="w-full py-3.5 rounded-xl font-bold text-base bg-gradient-to-r from-pink-500 via-purple-500 to-violet-500 hover:from-pink-400 hover:via-purple-400 hover:to-violet-400 transition-all shadow-lg shadow-purple-500/30"
                  >
                    🎨 Generate Text Image
                  </button>
                  
                  {imagePreview && inputMode === 'text' && (
                    <div className="rounded-xl bg-black p-2 border border-violet-500/30">
                      <img src={imagePreview} alt="Text Preview" className="w-full rounded-lg" />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quick Presets */}
            <div className="bg-[#12121a] border border-violet-500/20 rounded-2xl p-4">
              <h3 className="text-sm font-semibold text-gray-200 mb-3 flex items-center gap-2">
                <svg className="w-4 h-4 text-yellow-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z"/>
                </svg>
                Quick Presets
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(PRESETS).map(([key, preset]) => (
                  <button
                    key={key}
                    onClick={() => applyPreset(key)}
                    className={`rounded-lg px-3 py-2 text-xs text-left border transition-all ${
                      activePreset === key
                        ? 'bg-violet-500/30 border-violet-500'
                        : 'bg-white/5 border-white/10 hover:bg-violet-500/20 hover:border-violet-500'
                    }`}
                  >
                    <div className={`font-semibold ${preset.color}`}>
                      {preset.icon} {preset.name}
                    </div>
                    <div className="text-gray-500">{preset.description}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Parameters */}
            <div className="bg-[#12121a] border border-violet-500/20 rounded-2xl p-4 space-y-5">
              <h3 className="text-sm font-semibold text-gray-200 flex items-center gap-2">
                <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"/>
                </svg>
                Parameters
              </h3>

              {/* Intensity */}
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="text-gray-400">🎚️ Image Intensity</span>
                  <span className="text-violet-400 font-mono">{params.intensity.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  value={params.intensity}
                  onChange={(e) => updateParam('intensity', parseFloat(e.target.value))}
                />
              </div>

              {/* Frequency Start */}
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="text-gray-400">📊 Frequency Start</span>
                  <span className="text-violet-400 font-mono">{params.freqStart} Hz</span>
                </div>
                <input
                  type="range"
                  min={500}
                  max={16000}
                  step={100}
                  value={params.freqStart}
                  onChange={(e) => updateParam('freqStart', parseInt(e.target.value))}
                />
              </div>

              {/* Frequency End */}
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="text-gray-400">📈 Frequency End</span>
                  <span className="text-violet-400 font-mono">{params.freqEnd} Hz</span>
                </div>
                <input
                  type="range"
                  min={2000}
                  max={22000}
                  step={100}
                  value={params.freqEnd}
                  onChange={(e) => updateParam('freqEnd', parseInt(e.target.value))}
                />
              </div>

              {/* Contrast */}
              <div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="text-gray-400">🔆 Contrast Boost</span>
                  <span className="text-violet-400 font-mono">{params.contrast.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={4.0}
                  step={0.1}
                  value={params.contrast}
                  onChange={(e) => updateParam('contrast', parseFloat(e.target.value))}
                />
              </div>

              {/* Options Row */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-2">Blend Mode</label>
                  <select
                    value={params.blendMode}
                    onChange={(e) => updateParam('blendMode', e.target.value)}
                    className="w-full bg-[#1a1a25] border border-gray-600 rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="add">Additive</option>
                    <option value="replace">Replace</option>
                    <option value="max">Maximum</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-2">Color Map</label>
                  <select
                    value={colorMap}
                    onChange={(e) => setColorMap(e.target.value)}
                    className="w-full bg-[#1a1a25] border border-gray-600 rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="inferno">Inferno</option>
                    <option value="viridis">Viridis</option>
                    <option value="magma">Magma</option>
                    <option value="grayscale">Grayscale</option>
                  </select>
                </div>
              </div>

              {/* Invert Toggle */}
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={params.invert}
                  onChange={(e) => updateParam('invert', e.target.checked)}
                  className="w-4 h-4 rounded accent-violet-500"
                />
                <span className="text-sm text-gray-300">Invert Image</span>
              </label>
            </div>

            {/* Action Buttons */}
            <div className="bg-[#12121a] border border-violet-500/20 rounded-2xl p-4 space-y-3">
              <button
                onClick={handleProcess}
                disabled={isProcessing || !audioFile || (inputMode === 'image' && !imageFile) || (inputMode === 'text' && !textContent.trim())}
                className="w-full py-3.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {isProcessing ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z"/>
                    </svg>
                    Process & Embed
                  </>
                )}
              </button>
              
              <button
                onClick={handleDownload}
                disabled={!processedBlob}
                className="w-full py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 bg-violet-500/15 border border-violet-500/30 hover:bg-violet-500/25 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
                </svg>
                Download WAV
              </button>
            </div>

            {/* Progress */}
            {isProcessing && (
              <div className="bg-[#12121a] border border-violet-500/20 rounded-2xl p-4 fade-in">
                <div className="flex items-center gap-3">
                  <div className="relative w-12 h-12">
                    <svg className="w-12 h-12 -rotate-90">
                      <circle cx="24" cy="24" r="20" stroke="#2a2a3a" strokeWidth="4" fill="none"/>
                      <circle
                        cx="24" cy="24" r="20"
                        stroke="url(#progressGradient)"
                        strokeWidth="4"
                        fill="none"
                        strokeDasharray="125.6"
                        strokeDashoffset={125.6 - (progress.percent / 100) * 125.6}
                        strokeLinecap="round"
                      />
                      <defs>
                        <linearGradient id="progressGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#8b5cf6"/>
                          <stop offset="100%" stopColor="#ec4899"/>
                        </linearGradient>
                      </defs>
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-xs font-bold">
                      {Math.round(progress.percent)}%
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-medium">{progress.label}</div>
                    <div className="text-xs text-gray-500">{progress.detail}</div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Main Content - Spectrograms */}
          <div className="xl:col-span-9 space-y-4">
            {/* Spectrogram Comparison */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Original Spectrogram */}
              <div className="bg-[#12121a] border border-violet-500/20 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-gray-200 flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-blue-500"></div>
                    Original Audio
                  </h3>
                </div>
                <div className="bg-black rounded-lg relative overflow-hidden" style={{ height: 280 }}>
                  <canvas ref={originalCanvasRef} className="w-full h-full" />
                  {!audioFile && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500">
                      <svg className="w-12 h-12 mb-2 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z"/>
                      </svg>
                      <span className="text-sm">Load audio to see spectrogram</span>
                    </div>
                  )}
                </div>
                {originalUrl && (
                  <audio ref={originalAudioRef} controls src={originalUrl} className="w-full mt-3 h-10" />
                )}
              </div>

              {/* Output Spectrogram */}
              <div className="bg-[#12121a] border border-violet-500/20 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-gray-200 flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-green-500"></div>
                    Processed Output
                  </h3>
                  {processedBlob && (
                    <span className="text-xs text-green-400">✓ Image Embedded</span>
                  )}
                </div>
                <div className="bg-black rounded-lg relative overflow-hidden" style={{ height: 280 }}>
                  <canvas ref={outputCanvasRef} className="w-full h-full" />
                  {!processedBlob && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500">
                      <svg className="w-12 h-12 mb-2 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                      </svg>
                      <span className="text-sm">Process to see output</span>
                    </div>
                  )}
                </div>
                {processedUrl && (
                  <audio ref={processedAudioRef} controls src={processedUrl} className="w-full mt-3 h-10" />
                )}
              </div>
            </div>

            {/* Tips */}
            <div className="bg-[#1a1a25] border border-white/8 rounded-xl p-4">
              <h4 className="text-sm font-semibold text-gray-300 mb-2">💡 Tips for Best Results</h4>
              <ul className="text-xs text-gray-500 space-y-1">
                <li>• Use <strong className="text-gray-400">high contrast images</strong> (black & white logos work great)</li>
                <li>• <strong className="text-pink-400">Text mode:</strong> Use <strong className="text-gray-400">Impact font</strong> for maximum visibility</li>
                <li>• Place content in <strong className="text-gray-400">higher frequencies (10kHz+)</strong> to minimize audibility</li>
                <li>• Use <strong className="text-gray-400">"Visible" preset</strong> first to confirm it works, then reduce intensity</li>
                <li>• Export as <strong className="text-gray-400">WAV (lossless)</strong> - MP3 compression destroys the image</li>
                <li>• Toggle <strong className="text-gray-400">"Invert Image"</strong> if your image has a dark background</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
