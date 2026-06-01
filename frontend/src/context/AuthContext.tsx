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

    const storedUser = localStorage.getItem("user");
    const storedToken = localStorage.getItem("token");

    if (storedUser) {
      try {
        const parsedUser = JSON.parse(storedUser) as User;
        setUser(parsedUser);
        console.log("[AuthContext] Loaded stored user from localStorage", parsedUser);
        if (isMounted) {
          setLoading(false);
        }
      } catch (error) {
        console.error("[AuthContext] Invalid stored user JSON", error);
        localStorage.removeItem("user");
        localStorage.removeItem("token");
        delete api.defaults.headers.common["Authorization"];
        setUser(null);
      }
    }

    if (storedToken) {
      api.defaults.headers.common["Authorization"] = `Bearer ${storedToken}`;
    }

    try {
      const response = await getCurrentSession();
      if (!isMounted) return;

      const session = response.data as AuthSession;
      const userData = {
        id: session.id,
        username: session.username,
        role: session.role,
        permissions: session.permissions ?? [],
      };

      setUser(userData);
      localStorage.setItem("user", JSON.stringify(userData));

      if ((session as any).token) {
        const token = (session as any).token;
        localStorage.setItem("token", token);
        api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
      }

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

    const loggedUser = {
      id: response.data.id,
      username: response.data.username,
      role: response.data.role,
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