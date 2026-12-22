/**
 * Escape user input for safe use in MongoDB/JavaScript RegExp queries.
 * Caps input length to prevent catastrophic backtracking or oversized patterns.
 */
const escapeRegex = (value, maxLength = 100) =>
  String(value || '')
    .trim()
    .slice(0, maxLength)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const safeSearchRegex = (value, maxLength = 100) => {
  const escaped = escapeRegex(value, maxLength);
  return escaped ? new RegExp(escaped, 'i') : null;
};

module.exports = { escapeRegex, safeSearchRegex };
