/**
 * Camada de Persistencia no GitHub API (UTF-8 Safe + Cofre Local de Token)
 */

const GithubStorage = {
  getToken() {
    const localToken = localStorage.getItem('gh_pat_vault');
    if (localToken && localToken.trim()) return localToken.trim();
    if (typeof CONFIG !== 'undefined' && CONFIG.GH_TOKEN && CONFIG.GH_TOKEN.trim()) {
      return CONFIG.GH_TOKEN.trim();
    }
    return '';
  },

  requestTokenFromUser(reason = 'Informe seu GitHub Token para sincronizar:') {
    const input = prompt(reason);
    if (!input || !input.trim()) return '';
    const clean = input.trim();
    localStorage.setItem('gh_pat_vault', clean);
    return clean;
  },

  configureTokenManually() {
    const current = this.getToken();
    const hint = current ? ' (já existe um token salvo neste aparelho)' : '';
    const input = prompt(`Cole seu GitHub Personal Access Token${hint}:`);
    if (input === null) return;

    const clean = input.trim();
    if (!clean) {
      localStorage.removeItem('gh_pat_vault');
      if (typeof showToast === 'function') showToast('Token removido do aparelho.');
      return;
    }

    localStorage.setItem('gh_pat_vault', clean);
    if (typeof showToast === 'function') showToast('Token GitHub salvo com sucesso no iPhone.');
  },

  encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  },

  decodeBase64Utf8(b64) {
    const clean = b64.replace(/\s/g, '');
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  },

  getApiUrl(path) {
    const cleanPath = path.replace(/^\/+/, '');
    return `https://api.github.com/repos/${CONFIG.GH_OWNER}/${CONFIG.GH_REPO}/contents/${cleanPath}`;
  },

  async fetchFile(path) {
    const token = this.getToken();
    const headers = {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const url = `${this.getApiUrl(path)}?ref=${encodeURIComponent(CONFIG.GH_BRANCH || 'main')}&t=${Date.now()}`;

    try {
      const res = await fetch(url, { headers, cache: 'no-store' });
      if (res.status === 404) return null;

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        console.warn(`GitHub GET (${res.status}) em ${path}:`, errBody.message || res.statusText);
        return null;
      }

      const data = await res.json();
      const decodedText = this.decodeBase64Utf8(data.content);
      return {
        content: JSON.parse(decodedText),
        sha: data.sha
      };
    } catch (err) {
      console.error('Erro de rede ao ler do GitHub:', err);
      return null;
    }
  },

  async putFile(path, jsonData, retryOnAuth = true) {
    let token = this.getToken();
    if (!token) {
      token = this.requestTokenFromUser('Cole seu GitHub Token (permissão repo / Contents: Read & Write):');
      if (!token) {
        throw new Error('Gravação cancelada: nenhum GitHub Token informado.');
      }
    }

    const existing = await this.fetchFile(path);
    const jsonString = JSON.stringify(jsonData, null, 2);
    const contentBase64 = this.encodeBase64Utf8(jsonString);

    const body = {
      message: `sync: atualizar ${path}`,
      content: contentBase64,
      branch: CONFIG.GH_BRANCH || 'main'
    };
    if (existing && existing.sha) {
      body.sha = existing.sha;
    }

    const res = await fetch(this.getApiUrl(path), {
      method: 'PUT',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify(body)
    });

    if (res.status === 401 && retryOnAuth) {
      localStorage.removeItem('gh_pat_vault');
      const newToken = this.requestTokenFromUser('Token inválido ou revogado pelo GitHub (401). Cole um token novo:');
      if (newToken) {
        return this.putFile(path, jsonData, false);
      }
      throw new Error('GitHub 401: Token inválido ou revogado.');
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const msg = errData.message || res.statusText;
      if (res.status === 403) {
        throw new Error(`GitHub 403: Token sem permissão de escrita (${msg}).`);
      }
      if (res.status === 404) {
        throw new Error('GitHub 404: Verifique GH_OWNER, GH_REPO ou GH_BRANCH em js/config.js.');
      }
      throw new Error(`GitHub (${res.status}): ${msg}`);
    }

    return true;
  }
};
