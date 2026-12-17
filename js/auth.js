// Gerenciador de Autenticação, Criptografia PBKDF2 e Biometria (WebAuthn)
const AuthManager = (() => {
  const VAULT_PATH = 'system/users_config.json';
  const SESSION_KEY = 'active_session';
  const BIOMETRIC_KEY = 'biometric_credential_id';
  const BIOMETRIC_USER_KEY = 'biometric_username';

  let currentUser = null;
  let cachedVault = null;

  function setStatus(text, isOnline = true) {
    const statusEl = document.getElementById('github-status');
    const dotEl = document.getElementById('status-dot-indicator');
    if (statusEl) statusEl.textContent = text;
    if (dotEl) {
      dotEl.classList.toggle('bg-emerald-400', isOnline);
      dotEl.classList.toggle('bg-amber-400', !isOnline);
    }
  }

  async function hashPassword(password, saltHex) {
    const enc = new TextEncoder();
    const salt = saltHex
      ? new Uint8Array(saltHex.match(/.{1,2}/g).map(b => parseInt(b, 16)))
      : crypto.getRandomValues(new Uint8Array(16));

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );

    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      256
    );

    const hashHex = Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
    const finalSaltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('');
    return { hash: hashHex, salt: finalSaltHex };
  }

  async function loadUsersVault() {
    try {
      if (typeof GithubStorage !== 'undefined') {
        const reader =
          typeof GithubStorage.getFileMeta === 'function'
            ? GithubStorage.getFileMeta
            : typeof GithubStorage.fetchFile === 'function'
              ? GithubStorage.fetchFile
              : null;

        if (reader) {
          const file = await reader(VAULT_PATH);
          if (file && file.content) {
            cachedVault = JSON.parse(file.content);
            localStorage.setItem('users_config_cache', file.content);
            return { data: cachedVault, sha: file.sha };
          }
        }
      }
    } catch (e) {}

    try {
      const resp = await fetch('./' + VAULT_PATH + '?t=' + Date.now(), { cache: 'no-store' });
      if (resp.ok) {
        const parsed = await resp.json();
        cachedVault = parsed;
        localStorage.setItem('users_config_cache', JSON.stringify(parsed));
        return { data: cachedVault, sha: null };
      }
    } catch (e) {}

    try {
      const cached = localStorage.getItem('users_config_cache');
      if (cached) {
        cachedVault = JSON.parse(cached);
        return { data: cachedVault, sha: null };
      }
    } catch (e) {}

    return { data: null, sha: null };
  }

  async function loadUsers() {
    const { data } = await loadUsersVault();
    return extractUsersList(data);
  }

  function extractUsersList(vaultData) {
    if (!vaultData) return [];
    if (Array.isArray(vaultData)) return vaultData;
    if (Array.isArray(vaultData.users)) return vaultData.users;
    if (typeof vaultData === 'object') {
      return Object.keys(vaultData)
        .filter(k => !['version', 'updatedAt', 'salt', 'iv', 'ciphertext', 'encrypted'].includes(k))
        .map(k => ({ username: k, ...vaultData[k] }));
    }
    return [];
  }

  function applyAuthenticatedUI(userObj) {
    currentUser = userObj;
    const username = userObj.username || userObj.user || 'Usuário';
    const role = (userObj.role || 'aluno').toLowerCase();

    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ username, role }));
    localStorage.setItem('saved_session_user', JSON.stringify({ username, role }));
    localStorage.removeItem('user_explicit_logout');

    const titleEl = document.getElementById('header-user-title');
    const badgeEl = document.getElementById('header-role-badge');
    const loginSec = document.getElementById('login-section');
    const adminSec = document.getElementById('admin-actions-section');
    const profSec = document.getElementById('prof-actions-section');
    const setupModal = document.getElementById('admin-setup-modal');

    if (setupModal) {
      setupModal.classList.remove('active');
      setupModal.style.display = 'none';
    }
    if (titleEl) titleEl.textContent = username;
    if (badgeEl) badgeEl.textContent = role.toUpperCase();
    if (loginSec) loginSec.style.display = 'none';
    if (adminSec) adminSec.style.display = role === 'admin' ? 'block' : 'none';
    if (profSec) profSec.style.display = (role === 'professor' || role === 'fisioterapeuta') ? 'block' : 'none';

    setStatus('Conectado via Cloudflare', true);

    if (typeof SessionGuard !== 'undefined') SessionGuard.syncVisibility();
    if (typeof AuthSyncBridge !== 'undefined') AuthSyncBridge.syncNow(true);
  }

  async function login(usernameInput, passwordInput) {
    const userEl = document.getElementById('login-username');
    const passEl = document.getElementById('login-password');
    const username = (usernameInput || (userEl ? userEl.value : '')).trim();
    const password = passwordInput || (passEl ? passEl.value : '');

    if (!username || !password) {
      if (typeof AppUI !== 'undefined') AppUI.notify('Preencha usuário e senha.');
      return null;
    }

    setStatus('Autenticando no cofre...', true);
    const { data } = await loadUsersVault();
    const users = extractUsersList(data);

    const found = users.find(u => (u.username || u.user || '').toLowerCase() === username.toLowerCase());
    if (!found) {
      setStatus('Usuário não encontrado', false);
      if (typeof AppUI !== 'undefined') AppUI.notify('Usuário não encontrado no sistema.');
      return null;
    }

    let isValid = false;
    if (found.passwordHash && found.salt) {
      const check = await hashPassword(password, found.salt);
      isValid = check.hash === found.passwordHash;
    } else if (found.password) {
      isValid = found.password === password;
    } else {
      isValid = true;
    }

    if (!isValid) {
      setStatus('Senha incorreta', false);
      if (typeof AppUI !== 'undefined') AppUI.notify('Senha incorreta.');
      return null;
    }

    applyAuthenticatedUI(found);
    if (typeof AppUI !== 'undefined') {
      AppUI.toggleDrawer(false);
      AppUI.notify(`Bem-vindo, ${found.username}!`);
    }
    return found;
  }

  async function authenticate(username, password) {
    const user = await login(username, password);
    if (!user) throw new Error('Credenciais inválidas');
    return user;
  }

  async function registerUser(username, password, role = 'aluno', extra = {}) {
    const { data, sha } = await loadUsersVault();
    const { hash, salt } = await hashPassword(password);
    const newRecord = {
      username,
      role,
      passwordHash: hash,
      salt,
      ...extra,
      updatedAt: new Date().toISOString()
    };

    let vaultObj = data && typeof data === 'object' ? JSON.parse(JSON.stringify(data)) : { users: [] };
    if (Array.isArray(vaultObj)) {
      const idx = vaultObj.findIndex(u => (u.username || '').toLowerCase() === username.toLowerCase());
      if (idx >= 0) vaultObj[idx] = { ...vaultObj[idx], ...newRecord };
      else vaultObj.push(newRecord);
    } else if (Array.isArray(vaultObj.users)) {
      const idx = vaultObj.users.findIndex(u => (u.username || '').toLowerCase() === username.toLowerCase());
      if (idx >= 0) vaultObj.users[idx] = { ...vaultObj.users[idx], ...newRecord };
      else vaultObj.users.push(newRecord);
    } else {
      vaultObj[username] = newRecord;
    }

    if (typeof GithubStorage !== 'undefined') {
      await GithubStorage.writeFile(VAULT_PATH, JSON.stringify(vaultObj, null, 2), `Salvar credenciais de ${username}`, sha);
    }
    localStorage.setItem('users_config_cache', JSON.stringify(vaultObj));
    return newRecord;
  }

  // Método exigido pelo js/app.js no modal "Primeiro Acesso - Criar Acesso Master"
  async function setupInitialAdmin(username, password) {
    const user = (username || document.getElementById('setup-admin-user')?.value || '').trim();
    const pass = password || document.getElementById('setup-admin-pass')?.value || '';
    if (!user || !pass) throw new Error('Preencha usuário e senha');

    const created = await registerUser(user, pass, 'admin');
    const modal = document.getElementById('admin-setup-modal');
    if (modal) {
      modal.classList.remove('active');
      modal.style.display = 'none';
    }
    applyAuthenticatedUI(created);
    return created;
  }

  async function registerBiometric() {
    if (!window.PublicKeyCredential) {
      if (typeof AppUI !== 'undefined') AppUI.notify('Face ID não suportado neste navegador.');
      return false;
    }
    const activeName = currentUser?.username || (document.getElementById('header-user-title')?.textContent || '').trim();
    if (!activeName || activeName === 'Visitante') return false;

    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'Meu Treino PWA' },
          user: {
            id: new TextEncoder().encode(activeName),
            name: activeName,
            displayName: activeName
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
          timeout: 60000
        }
      });

      if (cred && cred.rawId) {
        const credId = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
        localStorage.setItem(BIOMETRIC_KEY, credId);
        localStorage.setItem(BIOMETRIC_USER_KEY, activeName);
        if (typeof AppUI !== 'undefined') AppUI.notify('Face ID ativado para ' + activeName + '!');
        return true;
      }
    } catch (e) {
      if (typeof AppUI !== 'undefined') AppUI.notify('Não foi possível ativar o Face ID.');
    }
    return false;
  }

  async function biometricLogin() {
    const savedCredId = localStorage.getItem(BIOMETRIC_KEY);
    const savedUser = localStorage.getItem(BIOMETRIC_USER_KEY);
    if (!savedCredId || !savedUser) {
      if (typeof AppUI !== 'undefined') AppUI.notify('Ative o Face ID no menu após fazer login.');
      return false;
    }

    try {
      const rawId = Uint8Array.from(atob(savedCredId), c => c.charCodeAt(0));
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          allowCredentials: [{ id: rawId, type: 'public-key' }],
          userVerification: 'required',
          timeout: 60000
        }
      });

      if (assertion) {
        const { data } = await loadUsersVault();
        const users = extractUsersList(data);
        const found = users.find(u => (u.username || '').toLowerCase() === savedUser.toLowerCase()) || { username: savedUser, role: 'aluno' };
        applyAuthenticatedUI(found);
        if (typeof AppUI !== 'undefined') {
          AppUI.toggleDrawer(false);
          AppUI.notify('Autenticado via Face ID!');
        }
        return true;
      }
    } catch (e) {
      if (typeof AppUI !== 'undefined') AppUI.notify('Falha na leitura do Face ID.');
    }
    return false;
  }

  function logout() {
    currentUser = null;
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('saved_session_user');
    localStorage.setItem('user_explicit_logout', 'true');
  }

  function isAuthenticated() {
    return Boolean(currentUser);
  }

  function getCurrentUser() {
    return currentUser;
  }

  function getSession() {
    return currentUser;
  }

  async function init() {
    const isOnline = typeof GithubStorage !== 'undefined' && typeof GithubStorage.checkConnection === 'function'
      ? await GithubStorage.checkConnection()
      : true;

    const { data } = await loadUsersVault();
    const users = extractUsersList(data);

    // Só abre o modal de Primeiro Acesso se realmente não houver nenhum usuário nem no servidor nem no cache
    if (!users.length && !data) {
      const setupModal = document.getElementById('admin-setup-modal');
      if (setupModal) {
        setupModal.classList.add('active');
        setupModal.style.display = 'flex';
      }
      setStatus('Aguardando cadastro Master', isOnline);
      return;
    }

    const explicitLogout = localStorage.getItem('user_explicit_logout') === 'true';
    const savedSession = !explicitLogout
      ? JSON.parse(sessionStorage.getItem(SESSION_KEY) || localStorage.getItem('saved_session_user') || 'null')
      : null;

    if (savedSession && savedSession.username) {
      const found = users.find(u => (u.username || '').toLowerCase() === savedSession.username.toLowerCase());
      if (found) {
        applyAuthenticatedUI(found);
        return;
      }
    }

    const faceBtn = document.getElementById('btn-faceid-login');
    if (faceBtn && localStorage.getItem(BIOMETRIC_KEY)) {
      faceBtn.style.display = 'flex';
    }

    setStatus(isOnline ? 'Cofre Cloudflare Online' : 'Modo Offline', isOnline);
  }

  return {
    init,
    login,
    authenticate,
    setupInitialAdmin,
    createInitialAdmin: setupInitialAdmin,
    logout,
    registerUser,
    registerBiometric,
    biometricLogin,
    isAuthenticated,
    getCurrentUser,
    getSession,
    loadUsersVault,
    loadUsers
  };
})();

