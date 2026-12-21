/**
 * js/importar-ficha.js
 * Importação segura em lote de Ficha de Treino Semanal (.json)
 * Compatível com WeeklyWorkoutManager (SEG-DOM e legado ABC)
 */
(() => {
  'use strict';

  const DAYS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB', 'DOM'];
  const LEGACY_KEYS = ['A', 'B', 'C'];
  const MAX_FILE_SIZE_BYTES = 1024 * 1024; // 1 MB
  const MAX_EXERCISES_PER_DAY = 30;
  const MAX_SETS = 20;

  function notify(msg) {
    if (typeof AppUI !== 'undefined' && typeof AppUI.notify === 'function') {
      AppUI.notify(msg);
      return;
    }
    if (typeof showToast === 'function') {
      showToast(msg);
      return;
    }
    alert(msg);
  }

  function cleanWeight(val) {
    if (val === null || val === undefined) return '';
    const str = String(val).trim();
    if (!str || str.toLowerCase() === 'livre') return '';
    return str.replace(/\s*kg$/i, '').replace(',', '.').replace(/[^\d.]/g, '').trim();
  }

  function sanitizeVideoUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed) return '';
    if (/^(https?:\/\/|\.\/|assets\/)/i.test(trimmed)) {
      return trimmed;
    }
    return '';
  }

  function sanitizeExercise(raw, index, day) {
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Item ${index + 1} do dia ${day} não é um objeto válido.`);
    }

    const name = String(raw.name || raw.nome || raw.exercise || raw.title || '').trim();
    if (!name) {
      throw new Error(`Exercício ${index + 1} do dia ${day} está sem nome.`);
    }

    let sets = Number(raw.sets || raw.seriesCount || (Array.isArray(raw.series) ? raw.series.length : 0)) || 3;
    if (!Number.isFinite(sets) || sets < 1) sets = 1;
    if (sets > MAX_SETS) sets = MAX_SETS;
    sets = Math.round(sets);

    const reps = String(raw.reps || raw.repeticoes || raw.rep || '8-12').trim().slice(0, 32) || '8-12';
    const baseWeight = cleanWeight(raw.weight ?? raw.carga ?? raw.load ?? '');

    let setWeights = [];
    if (Array.isArray(raw.setWeights) && raw.setWeights.length > 0) {
      setWeights = Array.from({ length: sets }, (_, i) => cleanWeight(raw.setWeights[i] ?? baseWeight));
    } else if (Array.isArray(raw.series) && raw.series.length > 0) {
      setWeights = Array.from({ length: sets }, (_, i) => {
        const s = raw.series[i];
        return cleanWeight((s && typeof s === 'object') ? (s.weight ?? s.carga ?? baseWeight) : baseWeight);
      });
    } else {
      setWeights = Array.from({ length: sets }, () => baseWeight);
    }

    const tags = Array.isArray(raw.tags)
      ? raw.tags.map(t => String(t || '').trim().slice(0, 48)).filter(Boolean).slice(0, 10)
      : [];

    const substitutes = Array.isArray(raw.substitutes)
      ? raw.substitutes.map(s => String(s || '').trim().slice(0, 80)).filter(Boolean).slice(0, 10)
      : [];

    return {
      name: name.slice(0, 120),
      sets,
      reps,
      weight: baseWeight,
      setWeights,
      videoUrl: sanitizeVideoUrl(raw.videoUrl || raw.video || ''),
      substitutes,
      completedSets: [],
      tags
    };
  }

  function normalizeImportedPlan(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('O JSON precisa ser um objeto com os dias da semana (ex: {"SEG": [...], "TER": [...]}).');
    }

    const src = parsed.workouts || parsed.plan || parsed.days || parsed;
    const plan = {
      SEG: [], TER: [], QUA: [], QUI: [], SEX: [], SAB: [], DOM: [],
      A: [], B: [], C: []
    };

    let hasWeekly = false;
    let totalExercises = 0;

    DAYS.forEach(day => {
      if (Array.isArray(src[day])) {
        if (src[day].length > MAX_EXERCISES_PER_DAY) {
          throw new Error(`O dia ${day} excede o limite de ${MAX_EXERCISES_PER_DAY} exercícios.`);
        }
        plan[day] = src[day].map((ex, i) => sanitizeExercise(ex, i, day));
        if (plan[day].length > 0) hasWeekly = true;
        totalExercises += plan[day].length;
      }
    });

    LEGACY_KEYS.forEach(key => {
      if (Array.isArray(src[key])) {
        if (src[key].length > MAX_EXERCISES_PER_DAY) {
          throw new Error(`O treino ${key} excede o limite de ${MAX_EXERCISES_PER_DAY} exercícios.`);
        }
        plan[key] = src[key].map((ex, i) => sanitizeExercise(ex, i, key));
        totalExercises += plan[key].length;
      }
    });

    // Converte automaticamente fichas no formato legado A/B/C para SEG-SAB
    if (!hasWeekly && (plan.A.length || plan.B.length || plan.C.length)) {
      plan.SEG = JSON.parse(JSON.stringify(plan.A));
      plan.TER = JSON.parse(JSON.stringify(plan.B));
      plan.QUA = JSON.parse(JSON.stringify(plan.C));
      plan.QUI = JSON.parse(JSON.stringify(plan.A));
      plan.SEX = JSON.parse(JSON.stringify(plan.B));
      plan.SAB = JSON.parse(JSON.stringify(plan.C));
      plan.DOM = [];
    }

    const weeklyTotal = DAYS.reduce((acc, d) => acc + plan[d].length, 0);
    if (weeklyTotal === 0 && totalExercises === 0) {
      throw new Error('Nenhum exercício válido encontrado no arquivo JSON.');
    }

    return { plan, weeklyTotal };
  }

  function applyPlanToWorkspace(importedPlan, mode) {
    if (typeof WeeklyWorkoutManager === 'undefined') {
      throw new Error('WeeklyWorkoutManager não está carregado nesta página.');
    }

    const targetPlan = WeeklyWorkoutManager.getPlan();
    if (!targetPlan) {
      throw new Error('Não foi possível acessar a ficha atual.');
    }

    DAYS.forEach(day => {
      if (mode === 'merge') {
        const existing = Array.isArray(targetPlan[day]) ? targetPlan[day] : [];
        targetPlan[day] = existing.concat(importedPlan[day]);
      } else {
        targetPlan[day] = importedPlan[day];
      }
    });

    LEGACY_KEYS.forEach(key => {
      if (importedPlan[key].length > 0 || mode === 'replace') {
        targetPlan[key] = importedPlan[key];
      }
    });

    const user = WeeklyWorkoutManager.getTargetUsername();
    if (user) {
      const slug = WeeklyWorkoutManager.slugifyUser(user);
      localStorage.setItem(`weekly_workout_${slug}`, JSON.stringify(targetPlan));
    }

    WeeklyWorkoutManager.renderAllDays();
    const badge = document.getElementById('unsaved-workout-badge');
    if (badge) badge.style.display = 'flex';
  }

  async function handleFileSelected(file) {
    if (!file) return;

    if (file.size > MAX_FILE_SIZE_BYTES) {
      notify('Arquivo muito grande. O limite é 1 MB.');
      return;
    }

    const isJson = file.type === 'application/json' || /\.json$/i.test(file.name);
    if (!isJson) {
      notify('Selecione um arquivo .json válido.');
      return;
    }

    let parsed;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch (err) {
      notify('JSON inválido: verifique a formatação do arquivo.');
      return;
    }

    let normalized;
    try {
      normalized = normalizeImportedPlan(parsed);
    } catch (err) {
      notify(err.message || 'Erro ao validar a ficha de treino.');
      return;
    }

    const targetUser = (typeof WeeklyWorkoutManager !== 'undefined' && WeeklyWorkoutManager.getTargetUsername()) || 'usuário atual';
    const replaceCurrent = window.confirm(
      `Ficha validada: ${normalized.weeklyTotal} exercício(s) para ${targetUser}.\n\n` +
      `• Clique em OK para SUBSTITUIR a ficha atual.\n` +
      `• Clique em Cancelar para CANCELAR a importação.`
    );
    if (!replaceCurrent) return;

    try {
      applyPlanToWorkspace(normalized.plan, 'replace');
      const saveNow = window.confirm(
        'Ficha carregada na tela! Deseja enviar e salvar no servidor agora?'
      );
      if (saveNow && typeof WeeklyWorkoutManager.saveCurrentUserWorkout === 'function') {
        await WeeklyWorkoutManager.saveCurrentUserWorkout(false);
      } else {
        notify('Ficha importada! Clique em "Salvar Ficha" para gravar no servidor.');
      }
      if (typeof AppUI !== 'undefined' && typeof AppUI.toggleDrawer === 'function') {
        AppUI.toggleDrawer(false);
      }
    } catch (err) {
      notify('Erro ao aplicar ficha: ' + (err && err.message ? err.message : 'erro desconhecido'));
    }
  }

  function injectButtons() {
    let input = document.getElementById('input-import-ficha');
    if (!input) {
      input = document.createElement('input');
      input.id = 'input-import-ficha';
      input.type = 'file';
      input.accept = '.json,application/json';
      input.hidden = true;
      document.body.appendChild(input);
    }

    if (!input.dataset.boundImportFicha) {
      input.dataset.boundImportFicha = 'true';
      input.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        handleFileSelected(file);
      });
    }

    const triggerBtn = document.getElementById('btn-import-ficha');
    if (triggerBtn && !triggerBtn.dataset.boundImportFicha) {
      triggerBtn.dataset.boundImportFicha = 'true';
      triggerBtn.addEventListener('click', () => {
        input.value = '';
        input.click();
      });
    }

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectButtons);
  } else {
    injectButtons();
  }

  window.WorkoutImporter = {
    importFile: handleFileSelected,
    normalizeImportedPlan
  };
})();
