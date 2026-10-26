import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import api from "../api/axios";
import { AuthSession, getCurrentSession, loginRequest, logoutRequest } from "../api/auth";

interface User {
  id: string;
  username: string;
  role: "ADMIN" | "OPERATOR" | "OPERATOR2" | "SUPERVISOR";
  permissions?: string[];
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // useEffect(() => {
  //   let isMounted = true;

  //   const loadSession = async () => {
  //     try {
  //       const response = await getCurrentSession();
  //       if (!isMounted) {
  //         return;
  //       }
  //       const session = response.data as AuthSession;
  //       setUser({
  //         id: session.id,
  //         username: session.username,
  //         role: session.role,
  //         permissions: session.permissions ?? [],
  //       });
  //     } catch {
  //       if (isMounted) {
  //         setUser(null);
  //       }
  //     } finally {
  //       if (isMounted) {
  //         setLoading(false);
  //       }
  //     }
  //   };

  //   loadSession();

  //   return () => {
  //     isMounted = false;
  //   };
  // }, []);

  // const login = async (username: string, password: string): Promise<User> => {
  //   const response = await loginRequest(username, password);

  //   const loggedUser = {
  //     id: response.data.id,
  //     username: response.data.username,
  //     role: response.data.role,
  //     permissions: response.data.permissions ?? [],
  //   } as User;

  //   setUser(loggedUser);

  //   return loggedUser;
  // };

useEffect(() => {
  let isMounted = true;

  const loadSession = async () => {
    console.log("[AuthContext] Validating session...");

    // An SSO callback establishes an HttpOnly session. A saved bearer token
    // from an earlier account must not override that new session.
    if (new URLSearchParams(window.location.search).get("sso") === "complete") {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      delete api.defaults.headers.common["Authorization"];
    }

    const storedUser = localStorage.getItem("user");
    const storedToken = localStorage.getItem("token");

    if (!storedToken) {
      delete api.defaults.headers.common["Authorization"];
      if (isMounted) {
        setUser(null);
        setLoading(false);
      }
      return;
    }

    api.defaults.headers.common["Authorization"] = `Bearer ${storedToken}`;
    if (storedUser) {
      try {
        const parsedUser = JSON.parse(storedUser) as User;
        setUser(parsedUser);
        console.log("[AuthContext] Loaded stored user from localStorage", parsedUser);
      } catch (error) {
        console.error("[AuthContext] Invalid stored user JSON", error);
        localStorage.removeItem("user");
      }
    }

    try {
      const response = await getCurrentSession();
      if (!isMounted) return;

      const session = response.data as AuthSession;
      const normalizedRole = String(session.role ?? "").trim().toUpperCase();
      const userData = {
        id: session.id,
        username: session.username,
        role: normalizedRole as User["role"],
        permissions: session.permissions ?? [],
      };

      setUser(userData);
      localStorage.setItem("user", JSON.stringify(userData));

      console.log("[AuthContext] Session validated", userData);
    } catch (error) {
      console.error("[AuthContext] Session validation failed:", error);
      if (isMounted) {
        setUser(null);
      }
      localStorage.removeItem("user");
      localStorage.removeItem("token");
      delete api.defaults.headers.common["Authorization"];
    } finally {
      if (isMounted) setLoading(false);
    }
  };

  loadSession();

  return () => {
    isMounted = false;
  };
}, []);


  const login = async (username: string, password: string): Promise<User> => {
    const response = await loginRequest(username, password);

    const normalizedRole = String(response.data.role ?? "").trim().toUpperCase();
    const loggedUser = {
      id: response.data.id,
      username: response.data.username,
      role: normalizedRole as User["role"],
      permissions: response.data.permissions ?? [],
    } as User;

    const token = response.data.token;

    if (token) {
      localStorage.setItem("token", token);
      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    }

    localStorage.setItem("user", JSON.stringify(loggedUser));
    setUser(loggedUser);

    return loggedUser;
  };

  const logout = async () => {
    try {
      await logoutRequest();
    } finally {
      localStorage.removeItem("user");
      localStorage.removeItem("token");
      delete api.defaults.headers.common["Authorization"];
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
};
