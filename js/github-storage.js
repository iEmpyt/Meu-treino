/**
 * Modulo de Comunicacao com a REST API do GitHub
 */

const GithubStorage = {
  getConfig() {
    const localConfig = JSON.parse(localStorage.getItem('gh_config')) || {};
    return {
      user: localConfig.user || (typeof SYSTEM_CONFIG !== 'undefined' ? SYSTEM_CONFIG.GH_USER : ''),
      repo: localConfig.repo || (typeof SYSTEM_CONFIG !== 'undefined' ? SYSTEM_CONFIG.GH_REPO : ''),
      token: localConfig.token || (typeof SYSTEM_CONFIG !== 'undefined' ? SYSTEM_CONFIG.GH_TOKEN : '')
    };
  },

  async fetchFile(path) {
    const config = this.getConfig();
    const cacheKey = `local_db_${path.replace(/\//g, '_')}`;

    if (!config.token || config.token === 'COLE_SEU_TOKEN_AQUI' || !config.user || !config.repo) {
      const local = localStorage.getItem(cacheKey);
      return local ? { sha: null, content: JSON.parse(local) } : null;
    }

    const url = `https://api.github.com/repos/${config.user}/${config.repo}/contents/${path}?t=${Date.now()}`;
    try {
      const res = await fetch(url, {
        headers: {
          'Authorization': `token ${config.token}`,
          'Accept': 'application/vnd.github.v3+json'
        }
      });
      if (!res.ok) return null;
      const data = await res.json();
      const content = JSON.parse(decodeURIComponent(escape(atob(data.content))));
      localStorage.setItem(cacheKey, JSON.stringify(content));
      return { sha: data.sha, content };
    } catch (e) {
      const local = localStorage.getItem(cacheKey);
      return local ? { sha: null, content: JSON.parse(local) } : null;
    }
  },

  async putFile(path, contentObj) {
    const config = this.getConfig();
    const cacheKey = `local_db_${path.replace(/\//g, '_')}`;
    localStorage.setItem(cacheKey, JSON.stringify(contentObj));

    if (!config.token || config.token === 'COLE_SEU_TOKEN_AQUI' || !config.user || !config.repo) {
      return true;
    }

    const url = `https://api.github.com/repos/${config.user}/${config.repo}/contents/${path}`;
    try {
      let sha = "";
      const existing = await this.fetchFile(path);
      if (existing && existing.sha) sha = existing.sha;

      const content = btoa(unescape(encodeURIComponent(JSON.stringify(contentObj, null, 2))));
      const res = await fetch(url, {
        method: 'PUT',
        headers: {
          'Authorization': `token ${config.token}`,
          'Accept': 'application/vnd.github.v3+json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: `System update: ${path}`,
          content: content,
          sha: sha || undefined
        })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  }
};