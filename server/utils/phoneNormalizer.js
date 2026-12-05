/**
 * Normalizes a phone number to standard E.164 format (without '+' or leading '00')
 * suitable for Meta WhatsApp Cloud API ('to' parameter).
 *
 * Handles:
 * - Indian numbers: 10-digit (starting 6-9), domestic 098..., with +91, 91, or 0091
 * - US/Canada numbers: 10-digit (starting 2-5), 11-digit starting with 1, with +1, 1, or 001
 * - International numbers: +[country_code][number], 00[country_code][number], 011[country_code][number]
 * - Strips domestic trunk '0' after country codes (e.g. +44 07... -> 447..., +61 04... -> 614...)
 * - Strips all non-digit formatting characters (spaces, dashes, parentheses, dots)
 *
 * @param {string|number} phone
 * @param {string} [defaultCountry='91']
 * @returns {string} E.164 digit-only phone string
 */
const normalizePhone = (phone, defaultCountry = '91') => {
  if (phone === null || phone === undefined) return '';
  let str = phone.toString().trim();
  if (!str) return '';

  // Check if user explicitly provided a '+' prefix
  const hasPlus = str.startsWith('+');

  // Strip non-digit characters
  let digits = str.replace(/\D/g, '');
  if (!digits) return '';

  // Strip international exit prefixes:
  // 1. '00' (ITU standard international dial prefix used in EU, India, Middle East, etc.)
  if (digits.startsWith('00')) {
    digits = digits.replace(/^00+/, '');
  }
  // 2. '011' (NANP international exit prefix used in US/Canada, e.g. 01144...)
  else if (digits.startsWith('011') && digits.length > 11) {
    digits = digits.slice(3);
  }

  // Handle domestic trunk '0' when no explicit '+' was given:
  // e.g. '09876543210' -> 11 digits starting with 0 followed by Indian mobile (6-9)
  if (!hasPlus && digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits[1])) {
    digits = digits.slice(1); // becomes 10-digit Indian number
  }

  // If exactly 10 digits:
  if (digits.length === 10) {
    if (/^[6-9]/.test(digits)) {
      // Standard Indian mobile number (begins with 6, 7, 8, or 9)
      digits = '91' + digits;
    } else if (/^[2-5]/.test(digits)) {
      // NANP (US/Canada) area code (begins with 2-5)
      // Since Indian mobile numbers never start with 2-5, these are North American numbers
      digits = '1' + digits;
    } else {
      // Fallback to defaultCountry if 10 digits
      digits = (defaultCountry || '91') + digits;
    }
  }

  // Handle common trunk '0' after 2-digit / 3-digit country codes:
  // E.g. UK +44 07... -> 447...
  // E.g. Australia +61 04... -> 614...
  // E.g. Germany +49 01... -> 491...
  // E.g. France +33 06... -> 336...
  // E.g. India +91 09... -> 919...
  // E.g. South Africa +27 08... -> 278...
  const trunkPatterns = [
    { prefix: '44', trunk: '0' }, // UK
    { prefix: '61', trunk: '0' }, // Australia
    { prefix: '49', trunk: '0' }, // Germany
    { prefix: '33', trunk: '0' }, // France
    { prefix: '91', trunk: '0' }, // India
    { prefix: '27', trunk: '0' }, // South Africa
    { prefix: '353', trunk: '0' }, // Ireland
    { prefix: '31', trunk: '0' }  // Netherlands
  ];

  for (const { prefix, trunk } of trunkPatterns) {
    if (digits.startsWith(prefix + trunk)) {
      digits = prefix + digits.slice(prefix.length + trunk.length);
      break;
    }
  }

  return digits;
};

/**
 * Validates if a normalized phone number is compliant with E.164 format for WhatsApp.
 * E.164 numbers are 7-15 digits, starting with non-zero.
 *
 * @param {string} phone
 * @returns {boolean}
 */
const isValidE164 = (phone) => {
  if (!phone || typeof phone !== 'string') return false;
  return /^[1-9]\d{6,14}$/.test(phone);
};

module.exports = { normalizePhone, isValidE164 };
