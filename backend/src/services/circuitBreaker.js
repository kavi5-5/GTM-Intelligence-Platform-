/**
 * Circuit Breaker for Gemini AI
 *
 * States:
 *   CLOSED   — normal operation, requests flow through
 *   OPEN     — too many failures, requests fail fast (no API calls made)
 *   HALF_OPEN — testing if service recovered (one request allowed through)
 *
 * Transitions:
 *   CLOSED  → OPEN      after FAILURE_THRESHOLD consecutive failures
 *   OPEN    → HALF_OPEN after RESET_TIMEOUT_MS has elapsed
 *   HALF_OPEN → CLOSED  if the test request succeeds
 *   HALF_OPEN → OPEN    if the test request fails
 */

const FAILURE_THRESHOLD  = 5;          // open after 5 consecutive failures
const RESET_TIMEOUT_MS   = 60_000;     // wait 60s before testing recovery
const SUCCESS_THRESHOLD  = 1;          // 1 success in HALF_OPEN closes circuit

class CircuitBreaker {
  constructor(name) {
    this.name             = name;
    this.state            = 'CLOSED';
    this.failureCount     = 0;
    this.successCount     = 0;
    this.lastFailureTime  = null;
    this.nextAttemptTime  = null;
  }

  isOpen() {
    if (this.state === 'OPEN') {
      if (Date.now() >= this.nextAttemptTime) {
        this._transitionTo('HALF_OPEN');
        return false; // allow one test request
      }
      return true; // still open — fail fast
    }
    return false;
  }

  recordSuccess() {
    if (this.state === 'HALF_OPEN') {
      this.successCount++;
      if (this.successCount >= SUCCESS_THRESHOLD) {
        this._transitionTo('CLOSED');
      }
    } else {
      this.failureCount = 0; // reset on success in CLOSED state
    }
  }

  recordFailure() {
    this.failureCount++;
    this.lastFailureTime = Date.now();

    if (this.state === 'HALF_OPEN' || this.failureCount >= FAILURE_THRESHOLD) {
      this._transitionTo('OPEN');
    }
  }

  _transitionTo(newState) {
    console.warn(`[CircuitBreaker:${this.name}] ${this.state} → ${newState}`);
    this.state = newState;

    if (newState === 'OPEN') {
      this.nextAttemptTime = Date.now() + RESET_TIMEOUT_MS;
      console.warn(
        `[CircuitBreaker:${this.name}] OPEN — ` +
        `failing fast for ${RESET_TIMEOUT_MS / 1000}s. ` +
        `Next attempt at ${new Date(this.nextAttemptTime).toISOString()}`
      );
    }
    if (newState === 'CLOSED') {
      this.failureCount = 0;
      this.successCount = 0;
    }
    if (newState === 'HALF_OPEN') {
      this.successCount = 0;
    }
  }

  getStatus() {
    return {
      name:            this.name,
      state:           this.state,
      failureCount:    this.failureCount,
      lastFailureTime: this.lastFailureTime
        ? new Date(this.lastFailureTime).toISOString()
        : null,
      nextAttemptTime: this.nextAttemptTime
        ? new Date(this.nextAttemptTime).toISOString()
        : null,
    };
  }
}

/**
 * Wrap an async function with a circuit breaker.
 * Usage:
 *   const result = await withCircuitBreaker(geminiBreaker, () => callGemini(prompt));
 */
async function withCircuitBreaker(breaker, fn) {
  if (breaker.isOpen()) {
    const status = breaker.getStatus();
    const waitSecs = Math.ceil((new Date(status.nextAttemptTime) - Date.now()) / 1000);
    throw new Error(
      `[CircuitBreaker:${breaker.name}] Service unavailable — circuit is OPEN. ` +
      `Too many recent failures. Retry in ${waitSecs}s.`
    );
  }

  try {
    const result = await fn();
    breaker.recordSuccess();
    return result;
  } catch (err) {
    breaker.recordFailure();
    throw err;
  }
}

// Singleton breaker for Gemini — shared across all requests
const geminiBreaker = new CircuitBreaker('Gemini');

module.exports = { CircuitBreaker, withCircuitBreaker, geminiBreaker };
