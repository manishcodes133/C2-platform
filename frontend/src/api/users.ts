import api from "./axios";
import type { SignInProviders } from "./auth";

export type UserRecord = {
    sso_methods?: ("entra" | "windows")[];
	auth_provider?: "local" | "ldap";
	directory_dn?: string | null;
	auth_managed_by?: "users" | "deployment";
	id: string;
	username: string;
	email: string;
	is_active: boolean;
	role_id?: number | null;
	created_at?: string | null;
	is_mobile_user?: boolean | null;
	imei_number?: string | null;
};

export type CreateUserRequest = {
	username: string;
	email: string;
	password?: string;
	auth_provider?: "local" | "ldap";
	directory_dn?: string | null;
	role_id?: number;
	is_mobile_user?: boolean;
	imei_number?: string | null;
};

export type UpdateUserRequest = {
	auth_provider?: "local" | "ldap";
	directory_dn?: string | null;
	new_local_password?: string;
	username: string;
	email: string;
	role_id?: number | null;
	is_active?: boolean;
	is_mobile_user?: boolean;
	imei_number?: string | null;
};

export const getUsers = () => api.get<UserRecord[]>("/users");
export const createUser = (data: CreateUserRequest) => api.post<UserRecord>("/users", data);
export const updateUser = (userId: string, data: UpdateUserRequest) => api.put<UserRecord>(`/users/${userId}`, data);
export const deleteUser = (userId: string) => api.delete(`/users/${userId}`);

export type DirectoryStatus = { enabled: boolean; configured: boolean; transport: string;
  providers?: SignInProviders; linked_accounts?: { entra: number; windows: number } };
export const getDirectoryStatus = () => api.get<DirectoryStatus>("/users/directory-status");
