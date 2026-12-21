/**
 * Inicializador da Aplicacao, Wake Lock (Tela Sempre Ligada) e Roteador de Modulos
 */

let selectedTargetUser = localStorage.getItem('selected_target_user') || 'Gabriel';
let toastTimeout = null;

function showToast(msg) {
  const banner = document.getElementById('toast-banner');
  const text = document.getElementById('toast-message');
  if (!banner || !text) return;

  text.innerText = msg;
  banner.classList.remove('hidden');
  banner.classList.add('flex');

  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    banner.classList.add('hidden');
    banner.classList.remove('flex');
  }, 3500);
}

/**
 * Gerenciador de Tela Sempre Ligada (Screen Wake Lock API)
 */
const WakeLockManager = {
  sentinel: null,
  enabled: localStorage.getItem('keep_screen_awake') === 'true',

  init() {
    this.updateUI();
    if (this.enabled) {
      this.request(true);
      const resumeOnFirstTap = () => {
        if (this.enabled && !this.sentinel) this.request(true);
        document.removeEventListener('pointerdown', resumeOnFirstTap);
      };
      document.addEventListener('pointerdown', resumeOnFirstTap, { once: true });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.enabled) {
        this.request(true);
      }
    });
  },

  async request(silent = false) {
    if (!('wakeLock' in navigator)) {
      this.enabled = false;
      localStorage.setItem('keep_screen_awake', 'false');
      this.updateUI('Não suportado neste aparelho');
      if (!silent) showToast('Bloqueio de tela não suportado neste navegador.');
      return false;
    }

    try {
      if (this.sentinel) return true;
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => {
        this.sentinel = null;
        this.updateUI();
      });
      this.updateUI();
      if (!silent) showToast('Tela sempre ligada: ATIVADA');
      return true;
    } catch (err) {
      this.sentinel = null;
      this.updateUI();
      if (!silent) showToast('Não foi possível manter a tela ligada.');
      return false;
    }
  },

  async release(silent = false) {
    if (this.sentinel) {
      try {
        await this.sentinel.release();
      } catch (e) {}
      this.sentinel = null;
    }
    this.updateUI();
    if (!silent) showToast('Tela sempre ligada: DESATIVADA');
  },

  async toggle() {
    this.enabled = !this.enabled;
    localStorage.setItem('keep_screen_awake', this.enabled ? 'true' : 'false');
    if (this.enabled) {
      await this.request(false);
    } else {
      await this.release(false);
    }
  },

  updateUI(customText = null) {
    const toggle = document.getElementById('wake-lock-toggle');
    const knob = document.getElementById('wake-lock-knob');
    const status = document.getElementById('wake-lock-status');
    if (!toggle || !knob || !status) return;

    if (this.enabled) {
      toggle.classList.remove('bg-white/15');
      toggle.classList.add('bg-emerald-500');
      knob.classList.remove('translate-x-0');
      knob.classList.add('translate-x-5');
      status.innerText = customText || 'Ativada (tela não apaga)';
      status.classList.remove('text-slate-400');
      status.classList.add('text-emerald-400');
    } else {
      toggle.classList.remove('bg-emerald-500');
      toggle.classList.add('bg-white/15');
      knob.classList.remove('translate-x-5');
      knob.classList.add('translate-x-0');
      status.innerText = customText || 'Desativada';
      status.classList.remove('text-emerald-400');
      status.classList.add('text-slate-400');
    }
  }
};

document.addEventListener('DOMContentLoaded', async () => {
  if (window.lucide) lucide.createIcons();
  WakeLockManager.init();
  await initApp();
});

async function initApp() {
  const statusEl = document.getElementById('github-status');
  statusEl.innerText = 'Verificando cofre...';

  const users = await AuthManager.loadUsers();

  if (!users || users.length === 0) {
    document.getElementById('admin-setup-modal').style.display = 'flex';
    statusEl.innerText = 'Aguardando criação do cofre';
    return;
  }

  if (!users.some(u => u.username === selectedTargetUser)) {
    selectedTargetUser = users[0].username;
    localStorage.setItem('selected_target_user', selectedTargetUser);
  }

  const session = AuthManager.getSession();
  updateUIForSession(session, users);
  renderProfilesList(users);

  await loadSelectedUser(selectedTargetUser);
}

