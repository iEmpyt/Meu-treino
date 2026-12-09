/**
 * Modulo de Avaliacao Fisica (Pollock 3 Dobras) e Graficos Chart.js
 */

const AssessmentManager = {
  assessments: [],
  chartInstance: null,

  calculatePollock3(gender, age, d1, d2, d3) {
    const sum3 = d1 + d2 + d3;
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

  async loadAssessments(username) {
    const res = await GithubStorage.fetchFile(`assessments/${username.toLowerCase()}_eval.json`);
    this.assessments = res && Array.isArray(res.content) ? res.content : [];
    this.renderReport();
  },

  async addAssessment(username, evalData, evaluatorName) {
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
      evaluatedBy: evaluatorName || 'Profissional',
      peso: evalData.peso,
      altura: evalData.altura,
      idade: evalData.idade,
      genero: evalData.genero,
      imc,
      percentualGordura: bf,
      massaMagra,
      massaGorda,
      perimetros: evalData.perimetros
    };

    const latestRes = await GithubStorage.fetchFile(`assessments/${username.toLowerCase()}_eval.json`);
    if (latestRes && Array.isArray(latestRes.content)) {
      this.assessments = latestRes.content;
    }

    this.assessments.unshift(newEval);
    await GithubStorage.putFile(`assessments/${username.toLowerCase()}_eval.json`, this.assessments);
    this.renderReport();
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
            borderColor: '#84CC16',
            backgroundColor: 'rgba(132, 204, 22, 0.18)',
            pointBackgroundColor: '#A3E635',
            borderWidth: 3,
            tension: 0.35,
            fill: true
          },
          {
            label: '% Gordura (BF)',
            data: fatPctData,
            borderColor: '#E040FB',
            backgroundColor: 'rgba(224, 64, 251, 0.15)',
            pointBackgroundColor: '#F5D0FE',
            borderWidth: 3,
            tension: 0.35,
            fill: false
          },
          {
            label: 'Peso Total (kg)',
            data: weightData,
            borderColor: '#00D2FF',
            pointBackgroundColor: '#67E8F9',
            borderWidth: 2.5,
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
            labels: { color: '#E2E8F0', font: { size: 11, weight: 'bold' } }
          }
        },
        scales: {
          x: {
            ticks: { color: '#94A3B8', font: { size: 10, weight: 'bold' } },
            grid: { color: 'rgba(255,255,255,0.08)' }
          },
          y: {
            ticks: { color: '#94A3B8', font: { size: 10, weight: 'bold' } },
            grid: { color: 'rgba(255,255,255,0.08)' }
          }
        }
      }
    });
  },

  renderReport() {
    const container = document.getElementById('assessment-content');
    if (!container) return;

    if (this.assessments.length === 0) {
      container.innerHTML = `
        <div class="luminous-card rounded-2xl p-8 text-center">
          <i data-lucide="activity" class="w-9 h-9 text-brandViolet mx-auto mb-2.5"></i>
          <p class="text-sm font-black text-white">Nenhuma avaliação física registrada</p>
          <p class="text-xs text-slate-300 mt-1">O professor ou fisioterapeuta pode registrar a primeira avaliação no menu lateral.</p>
        </div>
      `;
      if (window.lucide) lucide.createIcons();
      return;
    }

    const chartBlock = `
      <div class="luminous-card rounded-2xl p-4">
        <div class="flex items-center justify-between mb-3">
          <span class="text-xs font-black uppercase tracking-wider text-violet-300">Evolução Corporal</span>
          <span class="text-[11px] font-bold text-slate-300">${this.assessments.length} registro(s)</span>
        </div>
        <div class="h-52 w-full">
          <canvas id="eval-evolution-chart"></canvas>
        </div>
      </div>
    `;

    const cardsBlock = this.assessments.map((ev, idx) => `
      <div class="luminous-card rounded-2xl p-4">
        <div class="flex items-start justify-between mb-3.5">
          <div>
            <span class="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-gradient-to-r from-violet-500/30 to-fuchsia-500/30 text-violet-200 border border-violet-400/50">${idx === 0 ? 'AVALIAÇÃO ATUAL' : 'HISTÓRICO'}</span>
            <h3 class="text-sm font-black text-white mt-2">Data: ${ev.date} • Peso: ${ev.peso} kg</h3>
            <p class="text-[11px] text-slate-300 font-semibold">Avaliador: ${ev.evaluatedBy || 'Sistema'}</p>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
          <div class="bg-surface/95 border border-white/15 rounded-xl p-2.5">
            <span class="block text-[10px] font-extrabold uppercase text-slate-300">% Gordura</span>
            <span class="text-base font-black text-fuchsia-300">${ev.percentualGordura}%</span>
          </div>
          <div class="bg-surface/95 border border-white/15 rounded-xl p-2.5">
            <span class="block text-[10px] font-extrabold uppercase text-slate-300">Massa Magra</span>
            <span class="text-base font-black text-lime-300">${ev.massaMagra} kg</span>
          </div>
          <div class="bg-surface/95 border border-white/15 rounded-xl p-2.5">
            <span class="block text-[10px] font-extrabold uppercase text-slate-300">Massa Gorda</span>
            <span class="text-base font-black text-cyan-300">${ev.massaGorda} kg</span>
          </div>
          <div class="bg-surface/95 border border-white/15 rounded-xl p-2.5">
            <span class="block text-[10px] font-extrabold uppercase text-slate-300">IMC</span>
            <span class="text-base font-black text-white">${ev.imc}</span>
          </div>
        </div>

        <div class="text-[10px] font-black uppercase tracking-wider text-slate-300 mb-2">Perímetros Corporais</div>
        <div class="grid grid-cols-4 gap-2">
          <div class="bg-surface/95 border border-white/15 rounded-xl p-2 text-center">
            <span class="block text-[10px] text-slate-300 font-bold">Tórax</span>
            <span class="text-xs font-black text-white">${ev.perimetros.torax || '-'} cm</span>
          </div>
          <div class="bg-surface/95 border border-white/15 rounded-xl p-2 text-center">
            <span class="block text-[10px] text-slate-300 font-bold">Cintura</span>
            <span class="text-xs font-black text-white">${ev.perimetros.cintura || '-'} cm</span>
          </div>
          <div class="bg-surface/95 border border-white/15 rounded-xl p-2 text-center">
            <span class="block text-[10px] text-slate-300 font-bold">Quadril</span>
            <span class="text-xs font-black text-white">${ev.perimetros.quadril || '-'} cm</span>
          </div>
          <div class="bg-surface/95 border border-white/15 rounded-xl p-2 text-center">
            <span class="block text-[10px] text-slate-300 font-bold">Braço</span>
            <span class="text-xs font-black text-white">${ev.perimetros.braco || '-'} cm</span>
          </div>
        </div>
      </div>
    `).join('');

    container.innerHTML = chartBlock + cardsBlock;
    this.renderChart();
    if (window.lucide) lucide.createIcons();
  }
};
