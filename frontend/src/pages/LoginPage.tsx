import "./LoginPage.css";
import React, { useState } from 'react';
import { FaEye, FaEyeSlash } from 'react-icons/fa';
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { confirmPasswordReset, requestPasswordReset } from "../api/auth";
import OrganizationSignIn, { type SignInMethod } from "../components/users/OrganizationSignIn";
import { CopyrightFooter } from "../components/legal/SoftwareLegal";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const { theme } = useTheme();

  const [username, setUsername] = useState("");
  const [signInMethod, setSignInMethod] = useState<SignInMethod>('local');
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showResetForm, setShowResetForm] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");
  const [resetStep, setResetStep] = useState<"request" | "confirm">("request");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetInfo, setResetInfo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setLoginError(null);

    try {
      const user = await login(username, password);
      // if (user.role === "ADMIN") navigate("/admin/assets");
      //   else if (user.role === "OPERATOR") navigate("/operator/df-intelligence");
      //   else if (user.role === "OPERATOR2") navigate("/operator/df-intelligence");

      if (user.role === "ADMIN") {
        navigate("/admin/assets");
      } else if (user.role === "OPERATOR") {
        navigate("/operator/map");
      } else if (user.role === "OPERATOR2") {
        navigate("/operator/df-intelligence"); // 👈 change if needed
      } else if (user.role === "SUPERVISOR") {
        navigate("/operator/df-intelligence");
      } else {
        navigate("/login"); // fallback safety
      }
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const detail = error.response?.data?.detail;
        if (typeof detail === "string" && detail.trim()) {
          setLoginError(detail);
          return;
        }

        if (status === 400) {
          setLoginError(detail || "Invalid request payload.");
          return;
        }
        if (status === 401) {
          setLoginError(detail || "Invalid username or password.");
          return;
        }
        if (status === 403) {
          setLoginError(detail || "Your account is inactive.");
          return;
        }
        if (status === 429) {
          setLoginError(detail || "Too many failed login attempts. Please wait before retrying.");
          return;
        }
        if (status === 500) {
          setLoginError("Internal server error. Please try again later.");
          return;
        }
        if (status === 503) {
          setLoginError("Service temporarily unavailable. Please try again later.");
          return;
        }
        if (!error.response) {
          setLoginError("Unable to reach the server.");
          return;
        }
      }

      setLoginError("Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setResetError(null);
    setResetInfo(null);

    try {
      if (resetStep === "request") {
        const response = await requestPasswordReset({ identifier: resetIdentifier.trim() });
        const issuedToken = response.data?.reset_token?.trim() || "";
        if (issuedToken) {
          setResetToken(issuedToken);
          setResetInfo("Reset token issued (development mode). Continue to set a new password.");
        } else {
          setResetInfo("If the account exists, a reset token has been issued. Please use the token from your configured delivery channel.");
        }
        setResetStep("confirm");
        return;
      }

      if (resetNewPassword !== resetConfirmPassword) {
        setResetError("Passwords do not match.");
        return;
      }

      await confirmPasswordReset({
        token: resetToken.trim(),
        new_password: resetNewPassword,
      });
      setResetInfo("Password reset successful. Please login with your new password.");
      setShowResetForm(false);
      setResetStep("request");
      setResetIdentifier("");
      setResetToken("");
      setResetNewPassword("");
      setResetConfirmPassword("");
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setResetError(error.response?.data?.detail || "Password reset failed");
        return;
      }
      setResetError("Password reset failed");
    }
  };

  const isDark = theme.mode === 'dark';
  const cardBackground = isDark ? '#1E1E2F' : '#FFF';
  const inputBackground = isDark ? '#2C2C3E' : '#F7F9FF';
  const primaryColor = isDark ? '#4E8CFF' : '#007BFF';
  const accentColor = isDark ? '#FF6B6B' : '#FF4D4D';
  const passwordIconColor = isDark ? '#CBD5E1' : '#475569';

  return (
    <div className="login-screen" style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: isDark ? '#0F0F1A' : '#E0F7FF', fontFamily: 'Poppins, sans-serif', padding: '12px' }}>
      <div className="login-card" style={{ width: '100%', maxWidth: '450px', padding: "20px 26px", borderRadius: '18px', background: cardBackground, boxShadow: isDark ? '0 20px 50px rgba(0,0,0,0.7)' : '0 20px 50px rgba(0,0,0,0.15)', display: 'flex', flexDirection: 'column', gap: '10px', borderTop: `6px solid ${primaryColor}`, transition: 'all 0.3s' }}>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            marginBottom: 0,
          }}
        >
          <img
            src="/logo(i).png"
            alt="Logo"
            style={{
              width: 130,
              height: "auto",
              objectFit: "contain",
              marginBottom: 6,
            }}
          />

          <div
            style={{
              fontSize: 14,
              fontWeight: 500,
              color: theme.colors.textSecondary,
              letterSpacing: ".3px",
            }}
          >
            Secure Sign In
          </div>
        </div>
        <OrganizationSignIn method={signInMethod} onMethodChange={method => {
          setSignInMethod(method); setPassword(''); setShowPassword(false);
          setLoginError(null); setShowResetForm(false);
          setResetToken(''); setResetNewPassword(''); setResetConfirmPassword('');
          setResetStep('request'); setResetError(null); setResetInfo(null);
        }} />
        {signInMethod === 'local' && <>
          {!showResetForm && <form id="local-sign-in" onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <input
              placeholder='Username'
              value={username}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setUsername(e.target.value)}
              style={{ padding: '10px 14px', border: '2px solid transparent', borderRadius: '12px', background: inputBackground, color: isDark ? '#fff' : '#000', fontSize: '15px', outline: 'none', transition: 'border 0.3s' }}
              onFocus={(e) => e.currentTarget.style.border = `2px solid ${primaryColor}`}
              onBlur={(e) => e.currentTarget.style.border = '2px solid transparent'}
            />

            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder='Password'
                value={password}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
                style={{ width: '100%', padding: '10px 44px 10px 14px', border: '2px solid transparent', borderRadius: '12px', background: inputBackground, color: isDark ? '#fff' : '#000', fontSize: '15px', outline: 'none', transition: 'border 0.3s' }}
                onFocus={(e) => e.currentTarget.style.border = `2px solid ${primaryColor}`}
                onBlur={(e) => e.currentTarget.style.border = '2px solid transparent'}
              />
              <span onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', color: passwordIconColor }}>
                {showPassword ? <FaEye /> : < FaEyeSlash />}
              </span>
            </div>

            <button type='submit' style={{ padding: '10px 14px', background: primaryColor, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 600, fontSize: '16px', cursor: 'pointer', transition: '0.3s' }} onMouseOver={(e) => (e.currentTarget.style.opacity = '0.85')} onMouseOut={(e) => (e.currentTarget.style.opacity = '1')}>Login</button>
            {loginError && (
              <div style={{ color: accentColor, fontSize: '13px' }}>
                {loginError}
              </div>
            )}
          </form>}

          {showResetForm && (
            <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {resetStep === 'request' ? (
                <>
                  <input
                    placeholder='Username or email'
                    value={resetIdentifier}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setResetIdentifier(e.target.value)}
                    style={{ padding: '10px 14px', border: '2px solid transparent', borderRadius: '12px', background: inputBackground, color: isDark ? '#fff' : '#000', fontSize: '15px', outline: 'none' }}
                  />
                  <button type='submit' style={{ padding: '12px', background: primaryColor, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 600, cursor: 'pointer' }}>
                    Request Reset Token
                  </button>
                </>
              ) : (
                <>
                  <input
                    placeholder='Reset token'
                    value={resetToken}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setResetToken(e.target.value)}
                    style={{ padding: '10px 14px', border: '2px solid transparent', borderRadius: '12px', background: inputBackground, color: isDark ? '#fff' : '#000', fontSize: '15px', outline: 'none' }}
                  />
                  <input
                    type='password'
                    placeholder='New password'
                    value={resetNewPassword}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setResetNewPassword(e.target.value)}
                    style={{ padding: '10px 14px', border: '2px solid transparent', borderRadius: '12px', background: inputBackground, color: isDark ? '#fff' : '#000', fontSize: '15px', outline: 'none' }}
                  />
                  <input
                    type='password'
                    placeholder='Confirm new password'
                    value={resetConfirmPassword}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setResetConfirmPassword(e.target.value)}
                    style={{ padding: '10px 14px', border: '2px solid transparent', borderRadius: '12px', background: inputBackground, color: isDark ? '#fff' : '#000', fontSize: '15px', outline: 'none' }}
                  />
                  <button type='submit' style={{ padding: '12px', background: primaryColor, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 600, cursor: 'pointer' }}>
                    Confirm Password Reset
                  </button>
                </>
              )}
              {resetInfo && (
                <div style={{ color: theme.colors.textSecondary, fontSize: '13px' }}>
                  {resetInfo}
                </div>
              )}
              {resetError && (
                <div style={{ color: accentColor, fontSize: '13px' }}>
                  {resetError}
                </div>
              )}
            </form>
          )}

          <div style={{ textAlign: 'center', marginTop: '10px', color: theme.colors.textSecondary }}>
            <span>
              Forgot your password?{' '}
              <a href='#' onClick={(e) => { e.preventDefault(); setShowResetForm((current) => !current); }} style={{ color: accentColor, fontWeight: 600 }}>
                {showResetForm ? 'Hide Reset' : 'Reset'}
              </a>
            </span>
          </div>
        </>}
        <CopyrightFooter />
      </div>
    </div>
  );
}
