// gestor.js - Logica do painel do gestor

const Gestor = {
  intervaloPainel: null,

  async buscarPainel(filtros) {
    const params = { acao: 'painel_gestor' };
    if (filtros) {
      if (filtros.tarefa) params.filtro_tarefa = filtros.tarefa;
      if (filtros.status) params.filtro_status = filtros.status;
      if (filtros.data) params.filtro_data = filtros.data;
    }
    return await API.get(params);
  },

  async buscarHistorico(dataInicio, dataFim, funcionarios, extras) {
    const params = Object.assign({ acao: 'historico' }, extras || {});
    if (dataInicio) params.data_inicio = dataInicio;
    if (dataFim) params.data_fim = dataFim;
    if (funcionarios) params.funcionarios = funcionarios;
    return await API.get(params);
  },

  async cadastrarFuncionario(dados) {
    return await API.get({
      acao: 'cadastrar_funcionario',
      ...dados
    });
  },

  async cadastrarTarefa(dados) {
    return await API.get({
      acao: 'cadastrar_tarefa',
      nome: dados.nome,
      usa_qrcode_carga: String(dados.usa_qrcode_carga),
      tempo_maximo_min: String(dados.tempo_maximo_min)
    });
  },

  async registrarAlerta(codigoFunc, descricao, codigoEmissor) {
    return await API.get({
      acao: 'registrar_alerta',
      codigo_func: codigoFunc,
      descricao: descricao,
      codigo_emissor: codigoEmissor || ''
    });
  },

  async listarAlertas(codigoFunc) {
    const params = { acao: 'listar_alertas' };
    if (codigoFunc) params.codigo_func = codigoFunc;
    return await API.get(params);
  },

  renderizarAlertas(containerId, alertas) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!alertas || alertas.length === 0) {
      container.innerHTML = '<div class="card text-center"><p>Nenhum alerta encontrado.</p></div>';
      return;
    }

    container.innerHTML = alertas.map(a => {
      const data = a.data_alerta ? new Date(a.data_alerta).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '-';
      const emissorHtml = a.emissor ? `<div style="font-size:0.75rem;color:#888;margin-top:4px;">Emitido por: ${a.emissor}</div>` : '';
      return `
        <div class="card" style="margin-bottom:8px;border-left:4px solid #ef4444;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <strong style="color:#1a73e8;">${a.nome_func || a.codigo_func}</strong>
            <span style="font-size:0.75rem;color:#666;">${data}</span>
          </div>
          <div style="font-size:0.9rem;">${a.descricao}</div>
          ${emissorHtml}
        </div>
      `;
    }).join('');
  },

  async buscarDistribuicaoCarga(numeroCarga) {
    return await API.get({
      acao: 'distribuicao_carga',
      numero_carga: numeroCarga
    });
  },

  renderizarFuncionarios(containerId, funcionarios, mapaColetores) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!funcionarios || funcionarios.length === 0) {
      container.innerHTML = '<div class="card text-center"><p>Nenhum funcionário encontrado.</p></div>';
      return;
    }

    const agora = Date.now();

    container.innerHTML = funcionarios.map(func => {
      // Situacao vem do backend (painel_gestor): em_tarefa, ocioso (com coletor, sem tarefa) ou offline
      let statusClasse = 'offline';
      let statusTexto = 'Offline';
      let tempoTexto = '';

      if (func.tarefa_atual) {
        const t = func.tarefa_atual;
        const inicio = new Date(t.data_inicio).getTime();
        const diff = agora - inicio;
        const maxMs = Number(t.tempo_maximo_min || 240) * 60000;

        if (diff >= maxMs) {
          statusClasse = 'timeout';
          statusTexto = `${t.nome_tarefa} (TIMEOUT)`;
        } else if (func.alerta) {
          statusClasse = 'alerta';
          statusTexto = `${t.nome_tarefa} (ALERTA)`;
        } else {
          statusClasse = 'em-andamento';
          statusTexto = t.nome_tarefa;
        }

        tempoTexto = Tarefas.formatarDuracao(diff);

        if (t.carga) {
          if (t.carga.nome_doca) {
            statusTexto += ` - ${t.carga.nome_doca}`;
          }
          statusTexto += ` - ${t.carga.numero_carga}`;
          if (t.carga.total_workers > 1) {
            statusTexto += ` (${t.carga.total_workers} trab.${t.carga.tem_ajudante ? ' + ajudante' : ''})`;
          } else if (t.carga.tem_ajudante) {
            statusTexto += ' (+ ajudante)';
          }
        }
      } else if (func.situacao === 'ocioso') {
        statusClasse = 'ocioso';
        statusTexto = 'Ocioso';
        if (func.ocioso_desde) {
          const parado = Math.max(agora - new Date(func.ocioso_desde).getTime(), 0);
          statusTexto = `Ocioso há ${Tarefas.formatarDuracao(parado)}`;
        }
      }

      const coletorMapa = mapaColetores ? mapaColetores[String(func.codigo).trim().toUpperCase()] : null;
      const coletor = coletorMapa || (func.coletor ? { coletor: func.coletor } : null);

      return `
        <div class="card func-card${statusClasse === 'offline' ? ' func-offline' : ''}" data-codigo="${func.codigo}">
          <div class="status-dot ${statusClasse}"></div>
          <div class="func-info">
            <div class="func-name">${func.nome}</div>
            <div class="func-status">${statusTexto}</div>
            ${coletor ? `<div class="func-coletor">Coletor: ${coletor.coletor}</div>` : ''}
          </div>
          ${tempoTexto ? `<div class="func-time">${tempoTexto}</div>` : ''}
        </div>
      `;
    }).join('');
  },

  renderizarHistorico(containerId, registros) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!registros || registros.length === 0) {
      container.innerHTML = '<div class="card text-center"><p>Nenhum registro encontrado.</p></div>';
      return;
    }

    let html = `
      <div class="table-wrapper">
        <table class="data-table">
          <thead>
            <tr>
              <th>Func.</th>
              <th>Tarefa</th>
              <th>Início</th>
              <th>Fim</th>
              <th>Status</th>
              <th>Doca</th>
              <th>Carga</th>
              <th>Vol.</th>
            </tr>
          </thead>
          <tbody>
    `;

    html += registros.map(reg => {
      let badgeClass = 'badge-secondary';
      if (reg.status === 'em_andamento') badgeClass = 'badge-info';
      else if (reg.status === 'finalizada') badgeClass = 'badge-success';
      else if (reg.status === 'timeout') badgeClass = 'badge-danger';

      const inicio = reg.data_inicio ? new Date(reg.data_inicio).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '-';
      const fim = reg.data_fim ? new Date(reg.data_fim).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '-';
      const nomeFunc = reg.nome_func || reg.codigo_func;

      return `
        <tr>
          <td>${nomeFunc}</td>
          <td>${reg.nome_tarefa}</td>
          <td>${inicio}</td>
          <td>${fim}</td>
          <td><span class="badge ${badgeClass}">${reg.status}</span></td>
          <td>${reg.nome_doca || '-'}</td>
          <td>${reg.numero_carga || '-'}</td>
          <td>${reg.volumes_proporcionais != null ? reg.volumes_proporcionais : (reg.qtd_volumes || '-')}</td>
        </tr>
      `;
    }).join('');

    html += '</tbody></table></div>';
    container.innerHTML = html;
  },

  async buscarRaiox(periodo, tipo, codigoFunc) {
    const params = { acao: 'raiox', periodo, tipo };
    if (codigoFunc) params.codigo_func = codigoFunc;
    return await API.get(params);
  },

  renderizarRaioxEquipe(containerId, dados) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!dados.tarefas || dados.tarefas.length === 0) {
      container.innerHTML = '<div class="card" style="text-align:center;padding:24px;"><p style="color:#666;">Nenhum registro encontrado no período.</p></div>';
      return;
    }

    container.innerHTML = dados.tarefas.map(tarefa => {
      const rows = tarefa.workers.map(w => {
        const tempo = Tarefas.formatarDuracao(w.tempo_ms);
        const vol = tarefa.tem_volumes
          ? `<span class="raiox-vol">${w.tem_volumes ? w.volumes + ' vol' : '—'}</span>`
          : '';
        return `
          <div class="raiox-worker-row">
            <span class="raiox-worker-name">${w.nome_func}</span>
            <div style="display:flex;gap:8px;align-items:center;">
              <span class="raiox-worker-time">${tempo}</span>
              ${vol}
            </div>
          </div>`;
      }).join('');

      return `
        <div class="raiox-task-card">
          <div class="raiox-task-title">
            ${tarefa.nome_tarefa}
            <span style="font-size:0.78rem;font-weight:400;color:#888;">(${tarefa.workers.length} func.)</span>
          </div>
          ${rows}
        </div>`;
    }).join('');
  },

  renderizarRaioxIndividual(containerId, dados) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const periodoLabel = { diario: 'Diário', semanal: 'Semanal', mensal: 'Mensal' }[dados.periodo] || dados.periodo;
    const temAlerta = dados.total_alertas > 0;
    const alertaBorda = temAlerta ? '#ef4444' : '#0d9f6e';
    const alertaCor   = temAlerta ? '#ef4444' : '#0d9f6e';
    const alertaTexto = temAlerta
      ? `⚠ ${dados.total_alertas} alerta${dados.total_alertas > 1 ? 's' : ''} no período`
      : '✓ Sem alertas no período';

    let html = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
        <button onclick="raixoMostrarFuncionarios()" style="background:none;border:none;color:#1a73e8;font-size:1.3rem;cursor:pointer;padding:0 4px 0 0;line-height:1;">&#8592;</button>
        <span style="font-size:0.8rem;color:#888;">${periodoLabel} &middot; Detalhado</span>
      </div>
      <div class="raiox-task-card" style="border-left-color:#1a73e8;">
        <div style="font-size:1.05rem;font-weight:700;color:#1a73e8;">${dados.funcionario.nome}</div>
      </div>
      <div class="raiox-task-card" style="border-left-color:${alertaBorda};">
        <span style="color:${alertaCor};font-weight:600;font-size:0.92rem;">${alertaTexto}</span>
      </div>`;

    if (!dados.tarefas || dados.tarefas.length === 0) {
      html += '<div class="card" style="text-align:center;padding:20px;"><p style="color:#666;">Nenhuma tarefa realizada no período.</p></div>';
    } else {
      html += dados.tarefas.map(t => {
        const tempo = Tarefas.formatarDuracao(t.tempo_ms);
        const volRow = t.tem_volumes ? `
          <div class="raiox-worker-row">
            <span class="raiox-worker-name" style="color:#666;">Volumes</span>
            <span class="raiox-vol">${t.volumes} vol</span>
          </div>` : '';
        return `
          <div class="raiox-task-card">
            <div class="raiox-task-title">${t.nome_tarefa}</div>
            <div class="raiox-worker-row">
              <span class="raiox-worker-name" style="color:#666;">Tempo total</span>
              <span class="raiox-worker-time" style="font-size:1rem;font-weight:700;color:#222;">${tempo}</span>
            </div>
            ${volRow}
          </div>`;
      }).join('');
    }

    container.innerHTML = html;
  },

  iniciarAtualizacao(callback) {
    this.pararAtualizacao();
    this.intervaloPainel = setInterval(callback, CONFIG.INTERVALO_PAINEL_GESTOR);
  },

  pararAtualizacao() {
    if (this.intervaloPainel) {
      clearInterval(this.intervaloPainel);
      this.intervaloPainel = null;
    }
  }
};
