/** A user-friendly error thrown by the AI service. */
export class AiError extends Error {}

/** Thrown when the server rejects a request because the user is over quota. */
export class AiQuotaError extends AiError {}
