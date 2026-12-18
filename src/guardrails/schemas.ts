import { z } from 'zod';
import { ToolName } from '../types/session.js';
import { ToolDeclaration } from '../providers/interfaces.js';

const ConfidenceFields = {
    confidence: z.number().min(0).max(1),
    ambiguityNotes: z.string().max(300).default(''),
};

export const ToolArgSchemas = {
    create_request: z.object({
        serviceType: z.enum(['RIDE', 'DELIVERY', 'SUPPORT']),
        destination: z.string().trim().min(3).max(200),
        pickupNote: z.string().trim().max(200).optional(),
        ...ConfidenceFields,
    }),

    check_request_status: z.object({
        requestId: z.string().trim().min(1).max(64).optional(),
        ...ConfidenceFields,
    }),

    cancel_request: z.object({
        requestId: z.string().trim().min(1).max(64),
        reason: z.string().trim().max(200).optional(),
        ...ConfidenceFields,
    }),

    get_service_info: z.object({
        topic: z.enum(['PRICING', 'HOURS', 'HOW_IT_WORKS', 'SIGNUP']),
        ...ConfidenceFields,
    }),

    request_onboarding_callback: z.object({
        callerName: z.string().trim().min(2).max(100),
        preferredTime: z.string().trim().max(100).optional(),
        ...ConfidenceFields,
    }),

    escalate_to_human: z.object({
        reason: z.string().trim().min(3).max(200),
        priority: z.enum(['NORMAL', 'HIGH', 'CRITICAL']).default('NORMAL'),
        ...ConfidenceFields,
    }),
} as const;

export type ValidatedToolArgs<T extends ToolName> = z.infer<(typeof ToolArgSchemas)[T]>;

// Tool schemas sent to Gemini (filtered strictly by session.allowedTools)
export const ALL_TOOL_DECLARATIONS: Record<ToolName, ToolDeclaration> = {
    create_request: {
        name: 'create_request',
        description: 'Create a ride, delivery, or support request for the authenticated caller.',
        parameters: {
            type: 'object',
            properties: {
                serviceType: { type: 'string', enum: ['RIDE', 'DELIVERY', 'SUPPORT'] },
                destination: { type: 'string', description: 'Exact destination or address.' },
                pickupNote: { type: 'string', description: 'Optional pickup or accessibility note.' },
                confidence: { type: 'number', description: 'Self-assessed certainty from 0.0 to 1.0.' },
                ambiguityNotes: { type: 'string', description: 'Explain any missing or unclear details; empty if fully clear.' },
            },
            required: ['serviceType', 'destination', 'confidence', 'ambiguityNotes'],
        },
    },
    check_request_status: {
        name: 'check_request_status',
        description: 'Check status of the caller’s active or most recent request.',
        parameters: {
            type: 'object',
            properties: {
                requestId: { type: 'string' },
                confidence: { type: 'number' },
                ambiguityNotes: { type: 'string' },
            },
            required: ['confidence', 'ambiguityNotes'],
        },
    },
    cancel_request: {
        name: 'cancel_request',
        description: 'Cancel an existing request belonging to the authenticated caller.',
        parameters: {
            type: 'object',
            properties: {
                requestId: { type: 'string' },
                reason: { type: 'string' },
                confidence: { type: 'number' },
                ambiguityNotes: { type: 'string' },
            },
            required: ['requestId', 'confidence', 'ambiguityNotes'],
        },
    },
    get_service_info: {
        name: 'get_service_info',
        description: 'Return general information for new or unregistered callers.',
        parameters: {
            type: 'object',
            properties: {
                topic: { type: 'string', enum: ['PRICING', 'HOURS', 'HOW_IT_WORKS', 'SIGNUP'] },
                confidence: { type: 'number' },
                ambiguityNotes: { type: 'string' },
            },
            required: ['topic', 'confidence', 'ambiguityNotes'],
        },
    },
    request_onboarding_callback: {
        name: 'request_onboarding_callback',
        description: 'Log a callback request so a human agent can register a new caller.',
        parameters: {
            type: 'object',
            properties: {
                callerName: { type: 'string' },
                preferredTime: { type: 'string' },
                confidence: { type: 'number' },
                ambiguityNotes: { type: 'string' },
            },
            required: ['callerName', 'confidence', 'ambiguityNotes'],
        },
    },
    escalate_to_human: {
        name: 'escalate_to_human',
        description: 'Hand off the call to a human specialist when unsure or requested.',
        parameters: {
            type: 'object',
            properties: {
                reason: { type: 'string' },
                priority: { type: 'string', enum: ['NORMAL', 'HIGH', 'CRITICAL'] },
                confidence: { type: 'number' },
                ambiguityNotes: { type: 'string' },
            },
            required: ['reason', 'confidence', 'ambiguityNotes'],
        },
    },
};