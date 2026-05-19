import { useState, useEffect, useCallback } from "react";

const STAGES = ["Lead","Early Stage","Discovery","Champion Engaged","Decision Maker Engaged","Pilot","Final Negotiation","WON","Lost","Postponed"];
const STAGE_SCORE = {"Lead":1,"Early Stage":2,"Discovery":3,"Champion Engaged":5,"Decision Maker Engaged":7,"Pilot":8,"Final Negotiation":9,"WON":10,"Lost":0,"Postponed":1};
const ORIGINS = ["Outbound BDR","Inbound","Referido","Evento","Partnership","Marketing","Otro"];
const INTEREST_S = {"Alto":3,"Medio":2,"Bajo":1};
const BUDGET_S = {"Sí":3,"No confirmado":1,"No":0};
const DM_S = {"Decision Maker":3,"Champion":2,"Usuario final":1};
const URGENCY_S = {"Inmediata":3,"1–3 meses":2,"+6 meses":1,"Sin urgencia":0};
const COMP_S = {"No":2,"No sé":1,"Sí":0};
const CALIF_STYLE = {
  "Oportunidad real":{bg:"#dcfce7",c:"#16a34a",icon:"✅"},
  "Prematura":{bg:"#fef3c7",c:"#d97706",icon:"⚠️"},
  "No calificada":{bg:"#fee2e2",c:"#dc2626",icon:"❌"},
};
const BASE_CLOSE = 0.06;
const Q_GOAL = 10000;
const PIPELINE_NEEDED = Q_GOAL / BASE_CLOSE;

const toDay = () => new Date().toISOString().split("T")[0];
const fmt$ = n => n >= 1000 ? `$${(n/1000).toFixed(0)}k` : `$${Math.round(n)}`;
const stars = n => "⭐".repeat(Math.max(0, Math.min(5, Math.round(Number(n)||0))));

// Replace with your actual Anthropic API key via environment variable
const ANTHROPIC_API_KEY = process.env.REACT_APP_ANTHROPIC_API_KEY || "";

const calcScore = d => {
  if (!d.etapa || d.asistio === "No Show") return 0;
  const s = (STAGE_SCORE[d.etapa]||0)*3 + (d.calidad||0)*2 + (INTEREST_S[d.interes]||0)*2 +
    (BUDGET_S[d.presupuesto]||0)*2 + (DM_S[d.dm]||0)*2 + (URGENCY_S[d.urgencia]||0) + (COMP_S[d.competencia]||0);
  const max = 9*3+5*2+3*2+3*2+3*2+3+2;
  return Math.round((s/max)*100);
};

const calcClose = d => {
  if (d.asistio === "No Show") return 0;
  const rel = calcScore(d)/100;
  return Math.min(Math.round(BASE_CLOSE * Math.pow(rel/0.5, 1.8) * 8 * 100), 95);
};

const wVal = d => Math.round((parseFloat(d.valor)||0) * calcClose(d)/100);

const scoreBadge = pct => pct>=75 ? {label:"Alto",c:"#16a34a",bg:"#dcfce7"} : pct>=45 ? {label:"Medio",c:"#d97706",bg:"#fef3c7"} : {label:"Bajo",c:"#dc2626",bg:"#fee2e2"};
const closeBadge = pct => pct>=20 ? {c:"#16a34a",bg:"#dcfce7"} : pct>=8 ? {c:"#d97706",bg:"#fef3c7"} : {c:"#dc2626",bg:"#fee2e2"};

const emptyForm = (ae="", fecha=toDay()) => ({
  empresa:"", ae, fecha, industria:"", origen:"Outbound BDR", asistio:"Sí", valor:"",
  etapa:"Discovery", calidad:3, interes:"Medio", presupuesto:"No confirmado",
  dm:"Champion", urgencia:"1–3 meses", competencia:"No sé", calificacion:"", proximoPaso:"", notas:""
});

const S = {
  lbl: {display:"block",fontSize:12,fontWeight:600,color:"#374151",marginBottom:5},
  card: {background:"#fff",borderRadius:12,padding:20,boxShadow:"0 1px 4px rgba(0,0,0,.08)"},
  inp: {width:"100%",padding:"7px 10px",borderRadius:7,border:"1px solid #e5e7eb",fontSize:13,boxSizing:"border-box"},
  sel: {width:"100%",padding:"7px 10px",borderRadius:7,border:"1px solid #e5e7eb",fontSize:13,background:"#fff"},
};

