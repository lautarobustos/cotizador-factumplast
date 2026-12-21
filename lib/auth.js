// Acceso al administrador con una contraseña (variable ADMIN_PASSWORD en el servidor).
// Sin ADMIN_PASSWORD el administrador queda apagado.
const crypto = require('crypto');

const COOKIE = 'fp_admin';
const intentos = new Map(); // ip -> { n, desde }

const firma = () => crypto.createHmac('sha256', process.env.ADMIN_PASSWORD).update('fp-admin-v1').digest('hex');
const activo = () => Boolean(process.env.ADMIN_PASSWORD);

function leerCookie(req) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]+)`));
  return m ? m[1] : '';
}

function logueado(req) {
  if (!activo()) return false;
  const a = Buffer.from(leerCookie(req)), b = Buffer.from(firma());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function bloqueado(ip) {
  const r = intentos.get(ip);
  if (!r) return false;
  if (Date.now() - r.desde > 15 * 60 * 1000) { intentos.delete(ip); return false; }
  return r.n >= 10;
}

function login(req, res) {
  const ip = req.ip;
  if (!activo()) return res.status(503).json({ error: 'Falta configurar ADMIN_PASSWORD en el servidor' });
  if (bloqueado(ip)) return res.status(429).json({ error: 'Demasiados intentos. Probá en 15 minutos.' });
  const clave = String(req.body?.password || '');
  const a = crypto.createHash('sha256').update(clave).digest();
  const b = crypto.createHash('sha256').update(process.env.ADMIN_PASSWORD).digest();
  if (!crypto.timingSafeEqual(a, b)) {
    const r = intentos.get(ip) || { n: 0, desde: Date.now() };
    r.n++; intentos.set(ip, r);
    return res.status(401).json({ error: 'Contraseña incorrecta' });
  }
  intentos.delete(ip);
  const seguro = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${firma()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${seguro}`);
  res.json({ ok: true });
}

function logout(req, res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ ok: true });
}

function requerir(req, res, next) {
  if (logueado(req)) return next();
  res.status(401).json({ error: 'Sesión vencida, volvé a entrar' });
}

module.exports = { login, logout, logueado, requerir, activo };
