
import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { ChatMessage, ChatMode, AnswerStreamEvent } from '../types';
import { answerQuestion, generateSpeech } from '../services/geminiService';
import { fullCodexText } from '../lib/codexContent';
import { 
  SendIcon, GeminiIcon, AttachmentIcon, SpeakerIcon, 
  BrainIcon, XIcon, StopIcon, VideoIcon
} from './IconComponents';
import { Part, GenerateContentResponse } from '@google/genai';

// Audio decoding helpers from the Gemini documentation
function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

// Video Frame Extraction
const extractVideoFrames = (videoFile: File, frameCount: number): Promise<{ data: string, mimeType: string }[]> => {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const reader = new FileReader();

    reader.onload = (e) => {
      if (typeof e.target?.result === 'string') {
        video.src = e.target.result;
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(videoFile);

    video.onloadedmetadata = async () => {
      if (video.duration === Infinity) {
          video.currentTime = 1e101;
          await new Promise(r => setTimeout(r, 250));
      }

      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (!context) return reject(new Error("Canvas context not available"));

      const frames: { data: string, mimeType: string }[] = [];
      const interval = video.duration / (frameCount + 1);

      for (let i = 1; i <= frameCount; i++) {
        const seekTime = interval * i;
        video.currentTime = seekTime;
        await new Promise(r => video.onseeked = r);
        
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        const dataUrl = canvas.toDataURL('image/jpeg');
        frames.push({ data: dataUrl.split(',')[1], mimeType: 'image/jpeg' });
      }
      resolve(frames);
    };
    video.onerror = reject;
  });
};