async function confirmAdminSetup() {
  const username = document.getElementById('setup-admin-user').value.trim();
  const pass = document.getElementById('setup-admin-pass').value;
  const confirm = document.getElementById('setup-admin-pass-confirm').value;

  if (!username || !pass) {
    showToast('Preencha o nome de usuário e a senha Master.');
    return;
  }
  if (pass !== confirm) {
    showToast('As senhas digitadas não coincidem.');
    return;
  }

  try {
    const users = await AuthManager.setupInitialAdmin(username, pass);
    selectedTargetUser = username;
    localStorage.setItem('selected_target_user', selectedTargetUser);

    document.getElementById('admin-setup-modal').style.display = 'none';
    updateUIForSession(AuthManager.getSession(), users);
    renderProfilesList(users);
    await loadSelectedUser(selectedTargetUser);
    showToast('Senha criptografada e gravada em system/users_config.json.');
  } catch (e) {
    showToast(e.message);
  }
}

function updateUIForSession(session, users = []) {
  const roleBadge = document.getElementById('header-role-badge');
  const adminSec = document.getElementById('admin-actions-section');
  const profSec = document.getElementById('prof-actions-section');
  const loginSec = document.getElementById('login-section');
  const btnAddEx = document.getElementById('btn-add-ex');
  const btnFaceId = document.getElementById('btn-faceid-login');

  const hasBiometricRegistered = Array.isArray(users) && users.some(u => u.biometricKey && u.biometricKey.credentialId);
  if (btnFaceId) {
    btnFaceId.style.display = hasBiometricRegistered ? 'flex' : 'none';
  }

  if (!session) {
    roleBadge.innerText = 'ALUNO';
    adminSec.style.display = 'none';
    profSec.style.display = 'none';
    loginSec.style.display = 'block';
    btnAddEx.style.display = 'none';
    if (window.lucide) lucide.createIcons();
    return;
  }

  roleBadge.innerText = session.role.toUpperCase();
  loginSec.style.display = 'none';

  if (session.role === 'admin') {
    adminSec.style.display = 'block';
    profSec.style.display = 'none';
    btnAddEx.style.display = 'flex';
  } else if (session.role === 'professor' || session.role === 'fisioterapeuta') {
    adminSec.style.display = 'none';
    profSec.style.display = 'block';
    btnAddEx.style.display = 'flex';
  } else {
    adminSec.style.display = 'none';
    profSec.style.display = 'none';
    btnAddEx.style.display = 'none';
  }
  if (window.lucide) lucide.createIcons();
}

function renderProfilesList(users) {
  const container = document.getElementById('profiles-container');
  if (!container) return;
  container.innerHTML = '';

  const session = AuthManager.getSession();
  const visibleUsers = session ? users : users.filter(u => u.username === selectedTargetUser);

  visibleUsers.forEach(u => {
    const isActive = u.username === selectedTargetUser;
    const div = document.createElement('div');
    div.className = `flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-extrabold cursor-pointer transition ${
      isActive
        ? 'bg-brandCyan/15 border-brandCyan/55 text-white'
        : 'bg-white/5 border-white/12 text-slate-300 hover:border-white/25'
    }`;
    div.innerHTML = `<span>${u.username}</span><span class="text-[10px] uppercase tracking-wider opacity-85">${u.role}</span>`;
    div.onclick = () => selectUserProfile(u.username);
    container.appendChild(div);
  });
}

async function selectUserProfile(username) {
  const session = AuthManager.getSession();
  if (username !== selectedTargetUser && !session) {
    showToast('Autentique-se para trocar de perfil.');
    return;
  }

  selectedTargetUser = username;
  localStorage.setItem('selected_target_user', selectedTargetUser);
  toggleDrawer();

  const users = await AuthManager.loadUsers();
  renderProfilesList(users);
  await loadSelectedUser(username);
}

