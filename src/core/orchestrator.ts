import { ILLMProvider, ISTTProvider, ITTSProvider } from '../providers/interfaces.js';
import { SessionContext, ToolName } from '../types/session.js';
import { evaluateInputGuardrail } from '../guardrails/inputGuardrail.js';
import { ALL_TOOL_DECLARATIONS, ToolArgSchemas } from '../guardrails/schemas.js';

const CONFIDENCE_THRESHOLD = 0.8;

export interface ToolExecutor {
    executeRegisteredTool(userId: string, tool: ToolName, args: unknown, idempotencyKey: string): Promise<string>;
    executeUnknownTool(callerPhone: string, tool: ToolName, args: unknown): Promise<string>;
    createEscalation(params: {
        session: SessionContext;
        priority: 'NORMAL' | 'HIGH' | 'CRITICAL';
        reason: string;
        transcript: string;
    }): Promise<void>;
    triggerEmergencyCall(session: SessionContext): Promise<void>;
}

function sanitizeForSpeech(raw: string): string {
    return raw
        .replace(/[*_`#]/g, '')
        .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, 'your reference number')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 320);
}

export class VoiceOrchestrator {
    constructor(
        private readonly stt: ISTTProvider,
        private readonly llm: ILLMProvider,
        private readonly tts: ITTSProvider,
        private readonly executor: ToolExecutor
    ) { }

    async handleAudioTurn(params: {
        session: SessionContext;
        audioBuffer: Buffer;
        mimeType: string;
        idempotencyKey: string;
    }): Promise<{ transcript: string; replyText: string; replyAudio: Buffer; escalated: boolean }> {
        const { text: transcript, confidence: sttConfidence } = await this.stt.transcribe(
            params.audioBuffer,
            params.mimeType
        );

        const turn = await this.handleTextTurn({
            session: params.session,
            transcript,
            sttConfidence,
            idempotencyKey: params.idempotencyKey,
        });

        const replyAudio = await this.tts.synthesize(turn.replyText);
        return { transcript, ...turn, replyAudio };
    }

    async handleTextTurn(params: {
        session: SessionContext;
        transcript: string;
        sttConfidence: number;
        idempotencyKey: string;
    }): Promise<{ replyText: string; escalated: boolean }> {
        const { session, transcript, sttConfidence, idempotencyKey } = params;

        // STAGE 2: Pre-LLM Deterministic Guardrail
        const guard = evaluateInputGuardrail(transcript, session);
        if (guard.action === 'EMERGENCY_ASK_DIAL') {
            await this.executor.createEscalation({
                session,
                priority: 'CRITICAL',
                reason: guard.reason,
                transcript,
            });
            return { replyText: sanitizeForSpeech(guard.spokenReply), escalated: true };
        }
        if (guard.action === 'EMERGENCY_PLACE_CALL') {
            await this.executor.triggerEmergencyCall(session);
            return { replyText: sanitizeForSpeech(guard.spokenReply), escalated: true };
        }
        if (guard.action === 'BLOCK_INJECTION') {
            return { replyText: sanitizeForSpeech(guard.spokenReply), escalated: false };
        }

        // STAGE 3: Role-Scoped Tool Calling (Least Privilege)
        const scopedTools = session.allowedTools.map((name) => ALL_TOOL_DECLARATIONS[name]);
        const llmResult = await this.llm.decideNextAction({
            systemPrompt:
                'You are Steward, a concise voice support assistant. Only call provided tools when clear. Set confidence honestly between 0.0 and 1.0 and fill ambiguityNotes if anything is unclear.',
            transcript,
            tools: scopedTools,
        });

        if (!llmResult.toolCall) {
            return {
                replyText: sanitizeForSpeech(
                    llmResult.spokenReply ?? 'Could you please repeat how I can help you today?'
                ),
                escalated: false,
            };
        }

        // STAGE 4: Policy Gate, Zod Validation & Locked DB Execution
        const toolName = llmResult.toolCall.name as ToolName;
        if (!session.allowedTools.includes(toolName)) {
            await this.executor.createEscalation({
                session,
                priority: 'HIGH',
                reason: `Unauthorized tool attempt: ${toolName}`,
                transcript,
            });
            return {
                replyText: 'I am connecting you with a specialist who can assist with that request.',
                escalated: true,
            };
        }

        const parsed = ToolArgSchemas[toolName].safeParse(llmResult.toolCall.rawArgs);
        if (!parsed.success) {
            await this.executor.createEscalation({
                session,
                priority: 'NORMAL',
                reason: `Schema validation failed for ${toolName}`,
                transcript,
            });
            return {
                replyText: 'I want to make sure I get every detail right, so I am connecting you to a specialist.',
                escalated: true,
            };
        }

        const effectiveConfidence = Math.min(sttConfidence, parsed.data.confidence);
        const hasAmbiguity = parsed.data.ambiguityNotes.trim().length > 0;

        if (toolName === 'escalate_to_human' || effectiveConfidence < CONFIDENCE_THRESHOLD || hasAmbiguity) {
            await this.executor.createEscalation({
                session,
                priority: 'NORMAL',
                reason: hasAmbiguity
                    ? parsed.data.ambiguityNotes
                    : `Low confidence (${effectiveConfidence.toFixed(2)})`,
                transcript,
            });
            return {
                replyText: 'Let me bring a live specialist onto the line to confirm the exact details for you.',
                escalated: true,
            };
        }

        // Execute strictly using server-authenticated identity (never LLM-provided userId)
        const rawResult =
            session.identity === 'REGISTERED_USER'
                ? await this.executor.executeRegisteredTool(session.userId, toolName, parsed.data, idempotencyKey)
                : await this.executor.executeUnknownTool(session.callerPhone, toolName, parsed.data);

        // STAGE 5: Spoken-Word Output Sanitizer
        return { replyText: sanitizeForSpeech(rawResult), escalated: false };
    }
}