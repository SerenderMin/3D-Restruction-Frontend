/**
 * auth.js — token 读写 + Authorization 头
 * 仅当 config.prefs.useAuth 为 true 时启用；token 存 sessionStorage。
 */
import { prefs } from './config.js';

const TOKEN_KEY = 'recon.token';

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

const USER_KEY = 'recon.user';

export function getUsername() {
  return sessionStorage.getItem(USER_KEY) || '';
}

export function setUsername(username) {
  if (username) sessionStorage.setItem(USER_KEY, username);
  else sessionStorage.removeItem(USER_KEY);
}

export function clearUsername() {
  sessionStorage.removeItem(USER_KEY);
}

/** 返回需要附加的请求头（含鉴权） */
export function authHeaders() {
  if (!prefs.useAuth) return {};
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
