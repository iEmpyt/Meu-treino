const IMPORT_BTN = document.getElementById('btn-import-catalog');
const IMPORT_INPUT = document.getElementById('input-import-catalog');
const CATALOG_STORAGE_KEY = 'heal_exercises_catalog';
const CATALOG_REMOTE_PATH = 'system/exercises_catalog.json';

// Normaliza cada item para o padrão oficial do catálogo (system/exercises_catalog.json)
function normalizarExercicio(item, index) {
  const name = String(item.name || item.nome || '').trim();
  if (!name) return null;

  return {
    id: item.id || `imp_${Date.now()}_${index}`,
    name,
    muscleGroup: String(item.muscleGroup || item.grupo || item.group || 'Geral').trim(),
    defaultWeight: String(item.defaultWeight ?? item.peso ?? '').trim(),
    defaultReps: String(item.defaultReps || item.repeticoes || item.reps || '8-12').trim(),
    videoUrl: String(item.videoUrl || item.video || '').trim(),
    notes: String(item.notes || item.obs || '').trim()
  };
}

// Lê o catálogo atual no servidor (via GithubStorage) com fallback local
async function lerCatalogoAtual() {
  if (typeof GithubStorage !== 'undefined' && typeof GithubStorage.readJson === 'function') {
    try {
      const remote = await GithubStorage.readJson(CATALOG_REMOTE_PATH);
      if (remote && Array.isArray(remote.exercises)) return remote.exercises;
      if (Array.isArray(remote)) return remote;
    } catch (err) {
      console.warn('Não foi possível ler o catálogo remoto, usando cache local:', err);
    }
  }

  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : (parsed.exercises || []);
  } catch {
    return [];
  }
}

// Mescla sem duplicar por nome (case-insensitive)
function mesclarCatalogos(atual, novos) {
  const mapa = new Map();

  atual.forEach((ex) => {
    const nome = String(ex.name || ex.nome || ex.id || '').toLowerCase().trim();
    if (nome) mapa.set(nome, ex);
  });

  let adicionados = 0;
  let atualizados = 0;

  novos.forEach((ex) => {
    const chave = ex.name.toLowerCase().trim();
    if (mapa.has(chave)) {
      const existente = mapa.get(chave);
      mapa.set(chave, {
        ...existente,
        ...ex,
        id: existente.id || ex.id,
        videoUrl: ex.videoUrl || existente.videoUrl || ''
      });
      atualizados++;
    } else {
      mapa.set(chave, ex);
      adicionados++;
    }
  });

  return {
    lista: Array.from(mapa.values()),
    adicionados,
    atualizados
  };
}

// Feedback visual rápido no próprio botão do drawer
function feedbackBotao(texto, estado = '') {
  if (!IMPORT_BTN) return;
  const label = IMPORT_BTN.querySelector('span');
  if (!label) return;

  const original = 'Importar exercícios (.json)';
  IMPORT_BTN.classList.remove('is-success', 'is-error', 'is-loading');
  if (estado) IMPORT_BTN.classList.add(`is-${estado}`);
  label.textContent = texto;

  if (estado !== 'loading') {
    setTimeout(() => {
      IMPORT_BTN.classList.remove('is-success', 'is-error');
      label.textContent = original;
    }, 3000);
  }
}

// Persiste no GitHub via Cloudflare Worker Proxy (GithubStorage)
async function salvarCatalogoNoServidor(listaCompleta) {
  const payload = {
    updatedAt: new Date().toISOString(),
    exercises: listaCompleta
  };

  if (typeof window.saveExercisesCatalog === 'function') {
    await window.saveExercisesCatalog(listaCompleta);
    return;
  }

  if (typeof GithubStorage !== 'undefined' && typeof GithubStorage.saveJson === 'function') {
    await GithubStorage.saveJson(
      CATALOG_REMOTE_PATH,
      payload,
      `Importar catálogo (${listaCompleta.length} exercícios)`
    );
    return;
  }

  throw new Error('GithubStorage não está disponível para salvar no servidor.');
}

async function processarArquivoJSON(file) {
  if (!file) return;

  feedbackBotao('Importando...', 'loading');

  try {
    const texto = await file.text();
    const parsed = JSON.parse(texto);

    const bruto = Array.isArray(parsed)
      ? parsed
      : parsed.exercises || parsed.exercicios || parsed.catalog;

    if (!Array.isArray(bruto)) {
      throw new Error('O JSON precisa ser uma lista de exercícios.');
    }

    const normalizados = bruto
      .map((item, i) => normalizarExercicio(item, i))
      .filter(Boolean);

    if (!normalizados.length) {
      throw new Error('Nenhum exercício válido encontrado no JSON.');
    }

    const atual = await lerCatalogoAtual();
    const { lista, adicionados, atualizados } = mesclarCatalogos(atual, normalizados);

    const payload = {
      updatedAt: new Date().toISOString(),
      exercises: lista
    };

    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(payload));
    await salvarCatalogoNoServidor(lista);

    // Avisa o restante do app para re-renderizar o catálogo/filtros
    document.dispatchEvent(
      new CustomEvent('heal:catalog-updated', {
        detail: { lista, adicionados, atualizados }
      })
    );

    feedbackBotao(`+${adicionados} novos • ${atualizados} atual.`, 'success');
  } catch (err) {
    console.error('Erro ao importar catálogo:', err);
    feedbackBotao('Erro ao importar', 'error');
  } finally {
    if (IMPORT_INPUT) IMPORT_INPUT.value = '';
  }
}

if (IMPORT_BTN && IMPORT_INPUT) {
  IMPORT_BTN.addEventListener('click', () => IMPORT_INPUT.click());
  IMPORT_INPUT.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    processarArquivoJSON(file);
  });
}
