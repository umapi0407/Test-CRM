/**
 * Centralized Rate Limiting & Temporary Blocking Configuration
 */

module.exports = {
  // Redis Key Prefixes
  redisPrefixes: {
    user: 'rate_limit:user:',
    ip: 'rate_limit:ip:',
    login: 'rate_limit:login:',
    block: 'rate_limit:block:',
    violations: 'rate_limit:violations:'
  },

  // Endpoint Policy Tiers
  tiers: {
    // Standard authenticated CRM requests
    general: {
      capacity: 100,            // Max tokens in bucket
      refillPerMinute: 100,     // Tokens refilled per minute (~1.67 tokens/sec)
      keyType: 'user'           // Primary identification: authenticated user ID
    },

    // Standard client login attempts
    login: {
      capacity: 5,              // Max 5 attempts
      refillPerMinute: 5,       // Refills 5 per minute
      keyType: 'login'          // Identifiers: IP + normalized email/phone
    },

    // New user registration / signup
    register: {
      capacity: 5,
      refillPerMinute: 5,
      keyType: 'ip'
    },

    // Super Admin login attempts
    superAdminLogin: {
      capacity: 3,
      refillPerMinute: 3,
      keyType: 'login'
    },

    // Strict endpoints (e.g. OTP, Password reset, API key regen)
    strict: {
      capacity: 3,
      refillPerMinute: 3,
      keyType: 'user'
    }
  },

  // Progressive Temporary Block Durations (in seconds) based on repeated violation count
  // Violation 1: 60s (1 min), Violation 2: 300s (5 min), Violation 3: 900s (15 min), Violation 4: 1800s (30 min), Violation 5+: 3600s (1 hour)
  progressiveBlockDurations: [10, 20, 30, 40, 60],

  // Inactivity decay period for violations history (in seconds) -> 12 Hours
  violationsDecaySeconds: 43200, //86400 24 hours

  // Default response messages
  messages: {
    rateLimited: 'Too many requests. Please try again after sometime.',
    authBlocked: 'Too many login attempts. Account temporarily locked for security.'
  }
};
