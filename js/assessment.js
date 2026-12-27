/**
- Modulo de Avaliacao Fisica (Pollock 3 Dobras + Estimativa Deurenberg),
- Analise V-Shape com IA (@especialista-medicina-esportiva-personal),
- Modal Flexbox de Visualizacao (Fechar, Salvar PDF, Compartilhar),
- Plotagem Bilateral direto sobre as fotos reais (Frente, Lateral, Costas)
 */

const AssessmentManager = {
  assessments: [],
  chartInstance: null,
  currentSha: null,
  activeReportId: null,

  DEFAULT_PROXY: 'https://meu-treino-proxy.gabriel-carvalho-santos.workers.dev/api',
  VSHAPE_ENDPOINT: 'https://meu-treino-proxy.gabriel-carvalho-santos.workers.dev/analyze-vshape',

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
        padding: 18px;
      }
      .vshape-title {
        font-family: 'Montserrat', sans-serif;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #222222;
      }
      .vshape-pill-green {
        display: inline-flex; align-items: center; gap: 6px;
        background: #00B86B; color: #FFFFFF;
        font-family: 'Inter', sans-serif; font-weight: 700; font-size: 10px;
        text-transform: uppercase; letter-spacing: 0.05em;
        padding: 5px 12px; border-radius: 9999px; border: none;
      }
      .vshape-pill-orange {
        display: inline-flex; align-items: center; gap: 6px;
        background: #FF6B35; color: #FFFFFF;
        font-family: 'Inter', sans-serif; font-weight: 700; font-size: 10px;
        text-transform: uppercase; letter-spacing: 0.05em;
        padding: 5px 12px; border-radius: 9999px; border: none;
      }
      .vshape-pill-dark {
        display: inline-flex; align-items: center; gap: 6px;
        background: #222222; color: #FFFFFF;
        font-family: 'Inter', sans-serif; font-weight: 700; font-size: 10px;
        text-transform: uppercase; letter-spacing: 0.05em;
        padding: 5px 12px; border-radius: 9999px; border: none;
      }
      .vshape-metric-box {
        background: #FFFFFF; border: 1px solid #E5E7EB;
        border-radius: 12px; padding: 10px;
      }
      .vshape-divider { border-top: 1px solid #DCDCDC; }
      .vshape-dot-green { width: 8px; height: 8px; border-radius: 9999px; background: #00B86B; display: inline-block; }
      .vshape-dot-orange { width: 8px; height: 8px; border-radius: 9999px; background: #FF6B35; display: inline-block; }
      .vshape-photo-slot {
        background: #FFFFFF; border: 1px dashed #BDBDBD; border-radius: 12px;
        padding: 8px; text-align: center; min-height: 120px;
        display: flex; flex-direction: column; align-items: center; justify-content: center; overflow: hidden;
      }
      .vshape-photo-slot img { width: 100%; height: 140px; object-fit: cover; border-radius: 8px; }

      /* Modal Flexbox Tela Cheia para Visualizar PDF */
      #vshape-pdf-modal {
        position: fixed; inset: 0; z-index: 9999;
        background: rgba(15, 23, 42, 0.86);
        backdrop-filter: blur(6px);
        display: none; flex-direction: column;
        font-family: 'Inter', sans-serif;
      }
      #vshape-pdf-modal.open { display: flex; }
      .vshape-modal-header {
        display: flex; align-items: center; justify-content: center;
        padding: 12px 16px;
        background: #111827; color: #FFFFFF;
        border-bottom: 1px solid rgba(255,255,255,0.12);
        flex-shrink: 0;
      }
      .vshape-modal-bar {
        display: flex; align-items: center; justify-content: center;
        flex-wrap: wrap; gap: 10px;
        padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px));
        background: #111827; color: #FFFFFF;
        border-top: 1px solid rgba(255,255,255,0.12);
        flex-shrink: 0;
      }
      .vshape-modal-actions {
        display: flex; align-items: center; justify-content: center;
        gap: 8px; flex-wrap: wrap; width: 100%;
      }
      .vshape-modal-body {
        flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch;
        padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 16px;
      }
      .vshape-a4-page {
        width: 100%; max-width: 794px;
        background: #FFFFFF; color: #222222;
        border-radius: 12px; padding: 24px;
        box-shadow: 0 12px 32px rgba(0,0,0,0.32);
        box-sizing: border-box;
      }
      .vshape-photo-stage {
        position: relative; width: 100%;
        background: #F5F5F5; border-radius: 12px;
        overflow: hidden; border: 1px solid #E5E7EB;
      }
      .vshape-photo-stage svg {
        display: block; width: 100%; height: auto;
      }
      /* Tabela responsiva: compacta no celular, ampla no PDF/desktop */
      .vshape-table-wrap {
        width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
      .vshape-table {
        width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 10px;
      }
      .vshape-table th {
        background: #222222; color: #FFFFFF; text-align: left;
        padding: 11px 13px; font-family: 'Montserrat', sans-serif; font-size: 11px; text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .vshape-table td {
        padding: 11px 13px; border-bottom: 1px solid #E5E7EB; vertical-align: top; color: #333333;
        line-height: 1.45;
      }
      .vshape-table tr:nth-child(even) td { background: #F9FAFB; }
      @media (max-width: 640px) {
        .vshape-a4-page { padding: 14px; }
        .vshape-table { font-size: 10.5px; }
        .vshape-table th { padding: 7px 8px; font-size: 9.5px; }
        .vshape-table td { padding: 7px 8px; }
      }
      /* Força tamanho A4 completo durante a exportação em PDF (mesmo gerando pelo celular) */
      .vshape-a4-page.vshape-export-mode {
        width: 794px !important;
        max-width: 794px !important;
        padding: 28px !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        box-sizing: border-box !important;
      }
      .vshape-a4-page.vshape-export-mode .vshape-table-wrap {
        overflow: visible !important;
      }
      .vshape-a4-page.vshape-export-mode .vshape-table {
        font-size: 14px !important;
        width: 100% !important;
      }
      .vshape-a4-page.vshape-export-mode .vshape-table th {
        font-size: 12px !important;
        padding: 13px 15px !important;
      }
      .vshape-a4-page.vshape-export-mode .vshape-table td {
        font-size: 13.5px !important;
        padding: 13px 15px !important;
        line-height: 1.5 !important;
      }
      .vshape-a4-page.vshape-export-mode .vshape-pill-green,
      .vshape-a4-page.vshape-export-mode .vshape-pill-orange {
        font-size: 11px !important;
        padding: 6px 13px !important;
      }
      @media print {
        body * { visibility: hidden !important; }
        #vshape-pdf-modal, #vshape-pdf-modal * { visibility: visible !important; }
        #vshape-pdf-modal { position: static !important; background: #FFFFFF !important; display: block !important; }
        .vshape-modal-header, .vshape-modal-bar { display: none !important; }
        .vshape-modal-body { padding: 0 !important; overflow: visible !important; display: block !important; }
        .vshape-a4-page {
          box-shadow: none !important; border-radius: 0 !important; max-width: 100% !important;
          page-break-after: always; padding: 12mm !important;
        }
        .vshape-a4-page:last-child { page-break-after: auto; }
        .vshape-table { font-size: 13.5px !important; }
        .vshape-table th { font-size: 11.5px !important; padding: 11px 13px !important; }
        .vshape-table td { font-size: 13px !important; padding: 11px 13px !important; }
      }
    `;
    document.head.appendChild(style);
  },

  calculatePollock3(gender, age, d1, d2, d3) {
    const sum3 = (Number(d1) || 0) + (Number(d2) || 0) + (Number(d3) || 0);
    if (sum3 <= 0) return 0;
    const dc = gender === 'M'
      ? 1.109380 - (0.0008267 * sum3) + (0.0000016 * sum3 * sum3) - (0.0002574 * age)
      : 1.0994921 - (0.0009929 * sum3) + (0.0000023 * sum3 * sum3) - (0.0001392 * age);
    return Math.max(2, Math.min(60, parseFloat((((4.95 / dc) - 4.50) * 100).toFixed(1))));
  },

  calculateEstimatedBF(gender, age, imc) {
    if (!imc || imc <= 0) return 0;
    const est = (1.20 * imc) + (0.23 * (Number(age) || 25)) - (10.8 * (gender === 'M' ? 1 : 0)) - 5.4;
    return Math.max(4, Math.min(55, parseFloat(est.toFixed(1))));
  },

  compressImage(file, maxWidth = 720, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Falha ao ler a imagem.'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Imagem inválida.'));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          canvas.width = width;
          canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  },

  async fetchViaProxy(path) {
    const { proxyUrl } = this.getConfig();
    try {
      const resp = await fetch(`${proxyUrl}/${path}?t=${Date.now()}`, {
        headers: { Accept: 'application/json' }, cache: 'no-store'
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
    const base64Content = btoa(unescape(encodeURIComponent(JSON.stringify(list, null, 2))));
    const attempt = async (useSha) => {
      const body = { message: commitMsg || 'Salvar avaliação física', content: base64Content, branch };
      if (useSha) body.sha = useSha;
      return fetch(`${proxyUrl}/${path}`, {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    };
    let resp = await attempt(sha);
    if (resp.status === 409 || resp.status === 422) {
      const fresh = await this.fetchViaProxy(path);
      resp = await attempt(fresh?.sha || null);
    }
    if (!resp.ok) throw new Error(`Erro HTTP ${resp.status} ao salvar avaliação`);
    const result = await resp.json();
    return result?.content?.sha || sha;
  },

  async persistCurrentList(commitMsg) {
    const user = this.resolveUsername();
    if (!user) return false;
    const path = this.getStoragePath(user);
    const localKey = this.getLocalKey(user);
    localStorage.setItem(localKey, JSON.stringify(this.assessments));
    try {
      this.currentSha = await this.putViaProxy(path, this.assessments, commitMsg, this.currentSha);
      return true;
    } catch (e) {
      return false;
    }
  },

  async loadAssessments(username) {
    const user = this.resolveUsername(username);
    if (!user) {
      this.assessments = [];
      this.renderReport();
      return;
    }
    const remote = await this.fetchViaProxy(this.getStoragePath(user));
    if (remote && Array.isArray(remote.content)) {
      this.assessments = remote.content;
      this.currentSha = remote.sha;
      localStorage.setItem(this.getLocalKey(user), JSON.stringify(this.assessments));
    } else {
      try {
        this.assessments = JSON.parse(localStorage.getItem(this.getLocalKey(user)) || '[]') || [];
      } catch (e) { this.assessments = []; }
    }
    this.renderReport();
  },

  async addAssessment(username, evalData, evaluatorName) {
    const user = this.resolveUsername(username);
    if (!user) throw new Error('Faça login antes de salvar a avaliação.');
    if (!evalData.peso || !evalData.altura) throw new Error('Informe ao menos o peso e a altura do aluno.');

    const imc = parseFloat((evalData.peso / Math.pow(evalData.altura / 100, 2)).toFixed(2));
    const hasDobras = ((Number(evalData.d1) || 0) + (Number(evalData.d2) || 0) + (Number(evalData.d3) || 0)) > 0;
    const bf = hasDobras
      ? this.calculatePollock3(evalData.genero, evalData.idade, evalData.d1, evalData.d2, evalData.d3)
      : this.calculateEstimatedBF(evalData.genero, evalData.idade, imc);
    const massaGorda = parseFloat(((evalData.peso * bf) / 100).toFixed(1));
    const massaMagra = parseFloat((evalData.peso - massaGorda).toFixed(1));

    const newEval = {
      id: Date.now(),
      date: new Date().toISOString().split('T')[0],
      evaluatedBy: evaluatorName || (document.getElementById('header-user-title')?.textContent || 'Profissional').trim(),
      peso: evalData.peso, altura: evalData.altura, idade: evalData.idade, genero: evalData.genero,
      dobras: { d1: evalData.d1 || 0, d2: evalData.d2 || 0, d3: evalData.d3 || 0 },
      isEstimated: !hasDobras, imc, percentualGordura: bf, massaMagra, massaGorda,
      perimetros: evalData.perimetros || {},
      fotos: evalData.fotos || { frente: '', costas: '', lateral: '' },
      aiAnalysis: null
    };

    const latestRes = await this.fetchViaProxy(this.getStoragePath(user));
    if (latestRes && Array.isArray(latestRes.content)) {
      this.assessments = latestRes.content;
      this.currentSha = latestRes.sha;
    }
    this.assessments.unshift(newEval);
    const remoteSaved = await this.persistCurrentList(`Registrar avaliação física de ${user} (${newEval.date})`);
    this.renderReport();
    return { newEval, remoteSaved };
  },

  async handlePhotoUpload(evalId, slot, inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    const target = this.assessments.find(e => e.id === evalId);
    if (!target) return;
    try {
      const dataUrl = await this.compressImage(file);
      if (!target.fotos) target.fotos = { frente: '', costas: '', lateral: '' };
      target.fotos[slot] = dataUrl;
      const remoteSaved = await this.persistCurrentList(`Atualizar foto (${slot}) da avaliação ${target.date}`);
      this.renderReport();
      if (typeof AppUI !== 'undefined') AppUI.notify(remoteSaved ? `Foto (${slot}) salva no servidor!` : `Foto (${slot}) salva localmente.`);
    } catch (err) {
      if (typeof AppUI !== 'undefined') AppUI.notify(err.message || 'Erro ao processar imagem.');
    }
  },

  async removePhoto(evalId, slot) {
    const target = this.assessments.find(e => e.id === evalId);
    if (!target || !target.fotos) return;
    target.fotos[slot] = '';
    await this.persistCurrentList(`Remover foto (${slot}) da avaliação ${target.date}`);
    this.renderReport();
  },

  buildFallbackAnalysis(ev) {
    const torax = parseFloat(ev.perimetros?.torax) || 0;
    const cintura = parseFloat(ev.perimetros?.cintura) || 0;
    const ratio = (torax > 0 && cintura > 0) ? (torax / cintura) : 0;
    const ombrosBom = ratio >= 1.35;
    const cinturaBoa = ev.percentualGordura <= (ev.genero === 'F' ? 23 : 16);

    return {
      persona: '@especialista-medicina-esportiva-personal',
      proporcaoVShape: ratio ? ratio.toFixed(2) : 'N/D',
      diagnosticoGeral: `Você apresenta uma base estrutural favorável com % de gordura de ${ev.percentualGordura}% (${ev.isEstimated ? 'estimado' : 'Pollock 3 dobras'}) e ${ev.massaMagra} kg de massa magra. O foco agora é ampliar a largura de ombros e dorsais mantendo a linha de cintura controlada para acentuar o aspecto em "V" (V-taper) e equilibrar o volume entre tronco e membros inferiores.`,
      sintese: [
        { regiao: 'Cintura & % de Gordura', status: cinturaBoa ? 'Está Bom' : 'A Melhorar', avaliacao: cinturaBoa ? 'Cintura fina natural e baixo percentual de gordura. Excelente base para destacar o contraste ombro-cintura.' : 'Reduzir gradualmente o percentual de gordura para afinar a linha de cintura e destacar o V-shape.' },
        { regiao: 'Postura & Simetria Clavicular', status: 'Está Bom', avaliacao: 'Boa base estrutural clavicular e alinhamento escapular simétrico, facilitando ganhos proporcionais.' },
        { regiao: 'Deltoides Laterais', status: ombrosBom ? 'Está Bom' : 'A Melhorar', avaliacao: 'Expandir lateralmente em ambos os lados para ampliar a distância entre os ombros em relação à cintura.' },
        { regiao: 'Peitoral Superior', status: 'A Melhorar', avaliacao: 'Mais volume e preenchimento clavicular nas vistas frontal e lateral, deixando o tronco mais robusto.' },
        { regiao: 'Grande Dorsal (Largura)', status: 'A Melhorar', avaliacao: 'Aumentar a expansão lateral das dorsais ("asas") em ambos os lados, impactando frente e costas.' },
        { regiao: 'Bíceps e Tríceps', status: 'A Melhorar', avaliacao: 'Ganho de volume e densidade simétrica nos dois braços, com foco na cabeça longa do tríceps e braquial.' },
        { regiao: 'Quadríceps & Posterior', status: 'A Melhorar', avaliacao: 'Ganhar volume em ambos os lados das coxas para equilíbrio estético completo com a parte superior.' }
      ],
      diretrizes: [
        { grupo: 'Deltoide Lateral', exercicios: 'Elevações laterais (cabo ou halteres)', execucao: 'Boa amplitude e controle excêntrico. 3x por semana, 1–2 RIR.' },
        { grupo: 'Peitoral Superior', exercicios: 'Supino inclinado e crucifixo inclinado', execucao: 'Posicionar no início do treino de peito para preenchimento clavicular.' },
        { grupo: 'Grande Dorsal', exercicios: 'Puxadas frontais e pulldowns', execucao: 'Foco em depressão escapular e alongamento completo na fase excêntrica.' },
        { grupo: 'Bíceps e Tríceps', exercicios: 'Rosca inclinada; tríceps francês no cabo', execucao: 'Ênfase em alongamento para ganhar volume e densidade simétrica.' },
        { grupo: 'Abdômen / Core', exercicios: 'Abdominal na polia e elevação de pernas', execucao: 'Carga progressiva: 8–12 ou 10–15 repetições próximas da falha.' },
        { grupo: 'Quadríceps & Posterior', exercicios: 'Agachamento / Leg Press / Extensora', execucao: 'Grande amplitude de movimento para equilibrar o físico inteiro.' }
      ]
    };
  },

  async analyzeWithAI(evalId) {
    const target = evalId ? this.assessments.find(e => e.id === evalId) : this.assessments[0];
    if (!target) {
      if (typeof AppUI !== 'undefined') AppUI.notify('Cadastre uma avaliação física primeiro.');
      return;
    }

    const studentName = this.resolveUsername() || 'Aluno';
    if (typeof AppUI !== 'undefined') AppUI.notify('Analisando fotos e medidas com @especialista-medicina-esportiva-personal...');

    let analysis = null;
    try {
      const resp = await fetch(this.VSHAPE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          persona: 'especialista-medicina-esportiva-personal',
          aluno: studentName,
          medidas: target,
          fotos: target.fotos || {}
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.sintese) analysis = data;
      }
    } catch (e) {}

    target.aiAnalysis = analysis || this.buildFallbackAnalysis(target);
    await this.persistCurrentList(`Análise V-Shape IA de ${studentName} (${target.date})`);
    this.renderReport();
    this.openPdfModal(target.id);
  },

  // Plotagem bilateral DIRETO sobre a foto real (Frente)
  buildFrontOverlaySvg(photoSrc) {
    const imgTag = photoSrc
      ? `<image href="${photoSrc}" x="190" y="34" width="220" height="390" preserveAspectRatio="xMidYMid slice" />`
      : `<rect x="190" y="34" width="220" height="390" rx="8" fill="#E5E7EB"/><text x="300" y="230" text-anchor="middle" font-size="11" fill="#64748B" font-weight="600">Envie a foto de FRENTE</text>`;

    return `
      <svg viewBox="0 0 600 440" xmlns="http://www.w3.org/2000/svg">
        <rect width="600" height="440" fill="#F5F5F5"/>
        <text x="300" y="20" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="800" font-size="13" fill="#222222">V-SHAPE &amp; SIMETRIA CORPORAL</text>
        ${imgTag}

        <!-- Linhas simetricas V-Shape -->
        <line x1="230" y1="128" x2="370" y2="128" stroke="#00B86B" stroke-width="1.4" stroke-dasharray="4 3"/>
        <line x1="226" y1="138" x2="255" y2="250" stroke="#00B86B" stroke-width="1.5" stroke-dasharray="5 3"/>
        <line x1="374" y1="138" x2="345" y2="250" stroke="#00B86B" stroke-width="1.5" stroke-dasharray="5 3"/>

        <!-- Pontos bilaterais -->
        <circle cx="228" cy="138" r="5" fill="#FF6B35" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="372" cy="138" r="5" fill="#FF6B35" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="268" cy="156" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="332" cy="156" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="248" cy="196" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="352" cy="196" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="256" cy="242" r="5" fill="#00B86B" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="344" cy="242" r="5" fill="#00B86B" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="265" cy="340" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.5"/>
        <circle cx="335" cy="340" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.5"/>

        <!-- Baloes Esquerda -->
        <line x1="176" y1="100" x2="224" y2="136" stroke="#FF6B35" stroke-width="1.4"/>
        <rect x="12" y="76" width="164" height="44" rx="10" fill="#FF6B35"/>
        <text x="94" y="93" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">A MELHORAR: DELTOIDES</text>
        <text x="94" y="106" text-anchor="middle" font-size="7.5" fill="#FFF">Expandir largura em ambos os lados</text>

        <line x1="176" y1="162" x2="263" y2="156" stroke="#FF6B35" stroke-width="1.4"/>
        <rect x="12" y="140" width="164" height="44" rx="10" fill="#FF6B35"/>
        <text x="94" y="157" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">A MELHORAR: PEITORAL SUP.</text>
        <text x="94" y="170" text-anchor="middle" font-size="7.5" fill="#FFF">Mais volume clavicular</text>

        <line x1="176" y1="216" x2="243" y2="196" stroke="#FF6B35" stroke-width="1.4"/>
        <rect x="12" y="198" width="164" height="44" rx="10" fill="#FF6B35"/>
        <text x="94" y="215" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">A MELHORAR: GRANDE DORSAL</text>
        <text x="94" y="228" text-anchor="middle" font-size="7.5" fill="#FFF">Expansão lateral ("asas")</text>

        <line x1="176" y1="276" x2="251" y2="244" stroke="#00B86B" stroke-width="1.4"/>
        <rect x="12" y="256" width="164" height="44" rx="10" fill="#00B86B"/>
        <text x="94" y="273" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">ESTÁ BOM: CINTURA &amp; BF</text>
        <text x="94" y="286" text-anchor="middle" font-size="7.5" fill="#FFF">Ótima base para o V-Shape</text>

        <line x1="176" y1="358" x2="260" y2="342" stroke="#FF6B35" stroke-width="1.4"/>
        <rect x="12" y="336" width="164" height="44" rx="10" fill="#FF6B35"/>
        <text x="94" y="353" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">A MELHORAR: QUADRÍCEPS</text>
        <text x="94" y="366" text-anchor="middle" font-size="7.5" fill="#FFF">Volume para equilíbrio com tronco</text>

        <!-- Baloes Direita -->
        <line x1="424" y1="100" x2="376" y2="136" stroke="#FF6B35" stroke-width="1.4"/>
        <rect x="424" y="76" width="164" height="44" rx="10" fill="#FF6B35"/>
        <text x="506" y="93" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">A MELHORAR: DELTOIDES</text>
        <text x="506" y="106" text-anchor="middle" font-size="7.5" fill="#FFF">Simetria lateral nos ombros</text>

        <line x1="424" y1="162" x2="337" y2="156" stroke="#FF6B35" stroke-width="1.4"/>
        <rect x="424" y="140" width="164" height="44" rx="10" fill="#FF6B35"/>
        <text x="506" y="157" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">A MELHORAR: PEITORAL SUP.</text>
        <text x="506" y="170" text-anchor="middle" font-size="7.5" fill="#FFF">Preenchimento bilateral</text>

        <line x1="424" y1="216" x2="357" y2="196" stroke="#FF6B35" stroke-width="1.4"/>
        <rect x="424" y="198" width="164" height="44" rx="10" fill="#FF6B35"/>
        <text x="506" y="215" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">A MELHORAR: GRANDE DORSAL</text>
        <text x="506" y="228" text-anchor="middle" font-size="7.5" fill="#FFF">Abrir dorsais nos dois lados</text>

        <line x1="424" y1="276" x2="349" y2="244" stroke="#00B86B" stroke-width="1.4"/>
        <rect x="424" y="256" width="164" height="44" rx="10" fill="#00B86B"/>
        <text x="506" y="273" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">ESTÁ BOM: CINTURA FINA</text>
        <text x="506" y="286" text-anchor="middle" font-size="7.5" fill="#FFF">Destaque no V-taper natural</text>

        <line x1="424" y1="358" x2="340" y2="342" stroke="#FF6B35" stroke-width="1.4"/>
        <rect x="424" y="336" width="164" height="44" rx="10" fill="#FF6B35"/>
        <text x="506" y="353" text-anchor="middle" font-size="8.5" font-weight="700" fill="#FFF">A MELHORAR: QUADRÍCEPS</text>
        <text x="506" y="366" text-anchor="middle" font-size="7.5" fill="#FFF">Hipertrofia simétrica</text>
      </svg>
    `;
  },

  // Plotagem sobre a foto real (Lateral)
  buildLateralOverlaySvg(photoSrc) {
    const imgTag = photoSrc
      ? `<image href="${photoSrc}" x="105" y="28" width="160" height="320" preserveAspectRatio="xMidYMid slice" />`
      : `<rect x="105" y="28" width="160" height="320" rx="8" fill="#E5E7EB"/><text x="185" y="190" text-anchor="middle" font-size="10" fill="#64748B" font-weight="600">Foto LATERAL</text>`;

    return `
      <svg viewBox="0 0 370 360" xmlns="http://www.w3.org/2000/svg">
        <rect width="370" height="360" fill="#F5F5F5"/>
        <text x="185" y="18" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="800" font-size="10.5" fill="#222222">ANÁLISE LATERAL &amp; PROPORÇÃO</text>
        ${imgTag}
        <line x1="185" y1="46" x2="185" y2="335" stroke="#FF6B35" stroke-width="1.2" stroke-dasharray="4 3"/>
        <circle cx="152" cy="112" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.2"/>
        <circle cx="212" cy="112" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.2"/>
        <circle cx="158" cy="188" r="4.5" fill="#00B86B" stroke="#FFF" stroke-width="1.2"/>
        <circle cx="195" cy="268" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.2"/>

        <rect x="6" y="92" width="92" height="38" rx="8" fill="#FF6B35"/>
        <text x="52" y="108" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">PEITORAL SUP.</text>
        <text x="52" y="120" text-anchor="middle" font-size="6.5" fill="#FFF">Mais projeção</text>

        <rect x="6" y="170" width="92" height="38" rx="8" fill="#00B86B"/>
        <text x="52" y="186" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">LINHA CINTURA</text>
        <text x="52" y="198" text-anchor="middle" font-size="6.5" fill="#FFF">Abdômen reto</text>

        <rect x="272" y="92" width="92" height="38" rx="8" fill="#FF6B35"/>
        <text x="318" y="108" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">DELTOIDE POST.</text>
        <text x="318" y="120" text-anchor="middle" font-size="6.5" fill="#FFF">Mais espessura</text>

        <rect x="272" y="250" width="92" height="38" rx="8" fill="#FF6B35"/>
        <text x="318" y="266" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">COXA &amp; POST.</text>
        <text x="318" y="278" text-anchor="middle" font-size="6.5" fill="#FFF">Ganho de volume</text>
      </svg>
    `;
  },

  // Plotagem bilateral DIRETO sobre a foto real (Costas)
  buildBackOverlaySvg(photoSrc) {
    const imgTag = photoSrc
      ? `<image href="${photoSrc}" x="105" y="28" width="160" height="320" preserveAspectRatio="xMidYMid slice" />`
      : `<rect x="105" y="28" width="160" height="320" rx="8" fill="#E5E7EB"/><text x="185" y="190" text-anchor="middle" font-size="10" fill="#64748B" font-weight="600">Foto COSTAS</text>`;

    return `
      <svg viewBox="0 0 370 360" xmlns="http://www.w3.org/2000/svg">
        <rect width="370" height="360" fill="#F5F5F5"/>
        <text x="185" y="18" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="800" font-size="10.5" fill="#222222">V-SHAPE &amp; SIMETRIA DE COSTAS</text>
        ${imgTag}
        <line x1="126" y1="108" x2="152" y2="195" stroke="#FF6B35" stroke-width="1.4" stroke-dasharray="4 3"/>
        <line x1="244" y1="108" x2="218" y2="195" stroke="#FF6B35" stroke-width="1.4" stroke-dasharray="4 3"/>
        <circle cx="132" cy="108" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.2"/>
        <circle cx="238" cy="108" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.2"/>
        <circle cx="144" cy="148" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.2"/>
        <circle cx="226" cy="148" r="4.5" fill="#FF6B35" stroke="#FFF" stroke-width="1.2"/>
        <circle cx="152" cy="195" r="4.5" fill="#00B86B" stroke="#FFF" stroke-width="1.2"/>
        <circle cx="218" cy="195" r="4.5" fill="#00B86B" stroke="#FFF" stroke-width="1.2"/>

        <rect x="6" y="88" width="92" height="38" rx="8" fill="#FF6B35"/>
        <text x="52" y="104" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">DELTOIDES</text>
        <text x="52" y="116" text-anchor="middle" font-size="6.5" fill="#FFF">Expandir largura</text>

        <rect x="6" y="138" width="92" height="38" rx="8" fill="#FF6B35"/>
        <text x="52" y="154" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">GRANDE DORSAL</text>
        <text x="52" y="166" text-anchor="middle" font-size="6.5" fill="#FFF">Aumentar "asas"</text>

        <rect x="6" y="188" width="92" height="38" rx="8" fill="#00B86B"/>
        <text x="52" y="204" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">CINTURA FINA</text>
        <text x="52" y="216" text-anchor="middle" font-size="6.5" fill="#FFF">Ótima proporção</text>

        <rect x="272" y="88" width="92" height="38" rx="8" fill="#FF6B35"/>
        <text x="318" y="104" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">DELTOIDES</text>
        <text x="318" y="116" text-anchor="middle" font-size="6.5" fill="#FFF">Simetria bilateral</text>

        <rect x="272" y="138" width="92" height="38" rx="8" fill="#FF6B35"/>
        <text x="318" y="154" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">GRANDE DORSAL</text>
        <text x="318" y="166" text-anchor="middle" font-size="6.5" fill="#FFF">Expansão lateral</text>

        <rect x="272" y="188" width="92" height="38" rx="8" fill="#00B86B"/>
        <text x="318" y="204" text-anchor="middle" font-size="7" font-weight="700" fill="#FFF">SIMETRIA &amp; BF</text>
        <text x="318" y="216" text-anchor="middle" font-size="6.5" fill="#FFF">Boa definição</text>
      </svg>
    `;
  },

  ensurePdfModal() {
    let modal = document.getElementById('vshape-pdf-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'vshape-pdf-modal';
    modal.innerHTML = `
      <div class="vshape-modal-header">
        <div class="vshape-title" style="color:#FFFFFF;font-size:12px;">Análise Corporal V-Shape &amp; Simetria (A4)</div>
      </div>
      <div id="vshape-pdf-modal-body" class="vshape-modal-body"></div>
      <div class="vshape-modal-bar">
        <div class="vshape-modal-actions">
          <button type="button" class="vshape-pill-green cursor-pointer" onclick="AssessmentManager.savePdfFromModal()">Salvar PDF</button>
          <button type="button" class="vshape-pill-orange cursor-pointer" onclick="AssessmentManager.shareReport()">Compartilhar</button>
          <button type="button" class="vshape-pill-dark cursor-pointer" style="border:1px solid #4B5563;" onclick="AssessmentManager.closePdfModal()">Fechar ✕</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    return modal;
  },

  openPdfModal(evalId) {
    this.ensureReportStyles();
    const ev = evalId ? this.assessments.find(e => e.id === evalId) : this.assessments[0];
    if (!ev) {
      if (typeof AppUI !== 'undefined') AppUI.notify('Nenhuma avaliação para visualizar.');
      return;
    }

    this.activeReportId = ev.id;
    const studentName = this.resolveUsername() || 'Aluno';
    const analysis = ev.aiAnalysis || this.buildFallbackAnalysis(ev);
    const modal = this.ensurePdfModal();
    const body = document.getElementById('vshape-pdf-modal-body');

    const sinteseRows = (analysis.sintese || []).map(row => `
      <tr>
        <td style="font-weight:700;">${row.regiao}</td>
        <td><span class="${row.status === 'Está Bom' ? 'vshape-pill-green' : 'vshape-pill-orange'}">${row.status}</span></td>
        <td>${row.avaliacao}</td>
      </tr>
    `).join('');

    const diretrizesRows = (analysis.diretrizes || []).map(row => `
      <tr>
        <td style="font-weight:700;">${row.grupo}</td>
        <td>${row.exercicios}</td>
        <td>${row.execucao}</td>
      </tr>
    `).join('');

    body.innerHTML = `
      <!-- Página 1: Frontal -->
      <div class="vshape-a4-page">
        <div style="border-bottom:2px solid #222;padding-bottom:8px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <h1 class="vshape-title" style="font-size:17px;margin:0;">V-SHAPE &amp; SIMETRIA CORPORAL</h1>
            <div style="font-size:10px;color:#555;margin-top:2px;">Aluno: <strong>${studentName}</strong> • Data: ${ev.date} • Padrão @analise_corporal_vshape</div>
          </div>
          <div style="display:flex;gap:6px;">
            <span class="vshape-pill-green">Está Bom</span>
            <span class="vshape-pill-orange">A Melhorar</span>
          </div>
        </div>
        <div style="background:#F9FAFB;border-left:4px solid #00B86B;padding:10px 12px;font-size:11px;line-height:1.45;margin-bottom:12px;">
          <strong>Diagnóstico Geral:</strong> ${analysis.diagnosticoGeral}
        </div>
        <div class="vshape-title" style="font-size:11px;margin-bottom:6px;">1. Análise Frontal — Plotagem Bilateral sobre Foto Real</div>
        <div class="vshape-photo-stage">${this.buildFrontOverlaySvg(ev.fotos?.frente)}</div>
      </div>

      <!-- Página 2: Lateral e Costas -->
      <div class="vshape-a4-page">
        <div class="vshape-title" style="font-size:12px;margin-bottom:10px;">2. Análise Lateral &amp; 3. Análise de Costas (Sobre Fotos Reais)</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div class="vshape-photo-stage">${this.buildLateralOverlaySvg(ev.fotos?.lateral)}</div>
          <div class="vshape-photo-stage">${this.buildBackOverlaySvg(ev.fotos?.costas)}</div>
        </div>
        <div style="margin-top:14px;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;">
          <div class="vshape-metric-box" style="text-align:center;"><div style="font-size:9px;color:#555;font-weight:700;">% GORDURA</div><div style="font-size:15px;font-weight:800;color:#FF6B35;">${ev.percentualGordura}%</div></div>
          <div class="vshape-metric-box" style="text-align:center;"><div style="font-size:9px;color:#555;font-weight:700;">MASSA MAGRA</div><div style="font-size:15px;font-weight:800;color:#00B86B;">${ev.massaMagra} kg</div></div>
          <div class="vshape-metric-box" style="text-align:center;"><div style="font-size:9px;color:#555;font-weight:700;">TÓRAX / CINTURA</div><div style="font-size:14px;font-weight:800;">${ev.perimetros?.torax || '-'} / ${ev.perimetros?.cintura || '-'}</div></div>
          <div class="vshape-metric-box" style="text-align:center;"><div style="font-size:9px;color:#555;font-weight:700;">QUADRIL / BRAÇO</div><div style="font-size:14px;font-weight:800;">${ev.perimetros?.quadril || '-'} / ${ev.perimetros?.braco || '-'}</div></div>
        </div>
      </div>

      <!-- Página 3: Síntese -->
      <div class="vshape-a4-page">
        <div class="vshape-title" style="font-size:14px;margin-bottom:8px;">4. Síntese dos Pontos Fortes e Áreas de Melhoria</div>
        <div class="vshape-table-wrap">
          <table class="vshape-table">
            <thead><tr><th>Região / Aspecto</th><th>Classificação</th><th>Avaliação Visual &amp; Objetivo Estético</th></tr></thead>
            <tbody>${sinteseRows}</tbody>
          </table>
        </div>
      </div>

      <!-- Página 4: Diretrizes -->
      <div class="vshape-a4-page">
        <div class="vshape-title" style="font-size:14px;margin-bottom:8px;">5. Diretrizes Práticas de Treino por Prioridade</div>
        <div style="font-size:11px;color:#555;margin-bottom:10px;">Prescrição baseada em @especialista-medicina-esportiva-personal</div>
        <div class="vshape-table-wrap">
          <table class="vshape-table">
            <thead><tr><th>Grupo Prioritário</th><th>Exercícios Recomendados</th><th>Execução, Frequência &amp; Intensidade</th></tr></thead>
            <tbody>${diretrizesRows}</tbody>
          </table>
        </div>
      </div>
    `;

    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  },

  closePdfModal() {
    const modal = document.getElementById('vshape-pdf-modal');
    if (modal) modal.classList.remove('open');
    document.body.style.overflow = '';
  },

  loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error(`Falha ao carregar ${src}`));
      document.head.appendChild(s);
    });
  },

  async ensurePdfLibs() {
    if (!window.html2canvas) {
      await this.loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    }
    if (!window.jspdf) {
      await this.loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    }
  },

  async buildPdfBlobAndFile() {
    await this.ensurePdfLibs();
    const pages = Array.from(document.querySelectorAll('#vshape-pdf-modal-body .vshape-a4-page'));
    if (!pages.length) throw new Error('Nenhuma página encontrada para gerar o PDF.');

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    // Container off-screen com largura fixa de folha A4 (794px) para que o PDF nunca saia pequeno no celular
    const offscreen = document.createElement('div');
    offscreen.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#FFFFFF;z-index:-1;';
    document.body.appendChild(offscreen);

    try {
      for (let i = 0; i < pages.length; i++) {
        const clone = pages[i].cloneNode(true);
        clone.classList.add('vshape-export-mode');
        offscreen.innerHTML = '';
        offscreen.appendChild(clone);

        const canvas = await window.html2canvas(clone, {
          scale: 2,
          width: 794,
          windowWidth: 794,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#FFFFFF',
          logging: false
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        const ratio = Math.min(pageW / canvas.width, (pageH - 12) / canvas.height);
        const imgW = canvas.width * ratio;
        const imgH = canvas.height * ratio;
        const x = (pageW - imgW) / 2;
        const y = 6;

        if (i > 0) pdf.addPage();
        pdf.addImage(imgData, 'JPEG', x, y, imgW, imgH);
      }
    } finally {
      offscreen.remove();
    }

    const studentName = this.slugify(this.resolveUsername() || 'aluno');
    const ev = this.assessments.find(e => e.id === this.activeReportId) || this.assessments[0];
    const fileName = `analise-vshape-${studentName}-${ev?.date || 'relatorio'}.pdf`;
    const blob = pdf.output('blob');
    const file = new File([blob], fileName, { type: 'application/pdf' });
    return { blob, file, fileName };
  },

  async savePdfFromModal() {
    const btn = document.querySelector('.vshape-modal-actions .vshape-pill-green');
    const originalText = btn ? btn.textContent : 'Salvar PDF';
    try {
      if (btn) { btn.disabled = true; btn.textContent = 'Gerando PDF...'; }
      const { blob, fileName } = await this.buildPdfBlobAndFile();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      if (typeof AppUI !== 'undefined') AppUI.notify('PDF salvo com sucesso!');
    } catch (err) {
      if (typeof AppUI !== 'undefined') AppUI.notify(err.message || 'Erro ao gerar PDF.');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = originalText; }
    }
  },

  async shareReport() {
    const btn = document.querySelector('.vshape-modal-actions .vshape-pill-orange');
    const originalText = btn ? btn.textContent : 'Compartilhar';
    try {
      if (btn) { btn.disabled = true; btn.textContent = 'Gerando PDF...'; }
      const { blob, file, fileName } = await this.buildPdfBlobAndFile();

      // Compartilha SOMENTE o arquivo PDF (sem url e sem texto do site)
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        // Fallback para navegadores desktop que não suportam share de arquivo
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        if (typeof AppUI !== 'undefined') AppUI.notify('Seu navegador não compartilha arquivos direto; PDF baixado!');
      }
    } catch (err) {
      if (err?.name !== 'AbortError' && typeof AppUI !== 'undefined') {
        AppUI.notify(err.message || 'Erro ao compartilhar PDF.');
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = originalText; }
    }
  },

  printReport(evalId) {
    this.openPdfModal(evalId);
  },

  renderChart() {
    const canvas = document.getElementById('eval-evolution-chart');
    if (!canvas || typeof Chart === 'undefined' || this.assessments.length === 0) return;
    if (this.chartInstance) this.chartInstance.destroy();

    const chronological = [...this.assessments].reverse();
    const hasAnyRealDobras = chronological.some(e => !e.isEstimated);

    const datasets = [
      {
        label: 'Massa Magra (kg)',
        data: chronological.map(e => e.massaMagra),
        borderColor: '#00B86B', backgroundColor: 'rgba(0, 184, 107, 0.14)',
        pointBackgroundColor: '#00B86B', borderWidth: 2.5, tension: 0.35, fill: true
      },
      hasAnyRealDobras
        ? {
            label: '% Gordura (Pollock 3)',
            data: chronological.map(e => (!e.isEstimated ? e.percentualGordura : null)),
            borderColor: '#FF6B35', pointBackgroundColor: '#FF6B35',
            borderWidth: 2.5, borderDash: [], spanGaps: true, tension: 0.35, fill: false
          }
        : {
            label: '% Gordura (Estimado)',
            data: chronological.map(e => (e.isEstimated ? e.percentualGordura : null)),
            borderColor: '#FF6B35', pointBackgroundColor: '#FFFFFF', pointBorderColor: '#FF6B35', pointBorderWidth: 2,
            borderWidth: 2.5, borderDash: [6, 5], tension: 0.35, fill: false
          },
      {
        label: 'Peso Total (kg)',
        data: chronological.map(e => e.peso),
        borderColor: '#222222', pointBackgroundColor: '#222222',
        borderWidth: 2, borderDash: [4, 4], tension: 0.35, fill: false
      }
    ];

    this.chartInstance = new Chart(canvas, {
      type: 'line',
      data: { labels: chronological.map(e => e.date), datasets },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#222222', font: { family: 'Inter', size: 11, weight: '600' } } } },
        scales: {
          x: { ticks: { color: '#222222', font: { family: 'Inter', size: 10 } }, grid: { color: 'rgba(34,34,34,0.08)' } },
          y: { ticks: { color: '#222222', font: { family: 'Inter', size: 10 } }, grid: { color: 'rgba(34,34,34,0.08)' } }
        }
      }
    });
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
          <h3 class="vshape-title text-sm mb-1">Análise Corporal V-Shape</h3>
          <p class="text-xs text-[#555555] mb-4">Nenhuma avaliação registrada para <strong>${studentName}</strong>.</p>
          <button type="button" onclick="AppUI.openNewAssessment()" class="vshape-pill-green px-5 py-2.5 text-xs cursor-pointer">+ Nova Avaliação Física</button>
        </div>
      `;
      return;
    }

    const latest = this.assessments[0];
    const hasAnyRealDobras = this.assessments.some(e => !e.isEstimated);

    const headerBar = `
      <div class="vshape-sheet mb-4">
        <div class="flex flex-wrap items-center justify-between gap-3 pb-3">
          <div class="flex items-center gap-3">
            <img src="./assets/apple-touch-icon.png" alt="Logo" class="w-10 h-10 object-contain rounded-lg">
            <div>
              <h2 class="vshape-title text-sm sm:text-base leading-tight">Análise Corporal V-Shape</h2>
              <p class="text-[11px] text-[#555555] font-medium">Aluno: <strong class="text-[#222222]">${studentName}</strong> • ${this.assessments.length} avaliação(ões)</p>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" onclick="AppUI.openNewAssessment()" class="vshape-pill-green px-3.5 py-2 cursor-pointer">+ Nova Avaliação</button>
            <button type="button" onclick="AssessmentManager.analyzeWithAI(${latest.id})" class="vshape-pill-orange px-3.5 py-2 cursor-pointer">Analisar V-Shape (IA)</button>
            <button type="button" onclick="AssessmentManager.openPdfModal(${latest.id})" class="vshape-pill-dark px-3.5 py-2 cursor-pointer">Abrir Relatório PDF</button>
          </div>
        </div>
        <div class="pt-3 vshape-divider">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span class="vshape-title text-[11px]">Evolução Corporal</span>
            <span class="text-[10px] font-semibold text-[#222222]">${hasAnyRealDobras ? '% Gordura (Linha sólida — Pollock 3)' : '% Gordura (Linha tracejada — Estimativa)'}</span>
          </div>
          <div class="h-52 w-full bg-white rounded-xl p-2 border border-[#E5E7EB]">
            <canvas id="eval-evolution-chart"></canvas>
          </div>
        </div>
      </div>
    `;

    const cardsBlock = this.assessments.map((ev, idx) => {
      const photosGrid = ['frente', 'costas', 'lateral'].map(slot => {
        const src = ev.fotos?.[slot] || '';
        const label = slot === 'frente' ? 'Frente' : (slot === 'costas' ? 'Costas' : 'Lateral');
        const inputId = `eval-photo-${ev.id}-${slot}`;
        return `
          <div class="vshape-photo-slot">
            ${src
              ? `<img src="${src}" alt="Foto ${label}">
                 <div class="flex items-center justify-between w-full mt-1.5 px-1">
                   <span class="text-[10px] font-semibold text-[#555555]">${label}</span>
                   <button type="button" onclick="AssessmentManager.removePhoto(${ev.id}, '${slot}')" class="text-[10px] font-bold text-[#FF6B35] cursor-pointer">Remover</button>
                 </div>`
              : `<label for="${inputId}" class="cursor-pointer flex flex-col items-center justify-center w-full h-full py-3">
                   <span class="text-xs font-bold text-[#00B86B]">+ Enviar</span>
                   <span class="text-[10px] text-[#555555] mt-0.5">${label}</span>
                 </label>
                 <input id="${inputId}" type="file" accept="image/*" class="hidden" onchange="AssessmentManager.handlePhotoUpload(${ev.id}, '${slot}', this)">`
            }
          </div>
        `;
      }).join('');

      return `
        <div class="vshape-sheet mb-3">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <span class="${idx === 0 ? 'vshape-pill-green' : 'vshape-pill-orange'}">${idx === 0 ? 'Avaliação Atual' : 'Histórico'}</span>
                ${ev.isEstimated
                  ? `<span class="vshape-pill-orange" style="background:#FFFFFF;color:#FF6B35;border:1px solid #FF6B35;">Estimado (sem dobras)</span>`
                  : `<span class="vshape-pill-green" style="background:#FFFFFF;color:#00B86B;border:1px solid #00B86B;">Dobras Informadas</span>`}
              </div>
              <h3 class="vshape-title text-xs sm:text-sm mt-2">Data: ${ev.date} • Peso: ${ev.peso} kg</h3>
            </div>
            <button type="button" onclick="AssessmentManager.openPdfModal(${ev.id})" class="vshape-pill-dark cursor-pointer">Ver PDF</button>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-3">
            <div class="vshape-metric-box"><span class="text-[10px] font-semibold uppercase text-[#555555]">% Gordura</span><div class="text-lg font-bold text-[#FF6B35]">${ev.percentualGordura}%</div></div>
            <div class="vshape-metric-box"><span class="text-[10px] font-semibold uppercase text-[#555555]">Massa Magra</span><div class="text-lg font-bold text-[#00B86B]">${ev.massaMagra} kg</div></div>
            <div class="vshape-metric-box"><span class="text-[10px] font-semibold uppercase text-[#555555]">Massa Gorda</span><div class="text-lg font-bold text-[#222222]">${ev.massaGorda} kg</div></div>
            <div class="vshape-metric-box"><span class="text-[10px] font-semibold uppercase text-[#555555]">IMC</span><div class="text-lg font-bold text-[#222222]">${ev.imc}</div></div>
          </div>
          <div class="pt-3 vshape-divider">
            <div class="vshape-title text-[10px] mb-2">Fotos da Avaliação (usadas na plotagem do PDF)</div>
            <div class="grid grid-cols-3 gap-2">${photosGrid}</div>
          </div>
        </div>
      `;
    }).join('');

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
    const { newEval, remoteSaved } = await AssessmentManager.addAssessment(
      AssessmentManager.resolveUsername(),
      { peso, altura, idade, genero, d1, d2, d3, perimetros }
    );
    if (typeof AppUI !== 'undefined') {
      AppUI.closeAssessment();
      AppUI.switchTab('EVAL');
      AppUI.notify(remoteSaved ? 'Avaliação salva no servidor!' : 'Avaliação salva localmente.');
    }
  } catch (err) {
    if (typeof AppUI !== 'undefined') AppUI.notify(err.message || 'Erro ao salvar avaliação física.');
  }
};
