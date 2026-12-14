// Configuração do Sistema - Sem tokens expostos (autenticação via Cloudflare Worker Proxy)
const SYSTEM_CONFIG = {
  GH_USER: 'iEmpyt',
  GH_REPO: 'Meu-treino',
  GH_BRANCH: 'main',
  GH_TOKEN: '',
  PROXY_URL: 'https://meu-treino-proxy.gabriel-carvalho-santos.workers.dev/api'
};

// Alias de compatibilidade para módulos legados
const CONFIG = {
  GITHUB_OWNER: SYSTEM_CONFIG.GH_USER,
  GITHUB_REPO: SYSTEM_CONFIG.GH_REPO,
  GITHUB_BRANCH: SYSTEM_CONFIG.GH_BRANCH,
  GITHUB_TOKEN: '',
  PROXY_URL: SYSTEM_CONFIG.PROXY_URL,
  owner: SYSTEM_CONFIG.GH_USER,
  repo: SYSTEM_CONFIG.GH_REPO,
  branch: SYSTEM_CONFIG.GH_BRANCH,
  token: ''
};

// Limpa qualquer token antigo que tenha ficado salvo em cache no navegador
try {
  localStorage.removeItem('github_pat');
  localStorage.removeItem('gh_token');
} catch (e) {}
