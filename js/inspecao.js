// inspecao.js - Inspecao de bau (botao dentro da tarefa Conferencia)
//
// Tela cheia por cima do painel: 1) placa (validada: ABC1234 ou Mercosul ABC1D23),
// 2) uma pergunta por tela com dois botoes grandes (OK / Problema),
// 3) Problema pede observacao obrigatoria, 4) grava tudo na tabela inspecoes_bau.
// Pensado para luva: botoes grandes, sem rolar a tela. Nao mexe no tempo da tarefa.

const Inspecao = {
  _ctx: null,         // { codigo_func, id_registro }
  _placa: '',
  _passo: 0,          // indice da pergunta atual
  _respostas: {},
  _gravando: false,

  RE_PLACA: /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/,

  disponivel(idTarefa) {
    return (CONFIG.INSPECAO_BAU_TAREFAS || []).indexOf(String(idTarefa || '')) >= 0;
  },

  // Mostra/esconde o botao "Inspeção de baú" no container informado
  prepararBotao(containerId, registro, codigoFunc) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!registro || !this.disponivel(registro.id_tarefa)) { el.innerHTML = ''; el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.innerHTML = '<button type="button" class="btn btn-inspecao btn-lg">Inspeção de baú</button>';
    el.querySelector('button').onclick = () => this.abrir({ codigo_func: codigoFunc, id_registro: registro.id_registro });
  },

  _esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  normalizar(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); },

  _overlay() {
    let o = document.getElementById('inspecao-overlay');
    if (!o) {
      o = document.createElement('div');
      o.id = 'inspecao-overlay';
      o.className = 'insp-overlay';
      document.body.appendChild(o);
    }
    return o;
  },

  abrir(ctx) {
    this._ctx = ctx;
    this._placa = '';
    this._passo = 0;
    this._respostas = {};
    this._gravando = false;
    if (typeof Auth !== 'undefined' && Auth.marcarAtividade) Auth.marcarAtividade();
    document.body.classList.add('insp-aberta');
    this._telaPlaca();
  },

  fechar() {
    const o = document.getElementById('inspecao-overlay');
    if (o) o.remove();
    document.body.classList.remove('insp-aberta');
  },

  async _cancelar() {
    if (this._placa && typeof UI !== 'undefined') {
      const sim = await UI.confirmar('As respostas desta inspeção não serão gravadas.', 'Cancelar inspeção?');
      if (!sim) return;
    }
    this.fechar();
  },

  _telaPlaca(erro) {
    const o = this._overlay();
    o.innerHTML = `
      <div class="insp-tela">
        <div class="insp-topo"><span>Inspeção de baú</span><span>Placa</span></div>
        <div class="insp-corpo">
          <label class="insp-pergunta" for="insp-placa">Digite a placa do veículo</label>
          <input id="insp-placa" class="insp-input" type="text" maxlength="8" autocomplete="off"
                 autocapitalize="characters" placeholder="ABC1D23" value="${this._esc(this._placa)}">
          <div class="insp-erro ${erro ? '' : 'hidden'}">${this._esc(erro || '')}</div>
        </div>
        <div class="insp-botoes">
          <button type="button" class="btn insp-btn insp-btn-ok" data-a="seguir">Continuar</button>
          <button type="button" class="btn insp-btn-sec" data-a="cancelar">Cancelar</button>
        </div>
      </div>`;
    const inp = o.querySelector('#insp-placa');
    inp.addEventListener('input', () => {
      const n = this.normalizar(inp.value);
      if (n !== inp.value) inp.value = n;
      const e = o.querySelector('.insp-erro');
      if (e) e.classList.add('hidden');
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this._confirmarPlaca(); } });
    o.querySelector('[data-a="seguir"]').onclick = () => this._confirmarPlaca();
    o.querySelector('[data-a="cancelar"]').onclick = () => this._cancelar();
    setTimeout(() => inp.focus(), 50);
  },

  _confirmarPlaca() {
    const v = this.normalizar(document.getElementById('insp-placa').value);
    this._placa = v;
    if (!this.RE_PLACA.test(v)) {
      this._telaPlaca('Placa inválida. Use 3 letras e 4 caracteres, ex.: ABC1234 ou ABC1D23.');
      return;
    }
    this._passo = 0;
    this._telaPergunta();
  },

  _perguntas() { return CONFIG.INSPECAO_BAU_PERGUNTAS || []; },

  _telaPergunta() {
    const ps = this._perguntas();
    const p = ps[this._passo];
    const o = this._overlay();
    o.innerHTML = `
      <div class="insp-tela">
        <div class="insp-topo"><span>Placa ${this._esc(this._placa)}</span><span>Pergunta ${this._passo + 1} de ${ps.length}</span></div>
        <div class="insp-corpo"><div class="insp-pergunta">${this._esc(p.texto)}</div></div>
        <div class="insp-botoes">
          <button type="button" class="btn insp-btn insp-btn-ok" data-a="ok">OK</button>
          <button type="button" class="btn insp-btn insp-btn-prob" data-a="prob">Problema</button>
          <button type="button" class="btn insp-btn-sec" data-a="voltar">Voltar</button>
        </div>
      </div>`;
    o.querySelector('[data-a="ok"]').onclick = () => { this._respostas[p.campo] = { resposta: 'OK', obs: '' }; this._avancar(); };
    o.querySelector('[data-a="prob"]').onclick = () => this._telaObs();
    o.querySelector('[data-a="voltar"]').onclick = () => {
      if (this._passo === 0) this._telaPlaca();
      else { this._passo--; this._telaPergunta(); }
    };
  },

  _telaObs(erro) {
    const ps = this._perguntas();
    const p = ps[this._passo];
    const atual = this._respostas[p.campo] && this._respostas[p.campo].resposta === 'Problema' ? this._respostas[p.campo].obs : '';
    const o = this._overlay();
    o.innerHTML = `
      <div class="insp-tela">
        <div class="insp-topo"><span>Placa ${this._esc(this._placa)}</span><span>Pergunta ${this._passo + 1} de ${ps.length}</span></div>
        <div class="insp-corpo">
          <div class="insp-pergunta insp-pergunta-peq">${this._esc(p.texto)}</div>
          <label class="insp-rotulo" for="insp-obs">Descreva o problema (obrigatório)</label>
          <textarea id="insp-obs" class="insp-obs" maxlength="500" rows="3">${this._esc(atual)}</textarea>
          <div class="insp-erro ${erro ? '' : 'hidden'}">${this._esc(erro || '')}</div>
        </div>
        <div class="insp-botoes">
          <button type="button" class="btn insp-btn insp-btn-prob" data-a="salvar">Confirmar problema</button>
          <button type="button" class="btn insp-btn-sec" data-a="voltar">Voltar</button>
        </div>
      </div>`;
    const ta = o.querySelector('#insp-obs');
    o.querySelector('[data-a="salvar"]').onclick = () => {
      const obs = ta.value.trim();
      if (!obs) { this._telaObs('Descreva o problema para continuar.'); return; }
      this._respostas[p.campo] = { resposta: 'Problema', obs };
      this._avancar();
    };
    o.querySelector('[data-a="voltar"]').onclick = () => this._telaPergunta();
    setTimeout(() => ta.focus(), 50);
  },

  _avancar() {
    if (typeof Auth !== 'undefined' && Auth.marcarAtividade) Auth.marcarAtividade();
    if (this._passo < this._perguntas().length - 1) { this._passo++; this._telaPergunta(); return; }
    this._gravar();
  },

  async _gravar(erro) {
    if (this._gravando) return;
    this._gravando = true;
    const o = this._overlay();
    o.innerHTML = `<div class="insp-tela"><div class="insp-corpo"><div class="spinner"></div><div class="insp-pergunta insp-pergunta-peq">Gravando inspeção...</div></div></div>`;
    let coletor = '';
    try { coletor = localStorage.getItem('coletor_vinculado') || ''; } catch (e) {}
    const r = await API.get({
      acao: 'registrar_inspecao_bau',
      codigo_func: this._ctx.codigo_func,
      id_registro: this._ctx.id_registro,
      placa: this._placa,
      coletor,
      respostas: JSON.stringify(this._respostas)
    });
    this._gravando = false;
    if (!r.sucesso) { this._telaFalha(r.mensagem || 'Não foi possível gravar.'); return; }
    this._telaFim(r.dados);
  },

  _telaFalha(msg) {
    const o = this._overlay();
    o.innerHTML = `
      <div class="insp-tela">
        <div class="insp-topo"><span>Placa ${this._esc(this._placa)}</span><span>Erro</span></div>
        <div class="insp-corpo"><div class="insp-erro">${this._esc(msg)}</div>
          <div class="insp-rotulo">As respostas continuam aqui. Tente gravar de novo.</div></div>
        <div class="insp-botoes">
          <button type="button" class="btn insp-btn insp-btn-ok" data-a="tentar">Tentar de novo</button>
          <button type="button" class="btn insp-btn-sec" data-a="cancelar">Cancelar</button>
        </div>
      </div>`;
    o.querySelector('[data-a="tentar"]').onclick = () => this._gravar();
    o.querySelector('[data-a="cancelar"]').onclick = () => this._cancelar();
  },

  _telaFim(d) {
    const o = this._overlay();
    const ok = !d.qtd_problemas;
    o.innerHTML = `
      <div class="insp-tela">
        <div class="insp-topo"><span>Inspeção de baú</span><span>Gravada</span></div>
        <div class="insp-corpo">
          <div class="insp-resultado ${ok ? 'insp-res-ok' : 'insp-res-prob'}">
            <div class="insp-res-placa">${this._esc(d.placa)}</div>
            <div>${ok ? 'Tudo OK' : d.qtd_problemas + (d.qtd_problemas === 1 ? ' problema registrado' : ' problemas registrados')}</div>
          </div>
          <div class="insp-rotulo">A Conferência continua em andamento.</div>
        </div>
        <div class="insp-botoes">
          <button type="button" class="btn insp-btn insp-btn-ok" data-a="fechar">Fechar</button>
        </div>
      </div>`;
    o.querySelector('[data-a="fechar"]').onclick = () => this.fechar();
  }
};