const Inp = ({val,onChange,placeholder,type="text"}) => (
  <input type={type} placeholder={placeholder} value={val} onChange={e=>onChange(e.target.value)} style={S.inp}/>
);
const Sel = ({val,onChange,opts}) => (
  <select value={val} onChange={e=>onChange(e.target.value)} style={S.sel}>
    {opts.map(o=><option key={o}>{o}</option>)}
  </select>
);
const Stars = ({val,onChange}) => (
  <div style={{display:"flex",gap:3}}>
    {[1,2,3,4,5].map(n=>(
      <span key={n} onClick={()=>onChange(n)} style={{cursor:"pointer",fontSize:22,color:n<=val?"#f59e0b":"#d1d5db"}}>★</span>
    ))}
  </div>
);
const Bar = ({pct,color="#6366f1",height=8}) => (
  <div style={{height,background:"#f1f5f9",borderRadius:99}}>
    <div style={{height,background:color,borderRadius:99,width:`${Math.min(pct,100)}%`,transition:"width .4s"}}/>
  </div>
);
const Pill = ({label,c,bg,style={}}) => (
  <span style={{background:bg,color:c,borderRadius:20,padding:"2px 9px",fontSize:11,fontWeight:700,...style}}>{label}</span>
);

async function callClaude(messages, system) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method:"POST",
    headers:{
      "Content-Type":"application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify({model:"claude-sonnet-4-20250514", max_tokens:1200, system, messages})
  });
  const data = await res.json();
  return data.content?.find(b=>b.type==="text")?.text || "";
}

async function analyzeTranscript(text) {
  const system = `Eres experto en ventas B2B SaaS para Humand. Analiza la transcripción y responde SOLO con JSON válido, sin markdown ni backticks:
{"empresa":"","industria":"","etapa":"Lead|Early Stage|Discovery|Champion Engaged|Decision Maker Engaged|Pilot|Final Negotiation","calidad":3,"interes":"Alto|Medio|Bajo","presupuesto":"Sí|No|No confirmado","dm":"Decision Maker|Champion|Usuario final","urgencia":"Inmediata|1–3 meses|+6 meses|Sin urgencia","competencia":"Sí|No|No sé","calificacion":"Oportunidad real|Prematura|No calificada","proximoPaso":"","notas":"resumen 2-3 oraciones","razonamiento":"por qué esa etapa y calificación"}
Criterios: Oportunidad real=pain claro+interés+alguien que impulsa+timing razonable. Prematura=interés pero timing +6m o sin presupuesto/urgencia. No calificada=sin pain claro o perfil incorrecto.
Etapas: Lead=agendada sin ocurrir; Early Stage=validada +6m/sin interés/<30min; Discovery=primera reunión con pain; Champion Engaged=champion activo; Decision Maker Engaged=DM involucrado; Pilot=kick-off sin contrato; Final Negotiation=contrato enviado.`;
  const raw = await callClaude([{role:"user",content:`Transcripción:\n${text}`}], system);
  try { return JSON.parse(raw); } catch { return null; }
}

async function analyzeNotes(notes) {
  if (!notes.length) return [];
  const system = `Analiza notas de demos de ventas B2B. Responde SOLO con JSON array sin markdown: [{"tema":"","frecuencia":0,"ejemplo":"frase corta"}]`;
  const raw = await callClaude([{role:"user",content:notes.join("\n---\n")}], system);
  try { return JSON.parse(raw); } catch { return []; }
}

