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
        showToast('Descanso finalizado. Próxima série.');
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

    this.workoutData[this.currentTab].forEach((item, index) => {
      const card = document.createElement('div');
      card.className = 'bg-card/80 backdrop-blur-md border border-white/10 rounded-2xl p-4 shadow-xl transition hover:border-white/20';
      card.innerHTML = `
        <div class="flex items-start justify-between gap-2 mb-3.5">
          <div class="flex items-center gap-2.5">
            <span class="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-slate-300">0${index + 1}</span>
            <div>
              <span class="block text-[10px] font-bold uppercase tracking-wider text-slate-400">${item.group || 'exercício'}</span>
              <h3 class="text-sm font-bold text-white leading-snug">${item.name}</h3>
            </div>
          </div>

          <div class="flex items-center gap-1 shrink-0">
            <button onclick="WorkoutManager.move(${index}, -1)" title="Subir" class="w-7 h-7 rounded-lg bg-surface border border-white/10 text-slate-400 hover:text-white flex items-center justify-center">
              <i data-lucide="chevron-up" class="w-3.5 h-3.5"></i>
            </button>
            <button onclick="WorkoutManager.move(${index}, 1)" title="Descer" class="w-7 h-7 rounded-lg bg-surface border border-white/10 text-slate-400 hover:text-white flex items-center justify-center">
              <i data-lucide="chevron-down" class="w-3.5 h-3.5"></i>
            </button>
            ${isEditAllowed ? `
              <button onclick="openSwapModal('${this.currentTab}', ${index})" title="Substituir" class="w-7 h-7 rounded-lg bg-surface border border-white/10 text-slate-400 hover:text-sky-400 flex items-center justify-center">
                <i data-lucide="repeat" class="w-3.5 h-3.5"></i>
              </button>
              <button onclick="WorkoutManager.remove(${index})" title="Excluir" class="w-7 h-7 rounded-lg bg-surface border border-white/10 text-red-400 hover:bg-red-500/15 flex items-center justify-center">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            ` : ''}
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2.5 mb-3.5">
          <div class="bg-surface/90 border border-white/10 rounded-xl p-2.5">
            <span class="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">Carga</span>
            <div class="flex items-center justify-between">
              <button onclick="WorkoutManager.adjustVal(${index}, 'weight', -1)" class="w-7 h-7 rounded-lg bg-element border border-white/10 text-white font-bold flex items-center justify-center active:scale-90 transition">-</button>
              <span onclick="WorkoutManager.editWeight(${index})" title="Toque para digitar" class="text-xs font-extrabold text-white cursor-pointer px-1">${item.weight}</span>
              <button onclick="WorkoutManager.adjustVal(${index}, 'weight', 1)" class="w-7 h-7 rounded-lg bg-element border border-white/10 text-white font-bold flex items-center justify-center active:scale-90 transition">+</button>
            </div>
          </div>

          <div class="bg-surface/90 border border-white/10 rounded-xl p-2.5">
            <span class="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">Reps Meta</span>
            <div class="flex items-center justify-between">
              <button onclick="WorkoutManager.adjustVal(${index}, 'reps', -1)" class="w-7 h-7 rounded-lg bg-element border border-white/10 text-white font-bold flex items-center justify-center active:scale-90 transition">-</button>
              <span class="text-xs font-extrabold text-white px-1">${item.reps}</span>
              <button onclick="WorkoutManager.adjustVal(${index}, 'reps', 1)" class="w-7 h-7 rounded-lg bg-element border border-white/10 text-white font-bold flex items-center justify-center active:scale-90 transition">+</button>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap gap-2 pt-3 border-t border-white/10">
          ${item.done.map((isDone, setIdx) => `
            <div class="set-pill ${isDone ? 'done-' + this.currentTab : ''}" onclick="WorkoutManager.toggleSet(${index}, ${setIdx})">
              Série ${setIdx + 1}
            </div>
          `).join('')}
        </div>
      `;
      container.appendChild(card);
    });

    this.updateStats();
    if (window.lucide) lucide.createIcons();
  },

  toggleSet(index, setIdx) {
    const newState = !this.workoutData[this.currentTab][index].done[setIdx];
    this.workoutData[this.currentTab][index].done[setIdx] = newState;
    if (newState) this.startRestTimer(60);
    this.renderCurrentTab();
  },

  adjustVal(index, field, delta) {
    let current = this.workoutData[this.currentTab][index][field];
    let num = parseFloat(current) || 0;
    let next = Math.max(1, num + delta);
    this.workoutData[this.currentTab][index][field] = field === 'weight'
      ? (current.includes('kg/lado') ? `${next} kg/lado` : `${next} kg`)
      : `${next}`;
    this.renderCurrentTab();
  },

  editWeight(index) {
    const current = this.workoutData[this.currentTab][index].weight;
    const input = prompt("Digite a carga exata:", current);
    if (input !== null && input.trim() !== '') {
      this.workoutData[this.currentTab][index].weight = input.trim();
      this.renderCurrentTab();
    }
  },

  move(index, dir) {
    const target = index + dir;
    if (target < 0 || target >= this.workoutData[this.currentTab].length) return;
    const temp = this.workoutData[this.currentTab][index];
    this.workoutData[this.currentTab][index] = this.workoutData[this.currentTab][target];
    this.workoutData[this.currentTab][target] = temp;
    this.renderCurrentTab();
  },

  addExercise(name, weight, reps) {
    let group = 'costas';
    if (this.currentTab === 'B') group = 'peito';
    if (this.currentTab === 'C') group = 'pernas';

    this.workoutData[this.currentTab].push({
      id: Date.now(),
      name,
      group,
      weight: weight || '10 kg',
      reps: reps || '8-12',
      done: [false, false, false]
    });
    this.renderCurrentTab();
  },

  remove(index) {
    this.workoutData[this.currentTab].splice(index, 1);
    this.renderCurrentTab();
  },

  async saveBaseTemplate(username) {
    const cleanTemplate = JSON.parse(JSON.stringify(this.workoutData));
    ['A', 'B', 'C'].forEach(tab => {
      cleanTemplate[tab].forEach(ex => {
        ex.done = ex.done.map(() => false);
      });
    });
    await GithubStorage.putFile(`templates/${username.toLowerCase()}_template.json`, cleanTemplate);
  },

  async saveDailyWorkout(username) {
    const today = new Date().toISOString().split('T')[0];
    let completed = [];

    ['A', 'B', 'C'].forEach(tabKey => {
      this.workoutData[tabKey].forEach(ex => {
        const doneSets = ex.done.filter(Boolean).length;
        if (doneSets > 0) {
          completed.push({
            tab: tabKey,
            name: ex.name,
            weight: ex.weight,
            reps: ex.reps,
            setsDone: doneSets,
            totalSets: ex.done.length
          });
        }
        ex.done = ex.done.map(() => false);
      });
    });

    if (completed.length === 0) {
      throw new Error('Marque ao menos uma série como concluída!');
    }

    const latestHistRes = await GithubStorage.fetchFile(`history/${username.toLowerCase()}_history.json`);
    if (latestHistRes && latestHistRes.content) {
      this.workoutHistory = latestHistRes.content;
    }

    if (!Array.isArray(this.workoutHistory[today])) {
      this.workoutHistory[today] = [];
    }
    this.workoutHistory[today] = this.workoutHistory[today].concat(completed);

    await GithubStorage.putFile(`history/${username.toLowerCase()}_history.json`, this.workoutHistory);
    this.renderCurrentTab();
  },

  renderCalendar() {
    const container = document.getElementById('calendar-container');
    const details = document.getElementById('day-details');
    if (!container || !details) return;

    details.innerHTML = '';
    container.innerHTML = '';

    const year = this.calendarDate.getFullYear();
    const month = this.calendarDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const monthName = this.calendarDate.toLocaleString('pt-BR', { month: 'long' }).toUpperCase();

    let html = `
      <div class="flex items-center justify-between mb-3">
        <button onclick="WorkoutManager.changeMonth(-1)" class="px-3 py-1.5 rounded-xl bg-card border border-white/10 text-xs font-bold text-slate-200">&lt;</button>
        <span class="text-xs font-extrabold tracking-wider text-white">${monthName} ${year}</span>
        <button onclick="WorkoutManager.changeMonth(1)" class="px-3 py-1.5 rounded-xl bg-card border border-white/10 text-xs font-bold text-slate-200">&gt;</button>
      </div>
      <div class="grid grid-cols-7 gap-1.5 text-center">
    `;

    ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].forEach(d => {
      html += `<div class="text-[10px] font-extrabold text-slate-500 pb-1">${d}</div>`;
    });

    for (let i = 0; i < firstDay; i++) {
      html += `<div class="calendar-cell empty"></div>`;
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const monthStr = String(month + 1).padStart(2, '0');
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${year}-${monthStr}-${dayStr}`;

      const trained = this.workoutHistory[dateStr] && this.workoutHistory[dateStr].length > 0 ? 'trained' : '';
      html += `<div class="calendar-cell ${trained}" onclick="WorkoutManager.showDayDetails('${dateStr}')">${day}</div>`;
    }

    html += '</div>';
    container.innerHTML = html;
  },

  changeMonth(delta) {
    this.calendarDate.setMonth(this.calendarDate.getMonth() + delta);
    this.renderCalendar();
  },

  showDayDetails(dateStr) {
    const details = document.getElementById('day-details');
    const logs = this.workoutHistory[dateStr];

    if (!logs || logs.length === 0) {
      details.innerHTML = `<p class="text-xs text-slate-500">Nenhum treino registrado em ${dateStr}.</p>`;
      return;
    }

    let html = `<h4 class="text-xs font-extrabold text-white mb-2">Treinos realizados em ${dateStr}:</h4><div class="space-y-2">`;
    logs.forEach(log => {
      html += `
        <div class="p-3 rounded-xl bg-card border border-white/10 text-xs">
          <div class="font-bold text-white">[Treino ${log.tab}] ${log.name}</div>
          <div class="text-slate-400 mt-0.5">Carga: ${log.weight} • Séries: ${log.setsDone}/${log.totalSets}</div>
        </div>
      `;
    });
    html += '</div>';

    details.innerHTML = html;
  }
};