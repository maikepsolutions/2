import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useToast } from '../ToastSystem';
import { apiFetch } from '../../apiClient';

const API_BASE = `${window.location.protocol}//${window.location.hostname}:3001/api`;
type TipoDoc = 'FS' | 'FR' | 'FT' | 'NC' | 'RC' | 'GT';
type VistaMain = 'lista' | 'novo' | 'pos' | 'funcionarios' | 'fecho-caixa' | 'editor-impressao' | 'dashboard' | 'stocks' | 'configuracoes';

// ─── TIPOS ───────────────────────────────────────────────────────────────────

interface DocFiscal {
  id: string; tipo: TipoDoc; numero: string; serie: string; atcud: string;
  cliente_nome: string; cliente_nif: string; cliente_morada: string;
  data_emissao: string; linhas: any[];
  total_sem_iva: number; total_iva: number; total_com_iva: number;
  estado: 'N' | 'A'; funcionario?: string; meio_pagamento?: string;
}

interface Artigo {
  id: string; codigo: string; nome: string; preco: number;
  taxa_iva: number; categoria: string; cor?: string; emoji?: string;
  stock?: number; unidade?: string; venda_peso?: boolean; venda_peso_balanca?: boolean;
  motivo_isencao?: string; imagem?: string; barcode?: string;
  tamanho_botao?: 'pequeno' | 'medio' | 'grande'; ordem?: number;
}

interface LinhaPos {
  artigo: Artigo; quantidade: number; preco_unit: number;
  desconto: number; taxa_iva: number;
}

interface PedidoCozinha {
  id: string; mesa: string; linhas: { nome: string; quantidade: number; obs?: string }[];
  hora: string; impresso: boolean;
}

interface Funcionario {
  id: string; nome: string; pin: string; perfil: 'admin' | 'operador' | 'supervisor';
  ativo: boolean; turno_inicio?: string;
}

interface MovimentoCaixa {
  tipo: 'venda' | 'entrada' | 'saida'; valor: number; descricao: string;
  hora: string; funcionario?: string; meio_pagamento?: string;
}

interface Mesa {
  id: string; numero: number; nome: string; estado: 'livre' | 'ocupada' | 'reservada';
  linhas: LinhaPos[]; cliente?: string; abertura?: string; lugares: number;
  hora_reserva?: string; nome_reserva?: string;
  posX?: number; posY?: number; forma?: 'quadrada' | 'redonda';
  sala?: string; imagemCustom?: string; tipo?: 'mesa' | 'balcao' | 'esplanada';
}

interface Sala {
  id: string; nome: string; imagemFundo?: string;
}

interface ModeloImpressao {
  largura: number;
  mostrar_logo: boolean; mostrar_atcud: boolean; mostrar_qrcode: boolean;
  cabecalho: string; rodape: string; tamanho_fonte: number;
  mostrar_nif_empresa: boolean; mostrar_morada_empresa: boolean;
  mostrar_linha_separadora: boolean; tipo_linha: 'solida' | 'tracejada' | 'asteriscos';
  mostrar_totais_iva: boolean; mostrar_codigo_barras: boolean;
  linhas_personalizadas: { id: string; texto: string; posicao: 'cabecalho' | 'rodape' | 'apos_artigos'; ativo: boolean }[];
  tipo_papel: 'talao' | 'a4';
}

interface StockItem {
  artigo_id: string; artigo_nome: string; quantidade: number;
  quantidade_minima: number; ultima_entrada?: string; ultima_saida?: string;
  custo_unitario?: number;
}

// ─── CONSTANTES ──────────────────────────────────────────────────────────────

const TIPOS: Record<TipoDoc, { label: string; icon: string; cor: string; desc: string }> = {
  FS: { label: 'Fatura Simplificada', icon: '🧾', cor: '#2563eb', desc: 'Consumidor final, até 1000€ sem NIF' },
  FR: { label: 'Fatura-Recibo',       icon: '📋', cor: '#7c3aed', desc: 'Fatura e recibo em simultâneo' },
  FT: { label: 'Fatura',             icon: '📄', cor: '#059669', desc: 'Fatura standard com NIF do cliente' },
  NC: { label: 'Nota de Crédito',    icon: '↩️', cor: '#d97706', desc: 'Devolução ou correção de fatura' },
  RC: { label: 'Recibo',             icon: '✅', cor: '#0891b2', desc: 'Recibo de pagamento' },
  GT: { label: 'Guia de Transporte', icon: '🚚', cor: '#7c3aed', desc: 'Guia de transporte de mercadorias' },
};

const TAXAS_IVA = [
  { valor: 23, label: '23%', desc: 'Taxa Normal' },
  { valor: 13, label: '13%', desc: 'Taxa Intermédia' },
  { valor: 6,  label: '6%',  desc: 'Taxa Reduzida' },
  { valor: 0,  label: '0%',  desc: 'Isento' },
];

const MOTIVOS_ISENCAO = [
  { codigo: 'M01', descricao: 'Artigo 16.º n.º 6 alínea c) do CIVA' },
  { codigo: 'M02', descricao: 'Artigo 6.º do Decreto-Lei n.º 198/90, de 19/06' },
  { codigo: 'M04', descricao: 'Isento artigo 13.º do CIVA' },
  { codigo: 'M05', descricao: 'Isento artigo 14.º do CIVA' },
  { codigo: 'M06', descricao: 'Isento artigo 15.º do CIVA' },
  { codigo: 'M07', descricao: 'Isento artigo 9.º do CIVA' },
  { codigo: 'M08', descricao: 'IVA — Regime de caixa (artigo 35.º-A do CIVA)' },
  { codigo: 'M09', descricao: 'IVA — Autoliquidação (artigo 2.º n.º 1 alínea i) do CIVA)' },
  { codigo: 'M10', descricao: 'IVA — Regime de inversão do sujeito passivo' },
  { codigo: 'M11', descricao: 'Regime especial — Agências de viagem (artigo 70.º do CIVA)' },
  { codigo: 'M12', descricao: 'Regime especial — Ouro para investimento (artigo 72.º do CIVA)' },
  { codigo: 'M13', descricao: 'Regime especial — Tabaco manufacturado' },
  { codigo: 'M14', descricao: 'Regime especial — Bens em segunda mão (DL n.º 199/96)' },
  { codigo: 'M16', descricao: 'Isento artigo 14.º do RITI' },
  { codigo: 'M19', descricao: 'Outras isenções — não conferem direito à dedução' },
  { codigo: 'M20', descricao: 'IVA — Regime forfetário agrícola (artigo 59.º-D n.º 2)' },
  { codigo: 'M21', descricao: 'IVA — Não confere direito à dedução (artigo 72.º n.º 4)' },
  { codigo: 'M25', descricao: 'Mercadorias à consignação' },
  { codigo: 'M30', descricao: 'IVA — Subcontratação (Portaria 101/2006)' },
  { codigo: 'M31', descricao: 'IVA — Autoliquidação (construção civil — DL 21/2007)' },
  { codigo: 'M32', descricao: 'IVA — Autoliquidação (vidro e papel — Lei 16/2013)' },
  { codigo: 'M33', descricao: 'IVA — Autoliquidação (sucatas e desperdícios — DL 195/2012)' },
  { codigo: 'M40', descricao: 'IVA — Regime de isenção (artigo 53.º do CIVA)' },
  { codigo: 'M41', descricao: 'IVA — Isenção — pequenos retalhistas (artigo 60.º do CIVA)' },
  { codigo: 'M42', descricao: 'IVA — Regime de isenção com direito à dedução' },
  { codigo: 'M43', descricao: 'IVA — Isenção do regime de caixa — especial' },
  { codigo: 'M99', descricao: 'Não sujeito; não tributado (ou similar)' },
];

const MEIOS_PAGAMENTO = [
  { id: 'dinheiro', label: 'Dinheiro', icon: '💵', cor: '#059669' },
  { id: 'multibanco', label: 'Multibanco', icon: '💳', cor: '#2563eb' },
  { id: 'mbway', label: 'MB Way', icon: '📱', cor: '#7c3aed' },
  { id: 'visa', label: 'Visa/MC', icon: '💳', cor: '#1d4ed8' },
  { id: 'transferencia', label: 'Transferência', icon: '🏦', cor: '#0891b2' },
  { id: 'cheque', label: 'Cheque', icon: '📝', cor: '#6b7280' },
  { id: 'vale', label: 'Vale/Oferta', icon: '🎁', cor: '#d97706' },
];

const ARTIGOS_DEMO: Artigo[] = [
  { id: '1', codigo: 'BEB001', nome: 'Café Expresso', preco: 0.85, taxa_iva: 6, categoria: 'Bebidas', emoji: '☕', ordem: 1 },
  { id: '2', codigo: 'BEB002', nome: 'Galão', preco: 1.27, taxa_iva: 6, categoria: 'Bebidas', emoji: '🥛', ordem: 2 },
  { id: '3', codigo: 'BEB003', nome: 'Água 0.5L', preco: 0.85, taxa_iva: 6, categoria: 'Bebidas', emoji: '💧', ordem: 3 },
  { id: '4', codigo: 'BEB004', nome: 'Sumo Laranja', preco: 2.65, taxa_iva: 6, categoria: 'Bebidas', emoji: '🍊', ordem: 4 },
  { id: '5', codigo: 'REF001', nome: 'Prato do Dia', preco: 9.01, taxa_iva: 13, categoria: 'Refeições', emoji: '🍽️', ordem: 1 },
  { id: '6', codigo: 'REF002', nome: 'Sandes Mista', preco: 3.72, taxa_iva: 13, categoria: 'Refeições', emoji: '🥪', ordem: 2 },
  { id: '7', codigo: 'REF003', nome: 'Tosta', preco: 2.65, taxa_iva: 13, categoria: 'Refeições', emoji: '🍞', ordem: 3 },
  { id: '8', codigo: 'SOB001', nome: 'Pastel de Nata', preco: 1.27, taxa_iva: 6, categoria: 'Sobremesas', emoji: '🥐', ordem: 1 },
  { id: '9', codigo: 'SOB002', nome: 'Bolo de Bolacha', preco: 2.65, taxa_iva: 6, categoria: 'Sobremesas', emoji: '🎂', ordem: 2 },
  { id: '10', codigo: 'SNK001', nome: 'Batata Frita', preco: 1.91, taxa_iva: 13, categoria: 'Snacks', emoji: '🍟', ordem: 1 },
  { id: '11', codigo: 'SRV001', nome: 'Serviço de Mesa', preco: 1.85, taxa_iva: 23, categoria: 'Serviços', emoji: '🍴', ordem: 1 },
  { id: '12', codigo: 'BEB005', nome: 'Cerveja', preco: 1.91, taxa_iva: 13, categoria: 'Bebidas', emoji: '🍺', ordem: 5 },
  { id: '13', codigo: 'CAR001', nome: 'Queijo (por kg)', preco: 12.00, taxa_iva: 6, categoria: 'Charcutaria', emoji: '🧀', venda_peso: true, ordem: 1 },
];

const MESAS_DEMO: Mesa[] = [
  { id: 'm1', numero: 1, nome: 'Mesa 1', estado: 'livre', linhas: [], lugares: 4, tipo: 'mesa', sala: 'sala1' },
  { id: 'm2', numero: 2, nome: 'Mesa 2', estado: 'ocupada', linhas: [], cliente: 'Mesa 2', abertura: new Date(Date.now() - 3600000).toISOString(), lugares: 2, tipo: 'mesa', sala: 'sala1' },
  { id: 'm3', numero: 3, nome: 'Mesa 3', estado: 'livre', linhas: [], lugares: 4, tipo: 'mesa', sala: 'sala1' },
  { id: 'm4', numero: 4, nome: 'Esplanada 1', estado: 'reservada', linhas: [], lugares: 6, tipo: 'esplanada', sala: 'sala2' },
  { id: 'm5', numero: 5, nome: 'Esplanada 2', estado: 'livre', linhas: [], lugares: 4, tipo: 'esplanada', sala: 'sala2' },
  { id: 'm6', numero: 6, nome: 'Balcão', estado: 'ocupada', linhas: [], lugares: 1, abertura: new Date(Date.now() - 1800000).toISOString(), tipo: 'balcao', sala: 'sala1' },
];

const SALAS_DEMO: Sala[] = [
  { id: 'sala1', nome: 'Interior' },
  { id: 'sala2', nome: 'Esplanada' },
];

const CF = 'Consumidor Final';
const modeloDefault: ModeloImpressao = {
  largura: 80, mostrar_logo: true, mostrar_atcud: true, mostrar_qrcode: true,
  cabecalho: 'Obrigado pela sua visita!', rodape: 'Volte sempre!',
  tamanho_fonte: 12, mostrar_nif_empresa: true, mostrar_morada_empresa: true,
  mostrar_linha_separadora: true, tipo_linha: 'tracejada',
  mostrar_totais_iva: true, mostrar_codigo_barras: false,
  linhas_personalizadas: [],
  tipo_papel: 'talao',
};

// ─── ESTILOS BASE ─────────────────────────────────────────────────────────────

const inp: React.CSSProperties = {
  width: '100%', padding: '9px 12px', border: '1.5px solid #e2e8f0',
  borderRadius: 8, fontSize: 13, boxSizing: 'border-box',
  fontFamily: 'inherit', outline: 'none', background: 'white',
  transition: 'border-color 0.15s',
};
const btn = (bg = '#0f172a', color = 'white'): React.CSSProperties => ({
  padding: '9px 18px', borderRadius: 8, border: 'none', background: bg,
  color, cursor: 'pointer', fontWeight: 700, fontSize: 13, fontFamily: 'inherit',
  transition: 'opacity 0.15s, transform 0.1s',
  display: 'inline-flex', alignItems: 'center', gap: 6,
});

// CSS global injection
const injectStyles = () => {
  if (document.getElementById('fft-styles')) return;
  const s = document.createElement('style');
  s.id = 'fft-styles';
  s.textContent = `
    .fft-inp:focus { border-color: #6366f1 !important; box-shadow: 0 0 0 3px rgba(99,102,241,0.12); }
    .fft-btn:hover { opacity: 0.88; transform: translateY(-1px); }
    .fft-btn:active { transform: translateY(0); }
    .fft-card { background: white; border-radius: 14px; box-shadow: 0 1px 3px rgba(0,0,0,0.07), 0 4px 16px rgba(0,0,0,0.04); border: 1px solid #f1f5f9; }
    .fft-row:hover { background: #f8fafc !important; }
    .fft-tag { display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:99px;font-size:11px;font-weight:700; }
    .fft-pos-art { transition: all 0.12s cubic-bezier(.2,.8,.3,1); position:relative; overflow:hidden; }
    .fft-pos-art::before { content:''; position:absolute; inset:0; background:linear-gradient(135deg,rgba(255,255,255,0.06),transparent); pointer-events:none; }
    .fft-pos-art:hover { border-color: rgba(99,102,241,0.6) !important; background: rgba(99,102,241,0.12) !important; transform: translateY(-3px) scale(1.02); box-shadow: 0 8px 24px rgba(99,102,241,0.25); }
    .fft-pos-art:active { transform: translateY(0) scale(0.98); }
    .pos-cat-btn { transition: all 0.15s; position:relative; overflow:hidden; }
    .pos-cat-btn:hover { opacity:0.85; }
    .pos-mesa-card { transition: all 0.2s cubic-bezier(.2,.8,.3,1); }
    .pos-mesa-card:hover { transform: translateY(-4px); }
    @keyframes fft-slide-up { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:none; } }
    @keyframes fft-pulse { 0%,100%{opacity:1} 50%{opacity:0.6} }
    .fft-anim { animation: fft-slide-up 0.2s ease; }
    .fft-fullscreen { position:fixed!important;inset:0!important;z-index:9998!important;border-radius:0!important; }
    .fft-ocupada-pulse { animation: fft-pulse 2s infinite; }
    ::-webkit-scrollbar { width: 4px; height: 4px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 99px; }
    .pos-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); }
    .pos-cart-item { transition: background 0.12s; }
    .pos-cart-item:hover { background: rgba(99,102,241,0.04) !important; }
  `;
  document.head.appendChild(s);
};

// ─── HOOK PERSISTÊNCIA ───────────────────────────────────────────────────────
function useLocalStorage<T>(key: string, initialValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [state, setState] = React.useState<T>(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : initialValue;
    } catch { return initialValue; }
  });
  const setPersisted: React.Dispatch<React.SetStateAction<T>> = (value) => {
    setState(prev => {
      const next = typeof value === 'function' ? (value as (p: T) => T)(prev) : value;
      try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
      return next;
    });
  };
  return [state, setPersisted];
}

// ─── COMPONENTE PRINCIPAL ─────────────────────────────────────────────────────

