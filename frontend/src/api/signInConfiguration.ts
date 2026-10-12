import api from './axios';
import type { SignInProviders } from './auth';

export type SignInValues = {
  SSO_PUBLIC_API_URL: string; SSO_FRONTEND_URL: string; SSO_SESSION_MAX_MINUTES: number;
  ENTRA_ENABLED: boolean; ENTRA_TENANT_ID: string; ENTRA_CLIENT_ID: string; ENTRA_USER_OBJECT_IDS: Record<string, string>;
  WINDOWS_SSO_ENABLED: boolean; WINDOWS_SERVICE_PRINCIPAL: string; WINDOWS_USER_PRINCIPALS: Record<string, string>;
  LDAP_ENABLED: boolean; LDAP_HOST: string; LDAP_PORT: number; LDAP_USE_STARTTLS: boolean;
  LDAP_TIMEOUT_SECONDS: number; LDAP_SESSION_MAX_MINUTES: number;
};
export type CredentialName = 'client_secret' | 'keytab_base64' | 'ldap_ca_pem';
export type SignInConfiguration = { revision: string; values: SignInValues; credentials: Record<CredentialName, boolean>;
  providers: SignInProviders; allowed_origins: string[]; updated_at?: string; updated_by?: string };
export const readSignInConfiguration = () => api.get<SignInConfiguration>('/users/sign-in-configuration');
export const saveSignInConfiguration = (payload: { revision: string; values: SignInValues;
  client_secret?: string; keytab_base64?: string; ldap_ca_pem?: string; clear_credentials: CredentialName[] }) =>
  api.put<SignInConfiguration>('/users/sign-in-configuration', payload);
