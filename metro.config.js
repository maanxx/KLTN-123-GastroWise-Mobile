const { getDefaultConfig } = require('expo/metro-config');
const { assertPublicApiEnv } = require('./scripts/public-api-env');

// Refuse EAS-managed bundles (eas update --environment / EAS Build) whose API URLs
// are missing or point at localhost / a LAN IP. Metro config is loaded only when
// bundling, so `eas env:*` and `expo config` are unaffected. See
// scripts/public-api-env.js and README "Publishing the Preview Update".
assertPublicApiEnv(process.env);

const config = getDefaultConfig(__dirname);

module.exports = config;
