// Camada de Armazenamento GitHub via Cloudflare Worker Proxy (Zero Tokens no Front-end)
const GithubStorage = (() => {
  const DEFAULT_PROXY = 'https://meu-treino-proxy.gabriel-carvalho-santos.workers.dev/api';

  function getConfig() {
    const proxyUrl =
      (typeof SYSTEM_CONFIG !== 'undefined' && SYSTEM_CONFIG.PROXY_URL) ||
      (typeof CONFIG !== 'undefined' && CONFIG.PROXY_URL) ||
      DEFAULT_PROXY;

    const owner =
      (typeof SYSTEM_CONFIG !== 'undefined' && SYSTEM_CONFIG.GH_USER) ||
      (typeof CONFIG !== 'undefined' && (CONFIG.GITHUB_OWNER || CONFIG.owner)) ||
      'iEmpyt';

    const repo =
      (typeof SYSTEM_CONFIG !== 'undefined' && SYSTEM_CONFIG.GH_REPO) ||
      (typeof CONFIG !== 'undefined' && (CONFIG.GITHUB_REPO || CONFIG.repo)) ||
      'Meu-treino';

    const branch =
      (typeof SYSTEM_CONFIG !== 'undefined' && SYSTEM_CONFIG.GH_BRANCH) ||
      (typeof CONFIG !== 'undefined' && (CONFIG.GITHUB_BRANCH || CONFIG.branch)) ||
      'main';

    return {
      proxyUrl: String(proxyUrl).replace(/\/+$/, ''),
      owner,
      repo,
      branch
    };
  }

  function normalizePath(path) {
    return String(path || '').replace(/^\/+/, '');
  }

  function decodeBase64Utf8(base64Str) {
    const clean = String(base64Str || '').replace(/\n/g, '');
    return decodeURIComponent(escape(atob(clean)));
  }

  function encodeBase64Utf8(text) {
    return btoa(unescape(encodeURIComponent(String(text))));
  }

  // Lê metadados + conteúdo decodificado ({ sha, content, raw })
  async function getFileMeta(path) {
    const { proxyUrl } = getConfig();
    const cleanPath = normalizePath(path);
    const url = `${proxyUrl}/${cleanPath}?t=${Date.now()}`;

    const resp = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    });

    if (resp.status === 404) return null;

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || err.message || `Erro HTTP ${resp.status} ao ler ${cleanPath}`);
    }

    const data = await resp.json();
    const content = data && data.content ? decodeBase64Utf8(data.content) : '';
    return {
      sha: data.sha || null,
      content,
      raw: data
    };
  }

  // Método exigido pelo auth.js (devolve { content, sha } ou null se não existir)
  async function fetchFile(path) {
    return getFileMeta(path);
  }

  async function getFile(path) {
    return getFileMeta(path);
  }

  // Lê apenas o conteúdo em texto de um arquivo
  async function readFile(path) {
    const meta = await getFileMeta(path);
    return meta ? meta.content : null;
  }

  // Lê e faz parse automático de JSON
  async function readJson(path) {
    const text = await readFile(path);
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch (e) {
      return null;
    }
  }

  // Grava texto/JSON no repositório via Proxy
  async function writeFile(path, content, commitMessage, knownSha = null, isAlreadyBase64 = false) {
    const { proxyUrl, branch } = getConfig();
    const cleanPath = normalizePath(path);

    let sha = knownSha || null;
    if (!sha) {
      try {
        const existing = await getFileMeta(cleanPath);
        if (existing && existing.sha) sha = existing.sha;
      } catch (e) {}
    }

    const serialized = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
    const encodedContent = isAlreadyBase64 ? serialized : encodeBase64Utf8(serialized);

    const sendPut = async (useSha) => {
      const body = {
        message: commitMessage || `Atualizar ${cleanPath}`,
        content: encodedContent,
        branch
      };
      if (useSha) body.sha = useSha;

      return fetch(`${proxyUrl}/${cleanPath}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(body)
      });
    };

    let resp = await sendPut(sha);

    if (resp.status === 409 || resp.status === 422) {
      const fresh = await getFileMeta(cleanPath).catch(() => null);
      resp = await sendPut(fresh && fresh.sha ? fresh.sha : null);
    }

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || err.message || `Erro HTTP ${resp.status} ao salvar ${cleanPath}`);
    }

    return resp.json();
  }

  // Aliases de compatibilidade para todos os módulos do sistema
  async function saveFile(path, content, commitMessage, knownSha = null) {
    return writeFile(path, content, commitMessage, knownSha, false);
  }

  async function updateFile(path, content, commitMessage, knownSha = null) {
    return writeFile(path, content, commitMessage, knownSha, false);
  }

  async function saveJson(path, dataObj, commitMessage, knownSha = null) {
    return writeFile(path, JSON.stringify(dataObj, null, 2), commitMessage, knownSha, false);
  }

  async function uploadBinary(path, base64Content, commitMessage) {
    return writeFile(path, base64Content, commitMessage, null, true);
  }

  async function deleteFile(path, commitMessage, knownSha = null) {
    const { proxyUrl, branch } = getConfig();
    const cleanPath = normalizePath(path);

    let sha = knownSha || null;
    if (!sha) {
      const existing = await getFileMeta(cleanPath);
      if (!existing || !existing.sha) return false;
      sha = existing.sha;
    }

    const resp = await fetch(`${proxyUrl}/${cleanPath}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        message: commitMessage || `Remover ${cleanPath}`,
        sha,
        branch
      })
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || err.message || `Erro HTTP ${resp.status} ao remover ${cleanPath}`);
    }

    return true;
  }

  async function checkConnection() {
    const { proxyUrl } = getConfig();
    try {
      const resp = await fetch(`${proxyUrl}/health?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return false;
      const data = await resp.json();
      return Boolean(data && data.status === 'online' && data.hasToken);
    } catch (e) {
      return false;
    }
  }

  function hasToken() {
    return true;
  }

  function configureTokenManually() {
    if (typeof AppUI !== 'undefined' && typeof AppUI.notify === 'function') {
      AppUI.notify('Autenticação gerenciada com segurança pelo Cloudflare Worker!');
    }
  }

  return {
    getConfig,
    getFileMeta,
    fetchFile,
    getFile,
    readFile,
    readJson,
    writeFile,
    saveFile,
    updateFile,
    saveJson,
    uploadBinary,
    deleteFile,
    checkConnection,
    hasToken,
    configureTokenManually
  };
})();

window.GithubStorage = GithubStorage;
