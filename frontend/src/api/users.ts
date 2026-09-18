import api from "./axios";

export type UserRecord = {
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
	password: string;
	role_id?: number;
	is_mobile_user?: boolean;
	imei_number?: string | null;
};

export type UpdateUserRequest = {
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
