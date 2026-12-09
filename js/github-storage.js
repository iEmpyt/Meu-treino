/**
 * Camada de Persistencia no GitHub API
 * Com deteccao automatica de branch e seletor de repositorio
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

  getActiveRepo() {
    const override = localStorage.getItem('gh_repo_override');
    if (override && override.trim()) return override.trim();
    return (CONFIG.GH_REPO || '').trim();
  },

  getActiveBranch() {
    const override = localStorage.getItem('gh_branch_override');
    if (override && override.trim()) return override.trim();
    return (CONFIG.GH_BRANCH || 'main').trim();
  },

  requestTokenFromUser(reason = 'Cole seu GitHub Token (Classic com permissão "repo"):') {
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
      localStorage.removeItem('gh_repo_override');
      localStorage.removeItem('gh_branch_override');
      if (typeof showToast === 'function') showToast('Token e cache de repositório limpos.');
      return;
    }

    localStorage.setItem('gh_pat_vault', clean);
    if (typeof showToast === 'function') showToast('Token GitHub salvo no iPhone.');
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

  getApiUrl(path, owner = CONFIG.GH_OWNER, repo = this.getActiveRepo()) {
    const cleanPath = path.replace(/^\/+/, '');
    return `https://api.github.com/repos/${owner.trim()}/${repo}/contents/${cleanPath}`;
  },

  async selectRepoFromAccount(token) {
    const res = await fetch('https://api.github.com/user/repos?per_page=100&sort=updated', {
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28'
      },
      cache: 'no-store'
    });

    if (!res.ok) {
      throw new Error('GitHub 404: Repositório não encontrado ou token inválido.');
    }

    const repos = await res.json();
    if (!Array.isArray(repos) || repos.length === 0) {
      throw new Error('Este token não enxerga nenhum repositório. Crie um Token Classic marcando a caixa "repo".');
    }

    const listText = repos
      .slice(0, 15)
      .map((r, i) => `${i + 1} - ${r.name}${r.private ? ' (privado)' : ''}`)
      .join('\n');

    const choice = prompt(
      `Repositório "${this.getActiveRepo()}" não encontrado no GitHub.\nDigite o NÚMERO ou o NOME exato do repositório abaixo:\n\n${listText}`
    );

    if (!choice || !choice.trim()) {
      throw new Error('Seleção de repositório cancelada.');
    }

    const clean = choice.trim();
    const idx = parseInt(clean, 10);
    let chosenRepo = null;

    if (!isNaN(idx) && idx >= 1 && idx <= repos.length) {
      chosenRepo = repos[idx - 1];
    } else {
      chosenRepo = repos.find(r => r.name.toLowerCase() === clean.toLowerCase());
    }

    if (!chosenRepo) {
      throw new Error(`Repositório "${clean}" não está na lista liberada para este token.`);
    }

    localStorage.setItem('gh_repo_override', chosenRepo.name);
    localStorage.setItem('gh_branch_override', chosenRepo.default_branch || 'main');

    return {
      owner: chosenRepo.owner.login,
      repo: chosenRepo.name,
      branch: chosenRepo.default_branch || 'main'
    };
  },

  async resolveTargetRepo(token) {
    const owner = (CONFIG.GH_OWNER || '').trim();
    const repo = this.getActiveRepo();

    if (!repo || repo === 'NOME-DO-SEU-REPOSITORIO') {
      return await this.selectRepoFromAccount(token);
    }

    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28'
      },
      cache: 'no-store'
    });

    if (res.ok) {
      const info = await res.json();
      const realBranch = info.default_branch || this.getActiveBranch();
      localStorage.setItem('gh_repo_override', info.name);
      localStorage.setItem('gh_branch_override', realBranch);
      return {
        owner: info.owner.login,
        repo: info.name,
        branch: realBranch
      };
    }

    if (res.status === 404) {
      return await this.selectRepoFromAccount(token);
    }

    if (res.status === 401) {
      localStorage.removeItem('gh_pat_vault');
      throw new Error('GitHub 401: Token inválido ou revogado.');
    }

    throw new Error(`GitHub (${res.status}): Falha ao acessar o repositório ${owner}/${repo}.`);
  },

  async fetchFile(path, customTarget = null) {
    const token = this.getToken();
    const owner = customTarget ? customTarget.owner : CONFIG.GH_OWNER;
    const repo = customTarget ? customTarget.repo : this.getActiveRepo();
    const branch = customTarget ? customTarget.branch : this.getActiveBranch();

    if (!repo || repo === 'NOME-DO-SEU-REPOSITORIO') return null;

    const headers = {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const url = `${this.getApiUrl(path, owner, repo)}?ref=${encodeURIComponent(branch)}&t=${Date.now()}`;

    try {
      const res = await fetch(url, { headers, cache: 'no-store' });
      if (!res.ok) return null;

      const data = await res.json();
      const decodedText = this.decodeBase64Utf8(data.content);
      return {
        content: JSON.parse(decodedText),
        sha: data.sha
      };
    } catch (err) {
      return null;
    }
  },

  async putFile(path, jsonData, retryOnAuth = true) {
    let token = this.getToken();
    if (!token) {
      token = this.requestTokenFromUser('Cole seu GitHub Token (Classic com permissão "repo"):');
      if (!token) {
        throw new Error('Gravação cancelada: nenhum GitHub Token informado.');
      }
    }

    let target;
    try {
      target = await this.resolveTargetRepo(token);
    } catch (err) {
      if (err.message.includes('401') && retryOnAuth) {
        const newToken = this.requestTokenFromUser('Token inválido ou revogado (401). Cole um token novo:');
        if (newToken) return this.putFile(path, jsonData, false);
      }
      throw err;
    }

    const existing = await this.fetchFile(path, target);
    const jsonString = JSON.stringify(jsonData, null, 2);
    const contentBase64 = this.encodeBase64Utf8(jsonString);

    const body = {
      message: `sync: atualizar ${path}`,
      content: contentBase64,
      branch: target.branch
    };
    if (existing && existing.sha) {
      body.sha = existing.sha;
    }

    const res = await fetch(this.getApiUrl(path, target.owner, target.repo), {
      method: 'PUT',
      headers: {
        'Accept': 'application/vnd.github+json',
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const msg = errData.message || res.statusText;
      if (res.status === 403) {
        throw new Error(`GitHub 403: Token sem permissão de escrita em ${target.owner}/${target.repo} (${msg}).`);
      }
      throw new Error(`GitHub (${res.status}) em ${target.owner}/${target.repo} [${target.branch}]: ${msg}`);
    }

    return true;
  }
};
