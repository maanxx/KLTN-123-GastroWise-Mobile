/**
 * Guard against publishing a Preview/Production bundle that points at localhost
 * or a LAN IP.
 *
 * `EXPO_PUBLIC_*` values are inlined into the JS bundle at export time. When the
 * export runs with EAS-managed variables (`eas update --environment <env>` sets
 * EXPO_NO_DOTENV=1 and ignores local .env files; EAS Build sets EAS_BUILD=true),
 * a missing variable silently falls back to the simulator defaults
 * (127.0.0.1 / 10.0.2.2) baked into src/constants/index.ts. This check makes
 * that case fail loudly instead.
 *
 * Local development, `npx expo start` and the CI bundle export (which uses
 * http://127.0.0.1:8080 on purpose) are not affected.
 *
 * Escape hatch for a deliberate local-network release: GASTROWISE_ALLOW_LOCAL_API=1.
 */

const REQUIRED_VARS = ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_PLANNING_API_URL'];

function isLocalOrPrivateHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host === '0.0.0.0' || host === '::1' || host === '::') return true;
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
    // IPv6 unique-local / link-local (only when it looks like an IPv6 literal)
    if (host.includes(':')) return true;
  }

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale
  }
  return false;
}

function isEasManagedEnvironment(env) {
  return env.EXPO_NO_DOTENV === '1' || String(env.EAS_BUILD || '').toLowerCase() === 'true';
}

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ enforced: boolean, errors: string[] }}
 */
function validatePublicApiEnv(env) {
  const enforced = isEasManagedEnvironment(env) && env.GASTROWISE_ALLOW_LOCAL_API !== '1';
  if (!enforced) {
    return { enforced: false, errors: [] };
  }

  const errors = [];
  for (const name of REQUIRED_VARS) {
    const raw = typeof env[name] === 'string' ? env[name].trim() : '';
    if (!raw) {
      errors.push(`${name} is not set in this EAS environment.`);
      continue;
    }
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      errors.push(`${name} is not a valid URL: "${raw}".`);
      continue;
    }
    if (parsed.protocol !== 'https:') {
      errors.push(`${name} must use https:// for a published build/update: "${raw}".`);
    }
    if (isLocalOrPrivateHost(parsed.hostname)) {
      errors.push(`${name} points at a local/LAN host (${parsed.hostname}): "${raw}".`);
    }
  }
  return { enforced: true, errors };
}

function assertPublicApiEnv(env) {
  const { errors } = validatePublicApiEnv(env);
  if (errors.length > 0) {
    throw new Error(
      [
        '[GastroWise] Refusing to export: the API URLs for this EAS environment are missing or local.',
        ...errors.map((e) => `  - ${e}`),
        'Configure them with `eas env:create --environment <preview|production> --name <VAR> --value <https URL> --visibility plaintext`',
        '(see README "Publishing the Preview update"), or set GASTROWISE_ALLOW_LOCAL_API=1 for a deliberate local build.',
      ].join('\n'),
    );
  }
}

module.exports = {
  REQUIRED_VARS,
  isLocalOrPrivateHost,
  isEasManagedEnvironment,
  validatePublicApiEnv,
  assertPublicApiEnv,
};
