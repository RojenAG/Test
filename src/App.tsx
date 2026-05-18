import { useState, useRef, useEffect } from "react";
import { 
  Mic, MicOff, Music, Play, Pause, RefreshCw, Send, 
  Volume2, VolumeX, Sparkles, AlertCircle, Headphones
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { float32ToPcmBase64, pcmBase64ToFloat32 } from "./lib/audio-utils";

type Message = {
  role: 'user' | 'model';
  text: string;
};

export default function App() {
  const [isLive, setIsLive] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [lastInput, setLastInput] = useState("");
  const [generatedMusic, setGeneratedMusic] = useState<{ url: string; lyrics: string } | null>(null);
  
  const audioCtxRef = useRef<AudioContext | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const nextStartTimeRef = useRef(0);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Start Live Session
  const startLive = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContext({ sampleRate: 16000 });
      }
      
      const audioCtx = audioCtxRef.current;
      if (audioCtx.state === 'suspended') await audioCtx.resume();

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsLive(true);
        setError(null);
        setMessages([{ role: 'model', text: "MelodyBot is ready! What kind of music are we making today?" }]);
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'audio') {
          playAudioChunk(msg.data);
        } else if (msg.type === 'interrupted') {
          stopPlayback();
        } else if (msg.type === 'user_transcript') {
          setMessages(prev => {
             const last = prev[prev.length - 1];
             if (last?.role === 'user') {
               return [...prev.slice(0, -1), { role: 'user', text: msg.text }];
             }
             return [...prev, { role: 'user', text: msg.text }];
          });
          setLastInput(msg.text);
        } else if (msg.type === 'model_transcript') {
          setMessages(prev => {
             const last = prev[prev.length - 1];
             if (last?.role === 'model') {
               return [...prev.slice(0, -1), { role: 'model', text: msg.text }];
             }
             return [...prev, { role: 'model', text: msg.text }];
          });
        }
      };

      ws.onerror = (e) => {
        console.error("WS Error:", e);
        setError("WebSocket connection failed.");
        stopLive();
      };

      ws.onclose = () => {
        setIsLive(false);
      };

      // Set up Mic processing
      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(2048, 1, 1);
      source.connect(processor);
      processor.connect(audioCtx.destination);
      
      micSourceRef.current = source;
      micProcessorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (ws.readyState === WebSocket.OPEN) {
          const base64 = float32ToPcmBase64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ type: 'audio', data: base64 }));
        }
      };

    } catch (err: any) {
      setError(err.message || "Could not access microphone.");
    }
  };

  const stopLive = () => {
    wsRef.current?.close();
    micProcessorRef.current?.disconnect();
    micSourceRef.current?.disconnect();
    setIsLive(false);
  };

  const playAudioChunk = (base64: string) => {
    const audioCtx = audioCtxRef.current;
    if (!audioCtx) return;

    const float32 = pcmBase64ToFloat32(base64);
    const buffer = audioCtx.createBuffer(1, float32.length, 16000);
    buffer.getChannelData(0).set(float32);

    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(audioCtx.destination);

    const startTime = Math.max(audioCtx.currentTime, nextStartTimeRef.current);
    source.start(startTime);
    nextStartTimeRef.current = startTime + buffer.duration;
  };

  const stopPlayback = () => {
    nextStartTimeRef.current = 0;
  };

  // Music Generation
  const generateMusic = async () => {
    if (!lastInput && messages.length < 2) {
      setError("Tell the bot what kind of music you want first!");
      return;
    }

    setIsGenerating(true);
    setError(null);
    try {
      const prompt = `Based on our conversation, generate a short music clip. Context: ${messages.map(m => `${m.role}: ${m.text}`).join('\n')}. Focus on: ${lastInput || "chill vibes"}`;
      
      const response = await fetch("/api/generate-music", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to generate music");
      }

      const data = await response.json();
      
      // Decode base64 to blob
      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType });
      const url = URL.createObjectURL(blob);
      
      setGeneratedMusic({ url, lyrics: data.lyrics });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsGenerating(false);
    }
  };

  // Visualizer Animation
  useEffect(() => {
    let animationFrame: number;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const width = canvas.width / 32;
      
      for (let i = 0; i < 32; i++) {
        const val = isLive ? Math.random() * 40 + 10 : 5;
        ctx.fillStyle = isLive ? '#6366f1' : '#4b5563';
        ctx.fillRect(i * width + 2, canvas.height - val, width - 4, val);
      }
      
      animationFrame = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(animationFrame);
  }, [isLive]);

  return (
    <div className="min-h-screen bg-[#080808] text-white flex flex-col font-sans selection:bg-orange-500 selection:text-black p-4 md:p-10 border-[8px] md:border-[16px] border-[#1a1a1a]">
      {/* Header */}
      <header className="flex justify-between items-start mb-12 border-b border-white/5 pb-8">
        <div className="flex flex-col">
          <span className="text-[11px] tracking-[0.5em] font-bold text-orange-500 uppercase mb-1">Project / MelodyBot</span>
          <span className="text-[11px] tracking-[0.5em] opacity-40 uppercase">Audio Synthesis Engine v4.0</span>
        </div>
        <div className="hidden md:flex gap-12">
          <div className="text-right leading-tight">
            <div className="text-[10px] uppercase opacity-40 mb-1">Session ID</div>
            <div className="text-sm font-mono tracking-tighter">MB-LIVE-{isLive ? 'ACTIVE' : 'IDLE'}</div>
          </div>
          <div className="text-right leading-tight">
            <div className="text-[10px] uppercase opacity-40 mb-1">Latency</div>
            <div className="text-sm font-mono tracking-tighter">18.4ms</div>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col lg:flex-row gap-12 max-w-[1400px] mx-auto w-full overflow-hidden">
        {/* Left Column: Branding & Controls */}
        <div className="lg:w-1/2 flex flex-col justify-between h-full gap-12">
          <section>
            <div className="relative">
              <h1 className="text-[60px] md:text-[80px] lg:text-[120px] font-black leading-[0.8] tracking-tighter uppercase mb-6 italic text-transparent text-stroke-white">
                Melody<br/>
                <span className="text-white">Bot</span>
              </h1>
              <p className="text-lg font-serif italic max-w-[380px] leading-relaxed text-neutral-400">
                The conversation becomes the score. Every thought is analyzed, mapped to harmonic structures, and rendered in high-fidelity synthetic textures.
              </p>
            </div>
          </section>

          <section className="flex flex-col gap-6">
            <div className="bg-white/5 border border-white/10 p-8 rounded-sm">
              <div className="flex items-center gap-3 mb-4">
                <div className={`w-2 h-2 rounded-full ${isLive ? 'bg-orange-500 animate-pulse' : 'bg-neutral-600'}`}></div>
                <span className="text-[10px] tracking-[0.3em] font-bold uppercase text-orange-500">System Command</span>
              </div>
              <div className="flex flex-col md:flex-row gap-4">
                <button 
                  onClick={isLive ? stopLive : startLive}
                  className={`flex-1 py-5 px-8 font-black uppercase tracking-[0.2em] text-[12px] transition-all border ${
                    isLive 
                    ? "bg-rose-500/10 text-rose-500 border-rose-500/30 hover:bg-rose-500/20" 
                    : "bg-white text-black border-white hover:bg-orange-500 hover:text-white"
                  }`}
                >
                  {isLive ? "[ Terminate Link ]" : "[ Initialize Voice ]"}
                </button>
                <button 
                  onClick={generateMusic}
                  disabled={isGenerating || messages.length < 2}
                  className={`flex-1 py-5 px-8 font-black uppercase tracking-[0.2em] text-[12px] transition-all border ${
                    isGenerating
                    ? "bg-white/5 text-neutral-500 border-white/10 cursor-not-allowed"
                    : "bg-orange-500 text-white border-orange-500 hover:bg-orange-600 hover:shadow-[0_0_30px_rgba(249,115,22,0.4)] disabled:opacity-20"
                  }`}
                >
                   {isGenerating ? "Compiling..." : "Generate Fragment"}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-rose-500/10 border border-rose-500/20 p-4 flex gap-4 items-center">
                <AlertCircle className="w-5 h-5 text-rose-500" />
                <span className="text-[11px] font-mono uppercase text-rose-500">{error}</span>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Visualizer & Stream */}
        <div className="lg:w-1/2 flex flex-col h-full gap-8">
          {/* Visualizer Area */}
          <div className="flex-1 flex flex-col items-center justify-center relative min-h-[300px] border border-white/5 bg-white/2 rounded-sm p-4">
            <div className={`absolute w-[300px] h-[300px] rounded-full blur-[100px] transition-all duration-1000 ${isLive ? 'bg-orange-600/20 scale-110' : 'bg-white/5 opacity-20'}`}></div>
            
            <div className="w-48 h-48 md:w-64 md:h-64 border-[0.5px] border-white/20 rounded-full flex items-center justify-center relative">
              <div className="absolute w-[120%] h-[120%] border-[0.5px] border-white/5 rounded-full animate-[spin_20s_linear_infinite]"></div>
              <div className="absolute w-[150%] h-[150%] border-[0.5px] border-white/5 rounded-full animate-[spin_35s_linear_infinite_reverse]"></div>
              
              <div className={`w-40 h-40 md:w-56 md:h-56 rounded-full transition-all duration-500 flex items-center justify-center shadow-[0_0_60px_rgba(249,115,22,0.2)] ${
                isLive ? 'bg-gradient-to-br from-orange-500 via-orange-600 to-red-700' : 'bg-white/10'
              }`}>
                <div className={`font-black tracking-[0.3em] text-[10px] uppercase transition-colors ${isLive ? 'text-black' : 'text-neutral-500'}`}>
                  {isLive ? 'LISTENING' : 'STANDBY'}
                </div>
              </div>
            </div>

            <div className="absolute bottom-10 w-full flex justify-center gap-1.5 h-12 items-end">
               {Array.from({ length: 9 }).map((_, i) => (
                 <motion.div 
                   key={i}
                   animate={isLive ? { height: [16, 48, 24, 64, 16] } : { height: 4 }}
                   transition={{ 
                     repeat: Infinity, 
                     duration: 0.5 + Math.random(), 
                     delay: i * 0.1,
                     ease: "easeInOut"
                   }}
                   className={`w-[2px] transition-colors ${
                     i === 4 ? 'bg-orange-500' : 'bg-white/40'
                   }`}
                 />
               ))}
            </div>
          </div>

          {/* Dialogue Log */}
          <div className="h-[300px] flex flex-col bg-white/2 border border-white/5 p-6 rounded-sm">
            <div className="flex justify-between items-baseline border-b border-white/10 pb-2 mb-6">
              <span className="text-[10px] tracking-widest uppercase font-bold text-neutral-500">Syntactic Log</span>
              <span className="text-[10px] font-mono text-neutral-600">{messages.length} ENTRIES</span>
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar font-serif italic text-neutral-400">
               {messages.length === 0 ? (
                 <div className="h-full flex items-center justify-center text-neutral-700 text-sm opacity-50">
                    No active stream detected.
                 </div>
               ) : (
                 messages.map((msg, i) => (
                   <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                      <span className="text-[9px] font-mono text-neutral-600 mb-1 uppercase tracking-widest leading-none">
                        {msg.role === 'user' ? 'USR_702' : 'BOT_V4'}
                      </span>
                      <p className={`text-[15px] max-w-[90%] ${msg.role === 'user' ? 'text-white' : 'text-neutral-300'}`}>
                        {msg.text}
                      </p>
                   </div>
                 ))
               )}
            </div>
          </div>

          {/* Output Slot */}
          <AnimatePresence>
            {generatedMusic && (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-orange-600 p-8 rounded-sm shadow-[0_30px_60px_rgba(249,115,22,0.2)] border border-orange-400/50"
              >
                <div className="flex items-center justify-between mb-8 border-b border-black/10 pb-4">
                  <div className="flex items-center gap-3">
                    <Music className="w-5 h-5 text-black" />
                    <span className="text-[10px] font-bold uppercase tracking-widest text-black">FRAGMENT_092</span>
                  </div>
                  <div className="text-[10px] font-mono text-black/60">SYNTHESIZED</div>
                </div>
                
                <h4 className="text-3xl font-serif italic text-black mb-8 leading-none">Thematic Architecture</h4>
                
                <div className="flex flex-col gap-6">
                  <audio controls src={generatedMusic.url} className="w-full h-10 filter invert opacity-80" />
                  
                  {generatedMusic.lyrics && (
                    <div className="p-4 bg-black/5 border border-black/5 rounded-sm max-h-24 overflow-y-auto">
                      <p className="text-[11px] font-mono text-black leading-relaxed opacity-70">
                        {generatedMusic.lyrics}
                      </p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Footer */}
      <footer className="h-16 border-t border-white/5 flex items-center justify-between mt-12 px-2">
        <div className="flex gap-8">
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-bold tracking-widest ${isLive ? 'text-orange-500' : 'text-neutral-600'}`}>
              {isLive ? 'REC' : 'STBY'}
            </span>
            <span className="text-[10px] text-neutral-500 tracking-tighter font-mono italic">00:00:{messages.length.toString().padStart(2, '0')}:00</span>
          </div>
          <div className="hidden md:flex items-center gap-2">
            <span className="text-[10px] font-bold tracking-widest text-neutral-500">ENGINE</span>
            <span className="text-[10px] text-neutral-600 font-mono italic uppercase">Gemini-3.1-Live</span>
          </div>
        </div>
        <div className="hidden lg:block text-[10px] tracking-[0.4em] uppercase text-neutral-700 font-black">
          Designed for Hyper-Acoustic Fidelity
        </div>
        <div className="flex items-center gap-4">
          <div className="w-8 h-[0.5px] bg-white/20"></div>
          <span className="text-[10px] tracking-widest uppercase text-neutral-500 font-bold">Node / Europe-W2</span>
        </div>
      </footer>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 2px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.1);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(249, 115, 22, 0.4);
        }
      `}</style>
    </div>
  );
}
