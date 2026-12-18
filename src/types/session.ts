export type CallerIdentity = 'REGISTERED_USER' | 'UNKNOWN_USER';

export type ToolName =
    | 'create_request'
    | 'check_request_status'
    | 'cancel_request'
    | 'get_service_info'
    | 'request_onboarding_callback'
    | 'escalate_to_human';

export interface RegisteredSession {
    readonly sessionId: string;
    readonly identity: 'REGISTERED_USER';
    readonly callerPhone: string;
    readonly userId: string; // Resolved strictly from MySQL lookup
    readonly userName: string;
    readonly allowedTools: readonly ToolName[];
    pendingEmergencyDial: boolean;
}

export interface UnknownSession {
    readonly sessionId: string;
    readonly identity: 'UNKNOWN_USER';
    readonly callerPhone: string;
    readonly userId: null;
    readonly userName: null;
    readonly allowedTools: readonly ToolName[];
    pendingEmergencyDial: boolean;
}

export type SessionContext = RegisteredSession | UnknownSession;

export const ROLE_TOOLS: Record<CallerIdentity, readonly ToolName[]> = {
    'REGISTERED_USER': [
        'create_request',
        'check_request_status',
        'cancel_request',
        'escalate_to_human'
    ],
    'UNKNOWN_USER': [
        'get_service_info',
        'request_onboarding_callback',
        'escalate_to_human'
    ]
};