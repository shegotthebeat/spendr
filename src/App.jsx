import React, { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import Papa from "papaparse";

// ===== Tunables =====
const ZOOM_PAD = 1.35;
const MARGIN = 24;

// ===== Inline styles =====
const S = {
  app: {
    fontFamily: "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial",
    background: "#fff",
    color: "#000",
    height: "100vh",
    width: "100vw",
    margin: 0,
    display: "grid",
    gridTemplateRows: "auto 1fr",
    overflow: "hidden",
  },
  header: {
    padding: "12px 16px",
    borderBottom: "1px solid rgba(0,0,0,0.1)",
    userSelect: "none",
    fontSize: 12,
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  linkBtn: {
    background: "#fff",
    color: "#000",
    border: "1px solid #000",
    padding: "2px 6px",
    fontSize: 12,
    cursor: "pointer",
  },
  button: {
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    border: "1px solid #000",
    background: "#fff",
    color: "#000",
    padding: "2px 6px",
    fontSize: 11,
    cursor: "pointer",
  },
  chartWrap: { display: 'flex', flex: 1, overflow: 'hidden', padding: 12, gap: 12 },
  svg: { display: "block", width: "100%", height: "100%", background: "#fff" },
  tooltip: {
    position: 'fixed',
    background: 'rgba(0, 0, 0, 0.8)',
    color: '#fff',
    padding: '4px 8px',
    borderRadius: 4,
    fontSize: 12,
    pointerEvents: 'none',
    transform: 'translate(10px, 10px)',
    zIndex: 11, // Ensure tooltip is on top
  },
  popup: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: 280,
    maxHeight: 260,
    border: "1px solid rgba(0,0,0,0.15)",
    background: "#fff",
    boxShadow: "0 1px 0 rgba(0,0,0,0.2)",
    padding: 8,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    zIndex: 10,
    fontSize: 11,
  },
  popupHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  closeBtn: { background: "none", border: "1px solid #000", borderRadius: 2, cursor: "pointer", fontSize: 12, padding: "0 4px", lineHeight: 1.4 },
  row: { borderBottom: "1px solid rgba(0,0,0,0.1)", paddingBottom: 4, marginBottom: 4 },
  chartContainer: { flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', border: "1px solid rgba(0,0,0,0.1)" }
};

// ===== Demo rows =====
const DEMO_ROWS = [
  { transaction_description: "Salary", category: "Income", subcategory: "Paycheck", amount: 4500 },
  { transaction_description: "Groceries – Publix", category: "Living", subcategory: "Groceries", amount: -126.42 },
  { transaction_description: "Rent", category: "Living", subcategory: "Housing", amount: -1500.0 },
  { transaction_description: "Electric", category: "Living", subcategory: "Utilities", amount: -92.33 },
  { transaction_description: "Water", category: "Living", subcategory: "Utilities", amount: -38.22 },
  { transaction_description: "Gas", category: "Transport", subcategory: "Fuel", amount: -76.11 },
  { transaction_description: "Uber", category: "Transport", subcategory: "Rideshare", amount: -41.88 },
  { transaction_description: "Dining – Thai", category: "Dining", subcategory: "Restaurants", amount: -34.95 },
  { transaction_description: "Dining – Pizza", category: "Dining", subcategory: "Restaurants", amount: -22.4 },
];

// ===== Helpers =====
function aggregateHierarchy(rows) {
  const grouped = d3.group(rows, d => d.category?.trim() || "Uncategorized", d => d.subcategory?.trim() || "Uncategorized");
  const children = [];
  for (const [cat, subMap] of grouped) {
    const catChildren = [];
    for (const [sub, arr] of subMap) {
      const value = d3.sum(arr, d => +d.amount || 0);
      catChildren.push({ name: sub, value, rows: arr });
    }
    children.push({ name: cat, children: catChildren });
  }
  return { name: "Total", children };
}

function formatCurrency(n) {
  if (!Number.isFinite(+n)) return "—";
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(+n);
}

function bubbleFill(depth) {
  if (depth === 0) return "#f5f5f5";
  if (depth === 1) return "#d0d0d0";
  return "#a8a8a8";
}

function BubbleChart({ title, rows, mousePosition }) {
  const containerRef = useRef(null);
  const [hoveredNode, setHoveredNode] = useState(null);

  const [size, setSize] = useState({ width: 400, height: 400 });
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const wrap = containerRef.current;
      if (!wrap) return;
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const side = Math.max(400, Math.min(w, h));
      setSize({ width: side, height: side });
    });
    if (containerRef.current) {
        ro.observe(containerRef.current);
    }
    return () => ro.disconnect();
  }, []);

  const root = useMemo(() => d3.hierarchy(aggregateHierarchy(rows)).sum(d => d.value || 0).sort((a, b) => (b.value || 0) - (a.value || 0)), [rows]);
  const innerW = Math.max(0, size.width - MARGIN * 2);
  const innerH = Math.max(0, size.height - MARGIN * 2);
  const pack = useMemo(() => d3.pack().size([innerW, innerH]).padding(4), [innerW, innerH]);
  const packed = useMemo(() => pack(root.copy()), [pack, root]);

  const [focus, setFocus] = useState(packed);
  const [view, setView] = useState([packed.x, packed.y, packed.r * 2 * ZOOM_PAD]);
  useEffect(() => { setFocus(packed); setView([packed.x, packed.y, packed.r * 2 * ZOOM_PAD]); }, [packed]);
  function zoom(d) {
    const target = [d.x, d.y, d.r * 2 * ZOOM_PAD];
    d3.transition().duration(500).tween("zoom", () => {
      const i = d3.interpolateZoom(view, target);
      return t => setView(i(t));
    });
    setFocus(d);
  }

  const nodes = packed.descendants();
  const [vx, vy, vr] = view;
  const k = innerW / vr;
  const offsetX = MARGIN + innerW / 2 - vx * k;
  const offsetY = MARGIN + innerH / 2 - vy * k;

  const crumbs = useMemo(() => (focus ? focus.ancestors().reverse() : [packed]).map((n, i) => ({ id: i, node: n })), [focus, packed]);
  const leafRows = useMemo(() => (!focus.children ? focus.data.rows || [] : []), [focus]);
  const [showPopup, setShowPopup] = useState(false);
  useEffect(() => { setShowPopup(leafRows.length > 0); }, [leafRows]);

  return (
    <div ref={containerRef} style={S.chartContainer}>
      <div style={{...S.header, borderBottom: 'none', padding: '8px 12px'}}>
        <span style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {focus.depth === 0 ? title : focus.data.name}
        </span>
        <span style={{ fontWeight: 600 }}>
          {formatCurrency(focus.value)}
        </span>
        <span aria-hidden style={{ opacity: 0.6 }}>·</span>
        <nav style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {crumbs.map((c, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span style={{ margin: '0 6px' }}>/</span>}
              <button style={S.linkBtn} onClick={() => zoom(c.node)}>
                {c.node.depth === 0 ? 'Total' : c.node.data.name}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div style={{ flex: 1 }} />
        <button style={S.button} onClick={() => zoom(packed)}>Reset</button>
      </div>
      <div style={{flex: 1, position: 'relative'}}>
        <svg viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="xMidYMid meet" style={S.svg}>
          <g transform={`translate(${offsetX},${offsetY}) scale(${k})`}>
            <rect x={-MARGIN} y={-MARGIN} width={innerW + MARGIN * 2} height={innerH + MARGIN * 2} fill="#fff" opacity={0} onClick={() => zoom(focus.parent || packed)} />
            {nodes.map((node, idx) => (
              <g 
                key={`c-${idx}`} 
                transform={`translate(${node.x},${node.y})`} 
                style={{ cursor: 'pointer' }} 
                onClick={(e) => { e.stopPropagation(); zoom(node); }}
                onMouseEnter={() => {
                  if (node.depth > 0) setHoveredNode(node);
                }}
                onMouseLeave={() => setHoveredNode(null)}
              >
                <circle r={Math.max(0.01, node.r)} fill={bubbleFill(node.depth)} stroke="#000" strokeWidth={1} />
              </g>
            ))}
          </g>
        </svg>
      </div>
      {hoveredNode && (
        <div style={{ ...S.tooltip, left: mousePosition.x, top: mousePosition.y }}>
          <div>
            {hoveredNode.depth === 2 && (
              <>
                <span style={{ opacity: 0.7 }}>{hoveredNode.parent.data.name}</span>
                <span style={{ margin: '0 4px', opacity: 0.7 }}>›</span>
              </>
            )}
            {hoveredNode.data.name}
          </div>
          <div style={{ opacity: 0.8 }}>{formatCurrency(hoveredNode.value)}</div>
        </div>
      )}
      {showPopup && (
        <div role="dialog" aria-modal="true" style={{...S.popup, position: 'absolute'}}>
          <div style={S.popupHeader}>
            <div>
              <div style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}>Subcategory</div>
              <div style={{ fontWeight: 600 }}>{focus.data.name}</div>
              <div style={{ opacity: 0.8, marginTop: 2 }}>{leafRows.length} transactions · {formatCurrency(d3.sum(leafRows, d => +d.amount || 0))}</div>
            </div>
            <button title="Close" aria-label="Close" onClick={() => setShowPopup(false)} style={S.closeBtn}>×</button>
          </div>
          <div style={{ overflow: 'auto', flex: 1, paddingRight: 4 }}>
            {leafRows.map((r, i) => (
              <div key={i} style={S.row}>
                <div title={r.transaction_description} style={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                  {r.transaction_description || '(no description)'}
                </div>
                <div style={{ opacity: 0.7 }}>{formatCurrency(+r.amount || 0)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


export default function App() {
  const fileRef = useRef(null);
  const [rows, setRows] = useState(DEMO_ROWS);
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });

  const incomeRows = useMemo(() => rows.filter(d => d.amount > 0), [rows]);
  const expenseRows = useMemo(() => rows.filter(d => d.amount < 0).map(d => ({ ...d, amount: Math.abs(d.amount) })), [rows]);

  function handleFilePick() { fileRef.current?.click(); }
  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      dynamicTyping: { amount: true },
      skipEmptyLines: true,
      complete: (res) => {
        const cleaned = res.data
          .map((r) => ({
            transaction_description: r.transaction_description ?? r["transaction_description"] ?? r["description"] ?? r["txn_description"],
            category: r.category ?? r["Category"] ?? r["cat"],
            subcategory: r.subcategory ?? r["Subcategory"] ?? r["sub_cat"],
            amount: (typeof r.amount === 'number' ? r.amount : parseFloat((r.amount || "").toString().replace(/[$,]/g, ""))) || 0,
          }))
          .filter(r => (r.category || r.subcategory) && typeof r.amount === 'number' && !isNaN(r.amount) && r.amount !== 0);
        if (cleaned.length) setRows(cleaned); else alert("No valid rows found. Need: transaction_description, category, subcategory, amount.");
        e.target.value = "";
      },
      error: (err) => alert(`CSV parse error: ${err}`),
    });
  }

  return (
    <div style={S.app} onMouseMove={(e) => setMousePosition({ x: e.clientX, y: e.clientY })}>
      <div style={S.header}>
        <button style={S.linkBtn} onClick={handleFilePick}>Load CSV</button>
        <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleFileChange} />
      </div>

      <div style={S.chartWrap}>
        <BubbleChart title="Income" rows={incomeRows} mousePosition={mousePosition} />
        <BubbleChart title="Expenses" rows={expenseRows} mousePosition={mousePosition} />
      </div>
    </div>
  );
}
