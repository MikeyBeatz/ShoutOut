// Read-only protocol adapter. No credential lookup, implicit fetch or writer.
import {registrationDevTarget} from '../functions/registration_guard_profile.js';
import {digest} from './registration_protection_state.mjs';

const target = registrationDevTarget;
const base = `https://identitytoolkit.googleapis.com/admin/v2/projects/${target.projectId}`;
const routes = Object.freeze({config: `${base}/config`, defaults: `${base}/defaultSupportedIdpConfigs?pageSize=100`,
  oidc: `${base}/oauthIdpConfigs?pageSize=100`, saml: `${base}/inboundSamlConfigs?pageSize=100`,
  tenants: `https://identitytoolkit.googleapis.com/v2/projects/${target.projectId}/tenants?pageSize=100`});
const fail = reason => {throw Error('registration-auth-read-' + reason);};
const object = value => value && typeof value === 'object' && !Array.isArray(value);
function page(body, field) {
  if (!object(body) || Object.keys(body).some(key => ![field, 'nextPageToken'].includes(key)) ||
      body.nextPageToken !== undefined && typeof body.nextPageToken !== 'string' || body.nextPageToken ||
      body[field] !== undefined && !Array.isArray(body[field])) fail('incomplete-provider-inventory');
  return body[field] ?? [];
}
function projectName(name, suffix) {
  return [target.projectId, target.number].some(id => name === `projects/${id}/${suffix}`);
}
function configuration(config, observedAt) {
  if (!Number.isSafeInteger(observedAt) || observedAt < 0 || !object(config) || !projectName(config.name, 'config') ||
      config.subtype !== 'IDENTITY_PLATFORM') fail('unsupported-project-state');
  const blocking = config.blockingFunctions ?? {}, triggers = blocking.triggers ?? {};
  if (!object(blocking) || !object(triggers)) fail('blocking-schema');
  const create = triggers.beforeCreate;
  if (create !== undefined && (!object(create) || typeof create.functionUri !== 'string' || !create.functionUri)) fail('blocking-schema');
  if (create) {
    let uri;try {uri = new URL(create.functionUri);} catch {fail('blocking-uri');}
    if (uri.protocol !== 'https:' || uri.username || uri.password || uri.hash || uri.search) fail('blocking-uri');
  }
  const protectedConfig = structuredClone(config);
  protectedConfig.name = `projects/${target.number}/config`;
  const normalized = structuredClone(blocking), rest = {...triggers};delete rest.beforeCreate;
  const createOther = {...create};delete createOther.functionUri;delete createOther.updateTime;
  if (Object.keys(createOther).length) rest.beforeCreate = createOther;
  normalized.triggers = rest;
  if (!Object.keys(rest).length) delete normalized.triggers;
  if (!Object.keys(normalized).length) delete protectedConfig.blockingFunctions;
  else protectedConfig.blockingFunctions = normalized;
  if (object(protectedConfig.passwordPolicyConfig)) delete protectedConfig.passwordPolicyConfig.lastUpdateTime;
  return {version: 1, readOnly: true, projectId: target.projectId, number: target.number, observedAt,
    subtype: config.subtype, hook: create?.functionUri ?? null,
    emailMode: config.recaptchaConfig?.emailPasswordEnforcementState ?? 'OFF', protectedDigest: digest(protectedConfig),
    hookObservedUpdateTime: create?.updateTime ?? null};
}
export function normalizeRegistrationGuardAuth({config, defaults, oidc, saml, tenants, tenantStatus = 200, tenantError, observedAt}) {
  if (!Number.isSafeInteger(observedAt) || observedAt < 0 || !object(config) || !projectName(config.name, 'config') ||
      config.subtype !== 'IDENTITY_PLATFORM' || config.signIn?.email?.enabled !== true ||
      config.signIn.email.passwordRequired !== true || config.client?.permissions?.disabledUserSignup === true ||
      config.client?.permissions?.disabledUserDeletion === true || config.signIn?.phoneNumber?.enabled === true ||
      config.signIn?.phone?.enabled === true || config.signIn?.anonymous?.enabled === true) fail('unsupported-project-state');
  const providers = ['password'];
  for (const [body, field, kind] of [[defaults, 'defaultSupportedIdpConfigs', 'defaultSupportedIdpConfigs'],
    [oidc, 'oauthIdpConfigs', 'oauthIdpConfigs'], [saml, 'inboundSamlConfigs', 'inboundSamlConfigs']]) {
    for (const row of page(body, field)) {
      if (!object(row) || typeof row.name !== 'string' || ![true, false, undefined].includes(row.enabled)) fail('provider-schema');
      const id = row.name.split('/').at(-1);
      if (!id || !projectName(row.name, kind + '/' + id)) fail('provider-project');
      if (row.enabled === true) {
        if (kind !== 'defaultSupportedIdpConfigs' || id !== 'google.com') fail('unsupported-enabled-provider');
        providers.push(id);
      }
    }
  }
  if (new Set(providers).size !== providers.length) fail('duplicate-provider');
  if (config.multiTenant?.allowTenants === true) fail('unsupported-tenants');
  const disabled = tenantStatus === 400 && tenantError === 'INVALID_PROJECT_ID' && object(config.multiTenant) &&
    [false, undefined].includes(config.multiTenant.allowTenants);
  if (tenantStatus !== 200 && !disabled) fail('tenant-inventory-unproven');
  if (!disabled && page(tenants, 'tenants').length) fail('unsupported-tenants');
  return {...configuration(config, observedAt), providers: providers.sort(), providerInventoryComplete: true,
    tenantState: disabled ? 'disabled-unlisted' : 'listed-empty', tenantCount: disabled ? null : 0};
}
export function createRegistrationGuardAuthReader({send, clock = Date.now}) {
  if (typeof send !== 'function') fail('read-transport-required');
  const readForMutation = async ({restoring = false} = {}) => {
    const begun = clock();
    const read = async url => {
      const response = await send('GET', url);
      if (response.status !== 200) {
        const code = typeof response.body?.error?.message === 'string' ? response.body.error.message.split(/[ :]/)[0] : '';
        const known = ['MISSING_PROJECT_NUMBER', 'INVALID_PROJECT_ID', 'PROJECT_NOT_FOUND', 'PROJECT_NOT_ENABLE_MULTITENANCY',
          'OPERATION_NOT_ALLOWED', 'UNSUPPORTED_TENANT_OPERATION', 'CONFIGURATION_NOT_FOUND', 'PERMISSION_DENIED', 'INVALID_ARGUMENT', 'BILLING_NOT_ENABLED'];
        fail('metadata-http-' + Number(response.status) + (known.includes(code) ? '-' + code : ''));
      }
      return response.body;
    };
    if (restoring) {
      const config = await read(routes.config), ended = clock();
      if (!Number.isSafeInteger(begun) || !Number.isSafeInteger(ended) || ended < begun || ended - begun > 60000) fail('clock-or-stale-read');
      return {config, inventory: {...configuration(config, ended), providers: null, providerInventoryComplete: false,
        tenantState: 'not-read-for-restoration', tenantCount: null}};
    }
    const [config, defaults, oidc, saml, tenantResponse] = await Promise.all(Object.entries(routes).map(([name, url]) =>
      name === 'tenants' ? send('GET', url) : read(url)));
    const ended = clock();
    if (!Number.isSafeInteger(begun) || !Number.isSafeInteger(ended) || ended < begun || ended - begun > 60000) fail('clock-or-stale-read');
    const inventory = normalizeRegistrationGuardAuth({config, defaults, oidc, saml, tenants: tenantResponse.body,
      tenantStatus: tenantResponse.status, tenantError: tenantResponse.body?.error?.message, observedAt: ended});
    // Raw config is confined to the trusted writer. Never log or persist it.
    return {inventory, config};
  };
  return {readForMutation, async inspect(options) {return (await readForMutation(options)).inventory;}};
}
