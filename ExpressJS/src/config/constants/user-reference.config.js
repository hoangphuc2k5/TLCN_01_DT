// Attribution and list references are not user profiles. Keep this inclusion
// projection explicit so new User fields do not become public automatically.
const USER_DISPLAY_FIELDS = '_id name code';

module.exports = { USER_DISPLAY_FIELDS };
