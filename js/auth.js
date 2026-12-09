/**
 * Modulo de Autenticacao, Criptografia SHA-256 e Controle de Papeis (RBAC)
 */

const AuthManager = {
  activeSession: null,

  async sha256(str) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  },

  async loadUsers() {
    const res = await GithubStorage.fetchFile('system/users_config.json');
    if (res && res.content && Array.isArray(res.content.users) && res.content.users.length > 0) {
      return res.content.users;
    }
    return [];
  },

  async setupInitialAdmin(username, password) {
    const passHash = await this.sha256(password);
    const adminUser = {
      username,
      role: 'admin',
      specialty: 'Gestor Master',
      passHash
    };
    const users = [adminUser];
    await GithubStorage.putFile('system/users_config.json', { users });

    this.activeSession = { username: adminUser.username, role: 'admin', specialty: adminUser.specialty };
    localStorage.setItem('active_session', JSON.stringify(this.activeSession));
    return users;
  },

  async authenticate(username, password) {
    const users = await this.loadUsers();
    const hash = await this.sha256(password);
    const user = users.find(
      u => u.username.toLowerCase() === username.toLowerCase() && u.passHash === hash
    );
    if (user) {
      this.activeSession = {
        username: user.username,
        role: user.role,
        specialty: user.specialty || ''
      };
      localStorage.setItem('active_session', JSON.stringify(this.activeSession));
      return this.activeSession;
    }
    return null;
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

    const passHash = await this.sha256(password);
    const newUser = {
      username,
      role,
      specialty: specialty || '',
      createdBy: creatorName,
      passHash
    };

    if (role === 'aluno' && (creatorRole === 'professor' || creatorRole === 'fisioterapeuta')) {
      newUser.assignedProfessional = creatorName;
    }

    users.push(newUser);
    await GithubStorage.putFile('system/users_config.json', { users });
    return newUser;
  }
};