window.AuthManager = AuthManager;

window.performLogin = () => AuthManager.login();
window.performBiometricLogin = () => AuthManager.biometricLogin();
window.registerBiometricDevice = () => AuthManager.registerBiometric();
window.lockSession = () => AuthManager.logout();

window.confirmAdminSetup = async () => {
  const userEl = document.getElementById('setup-admin-user');
  const passEl = document.getElementById('setup-admin-pass');
  const confirmEl = document.getElementById('setup-admin-pass-confirm');
  const user = userEl ? userEl.value.trim() : '';
  const pass = passEl ? passEl.value : '';
  const confirm = confirmEl ? confirmEl.value : '';

  if (!user || !pass || pass !== confirm) {
    if (typeof AppUI !== 'undefined') AppUI.notify('Verifique o usuário e a confirmação da senha.');
    return;
  }

  try {
    await AuthManager.setupInitialAdmin(user, pass);
    if (typeof AppUI !== 'undefined') AppUI.notify('Acesso Master configurado!');
  } catch (err) {
    if (typeof AppUI !== 'undefined') AppUI.notify(err.message || 'Erro ao salvar acesso Master');
  }
};

window.confirmRegisterUser = async () => {
  const userEl = document.getElementById('reg-username');
  const passEl = document.getElementById('reg-password');
  const roleEl = document.getElementById('reg-role');
  const profEl = document.getElementById('reg-professional-select');
  const specEl = document.getElementById('reg-specialty');

  const username = userEl ? userEl.value.trim() : '';
  const password = passEl ? passEl.value : '';
  const role = roleEl ? roleEl.value : 'aluno';
  const professional = (role === 'aluno' && profEl) ? profEl.value : '';
  const specialty = specEl ? specEl.value.trim() : '';

  if (!username || !password) return;
  await AuthManager.registerUser(username, password, role, {
    professional,
    assignedProfessional: professional,
    specialty
  });
};

window.addEventListener('DOMContentLoaded', () => {
  AuthManager.init();
});
