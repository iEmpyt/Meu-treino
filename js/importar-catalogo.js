const IMPORT_BTN = document.getElementById('btn-import-catalog');
const IMPORT_INPUT = document.getElementById('input-import-catalog');
const CATALOG_STORAGE_KEY = 'heal_exercises_catalog';

// Normaliza cada item para o padrão do catálogo
function normalizarExercicio(item, index) {
  const nome = String(item.nome || item.name || '').trim();
  if (!nome) return null;

  return {
    id: item.id || `imp_${Date.now()}_${index}`,
    nome,
    grupo: String(item.grupo || item.group || 'Geral').trim(),
    equipamento: String(item.equipamento || item.equipment || 'Livre').trim(),
    series: Number(item.series ?? 3),
    repeticoes: String(item.repeticoes || item.reps || '8-12'),
    peso: Number(item.peso ?? 0),
    ...(item.video ? { video: item.video } : {}),
    ...(item.obs ? { obs: item.obs } : {})
  };
}

// Lê o catálogo atual salvo localmente
function lerCatalogoLocal() {
  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

// Mescla sem duplicar por id ou nome (case-insensitive)
function mesclarCatalogos(atual, novos) {
  const mapa = new Map();

  atual.forEach((ex) => {
    const chave = (ex.nome || ex.id).toLowerCase().trim();
    mapa.set(chave, ex);
  });

  let adicionados = 0;
  let atualizados = 0;

  novos.forEach((ex) => {
    const chave = ex.nome.toLowerCase().trim();
    if (mapa.has(chave)) {
      mapa.set(chave, { ...mapa.get(chave), ...ex });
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
    }, 2600);
  }
}

// Hook para persistir no seu backend / Cloudflare Worker (GitHub exercises_catalog.json)
async function salvarCatalogoNoServidor(listaCompleta) {
  if (typeof window.saveExercisesCatalog === 'function') {
    await window.saveExercisesCatalog(listaCompleta);
    return;
  }

  // Fallback: salva apenas no navegador até você plugar a função/rota do Worker
  console.info('Catálogo salvo no localStorage. Conecte window.saveExercisesCatalog para enviar ao Worker.');
}

async function processarArquivoJSON(file) {
  if (!file) return;

  feedbackBotao('Lendo arquivo...', 'loading');

  try {
    const texto = await file.text();
    const parsed = JSON.parse(texto);

    // Aceita tanto array direto [...] quanto objeto { exercicios: [...] } / { exercises: [...] }
    const bruto = Array.isArray(parsed)
      ? parsed
      : parsed.exercicios || parsed.exercises || parsed.catalog;

    if (!Array.isArray(bruto)) {
      throw new Error('O JSON precisa ser uma lista de exercícios.');
    }

    const normalizados = bruto
      .map((item, i) => normalizarExercicio(item, i))
      .filter(Boolean);

    if (!normalizados.length) {
      throw new Error('Nenhum exercício válido encontrado no JSON.');
    }

    const atual = lerCatalogoLocal();
    const { lista, adicionados, atualizados } = mesclarCatalogos(atual, normalizados);

    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(lista));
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
    feedbackBotao('Erro no JSON', 'error');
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