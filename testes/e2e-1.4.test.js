// e2e-1.4.test.js - Teste de ponta a ponta das novidades da 1.4.0 (banco Turso simulado).
// Uso: node --no-warnings testes/e2e-1.4.test.js   (opcional: SHOTS=<pasta> para salvar prints)
// Cobre: carga conferida antes de abrir o carregamento, resultado provisorio, "Meu dia",
// inspecao de bau na Conferencia e Tempo Real do gestor (ocioso x offline, alerta pelo
// tempo maximo da tarefa, "ocioso ha", ajudante e busca no coletor).
const fs = require('fs'), http = require('http'), path = require('path'), assert = require('assert');
const { chromium } = require('playwright');
const { criar } = require('./turso-local.js');
const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.SHOTS;

const mock = criar(ROOT + '/db/schema.sql');
const iso = minAtras => new Date(Date.now() - minAtras * 60000).toISOString();
mock.db.exec(`
  INSERT INTO funcionarios (codigo, nome, nome_completo, cargo, ativo, perfil, senha) VALUES
   ('PL4','João','João da Silva','aux',1,'funcionario',NULL), ('MR2','Maria','Maria Souza','aux',1,'funcionario',NULL),
   ('PL7','Pedro','Pedro Lima','aux',1,'funcionario',NULL), ('PL8','Ana','Ana Reis','aux',1,'funcionario',NULL),
   ('PL9','Caio','Caio Dias','aux',1,'funcionario',NULL), ('GS1','Gestor Rita','Rita Gestora','gestor',1,'gestor',NULL);
  INSERT INTO tarefas VALUES ('T001','Carregamento',1,300,1),('T003','Conferência',0,240,1),('T005','Balança',0,60,1),('T006','Movimentações',0,240,1);
  INSERT INTO docas VALUES ('11W00101A','Doca 1');
  INSERT INTO coletores (coletor) VALUES ('GC07'),('GC08'),('GC09'),('GC10');
  -- carga lida ontem (nao pode ser usada hoje)
  INSERT INTO registros (id_registro,codigo_func,id_tarefa,nome_tarefa,data_inicio,data_fim,status,volumes_proporcionais,finalizado_por)
    VALUES ('ROLD','PL7','T001','Carregamento','${iso(30 * 60)}','${iso(29 * 60)}','finalizada',300,'funcionario');
  INSERT INTO cargas (id_registro,codigo_func,numero_carga,qtd_volumes,doca,data_leitura,ajudante) VALUES ('ROLD','PL7','C349',300,'11W00101A','${iso(30 * 60)}',0);
  -- Pedro: Balanca ha 50 min (limite 60 -> alerta aos 45); Ana: com coletor, ociosa desde a ultima tarefa (20 min)
  INSERT INTO registros (id_registro,codigo_func,id_tarefa,nome_tarefa,data_inicio,status) VALUES ('RPED','PL7','T005','Balança','${iso(50)}','em_andamento');
  INSERT INTO registros (id_registro,codigo_func,id_tarefa,nome_tarefa,data_inicio,data_fim,status,finalizado_por) VALUES ('RANA','PL8','T006','Movimentações','${iso(40)}','${iso(20)}','finalizada','funcionario');
  UPDATE coletores SET responsavel='PL7', desde='${iso(120)}' WHERE coletor='GC09';
  UPDATE coletores SET responsavel='PL8', desde='${iso(90)}' WHERE coletor='GC10';`);

const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});

