/**
 * Modulo de Avaliacao Fisica (Pollock 3 Dobras), Graficos Chart.js e Relatorio A4
 * Integrado ao Cloudflare Worker Proxy + fallback local
 * Visual: fundo neutro claro (#F5F5F5), Montserrat/Inter, pills em #00B86B e #FF6B35
 */

const AssessmentManager = {
  assessments: [],
  chartInstance: null,
  currentSha: null,

  DEFAULT_PROXY: 'https://meu-treino-proxy.gabriel-carvalho-santos.workers.dev/api',

  getConfig() {
    const proxyUrl =
      (typeof SYSTEM_CONFIG !== 'undefined' && SYSTEM_CONFIG.PROXY_URL) ||
      (typeof CONFIG !== 'undefined' && CONFIG.PROXY_URL) ||
      this.DEFAULT_PROXY;
    const branch =
      (typeof SYSTEM_CONFIG !== 'undefined' && SYSTEM_CONFIG.GH_BRANCH) ||
      (typeof CONFIG !== 'undefined' && (CONFIG.GITHUB_BRANCH || CONFIG.branch)) ||
      'main';
    return { proxyUrl: String(proxyUrl).replace(/\/+$/, ''), branch };
  },

  slugify(name) {
    return String(name || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_-]+/g, '_');
  },

  getStoragePath(username) {
    return `data/assessments/${this.slugify(username)}_eval.json`;
  },

  getLocalKey(username) {
    return `assessments_cache_${this.slugify(username)}`;
  },

  resolveUsername(explicitUser) {
    if (explicitUser && explicitUser.toLowerCase() !== 'visitante') return explicitUser;
    if (typeof WeeklyWorkoutManager !== 'undefined' && typeof WeeklyWorkoutManager.getTargetUsername === 'function') {
      const target = WeeklyWorkoutManager.getTargetUsername();
      if (target) return target;
    }
    const domUser = (document.getElementById('header-user-title')?.textContent || '').trim();
    if (domUser && domUser.toLowerCase() !== 'visitante') return domUser;
    return '';
  },

  ensureReportStyles() {
    if (document.getElementById('vshape-report-styles')) return;

    const fontLink = document.createElement('link');
    fontLink.rel = 'stylesheet';
    fontLink.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700&family=Montserrat:wght@700;800&display=swap';
    document.head.appendChild(fontLink);

    const style = document.createElement('style');
    style.id = 'vshape-report-styles';
    style.textContent = `
      .vshape-sheet {
        background: #F5F5F5;
        color: #222222;
        font-family: 'Inter', sans-serif;
        border: 1px solid #E2E2E2;
        border-radius: 16px;
        padding: 20px;
      }
      .vshape-title {
        font-family: 'Montserrat', sans-serif;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #222222;
      }
      .vshape-pill-green {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: #00B86B;
        color: #FFFFFF;
        font-family: 'Inter', sans-serif;
        font-weight: 600;
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        padding: 4px 12px;
        border-radius: 9999px;
      }
      .vshape-pill-orange {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: #FF6B35;
        color: #FFFFFF;
        font-family: 'Inter', sans-serif;
        font-weight: 600;
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        padding: 4px 12px;
        border-radius: 9999px;
      }
      .vshape-metric-box {
        background: #FFFFFF;
        border: 1px solid #E5E7EB;
        border-radius: 12px;
        padding: 12px;
      }
      .vshape-divider {
        border-top: 1px solid #DCDCDC;
      }
      .vshape-dot-green {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: #00B86B;
        box-shadow: 0 0 0 3px rgba(0, 184, 107, 0.22);
        display: inline-block;
      }
      .vshape-dot-orange {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: #FF6B35;
        box-shadow: 0 0 0 3px rgba(255, 107, 53, 0.22);
        display: inline-block;
      }
      @media print {
        @page { size: A4; margin: 12mm; }
        body * { visibility: hidden; }
        #assessment-content, #assessment-content * { visibility: visible; }
        #assessment-content {
          position: absolute;
          left: 0;
          top: 0;
          width: 100%;
          background: #F5F5F5 !important;
          color: #222222 !important;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .vshape-no-print { display: none !important; }
      }
    `;
    document.head.appendChild(style);
  },

  calculatePollock3(gender, age, d1, d2, d3) {
    const sum3 = (Number(d1) || 0) + (Number(d2) || 0) + (Number(d3) || 0);
    if (sum3 <= 0) return 0;

    let dc = 0;
    if (gender === 'M') {
      dc = 1.109380 - (0.0008267 * sum3) + (0.0000016 * sum3 * sum3) - (0.0002574 * age);
    } else {
      dc = 1.0994921 - (0.0009929 * sum3) + (0.0000023 * sum3 * sum3) - (0.0001392 * age);
    }
    const bf = ((4.95 / dc) - 4.50) * 100;
    return Math.max(2, Math.min(60, parseFloat(bf.toFixed(1))));
  },

  async fetchViaProxy(path) {
    const { proxyUrl } = this.getConfig();
    try {
      const resp = await fetch(`${proxyUrl}/${path}?t=${Date.now()}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      if (data.content) {
        const decoded = decodeURIComponent(escape(atob(data.content.replace(/\n/g, ''))));
        return { content: JSON.parse(decoded), sha: data.sha || null };
      }
    } catch (e) {}
    return null;
  },

  async putViaProxy(path, list, commitMsg, knownSha) {
    const { proxyUrl, branch } = this.getConfig();
    let sha = knownSha || null;

    if (!sha) {
      const existing = await this.fetchViaProxy(path);
      if (existing?.sha) sha = existing.sha;
    }

    const serialized = JSON.stringify(list, null, 2);
    const base64Content = btoa(unescape(encodeURIComponent(serialized)));

    const attempt = async (useSha) => {
      const body = {
        message: commitMsg || 'Salvar avaliação física',
        content: base64Content,
        branch
      };
      if (useSha) body.sha = useSha;

      return fetch(`${proxyUrl}/${path}`, {
        method: 'PUT',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });
    };

    let resp = await attempt(sha);
    if (resp.status === 409 || resp.status === 422) {
      const fresh = await this.fetchViaProxy(path);
      resp = await attempt(fresh?.sha || null);
    }

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || err.message || `Erro HTTP ${resp.status} ao salvar avaliação`);
    }

    const result = await resp.json();
    return result?.content?.sha || sha;
  },

  async loadAssessments(username) {
    const user = this.resolveUsername(username);
    if (!user) {
      this.assessments = [];
      this.renderReport();
      return;
    }

    const path = this.getStoragePath(user);
    const localKey = this.getLocalKey(user);

    const remote = await this.fetchViaProxy(path);
    if (remote && Array.isArray(remote.content)) {
      this.assessments = remote.content;
      this.currentSha = remote.sha;
      localStorage.setItem(localKey, JSON.stringify(this.assessments));
    } else {
      try {
        const cached = JSON.parse(localStorage.getItem(localKey) || '[]');
        this.assessments = Array.isArray(cached) ? cached : [];
      } catch (e) {
        this.assessments = [];
      }
    }

    this.renderReport();
  },

  async addAssessment(username, evalData, evaluatorName) {
    const user = this.resolveUsername(username);
    if (!user) throw new Error('Faça login antes de salvar a avaliação.');
    if (!evalData.peso || !evalData.altura) {
      throw new Error('Informe ao menos o peso e a altura do aluno.');
    }

    const imc = parseFloat((evalData.peso / Math.pow(evalData.altura / 100, 2)).toFixed(2));
    const bf = this.calculatePollock3(evalData.genero, evalData.idade, evalData.d1, evalData.d2, evalData.d3);
    const massaGorda = parseFloat(((evalData.peso * bf) / 100).toFixed(1));
    const massaMagra = parseFloat((evalData.peso - massaGorda).toFixed(1));

    const newEval = {
      id: Date.now(),
      date: new Date().toISOString().split('T')[0],
      evaluatedBy: evaluatorName || (document.getElementById('header-user-title')?.textContent || 'Profissional').trim(),
      peso: evalData.peso,
      altura: evalData.altura,
      idade: evalData.idade,
      genero: evalData.genero,
      dobras: { d1: evalData.d1 || 0, d2: evalData.d2 || 0, d3: evalData.d3 || 0 },
      imc,
      percentualGordura: bf,
      massaMagra,
      massaGorda,
      perimetros: evalData.perimetros || {}
    };

    const path = this.getStoragePath(user);
    const localKey = this.getLocalKey(user);

    const latestRes = await this.fetchViaProxy(path);
    if (latestRes && Array.isArray(latestRes.content)) {
      this.assessments = latestRes.content;
      this.currentSha = latestRes.sha;
    }

    this.assessments.unshift(newEval);
    localStorage.setItem(localKey, JSON.stringify(this.assessments));

    let remoteSaved = false;
    try {
      this.currentSha = await this.putViaProxy(
        path,
        this.assessments,
        `Registrar avaliação física de ${user} (${newEval.date})`,
        this.currentSha
      );
      remoteSaved = true;
    } catch (e) {
      remoteSaved = false;
    }

    this.renderReport();
    return { newEval, remoteSaved };
  },

  renderChart() {
    const canvas = document.getElementById('eval-evolution-chart');
    if (!canvas || typeof Chart === 'undefined' || this.assessments.length === 0) return;

    if (this.chartInstance) {
      this.chartInstance.destroy();
    }

    const chronological = [...this.assessments].reverse();
    const labels = chronological.map(e => e.date);
    const leanMassData = chronological.map(e => e.massaMagra);
    const fatPctData = chronological.map(e => e.percentualGordura);
    const weightData = chronological.map(e => e.peso);

    this.chartInstance = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Massa Magra (kg)',
            data: leanMassData,
            borderColor: '#00B86B',
            backgroundColor: 'rgba(0, 184, 107, 0.14)',
            pointBackgroundColor: '#00B86B',
            borderWidth: 2.5,
            tension: 0.35,
            fill: true
          },
          {
            label: '% Gordura (BF)',
            data: fatPctData,
            borderColor: '#FF6B35',
            backgroundColor: 'rgba(255, 107, 53, 0.10)',
            pointBackgroundColor: '#FF6B35',
            borderWidth: 2.5,
            tension: 0.35,
            fill: false
          },
          {
            label: 'Peso Total (kg)',
            data: weightData,
            borderColor: '#222222',
            pointBackgroundColor: '#222222',
            borderWidth: 2,
            borderDash: [5, 4],
            tension: 0.35,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: { color: '#222222', font: { family: 'Inter', size: 11, weight: '600' } }
          }
        },
        scales: {
          x: {
            ticks: { color: '#222222', font: { family: 'Inter', size: 10, weight: '500' } },
            grid: { color: 'rgba(34,34,34,0.08)' }
          },
          y: {
            ticks: { color: '#222222', font: { family: 'Inter', size: 10, weight: '500' } },
            grid: { color: 'rgba(34,34,34,0.08)' }
          }
        }
      }
    });
  },

  printReport() {
    window.print();
  },

  renderReport() {
    this.ensureReportStyles();
    const container = document.getElementById('assessment-content');
    if (!container) return;

    const studentName = this.resolveUsername() || 'Aluno';

    if (this.assessments.length === 0) {
      container.innerHTML = `
        <div class="vshape-sheet text-center py-8">
          <img src="./assets/apple-touch-icon.png" alt="Logo" class="w-10 h-10 object-contain mx-auto mb-3">
          <h3 class="vshape-title text-sm mb-1">Análise Corporal & Avaliação Física</h3>
          <p class="text-xs text-[#555555] mb-4">Nenhuma avaliação registrada para <strong>${studentName}</strong>.</p>
          <button type="button" onclick="AppUI.openNewAssessment()" class="vshape-pill-green px-5 py-2.5 text-xs cursor-pointer">
            + Nova Avaliação Física
          </button>
        </div>
      `;
      return;
    }

    const headerBar = `
      <div class="vshape-sheet mb-4">
        <div class="flex flex-wrap items-center justify-between gap-3 pb-3 vshape-divider" style="border-top:none;">
          <div class="flex items-center gap-3">
            <img src="./assets/apple-touch-icon.png" alt="Logo" class="w-10 h-10 object-contain rounded-lg">
            <div>
              <h2 class="vshape-title text-sm sm:text-base leading-tight">Análise Corporal V-Shape</h2>
              <p class="text-[11px] text-[#555555] font-medium">Aluno: <strong class="text-[#222222]">${studentName}</strong> • ${this.assessments.length} avaliação(ões)</p>
            </div>
          </div>
          <div class="vshape-no-print flex items-center gap-2">
            <button type="button" onclick="AppUI.openNewAssessment()" class="vshape-pill-green px-3.5 py-2 cursor-pointer">
              + Nova Avaliação
            </button>
            <button type="button" onclick="AssessmentManager.printReport()" class="vshape-pill-orange px-3.5 py-2 cursor-pointer">
              Gerar PDF A4
            </button>
          </div>
        </div>

        <div class="pt-3 vshape-divider">
          <div class="flex items-center justify-between mb-2">
            <span class="vshape-title text-[11px]">Evolução Corporal</span>
            <div class="flex items-center gap-3 text-[10px] font-semibold text-[#222222]">
              <span class="flex items-center gap-1.5"><span class="vshape-dot-green"></span>Ponto Forte / Massa Magra</span>
              <span class="flex items-center gap-1.5"><span class="vshape-dot-orange"></span>Melhoria / % Gordura</span>
            </div>
          </div>
          <div class="h-52 w-full bg-white rounded-xl p-2 border border-[#E5E7EB]">
            <canvas id="eval-evolution-chart"></canvas>
          </div>
        </div>
      </div>
    `;

    const cardsBlock = this.assessments.map((ev, idx) => `
      <div class="vshape-sheet mb-3">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <span class="${idx === 0 ? 'vshape-pill-green' : 'vshape-pill-orange'}">
              ${idx === 0 ? 'Avaliação Atual' : 'Histórico'}
            </span>
            <h3 class="vshape-title text-xs sm:text-sm mt-2">Data: ${ev.date} • Peso: ${ev.peso} kg</h3>
            <p class="text-[11px] text-[#555555] font-medium">Avaliador: ${ev.evaluatedBy || 'Sistema'}</p>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3">
          <div class="vshape-metric-box">
            <span class="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-[#555555] mb-1">
              <span class="vshape-dot-orange"></span> % Gordura
            </span>
            <span class="text-lg font-bold text-[#FF6B35]">${ev.percentualGordura}%</span>
          </div>
          <div class="vshape-metric-box">
            <span class="flex items-center gap-1.5 text-[10px] font-semibold uppercase text-[#555555] mb-1">
              <span class="vshape-dot-green"></span> Massa Magra
            </span>
            <span class="text-lg font-bold text-[#00B86B]">${ev.massaMagra} kg</span>
          </div>
          <div class="vshape-metric-box">
            <span class="block text-[10px] font-semibold uppercase text-[#555555] mb-1">Massa Gorda</span>
            <span class="text-lg font-bold text-[#222222]">${ev.massaGorda} kg</span>
          </div>
          <div class="vshape-metric-box">
            <span class="block text-[10px] font-semibold uppercase text-[#555555] mb-1">IMC</span>
            <span class="text-lg font-bold text-[#222222]">${ev.imc}</span>
          </div>
        </div>

        <div class="pt-3 vshape-divider">
          <div class="vshape-title text-[10px] mb-2">Perímetros e Simetria Corporal</div>
          <div class="grid grid-cols-4 gap-2">
            <div class="vshape-metric-box text-center py-2">
              <span class="block text-[10px] text-[#555555] font-medium">Tórax</span>
              <span class="text-xs font-bold text-[#222222]">${ev.perimetros?.torax || '-'} cm</span>
            </div>
            <div class="vshape-metric-box text-center py-2">
              <span class="block text-[10px] text-[#555555] font-medium">Cintura</span>
              <span class="text-xs font-bold text-[#222222]">${ev.perimetros?.cintura || '-'} cm</span>
            </div>
            <div class="vshape-metric-box text-center py-2">
              <span class="block text-[10px] text-[#555555] font-medium">Quadril</span>
              <span class="text-xs font-bold text-[#222222]">${ev.perimetros?.quadril || '-'} cm</span>
            </div>
            <div class="vshape-metric-box text-center py-2">
              <span class="block text-[10px] text-[#555555] font-medium">Braço</span>
              <span class="text-xs font-bold text-[#222222]">${ev.perimetros?.braco || '-'} cm</span>
            </div>
          </div>
        </div>
      </div>
    `).join('');

    container.innerHTML = headerBar + cardsBlock;
    this.renderChart();
    if (window.lucide) lucide.createIcons();
  }
};

window.confirmSaveAssessment = async function () {
  const peso = parseFloat(document.getElementById('eval-peso')?.value);
  const altura = parseFloat(document.getElementById('eval-altura')?.value);
  const idade = parseInt(document.getElementById('eval-idade')?.value, 10) || 25;
  const genero = document.getElementById('eval-genero')?.value || 'M';
  const d1 = parseFloat(document.getElementById('eval-d1')?.value) || 0;
  const d2 = parseFloat(document.getElementById('eval-d2')?.value) || 0;
  const d3 = parseFloat(document.getElementById('eval-d3')?.value) || 0;

  const perimetros = {
    torax: document.getElementById('eval-torax')?.value.trim() || '',
    cintura: document.getElementById('eval-cintura')?.value.trim() || '',
    quadril: document.getElementById('eval-quadril')?.value.trim() || '',
    braco: document.getElementById('eval-braco')?.value.trim() || ''
  };

  try {
    const { remoteSaved } = await AssessmentManager.addAssessment(
      AssessmentManager.resolveUsername(),
      { peso, altura, idade, genero, d1, d2, d3, perimetros }
    );

    if (typeof AppUI !== 'undefined') {
      AppUI.closeAssessment();
      AppUI.switchTab('EVAL');
      AppUI.notify(remoteSaved
        ? 'Avaliação física calculada e salva no servidor!'
        : 'Avaliação salva localmente! Falha ao sincronizar com o servidor.');
    }
  } catch (err) {
    if (typeof AppUI !== 'undefined') {
      AppUI.notify(err.message || 'Erro ao salvar avaliação física.');
    }
  }
};
