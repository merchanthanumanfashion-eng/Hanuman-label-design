import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Save, Printer, Download, Plus, Trash2, Code, CheckCircle2,
  AlertTriangle, Eye, Sliders, HelpCircle, X, RotateCw,
  GripVertical, Undo2, Redo2, Copy, ClipboardPaste, Edit2, Pause
} from 'lucide-react';
import api, { resolveAssetUrl, cachedGet } from '../services/api';
import BarcodeCanvas from '../components/BarcodeCanvas';
import { useAuth } from '../contexts/AuthContext';
import { layoutColourValue, applyColourLayoutShift } from '../../../shared/colourLabelFit.mjs';

function stripQrElements(elements = []) {
  if (!Array.isArray(elements)) return [];
  return elements.filter((el) => el && el.type !== 'qrcode');
}

const COMPACT_70X50_ELEMENTS = [
  { id: 'lbl-brand', type: 'text', label: 'Brand Label', text: 'Brand Name', x: 14, y: 3, width: 112, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },
  { id: 'val-brand', type: 'field', fieldKey: 'brand', label: 'Brand Value', text: ':  {{brand}}', x: 126, y: 3, width: 210, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },

  { id: 'lbl-art', type: 'text', label: 'Article Label', text: 'Article No.', x: 14, y: 18, width: 112, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },
  { id: 'val-art', type: 'field', fieldKey: 'skuCode', label: 'Article Value', text: ':  {{skuCode}}', x: 126, y: 18, width: 210, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'lbl-prod', type: 'text', label: 'Product Label', text: 'Product', x: 14, y: 30, width: 112, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },
  { id: 'val-prod', type: 'field', fieldKey: 'articleType', label: 'Product Value', text: ':  {{articleType}}', x: 126, y: 30, width: 210, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'lbl-size', type: 'text', label: 'Size Label', text: 'Size', x: 14, y: 42, width: 112, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },
  { id: 'val-size', type: 'field', fieldKey: 'size', label: 'Size Value', text: ':  {{size}}', x: 126, y: 42, width: 210, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },

  { id: 'lbl-col', type: 'text', label: 'Colour Label', text: 'Colour', x: 14, y: 56, width: 112, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },
  { id: 'val-col', type: 'field', fieldKey: 'colour', label: 'Colour Value', text: ':  {{colour}}', x: 126, y: 56, width: 210, height: 15, fontSize: 12.5, fontWeight: 'bold', textAlign: 'left', color: '#000000' },

  { id: 'lbl-netqty', type: 'text', label: 'Net Qty Label', text: 'Net Qty', x: 14, y: 70, width: 112, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },
  { id: 'val-netqty', type: 'text', label: 'Net Qty Value', text: ':  1 N', x: 126, y: 70, width: 210, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'lbl-orig', type: 'text', label: 'Origin Label', text: 'Country of Origin', x: 14, y: 82, width: 112, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },
  { id: 'val-orig', type: 'text', label: 'Origin Value', text: ':  INDIA', x: 126, y: 82, width: 210, height: 12, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'val-mrp', type: 'field', fieldKey: 'mrp', label: 'MRP Line', text: 'MRP (Incl. of all taxes) : Rs. {{mrp}}', x: 14, y: 94, width: 322, height: 13, fontSize: 10.5, fontWeight: 'normal', textAlign: 'left', color: '#000000' },

  { id: 'el-barcode', type: 'barcode', fieldKey: 'barcodeValue', label: 'Horizontal Code 128 Barcode', text: '{{barcodeValue}}', x: 24, y: 107, width: 302, height: 55, barcodeType: 'CODE128', showText: true, color: '#000000' },

  { id: 'el-divider', type: 'line', label: 'Divider Line', text: '', x: 8, y: 165, width: 334, height: 1, color: '#000000' },

  {
    id: 'el-dmby',
    type: 'text',
    label: 'Mktd. By',
    boldPrefix: 'Mktd. By:',
    text: 'Mktd. By: Building Alyssa, Begonia & Clove, Embassy Tech Village, Outer Ring Rd, Bengaluru - 560103.',
    x: 8,
    y: 168,
    width: 334,
    height: 22,
    fontSize: 8.4,
    fontWeight: 'normal',
    textAlign: 'center',
    color: '#000000'
  },
  {
    id: 'el-mfg',
    type: 'text',
    label: 'Mfd. & Pkd. By',
    boldPrefix: 'Mfd. & Pkd. By:',
    text: 'Mfd. & Pkd. By: HANUMAN FASHION, #41, 1st Main, Prakruthi Layout, Bengaluru Rural, Karnataka - 560073.',
    x: 8,
    y: 192,
    width: 334,
    height: 22,
    fontSize: 8.4,
    fontWeight: 'normal',
    textAlign: 'center',
    color: '#000000'
  },
  {
    id: 'el-complaints',
    type: 'text',
    label: 'Complaints Contact',
    text: 'Complaints: +91 80 61561999 | ccmanager@myntra.com',
    x: 8,
    y: 226,
    width: 224,
    height: 15,
    fontSize: 8.1,
    fontWeight: 'normal',
    textAlign: 'left',
    color: '#000000'
  },
  {
    id: 'el-lot-code',
    type: 'field',
    fieldKey: 'lotCode',
    label: 'Underlined Lot Code',
    text: '{{lotCode}}',
    x: 234,
    y: 226,
    width: 108,
    height: 15,
    fontSize: 8.2,
    fontWeight: 'normal',
    textAlign: 'right',
    underline: true,
    color: '#000000'
  }
];

const FIELD_PRESETS = [
  { label: 'BRAND', type: 'field', fieldKey: 'brand', text: 'BRAND: {{brand}}', fontSize: 9, fontWeight: 'bold' },
  { label: 'ARTICLE', type: 'field', fieldKey: 'skuCode', text: 'ARTICLE: {{skuCode}}', fontSize: 8, fontWeight: 'bold' },
  { label: 'PRODUCT', type: 'field', fieldKey: 'articleType', text: 'PRODUCT: {{articleType}}', fontSize: 7.5, fontWeight: 'normal' },
  { label: 'SIZE', type: 'field', fieldKey: 'size', text: 'SIZE: {{size}}', fontSize: 9, fontWeight: 'bold' },
  { label: 'COLOUR', type: 'field', fieldKey: 'sellerSkuCode', text: 'COLOUR: {{styleCode}}-{{colour}}', fontSize: 7.5, fontWeight: 'normal' },
  { label: 'QTY', type: 'text', fieldKey: '', text: 'QTY: 01 U', fontSize: 7.5, fontWeight: 'normal' },
  { label: 'ORIGIN', type: 'text', fieldKey: '', text: 'ORIGIN: INDIA', fontSize: 7.5, fontWeight: 'normal' },
  { label: 'MRP (Incl. Taxes)', type: 'field', fieldKey: 'mrp', text: 'MRP (Incl. Taxes): ₹{{mrp}}', fontSize: 9, fontWeight: 'bold' },
  { label: 'D&M BY', type: 'text', fieldKey: '', text: 'D&M BY: HANUMAN FASHION, Bengaluru - 560103', fontSize: 6.5, fontWeight: 'bold' },
  { label: 'CUSTOMER CARE', type: 'text', fieldKey: '', text: 'CUSTOMER CARE: +91-80-61561999', fontSize: 6.5, fontWeight: 'normal' },
  { label: 'EMAIL', type: 'text', fieldKey: '', text: 'EMAIL: ccmanager@myntra.com', fontSize: 6.5, fontWeight: 'normal' },
  { label: 'Barcode (1D)', type: 'barcode', fieldKey: 'barcodeValue', text: '{{barcodeValue}}', barcodeType: 'CODE128', width: 240, height: 62 },
  { label: 'Custom Text', type: 'text', fieldKey: '', text: 'CUSTOM TEXT', fontSize: 8, fontWeight: 'normal' }
];

function formatCompleteVan(sku) {
  const base = sku || {};
  const raw = String(base.van || base.sellerSkuCode || '').trim();
  if (!raw) {
    if (base.styleCode && base.colour) return `${base.styleCode}-${base.colour}`;
    return base.colour || '';
  }
  const size = String(base.size || '').trim();
  if (size && raw.toUpperCase().endsWith(`-${size.toUpperCase()}`)) {
    return raw.slice(0, raw.length - size.length - 1);
  }
  return raw;
}

function getManufacturerByBrand(brand, explicitMfdBy = '') {
  const override = String(explicitMfdBy || '').trim();
  if (override) return override;
  const normalized = String(brand || '').trim().toUpperCase().replace(/\s*&\s*/g, '&').replace(/\s+/g, ' ');
  if (normalized === 'CARBONN CLOTH' || normalized === 'CARBON CLOTH') return 'CR CREATION';
  if (normalized === 'HERE&NOW' || normalized === 'ROUGH&READY') return 'MARUTHI FASHION';
  if (normalized === 'MODA RAPIDO') return 'STAR FASHION';
  return 'HANUMAN FASHION';
}