export default function FaturacaoFiscalTab({ licencaStatus }: { licencaStatus?: any }) {
  injectStyles();
  const { success, error, confirm } = useToast();
  const [docs, setDocs] = useState<DocFiscal[]>([]);
  const [loading, setLoading] = useState(true);
  const [vista, setVista] = useState<VistaMain>('dashboard');
  const [tipoDoc, setTipoDoc] = useState<TipoDoc>('FT');
  const [filtroTipo, setFiltroTipo] = useState<string>('todos');
  const [series, setSeries] = useState<string[]>(['A']);
  const [serie, setSerie] = useState('A');
  const [novaSerie, setNovaSerie] = useState('');
  const [showNovaSerie, setShowNovaSerie] = useState(false);

  // Empresa
  const [empresa, setEmpresa] = useState<any>({});
  const [showEmpresa, setShowEmpresa] = useState(false);
  const [editEmpresa, setEditEmpresa] = useState<any>({});
  const [savingEmpresa, setSavingEmpresa] = useState(false);

  // Clientes
  const [clientes, setClientes] = useState<any[]>([]);
  const [clienteNome, setClienteNome] = useState(CF);
  const [clienteNif, setClienteNif] = useState('');
  const [clienteMorada, setClienteMorada] = useState('');
  const [pesquisaCliente, setPesquisaCliente] = useState('');
  const [showDropCliente, setShowDropCliente] = useState(false);
  const [showNovoCliente, setShowNovoCliente] = useState(false);
  const [ncNome, setNcNome] = useState(''); const [ncNif, setNcNif] = useState(''); const [ncMorada, setNcMorada] = useState('');
  const pesqRef = useRef<HTMLInputElement>(null);

  // NC
  const [faturaAssociada, setFaturaAssociada] = useState('');
  const [docsEmitidos, setDocsEmitidos] = useState<DocFiscal[]>([]);

  // Linhas fatura
  const [linhas, setLinhas] = useState([{ descricao: '', quantidade: 1, preco_unitario: 0, taxa_iva: 23, motivo_isencao: '' }]);
  const [saving, setSaving] = useState(false);

  // POS — estados persistidos em localStorage
  const [artigos, setArtigos] = useLocalStorage<Artigo[]>('fft_artigos', ARTIGOS_DEMO);
  const [categorias, setCategorias] = useLocalStorage<string[]>('fft_categorias', ['Todos', 'Bebidas', 'Refeições', 'Sobremesas', 'Snacks', 'Serviços', 'Charcutaria']);
  const [mesas, setMesas] = useLocalStorage<Mesa[]>('fft_mesas', MESAS_DEMO);
  const [salas, setSalas] = useLocalStorage<Sala[]>('fft_salas', SALAS_DEMO);
  const [salaAtiva, setSalaAtiva] = useLocalStorage<string>('fft_sala_ativa', 'sala1');
  const [imagemFundoPos, setImagemFundoPos] = useLocalStorage<string>('fft_pos_fundo', '');
  const [imagemFundoVendas, setImagemFundoVendas] = useLocalStorage<string>('fft_vendas_fundo', '');
  const [caixaAberta, setCaixaAberta] = useLocalStorage<boolean>('fft_caixa_aberta', false);
  const [fundoCaixa, setFundoCaixa] = useLocalStorage<number>('fft_fundo_caixa', 50);
  const [movimentosCaixa, setMovimentosCaixa] = useLocalStorage<MovimentoCaixa[]>('fft_movimentos_caixa', []);
  const [mapaDocFuncionario, setMapaDocFuncionario] = useLocalStorage<Record<string, string>>('fft_doc_funcionario', {});
  const [funcionarios, setFuncionarios] = useLocalStorage<Funcionario[]>('fft_funcionarios', [
    { id: '1', nome: 'Administrador', pin: '1234', perfil: 'admin', ativo: true },
    { id: '2', nome: 'Operador 1', pin: '0000', perfil: 'operador', ativo: true },
  ]);
  const [linhasPos, setLinhasPos] = useState<LinhaPos[]>([]);
  const [categoriaPos, setCategoriaPos] = useState('Todos');
  const [pesquisaPos, setPesquisaPos] = useState('');
  const [descontoGlobal, setDescontoGlobal] = useState(0);
  const [meiosPagSel, setMeiosPagSel] = useState<{ meio: string; valor: number }[]>([]);
  const [showPagamento, setShowPagamento] = useState(false);
  const [valorEntregue, setValorEntregue] = useState('');
  const [tipoDocPos, setTipoDocPos] = useState<TipoDoc>('FS');
  const [clientePosNome, setClientePosNome] = useState(CF);
  const [clientePosNif, setClientePosNif] = useState('');
  const [savingPos, setSavingPos] = useState(false);
  const [funcionarioAtivo, setFuncionarioAtivo] = useState<Funcionario | null>(null);
  const [showLoginFuncionario, setShowLoginFuncionario] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [showNovoArtigo, setShowNovoArtigo] = useState(false);
  const [editandoArtigo, setEditandoArtigo] = useState<Artigo | null>(null);
  const [novoArtigo, setNovoArtigo] = useState<Partial<Artigo>>({ taxa_iva: 23, categoria: 'Bebidas', emoji: '📦', tamanho_botao: 'medio' });
  const [showDescLinha, setShowDescLinha] = useState<number | null>(null);
  const [posFullscreen, setPosFullscreen] = useState(false);

  // Configurações de impressoras persistidas
  type ConfigImpressora = {
    ativa: boolean; nome: string; tipo: 'talao' | 'a4' | 'cozinha';
    largura: 58 | 80; driver: 'browser' | 'rede' | 'usb' | 'windows';
    endereco: string; silenciosa: boolean;
  };
  const [impressoras, setImpressoras] = useLocalStorage<ConfigImpressora[]>('fft_impressoras', []);
  const impressoraTalao = impressoras.find(i => i.ativa && i.tipo === 'talao');
  const impressoraA4 = impressoras.find(i => i.ativa && i.tipo === 'a4');
  const impressoraCozinha = impressoras.find(i => i.ativa && i.tipo === 'cozinha');

  type ConfigVisor = { ativo: boolean; porta: string; baud: number; msgInicial: string; msgPosVenda: string; };
  // Todos os protocolos de balança suportados
  type ProtocoloBalanca =
    | 'toledo' | 'filizola' | 'cas' | 'generico'
    | 'mettler_toledo_ind' | 'ohaus' | 'sartorius' | 'kern'
    | 'avery_berkel' | 'digi' | 'bizerba' | 'ishida'
    | 'cooper_atkins' | 'adam_equipment' | 'fairbanks'
    | 'radwag' | 'citizen' | 'and_weighing' | 'minebea_intec'
    | 'pcb_piezotronics' | 'rice_lake' | 'salter' | 'seca'
    | 'nci' | 'accu_weigh' | 'excell'
    | 'tisa' | 'nci_weightronix' | 'samsung_scale' | 'towa' | 'graviton' | 'epelsa'
    | 'ruby_ipv_continuo' | 'ruby_cpu_continuo' | 'ruby_cpu_manual';
  type ConfigBalanca = { ativa: boolean; porta: string; baud: number; databits: number; stopbits: number; parity: string; protocolo: ProtocoloBalanca; };
  // Máquina de pagamentos (TPA)
  type ProtocoloTPA = 'sibs_pos' | 'sice' | 'ingenico_telium' | 'verifone' | 'pax' | 'castles' | 'generico_serial' | 'generico_tcp';
  type ConfigTPA = { ativa: boolean; nome: string; protocolo: ProtocoloTPA; porta: string; baud: number; endereco_ip: string; porta_tcp: number; timeout: number; };
  const [configTPA, setConfigTPA] = useLocalStorage<ConfigTPA>('fft_tpa', { ativa: false, nome: 'TPA', protocolo: 'sibs_pos', porta: 'COM1', baud: 9600, endereco_ip: '', porta_tcp: 8000, timeout: 60 });
  const [configVisor, setConfigVisor] = useLocalStorage<ConfigVisor>('fft_visor', { ativo: false, porta: 'COM4', baud: 9600, msgInicial: 'Bem-vindo!', msgPosVenda: 'Obrigado! Volte sempre!' });
  const [configBalanca, setConfigBalanca] = useLocalStorage<ConfigBalanca>('fft_balanca', { ativa: false, porta: 'COM3', baud: 9600, databits: 8, stopbits: 1, parity: 'none', protocolo: 'toledo' });
  const [pesoBalanca, setPesoBalanca] = useState<number | null>(null);
  const [lendoPeso, setLendoPeso] = useState(false);
  const [artigoAguardaPeso, setArtigoAguardaPeso] = useState<any>(null);
  const [posView, setPosView] = useState<'catalogo' | 'mesas'>('mesas');
  // Pedidos de cozinha
  const [pedidosCozinha, setPedidosCozinha] = useLocalStorage<PedidoCozinha[]>('fft_pedidos_cozinha', []);
  const [showPedidoCozinha, setShowPedidoCozinha] = useState(false);
  // Leitor de código de barras no POS
  const [barcodeInput, setBarcodeInput] = useState('');
  const barcodeRef = useRef<HTMLInputElement>(null);
  const barcodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Fecho de caixa — opções de impressão
  const [fechoMostrarArtigos, setFechoMostrarArtigos] = useLocalStorage<boolean>('fft_fecho_artigos', true);
  const [fechoMostrarFaturas, setFechoMostrarFaturas] = useLocalStorage<boolean>('fft_fecho_faturas', true);
  const [showFechoModal, setShowFechoModal] = useState(false);
  const [fechoAcao, setFechoAcao] = useState<'imprimir' | 'fechar' | null>(null);
  const [mesaAtiva, setMesaAtiva] = useState<Mesa | null>(null);
  const [showGestaoMesas, setShowGestaoMesas] = useState(false);
  const [showReservarMesa, setShowReservarMesa] = useState<Mesa | null>(null);
  const [editarMesas, setEditarMesas] = useState(false);
  const [mesaEditNome, setMesaEditNome] = useState<string | null>(null);
  const [showQtdArtigo, setShowQtdArtigo] = useState<{ idx: number; qtd: number } | null>(null);
  const [showReimpressao, setShowReimpressao] = useState(false);
  const [showAnulacao, setShowAnulacao] = useState<DocFiscal | null>(null);
  const [motivoAnulacao, setMotivoAnulacao] = useState('');
  const [showConfirmImpressao, setShowConfirmImpressao] = useState<{ doc: any } | null>(null);
  const [showSelecionarCliente, setShowSelecionarCliente] = useState(false);
  const [showCriarClientePos, setShowCriarClientePos] = useState(false);
  const [novaCategoria, setNovaCategoria] = useState('');
  const [showNovaCategoria, setShowNovaCategoria] = useState(false);
  const [editandoOrdemArtigos, setEditandoOrdemArtigos] = useState(false);
  const [dragArtigo, setDragArtigo] = useState<string | null>(null);
  const [dragCategoria, setDragCategoria] = useState<string | null>(null);
  const [showAberturaCaixa, setShowAberturaCaixa] = useState(false);
  const [fundoAbertura, setFundoAbertura] = useState('');
  const [showPosConfigs, setShowPosConfigs] = useState(false);
  const [posLoginPendente, setPosLoginPendente] = useState(false);
  const [showQtdSelector, setShowQtdSelector] = useState(false);
  const [qtdProxArtigo, setQtdProxArtigo] = useState<number>(1); // quantidade a usar no próximo artigo

  const [editFuncionario, setEditFuncionario] = useState<Partial<Funcionario> | null>(null);

  // Fecho de caixa
  const [showFecho, setShowFecho] = useState(false);

  // Dashboard
  const [dashDateFrom, setDashDateFrom] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [dashDateTo, setDashDateTo] = useState(() => new Date().toISOString().split('T')[0]);

  // Stocks
  const [stocks, setStocks] = useState<StockItem[]>(
    ARTIGOS_DEMO.map(a => ({ artigo_id: a.id, artigo_nome: a.nome, quantidade: Math.floor(Math.random() * 100) + 5, quantidade_minima: 5, custo_unitario: a.preco * 0.4 }))
  );
  const [showMovStock, setShowMovStock] = useState<string | null>(null);
  const [qtdMovStock, setQtdMovStock] = useState('');
  const [tipoMovStock, setTipoMovStock] = useState<'entrada' | 'saida'>('entrada');

  // Modelo impressão
  const [modelo, setModelo] = useState<ModeloImpressao>(modeloDefault);

  useEffect(() => { carregar(); loadEmpresa(); }, []);

  // ── AUTO-FOCUS leitor código de barras no POS ─────────────────────────────
  // Mantém o foco no input do leitor sempre que o POS está activo e não está no ecrã de pagamento
  useEffect(() => {
    if (vista !== 'pos' || showPagamento || showPosConfigs || showLoginFuncionario) return;
    const focusTimer = setInterval(() => {
      if (barcodeRef.current && document.activeElement !== barcodeRef.current) {
        // Só redireciona o foco se nenhum outro input/select estiver activo
        const active = document.activeElement;
        const tag = active?.tagName?.toLowerCase();
        if (tag !== 'input' && tag !== 'select' && tag !== 'textarea') {
          barcodeRef.current.focus();
        }
      }
    }, 500);
    return () => clearInterval(focusTimer);
  }, [vista, showPagamento, showPosConfigs, showLoginFuncionario]);

  // ── DATA ──────────────────────────────────────────────────────────────────────

  const carregar = async () => {
    setLoading(true);
    try {
      const r = await apiFetch(`${API_BASE}/faturacao-fiscal`);
      if (r.ok) {
        const d = await r.json();
        const arr = (Array.isArray(d) ? d : []).map((doc: any) => ({
          ...doc,
          // Garantir que campos numéricos são number (API pode devolver strings)
          total_sem_iva: parseFloat(doc.total_sem_iva) || 0,
          total_iva:     parseFloat(doc.total_iva)     || 0,
          total_com_iva: parseFloat(doc.total_com_iva) || 0,
          linhas: (doc.linhas || []).map((l: any) => ({
            ...l,
            quantidade:    parseFloat(l.quantidade)    || 0,
            preco_unitario: parseFloat(l.preco_unitario) || 0,
            taxa_iva:      parseFloat(l.taxa_iva)      || 0,
            total:         parseFloat(l.total)         || (parseFloat(l.quantidade) * parseFloat(l.preco_unitario) * (1 + parseFloat(l.taxa_iva) / 100)) || 0,
          })),
        }));
        setDocs(arr);
        setDocsEmitidos(arr.filter((x: any) => x.estado === 'N'));
        const s = [...new Set(['A', ...arr.map((x: any) => x.serie).filter(Boolean)])] as string[];
        setSeries(s);
        const mapa: Record<string, any> = {};
        arr.forEach((doc: any) => {
          if (doc.cliente_nif && doc.cliente_nome !== CF) {
            mapa[doc.cliente_nif] = { nome: doc.cliente_nome, nif: doc.cliente_nif, morada: doc.cliente_morada || '' };
          }
        });
        setClientes(Object.values(mapa));
      }
    } catch { }
    finally { setLoading(false); }
  };

  const loadEmpresa = async () => {
    try {
      const r = await apiFetch(`${API_BASE}/branding`);
      if (r.ok) { const d = await r.json(); setEmpresa(d); setEditEmpresa(d); }
    } catch { }
  };

  const guardarEmpresa = async () => {
    setSavingEmpresa(true);
    try {
      const r = await apiFetch(`${API_BASE}/branding`, { method: 'POST', body: JSON.stringify(editEmpresa) });
      if (r.ok) { setEmpresa(editEmpresa); setShowEmpresa(false); success('Dados da empresa guardados!'); }
    } catch { error('Erro', 'Erro ao guardar'); }
    finally { setSavingEmpresa(false); }
  };

  // ── FATURA CLÁSSICA ───────────────────────────────────────────────────────────

  const abrirNovo = () => {
    setClienteNome(CF); setClienteNif(''); setClienteMorada('');
    setFaturaAssociada(''); setPesquisaCliente(''); setShowDropCliente(false); setShowNovoCliente(false);
    setLinhas([{ descricao: '', quantidade: 1, preco_unitario: 0, taxa_iva: 23, motivo_isencao: '' }]);
    setVista('novo');
  };

  const calcBase  = (l: any) => l.quantidade * l.preco_unitario;
  const calcIva   = (l: any) => calcBase(l) * (l.taxa_iva / 100);
  const calcTotal = (l: any) => calcBase(l) + calcIva(l);
  const baseTot   = () => linhas.reduce((a, l) => a + calcBase(l), 0);
  const ivaTot    = () => linhas.reduce((a, l) => a + calcIva(l), 0);
  const totalFin  = () => baseTot() + ivaTot();

  const setLinha = (i: number, campo: string, val: any) =>
    setLinhas(p => p.map((l, idx) => idx === i ? { ...l, [campo]: val } : l));

  const validar = (): string | null => {
    if (!clienteNome.trim()) return 'Nome do cliente obrigatório';
    if (tipoDoc === 'FT' && !clienteNif.trim()) return 'Fatura requer NIF do cliente';
    if (tipoDoc === 'FS' && totalFin() > 1000 && !clienteNif.trim()) return 'Acima de 1000€ requer NIF (art. 40.º CIVA)';
    if (linhas.some(l => !l.descricao.trim())) return 'Todas as linhas precisam de descrição';
    if (linhas.some(l => l.quantidade <= 0)) return 'Quantidade deve ser maior que zero';
    if (linhas.some(l => l.taxa_iva === 0 && !l.motivo_isencao)) return 'Linhas com IVA 0% requerem motivo de isenção';
    return null;
  };

  const emitir = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validar();
    if (err) { error('Validação', err); return; }
    setSaving(true);
    try {
      const r = await apiFetch(`${API_BASE}/faturacao-fiscal`, {
        method: 'POST',
        body: JSON.stringify({
          tipo: tipoDoc, serie, clienteNome, clienteNif, clienteMorada,
          faturaAssociada: tipoDoc === 'NC' ? faturaAssociada : undefined,
          linhas: linhas.map(l => ({ ...l, total: calcTotal(l) })),
        }),
      });
      const d = await r.json();
      if (r.ok) { success('Documento emitido!', d.documento?.numero || ''); setVista('lista'); carregar(); }
      else { error('Erro', d.erro || 'Erro ao emitir'); }
    } catch { error('Erro', 'Erro ao emitir'); }
    finally { setSaving(false); }
  };

  const anular = (doc: DocFiscal) => {
    confirm('Anular Documento', `Anular ${TIPOS[doc.tipo]?.label} ${doc.numero}?\nO documento fica registado como anulado no SAF-T.`, async () => {
      const r = await apiFetch(`${API_BASE}/faturacao-fiscal/${doc.id}/anular`, { method: 'POST' });
      if (r.ok) { success('Anulado'); carregar(); } else { const d = await r.json(); error('Erro', d.erro); }
    }, true);
  };

  const abrirJanelaImpressao = (html: string, silenciosa: boolean) => {
    const w = window.open('', '_blank');
    if (!w) { error('Impressão', 'Popup bloqueado — permita popups para este site'); return; }
    w.document.write(html);
    w.document.close();
    if (silenciosa) {
      // Impressão directa sem mostrar diálogo (o browser pode ainda pedir confirmação na 1ª vez)
      w.focus();
      setTimeout(() => { w.print(); w.close(); }, 300);
    } else {
      setTimeout(() => w.print(), 400);
    }
  };

  const imprimirTalaoLocal = (doc: DocFiscal, cfg?: { largura?: 58 | 80; silenciosa?: boolean }) => {
    const larg = cfg?.largura || impressoraTalao?.largura || modelo.largura || 80;
    const silenciosa = cfg?.silenciosa ?? impressoraTalao?.silenciosa ?? false;
    const m = modelo as any;
    const fs = modelo.tamanho_fonte || 12;
    const sep = modelo.tipo_linha === 'solida' ? '─'.repeat(32) : modelo.tipo_linha === 'tracejada' ? '- '.repeat(16) : '* '.repeat(16);
    const linhasAtivas = (pos: string) => modelo.linhas_personalizadas.filter((l: any) => l.ativo && l.posicao === pos);
    const renderLinhaCustom = (l: any) => l.tipo === 'imagem' && l.imagem
      ? `<div style="text-align:center;margin:3px 0"><img src="${l.imagem}" style="max-width:100%;max-height:50px;object-fit:contain"/></div>`
      : l.texto ? `<div style="text-align:center;font-style:italic">${l.texto}</div>` : '';

    const artHtml = (doc.linhas || []).map((l: any) => {
      const total = (parseFloat(l.quantidade) * parseFloat(l.preco_unitario) * (1 + parseFloat(l.taxa_iva) / 100)).toFixed(2);
      return `<div style="display:flex;justify-content:space-between"><span>${parseFloat(l.quantidade)}x ${l.descricao}</span><span style="font-weight:700">${total} €</span></div>`;
    }).join('');

    const ivaMap: Record<string, { base: number; iva: number }> = {};
    (doc.linhas || []).forEach((l: any) => {
      const taxa = String(parseFloat(l.taxa_iva));
      const base = parseFloat(l.preco_unitario) * parseFloat(l.quantidade);
      const iva = base * parseFloat(l.taxa_iva) / 100;
      if (!ivaMap[taxa]) ivaMap[taxa] = { base: 0, iva: 0 };
      ivaMap[taxa].base += base;
      ivaMap[taxa].iva += iva;
    });
    const ivaHtml = modelo.mostrar_totais_iva ? Object.entries(ivaMap).map(([taxa, v]) =>
      `<div style="display:flex;justify-content:space-between"><span>Base (${taxa}%)</span><span>${v.base.toFixed(2)} €</span></div>
       <div style="display:flex;justify-content:space-between"><span>IVA ${taxa}%</span><span>${v.iva.toFixed(2)} €</span></div>`
    ).join('') : '';

    const meiosPagHtml = (doc.meios_pagamento || []).map((mp: any) =>
      `<div style="display:flex;justify-content:space-between"><span>Pago: ${mp.meio || mp}</span><span>${mp.valor ? fmt(mp.valor) : ''}</span></div>`
    ).join('') || '';

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
    <style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:'Courier New',monospace;font-size:${fs}px;width:${larg}mm;margin:0 auto;padding:8px 10px;color:#000;line-height:1.4}
      .sep{color:#999;overflow:hidden;white-space:nowrap;margin:4px 0}
      .center{text-align:center}
      .bold{font-weight:700}
      .big{font-size:${fs + 4}px;font-weight:900}
      @media print{@page{size:${larg}mm auto;margin:4mm}body{width:100%}}
    </style></head><body>
    ${modelo.mostrar_logo ? (m.imagem_logo
      ? `<div class="center" style="margin-bottom:6px"><img src="${m.imagem_logo}" style="max-width:${larg - 16}mm;max-height:50px;object-fit:contain"/></div>`
      : `<div class="center bold" style="font-size:${fs + 3}px">${empresa.nomeEmpresa || 'EMPRESA'}</div>`) : ''}
    ${modelo.mostrar_nif_empresa ? `<div class="center">NIF: ${empresa.nif || '123456789'}</div>` : ''}
    ${modelo.mostrar_morada_empresa ? `<div class="center">${empresa.morada || ''}</div>` : ''}
    ${modelo.mostrar_linha_separadora ? `<div class="sep">${sep}</div>` : ''}
    ${linhasAtivas('cabecalho').map(renderLinhaCustom).join('')}
    <div class="center bold">FATURA SIMPLIFICADA</div>
    <div>Nº: ${doc.numero}</div>
    ${modelo.mostrar_atcud ? `<div style="font-size:${fs - 1}px;color:#666">ATCUD: ${doc.atcud || 'XXXX-0001'}</div>` : ''}
    <div>${doc.data_emissao ? new Date(doc.data_emissao).toLocaleDateString('pt-PT') : new Date().toLocaleDateString('pt-PT')}</div>
    ${doc.cliente_nome && doc.cliente_nome !== 'Consumidor Final' ? `<div style="font-size:${fs - 1}px">Cliente: ${doc.cliente_nome}${doc.cliente_nif ? ' · NIF:' + doc.cliente_nif : ''}</div>` : ''}
    ${modelo.mostrar_linha_separadora ? `<div class="sep">${sep}</div>` : ''}
    ${modelo.cabecalho ? `<div class="center" style="font-style:italic">${modelo.cabecalho}</div>` : ''}
    ${modelo.mostrar_linha_separadora ? `<div class="sep">${sep}</div>` : ''}
    ${artHtml}
    ${linhasAtivas('apos_artigos').map(renderLinhaCustom).join('')}
    ${modelo.mostrar_linha_separadora ? `<div class="sep">${sep}</div>` : ''}
    ${ivaHtml}
    <div style="display:flex;justify-content:space-between" class="bold"><span>TOTAL</span><span class="big">${fmt(doc.total_com_iva)}</span></div>
    ${meiosPagHtml}
    ${modelo.mostrar_linha_separadora ? `<div class="sep">${sep}</div>` : ''}
    ${modelo.mostrar_qrcode ? `<div class="center" style="margin:6px 0"><div style="display:inline-block;width:60px;height:60px;background:#000;opacity:0.15;border-radius:3px"></div><div style="font-size:${fs - 2}px">QR Code AT</div></div>` : ''}
    ${modelo.rodape ? `<div class="center" style="font-style:italic">${modelo.rodape}</div>` : ''}
    ${linhasAtivas('rodape').map(renderLinhaCustom).join('')}
    ${modelo.mostrar_atcud ? `<div class="center" style="font-size:${fs - 3}px;color:#ccc;margin-top:6px">Proc. por prog. cert. n.º 0000/AT</div>` : ''}
    </body></html>`;

    abrirJanelaImpressao(html, silenciosa);
  };

  const imprimir = async (doc: DocFiscal & { _formatoA4?: boolean }) => {
    const isA4 = !!(doc as any)._formatoA4;
    if (!isA4) {
      // Talão — gerado localmente com o modelo configurado
      imprimirTalaoLocal(doc);
      return;
    }
    // A4 — usa impressora A4 configurada ou abre janela normal
    const silenciosa = impressoraA4?.silenciosa ?? false;
    const r = await apiFetch(`${API_BASE}/faturacao-fiscal/${doc.id}/pdf`);
    const d = r.ok ? await r.json() : null;
    if (d?.html) {
      abrirJanelaImpressao(d.html, silenciosa);
    } else error('Erro', 'Erro ao gerar documento');
  };

  const exportarSAFT = async () => {
    const ano = new Date().getFullYear();
    const r = await apiFetch(`${API_BASE}/faturacao-fiscal/saft?ano=${ano}`);
    if (r.ok) { const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `SAFT_PT_${ano}.xml`; a.click(); success('SAF-T exportado!'); }
    else error('Erro', 'Erro ao exportar SAF-T');
  };

  const adicionarSerie = () => {
    const s = novaSerie.trim().toUpperCase();
    if (!s) return;
    if (!series.includes(s)) setSeries(p => [...p, s]);
    setSerie(s); setNovaSerie(''); setShowNovaSerie(false);
  };

  const selCliente = (c: any) => {
    setClienteNome(c.nome); setClienteNif(c.nif || ''); setClienteMorada(c.morada || '');
    setShowDropCliente(false); setPesquisaCliente('');
  };

  const clientesFiltrados = clientes.filter(c =>
    !pesquisaCliente || c.nome?.toLowerCase().includes(pesquisaCliente.toLowerCase()) || c.nif?.includes(pesquisaCliente)
  );

  // ── POS ───────────────────────────────────────────────────────────────────────

  const totalLinhasPos = () => {
    // preco_unit já inclui IVA — só aplica desconto de linha e global
    const sub = linhasPos.reduce((a, l) => {
      return a + l.quantidade * l.preco_unit * (1 - l.desconto / 100);
    }, 0);
    return sub * (1 - descontoGlobal / 100);
  };

  // Enviar mensagem ao visor (simulado — em produção seria via WebSocket/API ao servidor local)
  const visorMostrar = React.useCallback((linha1: string, linha2 = '') => {
    if (!configVisor.ativo) return;
    // Em produção: POST para servidor local que escreve na porta série
    // Para demonstração mostramos no título da janela
    document.title = `${linha1} | ${linha2}`;
  }, [configVisor.ativo]);

  // Ler peso da balança (simulado — em produção seria via API série)
  const lerPesoBalanca = (): Promise<number> => {
    setLendoPeso(true);
    return new Promise((resolve) => {
      // Simular leitura após 800ms (em produção: comunicação série real)
      setTimeout(() => {
        const pesoSimulado = Math.round((Math.random() * 5 + 0.1) * 1000) / 1000;
        setPesoBalanca(pesoSimulado);
        setLendoPeso(false);
        resolve(pesoSimulado);
      }, 800);
    });
  };

  const adicionarArtigo = async (art: Artigo) => {
    // ⚖️ Venda a peso — ler da balança diretamente
    if (art.venda_peso_balanca) {
      if (configBalanca.ativa) {
        setArtigoAguardaPeso(art);
        visorMostrar('A pesar...', art.nome);
        const peso = await lerPesoBalanca();
        setArtigoAguardaPeso(null);
        if (peso > 0) {
          setLinhasPos(prev => [...prev, { artigo: art, quantidade: peso, preco_unit: art.preco, desconto: 0, taxa_iva: art.taxa_iva }]);
          visorMostrar(art.nome, `${peso.toFixed(3)} kg · ${fmt(peso * art.preco)}`);
          setTimeout(() => visorMostrar(configVisor.msgInicial), 3000);
        }
      } else {
        // Balança não configurada — informar utilizador
        error('Balança não configurada', 'Ative e configure a balança nas Configurações POS');
      }
      return;
    }
    // ⚖️ Venda a peso — solicitar quantidade manualmente
    if (art.venda_peso) {
      setArtigoAguardaPeso(art);
      return;
    }
    const qtd = qtdProxArtigo > 0 ? qtdProxArtigo : 1;
    setLinhasPos(prev => {
      const novasLinhas = (() => {
        if (qtd === 1) {
          const idx = prev.findIndex(l => l.artigo.id === art.id && l.desconto === 0);
          if (idx >= 0) return prev.map((l, i) => i === idx ? { ...l, quantidade: l.quantidade + 1 } : l);
        }
        return [...prev, { artigo: art, quantidade: qtd, preco_unit: art.preco, desconto: 0, taxa_iva: art.taxa_iva }];
      })();
      // Actualizar visor
      const total = novasLinhas.reduce((a, l) => a + l.quantidade * l.preco_unit * (1 - l.desconto / 100), 0) * (1 - descontoGlobal / 100);
      visorMostrar(art.nome, `${fmt(qtd * art.preco)} · Total: ${fmt(total)}`);
      return novasLinhas;
    });
    if (qtd !== 1) { setQtdProxArtigo(1); setShowQtdSelector(false); }
  };

  const removerLinha = (idx: number) => setLinhasPos(p => p.filter((_, i) => i !== idx));
  const alterarQtd = (idx: number, delta: number) => setLinhasPos(p =>
    p.map((l, i) => i === idx ? { ...l, quantidade: Math.max(0.001, l.quantidade + delta) } : l)
  );
  const alterarDescLinha = (idx: number, desc: number) => setLinhasPos(p =>
    p.map((l, i) => i === idx ? { ...l, desconto: Math.min(100, Math.max(0, desc)) } : l)
  );

  // Lookup de código de barras — chamado automaticamente após pausa de digitação
  const lookupBarcode = React.useCallback((code: string) => {
    if (!code.trim()) return;
    const art = artigos.find(a => a.barcode === code.trim() || a.codigo === code.trim());
    if (art) {
      adicionarArtigo(art);
      setBarcodeInput('');
    } else {
      error('Código não encontrado', `Barcode: ${code}`);
      setBarcodeInput('');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artigos]);

  // Enviar pedido para cozinha
  const enviarParaCozinha = () => {
    if (linhasPos.length === 0) { error('Pedido vazio', 'Adicione artigos antes de enviar para a cozinha'); return; }
    const pedido: PedidoCozinha = {
      id: Date.now().toString(),
      mesa: mesaAtiva?.nome || 'Balcão',
      linhas: linhasPos.map(l => ({ nome: l.artigo.nome, quantidade: l.quantidade })),
      hora: new Date().toLocaleTimeString('pt-PT'),
      impresso: false,
    };
    setPedidosCozinha(p => [...p, pedido]);
    // Imprimir para cozinha
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:'Courier New',monospace;font-size:14px;width:80mm;margin:0 auto;padding:10px;line-height:1.5}
      h1{font-size:18px;font-weight:900;text-align:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:8px}
      .mesa{font-size:13px;text-align:center;margin-bottom:6px;font-weight:700}
      .hora{font-size:11px;text-align:center;color:#555;margin-bottom:10px}
      .linha{display:flex;justify-content:space-between;font-size:15px;font-weight:800;padding:4px 0;border-bottom:1px dashed #ccc}
      .qtd{min-width:30px;font-weight:900;font-size:18px}
      @media print{@page{size:80mm auto;margin:3mm}body{width:100%}}
    </style></head><body>
      <h1>🍳 PEDIDO COZINHA</h1>
      <div class="mesa">📍 ${pedido.mesa}</div>
      <div class="hora">⏰ ${pedido.hora}</div>
      ${pedido.linhas.map(l => `<div class="linha"><span class="qtd">${l.quantidade % 1 === 0 ? l.quantidade : l.quantidade.toFixed(3)}x</span><span>${l.nome}</span></div>`).join('')}
      <div style="margin-top:12px;text-align:center;font-size:10px;color:#999">— fim do pedido —</div>
    </body></html>`;
    abrirJanelaImpressao(html, impressoraCozinha?.silenciosa ?? false);
    success('Pedido enviado para a cozinha!', `${pedido.linhas.length} item(s) · ${pedido.mesa}`);
  };

  const limparVenda = () => {
    // Libertar mesa ativa se existir
    if (mesaAtiva) {
      setMesas(p => p.map(m => m.id === mesaAtiva.id
        ? { ...m, estado: 'livre', linhas: [], abertura: undefined, cliente: undefined }
        : m
      ));
      setMesaAtiva(null);
    }
    setLinhasPos([]); setDescontoGlobal(0); setMeiosPagSel([]);
    setValorEntregue(''); setShowPagamento(false);
    setClientePosNome(CF); setClientePosNif('');
    setPosView('mesas');
  };

  const totalPago = () => meiosPagSel.reduce((a, m) => a + m.valor, 0);
  const troco = () => {
    const dinheiroEntregue = parseFloat(valorEntregue) || 0;
    const total = totalLinhasPos();
    const temDinheiro = meiosPagSel.some(m => m.meio === 'dinheiro');
    if (temDinheiro && dinheiroEntregue > 0) return Math.max(0, dinheiroEntregue - total);
    return 0;
  };

  const adicionarMeioPag = (meiId: string) => {
    const restante = totalLinhasPos() - totalPago();
    if (restante <= 0) return;
    setMeiosPagSel(p => {
      const idx = p.findIndex(m => m.meio === meiId);
      if (idx >= 0) return p.map((m, i) => i === idx ? { ...m, valor: m.valor + restante } : m);
      return [...p, { meio: meiId, valor: Math.max(0, restante) }];
    });
  };

  const emitirVendaPos = async () => {
    if (linhasPos.length === 0) { error('POS', 'Adicione artigos à venda'); return; }
    if (totalPago() < totalLinhasPos() - 0.01) { error('POS', 'Valor em falta: ' + fmt(totalLinhasPos() - totalPago())); return; }
    setSavingPos(true);
    try {
      const linhasFatura = linhasPos.map(l => {
        // preco_unit já inclui IVA → calcular base sem IVA para a API
        const precoComIva = l.preco_unit * (1 - l.desconto / 100) * (1 - descontoGlobal / 100);
        const precoSemIva = l.taxa_iva > 0 ? precoComIva / (1 + l.taxa_iva / 100) : precoComIva;
        return {
          descricao: l.artigo.nome,
          quantidade: l.quantidade,
          preco_unitario: precoSemIva,
          taxa_iva: l.taxa_iva,
          motivo_isencao: l.artigo.motivo_isencao || '',
        };
      });
      const r = await apiFetch(`${API_BASE}/faturacao-fiscal`, {
        method: 'POST',
        body: JSON.stringify({
          tipo: tipoDocPos, serie, clienteNome: clientePosNome, clienteNif: clientePosNif,
          clienteMorada: '', linhas: linhasFatura,
          meios_pagamento: meiosPagSel,
          funcionario: funcionarioAtivo?.nome || '',
        }),
      });
      const d = await r.json();
      if (r.ok) {
        // Guardar mapeamento para o dashboard (por id e por número)
        if (funcionarioAtivo?.nome) {
          const mapa: Record<string, string> = {};
          if (d.documento?.id) mapa[String(d.documento.id)] = funcionarioAtivo.nome;
          if (d.documento?.numero) mapa[d.documento.numero] = funcionarioAtivo.nome;
          setMapaDocFuncionario(prev => ({ ...prev, ...mapa }));
        }
        const mov: MovimentoCaixa = {
          tipo: 'venda', valor: totalLinhasPos(),
          descricao: d.documento?.numero || 'Venda POS',
          hora: new Date().toLocaleTimeString('pt-PT'),
          funcionario: funcionarioAtivo?.nome,
          meio_pagamento: meiosPagSel.map(m => m.meio).join(', '),
        };
        setMovimentosCaixa(p => [...p, mov]);
        setShowPagamento(false);
        setShowConfirmImpressao({ doc: d.documento });
        visorMostrar(configVisor.msgPosVenda, `Total: ${fmt(totalLinhasPos())}`);
        limparVenda(); carregar();
      } else { error('Erro', d.erro || 'Erro ao emitir venda'); }
    } catch { error('Erro', 'Erro ao emitir venda'); }
    finally { setSavingPos(false); }
  };

  const artigosFiltrados = artigos
    .filter(a =>
      (categoriaPos === 'Todos' || a.categoria === categoriaPos) &&
      (!pesquisaPos || a.nome.toLowerCase().includes(pesquisaPos.toLowerCase()) || a.codigo.toLowerCase().includes(pesquisaPos.toLowerCase()))
    )
    .sort((a, b) => (a.ordem || 999) - (b.ordem || 999));

  const loginFuncionario = (redirectToMesas = false) => {
    const f = funcionarios.find(f => f.pin === pinInput && f.ativo);
    if (f) {
      setFuncionarioAtivo(f);
      setShowLoginFuncionario(false);
      setPinInput('');
      success(`Bem-vindo, ${f.nome}!`);
      if (redirectToMesas || posLoginPendente) {
        setPosLoginPendente(false);
        setPosView('mesas');
      }
    }
    else { error('PIN Inválido', 'PIN não reconhecido'); setPinInput(''); }
  };

  // ── FECHO DE CAIXA ────────────────────────────────────────────────────────────

  const totalVendasSessao = () => movimentosCaixa.filter(m => m.tipo === 'venda').reduce((a, m) => a + m.valor, 0);
  const totalEntradasSessao = () => movimentosCaixa.filter(m => m.tipo === 'entrada').reduce((a, m) => a + m.valor, 0);
  const totalSaidasSessao = () => movimentosCaixa.filter(m => m.tipo === 'saida').reduce((a, m) => a + m.valor, 0);
  const saldoCaixa = () => fundoCaixa + totalVendasSessao() + totalEntradasSessao() - totalSaidasSessao();

  const imprimirFechoCaixa = () => {
    const agora = new Date();
    const dataHora = agora.toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const meiosPag = vendasPorMeioPag();
    const artVendidos = artigosVendidos();
    const nVendas = movimentosCaixa.filter(m => m.tipo === 'venda').length;
    const ticketMedio = nVendas > 0 ? totalVendasSessao() / nVendas : 0;

    const linhasSep = '─'.repeat(42);

    const meiosPagHtml = Object.entries(meiosPag).length === 0
      ? '<tr><td colspan="2" style="color:#999;font-style:italic">Sem vendas</td></tr>'
      : Object.entries(meiosPag).map(([meio, total]) => {
          const mp = MEIOS_PAGAMENTO.find(m => m.id === meio);
          return `<tr><td>${mp?.icon || ''} ${mp?.label || meio}</td><td style="text-align:right;font-weight:700">${fmt(total as number)}</td></tr>`;
        }).join('');

    const artigosHtml = artVendidos.length === 0
      ? '<tr><td colspan="3" style="color:#999;font-style:italic">Sem artigos vendidos nesta sessão</td></tr>'
      : artVendidos.map(a => `<tr><td>${a.nome}</td><td style="text-align:center">${a.qtd}</td><td style="text-align:right;font-weight:700">${fmt(a.total)}</td></tr>`).join('');

    // Faturas da sessão atual
    const docNumerosSessao = new Set(movimentosCaixa.filter(m => m.tipo === 'venda').map(m => m.descricao));
    const faturasSessao = docs.filter(d => d.estado === 'N' && docNumerosSessao.has(d.numero));
    const faturasHtml = faturasSessao.length === 0
      ? '<tr><td colspan="3" style="color:#999;font-style:italic">Sem faturas nesta sessão</td></tr>'
      : faturasSessao.map(d => `<tr><td style="font-size:10px;font-family:monospace">${d.numero}</td><td style="font-size:10px">${d.cliente_nome}</td><td style="text-align:right;font-weight:700;font-size:10px">${fmt(d.total_com_iva)}</td></tr>`).join('');

    const movimentosHtml = movimentosCaixa.length === 0
      ? '<tr><td colspan="3" style="color:#999;font-style:italic">Sem movimentos</td></tr>'
      : movimentosCaixa.map(m => `<tr>
          <td>${m.tipo === 'venda' ? '🧾' : m.tipo === 'entrada' ? '⬆' : '⬇'} ${m.descricao}</td>
          <td style="text-align:center;font-size:10px;color:#666">${m.hora}${m.funcionario ? ' · ' + m.funcionario : ''}</td>
          <td style="text-align:right;font-weight:700;color:${m.tipo === 'saida' ? '#c0392b' : '#27ae60'}">${m.tipo === 'saida' ? '-' : '+'}${fmt(m.valor)}</td>
        </tr>`).join('');

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Fecho de Caixa</title>
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family:'Courier New',monospace; font-size:12px; width:80mm; margin:0 auto; padding:8px 10px; color:#000; }
    .center { text-align:center; }
    .bold { font-weight:bold; }
    .sep { border:none; border-top:1px dashed #000; margin:8px 0; }
    .sep-solid { border:none; border-top:2px solid #000; margin:8px 0; }
    h1 { font-size:16px; font-weight:900; text-align:center; margin:6px 0 2px; letter-spacing:1px; }
    h2 { font-size:12px; font-weight:700; text-align:center; margin:4px 0; letter-spacing:2px; }
    table { width:100%; border-collapse:collapse; }
    td { padding:2px 3px; font-size:11px; vertical-align:middle; }
    .kpi-row { display:flex; justify-content:space-between; padding:3px 0; }
    .kpi-label { color:#555; }
    .kpi-val { font-weight:700; }
    .total-box { background:#000; color:#fff; padding:8px 10px; text-align:center; margin:8px 0; border-radius:3px; }
    .total-box .val { font-size:22px; font-weight:900; letter-spacing:-0.5px; }
    .total-box .label { font-size:10px; opacity:0.7; margin-bottom:4px; }
    @media print {
      @page { margin:5mm; size:80mm auto; }
      body { width:100%; }
    }
  </style>
</head>
<body>
  <div class="center bold" style="font-size:13px">${empresa.nomeEmpresa || 'EMPRESA, LDA.'}</div>
  ${empresa.nif ? `<div class="center" style="font-size:10px;color:#555">NIF: ${empresa.nif}</div>` : ''}
  ${empresa.morada ? `<div class="center" style="font-size:10px;color:#555">${empresa.morada}</div>` : ''}
  <hr class="sep-solid">
  <h1>FECHO DE CAIXA</h1>
  <div class="center" style="font-size:10px;color:#666;margin-bottom:6px">${dataHora}</div>
  <div class="center" style="font-size:11px;margin-bottom:2px">Operador: <b>${funcionarioAtivo?.nome || 'N/D'}</b></div>
  <hr class="sep">

  <div class="total-box">
    <div class="label">SALDO FINAL EM CAIXA</div>
    <div class="val">${fmt(saldoCaixa())}</div>
  </div>

  <div class="kpi-row"><span class="kpi-label">Fundo inicial:</span><span class="kpi-val">${fmt(fundoCaixa)}</span></div>
  <div class="kpi-row"><span class="kpi-label">Total vendas:</span><span class="kpi-val" style="color:#27ae60">${fmt(totalVendasSessao())}</span></div>
  <div class="kpi-row"><span class="kpi-label">Entradas manuais:</span><span class="kpi-val">${fmt(totalEntradasSessao())}</span></div>
  <div class="kpi-row"><span class="kpi-label">Saídas manuais:</span><span class="kpi-val" style="color:#c0392b">-${fmt(totalSaidasSessao())}</span></div>
  <div class="kpi-row"><span class="kpi-label">Nº de vendas:</span><span class="kpi-val">${nVendas}</span></div>
  <div class="kpi-row"><span class="kpi-label">Ticket médio:</span><span class="kpi-val">${fmt(ticketMedio)}</span></div>
  <hr class="sep">

  <div class="bold" style="margin-bottom:4px">VENDAS POR MEIO DE PAGAMENTO</div>
  <table><tbody>${meiosPagHtml}</tbody></table>
  <hr class="sep">

  <div class="bold" style="margin-bottom:4px">MOVIMENTOS DE CAIXA</div>
  <table>
    <thead><tr>
      <th style="text-align:left;font-size:10px;padding-bottom:3px">Descrição</th>
      <th style="text-align:center;font-size:10px;padding-bottom:3px">Hora</th>
      <th style="text-align:right;font-size:10px;padding-bottom:3px">Valor</th>
    </tr></thead>
    <tbody>${movimentosHtml}</tbody>
  </table>

  ${fechoMostrarArtigos ? `<hr class="sep">
  <div class="bold" style="margin-bottom:4px">ARTIGOS VENDIDOS (ESTA SESSÃO)</div>
  <table>
    <thead><tr>
      <th style="text-align:left;font-size:10px;padding-bottom:3px">Artigo</th>
      <th style="text-align:center;font-size:10px;padding-bottom:3px">Qtd</th>
      <th style="text-align:right;font-size:10px;padding-bottom:3px">Total</th>
    </tr></thead>
    <tbody>${artigosHtml}</tbody>
  </table>` : ''}

  ${fechoMostrarFaturas ? `<hr class="sep">
  <div class="bold" style="margin-bottom:4px">FATURAS DESTA SESSÃO (${faturasSessao.length})</div>
  <table>
    <thead><tr>
      <th style="text-align:left;font-size:10px;padding-bottom:3px">Nº</th>
      <th style="text-align:left;font-size:10px;padding-bottom:3px">Cliente</th>
      <th style="text-align:right;font-size:10px;padding-bottom:3px">Total</th>
    </tr></thead>
    <tbody>${faturasHtml}</tbody>
  </table>` : ''}

  <hr class="sep-solid">

  <div class="center" style="font-size:10px;color:#666;margin-top:4px">Documento interno — não tem valor fiscal</div>
  <div class="center" style="font-size:10px;color:#666">${dataHora}</div>
  <br>
</body>
</html>`;

    const w = window.open('', '_blank', 'width=400,height=700');
    if (w) {
      w.document.write(html);
      w.document.close();
      setTimeout(() => { w.print(); }, 400);
    }
  };

  const vendasPorMeioPag = () => {
    const mapa: Record<string, number> = {};
    movimentosCaixa.filter(m => m.tipo === 'venda').forEach(m => {
      const meios = (m.meio_pagamento || 'outro').split(', ');
      meios.forEach(mp => { mapa[mp] = (mapa[mp] || 0) + m.valor / meios.length; });
    });
    return mapa;
  };

  const artigosVendidos = () => {
    // Apenas artigos da sessão atual (movimentos de caixa do tipo venda)
    // Agrupados por nome a partir das linhas de venda registadas na sessão
    const mapa: Record<string, { nome: string; qtd: number; total: number }> = {};
    // Cruzar movimentos da sessão com docs emitidos na sessão
    const docNumerosSessao = new Set(movimentosCaixa.filter(m => m.tipo === 'venda').map(m => m.descricao));
    docs.filter(d => d.estado === 'N' && docNumerosSessao.has(d.numero)).forEach(doc => {
      (doc.linhas || []).forEach((l: any) => {
        if (!mapa[l.descricao]) mapa[l.descricao] = { nome: l.descricao, qtd: 0, total: 0 };
        mapa[l.descricao].qtd += l.quantidade;
        mapa[l.descricao].total += l.total || 0;
      });
    });
    return Object.values(mapa).sort((a, b) => b.total - a.total);
  };

  // ── HELPERS ───────────────────────────────────────────────────────────────────

  const fmt     = (v: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(isNaN(v) || !isFinite(v) ? 0 : v);
  const fmtData = (d: string) => new Date(d).toLocaleDateString('pt-PT');
  const docsFiltrados = docs.filter(d => filtroTipo === 'todos' || d.tipo === filtroTipo);
  const temAcesso = !licencaStatus || licencaStatus?.modulos?.includes('faturacao-fiscal');

  if (!temAcesso) return (
    <div style={{ background: 'white', borderRadius: 16, padding: 60, textAlign: 'center' }}>
      <div style={{ fontSize: 60, marginBottom: 16 }}>🔒</div>
      <h3 style={{ color: '#1f2937' }}>Módulo de Faturação Fiscal</h3>
      <p style={{ color: '#6b7280' }}>Requer licença de Faturação.</p>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // MODAIS
  // ═══════════════════════════════════════════════════════════════════════════

  const ModalEmpresa = () => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(4px)' }}>
      <div className="fft-anim" style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 580, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 32px 80px rgba(0,0,0,0.25)' }}>
        <div style={{ padding: '22px 28px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, color: '#0f172a', fontSize: 17, fontWeight: 800 }}>🏢 Dados da Empresa Emissora</h3>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94a3b8' }}>Aparecem nos talões, faturas e recibos emitidos</p>
          </div>
          <button onClick={() => setShowEmpresa(false)} style={{ background: '#f1f5f9', border: 'none', fontSize: 16, cursor: 'pointer', color: '#64748b', width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
        </div>
        <div style={{ padding: 28 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {[
              { l: 'Nome da Empresa *', k: 'nomeEmpresa', p: 'Empresa, Lda.', full: true },
              { l: 'NIF *', k: 'nif', p: '123456789' },
              { l: 'Telefone', k: 'telefone', p: '+351 9xx xxx xxx' },
              { l: 'Email', k: 'email', p: 'geral@empresa.pt' },
              { l: 'Morada', k: 'morada', p: 'Rua, Número', full: true },
              { l: 'Localidade', k: 'cidade', p: 'Lisboa' },
              { l: 'Código Postal', k: 'cp', p: '1000-001' },
              { l: 'Website', k: 'website', p: 'www.empresa.pt' },
              { l: 'IBAN', k: 'iban', p: 'PT50 0000 0000 0000 0000 0000 0', full: true },
              { l: 'Capital Social (€)', k: 'capital_social', p: '5.000,00' },
              { l: 'Conservatória / NIPC', k: 'conservatoria', p: 'Conservatória do Reg. Com. de Lisboa' },
            ].map(f => (
              <div key={f.k} style={(f as any).full ? { gridColumn: '1 / -1' } : {}}>
                <label style={{ display: 'block', fontWeight: 700, fontSize: 11, color: '#64748b', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.4px' }}>{f.l}</label>
                <input value={(editEmpresa as any)[f.k] || ''} onChange={e => setEditEmpresa((p: any) => ({ ...p, [f.k]: e.target.value }))}
                  placeholder={f.p} style={inp} className="fft-inp" />
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 28, justifyContent: 'flex-end' }}>
            <button onClick={() => setShowEmpresa(false)} style={{ padding: '10px 20px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', color: '#374151', fontSize: 13, fontWeight: 600 }}>Cancelar</button>
            <button onClick={guardarEmpresa} disabled={savingEmpresa} className="fft-btn" style={{ ...btn('#4f46e5'), opacity: savingEmpresa ? 0.6 : 1 }}>
              {savingEmpresa ? '⏳ A guardar...' : '💾 Guardar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const ModalLoginFuncionario = ({ redirectToMesas = false, onCancel }: { redirectToMesas?: boolean; onCancel?: () => void }) => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(6px)' }}>
      <div className="fft-anim" style={{ background: 'white', borderRadius: 24, padding: 36, width: 320, textAlign: 'center', boxShadow: '0 32px 80px rgba(0,0,0,0.4)' }}>
        <div style={{ width: 64, height: 64, borderRadius: 20, background: '#f0f0ff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, margin: '0 auto 16px' }}>🔐</div>
        <h3 style={{ margin: '0 0 6px', color: '#0f172a', fontSize: 20, fontWeight: 800 }}>Identificação do Operador</h3>
        <p style={{ color: '#94a3b8', fontSize: 13, margin: '0 0 24px' }}>Introduza o PIN para aceder ao POS</p>
        <input
          type="password" value={pinInput} onChange={e => setPinInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && loginFuncionario(redirectToMesas)}
          maxLength={6} placeholder="••••"
          style={{ ...inp, textAlign: 'center', fontSize: 28, letterSpacing: 10, fontWeight: 700, marginBottom: 16, border: '2px solid #e2e8f0' }}
          autoFocus
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
          {[1,2,3,4,5,6,7,8,9,'⌫',0,'OK'].map(k => (
            <button key={k} onClick={() => {
              if (k === '⌫') setPinInput(p => p.slice(0, -1));
              else if (k === 'OK') loginFuncionario(redirectToMesas);
              else setPinInput(p => (p + k).slice(0, 6));
            }}
              style={{
                padding: '15px', borderRadius: 12, border: '1.5px solid #e2e8f0',
                background: k === 'OK' ? '#4f46e5' : k === '⌫' ? '#fef2f2' : 'white',
                color: k === 'OK' ? 'white' : k === '⌫' ? '#dc2626' : '#111827',
                cursor: 'pointer', fontSize: 18, fontWeight: 700,
              }}>{k}</button>
          ))}
        </div>
        {onCancel ? (
          <button onClick={onCancel} style={{ ...btn('#f8fafc', '#64748b'), width: '100%', justifyContent: 'center' }}>← Voltar</button>
        ) : (
          <button onClick={() => { setShowLoginFuncionario(false); setPosLoginPendente(false); }} style={{ ...btn('#f8fafc', '#64748b'), width: '100%', justifyContent: 'center' }}>Cancelar</button>
        )}
      </div>
    </div>
  );

  // ModalNovoArtigo é definido como componente externo abaixo do ficheiro

  const ModalAberturaCaixa = () => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
      <div className="fft-anim" style={{ background: 'white', borderRadius: 20, padding: 36, width: 360, boxShadow: '0 32px 80px rgba(0,0,0,0.3)', textAlign: 'center' }}>
        <div style={{ fontSize: 52, marginBottom: 12 }}>🏦</div>
        <h3 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 800, color: '#0f172a' }}>Abertura de Caixa</h3>
        <p style={{ color: '#94a3b8', fontSize: 13, margin: '0 0 24px' }}>Indique o fundo inicial de caixa</p>
        <div style={{ marginBottom: 24 }}>
          <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 6, textTransform: 'uppercase' }}>Fundo de Caixa (€)</label>
          <input type="number" min="0" step="0.01" value={fundoAbertura}
            onChange={e => setFundoAbertura(e.target.value)}
            style={{ ...inp, textAlign: 'center', fontSize: 28, fontWeight: 800, height: 56 }}
            className="fft-inp" placeholder="0,00" autoFocus />
        </div>
        <button onClick={() => {
          const v = parseFloat(fundoAbertura) || 0;
          setFundoCaixa(v);
          setCaixaAberta(true);
          setShowAberturaCaixa(false);
          setMovimentosCaixa([]);
          success('Caixa aberta!', `Fundo: ${fmt(v)}`);
        }} className="fft-btn" style={{ ...btn('#059669'), width: '100%', justifyContent: 'center', padding: '14px' }}>
          ✓ Abrir Caixa
        </button>
        <button onClick={() => setShowAberturaCaixa(false)} style={{ ...btn('#f8fafc', '#64748b'), width: '100%', justifyContent: 'center', marginTop: 10 }}>Cancelar</button>
      </div>
    </div>
  );

  // Modal de opções antes do fecho/impressão de caixa
  const ModalOpcoesFecho = () => {
    if (!showFechoModal) return null;
    const [mostrarArt, setMostrarArt] = React.useState(fechoMostrarArtigos);
    const [mostrarFat, setMostrarFat] = React.useState(fechoMostrarFaturas);
    const artigos = artigosVendidos();
    const docNums = new Set(movimentosCaixa.filter(m => m.tipo === 'venda').map(m => m.descricao));
    const numFaturas = docs.filter(d => d.estado === 'N' && docNums.has(d.numero)).length;
    const confirmar = () => {
      setFechoMostrarArtigos(mostrarArt);
      setFechoMostrarFaturas(mostrarFat);
      setShowFechoModal(false);
      if (fechoAcao === 'fechar') {
        imprimirFechoCaixa();
        setCaixaAberta(false);
        setMovimentosCaixa([]);
        success('Caixa fechada!', `Saldo final: ${fmt(saldoCaixa())}`);
      } else {
        imprimirFechoCaixa();
      }
      setFechoAcao(null);
    };
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(6px)' }}>
        <div className="fft-anim" style={{ background: 'white', borderRadius: 24, padding: 32, width: 400, boxShadow: '0 32px 80px rgba(0,0,0,0.35)' }}>
          <div style={{ fontSize: 48, textAlign: 'center', marginBottom: 12 }}>{fechoAcao === 'fechar' ? '🔒' : '🖨️'}</div>
          <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 900, color: '#0f172a', textAlign: 'center' }}>
            {fechoAcao === 'fechar' ? 'Fechar Caixa' : 'Imprimir Fecho de Caixa'}
          </h3>
          <p style={{ color: '#94a3b8', fontSize: 13, textAlign: 'center', margin: '0 0 24px' }}>Selecione o que deve constar na impressão</p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 24 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 12, border: `2px solid ${mostrarArt ? '#86efac' : '#e2e8f0'}`, background: mostrarArt ? '#f0fdf4' : '#f8fafc', cursor: 'pointer', transition: 'all 0.15s' }}>
              <input type="checkbox" checked={mostrarArt} onChange={e => setMostrarArt(e.target.checked)} style={{ accentColor: '#059669', width: 18, height: 18 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>📦 Artigos vendidos neste turno</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{artigos.length} artigo(s) · {fmt(artigos.reduce((a, x) => a + x.total, 0))}</div>
              </div>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 12, border: `2px solid ${mostrarFat ? '#a5b4fc' : '#e2e8f0'}`, background: mostrarFat ? '#f0f0ff' : '#f8fafc', cursor: 'pointer', transition: 'all 0.15s' }}>
              <input type="checkbox" checked={mostrarFat} onChange={e => setMostrarFat(e.target.checked)} style={{ accentColor: '#4f46e5', width: 18, height: 18 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>🧾 Documentos criados neste turno</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{numFaturas} documento(s) emitido(s)</div>
              </div>
            </label>
          </div>

          {fechoAcao === 'fechar' && (
            <div style={{ padding: '12px 14px', borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca', marginBottom: 20 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#dc2626', marginBottom: 2 }}>⚠️ Confirmar fecho de caixa</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>Saldo final: <strong>{fmt(saldoCaixa())}</strong> · Operador: {funcionarioAtivo?.nome || 'N/D'}</div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => { setShowFechoModal(false); setFechoAcao(null); }} style={{ ...btn('#f8fafc', '#64748b'), flex: 1, justifyContent: 'center' }}>Cancelar</button>
            <button onClick={confirmar} className="fft-btn" style={{ ...btn(fechoAcao === 'fechar' ? '#dc2626' : '#4f46e5'), flex: 2, justifyContent: 'center' }}>
              {fechoAcao === 'fechar' ? '🔒 Fechar e Imprimir' : '🖨️ Imprimir'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const ModalConfirmImpressao = () => {
    if (!showConfirmImpressao) return null;
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(6px)' }}>
        <div className="fft-anim" style={{ background: '#1e293b', borderRadius: 24, padding: 32, width: 380, boxShadow: '0 40px 80px rgba(0,0,0,0.5)', textAlign: 'center', border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: 'rgba(74,222,128,0.15)', border: '2px solid rgba(74,222,128,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32, margin: '0 auto 16px' }}>✅</div>
          <h3 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 900, color: 'white' }}>Venda concluída!</h3>
          <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 13, margin: '0 0 24px' }}>Como deseja imprimir?</p>
          <div style={{ display: 'flex', gap: 8, flexDirection: 'column' }}>
            {/* Talão — opção predefinida */}
            <button onClick={() => { imprimir(showConfirmImpressao.doc); setShowConfirmImpressao(null); }}
              style={{ padding: '14px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: 'white', cursor: 'pointer', fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: '0 4px 16px rgba(99,102,241,0.4)' }}>
              🧾 Imprimir Talão <span style={{ fontSize: 10, opacity: 0.7, fontWeight: 600, background: 'rgba(255,255,255,0.15)', padding: '2px 7px', borderRadius: 99 }}>predefinido</span>
            </button>
            {/* A4 — opção alternativa */}
            <button onClick={() => {
              // Imprimir em A4 — usa o mesmo endpoint mas força layout A4
              const docA4 = { ...showConfirmImpressao.doc, _formatoA4: true };
              imprimir(docA4);
              setShowConfirmImpressao(null);
            }} style={{ padding: '13px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.85)', cursor: 'pointer', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              📄 Imprimir em A4
            </button>
            <button onClick={() => {
              const email = prompt('Email do cliente:');
              if (email) success('Email enviado!', `Talão enviado para ${email}`);
              setShowConfirmImpressao(null);
            }} style={{ padding: '13px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              📧 Enviar por Email
            </button>
            <button onClick={() => setShowConfirmImpressao(null)}
              style={{ padding: '11px', borderRadius: 12, border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.3)', cursor: 'pointer', fontSize: 12 }}>
              Não imprimir agora
            </button>
          </div>
        </div>
      </div>
    );
  };

  const ModalAnulacao = () => {
    if (!showAnulacao) return null;
    const docsSelecionaveis = docs.filter(d => d.estado === 'N');
    const [docSel, setDocSel] = React.useState<DocFiscal>(showAnulacao);
    const [motivo, setMotivo] = React.useState(motivoAnulacao);
    const listRef = React.useRef<HTMLDivElement>(null);
    return (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(6px)' }}>
        <div className="fft-anim" style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 520, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 32px 80px rgba(0,0,0,0.35)' }}>
          <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#dc2626' }}>🚫 Anular Documento</h3>
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94a3b8' }}>O documento fica registado como anulado no SAF-T</p>
            </div>
            <button onClick={() => { setShowAnulacao(null); setMotivoAnulacao(''); }} style={{ background: '#f1f5f9', border: 'none', cursor: 'pointer', color: '#64748b', width: 32, height: 32, borderRadius: 8, fontSize: 16 }}>✕</button>
          </div>
          <div style={{ padding: 24 }}>
            {/* Seletor de documento com scroll completo */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 8, textTransform: 'uppercase' }}>Documento a Anular</label>
              <div style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>{docsSelecionaveis.length} documentos válidos</span>
                <div style={{ flex: 1 }} />
                <button onClick={() => listRef.current && (listRef.current.scrollTop -= 80)} style={{ width: 26, height: 26, borderRadius: 6, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↑</button>
                <button onClick={() => listRef.current && (listRef.current.scrollTop += 80)} style={{ width: 26, height: 26, borderRadius: 6, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↓</button>
              </div>
              <div ref={listRef} style={{ maxHeight: 220, overflowY: 'auto', border: '1.5px solid #e2e8f0', borderRadius: 10 }}>
                {docsSelecionaveis.length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>Nenhum documento válido para anular</div>
                ) : docsSelecionaveis.map(doc => {
                  const t = TIPOS[doc.tipo];
                  const sel = docSel.id === doc.id;
                  return (
                    <div key={doc.id} onClick={() => setDocSel(doc)}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', cursor: 'pointer', background: sel ? '#fef2f2' : 'white', borderBottom: '1px solid #f8fafc', borderLeft: sel ? '3px solid #dc2626' : '3px solid transparent', transition: 'all 0.1s' }}>
                      <span className="fft-tag" style={{ background: `${t.cor}15`, color: t.cor, fontSize: 10 }}>{t.icon} {doc.numero}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a' }}>{doc.cliente_nome}</div>
                        <div style={{ fontSize: 10, color: '#94a3b8' }}>{fmtData(doc.data_emissao)}</div>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 13, color: sel ? '#dc2626' : '#059669' }}>{fmt(doc.total_com_iva)}</div>
                      {sel && <div style={{ width: 18, height: 18, borderRadius: '50%', background: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 10, fontWeight: 900 }}>✓</div>}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Motivo — com unicode-bidi para escrever corretamente da esquerda para a direita */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 6, textTransform: 'uppercase' }}>Motivo de Anulação <span style={{ color: '#dc2626' }}>*</span></label>
              <textarea
                value={motivo}
                onChange={e => setMotivo(e.target.value)}
                style={{ ...inp, height: 90, resize: 'vertical', borderColor: motivo.trim() ? '#e2e8f0' : '#fca5a5', direction: 'ltr', unicodeBidi: 'plaintext' }}
                placeholder="Descreva o motivo da anulação (obrigatório)..."
                className="fft-inp"
                dir="ltr"
              />
              {!motivo.trim() && <p style={{ fontSize: 11, color: '#ef4444', margin: '4px 0 0' }}>Campo obrigatório</p>}
            </div>

            {/* Resumo doc seleccionado */}
            <div style={{ padding: '12px 14px', background: '#fef2f2', borderRadius: 10, border: '1px solid #fecaca', marginBottom: 20 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#dc2626', marginBottom: 4 }}>⚠️ Documento a anular:</div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{docSel.numero} — {docSel.cliente_nome}</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>Total: {fmt(docSel.total_com_iva)} · {fmtData(docSel.data_emissao)}</div>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => { setShowAnulacao(null); setMotivoAnulacao(''); }} style={{ ...btn('#f8fafc', '#64748b'), flex: 1, justifyContent: 'center' }}>Cancelar</button>
              <button onClick={() => {
                if (!motivo.trim()) { error('Motivo obrigatório', 'Indique o motivo de anulação'); return; }
                setMotivoAnulacao(motivo);
                anular(docSel);
                setShowAnulacao(null); setMotivoAnulacao('');
              }} disabled={!motivo.trim()} className="fft-btn" style={{ ...btn(!motivo.trim() ? '#94a3b8' : '#dc2626'), flex: 2, justifyContent: 'center' }}>
                🚫 Confirmar Anulação
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const ModalReimpressao = () => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(4px)' }}>
      <div className="fft-anim" style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 560, maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 32px 80px rgba(0,0,0,0.25)' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>🖨️ Reimpressão de Documentos</h3>
          <button onClick={() => setShowReimpressao(false)} style={{ background: '#f1f5f9', border: 'none', cursor: 'pointer', color: '#64748b', width: 30, height: 30, borderRadius: 8 }}>✕</button>
        </div>
        <div style={{ padding: 20 }}>
          {docs.slice(0, 20).map(doc => {
            const t = TIPOS[doc.tipo];
            return (
              <div key={doc.id} className="fft-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 10, marginBottom: 4 }}>
                <span className="fft-tag" style={{ background: `${t.cor}15`, color: t.cor }}>{t.icon} {doc.numero}</span>
                <div style={{ flex: 1, fontSize: 13, color: '#374151' }}>{doc.cliente_nome}</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>{fmtData(doc.data_emissao)}</div>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#059669' }}>{fmt(doc.total_com_iva)}</div>
                <button onClick={() => { imprimir(doc); setShowReimpressao(false); }} className="fft-btn" style={{ ...btn('#4f46e5'), padding: '6px 12px', fontSize: 11 }}>🖨️</button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  const ModalSelecionarCliente = () => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(4px)' }}>
      <div className="fft-anim" style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 460, maxHeight: '80vh', overflowY: 'auto', boxShadow: '0 32px 80px rgba(0,0,0,0.25)' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>👤 Selecionar Cliente</h3>
          <button onClick={() => setShowSelecionarCliente(false)} style={{ background: '#f1f5f9', border: 'none', cursor: 'pointer', color: '#64748b', width: 30, height: 30, borderRadius: 8 }}>✕</button>
        </div>
        <div style={{ padding: 16 }}>
          <input placeholder="🔍 Pesquisar cliente..." style={{ ...inp, marginBottom: 12 }} className="fft-inp"
            onChange={e => setPesquisaCliente(e.target.value)} />
          <div style={{ cursor: 'pointer' }} onClick={() => { setClientePosNome(CF); setClientePosNif(''); setShowSelecionarCliente(false); }}>
            <div className="fft-row" style={{ padding: '12px', borderRadius: 10, marginBottom: 4, border: '1.5px solid #e2e8f0' }}>
              <span style={{ fontWeight: 700 }}>👥 Consumidor Final</span>
            </div>
          </div>
          {clientesFiltrados.map(c => (
            <div key={c.nif} className="fft-row" style={{ padding: '12px', borderRadius: 10, marginBottom: 4, border: '1.5px solid #e2e8f0', cursor: 'pointer' }}
              onClick={() => { setClientePosNome(c.nome); setClientePosNif(c.nif); setShowSelecionarCliente(false); }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{c.nome}</div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>NIF: {c.nif} · {c.morada}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const ModalGestaoMesas = () => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(4px)' }}>
      <div className="fft-anim" style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 500, boxShadow: '0 32px 80px rgba(0,0,0,0.25)' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>🍽️ Gestão de Mesas</h3>
          <button onClick={() => setShowGestaoMesas(false)} style={{ background: '#f1f5f9', border: 'none', cursor: 'pointer', color: '#64748b', width: 30, height: 30, borderRadius: 8 }}>✕</button>
        </div>
        <div style={{ padding: 20 }}>
          <button onClick={() => {
            const nome = prompt('Nome da nova mesa:');
            if (!nome) return;
            const lugares = parseInt(prompt('Número de lugares:') || '4') || 4;
            setMesas(p => [...p, { id: Date.now().toString(), numero: p.length + 1, nome, estado: 'livre', linhas: [], lugares }]);
            success('Mesa criada!', nome);
          }} className="fft-btn" style={{ ...btn('#4f46e5'), marginBottom: 16 }}>+ Adicionar Mesa</button>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {mesas.map(m => (
              <div key={m.id} style={{ padding: '14px', borderRadius: 12, border: `2px solid ${m.estado === 'ocupada' ? '#fca5a5' : m.estado === 'reservada' ? '#fde68a' : '#bbf7d0'}`, background: m.estado === 'ocupada' ? '#fef2f2' : m.estado === 'reservada' ? '#fffbeb' : '#f0fdf4' }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>{m.nome}</div>
                <div style={{ fontSize: 11, color: '#64748b', marginBottom: 8 }}>{m.lugares} lugares · {m.estado}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(['livre', 'ocupada', 'reservada'] as const).map(s => (
                    <button key={s} onClick={() => setMesas(p => p.map(ms => ms.id === m.id ? { ...ms, estado: s } : ms))}
                      style={{ padding: '3px 8px', borderRadius: 6, border: 'none', fontSize: 10, fontWeight: 700, cursor: 'pointer', background: m.estado === s ? '#4f46e5' : '#e2e8f0', color: m.estado === s ? 'white' : '#374151' }}>{s}</button>
                  ))}
                  <button onClick={() => { if (confirm(`Remover ${m.nome}?`)) setMesas(p => p.filter(ms => ms.id !== m.id)); }}
                    style={{ padding: '3px 8px', borderRadius: 6, border: 'none', fontSize: 10, cursor: 'pointer', background: '#fef2f2', color: '#dc2626', fontWeight: 700 }}>🗑️</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: CONFIGURAÇÕES
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'configuracoes') return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
      <div className="fft-card" style={{ padding: '18px 24px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => setVista('dashboard')} style={{ padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b', fontWeight: 700 }}>← Voltar</button>
        <div>
          <div style={{ fontWeight: 900, fontSize: 20, color: '#0f172a' }}>⚙️ Configurações</div>
          <div style={{ fontSize: 12, color: '#94a3b8' }}>Gestão do sistema de faturação</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
        {[
          { icon: '👥', title: 'Funcionários', desc: 'Gerir operadores, PINs e permissões', color: '#4f46e5', bg: '#f0f0ff', action: () => setVista('funcionarios') },
          { icon: '🏢', title: 'Empresa', desc: 'Dados fiscais, IBAN, Capital Social', color: '#059669', bg: '#f0fdf4', action: () => { setShowEmpresa(true); setEditEmpresa(empresa); } },
          { icon: '🖨️', title: 'Modelos de Impressão', desc: 'Configurar talão e A4 com editor visual', color: '#7c3aed', bg: '#faf5ff', action: () => setVista('editor-impressao') },
          { icon: '🏦', title: 'Caixa', desc: 'Abertura, fecho e movimentos de caixa', color: '#0891b2', bg: '#f0f9ff', action: () => setVista('fecho-caixa') },
          { icon: '📊', title: 'Exportar SAF-T', desc: 'Exportar ficheiro XML para AT', color: '#d97706', bg: '#fffbeb', action: exportarSAFT },
          { icon: '🔑', title: 'Certificação AT', desc: 'Configurar credenciais AT (webservice)', color: '#dc2626', bg: '#fef2f2', action: () => success('Em breve', 'Integração AT em desenvolvimento') },
          { icon: '🔗', title: 'Séries de Documentos', desc: 'Gerir séries de faturação activas', color: '#374151', bg: '#f8fafc', action: () => {} },
          { icon: '📦', title: 'Stocks', desc: 'Controlo de inventário e movimentos', color: '#059669', bg: '#f0fdf4', action: () => setVista('stocks') },
        ].map(card => (
          <button key={card.title} onClick={card.action} className="fft-card fft-btn" style={{ padding: '24px', borderRadius: 14, border: `1.5px solid ${card.color}20`, background: card.bg, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', transition: 'all 0.15s' }}>
            <div style={{ fontSize: 36, marginBottom: 12 }}>{card.icon}</div>
            <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a', marginBottom: 4 }}>{card.title}</div>
            <div style={{ fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>{card.desc}</div>
            <div style={{ marginTop: 16, fontSize: 12, fontWeight: 700, color: card.color }}>Abrir →</div>
          </button>
        ))}
      </div>

      {/* ── Dispositivos POS ───────────────────────────────────────────────── */}
      <div className="fft-card" style={{ padding: 24, marginTop: 20 }}>
        <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a', marginBottom: 4 }}>🖨️ Dispositivos POS</div>
        <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 18 }}>Configure impressoras, balança e visor de cliente sem precisar de entrar no POS</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>
          {/* Impressoras */}
          <div style={{ padding: 18, borderRadius: 12, border: '1.5px solid #e2e8f0', background: '#f8fafc' }}>
            <div style={{ fontSize: 22, marginBottom: 8 }}>🖨️</div>
            <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a', marginBottom: 4 }}>Impressoras</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>{impressoras.length} configurada{impressoras.length !== 1 ? 's' : ''} · {impressoras.filter(i => i.ativa).length} activa{impressoras.filter(i => i.ativa).length !== 1 ? 's' : ''}</div>
            <button onClick={() => setShowPosConfigs(true)} style={{ ...btn('#7c3aed'), fontSize: 12, padding: '8px 16px' }}>⚙️ Configurar</button>
          </div>
          {/* Balança */}
          <div style={{ padding: 18, borderRadius: 12, border: `1.5px solid ${configBalanca.ativa ? '#86efac' : '#e2e8f0'}`, background: configBalanca.ativa ? '#f0fdf4' : '#f8fafc' }}>
            <div style={{ fontSize: 22, marginBottom: 8 }}>⚖️</div>
            <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a', marginBottom: 4 }}>Balança</div>
            <div style={{ fontSize: 12, color: configBalanca.ativa ? '#059669' : '#64748b', marginBottom: 12 }}>{configBalanca.ativa ? `● Activa · ${configBalanca.porta} · ${configBalanca.protocolo}` : '○ Inactiva'}</div>
            <button onClick={() => setShowPosConfigs(true)} style={{ ...btn(configBalanca.ativa ? '#059669' : '#374151'), fontSize: 12, padding: '8px 16px' }}>⚙️ Configurar</button>
          </div>
          {/* Visor */}
          <div style={{ padding: 18, borderRadius: 12, border: `1.5px solid ${configVisor.ativo ? '#a5b4fc' : '#e2e8f0'}`, background: configVisor.ativo ? '#f0f0ff' : '#f8fafc' }}>
            <div style={{ fontSize: 22, marginBottom: 8 }}>📺</div>
            <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a', marginBottom: 4 }}>Visor de Cliente</div>
            <div style={{ fontSize: 12, color: configVisor.ativo ? '#4f46e5' : '#64748b', marginBottom: 12 }}>{configVisor.ativo ? `● Activo · ${configVisor.porta}` : '○ Inactivo'}</div>
            <button onClick={() => setShowPosConfigs(true)} style={{ ...btn(configVisor.ativo ? '#4f46e5' : '#374151'), fontSize: 12, padding: '8px 16px' }}>⚙️ Configurar</button>
          </div>
        </div>
      </div>
      {showPosConfigs && (() => { const PosConfigsExt = () => { const [imps, setImps] = React.useState<typeof impressoras>(impressoras); const guardar = () => { setImpressoras(imps); setShowPosConfigs(false); success('Configurações guardadas!'); }; return ( <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(6px)', padding: 20 }}><div className="fft-anim" style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 560, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 32px 80px rgba(0,0,0,0.3)' }}><div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>🖨️ Dispositivos POS</h3><button onClick={() => setShowPosConfigs(false)} style={{ background: '#f1f5f9', border: 'none', cursor: 'pointer', color: '#64748b', width: 30, height: 30, borderRadius: 8 }}>✕</button></div><div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}><div style={{ padding: 16, borderRadius: 12, border: '1.5px solid #e2e8f0', background: '#f8fafc' }}><div style={{ fontWeight: 700, fontSize: 13, marginBottom: 12 }}>🖨️ Impressoras ({imps.length})</div>{imps.map((imp, i) => (<div key={i} style={{ padding: 10, borderRadius: 8, border: '1px solid #e2e8f0', background: 'white', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 10 }}><span>{imp.tipo === 'talao' ? '🧾' : '📄'}</span><span style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>{imp.nome || 'Impressora'}</span><span style={{ fontSize: 11, color: imp.ativa ? '#059669' : '#94a3b8', fontWeight: 700 }}>{imp.ativa ? '● Activa' : '○ Inactiva'}</span><label><input type="checkbox" checked={imp.ativa} onChange={e => setImps(p => p.map((x,j) => j===i ? {...x, ativa: e.target.checked} : x))} /></label></div>))}<button onClick={() => setImps(p => [...p, { ativa: false, nome: 'Nova Impressora', tipo: 'talao', largura: 80, driver: 'browser', endereco: '', silenciosa: false }])} style={{ ...btn('#4f46e5'), fontSize: 12, padding: '8px 14px' }}>+ Adicionar</button></div><div style={{ padding: 16, borderRadius: 12, border: `1.5px solid ${configBalanca.ativa ? '#86efac' : '#e2e8f0'}`, background: configBalanca.ativa ? '#f0fdf4' : '#f8fafc' }}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}><div style={{ fontWeight: 700, fontSize: 13 }}>⚖️ Balança</div><label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12, fontWeight: 700, color: configBalanca.ativa ? '#059669' : '#64748b' }}><input type="checkbox" checked={configBalanca.ativa} onChange={e => setConfigBalanca(p => ({ ...p, ativa: e.target.checked }))} />{configBalanca.ativa ? '● Activa' : 'Inactiva'}</label></div><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}><div><label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>Porta COM</label><input value={configBalanca.porta} onChange={e => setConfigBalanca(p => ({ ...p, porta: e.target.value }))} style={{ ...inp, fontSize: 12, padding: '6px 10px' }} /></div><div><label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>Protocolo</label><select value={configBalanca.protocolo} onChange={e => setConfigBalanca(p => ({ ...p, protocolo: e.target.value as any }))} style={{ ...inp, fontSize: 12, padding: '6px 10px' }}><option value="toledo">Toledo/Mettler</option><option value="filizola">Filizola</option><option value="cas">CAS</option><option value="generico">Genérico RS-232</option></select></div></div></div><div style={{ padding: 16, borderRadius: 12, border: `1.5px solid ${configVisor.ativo ? '#a5b4fc' : '#e2e8f0'}`, background: configVisor.ativo ? '#f0f0ff' : '#f8fafc' }}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}><div style={{ fontWeight: 700, fontSize: 13 }}>📺 Visor de Cliente</div><label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12, fontWeight: 700, color: configVisor.ativo ? '#4f46e5' : '#64748b' }}><input type="checkbox" checked={configVisor.ativo} onChange={e => setConfigVisor(p => ({ ...p, ativo: e.target.checked }))} />{configVisor.ativo ? '● Activo' : 'Inactivo'}</label></div><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}><div><label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>Porta COM</label><input value={configVisor.porta} onChange={e => setConfigVisor(p => ({ ...p, porta: e.target.value }))} style={{ ...inp, fontSize: 12, padding: '6px 10px' }} /></div><div><label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>Baud Rate</label><select value={configVisor.baud} onChange={e => setConfigVisor(p => ({ ...p, baud: parseInt(e.target.value) }))} style={{ ...inp, fontSize: 12, padding: '6px 10px' }}>{[1200,2400,4800,9600,19200].map(b => <option key={b} value={b}>{b}</option>)}</select></div></div><div><label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4 }}>Mensagem Inicial</label><input value={configVisor.msgInicial} onChange={e => setConfigVisor(p => ({ ...p, msgInicial: e.target.value }))} maxLength={20} style={{ ...inp, fontSize: 12, padding: '6px 10px' }} /></div></div><div style={{ display: 'flex', gap: 10 }}><button onClick={guardar} className="fft-btn" style={{ ...btn('#4f46e5'), flex: 1, justifyContent: 'center' }}>💾 Guardar</button><button onClick={() => setShowPosConfigs(false)} style={{ ...btn('#f8fafc', '#64748b'), justifyContent: 'center' }}>Cancelar</button></div></div></div></div>); }; return <PosConfigsExt />; })()}

      {/* Gestão de Séries */}
      <div className="fft-card" style={{ padding: 24, marginTop: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>🔗 Séries de Documentos</div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>Séries activas para emissão de documentos fiscais</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          {series.map(s => (
            <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: '1.5px solid #e2e8f0', background: serie === s ? '#f0f0ff' : 'white' }}>
              <span style={{ fontWeight: 800, fontSize: 14, color: serie === s ? '#4f46e5' : '#374151', fontFamily: 'monospace' }}>Série {s}</span>
              {serie === s && <span style={{ fontSize: 10, color: '#4f46e5', fontWeight: 700 }}>● Activa</span>}
              <button onClick={() => setSerie(s)} style={{ padding: '2px 8px', borderRadius: 6, border: `1px solid ${serie === s ? '#4f46e5' : '#e2e8f0'}`, background: serie === s ? '#4f46e5' : 'white', color: serie === s ? 'white' : '#374151', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
                {serie === s ? '✓ Seleccionada' : 'Usar'}
              </button>
              {series.length > 1 && s !== serie && (
                <button onClick={() => { if (window.confirm(`Remover série ${s}?`)) setSeries(p => p.filter(x => x !== s)); }} style={{ width: 22, height: 22, borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
              )}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {!showNovaSerie ? (
            <button onClick={() => setShowNovaSerie(true)} className="fft-btn" style={{ ...btn('#0f172a'), padding: '9px 18px' }}>+ Nova Série</button>
          ) : (
            <>
              <input value={novaSerie} onChange={e => setNovaSerie(e.target.value.toUpperCase())} maxLength={5}
                style={{ ...inp, width: 90, fontFamily: 'monospace', fontWeight: 800, fontSize: 15, textAlign: 'center' }}
                placeholder="B" autoFocus onKeyDown={e => e.key === 'Enter' && adicionarSerie()} className="fft-inp" />
              <button onClick={adicionarSerie} className="fft-btn" style={btn('#4f46e5')}>✓ Adicionar</button>
              <button onClick={() => { setNovaSerie(''); setShowNovaSerie(false); }} style={{ ...btn('#f8fafc', '#64748b') }}>Cancelar</button>
            </>
          )}
          <span style={{ fontSize: 12, color: '#94a3b8' }}>A série activa será usada em todos os novos documentos</span>
        </div>
      </div>

      {showEmpresa && <ModalEmpresa />}
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: LISTA DOCUMENTOS
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'lista') return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
      {showEmpresa && <ModalEmpresa />}
      {showAnulacao && <ModalAnulacao />}

      <div style={{ background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)', border: '1px solid #fcd34d', borderRadius: 12, padding: '10px 16px', marginBottom: 20, fontSize: 12, color: '#92400e', display: 'flex', gap: 8, alignItems: 'center' }}>
        <span>⚠️</span><span>Faturação legalmente válida requer certificação AT (Portaria 363/2010) — Configurações → Certificação AT</span>
      </div>

      {/* Header */}
      <div className="fft-card" style={{ padding: '18px 24px', marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 900, fontSize: 22, color: '#0f172a', letterSpacing: '-0.5px' }}>🧾 Faturação Fiscal</div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
              <span style={{ color: '#059669', fontWeight: 700 }}>{docs.filter(d => d.estado === 'N').length}</span> emitidos ·{' '}
              <span style={{ color: '#ef4444', fontWeight: 700 }}>{docs.filter(d => d.estado === 'A').length}</span> anulados ·{' '}
              <span style={{ color: '#4f46e5', fontWeight: 700 }}>{fmt(docs.filter(d => d.estado === 'N').reduce((a, d) => a + (parseFloat(String(d.total_com_iva)) || 0), 0))}</span> total
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              { label: '← Dashboard', action: () => setVista('dashboard'), color: '#64748b' },
              { label: '📦 Stocks', action: () => setVista('stocks'), color: '#059669' },
            ].map(b => (
              <button key={b.label} onClick={b.action} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', color: b.color, cursor: 'pointer', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>{b.label}</button>
            ))}
            <button onClick={() => { setFuncionarioAtivo(null); setPinInput(''); setVista('pos'); }} className="fft-btn" style={{ ...btn('#7c3aed'), padding: '8px 18px' }}>🖥️ Modo POS</button>
            <button onClick={() => { setShowEmpresa(true); setEditEmpresa(empresa); }} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', color: '#374151', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>🏢 Empresa</button>
            <button onClick={exportarSAFT} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', color: '#059669', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>📊 SAF-T</button>
            <button onClick={() => setVista('configuracoes')} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', color: '#374151', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>⚙️ Config.</button>
            <button onClick={abrirNovo} className="fft-btn" style={btn()}>➕ Novo Documento</button>
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
        {[{ k: 'todos', l: `Todos (${docs.length})` }, ...Object.entries(TIPOS).map(([k, v]) => ({ k, l: `${v.icon} ${v.label} (${docs.filter(d => d.tipo === k).length})` }))].map(f => (
          <button key={f.k} onClick={() => setFiltroTipo(f.k)} style={{
            padding: '6px 14px', borderRadius: 20, border: '1.5px solid transparent', cursor: 'pointer', fontSize: 11, fontWeight: 700, transition: 'all 0.15s',
            background: filtroTipo === f.k ? '#0f172a' : 'white',
            color: filtroTipo === f.k ? 'white' : '#64748b',
            borderColor: filtroTipo === f.k ? '#0f172a' : '#e2e8f0',
          }}>{f.l}</button>
        ))}
      </div>

      {/* Tabela */}
      {loading ? (
        <div className="fft-card" style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>⏳</div>
          <div>A carregar documentos...</div>
        </div>
      ) : docsFiltrados.length === 0 ? (
        <div className="fft-card" style={{ padding: 60, textAlign: 'center' }}>
          <div style={{ fontSize: 56, opacity: 0.15, marginBottom: 12 }}>🧾</div>
          <p style={{ color: '#94a3b8', marginBottom: 20, fontSize: 15 }}>Nenhum documento encontrado.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button onClick={() => { setFuncionarioAtivo(null); setPinInput(""); setVista("pos"); }} className="fft-btn" style={btn('#7c3aed')}>🖥️ Abrir POS</button>
            <button onClick={abrirNovo} className="fft-btn" style={btn()}>➕ Novo Documento</button>
          </div>
        </div>
      ) : (
        <div className="fft-card" style={{ overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #f1f5f9' }}>
                {['Tipo', 'Número', 'ATCUD', 'Cliente / NIF', 'Data', 'Total', 'Estado', ''].map(h => (
                  <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 10, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {docsFiltrados.map((doc, i) => {
                const t = TIPOS[doc.tipo] || { label: doc.tipo, icon: '📄', cor: '#6b7280' };
                const an = doc.estado === 'A';
                return (
                  <tr key={doc.id} className="fft-row" style={{ borderBottom: '1px solid #f8fafc', opacity: an ? 0.65 : 1 }}>
                    <td style={{ padding: '12px 16px' }}>
                      <span className="fft-tag" style={{ background: `${t.cor}15`, color: t.cor }}>{t.icon} {t.label}</span>
                    </td>
                    <td style={{ padding: '12px 16px', fontFamily: 'monospace', fontWeight: 800, fontSize: 13, color: '#0f172a' }}>{doc.numero}</td>
                    <td style={{ padding: '12px 16px', fontSize: 10, color: '#94a3b8', fontFamily: 'monospace' }}>{doc.atcud || '—'}</td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#374151' }}>{doc.cliente_nome}</div>
                      {doc.cliente_nif && <div style={{ fontSize: 11, color: '#94a3b8' }}>NIF: {doc.cliente_nif}</div>}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 12, color: '#64748b', whiteSpace: 'nowrap' }}>{fmtData(doc.data_emissao)}</td>
                    <td style={{ padding: '12px 16px', fontWeight: 800, fontSize: 14, color: an ? '#ef4444' : '#059669', whiteSpace: 'nowrap' }}>
                      {an ? <s>{fmt(doc.total_com_iva)}</s> : fmt(doc.total_com_iva)}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span className="fft-tag" style={{ background: an ? '#fef2f2' : '#f0fdf4', color: an ? '#dc2626' : '#059669' }}>
                        {an ? '🚫 Anulado' : '✅ Válido'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => imprimir(doc)} title="Imprimir" className="fft-btn" style={{ padding: '5px 10px', borderRadius: 7, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 13 }}>🖨️</button>
                        {!an && <button onClick={() => setShowAnulacao(doc)} title="Anular" className="fft-btn" style={{ padding: '5px 10px', borderRadius: 7, border: '1.5px solid #fecaca', background: '#fef2f2', cursor: 'pointer', color: '#dc2626', fontSize: 13 }}>🚫</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: NOVO DOCUMENTO
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'novo') return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
      <div className="fft-card" style={{ padding: '16px 22px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => setVista('lista')} style={{ padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b', fontWeight: 700 }}>← Voltar</button>
        <div>
          <div style={{ fontWeight: 900, fontSize: 17, color: '#0f172a' }}>➕ Novo Documento Fiscal</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>Série: {serie}</div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Série:</span>
          <select value={serie} onChange={e => setSerie(e.target.value)} style={{ ...inp, width: 80, padding: '6px 9px', fontSize: 12 }}>
            {series.map(s => <option key={s}>{s}</option>)}
          </select>
          {!showNovaSerie ? (
            <button onClick={() => setShowNovaSerie(true)} style={{ padding: '6px 12px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12 }}>+ Série</button>
          ) : (
            <div style={{ display: 'flex', gap: 6 }}>
              <input value={novaSerie} onChange={e => setNovaSerie(e.target.value.toUpperCase())} maxLength={5} style={{ ...inp, width: 70, padding: '6px 9px', fontSize: 13 }} placeholder="B" autoFocus onKeyDown={e => e.key === 'Enter' && adicionarSerie()} />
              <button onClick={adicionarSerie} className="fft-btn" style={btn('#4f46e5')}>✓</button>
              <button onClick={() => setShowNovaSerie(false)} style={{ ...btn('#f8fafc', '#64748b') }}>✕</button>
            </div>
          )}
        </div>
      </div>

      {/* Tipo documento */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 20 }}>
        {Object.entries(TIPOS).map(([k, v]) => (
          <button key={k} onClick={() => setTipoDoc(k as TipoDoc)}
            style={{ padding: '14px', borderRadius: 12, border: `2px solid ${tipoDoc === k ? v.cor : '#e2e8f0'}`, background: tipoDoc === k ? `${v.cor}10` : 'white', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', transition: 'all 0.15s' }}>
            <div style={{ fontSize: 22, marginBottom: 6 }}>{v.icon}</div>
            <div style={{ fontWeight: 800, fontSize: 13, color: tipoDoc === k ? v.cor : '#0f172a', marginBottom: 3 }}>{v.label}</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>{v.desc}</div>
          </button>
        ))}
      </div>

      <form onSubmit={emitir}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          {/* Cliente */}
          <div className="fft-card" style={{ padding: 22 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 18 }}>👤 Dados do Cliente</div>
            {tipoDoc === 'NC' && (
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Fatura de referência</label>
                <select value={faturaAssociada} onChange={e => setFaturaAssociada(e.target.value)} style={inp} className="fft-inp">
                  <option value="">Selecionar fatura...</option>
                  {docsEmitidos.filter(d => ['FT','FR','FS'].includes(d.tipo)).map(d => (
                    <option key={d.id} value={d.id}>{d.numero} — {d.cliente_nome} — {fmt(d.total_com_iva)}</option>
                  ))}
                </select>
              </div>
            )}
            {/* Pesquisa cliente */}
            <div style={{ position: 'relative', marginBottom: 12 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Cliente</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input ref={pesqRef} value={pesquisaCliente} onChange={e => { setPesquisaCliente(e.target.value); setShowDropCliente(true); }}
                  onFocus={() => setShowDropCliente(true)}
                  placeholder="🔍 Pesquisar cliente existente..." style={{ ...inp, flex: 1 }} className="fft-inp" />
                <button type="button" onClick={() => setShowNovoCliente(p => !p)} style={{ ...btn('#4f46e5'), padding: '8px 12px', whiteSpace: 'nowrap' }}>+ Novo</button>
              </div>
              {showDropCliente && clientesFiltrados.length > 0 && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 56, background: 'white', border: '1.5px solid #e2e8f0', borderRadius: 10, boxShadow: '0 12px 32px rgba(0,0,0,0.12)', zIndex: 100, maxHeight: 200, overflowY: 'auto', marginTop: 4 }}>
                  {clientesFiltrados.map(c => (
                    <div key={c.nif} onClick={() => selCliente(c)} className="fft-row" style={{ padding: '10px 14px', cursor: 'pointer', fontSize: 13 }}>
                      <div style={{ fontWeight: 700 }}>{c.nome}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>NIF: {c.nif}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {showNovoCliente && (
              <div style={{ background: '#f8fafc', borderRadius: 10, padding: 14, marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#4f46e5', marginBottom: 10 }}>✨ Novo Cliente</div>
                {[{ l: 'Nome *', v: ncNome, s: setNcNome }, { l: 'NIF', v: ncNif, s: setNcNif }, { l: 'Morada', v: ncMorada, s: setNcMorada }].map(f => (
                  <div key={f.l} style={{ marginBottom: 8 }}>
                    <label style={{ fontSize: 11, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 3 }}>{f.l}</label>
                    <input value={f.v} onChange={e => f.s(e.target.value)} style={inp} className="fft-inp" />
                  </div>
                ))}
                <button type="button" onClick={() => {
                  if (!ncNome) { error('Obrigatório', 'Nome do cliente é obrigatório'); return; }
                  setClienteNome(ncNome); setClienteNif(ncNif); setClienteMorada(ncMorada);
                  setClientes(p => [...p, { nome: ncNome, nif: ncNif, morada: ncMorada }]);
                  setNcNome(''); setNcNif(''); setNcMorada(''); setShowNovoCliente(false);
                }} className="fft-btn" style={btn('#4f46e5')}>✓ Adicionar</button>
              </div>
            )}
            {[
              { l: 'Nome *', v: clienteNome, s: setClienteNome, p: 'Nome do cliente' },
              { l: 'NIF', v: clienteNif, s: setClienteNif, p: '999999999' },
              { l: 'Morada', v: clienteMorada, s: setClienteMorada, p: 'Rua, Número, Localidade' },
            ].map(f => (
              <div key={f.l} style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>{f.l}</label>
                <input value={f.v} onChange={e => f.s(e.target.value)} placeholder={f.p} style={inp} className="fft-inp" />
              </div>
            ))}
          </div>

          {/* Linhas */}
          <div className="fft-card" style={{ padding: 22 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 18 }}>📋 Artigos / Serviços</div>
            <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1fr 1.2fr auto auto', gap: 8, marginBottom: 8, padding: '0 4px' }}>
              {['Descrição', 'Qtd', 'Preço s/IVA', 'IVA', 'Total', ''].map(h => (
                <div key={h} style={{ fontSize: 10, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{h}</div>
              ))}
            </div>
            {linhas.map((l, i) => (
              <div key={i} style={{ marginBottom: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1fr 1.2fr auto auto', gap: 8, alignItems: 'center' }}>
                  <input value={l.descricao} onChange={e => setLinha(i, 'descricao', e.target.value)} style={{ ...inp, padding: '7px 10px', fontSize: 13 }} placeholder="Descrição do produto/serviço" className="fft-inp" />
                  <input type="number" min="0.001" step="0.001" value={l.quantidade} onChange={e => setLinha(i, 'quantidade', parseFloat(e.target.value) || 1)} style={{ ...inp, textAlign: 'right', padding: '7px 8px', fontSize: 13 }} className="fft-inp" />
                  <input type="number" min="0" step="0.01" value={l.preco_unitario} onChange={e => setLinha(i, 'preco_unitario', parseFloat(e.target.value) || 0)} style={{ ...inp, textAlign: 'right', padding: '7px 8px', fontSize: 13 }} className="fft-inp" />
                  <select value={l.taxa_iva} onChange={e => setLinha(i, 'taxa_iva', parseInt(e.target.value))} style={{ ...inp, padding: '7px 8px', fontSize: 12 }} className="fft-inp">
                    {TAXAS_IVA.map(t => <option key={t.valor} value={t.valor}>{t.label} {t.desc}</option>)}
                  </select>
                  <div style={{ textAlign: 'right', fontWeight: 700, fontSize: 13, color: '#059669', whiteSpace: 'nowrap' }}>{fmt(calcTotal(l))}</div>
                  <button type="button" onClick={() => { if (linhas.length > 1) setLinhas(p => p.filter((_, idx) => idx !== i)); }}
                    style={{ background: 'none', border: 'none', color: '#d1d5db', cursor: 'pointer', fontSize: 18, padding: 0 }}
                    onMouseEnter={e => (e.currentTarget as any).style.color = '#ef4444'}
                    onMouseLeave={e => (e.currentTarget as any).style.color = '#d1d5db'}>×</button>
                </div>
                {l.taxa_iva === 0 && (
                  <div style={{ padding: '6px 0 0' }}>
                    <select value={l.motivo_isencao} onChange={e => setLinha(i, 'motivo_isencao', e.target.value)} style={{ ...inp, borderColor: '#fcd34d', fontSize: 11, color: '#92400e' }} className="fft-inp">
                      <option value="">⚠️ Selecionar motivo de isenção de IVA (obrigatório)</option>
                      {MOTIVOS_ISENCAO.map(m => <option key={m.codigo} value={`${m.codigo} — ${m.descricao}`}>{m.codigo} — {m.descricao}</option>)}
                    </select>
                  </div>
                )}
              </div>
            ))}
            <button type="button" onClick={() => setLinhas(p => [...p, { descricao: '', quantidade: 1, preco_unitario: 0, taxa_iva: 23, motivo_isencao: '' }])}
              style={{ padding: '8px 16px', borderRadius: 8, border: '1.5px dashed #c7d2fe', background: '#f5f3ff', color: '#4f46e5', cursor: 'pointer', fontSize: 12, fontWeight: 700, width: '100%', marginTop: 4 }}>
              + Adicionar linha
            </button>

            {/* Totais */}
            <div style={{ marginTop: 16, padding: '14px', background: '#f8fafc', borderRadius: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: 13 }}>
                  <tbody>
                    <tr><td style={{ padding: '3px 20px 3px 0', color: '#64748b', textAlign: 'right' }}>Base tributável:</td><td style={{ padding: '3px 0', fontWeight: 700, textAlign: 'right', minWidth: 100 }}>{fmt(baseTot())}</td></tr>
                    <tr><td style={{ padding: '3px 20px 3px 0', color: '#64748b', textAlign: 'right' }}>IVA:</td><td style={{ padding: '3px 0', fontWeight: 700, textAlign: 'right' }}>{fmt(ivaTot())}</td></tr>
                    <tr style={{ borderTop: '2px solid #e2e8f0' }}>
                      <td style={{ padding: '10px 20px 3px 0', color: '#0f172a', fontWeight: 900, fontSize: 16, textAlign: 'right' }}>Total:</td>
                      <td style={{ padding: '10px 0 3px', fontWeight: 900, fontSize: 20, textAlign: 'right', color: '#059669' }}>{fmt(totalFin())}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20, paddingBottom: 20 }}>
          <button type="button" onClick={() => setVista('lista')} style={{ padding: '12px 24px', borderRadius: 10, border: '1.5px solid #e2e8f0', background: 'white', color: '#374151', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}>Cancelar</button>
          <button type="submit" disabled={saving} className="fft-btn" style={{ ...btn(saving ? '#94a3b8' : '#0f172a'), padding: '12px 28px', fontSize: 14, cursor: saving ? 'not-allowed' : 'pointer' }}>
            {saving ? '⏳ A emitir...' : <>{TIPOS[tipoDoc].icon} Emitir {TIPOS[tipoDoc].label}</>}
          </button>
        </div>
      </form>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: POS
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'pos') {
    // If no operator is identified, show login screen
    if (!funcionarioAtivo) {
      return (
        <div style={{ height: 'calc(100vh - 120px)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', borderRadius: 16, overflow: 'hidden' }}>
          <div className="fft-anim" style={{ background: 'white', borderRadius: 24, padding: 40, width: 340, textAlign: 'center', boxShadow: '0 32px 80px rgba(0,0,0,0.5)' }}>
            <div style={{ fontSize: 56, marginBottom: 12 }}>🖥️</div>
            <h2 style={{ margin: '0 0 6px', color: '#0f172a', fontSize: 22, fontWeight: 900 }}>Ponto de Venda</h2>
            <p style={{ color: '#94a3b8', fontSize: 13, margin: '0 0 28px' }}>Identifique o operador para continuar</p>
            <input
              type="password" value={pinInput} onChange={e => setPinInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && loginFuncionario(true)}
              maxLength={6} placeholder="••••"
              style={{ ...inp, textAlign: 'center', fontSize: 28, letterSpacing: 10, fontWeight: 700, marginBottom: 16, border: '2px solid #e2e8f0' }}
              autoFocus
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
              {[1,2,3,4,5,6,7,8,9,'⌫',0,'OK'].map(k => (
                <button key={k} onClick={() => {
                  if (k === '⌫') setPinInput(p => p.slice(0, -1));
                  else if (k === 'OK') loginFuncionario(true);
                  else setPinInput(p => (p + k).slice(0, 6));
                }} style={{
                  padding: '15px', borderRadius: 12, border: '1.5px solid #e2e8f0',
                  background: k === 'OK' ? '#4f46e5' : k === '⌫' ? '#fef2f2' : 'white',
                  color: k === 'OK' ? 'white' : k === '⌫' ? '#dc2626' : '#111827',
                  cursor: 'pointer', fontSize: 18, fontWeight: 700,
                }}>{k}</button>
              ))}
            </div>
            <button onClick={() => setVista('dashboard')} style={{ ...btn('#f8fafc', '#64748b'), width: '100%', justifyContent: 'center' }}>← Voltar ao Dashboard</button>
          </div>
        </div>
      );
    }

    // Se operador identificado mas caixa fechada → forçar abertura
    if (!caixaAberta) {
      return (
        <div style={{ height: 'calc(100vh - 120px)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', borderRadius: 16, overflow: 'hidden' }}>
          <div className="fft-anim" style={{ background: 'white', borderRadius: 24, padding: 40, width: 380, textAlign: 'center', boxShadow: '0 32px 80px rgba(0,0,0,0.5)' }}>
            <div style={{ fontSize: 56, marginBottom: 8 }}>🔒</div>
            <h2 style={{ margin: '0 0 6px', color: '#dc2626', fontSize: 20, fontWeight: 900 }}>Caixa Fechada</h2>
            <p style={{ color: '#64748b', fontSize: 13, margin: '0 0 24px' }}>É necessário abrir a caixa antes de iniciar vendas.</p>
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 8, textTransform: 'uppercase' }}>Fundo de Caixa (€)</label>
              <input type="number" min="0" step="0.01" value={fundoAbertura}
                onChange={e => setFundoAbertura(e.target.value)}
                style={{ ...inp, textAlign: 'center', fontSize: 28, fontWeight: 800, height: 60 }}
                className="fft-inp" placeholder="0,00" autoFocus />
            </div>
            <button onClick={() => {
              const v = parseFloat(fundoAbertura) || 0;
              setFundoCaixa(v);
              setCaixaAberta(true);
              setMovimentosCaixa([]);
              setFundoAbertura('');
              success('Caixa aberta!', `Fundo: ${fmt(v)}`);
            }} className="fft-btn" style={{ ...btn('#059669'), width: '100%', justifyContent: 'center', padding: '14px', fontSize: 15, marginBottom: 10 }}>
              💰 Abrir Caixa e Entrar no POS
            </button>
            <button onClick={() => { setFuncionarioAtivo(null); setVista('dashboard'); }} style={{ ...btn('#f8fafc', '#64748b'), width: '100%', justifyContent: 'center' }}>← Voltar</button>
          </div>
        </div>
      );
    }

  return (
    <div className={posFullscreen ? 'fft-fullscreen' : ''} style={{
      height: posFullscreen ? '100vh' : 'calc(100vh - 120px)',
      display: 'flex', flexDirection: 'column',
      background: 'linear-gradient(160deg, #0a0f1e 0%, #0f172a 50%, #0d1529 100%)',
      borderRadius: posFullscreen ? 0 : 18, overflow: 'hidden',
      fontFamily: "'Inter', -apple-system, sans-serif",
    }}>
      {showLoginFuncionario && <ModalLoginFuncionario />}
      {showNovoArtigo && <ModalNovoArtigo onClose={() => setShowNovoArtigo(false)} categoriaPos={categoriaPos} categorias={categorias} artigos={artigos} setArtigos={setArtigos} setCategoriaPos={setCategoriaPos} onError={error} onSuccess={success} onConfirm={confirm} inp={inp} btn={btn} />}
      {editandoArtigo && <ModalNovoArtigo artigo={editandoArtigo} onClose={() => setEditandoArtigo(null)} categoriaPos={categoriaPos} categorias={categorias} artigos={artigos} setArtigos={setArtigos} setCategoriaPos={setCategoriaPos} onError={error} onSuccess={success} onConfirm={confirm} inp={inp} btn={btn} />}
      {showConfirmImpressao && <ModalConfirmImpressao />}
      {showReimpressao && <ModalReimpressao />}
      {showAnulacao && <ModalAnulacao />}
      {showSelecionarCliente && <ModalSelecionarCliente />}
      {showGestaoMesas && <ModalGestaoMesas />}
      {showAberturaCaixa && <ModalAberturaCaixa />}
      {showFechoModal && <ModalOpcoesFecho />}

      {/* Modal peso manual (sem balança activa) */}
      {artigoAguardaPeso && !configBalanca.ativa && (() => {
        const ModalPeso = () => {
          const [pesoInput, setPesoInput] = React.useState(pesoBalanca ? String(pesoBalanca) : '');
          return (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(8px)' }}>
              <div className="fft-anim" style={{ background: 'linear-gradient(135deg,#1e293b,#1a2744)', borderRadius: 24, padding: 36, width: 360, textAlign: 'center', boxShadow: '0 40px 80px rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.1)' }}>
                <div style={{ fontSize: 48, marginBottom: 8 }}>⚖️</div>
                <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 900, color: 'white' }}>{artigoAguardaPeso.nome}</h3>
                <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12, margin: '0 0 24px' }}>{fmt(artigoAguardaPeso.preco)} / kg · Introduza o peso</p>
                <input type="number" min="0.001" step="0.001" autoFocus value={pesoInput}
                  onChange={e => setPesoInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { const p = parseFloat(pesoInput); if (p > 0) { setLinhasPos(prev => [...prev, { artigo: artigoAguardaPeso, quantidade: p, preco_unit: artigoAguardaPeso.preco, desconto: 0, taxa_iva: artigoAguardaPeso.taxa_iva }]); setArtigoAguardaPeso(null); } } }}
                  style={{ width: '100%', fontSize: 32, fontWeight: 900, textAlign: 'center', padding: '12px', borderRadius: 14, border: '2px solid rgba(99,102,241,0.5)', background: 'rgba(255,255,255,0.08)', color: 'white', fontFamily: 'inherit', marginBottom: 8, boxSizing: 'border-box' as any }} />
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 20 }}>
                  {pesoInput && parseFloat(pesoInput) > 0 ? `= ${fmt(parseFloat(pesoInput) * artigoAguardaPeso.preco)}` : 'kg'}
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setArtigoAguardaPeso(null)}
                    style={{ flex: 1, padding: '12px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>Cancelar</button>
                  <button onClick={() => {
                    const p = parseFloat(pesoInput);
                    if (p > 0) {
                      setLinhasPos(prev => [...prev, { artigo: artigoAguardaPeso, quantidade: p, preco_unit: artigoAguardaPeso.preco, desconto: 0, taxa_iva: artigoAguardaPeso.taxa_iva }]);
                      setArtigoAguardaPeso(null);
                    }
                  }} style={{ flex: 2, padding: '12px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: 'white', cursor: 'pointer', fontWeight: 800, fontSize: 14 }}>
                    ✓ Confirmar {pesoInput && parseFloat(pesoInput) > 0 ? `${parseFloat(pesoInput).toFixed(3)} kg` : ''}
                  </button>
                </div>
              </div>
            </div>
          );
        };
        return <ModalPeso />;
      })()}

      {/* Overlay lendo peso da balança */}
      {lendoPeso && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9998, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
          <div className="fft-anim" style={{ background: '#1e293b', borderRadius: 20, padding: '32px 48px', textAlign: 'center', border: '1px solid rgba(99,102,241,0.3)' }}>
            <div style={{ fontSize: 48, marginBottom: 12, animation: 'fft-pulse 1s infinite' }}>⚖️</div>
            <div style={{ fontWeight: 800, fontSize: 16, color: 'white', marginBottom: 6 }}>A ler peso da balança...</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>{artigoAguardaPeso?.nome}</div>
            {pesoBalanca && <div style={{ fontSize: 28, fontWeight: 900, color: '#4ade80', marginTop: 12 }}>{pesoBalanca.toFixed(3)} kg</div>}
          </div>
        </div>
      )}

      {/* ── TOPBAR PREMIUM ─────────────────────────────────────────────────── */}
      <div style={{
        background: 'rgba(255,255,255,0.03)', backdropFilter: 'blur(20px)',
        borderBottom: '1px solid rgba(255,255,255,0.07)',
        padding: '0 16px', height: 52, display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
      }}>
        {/* Logo / Sair */}
        <button onClick={() => { setVista('dashboard'); setFuncionarioAtivo(null); }}
          style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
          ← Sair
        </button>

        {/* Tabs Mesas / Venda */}
        <div style={{ display: 'flex', gap: 2, background: 'rgba(255,255,255,0.05)', borderRadius: 10, padding: 3 }}>
          {([
            { k: 'mesas', l: '🍽️', t: 'Mesas' },
            { k: 'catalogo', l: '🛒', t: 'Venda' },
          ] as const).map(v => (
            <button key={v.k} onClick={() => setPosView(v.k)}
              style={{
                padding: '5px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
                background: posView === v.k ? 'rgba(99,102,241,0.7)' : 'transparent',
                color: posView === v.k ? 'white' : 'rgba(255,255,255,0.45)',
                boxShadow: posView === v.k ? '0 2px 8px rgba(99,102,241,0.4)' : 'none',
                transition: 'all 0.15s',
              }}>{v.l} {v.t}</button>
          ))}
        </div>

        {/* Info mesa ativa */}
        {mesaAtiva && posView === 'catalogo' && (
          <div style={{ padding: '4px 12px', borderRadius: 8, background: 'rgba(251,191,36,0.15)', border: '1px solid rgba(251,191,36,0.3)', color: '#fbbf24', fontSize: 11, fontWeight: 700 }}>
            🍽️ {mesaAtiva.nome}
          </div>
        )}

        <div style={{ flex: 1 }} />

        {/* Relógio */}
        <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', fontWeight: 600, fontVariantNumeric: 'tabular-nums', letterSpacing: '0.5px' }}>
          {new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}
        </div>

        {/* Botão gaveta de dinheiro */}
        <button onClick={() => {
          if (!impressoraTalao) { error('Gaveta', 'Configure uma impressora de talão para abrir a gaveta'); return; }
          // Comando ESC/POS para abrir gaveta: ESC p 0 50 250
          const gavetaHtml = `<!DOCTYPE html><html><head><style>body{margin:0}</style></head><body>
            <script>
              window.onload = function() {
                // Para impressoras que suportam ESC/POS via browser, enviar comando de abertura
                // O browser vai imprimir uma página em branco e a gaveta abre via pin do talão
                window.print();
                setTimeout(() => window.close(), 500);
              };
            </script>
            <div style="font-size:1px;color:white">.</div>
          </body></html>`;
          abrirJanelaImpressao(gavetaHtml, true);
          success('Gaveta', 'Comando enviado para a impressora de talão');
        }} title="Abrir gaveta de dinheiro"
          style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(251,191,36,0.3)', background: 'rgba(251,191,36,0.08)', color: '#fbbf24', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          🗄️
        </button>

        {/* Botão cozinha */}
        <button onClick={enviarParaCozinha}
          style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(251,191,36,0.3)', background: 'rgba(251,191,36,0.08)', color: '#fbbf24', cursor: 'pointer', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
          🍳 <span>Cozinha</span>
        </button>

        {/* Botão reimprimir */}
        <button onClick={() => setShowReimpressao(true)}
          style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
          🖨️ <span>Reimprimir</span>
        </button>

        {/* Botão anular */}
        <button onClick={() => {
          const validos = docs.filter(d => d.estado === 'N');
          if (validos.length === 0) { error('Sem documentos', 'Não existem documentos para anular'); return; }
          setMotivoAnulacao(''); setShowAnulacao(validos[validos.length - 1]);
        }} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(248,113,113,0.3)', background: 'rgba(248,113,113,0.08)', color: '#f87171', cursor: 'pointer', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
          🚫 <span>Anular</span>
        </button>

        {/* Status caixa */}
        <div style={{ padding: '5px 12px', borderRadius: 8, fontSize: 11, fontWeight: 700, background: caixaAberta ? 'rgba(74,222,128,0.12)' : 'rgba(248,113,113,0.12)', color: caixaAberta ? '#4ade80' : '#f87171', border: `1px solid ${caixaAberta ? 'rgba(74,222,128,0.25)' : 'rgba(248,113,113,0.25)'}` }}>
          {caixaAberta ? '💰 Caixa Aberta' : '🔒 Fechada'}
        </div>

        {/* Operador */}
        <button onClick={() => setShowLoginFuncionario(true)}
          style={{ padding: '5px 12px', borderRadius: 8, border: '1px solid rgba(99,102,241,0.4)', background: 'rgba(99,102,241,0.15)', color: '#a5b4fc', cursor: 'pointer', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ width: 20, height: 20, borderRadius: '50%', background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: 'white', fontWeight: 900 }}>
            {funcionarioAtivo?.nome.charAt(0).toUpperCase()}
          </div>
          {funcionarioAtivo?.nome}
        </button>

        {/* Configs + Fullscreen */}
        <button onClick={() => setShowPosConfigs(true)} title="Configurações"
          style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>⚙️</button>
        <button onClick={() => { if (!posFullscreen) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); setPosFullscreen(p => !p); }}
          style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {posFullscreen ? '⊡' : '⛶'}
        </button>
      </div>

      {/* ── POS CONFIGS MODAL ──────────────────────────────────────────────── */}
      {showPosConfigs && (() => {
        const isAdmin = funcionarioAtivo?.perfil === 'admin';
        const PosConfigs = () => {
          const [imps, setImps] = React.useState<typeof impressoras>(impressoras);
          const [editIdx, setEditIdx] = React.useState<number | null>(null);
          const [novaImp, setNovaImp] = React.useState<typeof impressoras[0] | null>(null);
          const [posImgFundo, setPosImgFundo] = React.useState(imagemFundoPos);
          const [vendasImgFundo, setVendasImgFundo] = React.useState(imagemFundoVendas);

          const guardar = () => { setImpressoras(imps); setImagemFundoPos(posImgFundo); setImagemFundoVendas(vendasImgFundo); setShowPosConfigs(false); success('Configurações guardadas!'); };

          const ImpForm = ({ imp, onChange, onRemove }: { imp: typeof impressoras[0]; onChange: (p: Partial<typeof impressoras[0]>) => void; onRemove?: () => void }) => (
            <div style={{ padding: 14, borderRadius: 12, border: `1.5px solid ${imp.ativa ? 'rgba(99,102,241,0.4)' : 'rgba(255,255,255,0.1)'}`, background: imp.ativa ? 'rgba(99,102,241,0.08)' : 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Topo */}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: 18 }}>{imp.tipo === 'talao' ? '🧾' : '📄'}</span>
                <input value={imp.nome} onChange={e => onChange({ nome: e.target.value })} onClick={e => e.stopPropagation()}
                  style={{ flex: 1, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '5px 10px', fontSize: 13, fontWeight: 700, fontFamily: 'inherit' }}
                  placeholder="Nome da impressora..." />
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 11, color: imp.ativa ? '#4ade80' : 'rgba(255,255,255,0.4)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                  <input type="checkbox" checked={imp.ativa} onChange={e => onChange({ ativa: e.target.checked })} style={{ accentColor: '#4ade80' }} />
                  {imp.ativa ? '● Activa' : 'Inactiva'}
                </label>
                {onRemove && <button onClick={onRemove} style={{ width: 26, height: 26, borderRadius: 7, border: '1px solid rgba(248,113,113,0.4)', background: 'rgba(248,113,113,0.15)', color: '#f87171', cursor: 'pointer', fontSize: 14 }}>×</button>}
              </div>
              {/* Tipo + largura */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Tipo de impressora</label>
                  <select value={imp.tipo} onChange={e => onChange({ tipo: e.target.value as any })}
                    style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                    <option value="talao" style={{ background: '#1e293b' }}>🧾 Talão (POS)</option>
                    <option value="a4" style={{ background: '#1e293b' }}>📄 A4 (Laser/Jacto)</option>
                    <option value="cozinha" style={{ background: '#1e293b' }}>🍳 Cozinha (Pedidos)</option>
                  </select>
                </div>
                {imp.tipo === 'talao' && (
                  <div>
                    <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Largura do papel</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {([58, 80] as const).map(w => (
                        <button key={w} onClick={() => onChange({ largura: w })}
                          style={{ flex: 1, padding: '6px', borderRadius: 8, border: `1.5px solid ${imp.largura === w ? '#6366f1' : 'rgba(255,255,255,0.15)'}`, background: imp.largura === w ? 'rgba(99,102,241,0.3)' : 'rgba(255,255,255,0.05)', color: imp.largura === w ? '#a5b4fc' : 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: 12, fontWeight: 800 }}>
                          {w}mm
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              {/* Driver + endereço */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Ligação</label>
                  <select value={imp.driver} onChange={e => onChange({ driver: e.target.value as any })}
                    style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                    <option value="browser" style={{ background: '#1e293b' }}>🌐 Browser (padrão)</option>
                    <option value="rede" style={{ background: '#1e293b' }}>📡 Rede (IP/TCP)</option>
                    <option value="usb" style={{ background: '#1e293b' }}>🔌 USB</option>
                    <option value="windows" style={{ background: '#1e293b' }}>🖥️ Windows (partilha)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>{imp.driver === 'rede' ? 'IP:Porta' : imp.driver === 'windows' ? '\\\\servidor\\nome' : 'Nome / Endereço'}</label>
                  <input value={imp.endereco} onChange={e => onChange({ endereco: e.target.value })} onClick={e => e.stopPropagation()}
                    placeholder={imp.driver === 'rede' ? '192.168.1.100:9100' : imp.driver === 'windows' ? '\\\\PC\\Impressora' : 'Automático'}
                    style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' }} />
                </div>
              </div>
              {/* Impressão silenciosa */}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <input type="checkbox" checked={imp.silenciosa} onChange={e => onChange({ silenciosa: e.target.checked })} style={{ accentColor: '#6366f1', width: 14, height: 14 }} />
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'white' }}>Impressão directa (sem pré-visualização)</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>Envia directamente para a impressora sem mostrar a janela de diálogo do sistema</div>
                </div>
              </label>
              {/* Teste */}
              <button onClick={() => {
                const testHtml = `<!DOCTYPE html><html><head><style>body{font-family:'Courier New',monospace;font-size:12px;width:${imp.tipo === 'talao' ? (imp.largura || 80) + 'mm' : '210mm'};margin:0 auto;padding:10px}</style></head><body><div style="text-align:center"><b>${empresa.nomeEmpresa || 'EMPRESA'}</b><br/>Página de teste<br/>${new Date().toLocaleString('pt-PT')}<br/><br/>Impressora: ${imp.nome}<br/>Largura: ${imp.tipo === 'talao' ? imp.largura + 'mm' : 'A4'}<br/>Driver: ${imp.driver}<br/><br/>✓ Impressora OK</div></body></html>`;
                abrirJanelaImpressao(testHtml, imp.silenciosa);
              }} style={{ padding: '8px', borderRadius: 8, border: '1px solid rgba(99,102,241,0.3)', background: 'rgba(99,102,241,0.1)', color: '#a5b4fc', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
                🖨️ Imprimir Página de Teste
              </button>
            </div>
          );

          return (
            <div onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)', padding: 20 }}>
              <div className="fft-anim" style={{ background: '#1e293b', borderRadius: 20, width: '100%', maxWidth: 560, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 32px 80px rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ padding: '18px 22px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, background: '#1e293b', zIndex: 1 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'white' }}>⚙️ Configurações do POS</h3>
                    {!isAdmin && <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 2 }}>Operador — acesso limitado ao fecho/abertura de caixa</div>}
                  </div>
                  <button onClick={() => setShowPosConfigs(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', cursor: 'pointer', color: 'white', width: 32, height: 32, borderRadius: 8, fontSize: 16 }}>✕</button>
                </div>
                <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>

                  {/* Caixa — sempre visível */}
                  <div style={{ padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: 'white', marginBottom: 10 }}>🏦 Caixa</div>
                    {!caixaAberta
                      ? <button onClick={() => { setShowAberturaCaixa(true); setShowPosConfigs(false); }} style={{ width: '100%', padding: '10px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#059669,#047857)', color: 'white', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>💰 Abrir Caixa</button>
                      : <button onClick={() => { setFechoAcao('fechar'); setShowFechoModal(true); setShowPosConfigs(false); }} style={{ width: '100%', padding: '10px', borderRadius: 10, border: '1px solid rgba(248,113,113,0.3)', background: 'rgba(248,113,113,0.2)', color: '#f87171', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>🔒 Fechar Caixa · Saldo: {fmt(saldoCaixa())}</button>
                    }
                  </div>

                  {/* Só Admin vê dispositivos */}
                  {isAdmin && (<>

                  {/* Impressoras configuradas */}
                  <div style={{ padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'white' }}>🖨️ Impressoras</div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => setNovaImp({ ativa: true, nome: 'Impressora Talão', tipo: 'talao', largura: 80, driver: 'browser', endereco: '', silenciosa: false })}
                          style={{ padding: '4px 10px', borderRadius: 7, border: 'none', background: 'rgba(99,102,241,0.25)', color: '#a5b4fc', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>+ Talão</button>
                        <button onClick={() => setNovaImp({ ativa: true, nome: 'Impressora A4', tipo: 'a4', largura: 80, driver: 'browser', endereco: '', silenciosa: false })}
                          style={{ padding: '4px 10px', borderRadius: 7, border: 'none', background: 'rgba(99,102,241,0.25)', color: '#a5b4fc', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>+ A4</button>
                      </div>
                    </div>
                    {imps.length === 0 && !novaImp && (
                      <div style={{ textAlign: 'center', padding: '20px', color: 'rgba(255,255,255,0.3)', fontSize: 12 }}>
                        <div style={{ fontSize: 28, marginBottom: 6 }}>🖨️</div>
                        Sem impressoras configuradas.<br/>Clique + Talão ou + A4 para adicionar.
                      </div>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {imps.map((imp, i) => (
                        <ImpForm key={i} imp={imp}
                          onChange={p => setImps(prev => prev.map((x, j) => j === i ? { ...x, ...p } : x))}
                          onRemove={() => setImps(prev => prev.filter((_, j) => j !== i))} />
                      ))}
                      {novaImp && (
                        <div>
                          <ImpForm imp={novaImp} onChange={p => setNovaImp(prev => prev ? { ...prev, ...p } : null)} />
                          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                            <button onClick={() => { setImps(prev => [...prev, novaImp]); setNovaImp(null); }}
                              style={{ flex: 1, padding: '8px', borderRadius: 8, border: 'none', background: '#4ade80', color: '#052e16', cursor: 'pointer', fontWeight: 800, fontSize: 12 }}>✓ Adicionar</button>
                            <button onClick={() => setNovaImp(null)}
                              style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: 12 }}>Cancelar</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Visor de Cliente */}
                  <div style={{ padding: 14, borderRadius: 12, border: `1.5px solid ${configVisor.ativo ? 'rgba(139,92,246,0.4)' : 'rgba(255,255,255,0.08)'}`, background: configVisor.ativo ? 'rgba(139,92,246,0.06)' : 'rgba(255,255,255,0.03)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'white' }}>📺 Visor de Cliente (VFD/LCD)</div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 11, color: configVisor.ativo ? '#c4b5fd' : 'rgba(255,255,255,0.4)', fontWeight: 700 }}>
                        <input type="checkbox" checked={configVisor.ativo} onChange={e => setConfigVisor(p => ({ ...p, ativo: e.target.checked }))} style={{ accentColor: '#8b5cf6' }} />
                        {configVisor.ativo ? '● Activo' : 'Inactivo'}
                      </label>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Porta COM</label>
                        <input value={configVisor.porta} onChange={e => setConfigVisor(p => ({ ...p, porta: e.target.value }))} onClick={e => e.stopPropagation()}
                          style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }} /></div>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Baud Rate</label>
                        <select value={configVisor.baud} onChange={e => setConfigVisor(p => ({ ...p, baud: parseInt(e.target.value) }))}
                          style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                          {[1200,2400,4800,9600,19200].map(b => <option key={b} value={b} style={{ background: '#1e293b' }}>{b}</option>)}
                        </select></div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Mensagem em Espera (idle)</label>
                        <input value={configVisor.msgInicial} onChange={e => setConfigVisor(p => ({ ...p, msgInicial: e.target.value }))} onClick={e => e.stopPropagation()} maxLength={20}
                          placeholder="Bem-vindo!" style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }} />
                        <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.3)', marginTop: 2 }}>Mostrada quando não há venda em curso · máx. 20 caracteres</div>
                      </div>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Mensagem Pós-Venda</label>
                        <input value={configVisor.msgPosVenda} onChange={e => setConfigVisor(p => ({ ...p, msgPosVenda: e.target.value }))} onClick={e => e.stopPropagation()} maxLength={20}
                          placeholder="Obrigado!" style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }} />
                        <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.3)', marginTop: 2 }}>Aparece 5 segundos após fechar venda · máx. 20 caracteres</div>
                      </div>
                    </div>
                    <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)', fontFamily: 'monospace', fontSize: 12, color: '#4ade80', marginBottom: 10 }}>
                      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.3)', marginBottom: 4 }}>PRÉ-VISUALIZAÇÃO VISOR</div>
                      <div style={{ letterSpacing: '0.5px' }}>{configVisor.msgInicial.padEnd(20, ' ')}</div>
                      <div style={{ color: '#a5b4fc', letterSpacing: '0.5px' }}>{'Total: 0,00 €'.padEnd(20, ' ')}</div>
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginBottom: 8, lineHeight: 1.5 }}>
                      Durante a venda: linha 1 = nome do artigo + preço · linha 2 = total acumulado.<br/>
                      Pós-venda: mensagem configurada acima durante 5 segundos.
                    </div>
                    <button onClick={() => { visorMostrar(configVisor.msgInicial, 'Teste OK'); success('Visor', 'Mensagem de teste enviada'); }}
                      style={{ width: '100%', padding: '8px', borderRadius: 8, border: '1px solid rgba(139,92,246,0.3)', background: 'rgba(139,92,246,0.1)', color: '#c4b5fd', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>📺 Testar Visor</button>
                  </div>

                  {/* Balança */}
                  <div style={{ padding: 14, borderRadius: 12, border: `1.5px solid ${configBalanca.ativa ? 'rgba(74,222,128,0.4)' : 'rgba(255,255,255,0.08)'}`, background: configBalanca.ativa ? 'rgba(74,222,128,0.06)' : 'rgba(255,255,255,0.03)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'white' }}>⚖️ Balança</div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 11, color: configBalanca.ativa ? '#4ade80' : 'rgba(255,255,255,0.4)', fontWeight: 700 }}>
                        <input type="checkbox" checked={configBalanca.ativa} onChange={e => setConfigBalanca(p => ({ ...p, ativa: e.target.checked }))} style={{ accentColor: '#4ade80' }} />
                        {configBalanca.ativa ? '● Activa' : 'Inactiva'}
                      </label>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Porta COM</label>
                        <input value={configBalanca.porta} onChange={e => setConfigBalanca(p => ({ ...p, porta: e.target.value }))} onClick={e => e.stopPropagation()}
                          style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }} /></div>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Baud Rate</label>
                        <select value={configBalanca.baud} onChange={e => setConfigBalanca(p => ({ ...p, baud: parseInt(e.target.value) }))}
                          style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                          {[1200,2400,4800,9600,19200].map(b => <option key={b} value={b} style={{ background: '#1e293b' }}>{b}</option>)}
                        </select></div>
                    </div>
                    <div style={{ marginBottom: 10 }}>
                      <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Protocolo / Fabricante</label>
                      <select value={configBalanca.protocolo} onChange={e => setConfigBalanca(p => ({ ...p, protocolo: e.target.value as any }))}
                        style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                        <optgroup label="── Mais Comuns ──" style={{ background: '#0f172a' }}>
                          <option value="toledo" style={{ background: '#1e293b' }}>Toledo / Mettler Toledo</option>
                          <option value="mettler_toledo_ind" style={{ background: '#1e293b' }}>Mettler Toledo IND</option>
                          <option value="filizola" style={{ background: '#1e293b' }}>Filizola</option>
                          <option value="cas" style={{ background: '#1e293b' }}>CAS</option>
                          <option value="bizerba" style={{ background: '#1e293b' }}>Bizerba</option>
                          <option value="digi" style={{ background: '#1e293b' }}>Digi / Teraoka</option>
                          <option value="ishida" style={{ background: '#1e293b' }}>Ishida</option>
                        </optgroup>
                        <optgroup label="── Portugal / Ibéria ──" style={{ background: '#0f172a' }}>
                          <option value="tisa" style={{ background: '#1e293b' }}>Tisa</option>
                          <option value="epelsa" style={{ background: '#1e293b' }}>Epelsa</option>
                          <option value="graviton" style={{ background: '#1e293b' }}>Graviton</option>
                          <option value="towa" style={{ background: '#1e293b' }}>Towa</option>
                        </optgroup>
                        <optgroup label="── Ruby / Continuo ──" style={{ background: '#0f172a' }}>
                          <option value="ruby_ipv_continuo" style={{ background: '#1e293b' }}>Ruby – IPV – Contínuo</option>
                          <option value="ruby_cpu_continuo" style={{ background: '#1e293b' }}>Ruby – CPU – Contínuo</option>
                          <option value="ruby_cpu_manual" style={{ background: '#1e293b' }}>Ruby – CPU – Manual</option>
                        </optgroup>
                        <optgroup label="── Profissionais ──" style={{ background: '#0f172a' }}>
                          <option value="ohaus" style={{ background: '#1e293b' }}>OHAUS</option>
                          <option value="sartorius" style={{ background: '#1e293b' }}>Sartorius</option>
                          <option value="kern" style={{ background: '#1e293b' }}>KERN</option>
                          <option value="avery_berkel" style={{ background: '#1e293b' }}>Avery Berkel</option>
                          <option value="adam_equipment" style={{ background: '#1e293b' }}>Adam Equipment</option>
                          <option value="and_weighing" style={{ background: '#1e293b' }}>A&D Weighing</option>
                          <option value="minebea_intec" style={{ background: '#1e293b' }}>Minebea Intec</option>
                          <option value="radwag" style={{ background: '#1e293b' }}>RADWAG</option>
                          <option value="pcb_piezotronics" style={{ background: '#1e293b' }}>PCB Piezotronics</option>
                          <option value="samsung_scale" style={{ background: '#1e293b' }}>Samsung (Balança)</option>
                        </optgroup>
                        <optgroup label="── Outros ──" style={{ background: '#0f172a' }}>
                          <option value="fairbanks" style={{ background: '#1e293b' }}>Fairbanks</option>
                          <option value="rice_lake" style={{ background: '#1e293b' }}>Rice Lake</option>
                          <option value="nci" style={{ background: '#1e293b' }}>NCI</option>
                          <option value="nci_weightronix" style={{ background: '#1e293b' }}>NCI Weightronix</option>
                          <option value="accu_weigh" style={{ background: '#1e293b' }}>Accu-Weigh</option>
                          <option value="excell" style={{ background: '#1e293b' }}>Excell</option>
                          <option value="citizen" style={{ background: '#1e293b' }}>Citizen</option>
                          <option value="salter" style={{ background: '#1e293b' }}>Salter</option>
                          <option value="seca" style={{ background: '#1e293b' }}>Seca</option>
                          <option value="cooper_atkins" style={{ background: '#1e293b' }}>Cooper-Atkins</option>
                        </optgroup>
                        <optgroup label="── Genérico ──" style={{ background: '#0f172a' }}>
                          <option value="generico" style={{ background: '#1e293b' }}>Genérico RS-232 (padrão)</option>
                        </optgroup>
                      </select>
                    </div>
                    {/* Parâmetros série avançados */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 10 }}>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Data Bits</label>
                        <select value={configBalanca.databits || 8} onChange={e => setConfigBalanca(p => ({ ...p, databits: parseInt(e.target.value) }))} style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                          {[7,8].map(b => <option key={b} value={b} style={{ background: '#1e293b' }}>{b}</option>)}
                        </select></div>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Stop Bits</label>
                        <select value={configBalanca.stopbits || 1} onChange={e => setConfigBalanca(p => ({ ...p, stopbits: parseFloat(e.target.value) }))} style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                          {[1, 1.5, 2].map(b => <option key={b} value={b} style={{ background: '#1e293b' }}>{b}</option>)}
                        </select></div>
                      <div><label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Paridade</label>
                        <select value={configBalanca.parity || 'none'} onChange={e => setConfigBalanca(p => ({ ...p, parity: e.target.value }))} style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                          {['none','even','odd','mark','space'].map(p => <option key={p} value={p} style={{ background: '#1e293b' }}>{p}</option>)}
                        </select></div>
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginBottom: 10, lineHeight: 1.5 }}>
                      Com balança activa: ao clicar num artigo ⚖️ (ler balança) o peso é lido automaticamente. Sem balança: pede peso manual.
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button onClick={async () => { const p = await lerPesoBalanca(); success('Balança', `Peso lido: ${p.toFixed(3)} kg`); }}
                        style={{ flex: 1, padding: '8px', borderRadius: 8, border: '1px solid rgba(74,222,128,0.3)', background: 'rgba(74,222,128,0.1)', color: '#4ade80', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>⚖️ Ler Peso</button>
                      <button onClick={() => success('Balança', 'A testar ligação...')}
                        style={{ flex: 1, padding: '8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🔌 Testar Ligação</button>
                    </div>
                  </div>

                  {/* Imagem de fundo do POS */}
                  <div style={{ padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: 'white', marginBottom: 10 }}>🖼️ Imagem de Fundo do POS</div>
                    {posImgFundo ? (
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <img src={posImgFundo} alt="fundo" style={{ height: 60, borderRadius: 8, objectFit: 'cover', border: '1px solid rgba(255,255,255,0.15)' }} />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>Imagem de fundo personalizada</div>
                          <button onClick={() => setPosImgFundo('')} style={{ padding: '5px 12px', borderRadius: 7, border: '1px solid rgba(248,113,113,0.4)', background: 'rgba(248,113,113,0.15)', color: '#f87171', cursor: 'pointer', fontSize: 11 }}>🗑️ Remover</button>
                        </div>
                      </div>
                    ) : (
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, border: '1.5px dashed rgba(99,102,241,0.4)', background: 'rgba(99,102,241,0.06)', color: '#a5b4fc', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                        📷 Importar imagem de fundo (PNG/JPG)
                        <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
                          const file = e.target.files?.[0]; if (!file) return;
                          const reader = new FileReader();
                          reader.onload = ev => setPosImgFundo(ev.target?.result as string);
                          reader.readAsDataURL(file);
                        }} />
                      </label>
                    )}
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 8 }}>Aparece como fundo na vista de Mesas do POS</div>
                  </div>

                  {/* Imagem de fundo da Vista de Vendas */}
                  <div style={{ padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: 'white', marginBottom: 10 }}>🛒 Imagem de Fundo — Vista de Vendas</div>
                    {vendasImgFundo ? (
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <img src={vendasImgFundo} alt="fundo vendas" style={{ height: 60, borderRadius: 8, objectFit: 'cover', border: '1px solid rgba(255,255,255,0.15)' }} />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginBottom: 6 }}>Imagem de fundo da vista de artigos</div>
                          <button onClick={() => setVendasImgFundo('')} style={{ padding: '5px 12px', borderRadius: 7, border: '1px solid rgba(248,113,113,0.4)', background: 'rgba(248,113,113,0.15)', color: '#f87171', cursor: 'pointer', fontSize: 11 }}>🗑️ Remover</button>
                        </div>
                      </div>
                    ) : (
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 10, border: '1.5px dashed rgba(99,102,241,0.4)', background: 'rgba(99,102,241,0.06)', color: '#a5b4fc', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                        📷 Importar imagem de fundo para a Vista de Vendas
                        <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
                          const file = e.target.files?.[0]; if (!file) return;
                          const reader = new FileReader();
                          reader.onload = ev => setVendasImgFundo(ev.target?.result as string);
                          reader.readAsDataURL(file);
                        }} />
                      </label>
                    )}
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', marginTop: 8 }}>Aparece como fundo no catálogo de artigos</div>
                  </div>

                  {/* Máquina de Pagamentos (TPA) */}
                  <div style={{ padding: 14, borderRadius: 12, border: `1.5px solid ${configTPA.ativa ? 'rgba(99,102,241,0.4)' : 'rgba(255,255,255,0.08)'}`, background: configTPA.ativa ? 'rgba(99,102,241,0.06)' : 'rgba(255,255,255,0.03)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'white' }}>💳 Máquina de Pagamentos (TPA)</div>
                        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>Terminal de Pagamento Automático / POS bancário</div>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 11, color: configTPA.ativa ? '#a5b4fc' : 'rgba(255,255,255,0.4)', fontWeight: 700 }}>
                        <input type="checkbox" checked={configTPA.ativa} onChange={e => setConfigTPA(p => ({ ...p, ativa: e.target.checked }))} style={{ accentColor: '#6366f1' }} />
                        {configTPA.ativa ? '● Activa' : 'Inactiva'}
                      </label>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                      <div>
                        <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Nome / Identificação</label>
                        <input value={configTPA.nome} onChange={e => setConfigTPA(p => ({ ...p, nome: e.target.value }))} onClick={e => e.stopPropagation()}
                          style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }}
                          placeholder="Ex: SIBS TPA Caixa 1" />
                      </div>
                      <div>
                        <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Protocolo / Fabricante</label>
                        <select value={configTPA.protocolo} onChange={e => setConfigTPA(p => ({ ...p, protocolo: e.target.value as any }))}
                          style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                          <optgroup label="── Portugal ──" style={{ background: '#0f172a' }}>
                            <option value="sibs_pos" style={{ background: '#1e293b' }}>SIBS / Multibanco (STERM)</option>
                            <option value="sice" style={{ background: '#1e293b' }}>SICE</option>
                          </optgroup>
                          <optgroup label="── Internacional ──" style={{ background: '#0f172a' }}>
                            <option value="ingenico_telium" style={{ background: '#1e293b' }}>Ingenico (Telium/TETRA)</option>
                            <option value="verifone" style={{ background: '#1e293b' }}>Verifone</option>
                            <option value="pax" style={{ background: '#1e293b' }}>PAX Technology</option>
                            <option value="castles" style={{ background: '#1e293b' }}>Castles Technology</option>
                          </optgroup>
                          <optgroup label="── Genérico ──" style={{ background: '#0f172a' }}>
                            <option value="generico_serial" style={{ background: '#1e293b' }}>Genérico Serial (RS-232)</option>
                            <option value="generico_tcp" style={{ background: '#1e293b' }}>Genérico TCP/IP</option>
                          </optgroup>
                        </select>
                      </div>
                    </div>
                    {/* Ligação: Serial ou TCP */}
                    {(configTPA.protocolo === 'generico_tcp' || configTPA.protocolo === 'ingenico_telium' || configTPA.protocolo === 'verifone' || configTPA.protocolo === 'pax' || configTPA.protocolo === 'castles') ? (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
                        <div style={{ gridColumn: '1/3' }}>
                          <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Endereço IP</label>
                          <input value={configTPA.endereco_ip} onChange={e => setConfigTPA(p => ({ ...p, endereco_ip: e.target.value }))} onClick={e => e.stopPropagation()}
                            style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }}
                            placeholder="192.168.1.x" />
                        </div>
                        <div>
                          <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Porta TCP</label>
                          <input type="number" value={configTPA.porta_tcp} onChange={e => setConfigTPA(p => ({ ...p, porta_tcp: parseInt(e.target.value) || 8000 }))} onClick={e => e.stopPropagation()}
                            style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }} />
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                        <div>
                          <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Porta COM</label>
                          <input value={configTPA.porta} onChange={e => setConfigTPA(p => ({ ...p, porta: e.target.value }))} onClick={e => e.stopPropagation()}
                            style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }} />
                        </div>
                        <div>
                          <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Baud Rate</label>
                          <select value={configTPA.baud} onChange={e => setConfigTPA(p => ({ ...p, baud: parseInt(e.target.value) }))}
                            style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit' }}>
                            {[1200,2400,4800,9600,19200,38400,115200].map(b => <option key={b} value={b} style={{ background: '#1e293b' }}>{b}</option>)}
                          </select>
                        </div>
                      </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                      <div>
                        <label style={{ fontSize: 10, fontWeight: 700, color: 'rgba(255,255,255,0.4)', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Timeout (segundos)</label>
                        <input type="number" min="10" max="300" value={configTPA.timeout} onChange={e => setConfigTPA(p => ({ ...p, timeout: parseInt(e.target.value) || 60 }))} onClick={e => e.stopPropagation()}
                          style={{ width: '100%', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, color: 'white', padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', boxSizing: 'border-box' as any }} />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                        <button onClick={() => success('TPA', 'A testar ligação à máquina de pagamentos...')}
                          style={{ width: '100%', padding: '8px', borderRadius: 8, border: '1px solid rgba(99,102,241,0.3)', background: 'rgba(99,102,241,0.1)', color: '#a5b4fc', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🔌 Testar Ligação</button>
                      </div>
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', lineHeight: 1.5 }}>
                      Com TPA activo: os pagamentos por cartão são comunicados automaticamente à máquina. O montante é enviado e aguarda confirmação antes de fechar a venda.
                    </div>
                  </div>

                  </>)}

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={guardar} style={{ flex: 1, padding: '12px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: 'white', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>💾 Guardar e Fechar</button>
                    <button onClick={() => setShowPosConfigs(false)} style={{ padding: '12px 16px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: 12 }}>Cancelar</button>
                  </div>
                </div>
              </div>
            </div>
          );
        };
        return <PosConfigs />;
      })()}
      {/* Vista Mesas */}
      {posView === 'mesas' && (
        <div style={{ flex: 1, position: 'relative', overflow: 'hidden',
          background: imagemFundoPos
            ? `url(${imagemFundoPos}) center/cover no-repeat`
            : 'radial-gradient(ellipse at 20% 50%, rgba(99,102,241,0.06) 0%, transparent 60%), radial-gradient(ellipse at 80% 20%, rgba(139,92,246,0.04) 0%, transparent 50%), #0f172a',
        }}>
          {/* Overlay escurecedor se houver imagem de fundo */}
          {imagemFundoPos && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 0 }} />}

          {/* Modal Reservar Mesa */}
          {showReservarMesa && (() => {
            const ReservaModal = () => {
              const agora = new Date();
              const horaDefault = `${String(agora.getHours()).padStart(2,'0')}:${String(agora.getMinutes()).padStart(2,'0')}`;
              const [hora, setHora] = React.useState(horaDefault);
              const [nome, setNome] = React.useState(showReservarMesa!.nome_reserva || '');
              return (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(8px)' }}>
                  <div className="fft-anim" style={{ background: 'linear-gradient(135deg,#1e293b,#1a2744)', borderRadius: 24, padding: 36, width: 380, boxShadow: '0 40px 80px rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.1)' }}>
                    <div style={{ fontSize: 40, textAlign: 'center', marginBottom: 12 }}>📅</div>
                    <h3 style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 900, color: 'white', textAlign: 'center' }}>Reservar {showReservarMesa!.nome}</h3>
                    <p style={{ margin: '0 0 24px', fontSize: 12, color: 'rgba(255,255,255,0.4)', textAlign: 'center' }}>{showReservarMesa!.lugares} lugares</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div>
                        <label style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.5)', display: 'block', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Nome / Contacto</label>
                        <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome do cliente..." autoFocus
                          style={{ ...inp, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: 'white', fontSize: 14 }} className="fft-inp" />
                      </div>
                      <div>
                        <label style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.5)', display: 'block', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.5px' }}>Hora da Reserva</label>
                        <input type="time" value={hora} onChange={e => setHora(e.target.value)}
                          style={{ ...inp, fontSize: 24, fontWeight: 800, textAlign: 'center', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: 'white' }} />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
                      <button onClick={() => setShowReservarMesa(null)} style={{ flex: 1, padding: '12px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}>Cancelar</button>
                      <button onClick={() => {
                        setMesas(p => p.map(m => m.id === showReservarMesa!.id ? { ...m, estado: 'reservada', hora_reserva: hora, nome_reserva: nome || 'Reserva' } : m));
                        success(`${showReservarMesa!.nome} reservada`, `${nome || 'Reserva'} · ${hora}`);
                        setShowReservarMesa(null);
                      }} style={{ flex: 2, padding: '12px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg,#f59e0b,#d97706)', color: 'white', cursor: 'pointer', fontWeight: 800, fontSize: 13 }}>
                        📅 Confirmar Reserva
                      </button>
                    </div>
                  </div>
                </div>
              );
            };
            return <ReservaModal />;
          })()}

          {/* Barra topo das mesas */}
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 10, zIndex: 10, background: 'linear-gradient(to bottom, rgba(0,0,0,0.55), transparent)' }}>
            {/* Separadores de Sala */}
            <div style={{ display: 'flex', gap: 4, background: 'rgba(0,0,0,0.3)', borderRadius: 10, padding: 3 }}>
              {salas.map(sala => (
                <button key={sala.id} onClick={() => setSalaAtiva(sala.id)}
                  style={{ padding: '4px 14px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 700, background: salaAtiva === sala.id ? 'rgba(99,102,241,0.7)' : 'transparent', color: salaAtiva === sala.id ? 'white' : 'rgba(255,255,255,0.5)', transition: 'all 0.15s' }}>
                  {sala.nome}
                </button>
              ))}
              {editarMesas && (
                <button onClick={() => {
                  const nome = prompt('Nome da nova sala:'); if (!nome) return;
                  const id = Date.now().toString();
                  setSalas(p => [...p, { id, nome }]);
                  setSalaAtiva(id);
                }} style={{ padding: '4px 10px', borderRadius: 7, border: '1px dashed rgba(99,102,241,0.5)', background: 'transparent', color: '#a5b4fc', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>+</button>
              )}
              {editarMesas && salas.length > 1 && (
                <button onClick={() => {
                  const mesasDaSala = mesas.filter(m => m.sala === salaAtiva);
                  if (mesasDaSala.length > 0) {
                    if (!window.confirm(`A sala tem ${mesasDaSala.length} mesa(s). Apagar a sala remove também as mesas. Confirmar?`)) return;
                    setMesas(p => p.filter(m => m.sala !== salaAtiva));
                  }
                  const outraSala = salas.find(s => s.id !== salaAtiva);
                  setSalas(p => p.filter(s => s.id !== salaAtiva));
                  if (outraSala) setSalaAtiva(outraSala.id);
                }} style={{ padding: '4px 10px', borderRadius: 7, border: '1px solid rgba(248,113,113,0.4)', background: 'rgba(248,113,113,0.1)', color: '#f87171', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🗑️</button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 14, fontSize: 11 }}>
              {[{ cor: '#4ade80', label: 'Livre' }, { cor: '#f87171', label: 'Ocupada' }, { cor: '#fbbf24', label: 'Reservada' }].map(l => (
                <span key={l.label} style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'rgba(255,255,255,0.5)' }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: l.cor, display: 'inline-block', boxShadow: `0 0 6px ${l.cor}` }} /> {l.label}
                </span>
              ))}
            </div>
            <div style={{ flex: 1 }} />
            {/* Botão modo editar */}
            <button onClick={() => setEditarMesas(p => !p)}
              style={{ padding: '6px 16px', borderRadius: 10, border: `1px solid ${editarMesas ? 'rgba(99,102,241,0.6)' : 'rgba(255,255,255,0.15)'}`, background: editarMesas ? 'rgba(99,102,241,0.25)' : 'rgba(255,255,255,0.06)', color: editarMesas ? '#a5b4fc' : 'rgba(255,255,255,0.6)', cursor: 'pointer', fontSize: 11, fontWeight: 700, transition: 'all 0.15s' }}>
              {editarMesas ? '✓ Concluir Edição' : '✏️ Editar Mesas'}
            </button>
            {editarMesas && (
              <>
              <button onClick={() => {
                const novo: Mesa = { id: Date.now().toString(), numero: mesas.length + 1, nome: `Mesa ${mesas.length + 1}`, estado: 'livre', linhas: [], lugares: 4, posX: 100 + Math.random() * 400, posY: 100 + Math.random() * 200, sala: salaAtiva, tipo: 'mesa' };
                setMesas(p => [...p, novo]);
              }} style={{ padding: '6px 16px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#059669,#047857)', color: 'white', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
                + Mesa
              </button>
              <button onClick={() => {
                const novo: Mesa = { id: Date.now().toString(), numero: mesas.length + 1, nome: 'Balcão', estado: 'livre', linhas: [], lugares: 1, posX: 100 + Math.random() * 400, posY: 100 + Math.random() * 200, sala: salaAtiva, tipo: 'balcao' };
                setMesas(p => [...p, novo]);
              }} style={{ padding: '6px 16px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#7c3aed,#6d28d9)', color: 'white', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
                + Balcão
              </button>
              <button onClick={() => {
                const novo: Mesa = { id: Date.now().toString(), numero: mesas.length + 1, nome: 'Esplanada', estado: 'livre', linhas: [], lugares: 4, posX: 100 + Math.random() * 400, posY: 100 + Math.random() * 200, sala: salaAtiva, tipo: 'esplanada' };
                setMesas(p => [...p, novo]);
              }} style={{ padding: '6px 16px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#d97706,#b45309)', color: 'white', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
                + Esplanada
              </button>
              </>
            )}
          </div>

          {/* Área de mesas — posição livre (drag) ou grid */}
          {editarMesas ? (
            // MODO EDIÇÃO — drag livre com pointer events
            (() => {
              const EditorMesas = () => {
                const containerRef = React.useRef<HTMLDivElement>(null);
                const draggingRef = React.useRef<{ id: string; offX: number; offY: number } | null>(null);

                const onPointerDown = (e: React.PointerEvent, mesaId: string) => {
                  // Não iniciar drag se clicar num input ou button
                  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'BUTTON') return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  draggingRef.current = { id: mesaId, offX: e.clientX - rect.left, offY: e.clientY - rect.top };
                  (e.currentTarget as HTMLElement).style.cursor = 'grabbing';
                  (e.currentTarget as HTMLElement).style.zIndex = '100';
                  (e.currentTarget as HTMLElement).style.boxShadow = '0 20px 60px rgba(0,0,0,0.6)';
                  (e.currentTarget as HTMLElement).style.transform = 'scale(1.05)';
                };

                const onPointerMove = (e: React.PointerEvent, mesaId: string) => {
                  if (!draggingRef.current || draggingRef.current.id !== mesaId) return;
                  const container = containerRef.current;
                  if (!container) return;
                  const containerRect = container.getBoundingClientRect();
                  const newX = Math.max(0, Math.min(containerRect.width - 164, e.clientX - containerRect.left - draggingRef.current.offX));
                  const newY = Math.max(0, Math.min(containerRect.height - 180, e.clientY - containerRect.top - draggingRef.current.offY));
                  // Update position directly on DOM for smooth drag, then state on release
                  (e.currentTarget as HTMLElement).style.left = newX + 'px';
                  (e.currentTarget as HTMLElement).style.top = newY + 'px';
                };

                const onPointerUp = (e: React.PointerEvent, mesaId: string) => {
                  if (!draggingRef.current || draggingRef.current.id !== mesaId) return;
                  const container = containerRef.current;
                  if (!container) return;
                  const containerRect = container.getBoundingClientRect();
                  const newX = Math.max(0, Math.min(containerRect.width - 164, e.clientX - containerRect.left - draggingRef.current.offX));
                  const newY = Math.max(0, Math.min(containerRect.height - 180, e.clientY - containerRect.top - draggingRef.current.offY));
                  setMesas(p => p.map(m => m.id === mesaId ? { ...m, posX: newX, posY: newY } : m));
                  draggingRef.current = null;
                  (e.currentTarget as HTMLElement).style.cursor = 'grab';
                  (e.currentTarget as HTMLElement).style.zIndex = '1';
                  (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 20px rgba(0,0,0,0.3)';
                  (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
                };

                return (
                  <div ref={containerRef} style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden',
                    backgroundImage: 'linear-gradient(rgba(99,102,241,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(99,102,241,0.07) 1px, transparent 1px)',
                    backgroundSize: '40px 40px',
                  }}>
                    {mesas.filter(m => m.sala === salaAtiva).map((mesa, idx) => {
                      const x = mesa.posX ?? (((idx) % 4) * 200 + 30);
                      const y = mesa.posY ?? (Math.floor((idx) / 4) * 190 + 70);
                      const cor = mesa.estado === 'ocupada' ? '#f87171' : mesa.estado === 'reservada' ? '#fbbf24' : '#4ade80';
                      const corRgb = mesa.estado === 'ocupada' ? '248,113,113' : mesa.estado === 'reservada' ? '251,191,36' : '74,222,128';
                      const isEditingNome = mesaEditNome === mesa.id;
                      const mesaIcon = mesa.imagemCustom ? null : mesa.tipo === 'balcao' ? '🍺' : mesa.tipo === 'esplanada' ? '⛱️' : '🍽️';
                      return (
                        <div key={mesa.id}
                          onPointerDown={e => onPointerDown(e, mesa.id)}
                          onPointerMove={e => onPointerMove(e, mesa.id)}
                          onPointerUp={e => onPointerUp(e, mesa.id)}
                          style={{
                            position: 'absolute', left: x, top: y, width: 164,
                            cursor: 'grab', userSelect: 'none', touchAction: 'none',
                            transition: 'box-shadow 0.15s, transform 0.15s',
                            zIndex: 1,
                          }}>
                          <div style={{
                            padding: '16px 14px 12px', borderRadius: 18,
                            border: `2px solid rgba(${corRgb},0.4)`,
                            background: `rgba(${corRgb},0.06)`,
                            backdropFilter: 'blur(16px)',
                            boxShadow: `0 4px 20px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.06)`,
                            textAlign: 'center',
                          }}>
                            {/* Ícone customizado ou emoji tipo */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                              <label onPointerDown={e => e.stopPropagation()} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, borderRadius: 5, border: '1px dashed rgba(99,102,241,0.5)', background: 'rgba(99,102,241,0.1)', fontSize: 9 }} title="Importar imagem">
                                📷
                                <input type="file" accept="image/*" style={{ display: 'none' }} onPointerDown={e => e.stopPropagation()} onChange={e => {
                                  const file = e.target.files?.[0]; if (!file) return;
                                  const reader = new FileReader();
                                  reader.onload = ev => setMesas(p => p.map(m => m.id === mesa.id ? { ...m, imagemCustom: ev.target?.result as string } : m));
                                  reader.readAsDataURL(file);
                                }} />
                              </label>
                              <div style={{ fontSize: 28 }}>
                                {mesa.imagemCustom
                                  ? <img src={mesa.imagemCustom} alt="" style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 8 }} />
                                  : mesaIcon}
                              </div>
                              <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.25)', lineHeight: 1 }}>⠿</div>
                            </div>

                            {/* Nome editável */}
                            {isEditingNome ? (
                              <input
                                autoFocus
                                value={mesa.nome}
                                onChange={e => setMesas(p => p.map(m => m.id === mesa.id ? { ...m, nome: e.target.value } : m))}
                                onBlur={() => setMesaEditNome(null)}
                                onKeyDown={e => { if (e.key === 'Enter') setMesaEditNome(null); e.stopPropagation(); }}
                                onPointerDown={e => e.stopPropagation()}
                                style={{ width: '100%', background: 'rgba(99,102,241,0.2)', border: '1.5px solid rgba(99,102,241,0.6)', borderRadius: 8, color: 'white', textAlign: 'center', fontWeight: 800, fontSize: 13, padding: '4px 6px', fontFamily: 'inherit', outline: 'none', marginBottom: 4 }}
                              />
                            ) : (
                              <div
                                onPointerDown={e => e.stopPropagation()}
                                onClick={() => setMesaEditNome(mesa.id)}
                                style={{ fontWeight: 800, fontSize: 13, color: 'white', marginBottom: 2, cursor: 'text', padding: '2px 4px', borderRadius: 6, border: '1px dashed rgba(255,255,255,0.15)', transition: 'border-color 0.15s' }}
                                title="Clique para renomear">
                                {mesa.nome}
                              </div>
                            )}

                            {/* Lugares label */}
                            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', margin: '4px 0 8px' }}>{mesa.lugares} lugar{mesa.lugares !== 1 ? 'es' : ''}</div>

                            {/* Controles lugares + apagar */}
                            <div style={{ display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 3, background: 'rgba(255,255,255,0.06)', borderRadius: 8, padding: '3px 6px', border: '1px solid rgba(255,255,255,0.1)' }}>
                                <button
                                  onPointerDown={e => e.stopPropagation()}
                                  onClick={() => setMesas(p => p.map(m => m.id === mesa.id ? { ...m, lugares: Math.max(1, m.lugares - 1) } : m))}
                                  style={{ width: 18, height: 18, borderRadius: 5, border: 'none', background: 'rgba(255,255,255,0.1)', color: 'white', cursor: 'pointer', fontSize: 14, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>−</button>
                                <input
                                  type="number" min="1" max="30" value={mesa.lugares}
                                  onPointerDown={e => e.stopPropagation()}
                                  onChange={e => setMesas(p => p.map(m => m.id === mesa.id ? { ...m, lugares: Math.max(1, parseInt(e.target.value) || 1) } : m))}
                                  style={{ width: 30, background: 'transparent', border: 'none', color: 'white', textAlign: 'center', fontWeight: 800, fontSize: 12, padding: 0, fontFamily: 'inherit', outline: 'none' }}
                                />
                                <button
                                  onPointerDown={e => e.stopPropagation()}
                                  onClick={() => setMesas(p => p.map(m => m.id === mesa.id ? { ...m, lugares: Math.min(30, m.lugares + 1) } : m))}
                                  style={{ width: 18, height: 18, borderRadius: 5, border: 'none', background: 'rgba(255,255,255,0.1)', color: 'white', cursor: 'pointer', fontSize: 14, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>+</button>
                              </div>
                              <button
                                onPointerDown={e => e.stopPropagation()}
                                onClick={() => { if (window.confirm(`Remover ${mesa.nome}?`)) setMesas(p => p.filter(m => m.id !== mesa.id)); }}
                                style={{ width: 26, height: 26, borderRadius: 8, border: '1px solid rgba(248,113,113,0.5)', background: 'rgba(248,113,113,0.15)', color: '#f87171', cursor: 'pointer', fontSize: 14, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                            </div>

                            {/* Indicador de estado */}
                            <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: cor, display: 'inline-block', boxShadow: `0 0 6px ${cor}` }} />
                              <span style={{ fontSize: 9, color: cor, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{mesa.estado}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              };
              return <EditorMesas />;
            })()
          ) : (
            // MODO OPERAÇÃO — usa posições guardadas (mesma disposição que o editor)
            <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'auto' }} className="pos-scroll">
              {/* Calcular dimensão mínima da área */}
              <div style={{
                position: 'relative',
                minWidth: '100%',
                minHeight: '100%',
                width: Math.max(...mesas.filter(m => m.sala === salaAtiva).map(m => (m.posX ?? 0) + 200), window.innerWidth - 60) + 'px',
                height: Math.max(...mesas.filter(m => m.sala === salaAtiva).map(m => (m.posY ?? 0) + 220), window.innerHeight - 120) + 'px',
              }}>
                {mesas.filter(m => m.sala === salaAtiva).map((mesa, idx) => {
                  const x = mesa.posX ?? (((idx) % 4) * 200 + 30);
                  const y = mesa.posY ?? (Math.floor((idx) / 4) * 190 + 70);
                  const cor = mesa.estado === 'ocupada' ? '#f87171' : mesa.estado === 'reservada' ? '#fbbf24' : '#4ade80';
                  const corBg = mesa.estado === 'ocupada' ? '248,113,113' : mesa.estado === 'reservada' ? '251,191,36' : '74,222,128';
                  const minutos = mesa.abertura ? Math.round((Date.now() - new Date(mesa.abertura).getTime()) / 60000) : null;
                  const mesaIcon = mesa.tipo === 'balcao' ? '🍺' : mesa.tipo === 'esplanada' ? '⛱️' : '🍽️';
                  return (
                    <div key={mesa.id} className="pos-mesa-card"
                      style={{ position: 'absolute', left: x, top: y, width: 172,
                        borderRadius: 20, border: `1.5px solid rgba(${corBg},0.25)`,
                        background: `rgba(${corBg},0.05)`, backdropFilter: 'blur(12px)',
                        overflow: 'hidden', display: 'flex', flexDirection: 'column',
                        boxShadow: `0 4px 24px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.05)`,
                      }}>
                      {/* Área principal */}
                      <button onClick={() => {
                        setMesaAtiva(mesa);
                        setLinhasPos(mesa.linhas);
                        setClientePosNome(mesa.estado === 'reservada' ? mesa.nome_reserva || CF : mesa.cliente || CF);
                        setMesas(p => p.map(m => m.id === mesa.id ? { ...m, estado: 'ocupada', abertura: m.abertura || new Date().toISOString() } : m));
                        setPosView('catalogo');
                      }} style={{ padding: '20px 16px 14px', textAlign: 'center', background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: 'inherit', flex: 1 }}>
                        {/* Ícone mesa */}
                        <div style={{ width: 56, height: 56, borderRadius: 16, background: `rgba(${corBg},0.15)`, border: `2px solid rgba(${corBg},0.3)`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px', fontSize: 26, boxShadow: `0 4px 12px rgba(${corBg},0.2)`, overflow: 'hidden' }}>
                          {mesa.imagemCustom
                            ? <img src={mesa.imagemCustom} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : mesaIcon}
                        </div>
                        <div style={{ fontWeight: 800, fontSize: 15, color: 'white', marginBottom: 2 }}>{mesa.nome}</div>
                        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 10 }}>{mesa.lugares} lugares</div>
                        <span style={{ padding: '4px 14px', borderRadius: 99, fontSize: 10, fontWeight: 800, background: cor, color: mesa.estado === 'livre' ? '#052e16' : '#000', letterSpacing: '0.3px', textTransform: 'uppercase' }}>
                          {mesa.estado === 'livre' ? '● Livre' : mesa.estado === 'ocupada' ? '● Ocupada' : '● Reservada'}
                        </span>
                        {mesa.estado === 'ocupada' && minutos !== null && (
                          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.35)', marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                            <span style={{ color: '#f87171' }}>⏱</span> {minutos} min
                          </div>
                        )}
                        {mesa.estado === 'reservada' && mesa.hora_reserva && (
                          <div style={{ fontSize: 10, color: '#fbbf24', marginTop: 8, fontWeight: 700 }}>📅 {mesa.hora_reserva}{mesa.nome_reserva ? ` · ${mesa.nome_reserva}` : ''}</div>
                        )}
                      </button>
                      {/* Barra ações */}
                      <div style={{ display: 'flex', borderTop: `1px solid rgba(${corBg},0.15)`, background: 'rgba(0,0,0,0.25)' }}>
                        {mesa.estado === 'livre' && <>
                          <button onClick={() => { setMesaAtiva(mesa); setLinhasPos([]); setClientePosNome(CF); setMesas(p => p.map(m => m.id === mesa.id ? { ...m, estado: 'ocupada', abertura: new Date().toISOString() } : m)); setPosView('catalogo'); }}
                            style={{ flex: 1, padding: '8px 4px', background: 'transparent', border: 'none', color: '#4ade80', cursor: 'pointer', fontSize: 10, fontWeight: 700, borderRight: '1px solid rgba(255,255,255,0.05)' }}>▶ Abrir</button>
                          <button onClick={() => setShowReservarMesa(mesa)}
                            style={{ flex: 1, padding: '8px 4px', background: 'transparent', border: 'none', color: '#fbbf24', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}>📅 Reservar</button>
                        </>}
                        {mesa.estado === 'ocupada' && <>
                          <button onClick={() => { setMesaAtiva(mesa); setLinhasPos(mesa.linhas); setClientePosNome(mesa.cliente || CF); setPosView('catalogo'); }}
                            style={{ flex: 1, padding: '8px 4px', background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: 10, fontWeight: 700, borderRight: '1px solid rgba(255,255,255,0.05)' }}>🛒 Ver Conta</button>
                          <button onClick={() => { if (mesa.linhas.length > 0 && !window.confirm(`Libertar ${mesa.nome}?`)) return; setMesas(p => p.map(m => m.id === mesa.id ? { ...m, estado: 'livre', linhas: [], abertura: undefined, cliente: undefined } : m)); if (mesaAtiva?.id === mesa.id) { setMesaAtiva(null); setLinhasPos([]); } success(`${mesa.nome} libertada`); }}
                            style={{ flex: 1, padding: '8px 4px', background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}>✓ Libertar</button>
                        </>}
                        {mesa.estado === 'reservada' && <>
                          <button onClick={() => { setMesaAtiva(mesa); setLinhasPos([]); setClientePosNome(mesa.nome_reserva || CF); setMesas(p => p.map(m => m.id === mesa.id ? { ...m, estado: 'ocupada', abertura: new Date().toISOString() } : m)); setPosView('catalogo'); }}
                            style={{ flex: 1, padding: '8px 4px', background: 'transparent', border: 'none', color: '#4ade80', cursor: 'pointer', fontSize: 10, fontWeight: 700, borderRight: '1px solid rgba(255,255,255,0.05)' }}>▶ Ocupar</button>
                          <button onClick={() => setShowReservarMesa(mesa)}
                            style={{ flex: 1, padding: '8px 4px', background: 'transparent', border: 'none', color: '#fbbf24', cursor: 'pointer', fontSize: 10, fontWeight: 700, borderRight: '1px solid rgba(255,255,255,0.05)' }}>✏️ Editar</button>
                          <button onClick={() => { setMesas(p => p.map(m => m.id === mesa.id ? { ...m, estado: 'livre', hora_reserva: undefined, nome_reserva: undefined } : m)); success(`Reserva cancelada`); }}
                            style={{ flex: 1, padding: '8px 4px', background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.35)', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}>✕</button>
                        </>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Vista Catálogo */}
      {posView === 'catalogo' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 400px', flex: 1, overflow: 'hidden', minHeight: 0 }}>

          {/* ── PAINEL ESQUERDO — Artigos ──────────────────────────────────── */}
          <div style={{
            display: 'flex', flexDirection: 'column', overflow: 'hidden',
            background: imagemFundoVendas
              ? `url(${imagemFundoVendas}) center/cover no-repeat`
              : 'radial-gradient(ellipse at top left, rgba(99,102,241,0.08) 0%, transparent 50%), #0f172a',
            position: 'relative',
          }}>
          {imagemFundoVendas && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 0 }} />}

            {/* Barra pesquisa + ações */}
            <div style={{ padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', gap: 8, alignItems: 'center', background: 'rgba(255,255,255,0.02)', position: 'relative', zIndex: 1 }}>
              <div style={{ flex: 1, position: 'relative' }}>
                <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 14, opacity: 0.4 }}>🔍</span>
                <input value={pesquisaPos} onChange={e => setPesquisaPos(e.target.value)}
                  placeholder="Pesquisar artigo ou código..."
                  style={{ ...inp, paddingLeft: 36, fontSize: 13, background: 'rgba(255,255,255,0.06)', color: 'white', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10 }} />
              </div>
              <button onClick={() => setShowNovoArtigo(true)}
                style={{ padding: '8px 16px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#059669,#047857)', color: 'white', cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', boxShadow: '0 2px 8px rgba(5,150,105,0.3)' }}>+ Artigo</button>
              <button onClick={async () => {
                // Ler peso e aplicar ao último artigo de venda a peso no carrinho
                const ultimaPeso = [...linhasPos].reverse().find(l => l.artigo.venda_peso);
                if (configBalanca.ativa) {
                  const peso = await lerPesoBalanca();
                  if (ultimaPeso && peso > 0) {
                    const idx = linhasPos.lastIndexOf(ultimaPeso);
                    setLinhasPos(p => p.map((l, i) => i === idx ? { ...l, quantidade: peso } : l));
                    success('Balança', `${peso.toFixed(3)} kg lido`);
                  } else { success('Balança', `Peso: ${peso.toFixed(3)} kg`); }
                } else { error('Balança', 'Nenhuma balança configurada'); }
              }} title={configBalanca.ativa ? 'Ler balança' : 'Balança não configurada'}
                style={{ width: 36, height: 36, borderRadius: 10, border: `1px solid ${configBalanca.ativa ? 'rgba(74,222,128,0.4)' : 'rgba(255,255,255,0.1)'}`, background: configBalanca.ativa ? 'rgba(74,222,128,0.1)' : 'rgba(255,255,255,0.06)', cursor: 'pointer', fontSize: 16, color: configBalanca.ativa ? '#4ade80' : 'rgba(255,255,255,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>⚖️</button>
            </div>

            {/* Categorias */}
            <div style={{ padding: '8px 14px', borderBottom: '1px solid rgba(255,255,255,0.04)', display: 'flex', gap: 5, overflowX: 'auto', background: 'rgba(0,0,0,0.2)', position: 'relative', zIndex: 1 }} className="pos-scroll">
              {categorias.map(cat => (
                <button key={cat} onClick={() => setCategoriaPos(cat)}
                  draggable onDragStart={() => setDragCategoria(cat)}
                  onDrop={e => { e.preventDefault(); if (dragCategoria && dragCategoria !== cat) { setCategorias(p => { const arr=[...p]; const fi=arr.indexOf(dragCategoria); const ti=arr.indexOf(cat); arr.splice(fi,1); arr.splice(ti,0,dragCategoria); return arr; }); } setDragCategoria(null); }}
                  onDragOver={e => e.preventDefault()}
                  className="pos-cat-btn"
                  style={{
                    padding: '6px 16px', borderRadius: 99, border: categoriaPos === cat ? 'none' : '1px solid rgba(255,255,255,0.08)',
                    cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0,
                    background: categoriaPos === cat ? 'linear-gradient(135deg,#6366f1,#8b5cf6)' : 'rgba(255,255,255,0.05)',
                    color: categoriaPos === cat ? 'white' : 'rgba(255,255,255,0.5)',
                    boxShadow: categoriaPos === cat ? '0 3px 10px rgba(99,102,241,0.4)' : 'none',
                    transition: 'all 0.15s',
                  }}>{cat}</button>
              ))}
              {showNovaCategoria ? (
                <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexShrink: 0 }}>
                  <input value={novaCategoria} onChange={e => setNovaCategoria(e.target.value)}
                    style={{ ...inp, width: 110, padding: '4px 8px', fontSize: 12, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.2)', color: 'white', borderRadius: 8 }}
                    placeholder="Nome..." autoFocus
                    onKeyDown={e => { if (e.key === 'Enter' && novaCategoria.trim()) { setCategorias(p => [...p, novaCategoria.trim()]); setNovaCategoria(''); setShowNovaCategoria(false); } }} />
                  <button onClick={() => { if (novaCategoria.trim()) { setCategorias(p => [...p, novaCategoria.trim()]); setNovaCategoria(''); setShowNovaCategoria(false); } }}
                    style={{ padding: '4px 10px', borderRadius: 7, border: 'none', background: '#6366f1', color: 'white', cursor: 'pointer', fontSize: 12 }}>✓</button>
                  <button onClick={() => setShowNovaCategoria(false)}
                    style={{ padding: '4px 8px', borderRadius: 7, border: 'none', background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', fontSize: 12 }}>✕</button>
                </div>
              ) : (
                <button onClick={() => setShowNovaCategoria(true)}
                  style={{ padding: '6px 12px', borderRadius: 99, border: '1px dashed rgba(255,255,255,0.15)', background: 'transparent', color: 'rgba(255,255,255,0.3)', cursor: 'pointer', fontSize: 11, whiteSpace: 'nowrap', flexShrink: 0 }}>+ Cat.</button>
              )}
            </div>

            {/* Grid artigos */}
            <div style={{ flex: 1, overflowY: 'auto', padding: 12, position: 'relative', zIndex: 1 }} className="pos-scroll">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))', gap: 10 }}>
                {artigosFiltrados.map(art => {
                  const tamanhoMap = { pequeno: '96px', medio: '128px', grande: '160px' };
                  const tam = tamanhoMap[art.tamanho_botao || 'medio'];
                  return (
                    <button key={art.id}
                      onClick={() => adicionarArtigo(art)}
                      onContextMenu={e => { e.preventDefault(); if (!editandoOrdemArtigos) setEditandoArtigo(art); }}
                      onPointerDown={e => { if (editandoOrdemArtigos) return; const t = setTimeout(() => setEditandoArtigo(art), 500); const c = () => clearTimeout(t); e.currentTarget.addEventListener('pointerup', c, { once: true }); e.currentTarget.addEventListener('pointerleave', c, { once: true }); }}
                      className="fft-pos-art"
                      draggable={editandoOrdemArtigos}
                      onDragStart={() => setDragArtigo(art.id)}
                      onDrop={e => { if (dragArtigo && dragArtigo !== art.id) { setArtigos(p => { const arr=[...p]; const fi=arr.findIndex(a=>a.id===dragArtigo); const ti=arr.findIndex(a=>a.id===art.id); if (fi<0||ti<0) return p; [arr[fi],arr[ti]]=[arr[ti],arr[fi]]; return arr.map((a,i)=>({...a,ordem:i+1})); }); } setDragArtigo(null); }}
                      onDragOver={e => e.preventDefault()}
                      style={{
                        minWidth: tam, padding: '14px 8px 12px', borderRadius: 16,
                        border: '1px solid rgba(255,255,255,0.07)',
                        background: 'linear-gradient(160deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)',
                        cursor: 'pointer', textAlign: 'center', fontFamily: 'inherit', position: 'relative',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                      }}>
                      {editandoOrdemArtigos && <div style={{ position: 'absolute', top: 6, right: 6, fontSize: 10, color: 'rgba(255,255,255,0.2)' }}>⠿</div>}
                      {art.imagem
                        ? <img src={art.imagem} alt={art.nome} style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 12, marginBottom: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.4)' }} />
                        : <div style={{ fontSize: 32, marginBottom: 8, filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.4))' }}>{art.emoji || '📦'}</div>
                      }
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.92)', marginBottom: 1, lineHeight: 1.3 }}>{art.nome}</div>
                      <div style={{ fontSize: 16, fontWeight: 900, color: '#818cf8', marginTop: 6, letterSpacing: '-0.3px' }}>{fmt(art.preco)}</div>
                      <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.2)', marginTop: 1 }}>IVA {art.taxa_iva}% incl.</div>
                      {art.venda_peso && <div style={{ fontSize: 9, color: '#fbbf24', marginTop: 3, fontWeight: 700 }}>⚖️ kg</div>}
                      {art.stock !== undefined && (
                        <div style={{ position: 'absolute', top: 6, left: 8, fontSize: 9, fontWeight: 700, color: art.stock > 5 ? '#4ade80' : '#f87171' }}>●{art.stock}</div>
                      )}
                    </button>
                  );
                })}
                {artigosFiltrados.length === 0 && (
                  <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: 48, color: 'rgba(255,255,255,0.18)' }}>
                    <div style={{ fontSize: 44, marginBottom: 10 }}>🔍</div>
                    <div style={{ fontSize: 13 }}>Nenhum artigo encontrado</div>
                  </div>
                )}
              </div>
            </div>

            {/* Barra inferior — ordenar + quantidades */}
            <div style={{ padding: '8px 14px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', gap: 8, alignItems: 'center', background: 'rgba(0,0,0,0.3)', flexShrink: 0 }}>
              <button onClick={() => setEditandoOrdemArtigos(p => !p)}
                style={{ padding: '5px 12px', borderRadius: 8, border: `1px solid ${editandoOrdemArtigos ? 'rgba(99,102,241,0.5)' : 'rgba(255,255,255,0.08)'}`, background: editandoOrdemArtigos ? 'rgba(99,102,241,0.2)' : 'transparent', color: editandoOrdemArtigos ? '#a5b4fc' : 'rgba(255,255,255,0.35)', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
                {editandoOrdemArtigos ? '✓ Concluir' : '⠿ Ordenar'}
              </button>
              {!editandoOrdemArtigos && (
                <button onClick={() => setShowQtdSelector(p => !p)}
                  style={{ padding: '5px 12px', borderRadius: 8, border: `1px solid ${showQtdSelector ? 'rgba(251,191,36,0.5)' : 'rgba(255,255,255,0.08)'}`, background: showQtdSelector ? 'rgba(251,191,36,0.15)' : 'transparent', color: showQtdSelector ? '#fbbf24' : 'rgba(255,255,255,0.35)', cursor: 'pointer', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                  🔢 {qtdProxArtigo > 1 ? <span style={{ background: '#fbbf24', color: '#0f172a', borderRadius: 5, padding: '0 5px', fontWeight: 900 }}>×{qtdProxArtigo}</span> : 'Quantidade'}
                </button>
              )}
              {showQtdSelector && !editandoOrdemArtigos && (() => {
                const QS = () => {
                  const [q, setQ] = React.useState(String(qtdProxArtigo));
                  const confirmar = (val: string) => {
                    const qv = parseFloat(val);
                    if (qv > 0) {
                      setQtdProxArtigo(qv);
                      if (qv === 1) setShowQtdSelector(false);
                    }
                  };
                  return (
                    <div style={{ display: 'flex', gap: 5, alignItems: 'center', background: 'rgba(251,191,36,0.1)', padding: '5px 10px', borderRadius: 10, border: '1px solid rgba(251,191,36,0.3)' }}>
                      <span style={{ fontSize: 11, color: '#fbbf24', fontWeight: 700, whiteSpace: 'nowrap' }}>Próx. qtd:</span>
                      <input type="number" min="0.001" step="0.001" value={q}
                        onChange={e => { setQ(e.target.value); const qv = parseFloat(e.target.value); if (qv > 0) setQtdProxArtigo(qv); }}
                        onKeyDown={e => { if (e.key === 'Enter') { confirmar(q); setShowQtdSelector(false); } }}
                        style={{ ...inp, width: 68, padding: '3px 7px', fontSize: 14, fontWeight: 800, textAlign: 'center', background: 'rgba(255,255,255,0.08)', color: 'white', border: '1px solid rgba(251,191,36,0.5)', borderRadius: 8 }} autoFocus />
                      {[1,2,3,5,10].map(n => (
                        <button key={n} onClick={() => { setQ(String(n)); setQtdProxArtigo(n); if (n === 1) setShowQtdSelector(false); }}
                          style={{ padding: '3px 8px', borderRadius: 6, border: `1px solid ${qtdProxArtigo === n ? '#fbbf24' : 'rgba(255,255,255,0.1)'}`, background: qtdProxArtigo === n ? 'rgba(251,191,36,0.3)' : 'rgba(255,255,255,0.05)', color: qtdProxArtigo === n ? '#fbbf24' : 'rgba(255,255,255,0.4)', cursor: 'pointer', fontSize: 11, fontWeight: 800 }}>{n}</button>
                      ))}
                      <button onClick={() => { confirmar(q); setShowQtdSelector(false); }}
                        style={{ padding: '3px 12px', borderRadius: 7, border: 'none', background: '#fbbf24', color: '#0f172a', cursor: 'pointer', fontSize: 11, fontWeight: 900 }}>✓ OK</button>
                    </div>
                  );
                };
                return <QS />;
              })()}
            </div>
          </div>

          {/* ── PAINEL DIREITO — Carrinho ───────────────────────────────────── */}
          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fff', borderLeft: '1px solid rgba(0,0,0,0.12)' }}>

            {/* Header carrinho */}
            <div style={{ padding: '10px 14px', borderBottom: '1px solid #f1f5f9', background: '#fafafa', flexShrink: 0 }}>
              {/* Cliente */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <button onClick={() => setShowSelecionarCliente(true)}
                  style={{ flex: 1, padding: '7px 10px', borderRadius: 10, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: clientePosNome === CF ? '#94a3b8' : '#0f172a', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  👤 {clientePosNome === CF ? 'Consumidor Final' : clientePosNome}
                </button>
                <button onClick={() => setShowCriarClientePos(true)}
                  style={{ padding: '7px 12px', borderRadius: 10, border: '1.5px solid #6366f1', background: '#f0f0ff', cursor: 'pointer', fontSize: 11, fontWeight: 700, color: '#4f46e5', whiteSpace: 'nowrap' }}>+ Novo</button>
              </div>
              {/* Tipo doc + desconto */}
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <select value={tipoDocPos} onChange={e => setTipoDocPos(e.target.value as TipoDoc)}
                  style={{ ...inp, fontSize: 11, padding: '5px 8px', flex: 1, borderRadius: 8 }}>
                  {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
                </select>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, background: '#f8fafc', borderRadius: 8, padding: '4px 8px', border: '1.5px solid #e2e8f0' }}>
                  <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 700 }}>DESC</span>
                  <input type="number" min="0" max="100" value={descontoGlobal}
                    onChange={e => setDescontoGlobal(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                    style={{ width: 40, border: 'none', background: 'transparent', fontSize: 13, fontWeight: 800, textAlign: 'right', color: descontoGlobal > 0 ? '#d97706' : '#374151', outline: 'none' }} />
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>%</span>
                </div>
              </div>
              {/* Mesa ativa */}
              {mesaAtiva && (
                <div style={{ marginTop: 6, padding: '5px 10px', background: '#fffbeb', borderRadius: 8, border: '1px solid #fcd34d', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#92400e' }}>🍽️ {mesaAtiva.nome}</span>
                  <button onClick={() => { setMesaAtiva(null); setLinhasPos([]); }} style={{ fontSize: 10, color: '#94a3b8', background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
                </div>
              )}
            </div>

            {/* Modal criar cliente */}
            {showCriarClientePos && (
              <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
                <div className="fft-anim" style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 440, boxShadow: '0 32px 80px rgba(0,0,0,0.3)', overflow: 'hidden' }}>
                  <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>👤 Novo Cliente</h3>
                    <button onClick={() => setShowCriarClientePos(false)} style={{ background: '#f1f5f9', border: 'none', cursor: 'pointer', color: '#64748b', width: 30, height: 30, borderRadius: 8, fontSize: 14 }}>✕</button>
                  </div>
                  <NovoClienteForm onSave={(c) => { setClientes(p => [...p, c]); setClientePosNome(c.nome); setClientePosNif(c.nif); setShowCriarClientePos(false); success('Cliente criado!', c.nome); }} onCancel={() => setShowCriarClientePos(false)} inp={inp} btn={btn} />
                </div>
              </div>
            )}

            {/* Linhas da venda */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {linhasPos.length === 0 ? (
                <div style={{ padding: 36, textAlign: 'center', color: '#cbd5e1' }}>
                  <div style={{ fontSize: 44, marginBottom: 10, opacity: 0.5 }}>🛒</div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>Selecione artigos</div>
                  <div style={{ fontSize: 11, marginTop: 4, opacity: 0.7 }}>ou pesquise pelo código</div>
                </div>
              ) : linhasPos.map((l, idx) => {
                const totalLinha = l.quantidade * l.preco_unit * (1 - l.desconto / 100);
                return (
                  <div key={idx} className="pos-cart-item" style={{ padding: '10px 14px', borderBottom: '1px solid #f8fafc' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ width: 32, height: 32, borderRadius: 10, background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>{l.artigo.emoji || '📦'}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.artigo.nome}</div>
                        <div style={{ fontSize: 10, color: '#94a3b8' }}>{fmt(l.preco_unit)}{l.desconto > 0 ? ` · -${l.desconto}%` : ''}{l.artigo.venda_peso ? ` · ${l.quantidade}kg` : ''}</div>
                      </div>
                      {/* Qty controls */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                        <button onClick={() => alterarQtd(idx, -1)}
                          style={{ width: 26, height: 26, borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151' }}>−</button>
                        <button onClick={() => setShowQtdArtigo({ idx, qtd: l.quantidade })}
                          style={{ minWidth: 30, height: 26, borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, fontWeight: 900, color: '#4f46e5', padding: '0 4px' }}>
                          {l.artigo.venda_peso ? l.quantidade.toFixed(3) : l.quantidade}
                        </button>
                        <button onClick={() => alterarQtd(idx, 1)}
                          style={{ width: 26, height: 26, borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151' }}>+</button>
                      </div>
                      <div style={{ minWidth: 60, textAlign: 'right', fontWeight: 800, fontSize: 13, color: '#059669' }}>{fmt(totalLinha)}</div>
                      <button onClick={() => setShowDescLinha(showDescLinha === idx ? null : idx)}
                        style={{ width: 22, height: 22, borderRadius: 6, border: `1.5px solid ${l.desconto > 0 ? '#fcd34d' : '#e2e8f0'}`, background: l.desconto > 0 ? '#fffbeb' : 'white', cursor: 'pointer', fontSize: 10, fontWeight: 700, color: l.desconto > 0 ? '#d97706' : '#94a3b8' }}>%</button>
                      <button onClick={() => removerLinha(idx)}
                        style={{ width: 22, height: 22, borderRadius: 6, border: '1.5px solid #fecaca', background: '#fef2f2', color: '#ef4444', cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                    </div>
                    {showDescLinha === idx && (
                      <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: '#fffbeb', borderRadius: 8 }}>
                        <span style={{ fontSize: 11, color: '#92400e', fontWeight: 700 }}>Desconto linha:</span>
                        <input type="number" min="0" max="100" value={l.desconto} onChange={e => alterarDescLinha(idx, parseFloat(e.target.value) || 0)}
                          style={{ ...inp, width: 64, padding: '3px 7px', fontSize: 13 }} autoFocus />
                        <span style={{ fontSize: 12, color: '#94a3b8' }}>%</span>
                        <button onClick={() => setShowDescLinha(null)} style={{ padding: '3px 10px', borderRadius: 6, border: 'none', background: '#0f172a', color: 'white', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>OK</button>
                      </div>
                    )}
                    {showQtdArtigo?.idx === idx && (
                      <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: '#f0f9ff', borderRadius: 8 }}>
                        <span style={{ fontSize: 11, color: '#0284c7', fontWeight: 700 }}>Quantidade:</span>
                        <input type="number" min="0.001" step={l.artigo.venda_peso ? '0.001' : '1'} value={showQtdArtigo.qtd}
                          onChange={e => setShowQtdArtigo({ idx, qtd: parseFloat(e.target.value) || 1 })}
                          style={{ ...inp, width: 80, padding: '3px 7px', fontSize: 15, fontWeight: 800 }} autoFocus />
                        <button onClick={() => { setLinhasPos(p => p.map((ln, i) => i === idx ? { ...ln, quantidade: Math.max(0.001, showQtdArtigo!.qtd) } : ln)); setShowQtdArtigo(null); }}
                          style={{ padding: '3px 10px', borderRadius: 6, border: 'none', background: '#0284c7', color: 'white', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>✓ OK</button>
                        <button onClick={() => setShowQtdArtigo(null)} style={{ padding: '3px 8px', borderRadius: 6, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 11 }}>✕</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* ── TOTAL E PAGAMENTO ──────────────────────────────────────────── */}
            <div style={{ borderTop: '2px solid #f1f5f9', background: 'white', flexShrink: 0 }}>
              {descontoGlobal > 0 && (
                <div style={{ padding: '5px 14px', display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#d97706', background: '#fffbeb', borderBottom: '1px solid #fef3c7' }}>
                  <span>Desconto {descontoGlobal}% aplicado</span>
                  <span>-{fmt(linhasPos.reduce((a, l) => a + l.quantidade * l.preco_unit * (1 - l.desconto / 100), 0) * descontoGlobal / 100)}</span>
                </div>
              )}

              {!showPagamento ? (
                <div style={{ padding: '12px 14px' }}>
                  {/* Leitor código de barras — sempre activo */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#f0f4ff', borderRadius: 10, border: '2px solid #6366f1', padding: '6px 10px', marginBottom: 10 }}>
                    <span style={{ fontSize: 16 }}>📷</span>
                    <input
                      ref={barcodeRef}
                      value={barcodeInput}
                      onChange={e => {
                        const val = e.target.value;
                        setBarcodeInput(val);
                        if (barcodeTimerRef.current) clearTimeout(barcodeTimerRef.current);
                        if (val.trim().length >= 4) {
                          barcodeTimerRef.current = setTimeout(() => lookupBarcode(val), 600);
                        }
                      }}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (barcodeTimerRef.current) clearTimeout(barcodeTimerRef.current);
                          lookupBarcode(barcodeInput);
                        }
                      }}
                      onBlur={() => { setTimeout(() => { barcodeRef.current?.focus(); }, 100); }}
                      placeholder="Código de barras — pronto para scan..."
                      title="Aponte o leitor aqui. O foco está sempre activo."
                      autoFocus
                      style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', color: '#1e293b', fontSize: 12, fontWeight: 600, fontFamily: 'inherit' }}
                    />
                    {barcodeInput && (
                      <button onClick={() => { if (barcodeTimerRef.current) clearTimeout(barcodeTimerRef.current); lookupBarcode(barcodeInput); }} style={{ width: 22, height: 22, borderRadius: 6, border: 'none', background: '#6366f1', color: 'white', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↵</button>
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 12 }}>
                    <div>
                      <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, marginBottom: 2 }}>{linhasPos.reduce((a, l) => a + l.quantidade, 0)} itens · {linhasPos.length} linha{linhasPos.length !== 1 ? 's' : ''}</div>
                      <div style={{ fontWeight: 900, fontSize: 28, color: '#0f172a', letterSpacing: '-1px', lineHeight: 1 }}>{fmt(totalLinhasPos())}</div>
                    </div>
                    <button onClick={limparVenda} style={{ padding: '7px 12px', borderRadius: 10, border: '1.5px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🗑️ Limpar</button>
                  </div>
                  <button onClick={() => { if (linhasPos.length === 0) return; setShowPagamento(true); setMeiosPagSel([]); }}
                    disabled={linhasPos.length === 0}
                    style={{ width: '100%', padding: '15px', borderRadius: 14, border: 'none', cursor: linhasPos.length === 0 ? 'not-allowed' : 'pointer', fontSize: 15, fontWeight: 800, color: 'white', background: linhasPos.length === 0 ? '#e2e8f0' : 'linear-gradient(135deg,#6366f1,#8b5cf6)', boxShadow: linhasPos.length > 0 ? '0 4px 16px rgba(99,102,241,0.4)' : 'none', transition: 'all 0.15s', letterSpacing: '0.2px' }}>
                    💳 Pagar {linhasPos.length > 0 ? fmt(totalLinhasPos()) : ''}
                  </button>
                </div>
              ) : (
                <div style={{ padding: '12px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>Total a pagar</span>
                    <span style={{ fontSize: 20, fontWeight: 900, color: '#059669' }}>{fmt(totalLinhasPos())}</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 10 }}>
                    {MEIOS_PAGAMENTO.map(m => {
                      const sel = meiosPagSel.some(p => p.meio === m.id);
                      return (
                        <button key={m.id} onClick={() => adicionarMeioPag(m.id)}
                          style={{ padding: '8px 4px', borderRadius: 12, border: `2px solid ${sel ? m.cor : '#e2e8f0'}`, background: sel ? `${m.cor}18` : '#f8fafc', cursor: 'pointer', textAlign: 'center', fontFamily: 'inherit', transition: 'all 0.12s', boxShadow: sel ? `0 2px 8px ${m.cor}30` : 'none' }}>
                          <div style={{ fontSize: 20 }}>{m.icon}</div>
                          <div style={{ fontSize: 9, fontWeight: 700, color: sel ? m.cor : '#94a3b8', marginTop: 2 }}>{m.label}</div>
                        </button>
                      );
                    })}
                  </div>
                  {meiosPagSel.some(m => m.meio === 'dinheiro') && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, padding: '8px 10px', background: '#f0fdf4', borderRadius: 10, border: '1px solid #bbf7d0' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: '#059669' }}>💵 Entregue:</span>
                      <input type="number" min="0" step="0.01" value={valorEntregue} onChange={e => setValorEntregue(e.target.value)}
                        style={{ ...inp, flex: 1, padding: '5px 9px', fontSize: 15, fontWeight: 800, textAlign: 'right' }} autoFocus />
                      {troco() > 0 && <span style={{ fontWeight: 800, color: '#059669', fontSize: 13, whiteSpace: 'nowrap' }}>Troco: {fmt(troco())}</span>}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => setShowPagamento(false)}
                      style={{ flex: 1, padding: '11px', borderRadius: 12, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 13, fontWeight: 700, color: '#64748b' }}>← Voltar</button>
                    <button onClick={emitirVendaPos} disabled={savingPos || totalPago() < totalLinhasPos() - 0.01}
                      style={{ flex: 2, padding: '11px', borderRadius: 12, border: 'none', cursor: totalPago() >= totalLinhasPos() - 0.01 ? 'pointer' : 'not-allowed', fontSize: 14, fontWeight: 800, color: 'white', background: totalPago() >= totalLinhasPos() - 0.01 ? 'linear-gradient(135deg,#059669,#047857)' : '#94a3b8', boxShadow: totalPago() >= totalLinhasPos() - 0.01 ? '0 4px 12px rgba(5,150,105,0.35)' : 'none', transition: 'all 0.15s' }}>
                      {savingPos ? '⏳ A processar...' : `✓ Cobrar ${fmt(totalLinhasPos())}`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
  } // end if vista === 'pos'

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: DASHBOARD
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'dashboard') {
    // Helper seguro para somar total_com_iva (garante número mesmo que venha como string da API)
    const somarTotal = (arr: DocFiscal[]) => arr.reduce((a, d) => a + (parseFloat(String(d.total_com_iva)) || 0), 0);

    const docsValidos = docs.filter(d => d.estado === 'N');
    const docsAnulados = docs.filter(d => d.estado === 'A');
    const volumeTotal = somarTotal(docsValidos);
    const nDocs = docsValidos.length;
    const ticketMedio = nDocs > 0 ? volumeTotal / nDocs : 0;

    // Enriquecer docs com funcionário do mapa local (caso o backend não guarde o campo)
    // Docs sem funcionário são atribuídos ao admin se houver apenas um
    const adminFunc = funcionarios.find(f => f.perfil === 'admin');
    const docsComFunc = docsValidos.map(d => {
      const funcLocal = mapaDocFuncionario[String(d.id)] || mapaDocFuncionario[d.numero];
      const func = d.funcionario || funcLocal || (adminFunc ? adminFunc.nome : '');
      return { ...d, funcionario: func };
    });

    // Vendas por funcionário — inclui todos os funcionários registados + qualquer nome que apareça nos docs
    const nomesEmDocs = [...new Set(docsComFunc.map(d => d.funcionario).filter(Boolean))] as string[];
    const nomesFunc = funcionarios.map(f => f.nome);
    const todosNomes = [...new Set([...nomesFunc, ...nomesEmDocs])];
    const vendasPorFunc = todosNomes.map(nome => {
      const docsFunc = docsComFunc.filter(d => (d.funcionario || '').trim().toLowerCase() === nome.trim().toLowerCase());
      return { nome, total: somarTotal(docsFunc), count: docsFunc.length };
    }).sort((a, b) => b.total - a.total);

    // Também incluir vendas sem funcionário identificado
    const docsSeFunc = docsComFunc.filter(d => !d.funcionario);
    const vendasSemFunc = docsSeFunc.length > 0 ? [{ nome: '(sem operador)', total: somarTotal(docsSeFunc), count: docsSeFunc.length }] : [];

    const maxVol = Math.max(...vendasPorFunc.map(v => v.total), ...vendasSemFunc.map(v => v.total), 1);

    const vendasDia = docsValidos.reduce((acc, doc) => {
      const data = doc.data_emissao?.split('T')[0] || '';
      if (data >= dashDateFrom && data <= dashDateTo) {
        acc[data] = (acc[data] || 0) + (parseFloat(String(doc.total_com_iva)) || 0);
      }
      return acc;
    }, {} as Record<string, number>);

    const labels = Object.keys(vendasDia).sort();
    const maxDia = Math.max(...Object.values(vendasDia).filter(v => !isNaN(v)), 1);

    return (
      <div style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
        {/* Header */}
        <div className="fft-card" style={{ padding: '18px 24px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
            <div>
              <div style={{ fontWeight: 900, fontSize: 22, color: '#0f172a', letterSpacing: '-0.5px' }}>📊 Dashboard</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Faturação Fiscal · {empresa.nomeEmpresa || 'A sua empresa'}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input type="date" value={dashDateFrom} onChange={e => setDashDateFrom(e.target.value)} style={{ ...inp, width: 140, padding: '6px 10px', fontSize: 12 }} />
            <span style={{ fontSize: 11, color: '#94a3b8' }}>→</span>
            <input type="date" value={dashDateTo} onChange={e => setDashDateTo(e.target.value)} style={{ ...inp, width: 140, padding: '6px 10px', fontSize: 12 }} />
            <div style={{ width: 1, height: 28, background: '#e2e8f0' }} />
            <button onClick={() => setVista('lista')} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', color: '#374151', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>🧾 Documentos</button>
            <button onClick={() => setVista('stocks')} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', color: '#059669', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>📦 Stocks</button>
            <button onClick={() => setVista('configuracoes')} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', color: '#374151', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>⚙️ Configurações</button>
            <button onClick={() => { setFuncionarioAtivo(null); setPinInput(''); setVista('pos'); setPosView('mesas'); }} className="fft-btn" style={{ ...btn('#7c3aed'), padding: '8px 18px' }}>🖥️ Abrir POS</button>
          </div>
        </div>

        {/* KPIs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 20 }}>
          {[
            { label: 'Volume Total',  value: fmt(volumeTotal),  icon: '💶', color: '#059669', bg: '#f0fdf4' },
            { label: 'Nº Documentos', value: nDocs.toString(),  icon: '🧾', color: '#4f46e5', bg: '#f0f0ff' },
            { label: 'Ticket Médio',  value: fmt(ticketMedio),  icon: '📈', color: '#d97706', bg: '#fffbeb' },
            { label: 'Anulados',      value: docsAnulados.length.toString(), icon: '🚫', color: '#dc2626', bg: '#fef2f2' },
          ].map(k => (
            <div key={k.label} className="fft-card" style={{ padding: '20px 22px', background: k.bg, border: `1px solid ${k.color}20` }}>
              <div style={{ fontSize: 28, marginBottom: 10 }}>{k.icon}</div>
              <div style={{ fontWeight: 900, fontSize: 24, color: k.color, letterSpacing: '-0.5px' }}>{k.value}</div>
              <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600, marginTop: 4 }}>{k.label}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
          {/* Gráfico vendas por dia */}
          <div className="fft-card" style={{ padding: '20px 24px' }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 20 }}>📈 Volume de Vendas por Dia</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 140, overflowX: 'auto' }}>
              {labels.length === 0 ? (
                <div style={{ color: '#94a3b8', fontSize: 13, margin: 'auto' }}>Sem dados no período selecionado</div>
              ) : labels.map(d => (
                <div key={d} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flex: '0 0 auto', minWidth: 36 }}>
                  <div style={{ fontSize: 9, color: '#94a3b8', fontWeight: 700 }}>{fmt(vendasDia[d]).replace('€', '')}</div>
                  <div style={{ width: 28, background: 'linear-gradient(to top, #6366f1, #818cf8)', borderRadius: '6px 6px 0 0', height: Math.max(4, ((vendasDia[d] || 0) / maxDia) * 120), transition: 'height 0.3s' }} />
                  <div style={{ fontSize: 8, color: '#94a3b8', textAlign: 'center' }}>{d.split('-').slice(1).join('/')}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Vendas por funcionário */}
          <div className="fft-card" style={{ padding: '20px 24px' }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 20 }}>👥 Vendas por Funcionário</div>
            {vendasPorFunc.length === 0 && vendasSemFunc.length === 0 ? (
              <div style={{ color: '#94a3b8', fontSize: 13 }}>Sem dados disponíveis</div>
            ) : [...vendasPorFunc, ...vendasSemFunc].map(v => (
              <div key={v.nome} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: v.nome === '(sem operador)' ? '#94a3b8' : '#374151', fontStyle: v.nome === '(sem operador)' ? 'italic' : 'normal' }}>{v.nome}</span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: v.count > 0 ? '#4f46e5' : '#94a3b8' }}>{fmt(v.total)} <span style={{ fontSize: 11, color: '#94a3b8' }}>({v.count} doc.)</span></span>
                </div>
                <div style={{ height: 8, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${maxVol > 0 ? (v.total / maxVol) * 100 : 0}%`, background: v.nome === '(sem operador)' ? 'linear-gradient(to right, #94a3b8, #cbd5e1)' : 'linear-gradient(to right, #6366f1, #818cf8)', borderRadius: 99, transition: 'width 0.5s' }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top artigos vendidos */}
        <div className="fft-card" style={{ padding: '20px 24px' }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 20 }}>🏆 Top Artigos Vendidos</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            {artigosVendidos().slice(0, 12).map((a, i) => (
              <div key={a.nome} style={{ padding: '12px 14px', borderRadius: 10, background: i < 3 ? '#f0f0ff' : '#f8fafc', border: `1px solid ${i < 3 ? '#c7d2fe' : '#e2e8f0'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 18 }}>{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '📦'}</span>
                  <span style={{ fontWeight: 800, fontSize: 14, color: '#4f46e5' }}>{fmt(a.total)}</span>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', marginTop: 6 }}>{a.nome}</div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{a.qtd} unid. vendidas</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: STOCKS
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'stocks') return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
      <div className="fft-card" style={{ padding: '18px 24px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => setVista('configuracoes')} style={{ padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b', fontWeight: 700 }}>← Voltar</button>
        <div>
          <div style={{ fontWeight: 900, fontSize: 20, color: '#0f172a' }}>📦 Gestão de Stocks</div>
          <div style={{ fontSize: 12, color: '#94a3b8' }}>Controlo de inventário e movimentos de stock</div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}>
          <button onClick={() => {
            const criticos = stocks.filter(s => s.quantidade <= s.quantidade_minima);
            if (criticos.length === 0) success('Stocks OK', 'Todos os artigos acima do mínimo');
            else error('Stocks críticos', `${criticos.length} artigos abaixo do mínimo`);
          }} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
            ⚠️ {stocks.filter(s => s.quantidade <= s.quantidade_minima).length} Críticos
          </button>
        </div>
      </div>

      {/* KPIs stocks */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 20 }}>
        {[
          { label: 'Total Artigos', value: stocks.length, icon: '📦', color: '#4f46e5', bg: '#f0f0ff' },
          { label: 'Stock Crítico', value: stocks.filter(s => s.quantidade <= s.quantidade_minima).length, icon: '⚠️', color: '#dc2626', bg: '#fef2f2' },
          { label: 'Valor em Stock', value: fmt(stocks.reduce((a, s) => a + s.quantidade * (s.custo_unitario || 0), 0)), icon: '💶', color: '#059669', bg: '#f0fdf4' },
        ].map(k => (
          <div key={k.label} className="fft-card" style={{ padding: '18px 22px', background: k.bg, border: `1px solid ${k.color}20` }}>
            <div style={{ fontSize: 26, marginBottom: 8 }}>{k.icon}</div>
            <div style={{ fontWeight: 900, fontSize: 22, color: k.color }}>{k.value}</div>
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600, marginTop: 3 }}>{k.label}</div>
          </div>
        ))}
      </div>

      <div className="fft-card" style={{ overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #f1f5f9' }}>
              {['Artigo', 'Stock Atual', 'Stock Mínimo', 'Estado', 'Custo Unit.', 'Valor Total', 'Movimentos'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 10, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stocks.map(s => {
              const critico = s.quantidade <= s.quantidade_minima;
              const art = artigos.find(a => a.id === s.artigo_id);
              return (
                <tr key={s.artigo_id} className="fft-row" style={{ borderBottom: '1px solid #f8fafc' }}>
                  <td style={{ padding: '12px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 20 }}>{art?.emoji || '📦'}</span>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a' }}>{s.artigo_nome}</div>
                        <div style={{ fontSize: 11, color: '#94a3b8' }}>{art?.codigo}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '12px 16px', fontWeight: 800, fontSize: 16, color: critico ? '#dc2626' : '#059669' }}>{s.quantidade}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13, color: '#64748b' }}>{s.quantidade_minima}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span className="fft-tag" style={{ background: critico ? '#fef2f2' : '#f0fdf4', color: critico ? '#dc2626' : '#059669' }}>
                      {critico ? '⚠️ Crítico' : '✅ OK'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: 13, color: '#374151' }}>{s.custo_unitario ? fmt(s.custo_unitario) : '—'}</td>
                  <td style={{ padding: '12px 16px', fontWeight: 700, fontSize: 13, color: '#4f46e5' }}>{s.custo_unitario ? fmt(s.quantidade * s.custo_unitario) : '—'}</td>
                  <td style={{ padding: '12px 16px' }}>
                    {showMovStock === s.artigo_id ? (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <select value={tipoMovStock} onChange={e => setTipoMovStock(e.target.value as any)} style={{ ...inp, width: 90, padding: '4px 6px', fontSize: 11 }}>
                          <option value="entrada">Entrada</option>
                          <option value="saida">Saída</option>
                        </select>
                        <input type="number" min="1" value={qtdMovStock} onChange={e => setQtdMovStock(e.target.value)}
                          style={{ ...inp, width: 60, padding: '4px 7px', fontSize: 12 }} placeholder="Qtd" />
                        <button onClick={() => {
                          const qtd = parseInt(qtdMovStock) || 0;
                          if (qtd <= 0) return;
                          setStocks(p => p.map(st => st.artigo_id === s.artigo_id ? { ...st, quantidade: tipoMovStock === 'entrada' ? st.quantidade + qtd : Math.max(0, st.quantidade - qtd) } : st));
                          success(`Stock ${tipoMovStock === 'entrada' ? 'entrada' : 'saída'}!`, `${qtd} unid. de ${s.artigo_nome}`);
                          setShowMovStock(null); setQtdMovStock('');
                        }} style={{ padding: '4px 10px', borderRadius: 6, border: 'none', background: '#4f46e5', color: 'white', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>✓</button>
                        <button onClick={() => setShowMovStock(null)} style={{ padding: '4px 8px', borderRadius: 6, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 11 }}>✕</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button onClick={() => { setShowMovStock(s.artigo_id); setTipoMovStock('entrada'); setQtdMovStock(''); }} className="fft-btn" style={{ ...btn('#f0fdf4', '#059669'), padding: '5px 10px', fontSize: 11, border: '1.5px solid #bbf7d0' }}>⬆ Entrada</button>
                        <button onClick={() => { setShowMovStock(s.artigo_id); setTipoMovStock('saida'); setQtdMovStock(''); }} className="fft-btn" style={{ ...btn('#fef2f2', '#dc2626'), padding: '5px 10px', fontSize: 11, border: '1.5px solid #fecaca' }}>⬇ Saída</button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: FUNCIONÁRIOS
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'funcionarios') return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
      <div className="fft-card" style={{ padding: '18px 24px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => setVista('configuracoes')} style={{ padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b', fontWeight: 700 }}>← Voltar</button>
        <div style={{ fontWeight: 900, fontSize: 20, color: '#0f172a' }}>👥 Gestão de Funcionários</div>
        <button onClick={() => setEditFuncionario({ pin: '', perfil: 'operador', ativo: true })} className="fft-btn" style={{ ...btn('#4f46e5'), marginLeft: 'auto' }}>+ Novo Funcionário</button>
      </div>

      {editFuncionario && (
        <div className="fft-card" style={{ padding: 24, marginBottom: 16, background: '#f8fafc' }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 18 }}>{editFuncionario.id ? '✏️ Editar' : '➕ Novo'} Funcionário</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginBottom: 14 }}>
            {[
              { l: 'Nome *', k: 'nome', p: 'Nome completo' },
              { l: 'PIN *', k: 'pin', p: '0000', t: 'password' },
            ].map(f => (
              <div key={f.k}>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>{f.l}</label>
                <input type={f.t || 'text'} value={(editFuncionario as any)[f.k] || ''} onChange={e => setEditFuncionario(p => ({ ...p!, [f.k]: e.target.value }))} placeholder={f.p} style={inp} className="fft-inp" />
              </div>
            ))}
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Perfil</label>
              <select value={editFuncionario.perfil} onChange={e => setEditFuncionario(p => ({ ...p!, perfil: e.target.value as any }))} style={inp} className="fft-inp">
                <option value="operador">Operador</option>
                <option value="supervisor">Supervisor</option>
                <option value="admin">Administrador</option>
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 4 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                <input type="checkbox" checked={!!editFuncionario.ativo} onChange={e => setEditFuncionario(p => ({ ...p!, ativo: e.target.checked }))} />
                Ativo
              </label>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => {
              if (!editFuncionario.nome || !editFuncionario.pin) { error('Obrigatório', 'Nome e PIN são obrigatórios'); return; }
              if (editFuncionario.id) {
                setFuncionarios(p => p.map(f => f.id === editFuncionario.id ? { ...f, ...editFuncionario } as Funcionario : f));
                success('Funcionário atualizado!');
              } else {
                setFuncionarios(p => [...p, { ...editFuncionario, id: Date.now().toString() } as Funcionario]);
                success('Funcionário criado!');
              }
              setEditFuncionario(null);
            }} className="fft-btn" style={btn('#4f46e5')}>✓ Guardar</button>
            <button onClick={() => setEditFuncionario(null)} style={{ ...btn('#f8fafc', '#64748b') }}>Cancelar</button>
          </div>
        </div>
      )}

      <div className="fft-card" style={{ overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #f1f5f9' }}>
              {['Nome', 'Perfil', 'Estado', 'Turno', ''].map(h => (
                <th key={h} style={{ padding: '12px 18px', textAlign: 'left', fontSize: 10, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {funcionarios.map(f => (
              <tr key={f.id} className="fft-row" style={{ borderBottom: '1px solid #f8fafc' }}>
                <td style={{ padding: '14px 18px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 38, height: 38, borderRadius: 12, background: '#f0f0ff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>
                      {f.perfil === 'admin' ? '👑' : f.perfil === 'supervisor' ? '⭐' : '👤'}
                    </div>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a' }}>{f.nome}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>PIN: {f.pin.replace(/./g, '•')}</div>
                    </div>
                  </div>
                </td>
                <td style={{ padding: '14px 18px' }}>
                  <span className="fft-tag" style={{ background: f.perfil === 'admin' ? '#fef3c7' : f.perfil === 'supervisor' ? '#f0f0ff' : '#f0fdf4', color: f.perfil === 'admin' ? '#b45309' : f.perfil === 'supervisor' ? '#4f46e5' : '#059669' }}>
                    {f.perfil === 'admin' ? '👑 Admin' : f.perfil === 'supervisor' ? '⭐ Supervisor' : '👤 Operador'}
                  </span>
                </td>
                <td style={{ padding: '14px 18px' }}>
                  <span className="fft-tag" style={{ background: f.ativo ? '#f0fdf4' : '#f1f5f9', color: f.ativo ? '#059669' : '#94a3b8' }}>
                    {f.ativo ? '✅ Ativo' : '⏸ Inativo'}
                  </span>
                </td>
                <td style={{ padding: '14px 18px', fontSize: 13, color: '#64748b' }}>{f.turno_inicio || '—'}</td>
                <td style={{ padding: '14px 18px' }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => setEditFuncionario(f)} className="fft-btn" style={{ padding: '6px 12px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#4f46e5' }}>✏️ Editar</button>
                    <button onClick={() => { setFuncionarios(p => p.filter(fn => fn.id !== f.id)); success('Removido'); }} className="fft-btn" style={{ padding: '6px 10px', borderRadius: 8, border: '1.5px solid #fecaca', background: '#fef2f2', cursor: 'pointer', fontSize: 12, color: '#dc2626', fontWeight: 700 }}>🗑️</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: FECHO DE CAIXA
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'fecho-caixa') return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
      {showAberturaCaixa && <ModalAberturaCaixa />}
      {showFechoModal && <ModalOpcoesFecho />}

      <div className="fft-card" style={{ padding: '18px 24px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button onClick={() => setVista('configuracoes')} style={{ padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b', fontWeight: 700 }}>← Voltar</button>
        <div>
          <div style={{ fontWeight: 900, fontSize: 20, color: '#0f172a' }}>🏦 Fecho de Caixa</div>
          <div style={{ fontSize: 12, color: '#94a3b8' }}>{caixaAberta ? `Caixa aberta · ${funcionarioAtivo?.nome || 'N/D'}` : 'Caixa fechada'}</div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}>
          <button onClick={() => { setFechoAcao('imprimir'); setShowFechoModal(true); }} className="fft-btn" style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', color: '#374151', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>🖨️ Imprimir</button>
          {!caixaAberta ? (
            <button onClick={() => setShowAberturaCaixa(true)} className="fft-btn" style={btn('#059669')}>💰 Abrir Caixa</button>
          ) : (
            <button onClick={() => { setFechoAcao('fechar'); setShowFechoModal(true); }} className="fft-btn" style={btn('#dc2626')}>🔒 Fechar Caixa</button>
          )}
        </div>
      </div>

      {/* Resumo header */}
      <div style={{ background: 'linear-gradient(135deg, #1e3a5f, #1e40af)', borderRadius: 16, padding: '24px 28px', marginBottom: 20, color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 13, opacity: 0.7, marginBottom: 6, fontWeight: 600 }}>Saldo em Caixa</div>
          <div style={{ fontSize: 42, fontWeight: 900, letterSpacing: '-1px' }}>{fmt(saldoCaixa())}</div>
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>Funcionário: {funcionarioAtivo?.nome || '—'}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 8, fontWeight: 600 }}>Fundo de Caixa</div>
          <input type="number" min="0" step="0.01" value={fundoCaixa}
            onChange={e => setFundoCaixa(parseFloat(e.target.value) || 0)}
            style={{ ...inp, width: 130, textAlign: 'right', fontWeight: 800, fontSize: 18, background: 'rgba(255,255,255,0.15)', border: '1.5px solid rgba(255,255,255,0.3)', color: 'white' }} />
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14, marginBottom: 20 }}>
        {[
          { label: 'Total Vendas', value: fmt(totalVendasSessao()), icon: '🧾', color: '#059669', bg: '#f0fdf4' },
          { label: 'Entradas Manuais', value: fmt(totalEntradasSessao()), icon: '⬆️', color: '#4f46e5', bg: '#f0f0ff' },
          { label: 'Saídas', value: fmt(totalSaidasSessao()), icon: '⬇️', color: '#dc2626', bg: '#fef2f2' },
          { label: 'Nº Vendas', value: movimentosCaixa.filter(m => m.tipo === 'venda').length.toString(), icon: '📊', color: '#d97706', bg: '#fffbeb' },
        ].map(k => (
          <div key={k.label} className="fft-card" style={{ padding: '18px 20px', background: k.bg }}>
            <div style={{ fontSize: 24, marginBottom: 8 }}>{k.icon}</div>
            <div style={{ fontWeight: 900, fontSize: 20, color: k.color }}>{k.value}</div>
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 600, marginTop: 3 }}>{k.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 20 }}>
        {/* Movimentos */}
        <div className="fft-card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', background: '#f8fafc', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>📋 Movimentos</span>
            <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>{movimentosCaixa.length} mov.</span>
          </div>
          <div style={{ maxHeight: 340, overflowY: 'auto' }}>
            {movimentosCaixa.length === 0 ? (
              <div style={{ padding: 30, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>Nenhum movimento registado</div>
            ) : movimentosCaixa.map((m, i) => (
              <div key={i} style={{ padding: '10px 16px', borderBottom: '1px solid #f8fafc', display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 16 }}>{m.tipo === 'venda' ? '🧾' : m.tipo === 'entrada' ? '⬆️' : '⬇️'}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a' }}>{m.descricao}</div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>{m.hora} {m.funcionario ? `· ${m.funcionario}` : ''}</div>
                </div>
                <span style={{ fontWeight: 800, fontSize: 13, color: m.tipo === 'saida' ? '#dc2626' : '#059669' }}>
                  {m.tipo === 'saida' ? '-' : '+'}{fmt(m.valor)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Por meio de pagamento */}
        <div className="fft-card" style={{ padding: '18px 20px' }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 16 }}>💳 Por Meio de Pagamento</div>
          {Object.entries(vendasPorMeioPag()).length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: 13 }}>Sem vendas registadas</div>
          ) : Object.entries(vendasPorMeioPag()).map(([meio, total]) => {
            const mp = MEIOS_PAGAMENTO.find(m => m.id === meio);
            return (
              <div key={meio} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <span style={{ fontSize: 20 }}>{mp?.icon || '💰'}</span>
                <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: '#374151' }}>{mp?.label || meio}</span>
                <span style={{ fontWeight: 800, fontSize: 14, color: '#4f46e5' }}>{fmt(total)}</span>
              </div>
            );
          })}
        </div>

        {/* Entradas/saídas manuais */}
        <div className="fft-card" style={{ padding: '18px 20px' }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 16 }}>➕ Movimento Manual</div>
          <MovimentoManual onAdd={(m) => setMovimentosCaixa(p => [...p, { ...m, hora: new Date().toLocaleTimeString('pt-PT'), funcionario: funcionarioAtivo?.nome }])} fmt={fmt} inp={inp} btn={btn} />
        </div>
      </div>

      {/* Artigos vendidos */}
      <div className="fft-card" style={{ padding: '18px 24px', marginTop: 20 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a', marginBottom: 16 }}>🏆 Artigos Vendidos na Sessão</div>
        {artigosVendidos().length === 0 ? (
          <div style={{ color: '#94a3b8', fontSize: 13 }}>Nenhum artigo vendido nesta sessão</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #f1f5f9' }}>
                {['Artigo', 'Qtd. Vendida', 'Total'].map(h => <th key={h} style={{ padding: '10px 14px', textAlign: 'left', fontSize: 10, fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {artigosVendidos().slice(0, 10).map((a, i) => (
                <tr key={a.nome} className="fft-row" style={{ borderBottom: '1px solid #f8fafc' }}>
                  <td style={{ padding: '10px 14px', fontSize: 13, fontWeight: 700, color: '#374151' }}>{a.nome}</td>
                  <td style={{ padding: '10px 14px', fontSize: 13, color: '#64748b' }}>{a.qtd}</td>
                  <td style={{ padding: '10px 14px', fontWeight: 800, fontSize: 14, color: '#059669' }}>{fmt(a.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // VISTA: EDITOR DE MODELO DE IMPRESSÃO
  // ═══════════════════════════════════════════════════════════════════════════

  if (vista === 'editor-impressao') return (
    <div style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
      <div className="fft-card" style={{ padding: '16px 22px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => setVista('configuracoes')} style={{ padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 12, color: '#64748b', fontWeight: 700 }}>← Voltar</button>
        <div>
          <div style={{ fontWeight: 900, fontSize: 17, color: '#0f172a' }}>🖨️ Editor de Modelo de Impressão</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>Configure o layout dos documentos impressos</div>
        </div>
        <button onClick={() => success('Modelo guardado!')} className="fft-btn" style={{ ...btn('#4f46e5'), marginLeft: 'auto' }}>💾 Guardar Modelo</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '380px 1fr', gap: 20, alignItems: 'start' }}>
        {/* Configurações */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* Tipo de papel */}
          <div className="fft-card" style={{ padding: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 14 }}>📄 Tipo de Documento</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {[{ k: 'talao', l: '🧾 Talão', d: '58/80mm' }, { k: 'a4', l: '📄 A4', d: 'Folha A4' }].map(t => (
                <button key={t.k} onClick={() => setModelo(p => ({ ...p, tipo_papel: t.k as any }))} style={{ flex: 1, padding: '12px 8px', borderRadius: 10, border: `2px solid ${modelo.tipo_papel === t.k ? '#6366f1' : '#e2e8f0'}`, background: modelo.tipo_papel === t.k ? '#f0f0ff' : 'white', cursor: 'pointer', fontFamily: 'inherit' }}>
                  <div style={{ fontSize: 18, marginBottom: 4 }}>{t.l.split(' ')[0]}</div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: modelo.tipo_papel === t.k ? '#4f46e5' : '#374151' }}>{t.l.split(' ').slice(1).join(' ')}</div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>{t.d}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Dimensões talão */}
          {modelo.tipo_papel === 'talao' && (
            <div className="fft-card" style={{ padding: 18 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 14 }}>📐 Dimensões</div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 6, textTransform: 'uppercase' }}>Largura do papel</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[58, 80].map(w => (
                    <button key={w} onClick={() => setModelo(p => ({ ...p, largura: w }))} style={{ flex: 1, padding: '10px', borderRadius: 8, border: `2px solid ${modelo.largura === w ? '#6366f1' : '#e2e8f0'}`, background: modelo.largura === w ? '#f0f0ff' : 'white', cursor: 'pointer', fontSize: 13, fontWeight: 800, color: modelo.largura === w ? '#4f46e5' : '#374151' }}>{w}mm</button>
                  ))}
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 6, textTransform: 'uppercase' }}>Tamanho da fonte: {modelo.tamanho_fonte}px</label>
                <input type="range" min="8" max="16" value={modelo.tamanho_fonte} onChange={e => setModelo(p => ({ ...p, tamanho_fonte: parseInt(e.target.value) }))} style={{ width: '100%', accentColor: '#6366f1' }} />
              </div>
            </div>
          )}

          {/* Opções */}
          <div className="fft-card" style={{ padding: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 14 }}>⚙️ Opções de Exibição</div>
            {[
              { k: 'mostrar_logo', l: '🖼️ Mostrar logótipo/nome' },
              { k: 'mostrar_atcud', l: '🔢 Mostrar ATCUD' },
              { k: 'mostrar_qrcode', l: '📱 Mostrar QR Code AT' },
              { k: 'mostrar_nif_empresa', l: '🏢 NIF da empresa' },
              { k: 'mostrar_morada_empresa', l: '📍 Morada da empresa' },
              { k: 'mostrar_linha_separadora', l: '─── Linhas separadoras' },
              { k: 'mostrar_totais_iva', l: '💰 Totais por taxa IVA' },
              { k: 'mostrar_codigo_barras', l: '▌▌▌ Código de barras' },
            ].map(o => (
              <label key={o.k} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 11, cursor: 'pointer' }}>
                <input type="checkbox" checked={(modelo as any)[o.k]} onChange={e => setModelo(p => ({ ...p, [o.k]: e.target.checked }))} style={{ accentColor: '#6366f1', width: 15, height: 15 }} />
                <span style={{ fontSize: 13, color: '#374151', fontWeight: 600 }}>{o.l}</span>
              </label>
            ))}
          </div>

          {/* Tipo de linha */}
          {modelo.mostrar_linha_separadora && (
            <div className="fft-card" style={{ padding: 18 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 12 }}>Estilo da linha separadora</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['solida', 'tracejada', 'asteriscos'] as const).map(t => (
                  <button key={t} onClick={() => setModelo(p => ({ ...p, tipo_linha: t }))} style={{ flex: 1, padding: '10px 6px', borderRadius: 8, border: `2px solid ${modelo.tipo_linha === t ? '#6366f1' : '#e2e8f0'}`, background: modelo.tipo_linha === t ? '#f0f0ff' : 'white', cursor: 'pointer', fontSize: 11, fontWeight: 800, color: modelo.tipo_linha === t ? '#4f46e5' : '#374151' }}>
                    {t === 'solida' ? '———' : t === 'tracejada' ? '- - -' : '* * *'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Textos */}
          <div className="fft-card" style={{ padding: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 14 }}>✏️ Textos Personalizados</div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Cabeçalho</label>
              <textarea value={modelo.cabecalho} onChange={e => setModelo(p => ({ ...p, cabecalho: e.target.value }))}
                style={{ ...inp, height: 60, resize: 'vertical' }} placeholder="Texto antes dos artigos..." className="fft-inp" />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Rodapé</label>
              <textarea value={modelo.rodape} onChange={e => setModelo(p => ({ ...p, rodape: e.target.value }))}
                style={{ ...inp, height: 60, resize: 'vertical' }} placeholder="Texto final do talão..." className="fft-inp" />
            </div>
          </div>

          {/* Imagem / Logótipo */}
          <div className="fft-card" style={{ padding: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 14 }}>🖼️ Logótipo / Imagem</div>
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '0 0 12px' }}>Importar imagem para talão e A4 (PNG/JPG recomendado)</p>
            {(modelo as any).imagem_logo ? (
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: 12, background: '#f8fafc', borderRadius: 10 }}>
                <img src={(modelo as any).imagem_logo} alt="Logo" style={{ height: 60, maxWidth: 140, objectFit: 'contain', borderRadius: 6, border: '1px solid #e2e8f0' }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 6 }}>Logótipo importado ✓</div>
                  <button onClick={() => setModelo(p => ({ ...p, imagem_logo: undefined } as any))} style={{ padding: '5px 12px', borderRadius: 7, border: '1.5px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🗑️ Remover</button>
                </div>
              </div>
            ) : (
              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, borderRadius: 12, border: '2px dashed #c7d2fe', background: '#f5f3ff', cursor: 'pointer', gap: 8 }}>
                <div style={{ fontSize: 36 }}>📷</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#4f46e5' }}>Clique para importar imagem</div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>PNG, JPG, SVG · Recomendado: 300×100px</div>
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = ev => setModelo(p => ({ ...p, imagem_logo: ev.target?.result as string } as any));
                  reader.readAsDataURL(file);
                }} />
              </label>
            )}
          </div>

          {/* Linhas personalizadas - editor completo */}
          <div className="fft-card" style={{ padding: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>📝 Editor de Linhas</div>
            <p style={{ fontSize: 11, color: '#94a3b8', margin: '0 0 14px', lineHeight: 1.5 }}>
              Clique em qualquer linha para editar. Use ↑↓ para mover, × para apagar.
            </p>
            {modelo.linhas_personalizadas.length === 0 && (
              <div style={{ padding: '20px', textAlign: 'center', color: '#94a3b8', fontSize: 12, border: '1.5px dashed #e2e8f0', borderRadius: 10, marginBottom: 10 }}>
                Sem linhas — clique + Texto ou + Imagem para adicionar
              </div>
            )}
            {modelo.linhas_personalizadas.map((l, i) => {
              const mover = (dir: -1 | 1) => setModelo(p => {
                const arr = [...p.linhas_personalizadas];
                const j = i + dir;
                if (j < 0 || j >= arr.length) return p;
                [arr[i], arr[j]] = [arr[j], arr[i]];
                return { ...p, linhas_personalizadas: arr };
              });
              const atualizar = (patch: any) => setModelo(p => ({
                ...p, linhas_personalizadas: p.linhas_personalizadas.map((ln, idx) => idx === i ? { ...ln, ...patch } : ln)
              }));
              const apagar = () => setModelo(p => ({
                ...p, linhas_personalizadas: p.linhas_personalizadas.filter((_, idx) => idx !== i)
              }));
              return (
                <div key={l.id} style={{ marginBottom: 8, borderRadius: 10, border: `1.5px solid ${l.ativo ? '#c7d2fe' : '#e2e8f0'}`, background: l.ativo ? '#fafcff' : '#f8fafc', overflow: 'hidden' }}>
                  {/* Barra de controlo */}
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '7px 10px', background: l.ativo ? '#f0f0ff' : '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                    {/* Mover */}
                    <button onClick={() => mover(-1)} disabled={i === 0} style={{ width: 24, height: 24, borderRadius: 6, border: '1px solid #e2e8f0', background: 'white', cursor: i === 0 ? 'default' : 'pointer', fontSize: 12, opacity: i === 0 ? 0.3 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↑</button>
                    <button onClick={() => mover(1)} disabled={i === modelo.linhas_personalizadas.length - 1} style={{ width: 24, height: 24, borderRadius: 6, border: '1px solid #e2e8f0', background: 'white', cursor: i === modelo.linhas_personalizadas.length - 1 ? 'default' : 'pointer', fontSize: 12, opacity: i === modelo.linhas_personalizadas.length - 1 ? 0.3 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>↓</button>
                    {/* Posição */}
                    <select value={l.posicao} onChange={e => atualizar({ posicao: e.target.value })} style={{ ...inp, flex: 1, padding: '3px 6px', fontSize: 11, height: 26 }}>
                      <option value="cabecalho">Cabeçalho</option>
                      <option value="apos_artigos">Após artigos</option>
                      <option value="rodape">Rodapé</option>
                    </select>
                    {/* Ativo */}
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 11, color: l.ativo ? '#4f46e5' : '#94a3b8', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      <input type="checkbox" checked={l.ativo} onChange={e => atualizar({ ativo: e.target.checked })} style={{ accentColor: '#6366f1' }} />
                      {l.ativo ? 'Visível' : 'Oculto'}
                    </label>
                    {/* Apagar */}
                    <button onClick={apagar} style={{ width: 26, height: 26, borderRadius: 7, border: '1.5px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 15, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>×</button>
                  </div>
                  {/* Conteúdo */}
                  <div style={{ padding: '8px 10px' }}>
                    {(l as any).tipo === 'imagem' ? (
                      (l as any).imagem ? (
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <img src={(l as any).imagem} alt="linha" style={{ height: 40, maxWidth: 120, objectFit: 'contain', borderRadius: 5, border: '1px solid #e2e8f0' }} />
                          <button onClick={() => atualizar({ imagem: undefined })} style={{ padding: '4px 10px', borderRadius: 6, border: '1.5px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🗑️ Remover imagem</button>
                        </div>
                      ) : (
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, border: '1.5px dashed #c7d2fe', background: '#f5f3ff', color: '#4f46e5', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                          📷 Importar imagem
                          <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
                            const file = e.target.files?.[0]; if (!file) return;
                            const reader = new FileReader();
                            reader.onload = ev => atualizar({ imagem: ev.target?.result });
                            reader.readAsDataURL(file);
                          }} />
                        </label>
                      )
                    ) : (
                      <textarea value={l.texto}
                        onChange={e => atualizar({ texto: e.target.value })}
                        style={{ ...inp, resize: 'vertical', minHeight: 38, fontSize: 12, width: '100%', boxSizing: 'border-box' }}
                        placeholder="Escreva o texto desta linha..."
                        className="fft-inp" />
                    )}
                  </div>
                </div>
              );
            })}
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button onClick={() => setModelo(p => ({ ...p, linhas_personalizadas: [...p.linhas_personalizadas, { id: Date.now().toString(), texto: '', posicao: 'rodape', ativo: true }] }))}
                style={{ flex: 1, padding: '9px', borderRadius: 8, border: '1.5px dashed #c7d2fe', background: '#f5f3ff', color: '#4f46e5', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                + Adicionar Texto
              </button>
              <button onClick={() => setModelo(p => ({ ...p, linhas_personalizadas: [...p.linhas_personalizadas, { id: Date.now().toString(), texto: '', posicao: 'cabecalho', ativo: true, tipo: 'imagem' } as any] }))}
                style={{ flex: 1, padding: '9px', borderRadius: 8, border: '1.5px dashed #c7d2fe', background: '#f5f3ff', color: '#7c3aed', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                + Adicionar Imagem
              </button>
            </div>
          </div>
        </div>

        {/* Editor Visual Interactivo */}
        <div style={{ position: 'sticky', top: 16 }}>
          <div className="fft-card" style={{ padding: '16px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a' }}>✏️ Editor Visual — Clique em qualquer bloco para editar</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => setModelo(p => ({ ...p, tipo_papel: 'talao' }))} style={{ padding: '5px 12px', borderRadius: 7, border: `1.5px solid ${modelo.tipo_papel === 'talao' ? '#6366f1' : '#e2e8f0'}`, background: modelo.tipo_papel === 'talao' ? '#f0f0ff' : 'white', cursor: 'pointer', fontSize: 11, fontWeight: 700, color: modelo.tipo_papel === 'talao' ? '#4f46e5' : '#64748b' }}>🧾 Talão</button>
                <button onClick={() => setModelo(p => ({ ...p, tipo_papel: 'a4' }))} style={{ padding: '5px 12px', borderRadius: 7, border: `1.5px solid ${modelo.tipo_papel === 'a4' ? '#6366f1' : '#e2e8f0'}`, background: modelo.tipo_papel === 'a4' ? '#f0f0ff' : 'white', cursor: 'pointer', fontSize: 11, fontWeight: 700, color: modelo.tipo_papel === 'a4' ? '#4f46e5' : '#64748b' }}>📄 A4</button>
              </div>
            </div>
            <EditorVisual modelo={modelo as any} empresa={empresa} fmt={fmt} setModelo={setModelo as any} />
          </div>
        </div>
      </div>
    </div>
  );

  return null;
}

// ─── SUB-COMPONENTES ──────────────────────────────────────────────────────────

interface ModalNovoArtigoProps {
  artigo?: Artigo | null;
  onClose: () => void;
  categoriaPos: string;
  categorias: string[];
  artigos: Artigo[];
  setArtigos: React.Dispatch<React.SetStateAction<Artigo[]>>;
  setCategoriaPos: React.Dispatch<React.SetStateAction<string>>;
  onError: (title: string, msg: string) => void;
  onSuccess: (title: string, msg?: string) => void;
  onConfirm: (title: string, msg: string, cb: () => void, danger?: boolean) => void;
  inp: React.CSSProperties;
  btn: (bg?: string, c?: string) => React.CSSProperties;
}

function ModalNovoArtigo({ artigo, onClose, categoriaPos, categorias, artigos, setArtigos, setCategoriaPos, onError, onSuccess, onConfirm, inp, btn }: ModalNovoArtigoProps) {
  const categoriaDefault = artigo?.categoria || (categoriaPos !== 'Todos' ? categoriaPos : (categorias.find(c => c !== 'Todos') || 'Bebidas'));
  const [form, setForm] = useState<Partial<Artigo>>(
    artigo ? { ...artigo } : { taxa_iva: 23, categoria: categoriaDefault, emoji: '📦', tamanho_botao: 'medio' }
  );

  const salvar = () => {
    if (!form.nome?.trim()) { onError('Campo obrigatório', 'O nome do artigo é obrigatório'); return; }
    if (!form.preco || form.preco <= 0) { onError('Campo obrigatório', 'Indique um preço válido (maior que zero)'); return; }
    if (form.taxa_iva === 0 && !form.motivo_isencao) { onError('Campo obrigatório', 'Indique o motivo de isenção de IVA'); return; }

    if (artigo) {
      setArtigos(prev => prev.map(a => a.id === artigo.id ? { ...a, ...form } as Artigo : a));
      onSuccess('Artigo atualizado!', form.nome!);
    } else {
      const novoId = Date.now().toString();
      const art: Artigo = {
        id: novoId,
        codigo: form.codigo?.trim() || `ART${novoId.slice(-6)}`,
        nome: form.nome!.trim(),
        preco: form.preco!,
        taxa_iva: form.taxa_iva ?? 23,
        categoria: form.categoria || 'Bebidas',
        emoji: form.emoji || '📦',
        imagem: form.imagem,
        stock: form.stock,
        venda_peso: form.venda_peso,
        venda_peso_balanca: form.venda_peso_balanca,
        barcode: form.barcode?.trim() || undefined,
        motivo_isencao: form.taxa_iva === 0 ? form.motivo_isencao : undefined,
        tamanho_botao: form.tamanho_botao || 'medio',
        ordem: artigos.filter(a => a.categoria === form.categoria).length + 1,
      };
      setArtigos(prev => [...prev, art]);
      setCategoriaPos(art.categoria);  // navega para a categoria do novo artigo
      onSuccess('Artigo criado!', `${art.emoji} ${art.nome} · ${art.categoria}`);
    }
    onClose();
  };

  const eliminar = () => {
    if (!artigo) return;
    onConfirm('Eliminar Artigo', `Eliminar "${artigo.nome}"?\nEsta ação não pode ser desfeita.`, () => {
      setArtigos(p => p.filter(a => a.id !== artigo.id));
      onSuccess('Artigo eliminado!');
      onClose();
    }, true);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(4px)' }}>
      <div className="fft-anim" style={{ background: 'white', borderRadius: 20, width: '100%', maxWidth: 520, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 32px 80px rgba(0,0,0,0.3)' }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a' }}>{artigo ? '✏️ Editar Artigo' : '➕ Novo Artigo'}</h3>
          <button onClick={onClose} style={{ background: '#f1f5f9', border: 'none', fontSize: 14, cursor: 'pointer', color: '#64748b', width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
        </div>
        <div style={{ padding: 24, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>

          {/* Emoji + Imagem + Nome */}
          <div style={{ gridColumn: '1/-1', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Emoji</label>
              <input value={form.emoji || ''} onChange={e => setForm(p => ({ ...p, emoji: e.target.value }))}
                style={{ ...inp, width: 58, textAlign: 'center', fontSize: 24, padding: '8px 4px' }} maxLength={2} className="fft-inp" />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Imagem</label>
              {form.imagem ? (
                <div style={{ position: 'relative', width: 58, height: 58 }}>
                  <img src={form.imagem} alt="preview" style={{ width: 58, height: 58, objectFit: 'cover', borderRadius: 10, border: '2px solid #e2e8f0' }} />
                  <button onClick={() => setForm(p => ({ ...p, imagem: undefined }))} style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: '50%', background: '#dc2626', border: 'none', color: 'white', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900 }}>✕</button>
                </div>
              ) : (
                <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: 58, height: 58, borderRadius: 10, border: '2px dashed #c7d2fe', background: '#f5f3ff', cursor: 'pointer', fontSize: 20, gap: 2 }}>
                  📷
                  <span style={{ fontSize: 8, color: '#a5b4fc' }}>importar</span>
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = ev => setForm(p => ({ ...p, imagem: ev.target?.result as string }));
                    reader.readAsDataURL(file);
                  }} />
                </label>
              )}
            </div>
            <div style={{ flex: 1 }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Nome *</label>
              <input value={form.nome || ''} onChange={e => setForm(p => ({ ...p, nome: e.target.value }))}
                style={{ ...inp, borderColor: !form.nome?.trim() ? '#fca5a5' : undefined }}
                placeholder="Nome do artigo" autoFocus className="fft-inp" />
            </div>
          </div>

          {/* Código */}
          <div>
            <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Código</label>
            <input value={form.codigo || ''} onChange={e => setForm(p => ({ ...p, codigo: e.target.value }))}
              style={inp} placeholder="ART001" className="fft-inp" />
          </div>

          {/* Preço */}
          <div>
            <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Preço c/ IVA *</label>
            <input type="number" min="0.01" step="0.01" value={form.preco || ''}
              onChange={e => setForm(p => ({ ...p, preco: parseFloat(e.target.value) || undefined }))}
              style={{ ...inp, borderColor: (!form.preco || form.preco <= 0) ? '#fca5a5' : undefined }}
              placeholder="0.00" className="fft-inp" />
          </div>

          {/* Taxa IVA */}
          <div>
            <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Taxa IVA</label>
            <select value={form.taxa_iva ?? 23} onChange={e => setForm(p => ({ ...p, taxa_iva: parseInt(e.target.value), motivo_isencao: '' }))} style={inp} className="fft-inp">
              {TAXAS_IVA.map(t => <option key={t.valor} value={t.valor}>{t.label} — {t.desc}</option>)}
            </select>
          </div>

          {/* Categoria */}
          <div>
            <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Categoria</label>
            <select value={form.categoria || ''} onChange={e => setForm(p => ({ ...p, categoria: e.target.value }))} style={inp} className="fft-inp">
              {categorias.filter(c => c !== 'Todos').map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Motivo isenção */}
          {form.taxa_iva === 0 && (
            <div style={{ gridColumn: '1/-1' }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: '#b45309', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>⚠️ Motivo Isenção IVA *</label>
              <select value={form.motivo_isencao || ''} onChange={e => setForm(p => ({ ...p, motivo_isencao: e.target.value }))}
                style={{ ...inp, borderColor: !form.motivo_isencao ? '#fcd34d' : '#86efac' }} className="fft-inp">
                <option value="">— Selecionar motivo —</option>
                {MOTIVOS_ISENCAO.map(m => <option key={m.codigo} value={`${m.codigo} — ${m.descricao}`}>{m.codigo} — {m.descricao}</option>)}
              </select>
            </div>
          )}

          {/* Stock */}
          <div>
            <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Stock Inicial</label>
            <input type="number" min="0" value={form.stock ?? ''} onChange={e => setForm(p => ({ ...p, stock: e.target.value ? parseInt(e.target.value) : undefined }))}
              style={inp} placeholder="Opcional" className="fft-inp" />
          </div>

          {/* Tamanho botão */}
          <div>
            <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>Tamanho Botão POS</label>
            <select value={form.tamanho_botao || 'medio'} onChange={e => setForm(p => ({ ...p, tamanho_botao: e.target.value as any }))} style={inp} className="fft-inp">
              <option value="pequeno">Pequeno</option>
              <option value="medio">Médio</option>
              <option value="grande">Grande</option>
            </select>
          </div>

          {/* Código de Barras */}
          <div style={{ gridColumn: '1/-1' }}>
            <label style={{ fontSize: 10, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 5, textTransform: 'uppercase' }}>🔲 Código de Barras (EAN/UPC)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={form.barcode || ''} onChange={e => setForm(p => ({ ...p, barcode: e.target.value }))}
                style={{ ...inp, flex: 1, fontFamily: 'monospace', letterSpacing: 2 }} placeholder="Ex: 5601234567890" className="fft-inp" />
              <button type="button" onClick={() => {
                // Gerar EAN-13 aleatório (prefixo 560 Portugal)
                const digits = '560' + Array.from({ length: 9 }, () => Math.floor(Math.random() * 10)).join('');
                let sum = 0;
                for (let i = 0; i < 12; i++) sum += parseInt(digits[i]) * (i % 2 === 0 ? 1 : 3);
                const check = (10 - (sum % 10)) % 10;
                setForm(p => ({ ...p, barcode: digits + check }));
              }} style={{ padding: '9px 14px', borderRadius: 8, border: '1.5px solid #c7d2fe', background: '#f0f0ff', color: '#4f46e5', cursor: 'pointer', fontWeight: 700, fontSize: 11, whiteSpace: 'nowrap' }}>
                🔄 Gerar EAN-13
              </button>
              {form.barcode && (
                <button type="button" onClick={() => setForm(p => ({ ...p, barcode: '' }))} style={{ padding: '9px 12px', borderRadius: 8, border: '1.5px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 12 }}>✕</button>
              )}
            </div>
            {form.barcode && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4 }}>Pode usar um leitor de barras para preencher este campo automaticamente</div>}
          </div>

          {/* Venda a peso */}
          <div style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#374151', padding: '8px 10px', borderRadius: 8, background: form.venda_peso ? '#f0fdf4' : '#f8fafc', border: '1px solid ' + (form.venda_peso ? '#86efac' : '#e2e8f0') }}>
              <input type="checkbox" checked={!!form.venda_peso} onChange={e => setForm(p => ({ ...p, venda_peso: e.target.checked, venda_peso_balanca: e.target.checked ? false : p.venda_peso_balanca }))} />
              ⚖️ Venda a peso (solicita quantidade em kg ao clicar)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#374151', padding: '8px 10px', borderRadius: 8, background: form.venda_peso_balanca ? '#f0fdf4' : '#f8fafc', border: '1px solid ' + (form.venda_peso_balanca ? '#86efac' : '#e2e8f0') }}>
              <input type="checkbox" checked={!!form.venda_peso_balanca} onChange={e => setForm(p => ({ ...p, venda_peso_balanca: e.target.checked, venda_peso: e.target.checked ? false : p.venda_peso }))} />
              ⚖️ Venda a peso (ler diretamente peso da Balança)
              <span style={{ fontSize: 10, color: '#94a3b8', fontWeight: 500 }}>— requer balança configurada</span>
            </label>
          </div>

          {/* Botões de ação */}
          <div style={{ gridColumn: '1/-1', display: 'flex', gap: 10, justifyContent: 'space-between', marginTop: 4 }}>
            {artigo && (
              <button onClick={eliminar} className="fft-btn" style={{ ...btn('#fef2f2', '#dc2626'), border: '1.5px solid #fecaca' }}>🗑️ Eliminar</button>
            )}
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}>
              <button onClick={onClose} style={btn('#f8fafc', '#64748b')}>Cancelar</button>
              <button onClick={salvar} className="fft-btn" style={btn('#4f46e5')}>
                ✓ {artigo ? 'Guardar Alterações' : 'Criar Artigo'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function NovoClienteForm({ onSave, onCancel, inp, btn }: { onSave: (c: any) => void; onCancel: () => void; inp: React.CSSProperties; btn: (bg?: string, c?: string) => React.CSSProperties }) {
  const [nome, setNome] = useState('');
  const [nif, setNif] = useState('');
  const [morada, setMorada] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {[
        { l: 'Nome *', v: nome, s: setNome, p: 'Nome completo / Empresa' },
        { l: 'NIF', v: nif, s: setNif, p: '123456789' },
        { l: 'Morada', v: morada, s: setMorada, p: 'Rua, Número, Localidade' },
        { l: 'Email', v: email, s: setEmail, p: 'cliente@email.com' },
        { l: 'Telefone', v: telefone, s: setTelefone, p: '+351 9xx xxx xxx' },
      ].map(f => (
        <div key={f.l}>
          <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>{f.l}</label>
          <input value={f.v} onChange={e => f.s(e.target.value)} placeholder={f.p} style={inp} className="fft-inp" autoFocus={f.l === 'Nome *'} />
        </div>
      ))}
      <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
        <button onClick={onCancel} style={{ ...btn('#f8fafc', '#64748b'), flex: 1, justifyContent: 'center' }}>Cancelar</button>
        <button onClick={() => { if (!nome.trim()) return; onSave({ nome, nif, morada, email, telefone }); }} className="fft-btn" style={{ ...btn('#4f46e5'), flex: 2, justifyContent: 'center' }}>✓ Criar Cliente</button>
      </div>
    </div>
  );
}

function MovimentoManual({ onAdd, fmt, inp, btn }: { onAdd: (m: Omit<MovimentoCaixa, 'hora' | 'funcionario'>) => void; fmt: (v: number) => string; inp: React.CSSProperties; btn: (bg?: string, c?: string) => React.CSSProperties }) {
  const [tipo, setTipo] = useState<'entrada' | 'saida'>('entrada');
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        {(['entrada', 'saida'] as const).map(t => (
          <button key={t} onClick={() => setTipo(t)} style={{ flex: 1, padding: '9px', borderRadius: 10, border: `2px solid ${tipo === t ? (t === 'entrada' ? '#4f46e5' : '#dc2626') : '#e2e8f0'}`, background: tipo === t ? (t === 'entrada' ? '#f0f0ff' : '#fef2f2') : 'white', cursor: 'pointer', fontSize: 13, fontWeight: 800, color: tipo === t ? (t === 'entrada' ? '#4f46e5' : '#dc2626') : '#94a3b8' }}>
            {t === 'entrada' ? '⬆️ Entrada' : '⬇️ Saída'}
          </button>
        ))}
      </div>
      <div style={{ marginBottom: 12 }}>
        <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Valor (€)</label>
        <input type="number" min="0" step="0.01" value={valor} onChange={e => setValor(e.target.value)} style={inp} placeholder="0.00" className="fft-inp" />
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ fontSize: 11, fontWeight: 700, color: '#64748b', display: 'block', marginBottom: 4, textTransform: 'uppercase' }}>Descrição</label>
        <input value={descricao} onChange={e => setDescricao(e.target.value)} style={inp} placeholder="Ex: Fundo de troco..." className="fft-inp" />
      </div>
      <button onClick={() => {
        const v = parseFloat(valor);
        if (!v || v <= 0) return;
        onAdd({ tipo, valor: v, descricao: descricao || tipo, meio_pagamento: 'dinheiro' });
        setValor(''); setDescricao('');
      }} className="fft-btn" style={{ ...btn(tipo === 'entrada' ? '#4f46e5' : '#dc2626'), width: '100%', justifyContent: 'center' }}>
        {tipo === 'entrada' ? '⬆️ Registar Entrada' : '⬇️ Registar Saída'}
      </button>
    </div>
  );
}

function EditorVisual({ modelo, empresa, fmt, setModelo }: {
  modelo: any; empresa: any; fmt: (v: number) => string;
  setModelo: (fn: (p: any) => any) => void;
}) {
  const [sel, setSel] = React.useState<string | null>(null); // id do bloco seleccionado
  const [dragId, setDragId] = React.useState<string | null>(null);
  const isTalao = modelo.tipo_papel === 'talao';
  const sep = modelo.tipo_linha === 'solida' ? '─'.repeat(32) : modelo.tipo_linha === 'tracejada' ? '- '.repeat(16) : '* '.repeat(16);
  const larguraPx = modelo.largura === 58 ? 200 : 280;
  const fs = modelo.tamanho_fonte || 12;

  const updLinha = (id: string, patch: any) => setModelo(p => ({
    ...p, linhas_personalizadas: p.linhas_personalizadas.map((l: any) => l.id === id ? { ...l, ...patch } : l)
  }));
  const delLinha = (id: string) => { setSel(null); setModelo(p => ({ ...p, linhas_personalizadas: p.linhas_personalizadas.filter((l: any) => l.id !== id) })); };
  const moverLinha = (id: string, dir: -1 | 1) => setModelo(p => {
    const arr = [...p.linhas_personalizadas];
    const i = arr.findIndex((l: any) => l.id === id);
    const j = i + dir;
    if (j < 0 || j >= arr.length) return p;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    return { ...p, linhas_personalizadas: arr };
  });

  // Bloco editável genérico — envolve qualquer elemento do documento
  const Bloco = ({ id, children, onEdit, noDrag }: { id: string; children: React.ReactNode; onEdit?: () => void; noDrag?: boolean }) => {
    const isSelected = sel === id;
    return (
      <div
        onClick={e => { e.stopPropagation(); setSel(isSelected ? null : id); onEdit?.(); }}
        draggable={!noDrag}
        onDragStart={() => setDragId(id)}
        onDragOver={e => e.preventDefault()}
        onDrop={e => {
          e.preventDefault();
          if (!dragId || dragId === id) { setDragId(null); return; }
          // Só mover linhas personalizadas
          const linhas = modelo.linhas_personalizadas as any[];
          const fromIdx = linhas.findIndex((l: any) => l.id === dragId);
          const toIdx = linhas.findIndex((l: any) => l.id === id);
          if (fromIdx >= 0 && toIdx >= 0) {
            const arr = [...linhas];
            [arr[fromIdx], arr[toIdx]] = [arr[toIdx], arr[fromIdx]];
            setModelo((p: any) => ({ ...p, linhas_personalizadas: arr }));
          }
          setDragId(null);
        }}
        style={{
          position: 'relative', cursor: 'pointer', borderRadius: 3,
          outline: isSelected ? '2px solid #6366f1' : '2px solid transparent',
          background: isSelected ? 'rgba(99,102,241,0.05)' : 'transparent',
          transition: 'outline 0.1s, background 0.1s',
        }}>
        {children}
        {isSelected && (
          <div style={{ position: 'absolute', top: -1, right: -1, display: 'flex', gap: 2, zIndex: 10 }}>
            <div style={{ background: '#6366f1', borderRadius: '0 3px 0 4px', padding: '1px 4px', fontSize: 9, color: 'white', fontWeight: 700, whiteSpace: 'nowrap' }}>✓ selecionado</div>
          </div>
        )}
      </div>
    );
  };

  // Painel de edição que aparece quando um bloco está seleccionado
  const PainelEdicao = ({ id, tipo }: { id: string; tipo: string }) => {
    const l = (modelo.linhas_personalizadas as any[]).find((x: any) => x.id === id);
    const isLinha = !!l;
    const i = isLinha ? (modelo.linhas_personalizadas as any[]).indexOf(l) : -1;

    return (
      <div style={{ margin: '8px 0', padding: '10px 12px', background: '#f0f0ff', border: '1.5px solid #c7d2fe', borderRadius: 10, fontSize: 12 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: isLinha ? 8 : 0, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, color: '#4f46e5', fontSize: 11 }}>✏️ {tipo}</span>
          {isLinha && <>
            <button onClick={() => moverLinha(id, -1)} disabled={i === 0} style={{ padding: '2px 8px', borderRadius: 5, border: '1px solid #c7d2fe', background: 'white', cursor: i === 0 ? 'default' : 'pointer', fontSize: 12, opacity: i === 0 ? 0.3 : 1 }}>↑</button>
            <button onClick={() => moverLinha(id, 1)} disabled={i >= modelo.linhas_personalizadas.length - 1} style={{ padding: '2px 8px', borderRadius: 5, border: '1px solid #c7d2fe', background: 'white', cursor: i >= modelo.linhas_personalizadas.length - 1 ? 'default' : 'pointer', fontSize: 12, opacity: i >= modelo.linhas_personalizadas.length - 1 ? 0.3 : 1 }}>↓</button>
            <select value={l.posicao} onChange={e => updLinha(id, { posicao: e.target.value })} style={{ padding: '3px 7px', borderRadius: 5, border: '1px solid #c7d2fe', fontSize: 11, background: 'white' }}>
              <option value="cabecalho">Cabeçalho</option>
              <option value="apos_artigos">Após artigos</option>
              <option value="rodape">Rodapé</option>
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, cursor: 'pointer' }}>
              <input type="checkbox" checked={l.ativo} onChange={e => updLinha(id, { ativo: e.target.checked })} /> Visível
            </label>
            <button onClick={() => delLinha(id)} style={{ marginLeft: 'auto', padding: '2px 8px', borderRadius: 5, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🗑️ Apagar</button>
          </>}
          {tipo === 'Cabeçalho' && (
            <button onClick={() => setModelo((p: any) => ({ ...p, cabecalho: '' }))} style={{ marginLeft: 'auto', padding: '2px 8px', borderRadius: 5, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🗑️ Limpar</button>
          )}
          {tipo === 'Rodapé' && (
            <button onClick={() => setModelo((p: any) => ({ ...p, rodape: '' }))} style={{ marginLeft: 'auto', padding: '2px 8px', borderRadius: 5, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🗑️ Limpar</button>
          )}
          {tipo === 'Logótipo' && (
            <button onClick={() => setModelo((p: any) => ({ ...p, imagem_logo: undefined }))} style={{ marginLeft: 'auto', padding: '2px 8px', borderRadius: 5, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>🗑️ Remover</button>
          )}
          <button onClick={() => setSel(null)} style={{ padding: '2px 8px', borderRadius: 5, border: '1px solid #e2e8f0', background: 'white', cursor: 'pointer', fontSize: 11 }}>✕</button>
        </div>
        {isLinha && l.tipo !== 'imagem' && (
          <textarea value={l.texto} onChange={e => updLinha(id, { texto: e.target.value })}
            autoFocus
            style={{ width: '100%', padding: '6px 8px', border: '1.5px solid #c7d2fe', borderRadius: 7, fontSize: 12, resize: 'vertical', minHeight: 38, fontFamily: 'inherit', boxSizing: 'border-box' }}
            placeholder="Escreva o texto..." />
        )}
        {isLinha && l.tipo === 'imagem' && (
          l.imagem ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <img src={l.imagem} alt="" style={{ height: 36, maxWidth: 100, objectFit: 'contain', borderRadius: 4, border: '1px solid #e2e8f0' }} />
              <button onClick={() => updLinha(id, { imagem: undefined })} style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', fontSize: 11 }}>🗑️</button>
            </div>
          ) : (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 7, border: '1.5px dashed #c7d2fe', background: 'white', color: '#4f46e5', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
              📷 Importar imagem
              <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
                const file = e.target.files?.[0]; if (!file) return;
                const reader = new FileReader();
                reader.onload = ev => updLinha(id, { imagem: ev.target?.result });
                reader.readAsDataURL(file);
              }} />
            </label>
          )
        )}
        {tipo === 'Cabeçalho' && (
          <textarea value={modelo.cabecalho} onChange={e => setModelo((p: any) => ({ ...p, cabecalho: e.target.value }))}
            autoFocus style={{ width: '100%', padding: '6px 8px', border: '1.5px solid #c7d2fe', borderRadius: 7, fontSize: 12, resize: 'vertical', minHeight: 38, fontFamily: 'inherit', boxSizing: 'border-box' }}
            placeholder="Texto do cabeçalho..." />
        )}
        {tipo === 'Rodapé' && (
          <textarea value={modelo.rodape} onChange={e => setModelo((p: any) => ({ ...p, rodape: e.target.value }))}
            autoFocus style={{ width: '100%', padding: '6px 8px', border: '1.5px solid #c7d2fe', borderRadius: 7, fontSize: 12, resize: 'vertical', minHeight: 38, fontFamily: 'inherit', boxSizing: 'border-box' }}
            placeholder="Texto do rodapé..." />
        )}
        {tipo === 'Logótipo' && !modelo.imagem_logo && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 7, border: '1.5px dashed #c7d2fe', background: 'white', color: '#4f46e5', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
            📷 Importar logótipo
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
              const file = e.target.files?.[0]; if (!file) return;
              const reader = new FileReader();
              reader.onload = ev => setModelo((p: any) => ({ ...p, imagem_logo: ev.target?.result }));
              reader.readAsDataURL(file);
            }} />
          </label>
        )}
      </div>
    );
  };

  const renderLinhasSecao = (posicao: string) =>
    (modelo.linhas_personalizadas as any[]).filter((l: any) => l.posicao === posicao).map((l: any) => (
      <React.Fragment key={l.id}>
        <Bloco id={l.id} tipo={l.tipo === 'imagem' ? 'Imagem' : 'Texto'}>
          {l.tipo === 'imagem' && l.imagem
            ? <img src={l.imagem} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: 50, margin: '3px auto', objectFit: 'contain', opacity: l.ativo ? 1 : 0.3 }} />
            : <div style={{ textAlign: 'center', fontSize: isTalao ? fs - 1 : 11, fontStyle: 'italic', color: l.ativo ? '#555' : '#ccc', padding: '1px 0', minHeight: 14 }}>{l.texto || <span style={{ color: '#ccc', fontSize: 10 }}>(linha vazia)</span>}</div>
          }
        </Bloco>
        {sel === l.id && <PainelEdicao id={l.id} tipo={l.tipo === 'imagem' ? 'Imagem' : 'Texto personalizado'} />}
      </React.Fragment>
    ));

  // ── RENDER TALÃO ─────────────────────────────────────────────────────────────
  if (isTalao) return (
    <div onClick={() => setSel(null)} style={{ display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: larguraPx, fontFamily: "'Courier New', monospace", fontSize: fs, background: 'white', padding: '14px 12px', border: '1px solid #e2e8f0', borderRadius: 4, boxShadow: '3px 6px 20px rgba(0,0,0,0.12)', userSelect: 'none' }}>

        {/* Logótipo */}
        <Bloco id="logo" noDrag>
          {modelo.mostrar_logo && (modelo.imagem_logo
            ? <div style={{ textAlign: 'center', marginBottom: 4 }}><img src={modelo.imagem_logo} alt="Logo" style={{ maxWidth: larguraPx - 24, maxHeight: 48, objectFit: 'contain' }} /></div>
            : <div style={{ textAlign: 'center', fontSize: fs + 2, fontWeight: 700, marginBottom: 2 }}>{empresa.nomeEmpresa || 'EMPRESA, LDA.'}</div>
          )}
          {modelo.mostrar_nif_empresa && <div style={{ textAlign: 'center', fontSize: fs - 1 }}>NIF: {empresa.nif || '123456789'}</div>}
          {modelo.mostrar_morada_empresa && <div style={{ textAlign: 'center', fontSize: fs - 1 }}>{empresa.morada || 'Rua Exemplo, 1 · Lisboa'}</div>}
        </Bloco>
        {sel === 'logo' && <PainelEdicao id="logo" tipo="Logótipo" />}

        {modelo.mostrar_linha_separadora && <div style={{ margin: '4px 0', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: fs - 2 }}>{sep}</div>}

        {/* Linhas cabeçalho */}
        {renderLinhasSecao('cabecalho')}

        {/* Info doc */}
        <div style={{ textAlign: 'center', fontWeight: 700, margin: '4px 0 2px' }}>FATURA SIMPLIFICADA</div>
        <div style={{ fontSize: fs - 1 }}>Nº: FS A/0001</div>
        {modelo.mostrar_atcud && <div style={{ fontSize: fs - 2, color: '#888' }}>ATCUD: XXXX-0001</div>}
        <div style={{ fontSize: fs - 1, marginBottom: 4 }}>{new Date().toLocaleDateString('pt-PT')}</div>
        {modelo.mostrar_linha_separadora && <div style={{ margin: '4px 0', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: fs - 2 }}>{sep}</div>}

        {/* Cabeçalho editável */}
        {modelo.cabecalho && (
          <Bloco id="cab" noDrag>
            <div style={{ textAlign: 'center', fontSize: fs - 1, fontStyle: 'italic', marginBottom: 3 }}>{modelo.cabecalho}</div>
          </Bloco>
        )}
        {!modelo.cabecalho && (
          <div onClick={e => { e.stopPropagation(); setSel('cab'); }} style={{ textAlign: 'center', fontSize: fs - 2, color: '#ccc', cursor: 'pointer', padding: '2px 0' }}>+ clique para adicionar texto cabeçalho</div>
        )}
        {sel === 'cab' && <PainelEdicao id="cab" tipo="Cabeçalho" />}
        {modelo.mostrar_linha_separadora && <div style={{ margin: '4px 0', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: fs - 2 }}>{sep}</div>}

        {/* Artigos (não editáveis — gerados automaticamente) */}
        <div style={{ opacity: 0.6 }}>
          {[{ nome: 'Café Expresso', qtd: 2, preco: 0.80 }, { nome: 'Pastel de Nata', qtd: 1, preco: 1.20 }, { nome: 'Prato Dia', qtd: 1, preco: 9.01 }].map((a, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: fs - 1, marginBottom: 2 }}>
              <span>{a.qtd}x {a.nome}</span><span style={{ fontWeight: 700 }}>{fmt(a.qtd * a.preco)}</span>
            </div>
          ))}
        </div>

        {/* Linhas após artigos */}
        {renderLinhasSecao('apos_artigos')}
        {modelo.mostrar_linha_separadora && <div style={{ margin: '4px 0', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: fs - 2 }}>{sep}</div>}

        {/* Totais */}
        <div style={{ opacity: 0.7 }}>
          {modelo.mostrar_totais_iva && <>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: fs - 1 }}><span>Base (6%)</span><span>7,55 €</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: fs - 1 }}><span>IVA</span><span>1,49 €</span></div>
          </>}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: fs + 1, marginTop: 3 }}><span>TOTAL</span><span>11,61 €</span></div>
          <div style={{ fontSize: fs - 1 }}>Pago: Dinheiro 15,00 €</div>
          <div style={{ fontSize: fs - 1 }}>Troco: 3,39 €</div>
        </div>
        {modelo.mostrar_linha_separadora && <div style={{ margin: '4px 0', overflow: 'hidden', whiteSpace: 'nowrap', fontSize: fs - 2 }}>{sep}</div>}

        {/* QR */}
        {modelo.mostrar_qrcode && <div style={{ textAlign: 'center', margin: '4px 0', opacity: 0.5 }}><div style={{ display: 'inline-block', width: 48, height: 48, background: '#000', borderRadius: 3, opacity: 0.15 }} /><div style={{ fontSize: fs - 2 }}>QR Code AT</div></div>}

        {/* Rodapé editável */}
        {modelo.rodape && (
          <Bloco id="rod" noDrag>
            <div style={{ textAlign: 'center', fontSize: fs - 1, fontStyle: 'italic', marginTop: 3 }}>{modelo.rodape}</div>
          </Bloco>
        )}
        {!modelo.rodape && (
          <div onClick={e => { e.stopPropagation(); setSel('rod'); }} style={{ textAlign: 'center', fontSize: fs - 2, color: '#ccc', cursor: 'pointer', padding: '2px 0' }}>+ clique para adicionar rodapé</div>
        )}
        {sel === 'rod' && <PainelEdicao id="rod" tipo="Rodapé" />}

        {/* Linhas rodapé */}
        {renderLinhasSecao('rodape')}

        {modelo.mostrar_atcud && <div style={{ textAlign: 'center', fontSize: fs - 3, color: '#ccc', marginTop: 6 }}>Proc. por prog. cert. n.º 0000/AT</div>}

        {/* Botões adicionar linha */}
        <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
          <button onClick={e => { e.stopPropagation(); setModelo((p: any) => ({ ...p, linhas_personalizadas: [...p.linhas_personalizadas, { id: Date.now().toString(), texto: '', posicao: 'rodape', ativo: true }] })); }} style={{ flex: 1, padding: '5px', borderRadius: 7, border: '1.5px dashed #c7d2fe', background: '#f5f3ff', color: '#4f46e5', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}>+ Texto</button>
          <button onClick={e => { e.stopPropagation(); setModelo((p: any) => ({ ...p, linhas_personalizadas: [...p.linhas_personalizadas, { id: Date.now().toString(), texto: '', posicao: 'rodape', ativo: true, tipo: 'imagem' }] })); }} style={{ flex: 1, padding: '5px', borderRadius: 7, border: '1.5px dashed #c7d2fe', background: '#f5f3ff', color: '#7c3aed', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}>+ Imagem</button>
        </div>
      </div>
    </div>
  );

  // ── RENDER A4 ─────────────────────────────────────────────────────────────────
  return (
    <div onClick={() => setSel(null)} style={{ display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: 480, fontFamily: 'Arial, sans-serif', fontSize: 11, background: 'white', padding: '28px 32px', border: '1px solid #e2e8f0', borderRadius: 4, boxShadow: '3px 6px 20px rgba(0,0,0,0.1)', userSelect: 'none' }}>

        {/* Cabeçalho A4 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16, paddingBottom: 14, borderBottom: '2px solid #e2e8f0', alignItems: 'flex-start' }}>
          {/* Logo/empresa lado esquerdo */}
          <Bloco id="logo" noDrag>
            <div>
              {modelo.imagem_logo
                ? <img src={modelo.imagem_logo} alt="Logo" style={{ height: 48, maxWidth: 150, objectFit: 'contain', display: 'block', marginBottom: 4 }} />
                : modelo.mostrar_logo && <div style={{ fontWeight: 900, fontSize: 16, color: '#0f172a', marginBottom: 2 }}>{empresa.nomeEmpresa || 'EMPRESA, LDA.'}</div>
              }
              {modelo.mostrar_nif_empresa && <div style={{ fontSize: 10, color: '#64748b' }}>NIF: {empresa.nif || '123456789'}</div>}
              {modelo.mostrar_morada_empresa && <div style={{ fontSize: 10, color: '#64748b' }}>{empresa.morada || 'Rua Exemplo, 1 · Lisboa'}</div>}
              {empresa.iban && <div style={{ fontSize: 10, color: '#64748b' }}>IBAN: {empresa.iban}</div>}
            </div>
          </Bloco>
          {sel === 'logo' && <PainelEdicao id="logo" tipo="Logótipo" />}
          {/* Info documento lado direito */}
          <div style={{ textAlign: 'right', opacity: 0.7 }}>
            <div style={{ fontWeight: 800, fontSize: 13, color: '#4f46e5' }}>FATURA SIMPLIFICADA</div>
            <div style={{ fontSize: 10, color: '#64748b' }}>Nº: FS A/0001</div>
            {modelo.mostrar_atcud && <div style={{ fontSize: 9, color: '#94a3b8' }}>ATCUD: XXXX-0001</div>}
            <div style={{ fontSize: 10, color: '#64748b' }}>{new Date().toLocaleDateString('pt-PT')}</div>
          </div>
        </div>

        {/* Linhas cabeçalho */}
        {renderLinhasSecao('cabecalho')}

        {/* Cabeçalho editável */}
        {modelo.cabecalho ? (
          <Bloco id="cab" noDrag>
            <div style={{ fontSize: 10, color: '#64748b', fontStyle: 'italic', marginBottom: 10 }}>{modelo.cabecalho}</div>
          </Bloco>
        ) : (
          <div onClick={e => { e.stopPropagation(); setSel('cab'); }} style={{ fontSize: 10, color: '#ccc', cursor: 'pointer', marginBottom: 8 }}>+ clique para adicionar texto cabeçalho</div>
        )}
        {sel === 'cab' && <PainelEdicao id="cab" tipo="Cabeçalho" />}

        {/* Tabela artigos */}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 12, opacity: 0.7 }}>
          <thead><tr style={{ borderBottom: '2px solid #e2e8f0', background: '#f8fafc' }}>
            {['Descrição', 'Qtd', 'P.Unit.', 'Total'].map(h => <th key={h} style={{ padding: '5px 5px', fontSize: 9, color: '#64748b', fontWeight: 800, textAlign: h === 'Descrição' ? 'left' : 'right', textTransform: 'uppercase' }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {[{ nome: 'Café Expresso', qtd: 2, preco: 0.80 }, { nome: 'Pastel de Nata', qtd: 1, preco: 1.20 }, { nome: 'Prato do Dia', qtd: 1, preco: 9.01 }].map((a, i) => (
              <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ padding: '5px', fontSize: 10 }}>{a.nome}</td>
                <td style={{ padding: '5px', textAlign: 'right', fontSize: 10 }}>{a.qtd}</td>
                <td style={{ padding: '5px', textAlign: 'right', fontSize: 10 }}>{fmt(a.preco)}</td>
                <td style={{ padding: '5px', textAlign: 'right', fontWeight: 700, fontSize: 10 }}>{fmt(a.qtd * a.preco)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Linhas após artigos */}
        {renderLinhasSecao('apos_artigos')}

        {/* Totais */}
        <div style={{ borderTop: '2px solid #e2e8f0', paddingTop: 8, display: 'flex', justifyContent: 'flex-end', marginBottom: 10, opacity: 0.7 }}>
          <div style={{ textAlign: 'right', minWidth: 160 }}>
            {modelo.mostrar_totais_iva && <>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, fontSize: 9, color: '#94a3b8', marginBottom: 2 }}><span>Base tributável:</span><span>9,44 €</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, fontSize: 9, color: '#94a3b8', marginBottom: 3 }}><span>IVA:</span><span>0,97 €</span></div>
            </>}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, fontWeight: 800, fontSize: 14, color: '#059669', borderTop: '1px solid #e2e8f0', paddingTop: 5 }}><span>Total</span><span>10,41 €</span></div>
          </div>
        </div>

        {/* Rodapé editável */}
        {modelo.rodape ? (
          <Bloco id="rod" noDrag>
            <div style={{ fontSize: 9, color: '#94a3b8', textAlign: 'center', fontStyle: 'italic' }}>{modelo.rodape}</div>
          </Bloco>
        ) : (
          <div onClick={e => { e.stopPropagation(); setSel('rod'); }} style={{ fontSize: 9, color: '#ccc', cursor: 'pointer', textAlign: 'center' }}>+ clique para adicionar rodapé</div>
        )}
        {sel === 'rod' && <PainelEdicao id="rod" tipo="Rodapé" />}

        {/* Linhas rodapé */}
        {renderLinhasSecao('rodape')}
        {modelo.mostrar_atcud && <div style={{ fontSize: 8, color: '#cbd5e1', textAlign: 'center', marginTop: 6 }}>Processado por programa certificado n.º 0000/AT</div>}

        {/* Botões adicionar */}
        <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
          <button onClick={e => { e.stopPropagation(); setModelo((p: any) => ({ ...p, linhas_personalizadas: [...p.linhas_personalizadas, { id: Date.now().toString(), texto: '', posicao: 'rodape', ativo: true }] })); }} style={{ flex: 1, padding: '6px', borderRadius: 7, border: '1.5px dashed #c7d2fe', background: '#f5f3ff', color: '#4f46e5', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}>+ Texto</button>
          <button onClick={e => { e.stopPropagation(); setModelo((p: any) => ({ ...p, linhas_personalizadas: [...p.linhas_personalizadas, { id: Date.now().toString(), texto: '', posicao: 'cabecalho', ativo: true, tipo: 'imagem' }] })); }} style={{ flex: 1, padding: '6px', borderRadius: 7, border: '1.5px dashed #c7d2fe', background: '#f5f3ff', color: '#7c3aed', cursor: 'pointer', fontSize: 10, fontWeight: 700 }}>+ Imagem</button>
        </div>
      </div>
    </div>
  );
}

