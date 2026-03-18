'use client';

import { useState, useEffect, useRef, useCallback } from "react";
import { Upload, Play, Square, Mic, Trash2, Download, Settings, Type, Image as ImageIcon, Music } from "lucide-react";
import WaveSurfer from "wavesurfer.js";

interface Slide {
  id: string;
  url: string;
  file: File;
  text: string;
  fontSize: number;
  color: string;
}

export default function BanglaMangaSyncPro() {
  const [slides, setSlides] = useState<Slide[]>([]);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [syncMarkers, setSyncMarkers] = useState<number[]>([]);
  const [isRecordingSync, setIsRecordingSync] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(1);
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [isLongstripMode, setIsLongstripMode] = useState(false);
  const [mobileTab, setMobileTab] = useState<'assets' | 'preview' | 'captions'>('preview');

  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const waveformContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Initialize WaveSurfer
  useEffect(() => {
    if (waveformContainerRef.current && !wavesurferRef.current) {
      wavesurferRef.current = WaveSurfer.create({
        container: waveformContainerRef.current,
        waveColor: '#4f46e5',
        progressColor: '#818cf8',
        cursorColor: '#f87171',
        barWidth: 2,
        barGap: 1,
        barRadius: 2,
        height: 80,
        normalize: true,
      });

      wavesurferRef.current.on('audioprocess', (time) => {
        setCurrentTime(time);
      });

      wavesurferRef.current.on('ready', () => {
        if (wavesurferRef.current) {
          setDuration(wavesurferRef.current.getDuration() || 1);
        }
      });

      wavesurferRef.current.on('play', () => setIsPlaying(true));
      wavesurferRef.current.on('pause', () => setIsPlaying(false));
      wavesurferRef.current.on('finish', () => {
        setIsPlaying(false);
        setIsRecordingSync(false);
      });
    }

    return () => {
      if (wavesurferRef.current) {
        wavesurferRef.current.destroy();
        wavesurferRef.current = null;
      }
    };
  }, []);

  // Load Audio
  useEffect(() => {
    if (audioUrl && wavesurferRef.current) {
      wavesurferRef.current.load(audioUrl);
    }
  }, [audioUrl]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      // We can't easily access the latest state in the unmount cleanup without a ref,
      // but since this is the main app component, it rarely unmounts.
      // If we wanted to be perfect, we'd use a ref to track URLs.
    };
  }, []);

  // Handle Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault();
        
        if (isRecordingSync && wavesurferRef.current) {
          // Add Sync Marker
          const time = wavesurferRef.current.getCurrentTime();
          setSyncMarkers(prev => [...prev, time].sort((a, b) => a - b));
        } else if (wavesurferRef.current) {
          // Toggle Play/Pause
          wavesurferRef.current.playPause();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRecordingSync]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newSlides = Array.from(e.target.files).map(file => ({
        id: Math.random().toString(36).substring(7),
        url: URL.createObjectURL(file),
        file,
        text: '',
        fontSize: 32,
        color: '#ffffff'
      }));
      setSlides(prev => [...prev, ...newSlides]);
      if (!selectedSlideId && newSlides.length > 0) {
        setSelectedSlideId(newSlides[0].id);
      }
    }
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const url = URL.createObjectURL(e.target.files[0]);
      setAudioUrl(url);
      setSyncMarkers([]);
    }
  };

  const toggleRecordingSync = () => {
    if (!audioUrl) return alert("Please upload audio first.");
    if (!isRecordingSync) {
      setSyncMarkers([]);
      wavesurferRef.current?.play(0);
      setIsRecordingSync(true);
    } else {
      wavesurferRef.current?.pause();
      setIsRecordingSync(false);
    }
  };

  const clearSync = () => {
    setSyncMarkers([]);
  };

  // Calculate current slide index based on time and markers
  const getCurrentSlideIndex = () => {
    if (syncMarkers.length === 0) return 0;
    let index = 0;
    for (let i = 0; i < syncMarkers.length; i++) {
      if (currentTime >= syncMarkers[i]) {
        index = i + 1;
      } else {
        break;
      }
    }
    return Math.min(index, slides.length - 1);
  };

  const currentSlideIndex = getCurrentSlideIndex();
  const currentSlide = slides[currentSlideIndex];
  const selectedSlide = slides.find(s => s.id === selectedSlideId);

  const updateSelectedSlide = (updates: Partial<Slide>) => {
    setSlides(prev => prev.map(s => s.id === selectedSlideId ? { ...s, ...updates } : s));
  };

  const removeSlide = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSlides(prev => {
      const slideToRemove = prev.find(s => s.id === id);
      if (slideToRemove) URL.revokeObjectURL(slideToRemove.url);
      const newSlides = prev.filter(s => s.id !== id);
      if (selectedSlideId === id) {
        setSelectedSlideId(newSlides.length > 0 ? newSlides[0].id : null);
      }
      return newSlides;
    });
  };

  const exportVideo = async () => {
    if (!audioUrl || slides.length === 0) return alert("Missing audio or images.");
    
    setIsExporting(true);
    setExportProgress(0);
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas size (e.g., 1080p)
    canvas.width = 1920;
    canvas.height = 1080;

    // Preload all images to avoid loading them in the render loop
    const preloadedImages: Record<string, HTMLImageElement> = {};
    for (const slide of slides) {
      if (!preloadedImages[slide.id]) {
        const img = new Image();
        await new Promise((resolve) => {
          img.onload = resolve;
          img.src = slide.url;
        });
        preloadedImages[slide.id] = img;
      }
    }

    const stream = canvas.captureStream(30); // 30 FPS
    
    // Add audio track to stream
    const audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();
    const audioElement = new Audio(audioUrl);
    
    audioElement.onloadedmetadata = () => {
      const source = audioCtx.createMediaElementSource(audioElement);
      source.connect(dest);
      source.connect(audioCtx.destination); // Also play it so we can hear it, or keep it silent
      
      const combinedStream = new MediaStream([
        ...stream.getVideoTracks(),
        ...dest.stream.getAudioTracks()
      ]);

      mediaRecorderRef.current = new MediaRecorder(combinedStream, { mimeType: 'video/webm;codecs=vp9' });
      recordedChunksRef.current = [];

      mediaRecorderRef.current.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };

      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'manga-sync-pro-export.webm';
        a.click();
        URL.revokeObjectURL(url);
        setIsExporting(false);
        setExportProgress(0);
        audioCtx.close(); // Prevent memory leak
      };

      mediaRecorderRef.current.start();
      audioElement.play();

      // Render loop
      const renderFrame = () => {
        if (!isExporting) return;
        
        const time = audioElement.currentTime;
        const duration = audioElement.duration || 1; // Fallback to avoid NaN
        setExportProgress((time / duration) * 100);

        // Clear canvas
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        if (isLongstripMode) {
          // Longstrip Mode: Vertical scrolling
          let totalHeight = 0;
          const scaledHeights: number[] = [];
          
          // Calculate total height
          slides.forEach((slide) => {
            const img = preloadedImages[slide.id];
            if (img) {
              const scale = canvas.width / img.width;
              const scaledHeight = img.height * scale;
              scaledHeights.push(scaledHeight);
              totalHeight += scaledHeight;
            } else {
              scaledHeights.push(0);
            }
          });

          // Calculate scroll position based on time
          const scrollY = (time / duration) * Math.max(0, totalHeight - canvas.height);
          
          ctx.save();
          ctx.translate(0, -scrollY);
          
          let currentY = 0;
          slides.forEach((slide, i) => {
            const img = preloadedImages[slide.id];
            const scaledHeight = scaledHeights[i];
            
            if (img) {
              // Only draw if visible
              if (currentY + scaledHeight > scrollY && currentY < scrollY + canvas.height) {
                const scale = canvas.width / img.width;
                ctx.drawImage(img, 0, currentY, canvas.width, scaledHeight);
                
                // Draw text
                if (slide.text) {
                  ctx.font = `${slide.fontSize * 2}px "Noto Sans Bengali", sans-serif`;
                  ctx.fillStyle = slide.color;
                  ctx.textAlign = 'center';
                  ctx.textBaseline = 'bottom';
                  ctx.strokeStyle = 'black';
                  ctx.lineWidth = 4;
                  ctx.strokeText(slide.text, canvas.width / 2, currentY + scaledHeight - 100);
                  ctx.fillText(slide.text, canvas.width / 2, currentY + scaledHeight - 100);
                }
              }
            }
            currentY += scaledHeight;
          });
          
          ctx.restore();
        } else {
          // Standard Mode: Page turning based on sync markers
          let index = 0;
          for (let i = 0; i < syncMarkers.length; i++) {
            if (time >= syncMarkers[i]) index = i + 1;
            else break;
          }
          index = Math.min(index, slides.length - 1);
          const slide = slides[index];

          if (slide) {
            const img = preloadedImages[slide.id];
            if (img) {
              const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
              const x = (canvas.width / 2) - (img.width / 2) * scale;
              const y = (canvas.height / 2) - (img.height / 2) * scale;
              ctx.drawImage(img, x, y, img.width * scale, img.height * scale);
            }

            // Draw text
            if (slide.text) {
              ctx.font = `${slide.fontSize * 2}px "Noto Sans Bengali", sans-serif`;
              ctx.fillStyle = slide.color;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'bottom';
              ctx.strokeStyle = 'black';
              ctx.lineWidth = 4;
              ctx.strokeText(slide.text, canvas.width / 2, canvas.height - 100);
              ctx.fillText(slide.text, canvas.width / 2, canvas.height - 100);
            }
          }
        }

        if (time < duration && !audioElement.paused) {
          requestAnimationFrame(renderFrame);
        } else if (time >= duration || audioElement.ended) {
          mediaRecorderRef.current?.stop();
        }
      };

      audioElement.onplay = () => {
        requestAnimationFrame(renderFrame);
      };
    };
  };

  return (
    <div className="min-h-screen bg-neutral-900 text-neutral-100 flex flex-col font-sans">
      {/* Header */}
      <header className="bg-neutral-950 border-b border-neutral-800 px-4 md:px-6 py-3 md:py-4 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-2 md:gap-3">
          <div className="w-7 h-7 md:w-8 md:h-8 bg-indigo-600 rounded-lg flex items-center justify-center shrink-0">
            <Mic className="w-4 h-4 md:w-5 md:h-5 text-white" />
          </div>
          <h1 className="text-base md:text-xl font-bold tracking-tight truncate">Bangla Manga Sync</h1>
          <span className="hidden sm:inline-block px-2 py-1 bg-neutral-800 text-xs rounded-md text-neutral-400 ml-2">Pro</span>
        </div>
        <div className="flex gap-2 md:gap-3">
          <button 
            onClick={exportVideo}
            disabled={isExporting || slides.length === 0 || !audioUrl}
            className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-3 md:px-4 py-1.5 md:py-2 rounded-md font-medium flex items-center gap-1.5 md:gap-2 transition-colors text-sm"
          >
            {isExporting ? <Square className="w-3 h-3 md:w-4 md:h-4 fill-current" /> : <Download className="w-3 h-3 md:w-4 md:h-4" />}
            <span className="hidden sm:inline">{isExporting ? `Exporting ${Math.round(exportProgress)}%` : 'Export Video'}</span>
            <span className="sm:hidden">{isExporting ? `${Math.round(exportProgress)}%` : 'Export'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Sidebar - Assets */}
        <aside className={`${mobileTab === 'assets' ? 'flex' : 'hidden'} md:flex w-full md:w-72 bg-neutral-900 border-r border-neutral-800 flex-col shrink-0 overflow-y-auto`}>
          <div className="p-4 border-b border-neutral-800">
            <h2 className="text-sm font-semibold text-neutral-400 uppercase tracking-wider mb-4">Assets</h2>
            
            <div className="space-y-3">
              <label className="flex items-center justify-center gap-2 w-full bg-neutral-800 hover:bg-neutral-700 text-neutral-200 py-2.5 rounded-md cursor-pointer transition-colors border border-neutral-700 border-dashed">
                <ImageIcon className="w-4 h-4" />
                <span className="text-sm font-medium">Load Manga Panels</span>
                <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
              </label>

              <label className="flex items-center justify-center gap-2 w-full bg-neutral-800 hover:bg-neutral-700 text-neutral-200 py-2.5 rounded-md cursor-pointer transition-colors border border-neutral-700 border-dashed">
                <Music className="w-4 h-4" />
                <span className="text-sm font-medium">Upload Script Audio</span>
                <input type="file" accept="audio/*" className="hidden" onChange={handleAudioUpload} />
              </label>
            </div>

            <div className="mt-4 pt-4 border-t border-neutral-800">
              <label className="flex items-center gap-2 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={isLongstripMode}
                  onChange={(e) => setIsLongstripMode(e.target.checked)}
                  className="w-4 h-4 rounded border-neutral-700 text-indigo-600 focus:ring-indigo-600 focus:ring-offset-neutral-900 bg-neutral-800"
                />
                <span className="text-sm text-neutral-300">Longstrip Mode (Vertical Scroll)</span>
              </label>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            <h3 className="text-xs font-semibold text-neutral-500 mb-3">SLIDES ({slides.length})</h3>
            <div className="grid grid-cols-2 gap-2">
              {slides.map((slide, i) => (
                <div 
                  key={slide.id}
                  onClick={() => setSelectedSlideId(slide.id)}
                  className={`relative aspect-[3/4] rounded-md overflow-hidden cursor-pointer border-2 transition-all group ${selectedSlideId === slide.id ? 'border-indigo-500' : 'border-transparent hover:border-neutral-700'}`}
                >
                  <img src={slide.url} alt={`Slide ${i}`} className="w-full h-full object-cover" />
                  <div className="absolute top-1 left-1 bg-black/60 text-white text-[10px] px-1.5 py-0.5 rounded">
                    {i + 1}
                  </div>
                  <button
                    onClick={(e) => removeSlide(slide.id, e)}
                    className="absolute top-1 right-1 bg-red-500/80 hover:bg-red-500 text-white p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            {slides.length === 0 && (
              <div className="text-center text-neutral-600 text-sm mt-10">
                No panels loaded.
              </div>
            )}
          </div>
        </aside>

        {/* Main Workspace */}
        <main className={`${mobileTab === 'preview' ? 'flex' : 'hidden'} md:flex flex-1 flex-col min-w-0 bg-neutral-950`}>
          {/* Preview Area */}
          <div className="flex-1 relative flex items-center justify-center p-4 md:p-8 overflow-hidden">
            {currentSlide ? (
              <div className="relative w-full h-full max-w-3xl bg-black rounded-lg shadow-2xl overflow-hidden border border-neutral-800 flex items-center justify-center">
                <img 
                  src={currentSlide.url} 
                  alt="Current Slide" 
                  className="max-w-full max-h-full object-contain"
                />
                {currentSlide.text && (
                  <div 
                    className="absolute bottom-10 left-0 right-0 text-center px-8"
                    style={{ 
                      color: currentSlide.color, 
                      fontSize: `${currentSlide.fontSize}px`,
                      textShadow: '2px 2px 4px rgba(0,0,0,0.8), -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
                    }}
                  >
                    {currentSlide.text}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-neutral-600 flex flex-col items-center">
                <ImageIcon className="w-16 h-16 mb-4 opacity-20" />
                <p>Load panels to see preview</p>
              </div>
            )}

            {/* Hidden canvas for export */}
            <canvas ref={canvasRef} className="hidden" />
          </div>

          {/* Audio & Sync Timeline */}
          <div className="h-40 md:h-48 bg-neutral-900 border-t border-neutral-800 p-3 md:p-4 flex flex-col shrink-0">
            <div className="flex justify-between items-center mb-2 gap-2">
              <div className="flex items-center gap-2 md:gap-4">
                <button 
                  onClick={() => wavesurferRef.current?.playPause()}
                  className="w-8 h-8 md:w-10 md:h-10 bg-neutral-800 hover:bg-neutral-700 rounded-full flex items-center justify-center text-white transition-colors shrink-0"
                >
                  {isPlaying ? <Square className="w-3 h-3 md:w-4 md:h-4 fill-current" /> : <Play className="w-3 h-3 md:w-4 md:h-4 fill-current ml-1" />}
                </button>
                
                <button 
                  onClick={toggleRecordingSync}
                  className={`px-3 md:px-4 py-1.5 md:py-2 rounded-full font-medium text-xs md:text-sm flex items-center gap-1.5 md:gap-2 transition-colors ${
                    isRecordingSync 
                      ? 'bg-red-500/20 text-red-500 border border-red-500/50 animate-pulse' 
                      : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                  }`}
                >
                  <div className={`w-2 h-2 md:w-2.5 md:h-2.5 rounded-full ${isRecordingSync ? 'bg-red-500' : 'bg-neutral-500'}`} />
                  <span className="hidden sm:inline">{isRecordingSync ? 'Recording Sync (Press Space)' : 'Record Sync'}</span>
                  <span className="sm:hidden">{isRecordingSync ? 'Recording...' : 'Sync'}</span>
                </button>

                <button 
                  onClick={clearSync}
                  className="text-neutral-400 hover:text-white text-xs md:text-sm flex items-center gap-1 px-2 py-1 shrink-0"
                >
                  <Trash2 className="w-3 h-3 md:w-4 md:h-4" /> <span className="hidden sm:inline">Clear Sync</span>
                </button>
              </div>
              
              <div className="text-neutral-400 font-mono text-xs md:text-sm shrink-0">
                {currentTime.toFixed(2)}s
              </div>
            </div>

            <div className="flex-1 relative mt-2 bg-neutral-950 rounded-lg border border-neutral-800 overflow-hidden">
              <div ref={waveformContainerRef} className="w-full h-full" />
              
              {/* Render Sync Markers */}
              {syncMarkers.map((marker, i) => {
                const leftPercent = (marker / duration) * 100;
                return (
                  <div 
                    key={i}
                    className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-10"
                    style={{ left: `${leftPercent}%` }}
                  >
                    <div className="absolute -top-4 -translate-x-1/2 bg-red-500 text-white text-[10px] px-1 rounded">
                      {i + 1}
                    </div>
                  </div>
                );
              })}
              
              {!audioUrl && (
                <div className="absolute inset-0 flex items-center justify-center text-neutral-600 text-sm">
                  Upload audio to see waveform
                </div>
              )}
            </div>
          </div>
        </main>

        {/* Right Sidebar - Text Overlay */}
        <aside className={`${mobileTab === 'captions' ? 'flex' : 'hidden'} md:flex w-full md:w-80 bg-neutral-900 border-l border-neutral-800 p-4 md:p-6 flex-col shrink-0 overflow-y-auto`}>
          <h2 className="text-sm font-semibold text-neutral-400 uppercase tracking-wider mb-6 flex items-center gap-2">
            <Type className="w-4 h-4" /> Bangla Captions
          </h2>

          {selectedSlide ? (
            <div className="space-y-6">
              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-2">Caption Text (Bangla)</label>
                <textarea 
                  value={selectedSlide.text}
                  onChange={(e) => updateSelectedSlide({ text: e.target.value })}
                  placeholder="এই দৃশ্যটি অত্যন্ত গুরুত্বপূর্ণ..."
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-md p-3 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 min-h-[100px] resize-y font-bengali"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-2">Font Size ({selectedSlide.fontSize}px)</label>
                <input 
                  type="range" 
                  min="16" 
                  max="72" 
                  value={selectedSlide.fontSize}
                  onChange={(e) => updateSelectedSlide({ fontSize: Number(e.target.value) })}
                  className="w-full accent-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-400 mb-2">Text Color</label>
                <div className="flex gap-2">
                  <input 
                    type="color" 
                    value={selectedSlide.color}
                    onChange={(e) => updateSelectedSlide({ color: e.target.value })}
                    className="w-10 h-10 rounded cursor-pointer bg-neutral-950 border border-neutral-800"
                  />
                  <input 
                    type="text" 
                    value={selectedSlide.color}
                    onChange={(e) => updateSelectedSlide({ color: e.target.value })}
                    className="flex-1 bg-neutral-950 border border-neutral-800 rounded-md px-3 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-neutral-800">
                <p className="text-xs text-neutral-500 leading-relaxed">
                  <strong className="text-neutral-300">Pro Tip:</strong> Ensure your system has a Bangla font installed (like Noto Sans Bengali) for best text rendering results.
                </p>
              </div>
            </div>
          ) : (
            <div className="text-center text-neutral-600 text-sm mt-10">
              Select a slide from the left panel to add captions.
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Bottom Navigation */}
      <div className="md:hidden bg-neutral-950 border-t border-neutral-800 flex justify-around p-2 shrink-0 pb-safe">
        <button 
          onClick={() => setMobileTab('assets')} 
          className={`flex flex-col items-center p-2 w-20 ${mobileTab === 'assets' ? 'text-indigo-500' : 'text-neutral-500 hover:text-neutral-300'}`}
        >
          <ImageIcon className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium uppercase tracking-wider">Assets</span>
        </button>
        <button 
          onClick={() => setMobileTab('preview')} 
          className={`flex flex-col items-center p-2 w-20 ${mobileTab === 'preview' ? 'text-indigo-500' : 'text-neutral-500 hover:text-neutral-300'}`}
        >
          <Play className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium uppercase tracking-wider">Preview</span>
        </button>
        <button 
          onClick={() => setMobileTab('captions')} 
          className={`flex flex-col items-center p-2 w-20 ${mobileTab === 'captions' ? 'text-indigo-500' : 'text-neutral-500 hover:text-neutral-300'}`}
        >
          <Type className="w-5 h-5 mb-1" />
          <span className="text-[10px] font-medium uppercase tracking-wider">Captions</span>
        </button>
      </div>
    </div>
  );
}