function resolvePreviewText(raw, sku, extras = {}) {
  const base = sku || {};
  const completeVan = formatCompleteVan(base);
  const mfdName = getManufacturerByBrand(base.brand || extras.brand, extras.mfdBy || base.mfdBy);
  const map = {
    '{{brand}}': base.brand || '',
    '{{styleCode}}': base.styleCode || '',
    '{{styleId}}': base.styleId || '',
    '{{styleName}}': base.styleRef?.styleName || base.styleCode || '',
    '{{articleType}}': base.styleRef?.articleType || 'TROUSERS',
    '{{colour}}': completeVan,
    '{{size}}': base.size || '',
    '{{colourSize}}': `${completeVan} | ${base.size || ''}`,
    '{{mrp}}': base.mrp ? Number(base.mrp).toFixed(2) : '0.00',
    '{{skuCode}}': base.skuCode || '',
    '{{sellerSkuCode}}': base.sellerSkuCode || base.skuCode || '',
    '{{van}}': completeVan,
    '{{barcodeValue}}': base.barcodeValue || base.skuCode || '',
    '{{code13}}': extras.code13 ?? '',
    '{{lotNumber}}': extras.lotNumber ?? '',
    '{{lotCode}}': `${extras.labelCode || ''}${extras.lotNumber || ''}`,
    '{{mfdBy}}': mfdName
  };
  let out = String(raw || '');
  if (/mfd\.?\s*&?\s*pkd\.?\s*by:/i.test(out) && /hanuman fashion/i.test(out)) {
    out = out.replace(/hanuman fashion/gi, mfdName);
  }
  if (!sku && !out.includes('{{code13}}') && !out.includes('{{lotNumber}}') && !out.includes('{{lotCode}}') && !out.includes('{{mfdBy}}')) return out;
  for (const [k, v] of Object.entries(map)) out = out.split(k).join(String(v));
  return out;
}

function formatLotDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-');
  return `${d}-${m}-${y.slice(2)}`;
}

