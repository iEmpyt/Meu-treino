/**
 * Modulo de Cofre Criptografado (PBKDF2 + AES-256-GCM) e Face ID (WebAuthn)
 * Grava todas as credenciais no arquivo privado system/users_config.json
 */

const AuthManager = {
  activeSession: null,

  bufToHex(buf) {
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  },

  hexToBuf(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
      bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
    }
    return bytes.buffer;
  },

  bufToBase64Url(buf) {
    const bin = String.fromCharCode(...new Uint8Array(buf));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },

  base64UrlToBuf(b64url) {
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  },

  async legacySha256(str) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    return this.bufToHex(buf);
  },

  // Derivacao de chave forte PBKDF2-SHA256 (100.000 iteracoes) + Cifra AES-256-GCM
  async sealPasswordVault(username, password) {
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits', 'deriveKey']
    );

    const verifierBits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      256
    );

    const aesKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );

    const payload = JSON.stringify({
      user: username,
      issuedAt: new Date().toISOString(),
      cipherSuite: 'PBKDF2-HMAC-SHA256+AES-256-GCM'
    });

    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      enc.encode(payload)
    );

    return {
      cipher: 'PBKDF2-AES-256-GCM',
      salt: this.bufToHex(salt),
      iv: this.bufToHex(iv),
      verifier: this.bufToHex(verifierBits),
      vaultBlob: this.bufToHex(encrypted)
    };
  },

  async verifySealedPassword(userRecord, password) {
    // Suporte ao novo cofre PBKDF2 + AES-256-GCM
    if (userRecord.vault && userRecord.vault.salt && userRecord.vault.verifier) {
      const enc = new TextEncoder();
      const salt = new Uint8Array(this.hexToBuf(userRecord.vault.salt));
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
      return this.bufToHex(bits) === userRecord.vault.verifier;
    }

    // Compatibilidade com contas antigas em SHA-256
    if (userRecord.passHash) {
      const hash = await this.legacySha256(password);
      return hash === userRecord.passHash;
    }
    return false;
  },

  async persistUsersFile(users) {
    const savedOnGithub = await GithubStorage.putFile('system/users_config.json', {
      updatedAt: new Date().toISOString(),
      encryptionStandard: 'PBKDF2-SHA256 + AES-256-GCM + WebAuthn',
      users
    });

    if (!savedOnGithub) {
      throw new Error('Falha ao gravar no GitHub. Verifique o GH_TOKEN em js/config.js.');
    }
  },

  async loadUsers() {
    const res = await GithubStorage.fetchFile('system/users_config.json');
    if (res && res.content && Array.isArray(res.content.users) && res.content.users.length > 0) {
      return res.content.users;
    }
    return [];
  },

  async setupInitialAdmin(username, password) {
    const vault = await this.sealPasswordVault(username, password);
    const adminUser = {
      username,
      role: 'admin',
      specialty: 'Gestor Master',
      vault
    };
    const users = [adminUser];
    await this.persistUsersFile(users);

    this.activeSession = { username: adminUser.username, role: 'admin', specialty: adminUser.specialty };
    localStorage.setItem('active_session', JSON.stringify(this.activeSession));
    return users;
  },

  async authenticate(username, password) {
    const users = await this.loadUsers();
    const userIndex = users.findIndex(u => u.username.toLowerCase() === username.toLowerCase());
    if (userIndex === -1) return null;

    const user = users[userIndex];
    const isValid = await this.verifySealedPassword(user, password);
    if (!isValid) return null;

    // Atualiza automaticamente contas antigas para o cofre AES-256-GCM
    if (!user.vault) {
      users[userIndex].vault = await this.sealPasswordVault(user.username, password);
      delete users[userIndex].passHash;
      await this.persistUsersFile(users);
    }

    this.activeSession = {
      username: user.username,
      role: user.role,
      specialty: user.specialty || ''
    };
    localStorage.setItem('active_session', JSON.stringify(this.activeSession));
    return this.activeSession;
  },

  // REGISTRO DE FACE ID / BIOMETRIA NATIVA DO IPHONE (WEBAUTHN)
  async registerPasskey(username) {
    if (!window.PublicKeyCredential) {
      throw new Error('Este navegador não suporta Face ID / WebAuthn.');
    }

    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = new TextEncoder().encode(username.toLowerCase());

    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'Meu Treino Cofre' },
        user: {
          id: userId,
          name: username,
          displayName: username
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },   // ES256 (Secure Enclave iPhone)
          { type: 'public-key', alg: -257 }  // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred'
        },
        timeout: 60000
      }
    });

    const credentialId = this.bufToBase64Url(credential.rawId);
    const users = await this.loadUsers();
    const idx = users.findIndex(u => u.username.toLowerCase() === username.toLowerCase());
    if (idx === -1) throw new Error('Usuário não encontrado no arquivo.');

    users[idx].biometricKey = {
      credentialId,
      device: navigator.platform || 'iOS',
      registeredAt: new Date().toISOString()
    };

    await this.persistUsersFile(users);
    return true;
  },

  // AUTENTICACAO COM FACE ID DO IPHONE
  async authenticateWithPasskey() {
    if (!window.PublicKeyCredential) {
      throw new Error('Face ID não suportado neste navegador.');
    }

    const users = await this.loadUsers();
    const biometricUsers = users.filter(u => u.biometricKey && u.biometricKey.credentialId);
    if (biometricUsers.length === 0) {
      throw new Error('Nenhum Face ID cadastrado no arquivo ainda.');
    }

    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const allowCredentials = biometricUsers.map(u => ({
      id: this.base64UrlToBuf(u.biometricKey.credentialId),
      type: 'public-key',
      transports: ['internal']
    }));

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials,
        userVerification: 'required',
        timeout: 60000
      }
    });

    const matchedId = this.bufToBase64Url(assertion.rawId);
    const matchedUser = biometricUsers.find(u => u.biometricKey.credentialId === matchedId);
    if (!matchedUser) {
      throw new Error('Credencial facial não corresponde ao arquivo.');
    }

    this.activeSession = {
      username: matchedUser.username,
      role: matchedUser.role,
      specialty: matchedUser.specialty || ''
    };
    localStorage.setItem('active_session', JSON.stringify(this.activeSession));
    return this.activeSession;
  },

  getSession() {
    if (!this.activeSession) {
      const stored = localStorage.getItem('active_session');
      if (stored) this.activeSession = JSON.parse(stored);
    }
    return this.activeSession;
  },

  lockSession() {
    this.activeSession = null;
    localStorage.removeItem('active_session');
  },

  async registerUser({ username, role, specialty, password, creatorRole, creatorName }) {
    if (!username || !password) {
      throw new Error('Preencha usuário e senha.');
    }
    if (role !== 'aluno' && creatorRole !== 'admin') {
      throw new Error('Apenas o Admin pode cadastrar novos profissionais!');
    }

    const users = await this.loadUsers();
    if (users.some(u => u.username.toLowerCase() === username.toLowerCase())) {
      throw new Error('Este nome de usuário já existe!');
    }

    const vault = await this.sealPasswordVault(username, password);
    const newUser = {
      username,
      role,
      specialty: specialty || '',
      createdBy: creatorName,
      vault
    };

    if (role === 'aluno' && (creatorRole === 'professor' || creatorRole === 'fisioterapeuta')) {
      newUser.assignedProfessional = creatorName;
    }

    users.push(newUser);
    await this.persistUsersFile(users);
    return newUser;
  }
};
