import { GenerateContentResponse } from '@google/genai';

export interface Concept {
  id: string;
  name: string;
  definition: string;
  group: number;
}

export interface Link {
  source: string | number;
  target: string | number;
}

export interface GraphData {
  concepts: Concept[];
  links: Link[];
}

export type ChatMode = 'normal' | 'fast' | 'deep' | 'web';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  attachment?: {
    url: string; // data or object URL for display
    type: 'image' | 'video';
  };
  isLoadingAudio?: boolean;
  isPlayingAudio?: boolean;
  groundingChunks?: any[];
}

export type AnswerStreamEvent =
  | { type: 'status'; data: string }
  | { type: 'chunk'; data: GenerateContentResponse }
  | { type: 'final'; data: string };