export default function LabelStudioPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [templates, setTemplates] = useState([]);
  const [tplSearch, setTplSearch] = useState('');
  const [mfdByOverride, setMfdByOverride] = useState('');
  const [activeTpl, setActiveTpl] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const selectedElId = selectedIds[0] || null;
  const [hoveredId, setHoveredId] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [dragStartPos, setDragStartPos] = useState({ x: 0, y: 0 });
  const [dragInitialEls, setDragInitialEls] = useState([]);
  const [resizingId, setResizingId] = useState(null);
  const [resizeStart, setResizeStart] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const [alignGuides, setAlignGuides] = useState({ x: null, y: null });
  const [clipboardEls, setClipboardEls] = useState([]);
  const [historyPast, setHistoryPast] = useState([]);
  const [historyFuture, setHistoryFuture] = useState([]);
  const dragMovedRef = useRef(false);

  // 13-Digit Code & Lot Number Management
  const todayIso = new Date().toISOString().slice(0, 10);
  const [code13, setCode13] = useState('1234567890123');
  const [lotDate, setLotDate] = useState(todayIso);
  const [lNumbers, setLNumbers] = useState(['L-111', 'L-112', 'L-113']);
  const [selectedLNumber, setSelectedLNumber] = useState('L-111');
  const [newLNumber, setNewLNumber] = useState('');
  const [lotNumber, setLotNumber] = useState(`-${formatLotDate(todayIso)}-L-111`);
  const [recentLots, setRecentLots] = useState([]);
  const [manualLotEdit, setManualLotEdit] = useState(false);

  const [sampleSkuQuery, setSampleSkuQuery] = useState(searchParams.get('sku') || '');
  const [sampleSku, setSampleSku] = useState(null);
  const [skuLoading, setSkuLoading] = useState(false);
  const [printers, setPrinters] = useState([]);
  const [systemPrinters, setSystemPrinters] = useState([]);
  const [systemPrinterName, setSystemPrinterName] = useState('TVSE ILP 5210(TSPL)');
  const [printTarget, setPrintTarget] = useState('direct_driver');
  const [printerId, setPrinterId] = useState('');
  const [printerPosition, setPrinterPosition] = useState('TVSE ILP 5210 (TSPL)');
  const [outputFormat, setOutputFormat] = useState('Printer Commands');
  const [agentStatus, setAgentStatus] = useState({ online: false, lastSeen: null });
  const [activeAgentJob, setActiveAgentJob] = useState(null);
  const [darkness, setDarkness] = useState(18);
  const [speed, setSpeed] = useState(8);
  const [savingPrinter, setSavingPrinter] = useState(false);
  const [barcodeValidation, setBarcodeValidation] = useState(null);
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });
  const [tsplPreview, setTsplPreview] = useState('');
  const [bulkQueue, setBulkQueue] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('bulk') === '1') {
        const rawBulk = sessionStorage.getItem('labelStudioBulkQueue');
        if (rawBulk) {
          const parsed = JSON.parse(rawBulk);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
    } catch {}
    return [];
  });
  const [printProgress, setPrintProgress] = useState({ active: false, current: 0, total: 0, stopped: false });
  const stopPrintRef = useRef(false);
  const abortControllerRef = useRef(null);

  // Modals: Print Dialog, Label Setup, Print Preview, Help
  const [printDialogOpen, setPrintDialogOpen] = useState(false);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // Print Dialog State (matching LabelShop reference)
  const [printToFile, setPrintToFile] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [copyCount, setCopyCount] = useState(1);
  const [updateDataAfterPrint, setUpdateDataAfterPrint] = useState(false);
  const [rotate180, setRotate180] = useState(false);
  const [labelCode, setLabelCode] = useState('');
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    api.get('/printers/system').then((r) => {
      const sys = r.data.systemPrinters || [];
      setSystemPrinters(sys);
      const tspl =
        sys.find((s) => /TVSE|TSC|TSPL|ZENPERT/i.test(s.Name || s.DriverName) && /^\d{1,3}(\.\d{1,3}){3}$|^USB/i.test(s.PortName || '')) ||
        sys.find((s) => /TVSE|TSC|TSPL|ZENPERT/i.test(s.Name || s.DriverName)) ||
        sys[0];
      if (tspl?.Name) setSystemPrinterName(tspl.Name);
    }).catch(() => { });

    cachedGet('/printers').then((data) => {
      const list = data.printers || [];
      setPrinters(list);
      const def = list.find((p) => p.name?.includes('TSC')) || list.find((p) => p.isDefault) || list[0];
      if (def) {
        setPrinterId(def._id);
        if (def.position) setPrinterPosition(def.position);
        if (def.outputFormat) setOutputFormat(def.outputFormat);
        setDarkness(def.darkness ?? 18);
        setSpeed(def.speed ?? 8);
      }
    }).catch(() => { });

    const initTplId = searchParams.get('templateId');
    if (initTplId) {
      api.get(`/labels/templates/${initTplId}`).then((r) => {
        const tpl = r.data.template;
        if (tpl) {
          const cleaned = stripQrElements(tpl.elements);
          setActiveTpl({
            ...tpl,
            elements: cleaned.length >= 10 ? cleaned : COMPACT_70X50_ELEMENTS
          });
        }
      }).catch(() => { });
    }

    const labelCodeParam = searchParams.get('labelCode');
    if (labelCodeParam) {
      setLabelCode(labelCodeParam.toUpperCase());
    }

    const skuParam = searchParams.get('sku');
    const styleCodeParam = searchParams.get('styleCode');
    const brandParam = searchParams.get('brand');
    const mfdByParam = searchParams.get('mfdBy') || '';
    const qtyParam = Number(searchParams.get('qty'));
    const autoPrint = searchParams.get('print') === '1' || searchParams.get('print') === 'true';

    if (mfdByParam) {
      setMfdByOverride(mfdByParam);
    }

    if (qtyParam >= 1) {
      setQuantity(qtyParam);
    }

    if (searchParams.get('bulk') === '1') {
      try {
        const rawBulk = sessionStorage.getItem('labelStudioBulkQueue');
        if (rawBulk) {
          const parsedBulk = JSON.parse(rawBulk);
          if (Array.isArray(parsedBulk) && parsedBulk.length > 0) {
            setBulkQueue(parsedBulk);
          }
        }
      } catch {}
    }

    setSkuLoading(true);
    api.get('/catalog/skus', {
      params: {
        q: skuParam || styleCodeParam || undefined,
        styleCode: styleCodeParam || undefined,
        brand: brandParam || undefined,
        limit: 1,
      },
    })
      .then((r) => {
        if (r.data.skus?.[0]) {
          setSampleSku(r.data.skus[0]);
          if (skuParam || styleCodeParam) {
            setSampleSkuQuery(r.data.skus[0].skuCode || skuParam || styleCodeParam);
          }
        } else if (brandParam) {
          setSampleSku({ brand: brandParam, mfdBy: mfdByParam });
        }
        if (autoPrint) {
          setPrintDialogOpen(true);
        }
      })
      .catch(() => { })
      .finally(() => setSkuLoading(false));

    api.get('/labels/lots')
      .then((r) => {
        const list = r.data.lNumbers?.length ? r.data.lNumbers : ['L-111', 'L-112', 'L-113'];
        setLNumbers(list);
        setSelectedLNumber(list[0]);
        if (r.data.recentLots) setRecentLots(r.data.recentLots);
        if (r.data.lastCode13 && /^\d{13}$/.test(r.data.lastCode13)) setCode13(r.data.lastCode13);
        if (r.data.lastLotNumber) setLotNumber(r.data.lastLotNumber);
      })
      .catch(() => { });

    const fetchAgentStatus = () => {
      api.get('/print-agent/status')
        .then((r) => setAgentStatus(r.data || { online: false, lastSeen: null }))
        .catch(() => {});
    };
    fetchAgentStatus();
    const agentTimer = setInterval(fetchAgentStatus, 15000);
    return () => clearInterval(agentTimer);
  }, []);

  useEffect(() => {
    if (!activeAgentJob?._id) return;
    if (activeAgentJob.status === 'printed' || activeAgentJob.status === 'failed') return;

    const timer = setInterval(async () => {
      try {
        const res = await api.get(`/print-agent/jobs/${activeAgentJob._id}`);
        const job = res.data?.job;
        if (!job) return;
        setActiveAgentJob(job);
        if (job.status === 'printing') {
          setStatusMsg({ type: 'success', text: `Printing "${job.labelName}" on TVSE ILP 5210 (TSPL)...` });
        } else if (job.status === 'printed') {
          setStatusMsg({ type: 'success', text: `Printed "${job.labelName}" ✅` });
          sessionStorage.removeItem('labelStudioBulkQueue');
        } else if (job.status === 'failed') {
          setStatusMsg({ type: 'error', text: `Failed ❌: ${job.errorMessage || 'Printer error'}` });
        }
      } catch {
        // ignore transient poll errors
      }
    }, 1500);

    return () => clearInterval(timer);
  }, [activeAgentJob?._id, activeAgentJob?.status]);

  useEffect(() => {
    if (!manualLotEdit && lotDate && selectedLNumber) {
      setLotNumber(`-${formatLotDate(lotDate)}-${selectedLNumber}`);
    }
  }, [lotDate, selectedLNumber, manualLotEdit]);

  useEffect(() => {
    api.get('/labels/templates', { params: { q: tplSearch || undefined, limit: 25 } })
      .then((r) => {
        const list = r.data.templates || [];
        setTemplates(list);
        if (!activeTpl && list[0]) {
          const def = list.find((t) => t.isDefault) || list[0];
          api.get(`/labels/templates/${def._id}`).then((detailRes) => {
            const full = detailRes.data.template || def;
            const cleaned = stripQrElements(full.elements);
            setActiveTpl({
              ...full,
              labelWidthMm: 70,
              labelHeightMm: 50,
              orientation: 'landscape',
              elements: cleaned.length >= 10 ? cleaned : COMPACT_70X50_ELEMENTS
            });
          }).catch(() => {});
        }
      })
      .catch(() => { });
  }, [tplSearch]);

  const loadSampleSku = async (e) => {
    e.preventDefault();
    setSkuLoading(true);
    try {
      const res = await api.get('/catalog/skus', { params: { q: sampleSkuQuery, limit: 1 } });
      if (res.data.skus?.[0]) {
        setSampleSku(res.data.skus[0]);
        setStatusMsg({ type: 'success', text: `Loaded SKU ${res.data.skus[0].skuCode}` });
      } else {
        setStatusMsg({ type: 'error', text: 'No matching SKU found in MongoDB.' });
      }
    } finally {
      setSkuLoading(false);
    }
  };

  const selectedEl = activeTpl?.elements?.find((el) => el.id === selectedElId) || null;
  const activePrinter = printers.find((p) => p._id === printerId) || {
    name: 'TSC TSPL-N (203 dpi)',
    position: printerPosition,
    resolutionDpi: 203
  };

  const commitElements = (nextElements, recordHistory = true) => {
    setActiveTpl((prev) => {
      if (!prev) return prev;
      if (recordHistory) {
        setHistoryPast((past) => [...past.slice(-29), (prev.elements || []).map((e) => ({ ...e }))]);
        setHistoryFuture([]);
      }
      return { ...prev, elements: nextElements };
    });
  };

  const undo = () => {
    if (historyPast.length === 0 || !activeTpl) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((past) => past.slice(0, -1));
    setHistoryFuture((fut) => [(activeTpl.elements || []).map((e) => ({ ...e })), ...fut.slice(0, 29)]);
    setActiveTpl((prev) => ({ ...prev, elements: previous }));
  };

  const redo = () => {
    if (historyFuture.length === 0 || !activeTpl) return;
    const next = historyFuture[0];
    setHistoryFuture((fut) => fut.slice(1));
    setHistoryPast((past) => [...past.slice(-29), (activeTpl.elements || []).map((e) => ({ ...e }))]);
    setActiveTpl((prev) => ({ ...prev, elements: next }));
  };

  const selectAll = () => {
    if (!activeTpl?.elements) return;
    setSelectedIds(activeTpl.elements.map((el) => el.id));
  };

  const copySelected = () => {
    if (!activeTpl?.elements || selectedIds.length === 0) return;
    const picked = activeTpl.elements.filter((el) => selectedIds.includes(el.id)).map((el) => ({ ...el }));
    setClipboardEls(picked);
    setStatusMsg({ type: 'success', text: `Copied ${picked.length} element(s).` });
  };

  const pasteClipboard = () => {
    if (!activeTpl || clipboardEls.length === 0) return;
    const stamp = Date.now();
    const pasted = clipboardEls.map((el, i) => ({
      ...el,
      id: `el-${stamp}-${i}`,
      x: Math.min(320, (Number(el.x) || 0) + 8),
      y: Math.min(230, (Number(el.y) || 0) + 8)
    }));
    commitElements([...(activeTpl.elements || []), ...pasted]);
    setSelectedIds(pasted.map((el) => el.id));
  };

  const duplicateSelected = () => {
    if (!activeTpl?.elements || selectedIds.length === 0) return;
    const stamp = Date.now();
    const dupes = activeTpl.elements
      .filter((el) => selectedIds.includes(el.id))
      .map((el, i) => ({
        ...el,
        id: `el-${stamp}-${i}`,
        x: Math.min(320, (Number(el.x) || 0) + 8),
        y: Math.min(230, (Number(el.y) || 0) + 8)
      }));
    commitElements([...activeTpl.elements, ...dupes]);
    setSelectedIds(dupes.map((el) => el.id));
  };

  const deleteSelected = () => {
    if (!activeTpl?.elements || selectedIds.length === 0) return;
    commitElements(activeTpl.elements.filter((el) => !selectedIds.includes(el.id)));
    setSelectedIds([]);
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll();
      } else if (ctrl && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelected();
      } else if (ctrl && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (ctrl && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
      } else if (ctrl && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((ctrl && e.key.toLowerCase() === 'y') || (ctrl && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          deleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const saveLotState = async (patch) => {
    try {
      const res = await api.put('/labels/lots', patch);
      if (res.data.lNumbers) setLNumbers(res.data.lNumbers);
      if (res.data.recentLots) setRecentLots(res.data.recentLots);
    } catch { }
  };

  const handleAddLNumber = async () => {
    const val = newLNumber.trim().toUpperCase();
    if (!val) return;
    const next = [...new Set([...lNumbers, val])];
    setLNumbers(next);
    setSelectedLNumber(val);
    setManualLotEdit(false);
    setNewLNumber('');
    await saveLotState({ lNumbers: next });
  };

  const handleEditLNumber = async () => {
    const updated = prompt('Edit selected L-Number:', selectedLNumber);
    if (!updated || !updated.trim()) return;
    const clean = updated.trim().toUpperCase();
    const next = lNumbers.map((l) => (l === selectedLNumber ? clean : l));
    setLNumbers(next);
    setSelectedLNumber(clean);
    setManualLotEdit(false);
    await saveLotState({ lNumbers: next });
  };

  const updateElement = (id, patch, recordHistory = true) => {
    if (!activeTpl) return;
    const next = (activeTpl.elements || []).map((el) => (el.id === id ? { ...el, ...patch } : el));
    commitElements(next, recordHistory);
  };

  const addElement = (preset) => {
    if (!activeTpl) return;
    const newEl = {
      id: `el-${Date.now()}`,
      x: 10,
      y: 12,
      width: preset.width || 200,
      height: preset.height || 13,
      color: '#111111',
      textAlign: 'left',
      showText: true,
      ...preset
    };
    commitElements([...(activeTpl.elements || []), newEl]);
    setSelectedIds([newEl.id]);
  };

  const removeElement = (id) => {
    if (!activeTpl) return;
    commitElements((activeTpl.elements || []).filter((el) => el.id !== id));
    setSelectedIds((prev) => prev.filter((sid) => sid !== id));
  };

  const applyCompact70x50 = () => {
    if (!activeTpl) return;
    setHistoryPast((past) => [...past.slice(-29), (activeTpl.elements || []).map((e) => ({ ...e }))]);
    setHistoryFuture([]);
    setActiveTpl((prev) => ({
      ...prev,
      labelWidthMm: 70,
      labelHeightMm: 50,
      orientation: 'landscape',
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: '#000000',
      elements: COMPACT_70X50_ELEMENTS.map((e) => ({ ...e }))
    }));
    setSelectedIds([]);
    setStatusMsg({ type: 'success', text: 'Applied Approved B&W 70 × 50 mm Garment Label Layout.' });
  };

  const handleSaveTemplate = async () => {
    if (!activeTpl) return;
    try {
      const cleanedTpl = { ...activeTpl, elements: stripQrElements(activeTpl.elements) };
      let res;
      if (!activeTpl.isCustom) {
        const name = prompt('Save custom template as:', `${activeTpl.templateName} (70x50 Compact)`);
        if (!name) return;
        const payload = { ...cleanedTpl, _id: undefined, templateName: name, isDefault: false };
        res = await api.post('/labels/templates', payload);
      } else {
        res = await api.patch(`/labels/templates/${activeTpl._id}`, cleanedTpl);
      }
      setActiveTpl(res.data.template);
      setStatusMsg({ type: 'success', text: 'Template saved to MongoDB!' });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.response?.data?.error || 'Failed to save template' });
    }
  };

  const savePrinterSettings = async () => {
    if (!printerId) {
      setStatusMsg({ type: 'error', text: 'No saved printer profile selected.' });
      return;
    }
    setSavingPrinter(true);
    try {
      const res = await api.patch(`/printers/${printerId}`, {
        darkness: Number(darkness),
        speed: Number(speed),
        resolutionDpi: 203
      });
      const updated = res.data.printer;
      setPrinters((prev) => prev.map((p) => (p._id === updated._id ? updated : p)));
      setStatusMsg({
        type: 'success',
        text: `Saved printer settings: DENSITY ${updated.darkness}, SPEED ${updated.speed} IPS (203 DPI).`
      });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.response?.data?.error || 'Failed to save printer settings' });
    } finally {
      setSavingPrinter(false);
    }
  };

  const handleStopPrint = () => {
    stopPrintRef.current = true;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const executePrint = async (isTest = false, darknessTest = false) => {
    if (skuLoading) {
      setStatusMsg({ type: 'error', text: 'Waiting for SKU to finish loading...' });
      return;
    }
    if (!sampleSku && bulkQueue.length === 0) {
      setStatusMsg({ type: 'error', text: 'Please load a SKU before printing.' });
      return;
    }
    if (previewColourFit.overflow && (bulkQueue.length === 0 || isTest || darknessTest)) {
      setStatusMsg({ type: 'error', text: previewColourFit.error });
      return;
    }
    if (bulkQueue.length > 0 && !isTest && !darknessTest) {
      const bulkOverflow = bulkQueue.find((b) => {
        if (!b?.van && !b?.sellerSkuCode && !b?.colour) return false;
        const bText = colTplEl
          ? resolvePreviewText(colTplEl.text, b, { code13, lotNumber, labelCode, mfdBy: mfdByOverride })
          : `: ${formatCompleteVan(b)}`;
        return layoutColourValue({
          elements: baseRenderElements,
          colourText: bText,
          dpi: activePrinter?.resolutionDpi || 203,
          widthMm: labelW,
          heightMm: labelH,
          baseCanvasW: canvasW,
          baseCanvasH: canvasH
        }).overflow;
      });
      if (bulkOverflow) {
        setStatusMsg({
          type: 'error',
          text: `${bulkOverflow.skuCode || 'SKU'}: Colour "${formatCompleteVan(bulkOverflow)}" does not fit in 2 lines at 6 pt inside the label border. Please shorten it before printing.`
        });
        return;
      }
    }
    if (!activePrinter?.name) {
      setStatusMsg({ type: 'error', text: 'Printer unavailable or disconnected. Check Printer Setup.' });
      return;
    }

    stopPrintRef.current = false;
    setPrinting(true);
    try {
      const reqQty = (isTest || darknessTest) ? 1 : Math.max(1, Number(quantity) || 1);
      const reqCopies = (isTest || darknessTest) ? 1 : Math.max(1, Number(copyCount) || 1);

      const itemsToPrint =
        bulkQueue.length > 0 && !isTest && !darknessTest
          ? bulkQueue.map((b) => ({ skuRef: b.skuRef, quantity: Math.max(1, Number(b.quantity) || 1) }))
          : [{ skuRef: sampleSku._id, quantity: reqQty }];

      const totalToPrint =
        itemsToPrint.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0) * reqCopies;

      const nextRecentLots = lotNumber
        ? [lotNumber, ...recentLots.filter((l) => l !== lotNumber)].slice(0, 20)
        : recentLots;
      if (lotNumber || code13) {
        setRecentLots(nextRecentLots);
        saveLotState({ recentLots: nextRecentLots, lastCode13: code13, lastLotNumber: lotNumber });
      }

      const basePayload = {
        templateId: activeTpl?._id,
        printerId,
        outputFormat: printToFile ? 'tspl' : printTarget === 'pdf' ? 'pdf' : 'tspl',
        isTestPrint: isTest || darknessTest,
        darknessTest,
        densityLevels: [10, 12, 14, 15],
        darkness: Number(darkness),
        speed: Number(speed),
        copies: reqCopies,
        rotate180,
        printToFile,
        printerPosition,
        labelCode,
        code13,
        lotNumber,
        mfdBy: mfdByOverride || undefined,
        elements: activeTpl?.elements,
        labelWidthMm: activeTpl?.labelWidthMm || 70,
        labelHeightMm: activeTpl?.labelHeightMm || 50,
        directPrint: printTarget === 'direct_driver' && !printToFile,
        tsplRawPrint: printTarget === 'direct_driver' && !printToFile,
        systemPrinterName
      };

      setPrintProgress({ active: true, current: totalToPrint, total: totalToPrint, stopped: false });
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const res = await api.post(
        '/labels/print',
        { ...basePayload, items: itemsToPrint },
        { signal: controller.signal }
      );

      const job = res.data.job;
      setTsplPreview(job.tsplCommands || '');
      setPrintProgress({ active: false, current: job.totalLabels || totalToPrint, total: totalToPrint, stopped: false });

      if (printToFile && res.data.tsplDownloadUrl) {
        setStatusMsg({
          type: 'success',
          text: `Saved TSPL file for ${job.totalLabels} label(s).`
        });
        const link = document.createElement('a');
        link.href = resolveAssetUrl(res.data.tsplDownloadUrl);
        link.download = `${job.jobNumber}.prn`;
        link.click();
      } else if (printTarget === 'direct_driver') {
        if (res.data.agentJob) {
          setActiveAgentJob(res.data.agentJob);
          setStatusMsg({
            type: 'success',
            text: `Waiting for office printer... (${res.data.agentJob.labelName})`
          });
        } else {
          setStatusMsg({
            type: 'success',
            text: `Queued ${job.totalLabels} label(s) for office printer!`
          });
        }
      } else if (printTarget === 'browser_dialog') {
        setStatusMsg({
          type: 'success',
          text: `Opened Windows Print Dialog for ${job.totalLabels} label(s) (${labelW}×${labelH}mm).`
        });
        const canvasEl = document.getElementById('threadstock-label-print-target');
        if (canvasEl) {
          const w = window.open('', '_blank', 'width=460,height=340');
          if (w) {
            w.document.write(`<!DOCTYPE html><html><head><title>Print Label</title><style>@page{size:${labelW}mm ${labelH}mm;margin:0;}@media print{html,body{margin:0;padding:0;width:${labelW}mm;height:${labelH}mm;background:#fff;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact;}}body{margin:0;padding:0;width:${labelW}mm;height:${labelH}mm;background:#fff;overflow:hidden;}.print-wrap{width:350px;height:250px;transform-origin:top left;transform:scale(${(labelW * 3.7795275591 / 350).toFixed(4)},${(labelH * 3.7795275591 / 250).toFixed(4)});}</style></head><body><div class="print-wrap">${canvasEl.outerHTML}</div><script>window.onload=()=>{setTimeout(()=>{window.print();window.close();},250);};<\/script></body></html>`);
            w.document.close();
          }
        }
      } else if (job.pdfUrl) {
        setStatusMsg({
          type: 'success',
          text: `PDF generated for ${job.totalLabels} label(s).`
        });
        window.open(resolveAssetUrl(job.pdfUrl), '_blank');
      }

      if (updateDataAfterPrint && !isTest && sampleSku) {
        const nextRes = await api.get('/catalog/skus', { params: { brand: sampleSku.brand, limit: 10 } });
        const list = nextRes.data.skus || [];
        const idx = list.findIndex((s) => s._id === sampleSku._id);
        if (idx >= 0 && list[idx + 1]) {
          setSampleSku(list[idx + 1]);
        }
      }
      setPrintDialogOpen(false);
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED' || stopPrintRef.current) {
        setStatusMsg({
          type: 'warning',
          text: `Printing paused (${printProgress.current} / ${printProgress.total || 1}).`
        });
      } else {
        setStatusMsg({
          type: 'error',
          text: err.response?.data?.error || err.message || 'Print request failed. Please try again.'
        });
      }
    } finally {
      abortControllerRef.current = null;
      setPrinting(false);
      setPrintProgress((prev) => ({ ...prev, active: false }));
    }
  };

  const validateBarcode = async (val, type) => {
    try {
      const res = await api.post('/labels/validate-barcode', { value: val, type });
      setBarcodeValidation(res.data);
    } catch {
      setBarcodeValidation({ valid: false, error: 'Validation error' });
    }
  };

  // Base layout is 350x250 units mapped cleanly to exact labelW x labelH mm (default 70x50mm)
  const labelW = activeTpl?.labelWidthMm || 70;
  const labelH = activeTpl?.labelHeightMm || 50;
  const canvasW = 350;
  const canvasH = 250;

  const baseRenderElements = stripQrElements(activeTpl?.elements || []);
  const colTplEl = baseRenderElements.find((el) => el.id === 'val-col');
  const resolvedColourText = colTplEl
    ? resolvePreviewText(colTplEl.text, sampleSku, { code13, lotNumber, labelCode, mfdBy: mfdByOverride })
    : `: ${formatCompleteVan(sampleSku)}`;
  const previewColourFit = layoutColourValue({
    elements: baseRenderElements,
    colourText: resolvedColourText,
    dpi: activePrinter?.resolutionDpi || 203,
    widthMm: labelW,
    heightMm: labelH,
    baseCanvasW: canvasW,
    baseCanvasH: canvasH
  });
  const shiftedRenderElements = applyColourLayoutShift(baseRenderElements, previewColourFit);

  const renderLabelCanvas = (interactive = true) => (
    <div
      id={interactive ? 'threadstock-label-print-target' : undefined}
      style={{
        width: canvasW,
        height: canvasH,
        fontFamily: '"Arial", "Helvetica", sans-serif',
        background: '#FFFFFF',
        border: '1px solid #D1D5DB',
        borderRadius: 0,
        position: 'relative',
        boxShadow: 'none',
        userSelect: 'none',
        overflow: 'hidden',
        transform: rotate180 ? 'rotate(180deg)' : 'none',
        transition: 'transform 0.2s ease'
      }}
      onMouseDown={() => interactive && setSelectedIds([])}
      onMouseMove={(e) => {
        if (!interactive) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (resizingId) {
          const dx = e.clientX - resizeStart.x;
          const dy = e.clientY - resizeStart.y;
          const nextW = Math.max(18, Math.min(canvasW - 4, Math.round(resizeStart.w + dx)));
          const nextH = Math.max(8, Math.min(canvasH - 4, Math.round(resizeStart.h + dy)));
          updateElement(resizingId, { width: nextW, height: nextH }, false);
          return;
        }
        if (!draggingId) return;
        dragMovedRef.current = true;
        let dx = Math.round(e.clientX - dragStartPos.x);
        let dy = Math.round(e.clientY - dragStartPos.y);

        const primaryInit = dragInitialEls.find((el) => el.id === draggingId);
        let guideX = null;
        let guideY = null;
        if (primaryInit) {
          let candX = Math.max(0, Math.min(canvasW - 12, primaryInit.x + dx));
          let candY = Math.max(0, Math.min(canvasH - 8, primaryInit.y + dy));
          const centerX = Math.round(canvasW / 2 - (primaryInit.width || 0) / 2);
          if (Math.abs(candX - centerX) <= 3) {
            candX = centerX;
            guideX = Math.round(canvasW / 2);
          } else {
            for (const other of (activeTpl?.elements || [])) {
              if (selectedIds.includes(other.id)) continue;
              if (Math.abs(candX - other.x) <= 3) { candX = other.x; guideX = other.x; break; }
            }
          }
          for (const other of (activeTpl?.elements || [])) {
            if (selectedIds.includes(other.id)) continue;
            if (Math.abs(candY - other.y) <= 3) { candY = other.y; guideY = other.y; break; }
          }
          dx = candX - primaryInit.x;
          dy = candY - primaryInit.y;
        }
        setAlignGuides({ x: guideX, y: guideY });

        setActiveTpl((prev) => ({
          ...prev,
          elements: (prev.elements || []).map((el) => {
            const init = dragInitialEls.find((d) => d.id === el.id);
            if (!init) return el;
            return {
              ...el,
              x: Math.max(0, Math.min(canvasW - 12, init.x + dx)),
              y: Math.max(0, Math.min(canvasH - 8, init.y + dy))
            };
          })
        }));
      }}
      onMouseUp={() => {
        if (!interactive) return;
        if (draggingId && dragMovedRef.current && dragInitialEls.length > 0) {
          setHistoryPast((past) => {
            const prevEls = (activeTpl?.elements || []).map((el) => dragInitialEls.find((d) => d.id === el.id) || el);
            return [...past.slice(-29), prevEls];
          });
          setHistoryFuture([]);
        }
        setDraggingId(null);
        setResizingId(null);
        setAlignGuides({ x: null, y: null });
      }}
      onMouseLeave={() => {
        if (!interactive) return;
        setDraggingId(null);
        setResizingId(null);
        setAlignGuides({ x: null, y: null });
      }}
    >
      {interactive && alignGuides.x !== null && (
        <div style={{ position: 'absolute', left: alignGuides.x, top: 0, bottom: 0, width: 1, borderLeft: '1px dashed #2563EB', pointerEvents: 'none', zIndex: 20 }} />
      )}
      {interactive && alignGuides.y !== null && (
        <div style={{ position: 'absolute', top: alignGuides.y, left: 0, right: 0, height: 1, borderTop: '1px dashed #2563EB', pointerEvents: 'none', zIndex: 20 }} />
      )}

      {shiftedRenderElements.map((el) => {
        const isSel = interactive && selectedIds.includes(el.id);
        const isHov = interactive && hoveredId === el.id;
        const resolved = resolvePreviewText(el.text, sampleSku, { code13, lotNumber, labelCode, mfdBy: mfdByOverride });
        if (el.id === 'el-lot-number' && resolved.trim() === 'Lot:') return null;
        const boxWidth = el.id === 'val-col'
          ? Math.max(Number(el.width) || 210, previewColourFit.rightBorderX - (Number(el.x) || 126))
          : el.width;
        return (
          <div
            key={el.id}
            onMouseEnter={() => interactive && setHoveredId(el.id)}
            onMouseLeave={() => interactive && setHoveredId((prev) => (prev === el.id ? null : prev))}
            onMouseDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              let nextSel = selectedIds;
              if (e.shiftKey || e.ctrlKey || e.metaKey) {
                nextSel = selectedIds.includes(el.id)
                  ? selectedIds.filter((id) => id !== el.id)
                  : [...selectedIds, el.id];
                setSelectedIds(nextSel);
              } else if (!selectedIds.includes(el.id)) {
                nextSel = [el.id];
                setSelectedIds(nextSel);
              }
              dragMovedRef.current = false;
              setDraggingId(el.id);
              setDragStartPos({ x: e.clientX, y: e.clientY });
              setDragInitialEls(
                (activeTpl?.elements || [])
                  .filter((item) => nextSel.includes(item.id))
                  .map((item) => ({ ...item }))
              );
            }}
            style={{
              position: 'absolute',
              left: el.x,
              top: el.y,
              width: boxWidth,
              height: el.type === 'barcode' || el.type === 'rect' || el.type === 'line' ? el.height : 'auto',
              cursor: interactive ? 'move' : 'default',
              outline: isSel ? '1.5px dashed #2563EB' : isHov ? '1px dotted #93C5FD' : 'none',
              padding: 0
            }}
          >
            {(isSel || isHov) && (
              <div
                title="Drag element"
                style={{
                  position: 'absolute',
                  left: -11,
                  top: 0,
                  width: 11,
                  height: 14,
                  background: isSel ? '#2563EB' : '#64748B',
                  color: '#FFFFFF',
                  borderRadius: '2px 0 0 2px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'grab',
                  zIndex: 15
                }}
              >
                <GripVertical size={9} />
              </div>
            )}
            {isSel && (
              <div
                title="Resize element"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setResizingId(el.id);
                  setResizeStart({ x: e.clientX, y: e.clientY, w: el.width || 100, h: el.height || 14 });
                }}
                style={{
                  position: 'absolute',
                  right: -4,
                  bottom: -4,
                  width: 7,
                  height: 7,
                  background: '#2563EB',
                  border: '1px solid #FFFFFF',
                  cursor: 'nwse-resize',
                  zIndex: 16
                }}
              />
            )}
            {el.type === 'barcode' ? (
              <BarcodeCanvas
                value={resolved || '8901234567890'}
                type={el.barcodeType || 'CODE128'}
                width={el.width}
                height={el.height}
                showText={el.showText !== false}
              />
            ) : el.type === 'rect' ? (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  border: '1.5px solid #000000',
                  background: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#000000',
                  letterSpacing: '0.04em'
                }}
              >
                {(el.id === 'el-empty-box' || el.id === 'ap-empty-box' || (el.label || '').toLowerCase().includes('box')) ? labelCode : ''}
              </div>
            ) : el.type === 'line' ? (
              <div style={{ width: '100%', height: el.height || 1.5, background: el.color || '#000000' }} />
            ) : el.id === 'val-col' ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  color: previewColourFit.overflow ? '#BE123C' : (el.color || '#000000'),
                  textAlign: 'left'
                }}
              >
                {previewColourFit.prefixText && (
                  <span
                    style={{
                      fontSize: previewColourFit.baseFontSizeUnits,
                      fontWeight: el.fontWeight || 'bold',
                      lineHeight: 1.18,
                      whiteSpace: 'pre',
                      flexShrink: 0
                    }}
                  >
                    {previewColourFit.prefixText}
                  </span>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  {previewColourFit.lines.map((lineText, idx) => (
                    <div
                      key={idx}
                      style={{
                        fontSize: previewColourFit.fontSizeUnits,
                        fontWeight: el.fontWeight || 'bold',
                        lineHeight: previewColourFit.isTwoLine ? `${previewColourFit.lineStepUnits}px` : 1.18,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {lineText}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              (() => {
                const baseSize = Number(el.fontSize) || 7.5;
                const isSingleLineVal = typeof el.id === 'string' && el.id.startsWith('val-') && el.id !== 'val-mrp';
                let fittedSize = baseSize;
                if (isSingleLineVal && resolved) {
                  const maxW = Math.max(80, Math.min(Number(el.width) || 210, 342 - (Number(el.x) || 0)));
                  const charFactor = el.fontWeight === 'bold' || el.id === 'val-brand' || el.id === 'val-size' ? 0.68 : 0.57;
                  const estW = resolved.length * baseSize * charFactor;
                  if (estW > maxW) {
                    fittedSize = Math.max(6.5, Number((baseSize * (maxW / estW)).toFixed(2)));
                  }
                }
                return (
                  <div
                    style={{
                      fontSize: fittedSize,
                      fontWeight: el.fontWeight || 'normal',
                      textAlign: el.textAlign || 'left',
                      textDecoration: el.underline ? 'underline' : 'none',
                      color: el.color || '#000000',
                      lineHeight: 1.18,
                      whiteSpace: isSingleLineVal ? 'nowrap' : 'normal',
                      wordBreak: 'break-word'
                    }}
                  >
                    {el.boldPrefix && resolved.startsWith(el.boldPrefix) ? (
                      <>
                        <strong style={{ fontWeight: 'bold' }}>{el.boldPrefix}</strong>
                        {resolved.slice(el.boldPrefix.length)}
                      </>
                    ) : (
                      resolved
                    )}
                  </div>
                );
              })()
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">Smart Label Design &amp; TSPL Engine</div>
          <h1 className="editorial-title">Label Studio</h1>
          <p className="editorial-subtitle">
            70 × 50 mm Landscape thermal label designer, horizontal barcode engine, and TSC/TVSE printer control.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className={`badge ${agentStatus.online ? 'badge-success' : 'badge-danger'}`}>
            Printer Agent: {agentStatus.online ? 'Online' : 'Offline'}
          </span>
          <button className="btn btn-outline btn-sm" onClick={applyCompact70x50}>
            Compact 70×50mm Layout
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => setPreviewModalOpen(true)}>
            <Eye size={14} /> Print Preview
          </button>
          {activeTpl?.lsdxStoredPath && (
            <a href={resolveAssetUrl(`/api/labels/templates/${activeTpl._id}/download-lsdx?token=${localStorage.getItem('threadstock_token')}`)} className="btn btn-outline btn-sm">
              <Download size={14} /> .LSDX
            </a>
          )}
          {user?.role === 'admin' && (
            <button className="btn btn-outline btn-sm" onClick={handleSaveTemplate}>
              <Save size={14} /> Save
            </button>
          )}
          <button className="btn btn-outline btn-sm" onClick={() => executePrint(true)} disabled={printing || previewColourFit.overflow}>
            Test Print
          </button>
          <button className="btn btn-blue btn-sm" onClick={() => setPrintDialogOpen(true)} disabled={previewColourFit.overflow && bulkQueue.length === 0}>
            <Printer size={14} /> Print...
          </button>
        </div>
      </div>

      {statusMsg.text && (
        <div
          className="card card-pad"
          style={{
            marginBottom: 16,
            padding: '10px 16px',
            background: statusMsg.type === 'error' ? 'rgba(190,18,60,0.08)' : 'var(--accent-blue-soft)',
            color: statusMsg.type === 'error' ? 'var(--status-danger)' : 'var(--accent-blue)',
            fontWeight: 600,
            fontSize: 13
          }}
        >
          {statusMsg.text}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '275px 1fr 310px', gap: 18, alignItems: 'start' }}>
        {/* Left: Templates & Simplified Fields */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card card-pad">
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Templates (LSDX &amp; Custom)</h3>
            <input
              className="input"
              style={{ width: '100%', marginBottom: 10 }}
              placeholder="Search templates..."
              value={tplSearch}
              onChange={(e) => setTplSearch(e.target.value)}
            />
            <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {templates.map((t) => (
                <div
                  key={t._id}
                  onClick={() => {
                    api.get(`/labels/templates/${t._id}`)
                      .then((res) => {
                        const full = res.data.template || t;
                        const cleaned = stripQrElements(full.elements);
                        setActiveTpl({
                          ...full,
                          labelWidthMm: 70,
                          labelHeightMm: 50,
                          orientation: 'landscape',
                          elements: cleaned.length >= 10 ? cleaned : COMPACT_70X50_ELEMENTS
                        });
                      })
                      .catch(() => {});
                    setSelectedIds([]);
                    if (!sampleSku && (t.skuCode || t.styleCode)) {
                      api.get('/catalog/skus', { params: { q: t.skuCode || t.styleCode, limit: 1 } })
                        .then((r) => {
                          if (r.data.skus?.[0]) {
                            setSampleSku(r.data.skus[0]);
                            setSampleSkuQuery(r.data.skus[0].skuCode || '');
                          }
                        })
                        .catch(() => {});
                    }
                  }}
                  style={{
                    padding: '8px 10px', borderRadius: 6, cursor: 'pointer', fontSize: 12,
                    border: activeTpl?._id === t._id ? '1px solid var(--accent-blue)' : '1px solid var(--border-subtle)',
                    background: activeTpl?._id === t._id ? 'var(--accent-blue-soft)' : '#FAF9F5'
                  }}
                >
                  <div style={{ fontWeight: 600 }}>{t.templateName}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {t.brand} • 70×50mm • {t.isCustom ? 'Custom' : 'LSDX'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Lot Number Management */}
          <div className="card card-pad">
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Lot Number Management</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
              <div>
                <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 2 }}>Date</label>
                <input
                  type="date"
                  className="input"
                  style={{ width: '100%' }}
                  value={lotDate}
                  onChange={(e) => { setLotDate(e.target.value); setManualLotEdit(false); }}
                />
              </div>
              <div>
                <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 2 }}>L-Number</label>
                <div style={{ display: 'flex', gap: 4 }}>
                  <select
                    className="select"
                    style={{ flex: 1 }}
                    value={selectedLNumber}
                    onChange={(e) => { setSelectedLNumber(e.target.value); setManualLotEdit(false); }}
                  >
                    {lNumbers.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                  <button type="button" className="btn btn-outline btn-sm" title="Edit L-Number" onClick={handleEditLNumber}>
                    <Edit2 size={12} />
                  </button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="Add L-Number (e.g. L-114)"
                  value={newLNumber}
                  onChange={(e) => setNewLNumber(e.target.value)}
                />
                <button type="button" className="btn btn-outline btn-sm" onClick={handleAddLNumber}>
                  <Plus size={12} />
                </button>
              </div>
              <div>
                <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 2 }}>Final Lot Number (Editable)</label>
                <input
                  className="input mono"
                  style={{ width: '100%' }}
                  value={lotNumber}
                  onChange={(e) => { setLotNumber(e.target.value); setManualLotEdit(true); }}
                />
              </div>
              {recentLots.length > 0 && (
                <div>
                  <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 4 }}>Saved Lot Numbers</label>
                  <select
                    className="select mono"
                    style={{ width: '100%', fontSize: 11 }}
                    value=""
                    onChange={(e) => { if (e.target.value) { setLotNumber(e.target.value); setManualLotEdit(true); } }}
                  >
                    <option value="">Select saved lot...</option>
                    {recentLots.map((rl) => <option key={rl} value={rl}>{rl}</option>)}
                  </select>
                </div>
              )}
            </div>
          </div>

          <div className="card card-pad">
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Add Label Fields</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {FIELD_PRESETS.map((p) => (
                <button key={p.label} className="btn btn-outline btn-sm" style={{ justifyContent: 'flex-start', fontSize: 11 }} onClick={() => addElement(p)}>
                  <Plus size={11} /> {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Center: Live 70x50mm Horizontal Canvas */}
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
          <form onSubmit={loadSampleSku} style={{ display: 'flex', gap: 8, width: '100%' }}>
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="Load SKU (e.g. RDSTTRSR126752380 or CNNHSHRT88093750)..."
              value={sampleSkuQuery}
              onChange={(e) => setSampleSkuQuery(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">Load SKU</button>
          </form>

          {activeTpl && (
            <>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', width: '100%', justifyContent: 'center', padding: '6px 8px', background: '#FAF9F5', borderRadius: 6, border: '1px solid var(--border-subtle)' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={undo} disabled={historyPast.length === 0} title="Undo (Ctrl+Z)"><Undo2 size={12} /> Undo</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={redo} disabled={historyFuture.length === 0} title="Redo (Ctrl+Y)"><Redo2 size={12} /> Redo</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={selectAll} title="Select All (Ctrl+A)">Select All</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={copySelected} disabled={selectedIds.length === 0} title="Copy (Ctrl+C)"><Copy size={12} /></button>
                <button type="button" className="btn btn-outline btn-sm" onClick={pasteClipboard} disabled={clipboardEls.length === 0} title="Paste (Ctrl+V)"><ClipboardPaste size={12} /></button>
                <button type="button" className="btn btn-outline btn-sm" onClick={duplicateSelected} disabled={selectedIds.length === 0} title="Duplicate (Ctrl+D)">Duplicate</button>
                <button type="button" className="btn btn-outline btn-sm" style={{ color: 'var(--status-danger)' }} onClick={deleteSelected} disabled={selectedIds.length === 0} title="Delete (Del)"><Trash2 size={12} /></button>
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <span>Printable Area: <strong>{labelW}.00 × {labelH}.00 mm [Col:1]</strong></span>
                <span>Orientation: <strong>Landscape</strong></span>
                <span>Printer: <strong>{activePrinter.name}</strong></span>
                {selectedIds.length > 1 && <span>Selected: <strong>{selectedIds.length} items</strong></span>}
              </div>

              {previewColourFit.overflow && (
                <div
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'rgba(190,18,60,0.1)',
                    border: '1px solid rgba(190,18,60,0.3)',
                    color: '#9F1239',
                    fontSize: 12.5,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8
                  }}
                >
                  <AlertTriangle size={16} />
                  <span>{previewColourFit.error}</span>
                </div>
              )}

              <div>
                {renderLabelCanvas(true)}
              </div>
            </>
          )}

          {tsplPreview && (
            <div style={{ width: '100%', marginTop: 4 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                <Code size={13} /> TSPL2 PRINTER COMMANDS ({printerPosition})
              </div>
              <pre className="mono" style={{ background: '#141517', color: '#E5E7EB', padding: 12, borderRadius: 8, fontSize: 11, overflowX: 'auto', maxHeight: 150 }}>
                {tsplPreview}
              </pre>
            </div>
          )}
        </div>

        {/* Right: Printer Config & Element Inspector */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card card-pad">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700 }}>Printer Configuration</h3>
              <button className="btn btn-outline btn-sm" onClick={() => setSetupModalOpen(true)}>
                <Sliders size={12} /> Setup
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 12.5 }}>
              <div>
                <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Printer Name</label>
                <select className="select" style={{ width: '100%' }} value={printerId} onChange={(e) => setPrinterId(e.target.value)}>
                  {printers.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Printer Position</label>
                <input className="input" style={{ width: '100%' }} value={printerPosition} onChange={(e) => setPrinterPosition(e.target.value)} />
              </div>
              <div>
                <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Label Code (Bottom-Right Box)</label>
                <select className="select" style={{ width: '100%' }} value={labelCode} onChange={(e) => setLabelCode(e.target.value)}>
                  <option value="">None (Empty Box)</option>
                  <option value="RK">RK</option>
                  <option value="SL">SL</option>
                  <option value="NS">NS</option>
                  <option value="JM">JM</option>
                  <option value="GR">GR</option>
                  <option value="OL">OL</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Output Format</label>
                <select className="select" style={{ width: '100%' }} value={outputFormat} onChange={(e) => setOutputFormat(e.target.value)}>
                  <option value="Printer Commands">Printer Commands (TSPL)</option>
                  <option value="PDF 70x50mm">Exact 70×50mm PDF</option>
                  <option value="Print to File">Print to File (.PRN)</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Width (mm)</label>
                  <input type="number" className="input" style={{ width: '100%' }} value={labelW} onChange={(e) => setActiveTpl((p) => ({ ...p, labelWidthMm: Number(e.target.value) }))} />
                </div>
                <div>
                  <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Height (mm)</label>
                  <input type="number" className="input" style={{ width: '100%' }} value={labelH} onChange={(e) => setActiveTpl((p) => ({ ...p, labelHeightMm: Number(e.target.value) }))} />
                </div>
              </div>
            </div>
          </div>

          {selectedEl ? (
            <div className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h3 style={{ fontSize: 14, fontWeight: 700 }}>Field Properties</h3>
                <button className="btn btn-sm btn-outline" style={{ color: 'var(--status-danger)' }} onClick={() => removeElement(selectedEl.id)}>
                  <Trash2 size={13} />
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5 }}>
                <div>
                  <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Text / Data Binding</label>
                  <input className="input" style={{ width: '100%' }} value={selectedEl.text} onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })} />
                </div>

                {selectedEl.type === 'barcode' && (
                  <>
                    <div>
                      <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Barcode Format</label>
                      <select
                        className="select"
                        style={{ width: '100%' }}
                        value={selectedEl.barcodeType || 'CODE128'}
                        onChange={(e) => {
                          updateElement(selectedEl.id, { barcodeType: e.target.value });
                          validateBarcode(resolvePreviewText(selectedEl.text, sampleSku), e.target.value);
                        }}
                      >
                        <option value="CODE128">Code 128 (Horizontal)</option>
                        <option value="EAN13">EAN-13 (12-13 digits)</option>
                        <option value="EAN8">EAN-8 (7-8 digits)</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => validateBarcode(resolvePreviewText(selectedEl.text, sampleSku), selectedEl.barcodeType || 'CODE128')}
                    >
                      Validate Barcode
                    </button>
                    {barcodeValidation && (
                      <div style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5, color: barcodeValidation.valid ? 'var(--status-success)' : 'var(--status-danger)' }}>
                        {barcodeValidation.valid ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                        {barcodeValidation.valid ? `Valid ${barcodeValidation.type}` : barcodeValidation.error}
                      </div>
                    )}
                  </>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>X (px)</label>
                    <input type="number" className="input" style={{ width: '100%' }} value={selectedEl.x} onChange={(e) => updateElement(selectedEl.id, { x: Number(e.target.value) })} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Y (px)</label>
                    <input type="number" className="input" style={{ width: '100%' }} value={selectedEl.y} onChange={(e) => updateElement(selectedEl.id, { y: Number(e.target.value) })} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Width (px)</label>
                    <input type="number" className="input" style={{ width: '100%' }} value={selectedEl.width} onChange={(e) => updateElement(selectedEl.id, { width: Number(e.target.value) })} />
                  </div>
                  <div>
                    <label style={{ display: 'block', color: 'var(--text-muted)', marginBottom: 3 }}>Font / Height</label>
                    <input
                      type="number"
                      className="input"
                      style={{ width: '100%' }}
                      value={selectedEl.type === 'barcode' ? selectedEl.height : (selectedEl.fontSize || 8)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (selectedEl.type === 'barcode') updateElement(selectedEl.id, { height: v });
                        else updateElement(selectedEl.id, { fontSize: v });
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${selectedEl.fontWeight === 'bold' ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => updateElement(selectedEl.id, { fontWeight: selectedEl.fontWeight === 'bold' ? 'normal' : 'bold' })}
                  >
                    Bold
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${selectedEl.underline ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => updateElement(selectedEl.id, { underline: !selectedEl.underline })}
                  >
                    <u>U</u>
                  </button>
                  <select className="select" value={selectedEl.textAlign || 'left'} onChange={(e) => updateElement(selectedEl.id, { textAlign: e.target.value })}>
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
              </div>
            </div>
          ) : (
            <div className="card card-pad" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Click any field or barcode on the 70 × 50 mm label to drag, resize, or edit its text and alignment.
            </div>
          )}
        </div>
      </div>

      {/* LabelShop-Style Print Dialog */}
      {printDialogOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(20,21,23,0.6)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="card" style={{ width: '100%', maxWidth: 480, padding: 22 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 10 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>Print</h3>
              <button className="btn btn-sm btn-outline" onClick={() => setPrintDialogOpen(false)}><X size={14} /></button>
            </div>

            {/* Printer Group */}
            <fieldset style={{ border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 14, marginBottom: 14 }}>
              <legend style={{ fontSize: 12, fontWeight: 700, padding: '0 6px' }}>Printer</legend>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 2 }}>Installed Windows Printer Driver:</label>
                    <select className="select" style={{ width: '100%' }} value={systemPrinterName} onChange={(e) => setSystemPrinterName(e.target.value)}>
                      {systemPrinters.length > 0 ? (
                        systemPrinters.map((sp) => (
                          <option key={sp.Name} value={sp.Name}>{sp.Name} [{sp.PortName}]</option>
                        ))
                      ) : (
                        <option value={systemPrinterName}>{systemPrinterName}</option>
                      )}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 2 }}>Output Method:</label>
                    <select className="select" style={{ width: '100%' }} value={printTarget} onChange={(e) => setPrintTarget(e.target.value)}>
                      <option value="direct_driver">Direct to Printer Driver (Raw TSPL)</option>
                      <option value="browser_dialog">Windows Print Dialog (70×50mm, No PDF)</option>
                      <option value="pdf">Export PDF (70×50mm)</option>
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, cursor: 'pointer' }}>
                    <input type="checkbox" checked={printToFile} onChange={(e) => setPrintToFile(e.target.checked)} />
                    Print to File (.PRN / TSPL)
                  </label>
                </div>
                <button className="btn btn-outline btn-sm" onClick={() => setSetupModalOpen(true)}>Setup</button>
              </div>
            </fieldset>

            {/* Range Group */}
            <fieldset style={{ border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 14, marginBottom: 14 }}>
              <legend style={{ fontSize: 12, fontWeight: 700, padding: '0 6px' }}>Range</legend>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  Quantity:
                  <input type="number" min={1} max={500} className="input" style={{ width: 80 }} value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))} />
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  Copy:
                  <input type="number" min={1} max={100} className="input" style={{ width: 80 }} value={copyCount} onChange={(e) => setCopyCount(Math.max(1, Number(e.target.value)))} />
                </label>
              </div>
            </fieldset>

            {/* Setting Group */}
            <fieldset style={{ border: '1px solid var(--border-subtle)', borderRadius: 8, padding: 14, marginBottom: 18 }}>
              <legend style={{ fontSize: 12, fontWeight: 700, padding: '0 6px' }}>Setting</legend>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontWeight: 600 }}>Label Code:</span>
                  <select
                    className="select"
                    style={{ width: 130 }}
                    value={labelCode}
                    onChange={(e) => setLabelCode(e.target.value)}
                  >
                    <option value="">None (Empty Box)</option>
                    <option value="RK">RK</option>
                    <option value="SL">SL</option>
                    <option value="NS">NS</option>
                    <option value="JM">JM</option>
                    <option value="GR">GR</option>
                    <option value="OL">OL</option>
                  </select>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontWeight: 600 }}>Lot Number:</span>
                  <input
                    className="input mono"
                    style={{ width: 155 }}
                    value={lotNumber}
                    onChange={(e) => { setLotNumber(e.target.value); setManualLotEdit(true); }}
                  />
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, alignItems: 'end', paddingTop: 4, borderTop: '1px solid var(--border-subtle)' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 2 }}>Darkness (DENSITY):</label>
                    <select className="select" style={{ width: '100%' }} value={darkness} onChange={(e) => setDarkness(Number(e.target.value))}>
                      <option value={8}>8</option>
                      <option value={10}>10</option>
                      <option value={12}>12</option>
                      <option value={14}>14</option>
                      <option value={15}>15</option>
                      <option value={18}>18 (Default)</option>
                      <option value={20}>20 (Max)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 2 }}>Speed (IPS):</label>
                    <select className="select" style={{ width: '100%' }} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((s) => (
                        <option key={s} value={s}>{s} IPS{s === 8 ? ' (Default)' : ''}</option>
                      ))}
                    </select>
                  </div>
                  <button className="btn btn-outline btn-sm" onClick={savePrinterSettings} disabled={savingPrinter}>
                    <Save size={13} /> {savingPrinter ? '...' : 'Save'}
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input type="checkbox" checked={updateDataAfterPrint} onChange={(e) => setUpdateDataAfterPrint(e.target.checked)} />
                    Update data after print
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input type="checkbox" checked={rotate180} onChange={(e) => setRotate180(e.target.checked)} />
                    <RotateCw size={13} /> Rotate 180 degree output
                  </label>
                </div>
              </div>
            </fieldset>

            {/* Live Printing Progress */}
            {printing && (
              <div
                style={{
                  marginBottom: 12,
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#1E40AF' }}>
                    Printing {printProgress.current} / {printProgress.total || 1} labels...
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#D97706', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                    onClick={handleStopPrint}
                  >
                    <Pause size={13} /> Pause
                  </button>
                </div>
                <div style={{ width: '100%', height: 8, background: '#DBEAFE', borderRadius: 999, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${printProgress.total ? Math.min(100, Math.round((printProgress.current / printProgress.total) * 100)) : 30}%`,
                      height: '100%',
                      background: '#2563EB',
                      transition: 'width 0.2s ease'
                    }}
                  />
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 8 }}>
              <button className="btn btn-blue" onClick={() => executePrint(false, false)} disabled={printing}>
                {printing ? `${printProgress.current}/${printProgress.total || 1}` : 'Print'}
              </button>
              <button className="btn btn-outline" onClick={() => executePrint(true, false)} disabled={printing}>
                Test Print
              </button>
              <button className="btn btn-outline" onClick={() => setPrintDialogOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-outline" onClick={() => setHelpOpen(!helpOpen)}>
                <HelpCircle size={13} /> Help
              </button>
            </div>
            <button
              className="btn btn-outline"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => executePrint(true, true)}
              disabled={printing}
            >
              Print 4 Darkness Test Labels (Density: 10, 12, 14, 15)
            </button>

            {helpOpen && (
              <div style={{ marginTop: 12, padding: 10, background: '#FAF9F5', borderRadius: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                Set your thermal printer paper size to <strong>70.00 × 50.00 mm (Landscape, 1 Column)</strong> and disable browser scaling ("Actual Size" / 100%) when printing the PDF, or check <strong>Print to File</strong> to download raw TSPL commands for <strong>{printerPosition}</strong>.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Label & Printer Setup Modal */}
      {setupModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(20,21,23,0.6)', zIndex: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="card" style={{ width: '100%', maxWidth: 460, padding: 22 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>Label Setup (70.00 × 50.00 mm [Col:1])</h3>
              <button className="btn btn-sm btn-outline" onClick={() => setSetupModalOpen(false)}><X size={14} /></button>
            </div>
            <div style={{ padding: 14, background: '#FAF9F5', borderRadius: 8, textAlign: 'center', marginBottom: 14, border: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'inline-block', width: 140, height: 100, border: '2px solid #111111', background: '#FFFFFF', lineHeight: '96px', fontWeight: 700 }}>1</div>
              <div className="mono" style={{ fontSize: 12, marginTop: 8 }}>70.00 x 50.00 mm [Col:1] • Landscape • 203 DPI</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>Printer Name</label>
                <select className="select" style={{ width: '100%' }} value={printerId} onChange={(e) => setPrinterId(e.target.value)}>
                  {printers.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>Position</label>
                <input className="input" style={{ width: '100%' }} value={printerPosition} onChange={(e) => setPrinterPosition(e.target.value)} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>Output</label>
                <select className="select" style={{ width: '100%' }} value={outputFormat} onChange={(e) => setOutputFormat(e.target.value)}>
                  <option value="Printer Commands">Printer Commands</option>
                  <option value="PDF 70x50mm">PDF 70×50mm</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>Darkness (DENSITY)</label>
                  <select className="select" style={{ width: '100%' }} value={darkness} onChange={(e) => setDarkness(Number(e.target.value))}>
                    <option value={8}>8</option>
                    <option value={10}>10</option>
                    <option value={12}>12</option>
                    <option value={14}>14</option>
                    <option value={15}>15</option>
                    <option value={18}>18</option>
                    <option value={20}>20 (Max / Default)</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>Speed (IPS)</label>
                  <select className="select" style={{ width: '100%' }} value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((s) => (
                      <option key={s} value={s}>{s} IPS{s === 15 ? ' (Fastest / Default)' : ''}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button className="btn btn-primary btn-sm" onClick={async () => { await savePrinterSettings(); setSetupModalOpen(false); }}>Save &amp; OK</button>
            </div>
          </div>
        </div>
      )}

      {/* Print Preview Modal */}
      {previewModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(20,21,23,0.65)', zIndex: 110, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>Print Preview — 70 × 50 mm</h3>
              <button className="btn btn-sm btn-outline" onClick={() => setPreviewModalOpen(false)}><X size={14} /></button>
            </div>
            {renderLabelCanvas(false)}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setPreviewModalOpen(false)}>Close</button>
              <button className="btn btn-blue btn-sm" onClick={() => { setPreviewModalOpen(false); setPrintDialogOpen(true); }}>
                <Printer size={14} /> Open Print Dialog
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