async function loadSelectedUser(username) {
  const statusEl = document.getElementById('github-status');
  const titleEl = document.getElementById('header-user-title');
  if (titleEl) titleEl.innerText = username;
  statusEl.innerText = 'Sincronizando dados...';

  try {
    await WorkoutManager.loadUserWorkout(username);

    if (typeof AssessmentManager !== 'undefined' && AssessmentManager.loadAssessments) {
      await AssessmentManager.loadAssessments(username);
    }

    statusEl.innerText = 'Conectado e sincronizado';
  } catch (err) {
    console.error('Erro na sincronização:', err);
    statusEl.innerText = `Erro: ${err.message}`;
    showToast(`Falha ao sincronizar: ${err.message}`);
  }
}

function switchTab(tabKey) {
  document.querySelectorAll('.nav-pill').forEach(btn => btn.classList.remove('active'));
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));

  const activeBtn = document.querySelector(`.nav-pill[data-target="${tabKey}"]`);
  if (activeBtn) activeBtn.classList.add('active');

  const scrollContainer = document.getElementById('app-scroll-container');
  if (scrollContainer) scrollContainer.scrollTop = 0;

  const root = document.documentElement;
  const bottomBar = document.getElementById('bottom-save-bar');
  const kpiStrip = document.getElementById('workout-kpi-strip');

  if (tabKey === 'EVAL') {
    root.style.setProperty('--accent-active', 'var(--accent-eval)');
    root.style.setProperty('--accent-pair', 'var(--accent-eval-pair)');
    root.style.setProperty('--accent-glow', 'var(--accent-eval-glow)');
    root.style.setProperty('--accent-glow-strong', 'rgba(139, 92, 246, 0.45)');
    document.getElementById('view-workout').style.display = 'none';
    document.getElementById('view-assessment').classList.add('active');
    bottomBar.style.display = 'none';
    kpiStrip.style.display = 'none';
    AssessmentManager.renderChart();
  } else {
    if (tabKey === 'A') {
      root.style.setProperty('--accent-active', 'var(--accent-a)');
      root.style.setProperty('--accent-pair', 'var(--accent-a-pair)');
      root.style.setProperty('--accent-glow', 'var(--accent-a-glow)');
      root.style.setProperty('--accent-glow-strong', 'rgba(0, 210, 255, 0.45)');
    }
    if (tabKey === 'B') {
      root.style.setProperty('--accent-active', 'var(--accent-b)');
      root.style.setProperty('--accent-pair', 'var(--accent-b-pair)');
      root.style.setProperty('--accent-glow', 'var(--accent-b-glow)');
      root.style.setProperty('--accent-glow-strong', 'rgba(224, 64, 251, 0.45)');
    }
    if (tabKey === 'C') {
      root.style.setProperty('--accent-active', 'var(--accent-c)');
      root.style.setProperty('--accent-pair', 'var(--accent-c-pair)');
      root.style.setProperty('--accent-glow', 'var(--accent-c-glow)');
      root.style.setProperty('--accent-glow-strong', 'rgba(132, 204, 22, 0.45)');
    }

    document.getElementById('view-assessment').classList.remove('active');
    document.getElementById('view-workout').style.display = 'block';
    kpiStrip.style.display = 'grid';
    WorkoutManager.currentTab = tabKey;
    document.getElementById(`tab-${tabKey}`).classList.add('active');
    WorkoutManager.renderCurrentTab();
    bottomBar.style.display = 'block';
  }
}

async function performLogin() {
  const user = document.getElementById('login-username').value.trim();
  const pass = document.getElementById('login-password').value;
  if (!user || !pass) return;

  try {
    const session = await AuthManager.authenticate(user, pass);
    if (session) {
      document.getElementById('login-username').value = '';
      document.getElementById('login-password').value = '';
      const users = await AuthManager.loadUsers();
      updateUIForSession(session, users);
      renderProfilesList(users);
      WorkoutManager.renderCurrentTab();
      toggleDrawer();
      showToast(`Sessão iniciada: ${session.username}`);
    } else {
      showToast('Usuário ou senha inválidos.');
    }
  } catch (e) {
    showToast(e.message);
  }
}

async function registerBiometricDevice() {
  const session = AuthManager.getSession();
  if (!session) return;

  try {
    await AuthManager.registerPasskey(session.username);
    const users = await AuthManager.loadUsers();
    updateUIForSession(session, users);
    showToast('Face ID vinculado e salvo no arquivo criptografado.');
  } catch (e) {
    showToast(e.message || 'Não foi possível ativar o Face ID.');
  }
}

