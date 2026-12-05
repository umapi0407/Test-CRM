const crypto = require('crypto');
const { promisify } = require('util');

const pbkdf2Async = promisify(crypto.pbkdf2);

/**
 * Hash password using built-in crypto PBKDF2
 * @param {string} password 
 * @returns {string} salt:hash format
 */
const hashPassword = (password) => {
  if (!password) return '';
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
};

/**
 * Non-blocking async password hash matching exact legacy PBKDF2 format
 * @param {string} password
 * @returns {Promise<string>}
 */
const hashPasswordAsync = async (password) => {
  if (!password) return '';
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await pbkdf2Async(password, salt, 1000, 64, 'sha512');
  return `${salt}:${derived.toString('hex')}`;
};

/**
 * Verify password match against stored hash
 * @param {string} password 
 * @param {string} storedPassword 
 * @returns {boolean} True if matches
 */
const verifyPassword = (password, storedPassword) => {
  if (!storedPassword || typeof storedPassword !== 'string' || !storedPassword.includes(':')) return false;
  try {
    const [salt, hash] = storedPassword.split(':');
    if (!salt || !hash) return false;
    const verifyHash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
    return hash === verifyHash;
  } catch (err) {
    console.error('[CRYPTO] verifyPassword error:', err.message);
    return false;
  }
};

/**
 * Non-blocking async password verification compatible with existing salt:hash digests
 * @param {string} password
 * @param {string} storedPassword
 * @returns {Promise<boolean>}
 */
const verifyPasswordAsync = async (password, storedPassword) => {
  if (!storedPassword || typeof storedPassword !== 'string' || !storedPassword.includes(':')) return false;
  try {
    const [salt, hash] = storedPassword.split(':');
    if (!salt || !hash) return false;
    const derived = await pbkdf2Async(password, salt, 1000, 64, 'sha512');
    return hash === derived.toString('hex');
  } catch (err) {
    console.error('[CRYPTO] verifyPasswordAsync error:', err.message);
    return false;
  }
};

// --- AES ENCRYPTION FOR EMAIL PASSWORDS & TOKENS ---
const ALGORITHM = 'aes-256-cbc';
const SECRET_KEY = crypto.createHash('sha256').update(process.env.JWT_SECRET || 'secret_key_whatsapp_crm_2026').digest();
const IV_LENGTH = 16;

function encrypt(text) {
  if (!text) return '';
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, SECRET_KEY, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return `${iv.toString('hex')}:${encrypted}`;
}

function decrypt(text) {
  if (!text) return '';
  try {
    const textParts = text.split(':');
    if (textParts.length !== 2) return text;
    const iv = Buffer.from(textParts[0], 'hex');
    const encryptedText = textParts[1];
    const decipher = crypto.createDecipheriv(ALGORITHM, SECRET_KEY, iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (e) {
    console.error('[CRYPTO] Decryption error:', e.message);
    return text;
  }
}

module.exports = {
  hashPassword,
  hashPasswordAsync,
  verifyPassword,
  verifyPasswordAsync,
  encrypt,
  decrypt
};
