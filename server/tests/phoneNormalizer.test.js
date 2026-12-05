const { normalizePhone } = require('../utils/phoneNormalizer');

const testCases = [
  // --- Indian numbers ---
  { input: '9876543210', expected: '919876543210', desc: '10-digit Indian mobile (starts with 9)' },
  { input: '8765432109', expected: '918765432109', desc: '10-digit Indian mobile (starts with 8)' },
  { input: '7654321098', expected: '917654321098', desc: '10-digit Indian mobile (starts with 7)' },
  { input: '6543210987', expected: '916543210987', desc: '10-digit Indian mobile (starts with 6)' },
  { input: '09876543210', expected: '919876543210', desc: 'Indian mobile with leading 0 (trunk prefix)' },
  { input: '919876543210', expected: '919876543210', desc: 'Indian mobile with 91 prefix' },
  { input: '+919876543210', expected: '919876543210', desc: 'Indian mobile with +91 prefix' },
  { input: '+91 98765 43210', expected: '919876543210', desc: 'Indian mobile with +91 and spaces' },
  { input: '+91-98765-43210', expected: '919876543210', desc: 'Indian mobile with +91 and dashes' },
  { input: '00919876543210', expected: '919876543210', desc: 'Indian mobile with 00 exit code' },
  { input: '+91 09876543210', expected: '919876543210', desc: 'Indian mobile with +91 and trunk 0' },

  // --- US & Canada numbers (Country Code +1) ---
  { input: '+1 (415) 555-2671', expected: '14155552671', desc: 'US number with +1, parentheses, spaces, dash' },
  { input: '+14155552671', expected: '14155552671', desc: 'US number with +1' },
  { input: '14155552671', expected: '14155552671', desc: 'US number with 1 prefix (11 digits)' },
  { input: '0014155552671', expected: '14155552671', desc: 'US number with 00 exit code' },
  { input: '4155552671', expected: '14155552671', desc: 'US 10-digit number (area code 415, starts with 4)' },
  { input: '2125550199', expected: '12125550199', desc: 'US 10-digit number (area code 212, starts with 2)' },
  { input: '3125550143', expected: '13125550143', desc: 'US 10-digit number (area code 312, starts with 3)' },
  { input: '5105550182', expected: '15105550182', desc: 'US 10-digit number (area code 510, starts with 5)' },

  // --- United Kingdom (+44) ---
  { input: '+44 7911 123456', expected: '447911123456', desc: 'UK mobile with +44' },
  { input: '+44 (0)7911 123456', expected: '447911123456', desc: 'UK mobile with +44 and trunk (0)' },
  { input: '+4407911123456', expected: '447911123456', desc: 'UK mobile with +44 and trunk 0' },
  { input: '00447911123456', expected: '447911123456', desc: 'UK mobile with 00 exit code' },
  { input: '447911123456', expected: '447911123456', desc: 'UK mobile raw 12 digits' },

  // --- UAE (+971) ---
  { input: '+971 50 123 4567', expected: '971501234567', desc: 'UAE mobile with +971' },
  { input: '00971501234567', expected: '971501234567', desc: 'UAE mobile with 00 exit code' },
  { input: '971501234567', expected: '971501234567', desc: 'UAE mobile raw 12 digits' },

  // --- Australia (+61) ---
  { input: '+61 412 345 678', expected: '61412345678', desc: 'Australia mobile with +61' },
  { input: '+61 (0)412 345 678', expected: '61412345678', desc: 'Australia mobile with +61 and trunk (0)' },
  { input: '+610412345678', expected: '61412345678', desc: 'Australia mobile with +610 trunk' },
  { input: '61412345678', expected: '61412345678', desc: 'Australia mobile raw 11 digits' },

  // --- Edge cases & empty ---
  { input: '', expected: '', desc: 'Empty string' },
  { input: null, expected: '', desc: 'null' },
  { input: undefined, expected: '', desc: 'undefined' },
  { input: '  +1-800-555-0199  ', expected: '18005550199', desc: 'US toll-free with spaces and dashes' }
];

let passed = 0;
let failed = 0;

console.log('Running Phone Normalizer Unit Tests...\n');

testCases.forEach((tc, idx) => {
  const result = normalizePhone(tc.input);
  if (result === tc.expected) {
    passed++;
    console.log(`[PASS] Case ${idx + 1}: ${tc.desc}`);
  } else {
    failed++;
    console.error(`[FAIL] Case ${idx + 1}: ${tc.desc}`);
    console.error(`       Input:    "${tc.input}"`);
    console.error(`       Expected: "${tc.expected}"`);
    console.error(`       Got:      "${result}"`);
  }
});

console.log(`\nResults: ${passed} passed, ${failed} failed out of ${testCases.length} tests.`);
process.exit(failed === 0 ? 0 : 1);

