import { ToolName } from '../types/session.js'

export interface TranscriptResult {
    text: string;
    confidence: number; // Deepgram return 0.0 - 1.0
}

export interface ISTTProvider {
    transcribe(audioBuffer: Buffer, mimeType: string): Promise<TranscriptResult>;
}

export interface ToolDeclaration {
    name: ToolName;
    description: string;
    parameters: Record<string, unknown>; // JSON schema passed to Gemini
}

export interface ProposedToolCall {
    name: string;
    rawArgs: unknown;  // Treated as untrusted untill Zod parses it
}

export interface LLMResponse {
    spokenReply?: string;
    toolCall?: ProposedToolCall;
}

export interface ILLMProvider {
    decideNextAction(params: {
        systemPrompt: string;
        transcript: string;
        tools: ToolDeclaration[];
    }): Promise<LLMResponse>;
}

export interface ITTSProvider {
    synthesize(text: string): Promise<Buffer>;
}