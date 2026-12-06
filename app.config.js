// Dynamic config layer on top of app.json (Expo passes the app.json values in as
// `config` and uses what this function returns). It changes nothing.
//
// The publish guard (scripts/public-api-env.js) deliberately does NOT run here:
// eas-cli evaluates this file with EXPO_NO_DOTENV=1 for every project command,
// including `eas env:list` / `eas env:create`, before the EAS variables exist,
// so a guard here would block the very commands that configure them. It runs in
// metro.config.js instead, which is only loaded when a JS bundle is produced.
module.exports = ({ config }) => config;