async function performBiometricLogin() {
  try {
    const session = await AuthManager.authenticateWithPasskey();
    const users = await AuthManager.loadUsers();
    updateUIForSession(session, users);
    renderProfilesList(users);
    WorkoutManager.renderCurrentTab();
    toggleDrawer();
    showToast(`Autenticado via Face ID: ${session.username}`);
  } catch (e) {
    showToast(e.message || 'Falha na leitura facial.');
  }
}

async function lockSession() {
  AuthManager.lockSession();
  const users = await AuthManager.loadUsers();
  updateUIForSession(null, users);
  renderProfilesList(users);
  WorkoutManager.renderCurrentTab();
  toggleDrawer();
  showToast('Sessão bloqueada em modo Aluno.');
}

function openRegisterUserModal(type) {
  const session = AuthManager.getSession();
  if (!session) return;

  document.getElementById('reg-username').value = '';
  document.getElementById('reg-password').value = '';
  document.getElementById('reg-specialty').value = '';

  const roleSelect = document.getElementById('reg-role');
  roleSelect.value = 'aluno';

  if (type === 'prof' && session.role === 'admin') {
    document.getElementById('register-modal-title').innerText = 'Cadastrar Profissional';
    document.getElementById('reg-role-container').style.display = 'block';
    roleSelect.value = 'professor';
  } else {
    document.getElementById('register-modal-title').innerText = 'Cadastrar Novo Aluno';
    document.getElementById('reg-role-container').style.display = 'none';
  }

  onRoleSelectChange();
  document.getElementById('register-user-modal').style.display = 'flex';
}

function closeRegisterUserModal() {
  document.getElementById('register-user-modal').style.display = 'none';
}

function onRoleSelectChange() {
  const role = document.getElementById('reg-role').value;
  const spec = document.getElementById('reg-specialty-container');
  spec.style.display = (role === 'professor' || role === 'fisioterapeuta') ? 'block' : 'none';
}

async function confirmRegisterUser() {
  const session = AuthManager.getSession();
  if (!session) return;

  const username = document.getElementById('reg-username').value.trim();
  const password = document.getElementById('reg-password').value;
  let role = document.getElementById('reg-role').value;
  const specialty = document.getElementById('reg-specialty').value.trim();

  if (session.role !== 'admin') role = 'aluno';

  try {
    await AuthManager.registerUser({
      username,
      role,
      specialty,
      password,
      creatorRole: session.role,
      creatorName: session.username
    });
    closeRegisterUserModal();
    const users = await AuthManager.loadUsers();
    renderProfilesList(users);
    showToast(`Senha de ${username} gravada com AES-256 em users_config.json.`);
  } catch (e) {
    showToast(e.message);
  }
}

function openNewAssessmentModal() {
  const session = AuthManager.getSession();
  if (!session || session.role === 'aluno') return;
  document.getElementById('assessment-modal').style.display = 'flex';
}

function closeAssessmentModal() {
  document.getElementById('assessment-modal').style.display = 'none';
}

async function confirmSaveAssessment() {
  const session = AuthManager.getSession();
  const evalData = {
    peso: parseFloat(document.getElementById('eval-peso').value),
    altura: parseFloat(document.getElementById('eval-altura').value),
    idade: parseInt(document.getElementById('eval-idade').value || 30),
    genero: document.getElementById('eval-genero').value,
    d1: parseFloat(document.getElementById('eval-d1').value || 0),
    d2: parseFloat(document.getElementById('eval-d2').value || 0),
    d3: parseFloat(document.getElementById('eval-d3').value || 0),
    perimetros: {
      torax: parseFloat(document.getElementById('eval-torax').value || 0),
      cintura: parseFloat(document.getElementById('eval-cintura').value || 0),
      quadril: parseFloat(document.getElementById('eval-quadril').value || 0),
      braco: parseFloat(document.getElementById('eval-braco').value || 0)
    }
  };

  try {
    await AssessmentManager.addAssessment(selectedTargetUser, evalData, session ? session.username : 'Admin');
    closeAssessmentModal();
    switchTab('EVAL');
    showToast('Avaliação física salva com sucesso.');
  } catch (e) {
    showToast(e.message);
  }
}

