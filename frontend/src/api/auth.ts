import api from "./axios";

export type ProviderStatus = { enabled: boolean; configured: boolean };
export type SignInProviders = Record<"entra" | "windows" | "ldap", ProviderStatus>;
export const getSignInProviders = () => api.get<SignInProviders>("/auth/providers", { timeout: 10000 });
export const organizationSignInUrl = (provider: "entra" | "windows") =>
  `${String(api.defaults.baseURL || "").replace(/\/$/, "")}/auth/sso/${provider}/start`;

export type ChangePasswordRequest = {
  current_password: string;
  new_password: string;
};

export type AuthSession = {
  id: string;
  username: string;
  role: "ADMIN" | "OPERATOR" | "OPERATOR2" | "SUPERVISOR";
  token?: string | null;
  permissions?: string[];
};

export type PasswordResetRequestStart = {
  identifier: string;
};

export type PasswordResetConfirmRequest = {
  token: string;
  new_password: string;
};

export const changePassword = (payload: ChangePasswordRequest) =>
  api.post<{ message: string }>("/auth/change-password", payload);

export const loginRequest = (username: string, password: string) =>
  api.post<AuthSession>("/auth/login", { username, password });

export const getCurrentSession = () =>
  api.get<AuthSession>("/auth/me", { timeout: 10000 });

export const logoutRequest = () =>
  api.post<{ message: string }>("/auth/logout");

export type PasswordResetRequestStartResponse = {
  message: string;
  reset_token?: string;
};

export const requestPasswordReset = (payload: PasswordResetRequestStart) =>
  api.post<PasswordResetRequestStartResponse>("/auth/password-reset/request", payload);

export const confirmPasswordReset = (payload: PasswordResetConfirmRequest) =>
  api.post<{ message: string }>("/auth/password-reset/confirm", payload);