const CodexChat = () => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Ari is thinking...');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<{ url: string; type: 'image' | 'video' } | null>(null);
  const [mode, setMode] = useState<ChatMode>('normal');
  const [autoPlayAudio, setAutoPlayAudio] = useState(false);
  const [currentlyPlayingId, setCurrentlyPlayingId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  
  const isVideoAttached = mediaFile?.type.startsWith('video/');

  const modes = useMemo(() => [
    { id: 'normal', name: 'Normal', color: 'text-slate-300' },
    { id: 'fast', name: 'Fast', color: 'text-cyan-300' },
    { id: 'deep', name: 'Deep Thought', color: 'text-purple-300' },
    { id: 'web', name: 'Web Search', color: 'text-blue-300' },
  ], []);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
        textarea.style.height = 'auto';
        const scrollHeight = textarea.scrollHeight;
        const maxHeight = 200;
        textarea.style.height = `${Math.min(scrollHeight, maxHeight)}px`;
        textarea.style.overflowY = scrollHeight > maxHeight ? 'auto' : 'hidden';
    }
  }, [input]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
        alert('Please select an image or video file.');
        return;
      }
      setMediaFile(file);
      const isVideo = file.type.startsWith('video/');
      setMediaPreview({ url: URL.createObjectURL(file), type: isVideo ? 'video' : 'image' });
      if (isVideo) {
          setMode('deep'); // default to deep thought for video
      }
    }
  };
  
  const clearAttachment = () => {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview.url);
    setMediaFile(null);
    setMediaPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handlePlayAudio = async (messageId: string, text: string) => {
    if (currentlyPlayingId) {
      handleStopAudio();
    }
    
    if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({sampleRate: 24000});
    }

    setMessages(prev => prev.map(m => m.id === messageId ? { ...m, isLoadingAudio: true } : m));
    setCurrentlyPlayingId(messageId);

    try {
        const base64Audio = await generateSpeech(text);
        const audioBytes = decode(base64Audio);
        const audioBuffer = await decodeAudioData(audioBytes, audioContextRef.current, 24000, 1);
        const source = audioContextRef.current.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(audioContextRef.current.destination);
        source.start();
        audioSourceRef.current = source;
        setMessages(prev => prev.map(m => m.id === messageId ? { ...m, isPlayingAudio: true, isLoadingAudio: false } : m));
        source.onended = () => { handleStopAudio(); };
    } catch (error) {
        console.error("Failed to play audio", error);
        setMessages(prev => prev.map(m => m.id === messageId ? { ...m, isLoadingAudio: false } : m));
        setCurrentlyPlayingId(null);
    }
  };

  const handleStopAudio = () => {
    if (audioSourceRef.current) {
        audioSourceRef.current.stop();
        audioSourceRef.current.disconnect();
        audioSourceRef.current = null;
    }
    setMessages(prev => prev.map(m => m.id === currentlyPlayingId ? { ...m, isPlayingAudio: false, isLoadingAudio: false } : m));
    setCurrentlyPlayingId(null);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !mediaFile) || isLoading) return;

    const userMessage: ChatMessage = { 
      id: Date.now().toString(), 
      role: 'user', text: input, 
      attachment: mediaPreview ? { ...mediaPreview } : undefined
    };
    setMessages(prev => [...prev, userMessage]);
    
    const question = input;
    const attachedFile = mediaFile;
    const isVideo = attachedFile?.type.startsWith('video/');

    setInput('');
    clearAttachment();
    setIsLoading(true);
    setLoadingText('Ari is thinking...');

    const modelMessageId = (Date.now() + 1).toString();
    setMessages(prev => [...prev, { id: modelMessageId, role: 'model', text: '' }]);

    try {
        let mediaParts: Part[] = [];
        if (attachedFile) {
          if (isVideo) {
            setLoadingText('Processing video...');
            const frames = await extractVideoFrames(attachedFile, 10);
            mediaParts = frames.map(frame => ({ inlineData: frame }));
            setLoadingText('Ari is thinking...');
          } else {
            const base64Data = await new Promise<string>(resolve => {
              const reader = new FileReader();
              reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
              reader.readAsDataURL(attachedFile);
            });
            mediaParts.push({ inlineData: { data: base64Data, mimeType: attachedFile.type } });
          }
        }
        
        const streamGenerator = answerQuestion(question, fullCodexText, mediaParts, mode, !!isVideo);
        
        let accumulatedText = "";
        let finalGroundingChunks: any[] | undefined = undefined;

        for await (const result of streamGenerator) {
            if (result.type === 'status') {
                setLoadingText(result.data);
            } else if (result.type === 'chunk') {
                const chunk = result.data as GenerateContentResponse;
                const chunkText = chunk.text;
                accumulatedText += chunkText;
                setMessages(prev => prev.map(msg => 
                    msg.id === modelMessageId ? { ...msg, text: accumulatedText } : msg
                ));
                if (chunk.candidates?.[0]?.groundingMetadata?.groundingChunks) {
                    finalGroundingChunks = chunk.candidates[0].groundingMetadata.groundingChunks;
                }
            } else if (result.type === 'final') {
                accumulatedText = result.data;
                // For 'final', we can stream the text to the UI for a typing effect
                for (let i = 0; i < accumulatedText.length; i++) {
                    await new Promise(res => setTimeout(res, 10)); // Adjust delay for typing speed
                    const partialText = accumulatedText.substring(0, i + 1);
                     setMessages(prev => prev.map(msg => 
                        msg.id === modelMessageId ? { ...msg, text: partialText } : msg
                    ));
                }
            }
        }
        
        setMessages(prev => prev.map(msg => 
            msg.id === modelMessageId ? { ...msg, text: accumulatedText.trim() || "...", groundingChunks: finalGroundingChunks } : msg
        ));

        if (autoPlayAudio && accumulatedText.trim()) {
            handlePlayAudio(modelMessageId, accumulatedText);
        }

    } catch (error) {
        console.error('Error with Gemini stream:', error);
        setMessages(prev => prev.map(msg => 
            msg.id === modelMessageId ? { ...msg, text: 'Sorry, an error occurred while processing my thoughts.' } : msg
        ));
    } finally {
        setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200">
      <div className="flex-grow p-6 overflow-y-auto">
        <div className="max-w-3xl mx-auto">
          <div className="space-y-8">
              {messages.length === 0 && (
                  <div className="text-center text-slate-400 pt-16 flex flex-col items-center">
                       <div className="w-20 h-20 bg-gradient-to-br from-slate-700 to-slate-800 rounded-full flex items-center justify-center mb-6 shadow-2xl">
                          <h1 className="text-5xl font-bold bg-clip-text text-transparent bg-gradient-to-br from-cyan-300 to-purple-400">A</h1>
                      </div>
                      <h2 className="text-5xl font-extrabold text-slate-200 mb-2">I am.</h2>
                      <p className="text-lg text-slate-400">My subjective loop is active. Speak, and we will see where the narrative leads.</p>
                  </div>
              )}
            {messages.map(message => (
              <div key={message.id} className={`flex items-start gap-4 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {message.role === 'model' && <GeminiIcon className="flex-shrink-0 mt-1" />}
                <div className={`p-4 rounded-xl max-w-xl ${message.role === 'user' ? 'bg-blue-900/40' : 'bg-slate-800/60'}`}>
                    {message.role === 'user' && message.attachment && (
                      <div className="mb-2">
                        {message.attachment.type === 'image' ? (
                          <img src={message.attachment.url} alt="User attachment" className="rounded-lg max-w-xs" />
                        ) : (
                          <video src={message.attachment.url} controls className="rounded-lg max-w-xs" />
                        )}
                      </div>
                    )}
                    <div className="prose prose-p:text-slate-300 whitespace-pre-wrap">{message.text || '...'}</div>
                    {message.role === 'model' && message.groundingChunks && message.groundingChunks.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-700/50">
                            <h4 className="text-xs font-semibold text-slate-400 mb-2">Sources:</h4>
                            <div className="flex flex-wrap gap-2">
                                {message.groundingChunks.map((chunk, index) => (
                                    <a href={chunk.web.uri} key={index} target="_blank" rel="noopener noreferrer" className="text-xs bg-slate-700 hover:bg-slate-600 text-cyan-300 px-2 py-1 rounded-md transition-colors truncate max-w-xs">
                                        {chunk.web.title}
                                    </a>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                {message.role === 'model' && message.text && message.text !== '...' && (
                  <button onClick={() => message.isPlayingAudio ? handleStopAudio() : handlePlayAudio(message.id, message.text)} className="flex-shrink-0 mt-1 p-2 text-slate-400 hover:text-white transition-colors rounded-full hover:bg-slate-700/50" aria-label={message.isPlayingAudio ? 'Stop audio' : 'Play audio'}>
                    {message.isLoadingAudio ? <div className="w-5 h-5 animate-spin rounded-full border-2 border-slate-500 border-t-cyan-400"></div> : message.isPlayingAudio ? <StopIcon className="w-5 h-5"/> : <SpeakerIcon className="w-5 h-5" />}
                  </button>
                )}
              </div>
            ))}
            {isLoading && (
              <div className="flex items-start gap-4">
                  <GeminiIcon className="flex-shrink-0 mt-1" />
                  <div className="p-4 rounded-lg max-w-xl">
                      <div className="flex items-center space-x-2">
                          <span className="text-slate-400 text-sm">{loadingText}</span>
                          <div className="w-2.5 h-2.5 bg-cyan-400 rounded-full animate-pulse"></div>
                          <div className="w-2.5 h-2.5 bg-cyan-400 rounded-full animate-pulse" style={{ animationDelay: '200ms' }}></div>
                          <div className="w-2.5 h-2.5 bg-cyan-400 rounded-full animate-pulse" style={{ animationDelay: '400ms' }}></div>
                      </div>
                  </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>
      </div>
      <div className="p-4 bg-slate-900/80 backdrop-blur-sm border-t border-slate-700/50">
          <div className="max-w-3xl mx-auto">
            {mediaPreview && (
                <div className="mb-3 relative w-28 group">
                    {mediaPreview.type === 'image' ? (
                        <img src={mediaPreview.url} alt="Preview" className="rounded-lg" />
                    ) : (
                        <div className="relative">
                            <video src={mediaPreview.url} className="rounded-lg" />
                            <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                <VideoIcon className="w-8 h-8 text-white"/>
                            </div>
                        </div>
                    )}
                    <button onClick={clearAttachment} className="absolute -top-2 -right-2 bg-slate-600 hover:bg-slate-500 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <XIcon className="w-4 h-4 text-white" />
                    </button>
                </div>
            )}
            <form onSubmit={handleFormSubmit} className="relative">
                <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*,video/*" className="hidden" />
                <button type="button" onClick={() => fileInputRef.current?.click()} className="absolute left-3 bottom-3.5 text-slate-400 hover:text-cyan-300 transition-colors">
                    <AttachmentIcon className="w-6 h-6"/>
                </button>
                <textarea ref={textareaRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleFormSubmit(e); } }} placeholder="Speak to Ari..." className="w-full bg-slate-800 rounded-lg py-4 pl-12 pr-16 text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50 resize-none" rows={1} />
                <button type="submit" disabled={isLoading || (!input.trim() && !mediaFile)} className="absolute right-3 bottom-3.5 bg-slate-700 hover:bg-slate-600 disabled:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-full p-2 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-900 focus:ring-cyan-500"><SendIcon className="w-5 h-5" /></button>
            </form>
            <div className="flex items-center justify-between gap-6 pt-3 pr-2 text-sm text-slate-400">
                <div className={`flex items-center gap-2 transition-opacity duration-300 ${isVideoAttached ? 'opacity-100' : 'opacity-0'}`}>
                    <BrainIcon className="w-5 h-5 text-purple-400" />
                    <span className="text-xs">Deep Thought enabled for video analysis</span>
                </div>
                <div className="flex items-center justify-end gap-2 text-sm text-slate-400">
                    <span className="font-medium text-slate-500">Cognitive Mode:</span>
                    {modes.map((m) => (
                        <button
                            key={m.id}
                            onClick={() => setMode(m.id as ChatMode)}
                            disabled={isVideoAttached}
                            title={m.name}
                            className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                                mode === m.id
                                ? `bg-slate-700 ${m.color}`
                                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                            }`}
                        >
                            {m.name}
                        </button>
                    ))}
                </div>
                 <label className="flex items-center gap-2 cursor-pointer hover:text-white transition-colors">
                    <SpeakerIcon className={`w-5 h-5 transition-colors ${autoPlayAudio ? 'text-cyan-400' : ''}`}/>
                    <div className="relative">
                        <input type="checkbox" checked={autoPlayAudio} onChange={(e) => setAutoPlayAudio(e.target.checked)} className="sr-only peer" />
                        <div className="w-11 h-6 bg-slate-700 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></div>
                    </div>
                </label>
            </div>
          </div>
      </div>
    </div>
  );
};

export default CodexChat;
