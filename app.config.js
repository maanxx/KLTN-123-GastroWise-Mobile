// Dynamic config layer on top of app.json (Expo passes the app.json values in as
// `config` and uses what this function returns). It changes nothing in the
// config; it only refuses EAS-managed exports whose API URLs are missing or
// point at localhost / a LAN IP. See scripts/public-api-env.js.
const { assertPublicApiEnv } = require('./scripts/public-api-env');

module.exports = ({ config }) => {
  assertPublicApiEnv(process.env);
  return config;
};
