/**
 * Modulo de Prescricao, Execucao de Treinos, Cronometro e Calendario
 */

const WorkoutManager = {
  currentTab: 'A',
  workoutData: null,
  workoutHistory: {},
  calendarDate: new Date(),
  activeSwapTarget: null,
  restSeconds: 0,
  restInterval: null,

  focusLabels: {
    A: 'Costas / Bíceps',
    B: 'Peito / Tríceps',
    C: 'Pernas / Ombros'
  },

  badgeColors: {
    A: 'text-cyan-300 border-cyan-400/40 bg-cyan-400/15',
    B: 'text-fuchsia-300 border-fuchsia-400/40 bg-fuchsia-400/15',
    C: 'text-lime-300 border-lime-400/40 bg-lime-400/15'
  },

  exerciseBank: {
    costas: [
      "Puxada Frontal Aberta", "Remada Baixa Triângulo", "Puxada Fechada Supinada",
      "Remada Curvada com Barra", "Crucifixo Inverso", "Puxada Articulada", "Pulldown na Polia"
    ],
    biceps: [
      "Rosca Scott Barra W", "Rosca Direta Barra", "Rosca Martelo com Halteres",
      "Rosca 45° no Banco", "Rosca Concentrada"
    ],
    peito: [
      "Supino Reto Barra", "Supino Inclinado Máquina", "Peck Deck (Crucifixo)",
      "Supino Reto com Halteres", "Flexão de Braço"
    ],
    triceps: [
      "Tríceps Pulley", "Tríceps Corda", "Tríceps Testa com Barra W", "Tríceps Francês com Halter"
    ],
    pernas: [
      "Leg Press 45°", "Cadeira Extensora", "Mesa Flexora",
      "Agachamento Livre com Barra", "Agachamento Hack"
    ],
    ombros: [
      "Desenvolvimento Máquina", "Elevação Lateral com Halteres",
      "Remada Alta na Polia", "Desenvolvimento Arnold"
    ]
  },

  getDefaultTemplate() {
    return {
      A: [
        { id: 1, name: "Puxada Frontal Aberta", group: "costas", weight: "40 kg", reps: "8-12", done: [false, false, false] },
        { id: 2, name: "Remada Baixa Triângulo", group: "costas", weight: "15 kg", reps: "8-12", done: [false, false, false] },
        { id: 3, name: "Puxada Fechada Supinada", group: "costas", weight: "40 kg", reps: "8-12", done: [false, false, false] },
        { id: 4, name: "Remada Curvada com Barra", group: "costas", weight: "15 kg", reps: "8-12", done: [false, false, false] },
        { id: 5, name: "Crucifixo Inverso", group: "costas", weight: "25 kg", reps: "8-12", done: [false, false, false] },
        { id: 6, name: "Rosca Scott Barra W", group: "biceps", weight: "10 kg/lado", reps: "8-12", done: [false, false, false] },
        { id: 7, name: "Rosca Direta Barra", group: "biceps", weight: "10 kg/lado", reps: "8-12", done: [false, false, false] },
        { id: 8, name: "Rosca Martelo com Halteres", group: "biceps", weight: "10 kg/lado", reps: "8-12", done: [false, false, false] }
      ],
      B: [
        { id: 1, name: "Supino Reto Barra", group: "peito", weight: "16 kg/lado", reps: "8-12", done: [false, false, false] },
        { id: 2, name: "Supino Inclinado Máquina", group: "peito", weight: "25 kg", reps: "8-12", done: [false, false, false] },
        { id: 3, name: "Peck Deck (Crucifixo)", group: "peito", weight: "35 kg", reps: "8-12", done: [false, false, false] },
        { id: 4, name: "Tríceps Pulley", group: "triceps", weight: "25 kg", reps: "8-12", done: [false, false, false] },
        { id: 5, name: "Tríceps Corda", group: "triceps", weight: "20 kg", reps: "8-12", done: [false, false, false] },
        { id: 6, name: "Tríceps Testa com Barra W", group: "triceps", weight: "8 kg/lado", reps: "8-12", done: [false, false, false] }
      ],
      C: [
        { id: 1, name: "Leg Press 45°", group: "pernas", weight: "130 kg", reps: "8-12", done: [false, false, false] },
        { id: 2, name: "Cadeira Extensora", group: "pernas", weight: "50 kg", reps: "8-12", done: [false, false, false] },
        { id: 3, name: "Mesa Flexora", group: "pernas", weight: "50 kg", reps: "8-12", done: [false, false, false] },
        { id: 4, name: "Desenvolvimento Máquina", group: "ombros", weight: "15 kg", reps: "8-12", done: [false, false, false] },
        { id: 5, name: "Elevação Lateral com Halteres", group: "ombros", weight: "6 kg/halter", reps: "8-12", done: [false, false, false] }
      ]
    };
  },

  async loadUserWorkout(username) {
    const tplRes = await GithubStorage.fetchFile(`templates/${username.toLowerCase()}_template.json`);
    this.workoutData = tplRes && tplRes.content ? tplRes.content : this.getDefaultTemplate();

    const histRes = await GithubStorage.fetchFile(`history/${username.toLowerCase()}_history.json`);
    this.workoutHistory = histRes && histRes.content ? histRes.content : {};

    this.renderCurrentTab();
  },

  updateStats() {
    const list = this.workoutData ? (this.workoutData[this.currentTab] || []) : [];
    let totalSets = 0;
    let doneSets = 0;
    let totalVolume = 0;

    list.forEach(ex => {
      const completedCount = ex.done.filter(Boolean).length;
      totalSets += ex.done.length;
      doneSets += completedCount;

      const weightNum = parseFloat(ex.weight) || 0;
      const repsNum = parseFloat(ex.reps) || 10;
      totalVolume += completedCount * weightNum * repsNum;
    });

    const pct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;
    const circumference = 113.1;
    const offset = circumference - (pct / 100) * circumference;

    const circle = document.getElementById('progress-circle');
    const text = document.getElementById('progress-text');
    const setsEl = document.getElementById('stat-sets');
    const volEl = document.getElementById('stat-volume');
    const focusEl = document.getElementById('stat-focus');

    if (circle) circle.style.strokeDashoffset = offset;
    if (text) text.innerText = `${pct}%`;
    if (setsEl) setsEl.innerText = `${doneSets}/${totalSets} séries`;
    if (volEl) volEl.innerText = `${Math.round(totalVolume).toLocaleString('pt-BR')} kg`;
    if (focusEl) focusEl.innerText = this.focusLabels[this.currentTab] || 'Geral';
  },

  startRestTimer(seconds = 60) {
    this.restSeconds = seconds;
    const pill = document.getElementById('rest-timer-pill');
    if (pill) {
      pill.classList.remove('hidden');
      pill.classList.add('flex');
    }
    this.updateRestDisplay();

    if (this.restInterval) clearInterval(this.restInterval);
    this.restInterval = setInterval(() => {
      this.restSeconds--;
      if (this.restSeconds <= 0) {
        clearInterval(this.restInterval);
        if (pill) {
          pill.classList.add('hidden');
          pill.classList.remove('flex');
        }
        showToast('Descanso finalizado. Próxima série!');
      } else {
        this.updateRestDisplay();
      }
    }, 1000);
  },

  addRestTime(extra) {
    this.restSeconds += extra;
    this.updateRestDisplay();
  },

  updateRestDisplay() {
    const disp = document.getElementById('rest-timer-display');
    if (!disp) return;
    const m = String(Math.floor(this.restSeconds / 60)).padStart(2, '0');
    const s = String(this.restSeconds % 60).padStart(2, '0');
    disp.innerText = `${m}:${s}`;
  },

  renderCurrentTab() {
    const container = document.getElementById(`list-${this.currentTab}`);
    if (!container || !this.workoutData) return;
    container.innerHTML = '';

    const session = AuthManager.getSession();
    const isEditAllowed = session && (session.role === 'admin' || session.role === 'professor' || session.role === 'fisioterapeuta');
    const badgeClass = this.badgeColors[this.currentTab] || this.badgeColors.A;

    this.workoutData[this.currentTab].forEach((item, index) => {
      const allDone = item.done.every(Boolean);
      const card = document.createElement('div');
      card.className = `luminous-card rounded-2xl p-4 transition-all ${
        allDone ? 'ring-1 ring-white/30' : ''
      }`;
      card.innerHTML = `
        <div class="flex items-start justify-between gap-2 mb-3.5">
          <div class="flex items-start gap-2.5 min-w-0">
            <span class="font-mono text-[11px] font-black px-2 py-0.5 mt-0.5 rounded-lg border ${badgeClass} shrink-0">0${index + 1}</span>
            <div class="min-w-0">
              <span class="block text-[10px] font-extrabold uppercase tracking-wider accent-text-active">${item.group || 'exercício'}</span>
              <h3 class="text-sm font-extrabold text-white leading-snug line-clamp-2">${item.name}</h3>
            </div>
          </div>

          <div class="flex items-center gap-1 shrink-0">
            <button onclick="WorkoutManager.move(${index}, -1)" title="Subir" class="w-7 h-7 rounded-lg bg-surface border border-white/15 text-slate-300 hover:text-white flex items-center justify-center active:scale-90">
              <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
            </button>
            <button onclick="WorkoutManager.move(${index}, 1)" title="Descer" class="w-7 h-7 rounded-lg bg-surface border border-white/15 text-slate-300 hover:text-white flex items-center justify-center active:scale-90">
              <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
            </button>
            ${isEditAllowed ? `
              <button onclick="openSwapModal('${this.currentTab}',${index})" title="Substituir" class="w-7 h-7 rounded-lg bg-surface border border-white/15 text-slate-300 hover:text-brandCyan flex items-center justify-center active:scale-90">
                <i data-lucide="repeat" class="w-3.5 h-3.5"></i>
              </button>
              <button onclick="WorkoutManager.remove(\${index})" title="Excluir" class="w-7 h-7 rounded-lg bg-surface border border-white/15 text-
