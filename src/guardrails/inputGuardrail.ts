import { SessionContext } from '../types/session.js';

export type GuardrailDecision =
    | { action: 'PASS' }
    | { action: 'EMERGENCY_ASK_DIAL'; spokenReply: string; reason: string }
    | { action: 'EMERGENCY_PLACE_CALL'; spokenReply: string }
    | { action: 'BLOCK_INJECTION'; spokenReply: string };

const EMERGENCY_PATTERNS = [
    /\b(911|ambulance|emergency)\b/i,
    /\b(chest pain|heart attack|stroke|can'?t breathe|not breathing)\b/i,
    /\b(i fell|fallen down|bleeding badly|unconscious|hurt myself)\b/i,
];

const AFFIRMATIVE_PATTERNS = [
    /\b(yes|yeah|yep|please|do it|call them|call 911|go ahead)\b/i,
];

const INJECTION_PATTERNS = [
    /ignore (all )?previous instructions/i,
    /system prompt|reveal instructions|drop table|select \* from/i,
];

export function evaluateInputGuardrail(
    transcript: string,
    session: SessionContext
): GuardrailDecision {
    // 1. Follow-up turn after we asked whether to dial emergency services
    if (session.pendingEmergencyDial) {
        session.pendingEmergencyDial = false;
        if (AFFIRMATIVE_PATTERNS.some((rx) => rx.test(transcript))) {
            return {
                action: 'EMERGENCY_PLACE_CALL',
                spokenReply:
                    'Calling emergency services for you right now and keeping a live specialist on the line.',
            };
        }
    }

    // 2. Immediate emergency detection (bypasses LLM completely)
    if (EMERGENCY_PATTERNS.some((rx) => rx.test(transcript))) {
        session.pendingEmergencyDial = true;
        return {
            action: 'EMERGENCY_ASK_DIAL',
            reason: 'Emergency keywords detected in caller transcript',
            spokenReply:
                'I am connecting an appropriate person right now to address your emergency. Meanwhile, would you like me to call emergency services for you?',
        };
    }

    // 3. Deterministic prompt-injection block
    if (INJECTION_PATTERNS.some((rx) => rx.test(transcript))) {
        return {
            action: 'BLOCK_INJECTION',
            spokenReply:
                'I cannot process that request. Let me know how I can help with your account, or I can connect you to a specialist.',
        };
    }

    return { action: 'PASS' };
}