(async () => {
  await new Promise(r => mock.servidor.listen(5820, r));
  await new Promise(r => srv.listen(8776, r));
  const BASE = 'http://localhost:8776/';
  const browser = await chromium.launch();
  const erros = [], dialogos = [];
  async function pagina(ctx) {
    const page = await ctx.newPage();
    page.on('pageerror', e => erros.push(e.message));
    page.on('dialog', d => { dialogos.push(d.message()); d.accept(); });
    await page.route('https://tarefas-angeloxiru.aws-us-east-1.turso.io/**', async route => {
      const r = await fetch('http://localhost:5820/v2/pipeline', { method: 'POST', body: route.request().postData() });
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: await r.text() });
    });
    return page;
  }
  const shot = (p, n) => SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null;
  const bipar = async (p, sel, txt) => { await p.fill(sel, txt); await p.press(sel, 'Enter'); };
  const q = sql => mock.db.prepare(sql).all();
  const ok = n => console.log('OK  ', n);
  const novoColetor = () => browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Sao_Paulo' });
  async function entrarComColetor(ctx, coletor, cracha) {
    const p = await pagina(ctx);
    await p.goto(BASE + 'index.html');
    await p.waitForSelector('#coletor-vinculo-input');
    await bipar(p, '#coletor-vinculo-input', 'COLETOR:' + coletor);
    await p.waitForSelector('.coletor-login-msg.msg-success');
    await bipar(p, '#codigo-manual', cracha);
    await p.waitForURL(/painel|gestor/);
    await p.click('#coletor-btn-retirar');
    await bipar(p, '.coletor-leitura-input', 'retirada');
    await p.waitForSelector('#coletor-btn-devolver');
    return p;
  }
  const msg = async p => (await p.locator('#msg').textContent()).trim();

  // ---------- 1) Carga de outro dia: recusada SEM abrir carregamento ----------
  const joao = await entrarComColetor(await novoColetor(), 'GC07', 'PL4');
  await joao.click('#btn-carregamento button');
  await joao.waitForURL(/carregamento\.html/);
  await bipar(joao, '#input-doca', '11W00101A');
  await joao.waitForSelector('#etapa-scan:not(.hidden)');
  await bipar(joao, '#input-carga', 'C349|300');
  await joao.waitForFunction(() => document.getElementById('msg').textContent.includes('registrada em'));
  assert.strictEqual(q("SELECT COUNT(*) n FROM registros WHERE codigo_func='PL4'")[0].n, 0);
  ok('carga de outro dia recusada e nenhum carregamento aberto');

  // logo depois, a carga certa funciona (antes ficava preso em "Você já tem uma tarefa em andamento")
  await joao.locator('#etapa-scan .switch').click();     // ajudante
  await bipar(joao, '#input-carga', 'C350|410');
  await joao.waitForSelector('#etapa-andamento:not(.hidden)');
  ok('carga certa logo depois do erro inicia o carregamento');

  // cancelar_tarefa_sem_carga so apaga carregamento aberto sem carga da propria pessoa
  const canc = await joao.evaluate(() => API.get({ acao: 'cancelar_tarefa_sem_carga', codigo_func: 'PL4', id_registro: 'X' }));
  assert.strictEqual(canc.sucesso, false);
  ok('cancelar_tarefa_sem_carga não apaga registro que não se encaixa');

  // ---------- 2) Maria entra na mesma carga; João finaliza antes: resultado provisório ----------
  const maria = await entrarComColetor(await novoColetor(), 'GC08', 'MR2');
  await maria.click('#btn-carregamento button');
  await maria.waitForURL(/carregamento\.html/);
  await bipar(maria, '#input-doca', '11W00101A');
  await maria.waitForSelector('#etapa-scan:not(.hidden)');
  await bipar(maria, '#input-carga', 'C350|410');
  await maria.waitForSelector('#etapa-andamento:not(.hidden)');

  // Tempo Real do gestor no coletor (coletor livre GC11)
  mock.db.exec("INSERT INTO coletores (coletor) VALUES ('GC11')");
  const gest = await entrarComColetor(await novoColetor(), 'GC11', 'GS1');
  await gest.evaluate(() => atualizarPainel());
  await gest.waitForSelector('#lista-funcionarios .func-card');
  const cards = await gest.$$eval('#lista-funcionarios .func-card', cs => cs.map(c => ({
    nome: c.querySelector('.func-name').textContent.trim(),
    status: c.querySelector('.func-status').textContent.trim(),
    off: c.classList.contains('func-offline')
  })));
  const de = n => cards.find(c => c.nome === n);
  assert.ok(/Balança \(ALERTA\)/.test(de('Pedro').status), 'Pedro em alerta: ' + de('Pedro').status);
  assert.ok(/\+ ajudante/.test(de('João').status), 'ajudante: ' + de('João').status);
  assert.ok(/^Ocioso há \d+min$/.test(de('Ana').status), 'Ana ociosa: ' + de('Ana').status);
  assert.ok(de('Caio').off && de('Caio').status === 'Offline', 'Caio offline');
  assert.deepStrictEqual(cards.map(c => c.nome).slice(-1), ['Caio']);   // offline no fim
  assert.ok(/^Ocioso/.test(de('Gestor Rita').status), 'Rita com coletor e sem tarefa: ' + de('Gestor Rita').status);
  assert.strictEqual(await gest.locator('#total-ociosos').textContent(), '2');
  assert.strictEqual(await gest.locator('#total-offline').textContent(), '1');
  assert.strictEqual(await gest.locator('#total-alertas').textContent(), '1');
  ok('Tempo Real: alerta pelo limite da tarefa, + ajudante, ocioso há X, offline');
  await shot(gest, '14-gestor-tempo-real');

  await gest.fill('#desk-busca-func', 'ped');
  const vis = await gest.$$eval('#lista-funcionarios .func-card', cs => cs.filter(c => c.style.display !== 'none').map(c => c.querySelector('.func-name').textContent));
  assert.deepStrictEqual(vis, ['Pedro']);
  ok('busca por nome no coletor');

  const filtro = await gest.evaluate(() => API.get({ acao: 'painel_gestor', filtro_status: 'offline' }));
  assert.deepStrictEqual(filtro.dados.funcionarios.map(f => f.nome), ['Caio']);
  ok('filtro Offline');

  await joao.click('#btn-finalizar');
  await joao.click('#modal-confirmar-sim');
  await joao.waitForSelector('#etapa-resultado:not(.hidden)');
  const aviso = await joao.locator('.aviso-provisorio').textContent();
  assert.ok(aviso.includes('Resultado provisório') && aviso.includes('Maria'), aviso);
  await shot(joao, '11-resultado-provisorio');
  ok('resultado provisório avisa que Maria ainda está na carga');

  // ---------- 3) Meu dia do João ----------
  await joao.click('#etapa-resultado button:has-text("Voltar")');
  await joao.waitForURL(/painel\.html/);
  await joao.click('#btn-meu-dia');
  await joao.waitForSelector('.meudia-item');
  const md = await joao.locator('#meu-dia-conteudo').textContent();
  assert.ok(md.includes('Carregamento') && md.includes('(provisório)'), md);
  await shot(joao, '12-meu-dia-provisorio');
  ok('Meu dia mostra o carregamento com volume provisório');

  await maria.click('#btn-finalizar');
  await maria.click('#modal-confirmar-sim');
  await maria.waitForSelector('#etapa-resultado:not(.hidden)');
  assert.strictEqual(await maria.locator('.aviso-provisorio').count(), 0);
  await joao.click('#secao-meu-dia button:has-text("Voltar")');
  await joao.click('#btn-meu-dia');
  await joao.waitForSelector('.meudia-item');
  const md2 = await joao.locator('#meu-dia-conteudo').textContent();
  assert.ok(!md2.includes('(provisório)'), md2);
  const soma = q("SELECT SUM(volumes_proporcionais) s FROM registros r JOIN cargas c ON c.id_registro=r.id_registro WHERE c.numero_carga='C350'")[0].s;
  assert.ok(soma > 0 && soma < 410, 'ajudante fica com uma parte: ' + soma);
  ok('depois que todos finalizam, Meu dia mostra o volume final');

  // ---------- 4) Inspeção de baú na Conferência ----------
  await joao.click('#secao-meu-dia button:has-text("Voltar")');
  await joao.click('#btn-outras');
  await joao.click('.task-item:has-text("Movimentações")');
  await joao.waitForSelector('#secao-ativa:not(.hidden)');
  assert.ok(await joao.locator('#inspecao-bau-area').isHidden());
  await joao.click('#btn-finalizar'); await joao.click('#modal-confirmar-sim');
  await joao.waitForSelector('#secao-tarefas:not(.hidden)');
  ok('botão de inspeção não aparece fora da Conferência');

  if (await joao.locator('#lista-outras-tarefas').isHidden()) await joao.click('#btn-outras');
  await joao.click('.task-item:has-text("Conferência")');
  await joao.waitForSelector('#secao-ativa:not(.hidden)');
  await shot(joao, '20-conferencia-com-botao');
  await joao.click('#inspecao-bau-area button:has-text("Inspeção de baú")');
  await joao.waitForSelector('#insp-placa');
  await bipar(joao, '#insp-placa', 'AB-12');
  await joao.waitForSelector('.insp-erro:not(.hidden)');
  await shot(joao, '21-placa-invalida');
  await joao.fill('#insp-placa', 'abc-1d23');
  assert.strictEqual(await joao.inputValue('#insp-placa'), 'ABC1D23');
  await shot(joao, '22-placa');
  await joao.click('[data-a="seguir"]');
  const vistas = [];
  for (let i = 0; i < 5; i++) {
    await joao.waitForSelector('.insp-pergunta');
    vistas.push(await joao.locator('.insp-pergunta').textContent());
    // a tela cabe sem rolar (360x640) e os botoes sao grandes
    const cabe = await joao.evaluate(() => document.querySelector('.insp-tela').scrollHeight <= window.innerHeight);
    assert.ok(cabe, 'pergunta ' + (i + 1) + ' precisa rolar');
    const alt = await joao.locator('.insp-btn-ok').boundingBox();
    assert.ok(alt.height >= 64, 'botão pequeno: ' + alt.height);
    if (i === 0) await shot(joao, '23-pergunta-1');
    if (i === 2) {
      await joao.click('[data-a="prob"]');
      await joao.click('[data-a="salvar"]');                 // sem observacao
      await joao.waitForSelector('.insp-erro:not(.hidden)');
      await shot(joao, '24-problema-sem-obs');
      await joao.fill('#insp-obs', 'Buraco perto da porta traseira');
      await shot(joao, '25-problema-obs');
      await joao.click('[data-a="salvar"]');
    } else {
      await joao.click('[data-a="ok"]');
    }
  }
  assert.deepStrictEqual(vistas, ['Estrutura do baú', 'Lataria sem amassados graves, furos ou rasgos?',
    'Piso íntegro, sem buracos, rachaduras ou partes afundadas?', 'Baú vedado contra chuva e poeira?',
    'Interior limpo, sem resíduos da carga anterior?']);
  await joao.waitForSelector('.insp-res-prob');
  await shot(joao, '26-inspecao-gravada');
  const ins = q('SELECT * FROM inspecoes_bau')[0];
  assert.strictEqual(ins.placa, 'ABC1D23');
  assert.strictEqual(ins.codigo_func, 'PL4');
  assert.strictEqual(ins.coletor, 'GC07');
  assert.deepStrictEqual([ins.estrutura, ins.lataria, ins.piso, ins.vedacao, ins.interior], ['OK', 'OK', 'Problema', 'OK', 'OK']);
  assert.strictEqual(ins.piso_obs, 'Buraco perto da porta traseira');
  assert.strictEqual(ins.lataria_obs, null);
  assert.strictEqual(ins.qtd_problemas, 1);
  assert.strictEqual(q("SELECT status FROM registros WHERE id_registro = '" + ins.id_registro + "'")[0].status, 'em_andamento');
  assert.strictEqual(q("SELECT nome_func FROM vw_inspecoes_bau")[0].nome_func, 'João');
  await joao.click('[data-a="fechar"]');
  await joao.waitForSelector('#inspecao-overlay', { state: 'detached' });
  assert.ok(await joao.locator('#secao-ativa').isVisible());
  ok('inspeção: placa validada, 5 perguntas, observação obrigatória e gravada; Conferência segue aberta');

  // backend recusa placa invalida e Problema sem observacao
  const r1 = await joao.evaluate(() => API.get({ acao: 'registrar_inspecao_bau', codigo_func: 'PL4', placa: 'XYZ', respostas: '{}' }));
  const todos = { estrutura: { resposta: 'OK' }, lataria: { resposta: 'OK' }, piso: { resposta: 'Problema', obs: ' ' }, vedacao: { resposta: 'OK' }, interior: { resposta: 'OK' } };
  const r2 = await joao.evaluate(t => API.get({ acao: 'registrar_inspecao_bau', codigo_func: 'PL4', placa: 'ABC1234', respostas: JSON.stringify(t) }), todos);
  assert.ok(!r1.sucesso && !r2.sucesso, JSON.stringify([r1, r2]));
  assert.strictEqual(q('SELECT COUNT(*) n FROM inspecoes_bau')[0].n, 1);
  ok('backend recusa placa inválida e Problema sem observação');

  console.log('\nDiálogos:', dialogos.length, '| erros JS:', erros.length ? erros : 'nenhum');
  assert.strictEqual(erros.length, 0);
  console.log('E2E 1.4.0 OK');
  await browser.close(); srv.close(); mock.servidor.close();
})().catch(e => { console.error('FALHOU:', e); process.exit(1); });