function openAddModal() {
  const session = AuthManager.getSession();
  if (!session || session.role === 'aluno') {
    showToast('Desbloqueie o painel no menu ☰ para adicionar exercícios.');
    return;
  }

  if (!['A', 'B', 'C'].includes(WorkoutManager.currentTab)) {
    switchTab('A');
  }

  document.getElementById('add-modal-title').innerText = `Adicionar ao Treino ${WorkoutManager.currentTab}`;
  document.getElementById('new-ex-name').value = '';
  document.getElementById('new-ex-weight').value = '';
  document.getElementById('new-ex-reps').value = '8-12';
  document.getElementById('add-modal').style.display = 'flex';
}

async function confirmAddExercise() {
  const nameInput = document.getElementById('new-ex-name');
  const weightInput = document.getElementById('new-ex-weight');
  const repsInput = document.getElementById('new-ex-reps');
  const btn = document.getElementById('btn-confirm-add-ex');

  const name = nameInput.value.trim();
  const weight = weightInput.value.trim();
  const reps = repsInput.value.trim();

  if (!name) {
    showToast('Digite o nome do exercício.');
    nameInput.focus();
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerText = 'Salvando...';
  }

  try {
    closeAddModal();
    await WorkoutManager.addExercise(name, weight, reps, selectedTargetUser);
    showToast('Exercício adicionado e salvo na ficha.');
  } catch (e) {
    showToast(`Adicionado na tela, mas falhou ao sincronizar: ${e.message}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = 'Adicionar à Ficha';
    }
  }
}

function closeAddModal() {
  document.getElementById('add-modal').style.display = 'none';
}

function openSwapModal(tabKey, index) {
  const session = AuthManager.getSession();
  if (!session || session.role === 'aluno') return;

  WorkoutManager.activeSwapTarget = { tabKey, index };
  const item = WorkoutManager.workoutData[tabKey][index];
  const group = item.group || 'costas';
  const options = WorkoutManager.exerciseBank[group] || WorkoutManager.exerciseBank.costas;

  document.getElementById('swap-title').innerText = `Substituir: ${item.name}`;
  const listContainer = document.getElementById('swap-options-list');
  listContainer.innerHTML = '';

  options.forEach(opt => {
    const div = document.createElement('div');
    div.className = 'p-3.5 rounded-xl bg-white/5 border border-white/15 text-xs font-extrabold text-white hover:border-brandCyan/60 cursor-pointer transition';
    div.innerText = opt;
    div.onclick = () => {
      WorkoutManager.workoutData[tabKey][index].name = opt;
      WorkoutManager.renderCurrentTab();
      closeSwapModal();
      showToast('Exercício substituído.');
    };
    listContainer.appendChild(div);
  });

  document.getElementById('swap-modal').style.display = 'flex';
}

function closeSwapModal() {
  document.getElementById('swap-modal').style.display = 'none';
}

async function saveBaseTemplate() {
  const statusEl = document.getElementById('github-status');
  try {
    if (statusEl) statusEl.innerText = 'Salvando ficha base...';
    await WorkoutManager.saveBaseTemplate(selectedTargetUser);
    if (statusEl) statusEl.innerText = 'Ficha base atualizada';
    showToast(`Ficha Base salva para ${selectedTargetUser}.`);
  } catch (e) {
    if (statusEl) statusEl.innerText = 'Erro ao salvar ficha';
    showToast(`Falha ao salvar ficha: ${e && e.message ? e.message : 'erro desconhecido'}`);
  }
}

async function saveDailyWorkout() {
  try {
    document.getElementById('github-status').innerText = 'Registrando treino...';
    await WorkoutManager.saveDailyWorkout(selectedTargetUser);
    document.getElementById('github-status').innerText = 'Treino registrado';
    showToast('Treino do dia registrado no histórico.');
  } catch (e) {
    document.getElementById('github-status').innerText = 'Conectado e sincronizado';
    showToast(e.message);
  }
}

function toggleDrawer() {
  document.getElementById('drawer-overlay').classList.toggle('active');
}

function openCalendarModal() {
  WorkoutManager.calendarDate = new Date();
  WorkoutManager.renderCalendar();
  document.getElementById('calendar-modal').style.display = 'flex';
}

function closeCalendarModal() {
  document.getElementById('calendar-modal').style.display = 'none';
}
