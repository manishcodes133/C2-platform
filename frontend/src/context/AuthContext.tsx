import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { AuthSession, getCurrentSession, loginRequest, logoutRequest } from "../api/auth";
import axios from "axios";

interface User {
  id: string;
  username: string;
  role: "ADMIN" | "OPERATOR";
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

  const storedUser = localStorage.getItem("user");
  const storedToken = localStorage.getItem("token");

  //  If data exists in localStorage
  if (storedUser) {
    setUser(JSON.parse(storedUser));

    //  Attach token to axios 
    if (storedToken) {
      axios.defaults.headers.common["Authorization"] = `Bearer ${storedToken}`;
    }

    setLoading(false);
    return;
  }

  //  Fallback to API session
  const loadSession = async () => {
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

      //  Store user
      localStorage.setItem("user", JSON.stringify(userData));

      //  Store token AND attach it
      if ((session as any).token) {
        const token = (session as any).token;

        localStorage.setItem("token", token);

        axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
      }

    } catch {
      if (isMounted) setUser(null);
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

   
    axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
  }

  localStorage.setItem("user", JSON.stringify(loggedUser));

  setUser(loggedUser);

  return loggedUser;
};


  // const logout = async () => {
  //   try {
  //     await logoutRequest();
  //   } finally {
  //     setUser(null);
  //   }
  // };


  const logout = async () => {
  try {
    await logoutRequest();
  } finally {
    //  REMOVE FROM LOCALSTORAGE
    localStorage.removeItem("user");
    localStorage.removeItem("token");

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