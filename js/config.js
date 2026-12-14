const SYSTEM_CONFIG = {
  GH_USER: "iEmpyt",
  GH_REPO: "Meu-treino",
  GH_BRANCH: "main",
  GH_TOKEN: "", // Segredo guardado exclusivamente no Cloudflare Worker
  PROXY_URL: "https://meu-treino-proxy.gabriel-carvalho-santos.workers.dev/api"
};

const CONFIG = {
  GITHUB_OWNER: SYSTEM_CONFIG.GH_USER,
  GITHUB_REPO: SYSTEM_CONFIG.GH_REPO,
  GITHUB_BRANCH: SYSTEM_CONFIG.GH_BRANCH,
  GITHUB_TOKEN: "",
  PROXY_URL: SYSTEM_CONFIG.PROXY_URL
};
