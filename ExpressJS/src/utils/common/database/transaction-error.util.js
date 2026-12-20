// Driver 7 wraps standalone transaction errors inside errorResponse.originalError.
// Preserve the existing fail-closed HTTP response for either representation.
const isTransactionUnavailable = error => {
  const seen = new Set();
  for (let current = error; current && !seen.has(current); current = current.errorResponse?.originalError || current.cause) {
    if (current.code === 20 || current.codeName === 'IllegalOperation') return true;
    seen.add(current);
  }
  return false;
};

module.exports = { isTransactionUnavailable };
