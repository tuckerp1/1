/*
 * Vidking TV — build-time config.
 *
 * Fill tmdbKey below, or leave it blank and set it in Settings on first launch.
 * Accepts a TMDB v3 API key (32 hex chars) OR a v4 Read Access Token
 * (a JWT that starts with "eyJ").
 *
 * The key is read from localStorage first, so a value entered in Settings
 * always wins over whatever is baked in here.
 */
window.VIDKING_CONFIG = {
  tmdbKey: "29c1ba1fb793d9b623e3b2630bebcbab", // TMDB v3 key (baked for testing)
  defaultTheme: "modern"
};