export default function App() {
  const [demos, setDemos] = useState([]);
  const [savedAE, setSavedAE] = useState("");
  const [form, setForm] = useState(emptyForm());
  const [editId, setEditId] = useState(null);
  const [tab, setTab] = useState("list");
  const [filter, setFilter] = useState("");
  const [sortBy, setSortBy] = useState("score");
  const [transcript, setTranscript] = useState("");
  const [txLoading, setTxLoading] = useState(false);
  const [txResult, setTxResult] = useState(null);
  const [txError, setTxError] = useState("");
  const [noteTopics, setNoteTopics] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);

  useEffect(()=>{
    try { const d=localStorage.getItem("demos"); if(d) setDemos(JSON.parse(d)); } catch{}
    try { const ae=localStorage.getItem("savedAE"); if(ae) { setSavedAE(ae); setForm(emptyForm(ae)); } } catch{}
  },[]);

  const persist = useCallback(list => {
    try { localStorage.setItem("demos", JSON.stringify(list)); } catch{}
  },[]);

  const upd = (k,v) => setForm(f=>({...f,[k]:v}));

  const save = () => {
    if (!form.empresa.trim()) return;
    const entry = {...form, id: editId||Date.now()};
    const list = editId ? demos.map(x=>x.id===editId?entry:x) : [...demos,entry];
    if (form.ae && form.ae!==savedAE) {
      setSavedAE(form.ae);
      try { localStorage.setItem("savedAE", form.ae); } catch{}
    }
    setDemos(list); persist(list);
    setEditId(null); setForm(emptyForm(form.ae)); setTab("list");
  };

  const del = id => { const list=demos.filter(x=>x.id!==id); setDemos(list); persist(list); };
  const edit = d => { setForm({...d}); setEditId(d.id); setTab("form"); };

  const analyzeNow = async () => {
    if (!transcript.trim()) return;
    setTxLoading(true); setTxError(""); setTxResult(null);
    const r = await analyzeTranscript(transcript);
    if (r) setTxResult(r); else setTxError("No pude interpretar la transcripción. Intenta con más texto.");
    setTxLoading(false);
  };

  const acceptTx = () => {
    if (!txResult) return;
    const ae = savedAE || form.ae;
    setForm({...emptyForm(ae), ...txResult, ae, fecha:toDay()});
    setTranscript(""); setTxResult(null); setTab("form");
  };

  const loadTopics = async () => {
    setNotesLoading(true);
    const t = await analyzeNotes(demos.map(d=>d.notas).filter(Boolean));
    setNoteTopics(t); setNotesLoading(false);
  };

  // derived
  const totalDemos = demos.length;
  const showList = demos.filter(d=>d.asistio!=="No Show");
  const noShowCount = demos.filter(d=>d.asistio==="No Show").length;
  const showRate = totalDemos ? Math.round(showList.length/totalDemos*100) : 100;
  const avgScore = showList.length ? Math.round(showList.reduce((s,d)=>s+calcScore(d),0)/showList.length) : 0;
  const highPot = showList.filter(d=>calcScore(d)>=75).length;
  const avgQuality = showList.length ? (showList.reduce((s,d)=>s+(d.calidad||0),0)/showList.length).toFixed(1) : "–";
  const totalPip = showList.reduce((s,d)=>s+(parseFloat(d.valor)||0),0);
  const weightedPip = showList.reduce((s,d)=>s+wVal(d),0);

  const byStage = STAGES.map(s=>({s,n:showList.filter(d=>d.etapa===s).length})).filter(x=>x.n>0);
  const byOrigin = ORIGINS.map(o=>({o, n:demos.filter(d=>d.origen===o).length, ns:demos.filter(d=>d.origen===o&&d.asistio==="No Show").length})).filter(x=>x.n>0);
  const califCounts = {
    "Oportunidad real": showList.filter(d=>d.calificacion==="Oportunidad real").length,
    "Prematura": showList.filter(d=>d.calificacion==="Prematura").length,
    "No calificada": showList.filter(d=>d.calificacion==="No calificada").length,
    "Sin calificar": showList.filter(d=>!d.calificacion).length,
  };
  const byAE = [...new Set(demos.map(d=>d.ae).filter(Boolean))].map(ae=>{
    const all = demos.filter(d=>d.ae===ae);
    const sh = all.filter(d=>d.asistio!=="No Show");
    return {
      ae, total:all.length,
      ns: all.filter(d=>d.asistio==="No Show").length,
      avg: sh.length ? Math.round(sh.reduce((s,d)=>s+calcScore(d),0)/sh.length) : 0,
      quality: sh.length ? (sh.reduce((s,d)=>s+(d.calidad||0),0)/sh.length).toFixed(1) : "–",
      pip: sh.reduce((s,d)=>s+(parseFloat(d.valor)||0),0),
      wpip: sh.reduce((s,d)=>s+wVal(d),0),
    };
  }).sort((a,b)=>b.wpip-a.wpip);

  const filtered = demos
    .filter(d=>d.empresa.toLowerCase().includes(filter.toLowerCase())||(d.ae||"").toLowerCase().includes(filter.toLowerCase()))
    .sort((a,b)=>sortBy==="cierre" ? calcClose(b)-calcClose(a) : sortBy==="fecha" ? new Date(b.fecha)-new Date(a.fecha) : calcScore(b)-calcScore(a));

  const TabBtn = ({id,icon,label}) => (
    <button onClick={()=>setTab(id)} style={{
      background:tab===id?"#6366f1":"transparent", color:tab===id?"#fff":"#64748b",
      border:"none", borderRadius:8, padding:"8px 14px", fontWeight:600, fontSize:13, cursor:"pointer",
      display:"flex", alignItems:"center", gap:6
    }}>{icon} {label}</button>
  );

  const showFields = form.asistio !== "No Show";

  return (
    <div style={{fontFamily:"'Inter',sans-serif",background:"#f8fafc",minHeight:"100vh"}}>
      <div style={{background:"#fff",borderBottom:"1px solid #e5e7eb",padding:"12px 24px",display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
        <div>
          <span style={{fontWeight:800,fontSize:18,color:"#0f172a"}}>🎯 Demo Tracker</span>
          <span style={{marginLeft:8,fontSize:12,color:"#94a3b8"}}>Humand · 6% close rate</span>
        </div>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
          <TabBtn id="list" icon="📋" label="Demos"/>
          <TabBtn id="transcript" icon="🎙️" label="Transcripción"/>
          <TabBtn id="dashboard" icon="📊" label="Dashboard"/>
          <button onClick={()=>{setForm(emptyForm(savedAE));setEditId(null);setTab("form");}}
            style={{background:"#6366f1",color:"#fff",border:"none",borderRadius:8,padding:"8px 16px",fontWeight:700,fontSize:13,cursor:"pointer"}}>
            + Nueva demo
          </button>
        </div>
      </div>

      <div style={{maxWidth:980,margin:"0 auto",padding:20}}>

        {tab==="form" && (
          <div style={S.card}>
            <h2 style={{margin:"0 0 18px",fontSize:17,fontWeight:700}}>{editId?"Editar demo":"Nueva demo"}</h2>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
              <div><label style={S.lbl}>Empresa / Prospecto</label><Inp val={form.empresa} onChange={v=>upd("empresa",v)} placeholder="Nombre"/></div>
              <div><label style={S.lbl}>AE Responsable</label><Inp val={form.ae} onChange={v=>upd("ae",v)} placeholder="Nombre del AE"/></div>
              <div><label style={S.lbl}>Fecha de la demo</label><Inp val={form.fecha} onChange={v=>upd("fecha",v)} type="date"/></div>
              <div><label style={S.lbl}>Industria</label><Inp val={form.industria} onChange={v=>upd("industria",v)} placeholder="Ej: Retail, Fintech..."/></div>
              <div><label style={S.lbl}>Origen del deal</label><Sel val={form.origen} onChange={v=>upd("origen",v)} opts={ORIGINS}/></div>
              <div>
                <label style={S.lbl}>Valor estimado del deal (USD)</label>
                <div style={{position:"relative"}}>
                  <span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)",color:"#94a3b8",fontSize:13}}>$</span>
                  <input type="number" placeholder="0" value={form.valor} onChange={e=>upd("valor",e.target.value)} style={{...S.inp,paddingLeft:22}}/>
                </div>
              </div>
              <div>
                <label style={S.lbl}>¿Asistió?</label>
                <div style={{display:"flex",gap:8}}>
                  {["Sí","No Show"].map(opt=>{
                    const active=form.asistio===opt, col=opt==="Sí"?"#16a34a":"#dc2626", bgc=opt==="Sí"?"#dcfce7":"#fee2e2";
                    return <button key={opt} onClick={()=>upd("asistio",opt)} style={{flex:1,padding:"8px 0",borderRadius:7,border:`2px solid ${active?col:"#e5e7eb"}`,fontSize:13,fontWeight:600,cursor:"pointer",background:active?bgc:"#fff",color:active?col:"#94a3b8"}}>{opt==="Sí"?"✅ Show":"❌ No Show"}</button>;
                  })}
                </div>
              </div>
              <div/>
            </div>

            {!showFields && (
              <div style={{marginTop:14,background:"#fef2f2",borderRadius:8,padding:14,border:"1px solid #fecaca"}}>
                <p style={{margin:0,fontSize:13,color:"#dc2626",fontWeight:600}}>⚠️ No Show — no hay calificación disponible.</p>
                <p style={{margin:"4px 0 0",fontSize:12,color:"#94a3b8"}}>El registro se guardará como No Show.</p>
              </div>
            )}

            {showFields && (
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,marginTop:14}}>
                <div><label style={S.lbl}>Etapa actual</label><Sel val={form.etapa} onChange={v=>upd("etapa",v)} opts={STAGES}/></div>
                <div><label style={S.lbl}>Calidad de la demo</label><Stars val={form.calidad} onChange={v=>upd("calidad",v)}/></div>
                <div><label style={S.lbl}>Nivel de interés</label><Sel val={form.interes} onChange={v=>upd("interes",v)} opts={["Alto","Medio","Bajo"]}/></div>
                <div><label style={S.lbl}>¿Tienen presupuesto?</label><Sel val={form.presupuesto} onChange={v=>upd("presupuesto",v)} opts={["Sí","No confirmado","No"]}/></div>
                <div><label style={S.lbl}>Contacto en la llamada</label><Sel val={form.dm} onChange={v=>upd("dm",v)} opts={["Decision Maker","Champion","Usuario final"]}/></div>
                <div><label style={S.lbl}>Urgencia</label><Sel val={form.urgencia} onChange={v=>upd("urgencia",v)} opts={["Inmediata","1–3 meses","+6 meses","Sin urgencia"]}/></div>
                <div><label style={S.lbl}>¿Competencia identificada?</label><Sel val={form.competencia} onChange={v=>upd("competencia",v)} opts={["No","No sé","Sí"]}/></div>
                <div>
                  <label style={S.lbl}>Calificación de la oportunidad</label>
                  <div style={{display:"flex",gap:6}}>
                    {Object.entries(CALIF_STYLE).map(([opt,cs])=>{
                      const active=form.calificacion===opt;
                      return <button key={opt} onClick={()=>upd("calificacion",active?"":opt)} style={{flex:1,padding:"7px 4px",borderRadius:7,border:`2px solid ${active?cs.c:"#e5e7eb"}`,fontSize:11,fontWeight:600,cursor:"pointer",background:active?cs.bg:"#fff",color:active?cs.c:"#94a3b8"}}>{cs.icon} {opt}</button>;
                    })}
                  </div>
                </div>
                <div style={{gridColumn:"1/-1"}}><label style={S.lbl}>Próximo paso</label><Inp val={form.proximoPaso} onChange={v=>upd("proximoPaso",v)} placeholder="¿Qué sigue?"/></div>
              </div>
            )}

            <div style={{marginTop:14}}>
              <label style={S.lbl}>Notas</label>
              <textarea value={form.notas} onChange={e=>upd("notas",e.target.value)} placeholder="Observaciones clave..." style={{...S.inp,minHeight:80,resize:"vertical"}}/>
            </div>
            <div style={{display:"flex",gap:10,marginTop:18}}>
              <button onClick={save} style={{background:"#6366f1",color:"#fff",border:"none",borderRadius:8,padding:"9px 22px",fontWeight:700,fontSize:14,cursor:"pointer"}}>{editId?"Guardar cambios":"Agregar demo"}</button>
              <button onClick={()=>{setTab("list");setEditId(null);setForm(emptyForm(savedAE));}} style={{background:"#f1f5f9",color:"#475569",border:"none",borderRadius:8,padding:"9px 22px",fontWeight:600,fontSize:14,cursor:"pointer"}}>Cancelar</button>
            </div>
          </div>
        )}

        {tab==="transcript" && (
          <div style={S.card}>
            <h2 style={{margin:"0 0 6px",fontSize:17,fontWeight:700}}>🎙️ Analizar transcripción</h2>
            <p style={{margin:"0 0 16px",fontSize:13,color:"#64748b"}}>Pega la transcripción de Fathom. La IA calificará la demo automáticamente.</p>
            <textarea value={transcript} onChange={e=>setTranscript(e.target.value)} placeholder="Pega aquí la transcripción..." style={{...S.inp,minHeight:200,resize:"vertical"}}/>
            <button onClick={analyzeNow} disabled={txLoading||!transcript.trim()} style={{marginTop:12,background:"#6366f1",color:"#fff",border:"none",borderRadius:8,padding:"10px 24px",fontWeight:700,fontSize:14,cursor:"pointer",opacity:txLoading?0.7:1}}>
              {txLoading?"Analizando...":"Analizar con IA"}
            </button>
            {txError && <p style={{color:"#dc2626",marginTop:10,fontSize:13}}>{txError}</p>}
            {txResult && (
              <div style={{marginTop:20,background:"#f8fafc",borderRadius:10,padding:18,border:"1px solid #e5e7eb"}}>
                <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14}}>
                  <h3 style={{margin:0,fontSize:15,fontWeight:700}}>Resultado</h3>
                  {txResult.calificacion && CALIF_STYLE[txResult.calificacion] && (
                    <Pill label={`${CALIF_STYLE[txResult.calificacion].icon} ${txResult.calificacion}`} c={CALIF_STYLE[txResult.calificacion].c} bg={CALIF_STYLE[txResult.calificacion].bg} style={{fontSize:13,padding:"3px 12px"}}/>
                  )}
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,fontSize:13}}>
                  {[["Empresa",txResult.empresa],["Industria",txResult.industria],["Etapa",txResult.etapa],["Calidad",stars(txResult.calidad)],["Interés",txResult.interes],["Presupuesto",txResult.presupuesto],["Contacto",txResult.dm],["Urgencia",txResult.urgencia],["Competencia",txResult.competencia],["Próximo paso",txResult.proximoPaso]].map(([k,v])=>(
                    <div key={k}><span style={{fontWeight:600,color:"#374151"}}>{k}:</span> <span style={{color:"#64748b"}}>{v}</span></div>
                  ))}
                </div>
                {txResult.razonamiento && <div style={{marginTop:12,padding:12,background:"#eff6ff",borderRadius:8,fontSize:13,color:"#1d4ed8"}}>💡 <b>Razonamiento:</b> {txResult.razonamiento}</div>}
                {txResult.notas && <div style={{marginTop:10,padding:12,background:"#f0fdf4",borderRadius:8,fontSize:13,color:"#15803d"}}>📝 <b>Resumen:</b> {txResult.notas}</div>}
                <div style={{display:"flex",gap:10,marginTop:16}}>
                  <button onClick={acceptTx} style={{background:"#16a34a",color:"#fff",border:"none",borderRadius:8,padding:"9px 20px",fontWeight:700,fontSize:13,cursor:"pointer"}}>✅ Aceptar y continuar</button>
                  <button onClick={()=>setTxResult(null)} style={{background:"#f1f5f9",color:"#475569",border:"none",borderRadius:8,padding:"9px 20px",fontWeight:600,fontSize:13,cursor:"pointer"}}>Rechazar</button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab==="list" && (
          <>
            {demos.length > 0 && (
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,marginBottom:20}}>
                {[{icon:"📋",val:totalDemos,label:"Total demos"},{icon:"💰",val:fmt$(totalPip),label:"Pipeline total"},{icon:"🎯",val:fmt$(weightedPip),label:"Pipeline ponderado"},{icon:"❌",val:`${noShowCount} (${100-showRate}%)`,label:"No Shows"}].map(k=>(
                  <div key={k.label} style={{...S.card,padding:"14px 16px"}}>
                    <div style={{fontSize:20}}>{k.icon}</div>
                    <div style={{fontSize:20,fontWeight:800,color:"#0f172a",marginTop:2}}>{k.val}</div>
                    <div style={{fontSize:11,color:"#94a3b8",marginTop:2}}>{k.label}</div>
                  </div>
                ))}
              </div>
            )}
            <div style={{display:"flex",gap:10,marginBottom:14}}>
              <input placeholder="🔍 Buscar empresa o AE..." value={filter} onChange={e=>setFilter(e.target.value)} style={{flex:1,padding:"8px 12px",borderRadius:8,border:"1px solid #e5e7eb",fontSize:13}}/>
              <select value={sortBy} onChange={e=>setSortBy(e.target.value)} style={{padding:"8px 12px",borderRadius:8,border:"1px solid #e5e7eb",fontSize:13}}>
                <option value="score">Por potencial</option>
                <option value="cierre">Por % cierre</option>
                <option value="fecha">Por fecha</option>
              </select>
            </div>
            {filtered.length===0 ? (
              <div style={{textAlign:"center",padding:60,color:"#94a3b8"}}>
                <div style={{fontSize:40}}>📭</div>
                <p>{demos.length===0?"Sin demos aún. ¡Agrega la primera o analiza una transcripción!":"Sin resultados."}</p>
              </div>
            ) : (
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                {filtered.map(d=>{
                  const sc=calcScore(d),cp=calcClose(d),sb=scoreBadge(sc),cb=closeBadge(cp),isNS=d.asistio==="No Show",cs=d.calificacion?CALIF_STYLE[d.calificacion]:null;
                  return (
                    <div key={d.id} style={{...S.card,display:"grid",gridTemplateColumns:"1fr auto",gap:12,alignItems:"start",padding:16,opacity:isNS?0.75:1}}>
                      <div>
                        <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
                          <span style={{fontWeight:700,fontSize:15,color:"#0f172a"}}>{d.empresa}</span>
                          {isNS ? <Pill label="❌ No Show" c="#dc2626" bg="#fee2e2"/> : <>
                            <Pill label={d.etapa} c="#475569" bg="#f1f5f9"/>
                            <Pill label={`${sb.label} · ${sc}%`} c={sb.c} bg={sb.bg}/>
                            <Pill label={`🎯 ${cp}% cierre`} c={cb.c} bg={cb.bg}/>
                            {cs && <Pill label={`${cs.icon} ${d.calificacion}`} c={cs.c} bg={cs.bg}/>}
                          </>}
                          {d.origen && <Pill label={d.origen} c="#3b82f6" bg="#eff6ff"/>}
                        </div>
                        <div style={{display:"flex",gap:14,marginTop:7,flexWrap:"wrap"}}>
                          {[d.ae&&`👤 ${d.ae}`,d.fecha&&`📅 ${d.fecha}`,d.industria&&`🏭 ${d.industria}`,(!isNS&&d.valor)&&`💰 ${fmt$(parseFloat(d.valor))}`,!isNS&&`⭐ ${d.calidad}/5`,!isNS&&`⚡ ${d.urgencia}`].filter(Boolean).map(t=>(
                            <span key={t} style={{fontSize:12,color:"#64748b"}}>{t}</span>
                          ))}
                        </div>
                        {d.proximoPaso && <div style={{marginTop:6,fontSize:13,color:"#374151"}}>➡️ <b>Próx:</b> {d.proximoPaso}</div>}
                        {d.notas && <div style={{marginTop:4,fontSize:12,color:"#94a3b8",fontStyle:"italic"}}>{d.notas}</div>}
                      </div>
                      <div style={{display:"flex",gap:6}}>
                        <button onClick={()=>edit(d)} style={{background:"#f1f5f9",border:"none",borderRadius:7,padding:"6px 10px",fontSize:12,cursor:"pointer"}}>✏️</button>
                        <button onClick={()=>del(d.id)} style={{background:"#fee2e2",border:"none",borderRadius:7,padding:"6px 10px",fontSize:12,cursor:"pointer",color:"#dc2626"}}>🗑️</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab==="dashboard" && (
          <div style={{display:"flex",flexDirection:"column",gap:16}}>
            {demos.length===0 ? (
              <div style={{textAlign:"center",padding:60,color:"#94a3b8"}}><div style={{fontSize:40}}>📊</div><p>Agrega demos para ver el dashboard.</p></div>
            ) : (<>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12}}>
                {[{icon:"💰",val:fmt$(totalPip),label:"Pipeline total"},{icon:"🎯",val:fmt$(weightedPip),label:"Pipeline ponderado"},{icon:"⭐",val:`${avgQuality}/5`,label:"Calidad promedio"},{icon:"❌",val:`${noShowCount} (${100-showRate}%)`,label:"Tasa No Show"}].map(k=>(
                  <div key={k.label} style={{...S.card,padding:"14px 16px"}}>
                    <div style={{fontSize:22}}>{k.icon}</div>
                    <div style={{fontSize:18,fontWeight:800,color:"#0f172a",marginTop:2}}>{k.val}</div>
                    <div style={{fontSize:11,color:"#94a3b8",marginTop:2}}>{k.label}</div>
                  </div>
                ))}
              </div>

              <div style={S.card}>
                <h3 style={{margin:"0 0 14px",fontSize:15,fontWeight:700}}>📈 Pipeline necesario vs. real (meta $10k/trimestre · 6% close rate)</h3>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:12,marginBottom:16}}>
                  {[
                    {label:"Pipeline necesario por AE",val:fmt$(PIPELINE_NEEDED),sub:"Para $10k al 6%",c:"#6366f1"},
                    {label:"Pipeline ponderado actual",val:fmt$(weightedPip),sub:"Ajustado por probabilidad",c:weightedPip>=Q_GOAL?"#16a34a":"#dc2626"},
                    {label:"Brecha",val:weightedPip>=Q_GOAL?`+${fmt$(weightedPip-Q_GOAL)}`:`-${fmt$(Q_GOAL-weightedPip)}`,sub:weightedPip>=Q_GOAL?"Supera la meta":"Falta para la meta",c:weightedPip>=Q_GOAL?"#16a34a":"#dc2626"},
                  ].map(({label,val,sub,c})=>(
                    <div key={label} style={{background:"#f8fafc",borderRadius:10,padding:14,border:`2px solid ${c}33`}}>
                      <div style={{fontSize:11,color:"#64748b",marginBottom:4}}>{label}</div>
                      <div style={{fontSize:22,fontWeight:800,color:c}}>{val}</div>
                      <div style={{fontSize:11,color:"#94a3b8",marginTop:2}}>{sub}</div>
                    </div>
                  ))}
                </div>
                <div style={{marginBottom:6,display:"flex",justifyContent:"space-between",fontSize:12}}>
                  <span style={{fontWeight:600}}>Progreso hacia meta trimestral</span>
                  <span style={{fontWeight:700}}>{Math.min(Math.round(weightedPip/Q_GOAL*100),999)}%</span>
                </div>
                <Bar pct={weightedPip/Q_GOAL*100} color={weightedPip>=Q_GOAL?"#16a34a":"#6366f1"} height={14}/>
                <div style={{marginTop:14,padding:12,background:weightedPip>=Q_GOAL?"#f0fdf4":"#fef2f2",borderRadius:8,fontSize:13,color:weightedPip>=Q_GOAL?"#15803d":"#dc2626",fontWeight:600}}>
                  {weightedPip>=Q_GOAL?"✅ El pipeline ponderado cubre la meta trimestral.":"⚠️ Con la calidad actual y un 6% de cierre, el pipeline no cubre la meta de $10,000 USD."}
                </div>
              </div>

              <div style={S.card}>
                <h3 style={{margin:"0 0 12px",fontSize:15,fontWeight:700}}>🔍 Calidad real de las demos</h3>
                <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>
                  {[{label:"Oportunidad real",n:califCounts["Oportunidad real"],c:"#16a34a",bg:"#dcfce7"},{label:"Prematura",n:califCounts["Prematura"],c:"#d97706",bg:"#fef3c7"},{label:"No calificada",n:califCounts["No calificada"],c:"#dc2626",bg:"#fee2e2"},{label:"Sin calificar",n:califCounts["Sin calificar"],c:"#94a3b8",bg:"#f1f5f9"}].map(({label,n,c,bg})=>(
                    <div key={label} style={{flex:1,minWidth:120,background:bg,borderRadius:10,padding:"14px 16px",border:`1px solid ${c}33`}}>
                      <div style={{fontSize:22,fontWeight:800,color:c}}>{n}</div>
                      <div style={{fontSize:12,color:c,fontWeight:600,marginTop:2}}>{label}</div>
                      <div style={{fontSize:11,color:"#94a3b8",marginTop:2}}>{totalDemos?Math.round(n/totalDemos*100):0}% del total</div>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
                <div style={S.card}>
                  <h3 style={{margin:"0 0 12px",fontSize:15,fontWeight:700}}>📍 Deals por etapa</h3>
                  {byStage.map(({s,n})=>(
                    <div key={s} style={{marginBottom:8}}>
                      <div style={{display:"flex",justifyContent:"space-between",fontSize:13,marginBottom:3}}><span>{s}</span><span style={{fontWeight:700}}>{n}</span></div>
                      <Bar pct={showList.length?n/showList.length*100:0}/>
                    </div>
                  ))}
                </div>
                <div style={S.card}>
                  <h3 style={{margin:"0 0 12px",fontSize:15,fontWeight:700}}>🌐 Origen de los deals</h3>
                  {byOrigin.map(({o,n,ns})=>(
                    <div key={o} style={{marginBottom:8}}>
                      <div style={{display:"flex",justifyContent:"space-between",fontSize:13,marginBottom:3}}>
                        <span>{o}</span><span style={{fontWeight:700}}>{n} {ns>0&&<span style={{color:"#dc2626",fontSize:11}}>· {ns} NS</span>}</span>
                      </div>
                      <Bar pct={totalDemos?n/totalDemos*100:0} color="#06b6d4"/>
                    </div>
                  ))}
                </div>
              </div>

              {byAE.length > 0 && (
                <div style={S.card}>
                  <h3 style={{margin:"0 0 12px",fontSize:15,fontWeight:700}}>👤 Performance por AE</h3>
                  <div style={{overflowX:"auto"}}>
                    <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
                      <thead>
                        <tr style={{borderBottom:"2px solid #e5e7eb"}}>
                          {["AE","Demos","No Shows","Calidad","Score","Pipeline","Ponderado","vs Meta"].map(h=>(
                            <th key={h} style={{textAlign:"left",padding:"8px 10px",color:"#64748b",fontWeight:600,whiteSpace:"nowrap"}}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {byAE.map(({ae,total,ns,avg,quality,pip,wpip})=>{
                          const sb=scoreBadge(avg),metaPct=Math.round(wpip/Q_GOAL*100);
                          return (
                            <tr key={ae} style={{borderBottom:"1px solid #f1f5f9"}}>
                              <td style={{padding:"10px 10px",fontWeight:600}}>{ae}</td>
                              <td style={{padding:"10px 10px"}}>{total}</td>
                              <td style={{padding:"10px 10px",color:ns>0?"#dc2626":"#94a3b8"}}>{ns>0?`❌ ${ns}`:"–"}</td>
                              <td style={{padding:"10px 10px"}}>{stars(quality)} {quality}</td>
                              <td style={{padding:"10px 10px"}}><Pill label={`${avg}%`} c={sb.c} bg={sb.bg}/></td>
                              <td style={{padding:"10px 10px",fontWeight:600}}>{fmt$(pip)}</td>
                              <td style={{padding:"10px 10px",fontWeight:600,color:wpip>=Q_GOAL?"#16a34a":"#dc2626"}}>{fmt$(wpip)}</td>
                              <td style={{padding:"10px 10px"}}><Pill label={`${metaPct}%`} c={metaPct>=100?"#16a34a":"#dc2626"} bg={metaPct>=100?"#dcfce7":"#fee2e2"}/></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div style={S.card}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
                  <h3 style={{margin:0,fontSize:15,fontWeight:700}}>🧠 Temas frecuentes en notas</h3>
                  <button onClick={loadTopics} disabled={notesLoading} style={{background:"#6366f1",color:"#fff",border:"none",borderRadius:8,padding:"7px 14px",fontWeight:600,fontSize:12,cursor:"pointer",opacity:notesLoading?0.7:1}}>
                    {notesLoading?"Analizando...":"Analizar con IA"}
                  </button>
                </div>
                {noteTopics.length===0
                  ? <p style={{color:"#94a3b8",fontSize:13}}>Haz clic en "Analizar con IA" para identificar temas frecuentes.</p>
                  : noteTopics.map((t,i)=>(
                    <div key={i} style={{background:"#f8fafc",borderRadius:8,padding:12,marginBottom:8}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                        <span style={{fontWeight:700,fontSize:13,color:"#0f172a"}}>{t.tema}</span>
                        <Pill label={`${t.frecuencia} menciones`} c="#3b82f6" bg="#eff6ff" style={{fontSize:12,padding:"2px 10px"}}/>
                      </div>
                      {t.ejemplo && <div style={{marginTop:4,fontSize:12,color:"#64748b",fontStyle:"italic"}}>"{t.ejemplo}"</div>}
                    </div>
                  ))
                }
              </div>
            </>)}
          </div>
        )}
      </div>
    </div>
  );
}
