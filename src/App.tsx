import React, { useState, useEffect, useRef } from 'react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot 
} from 'firebase/firestore';
import { 
  getAuth, signInAnonymously 
} from 'firebase/auth';
import { 
  Users, DollarSign, TrendingUp, Plus, Trash2, Save, PieChart, Calendar, 
  Sparkles, Wallet, Loader2, AlertCircle, Edit3, LogOut, UserCheck, Shield, 
  Lock, CheckCircle, Clock, ShoppingBag, Banknote, Settings, Key, UserX, 
  RefreshCw, MessageSquare, Send, Bot, User
} from 'lucide-react';

// --- CONFIGURAÇÃO DO FIREBASE (DASH ACADEMY) ---
const firebaseConfig = {
  apiKey: "AIzaSyBtqLxw6Q1C3jl4OQUQWs0gFL4zBlchylA",
  authDomain: "dash-academy-abc1a.firebaseapp.com",
  projectId: "dash-academy-abc1a",
  storageBucket: "dash-academy-abc1a.firebasestorage.app",
  messagingSenderId: "191725431808",
  appId: "1:191725431808:web:9b21156131278285b33ce5"
};

// Inicialização Segura
let app, db, auth;
try {
  app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
  db = getFirestore(app);
  auth = getAuth(app);
} catch (error) {
  console.error("Erro Firebase:", error);
}

// --- TIPOS ---
interface Manager { id: string; name: string; }
interface Record { 
  id: string; managerId: string; profit: number; rate: number; commission: number; 
  date: string; notes: string; shopifyStatus: 'pending'|'received'; paymentStatus: 'unpaid'|'paid'; 
}
interface ChatMessage { id: string; role: 'user'|'model'; text: string; }

// --- APP PRINCIPAL ---
export default function App() {
  // Estados Globais
  const [managers, setManagers] = useState<Manager[]>([]);
  const [records, setRecords] = useState<Record[]>([]);
  const [user, setUser] = useState<string | null>(null);
  const [view, setView] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);

  // Estados Formulários
  const [newName, setNewName] = useState('');
  const [formProfit, setFormProfit] = useState('');
  const [formManager, setFormManager] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().split('T')[0]); // Data Manual
  const [formRate, setFormRate] = useState(0);

  // Estados IA
  const [apiKey, setApiKey] = useState(localStorage.getItem('gemini_key') || '');
  const [chatMsg, setChatMsg] = useState<ChatMessage[]>([{id:'1', role:'model', text:'Olá! Como posso ajudar com os seus lucros hoje?'}]);
  const [chatInput, setChatInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // --- SINCRONIZAÇÃO FIREBASE ---
  useEffect(() => {
    if (!auth) return;
    
    // Login Anónimo
    signInAnonymously(auth).catch((err) => {
      console.error("Auth Error:", err);
      if (err.code.includes('configuration-not-found')) setAuthError(true);
    });

    // Ler Gestores
    const unsubMgr = onSnapshot(collection(db, 'managers'), snap => {
      setManagers(snap.docs.map(d => ({ id: d.id, ...d.data() } as Manager)));
    });

    // Ler Registos (Ordenados por Data)
    const unsubRec = onSnapshot(collection(db, 'records'), snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() } as Record));
      setRecords(data.sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
      setLoading(false);
    });

    return () => { unsubMgr(); unsubRec(); };
  }, []);

  // Scroll Automático Chat
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMsg, view]);

  // Cálculo Automático da Taxa
  useEffect(() => {
    const val = parseFloat(formProfit);
    if (!val) { setFormRate(0); return; }
    if (val <= 10000) setFormRate(10);
    else if (val <= 20000) setFormRate(15);
    else setFormRate(20);
  }, [formProfit]);

  // --- FUNÇÕES DE AÇÃO ---
  
  const saveManager = async () => {
    if (!newName.trim()) return;
    await addDoc(collection(db, 'managers'), { name: newName });
    setNewName('');
  };

  const deleteManager = async (id: string) => {
    if (confirm('Tem a certeza? O gestor perderá o acesso.')) {
      await deleteDoc(doc(db, 'managers', id));
    }
  };

  const saveRecord = async () => {
    const mid = user === 'admin' ? formManager : user;
    if (!mid || !formProfit) return;

    await addDoc(collection(db, 'records'), {
      managerId: mid,
      profit: parseFloat(formProfit),
      rate: formRate,
      commission: parseFloat(formProfit) * (formRate / 100),
      date: new Date(formDate).toISOString(), // Grava a data escolhida
      notes: 'Lucro Diário',
      shopifyStatus: 'pending',
      paymentStatus: 'unpaid'
    });
    
    setFormProfit('');
    // Manter a data ou resetar para hoje? Resetamos para hoje:
    setFormDate(new Date().toISOString().split('T')[0]);
    if (user === 'admin') setFormManager('');
    setView('dashboard');
  };

  const deleteRecord = async (id: string) => {
    if (confirm('ATENÇÃO: Deseja apagar este registo permanentemente?')) {
      await deleteDoc(doc(db, 'records', id));
    }
  };

  const toggleStatus = async (id: string, field: 'shopifyStatus' | 'paymentStatus', current: string) => {
    const next = current === 'pending' ? 'received' : current === 'received' ? 'pending' : current === 'unpaid' ? 'paid' : 'unpaid';
    await updateDoc(doc(db, 'records', id), { [field]: next });
  };

  // --- INTELIGÊNCIA ARTIFICIAL (GEMINI) ---
  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    if (!apiKey) { alert('Configure a chave API primeiro (Aba Definições).'); setView('settings'); return; }

    const userText = chatInput;
    setChatInput('');
    setChatMsg(prev => [...prev, { id: Date.now().toString(), role: 'user', text: userText }]);
    setAiLoading(true);

    try {
      // Contexto dos dados para a IA
      const context = {
        total_lucro: records.reduce((a,b)=>a+b.profit,0),
        pendente_shopify: records.filter(r=>r.shopifyStatus==='pending').reduce((a,b)=>a+b.commission,0),
        a_pagar_gestores: records.filter(r=>r.paymentStatus==='unpaid' && r.shopifyStatus==='received').reduce((a,b)=>a+b.commission,0),
        top_gestor: managers.find(m => m.id === records.sort((a,b)=>b.profit-a.profit)[0]?.managerId)?.name
      };

      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Aja como um analista financeiro. Dados do sistema: ${JSON.stringify(context)}. Pergunta do utilizador: "${userText}". Responda em Português, curto e direto.` }] }]
        })
      });

      const data = await res.json();
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "Não consegui processar a resposta.";
      setChatMsg(prev => [...prev, { id: Date.now().toString(), role: 'model', text: reply }]);

    } catch (error) {
      setChatMsg(prev => [...prev, { id: Date.now().toString(), role: 'model', text: "Erro ao conectar com a IA. Verifique a chave." }]);
    }
    setAiLoading(false);
  };

  // --- RENDERIZAÇÃO ---
  const visible = user === 'admin' ? records : records.filter(r => r.managerId === user);
  const format = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

  // Tela de Erro Auth
  if (authError) return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white p-8 rounded-xl shadow-lg border-l-4 border-amber-500 max-w-md">
        <h2 className="text-xl font-bold mb-2 text-slate-800">Autenticação Necessária</h2>
        <p className="text-slate-600 mb-4">Vá ao Firebase Console &gt; Authentication e ative o fornecedor <strong>"Anônimo"</strong>.</p>
        <button onClick={()=>window.location.reload()} className="bg-amber-500 text-white px-4 py-2 rounded hover:bg-amber-600 w-full font-bold">Já Ativei, Tentar Novamente</button>
      </div>
    </div>
  );

  // Loading
  if (loading) return <div className="h-screen flex items-center justify-center"><Loader2 className="animate-spin text-blue-600" size={48}/></div>;

  // Tela de Login
  if (!user) return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
      <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md">
        <div className="text-center mb-8">
          <div className="bg-blue-600 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 text-white shadow-lg"><TrendingUp size={32}/></div>
          <h1 className="text-2xl font-bold text-slate-800">Comissões Online</h1>
          <p className="text-slate-400 text-sm">Dash Academy System</p>
        </div>
        <button onClick={() => setUser('admin')} className="w-full bg-slate-800 text-white p-4 rounded-xl flex items-center gap-4 mb-6 hover:bg-slate-700">
          <Shield/> <div><div className="font-bold">Administrador</div><div className="text-xs opacity-70">Acesso Total</div></div>
        </button>
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-400 uppercase">Gestores</p>
          {managers.map(m => (
            <button key={m.id} onClick={() => setUser(m.id)} className="w-full border p-3 rounded-lg flex items-center gap-3 hover:bg-slate-50">
              <UserCheck className="text-blue-500"/> {m.name}
            </button>
          ))}
          {managers.length === 0 && <p className="text-sm text-slate-400 italic">Nenhum gestor.</p>}
        </div>
      </div>
    </div>
  );

  // APLICATIVO
  return (
    <div className="min-h-screen font-sans text-slate-800">
      {/* HEADER */}
      <header className="bg-slate-900 text-white p-4 sticky top-0 z-10 shadow-md">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <div className="font-bold text-lg flex items-center gap-2"><TrendingUp className="text-blue-400"/> {user === 'admin' ? 'Admin' : 'Portal Gestor'}</div>
          <div className="flex gap-2">
            <button onClick={() => setView('dashboard')} className={`p-2 rounded ${view==='dashboard'?'bg-white/20':''}`}><PieChart size={20}/></button>
            {user === 'admin' && <button onClick={() => setView('managers')} className={`p-2 rounded ${view==='managers'?'bg-white/20':''}`}><Users size={20}/></button>}
            <button onClick={() => setView('chat')} className={`p-2 rounded ${view==='chat'?'bg-white/20':''}`}><MessageSquare size={20}/></button>
            <button onClick={() => setView('settings')} className={`p-2 rounded ${view==='settings'?'bg-white/20':''}`}><Settings size={20}/></button>
            <button onClick={() => setUser(null)} className="p-2 ml-2 hover:text-red-300"><LogOut size={20}/></button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4">
        {/* DASHBOARD */}
        {view === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-xl shadow-sm border">
                <div className="text-xs font-bold text-slate-400 uppercase">Lucro Total</div>
                <div className="text-2xl font-bold">{format(visible.reduce((a,b)=>a+b.profit,0))}</div>
              </div>
              <div className="bg-white p-5 rounded-xl shadow-sm border">
                <div className="text-xs font-bold text-slate-400 uppercase">A Pagar (Recebido Shopify)</div>
                <div className="text-2xl font-bold text-amber-600">{format(visible.filter(r=>r.paymentStatus==='unpaid' && r.shopifyStatus==='received').reduce((a,b)=>a+b.commission,0))}</div>
              </div>
              <div className="bg-white p-5 rounded-xl shadow-sm border">
                <div className="text-xs font-bold text-slate-400 uppercase">Total Pago</div>
                <div className="text-2xl font-bold text-green-600">{format(visible.filter(r=>r.paymentStatus==='paid').reduce((a,b)=>a+b.commission,0))}</div>
              </div>
            </div>

            <div className="flex justify-between items-end">
              <h2 className="font-bold text-lg">Extrato</h2>
              <button onClick={() => setView('new')} className="bg-blue-600 text-white px-4 py-2 rounded-lg flex gap-2 font-bold shadow hover:bg-blue-700"><Plus/> Novo</button>
            </div>

            <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b text-slate-500">
                  <tr>
                    <th className="p-3">Data</th>
                    {user === 'admin' && <th className="p-3">Gestor</th>}
                    <th className="p-3 text-right">Lucro</th>
                    <th className="p-3 text-right">Comissão</th>
                    <th className="p-3 text-center">Shopify</th>
                    <th className="p-3 text-center">Pagamento</th>
                    {user === 'admin' && <th className="p-3 text-center">Apagar</th>}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {visible.map(r => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="p-3">{new Date(r.date).toLocaleDateString()}</td>
                      {user === 'admin' && <td className="p-3 font-medium">{managers.find(m=>m.id===r.managerId)?.name}</td>}
                      <td className="p-3 text-right">{format(r.profit)}</td>
                      <td className="p-3 text-right font-bold text-green-700">{format(r.commission)}</td>
                      <td className="p-3 text-center">
                        <button disabled={user!=='admin'} onClick={()=>toggleStatus(r.id,'shopifyStatus',r.shopifyStatus)} className={`px-2 py-1 rounded text-xs font-bold ${r.shopifyStatus==='received'?'bg-blue-100 text-blue-700':'bg-slate-100 text-slate-500'}`}>
                          {r.shopifyStatus==='received'?'Recebido':'Pendente'}
                        </button>
                      </td>
                      <td className="p-3 text-center">
                        <button disabled={user!=='admin'} onClick={()=>toggleStatus(r.id,'paymentStatus',r.paymentStatus)} className={`px-2 py-1 rounded text-xs font-bold ${r.paymentStatus==='paid'?'bg-green-100 text-green-700':'bg-amber-100 text-amber-700'}`}>
                          {r.paymentStatus==='paid'?'PAGO':'A Pagar'}
                        </button>
                      </td>
                      {user === 'admin' && (
                        <td className="p-3 text-center">
                          <button onClick={()=>deleteRecord(r.id)} className="text-red-400 hover:text-red-600"><Trash2 size={16}/></button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* NOVO REGISTO */}
        {view === 'new' && (
          <div className="max-w-md mx-auto bg-white p-6 rounded-xl shadow-lg">
            <h2 className="font-bold text-xl mb-4 flex gap-2 items-center"><DollarSign className="text-green-600"/> Lançar Lucro</h2>
            
            <label className="block text-xs font-bold text-slate-500 mb-1">DATA</label>
            <input type="date" value={formDate} onChange={e=>setFormDate(e.target.value)} className="w-full border p-3 rounded-lg mb-4"/>

            {user === 'admin' && (
              <>
                <label className="block text-xs font-bold text-slate-500 mb-1">GESTOR</label>
                <select value={formManager} onChange={e=>setFormManager(e.target.value)} className="w-full border p-3 rounded-lg mb-4">
                  <option value="">Selecione...</option>
                  {managers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </>
            )}

            <label className="block text-xs font-bold text-slate-500 mb-1">LUCRO DO DIA (R$)</label>
            <input type="number" value={formProfit} onChange={e=>setFormProfit(e.target.value)} className="w-full border p-3 rounded-lg mb-4 text-lg font-bold"/>

            <div className="bg-slate-50 p-3 rounded mb-6 text-sm">
              Taxa Automática: <strong>{formRate}%</strong> <br/>
              Comissão: <strong className="text-green-600">{format(parseFloat(formProfit||'0')*(formRate/100))}</strong>
            </div>

            <div className="flex gap-2">
              <button onClick={()=>setView('dashboard')} className="flex-1 p-3 rounded-lg border">Cancelar</button>
              <button onClick={saveRecord} className="flex-1 p-3 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700">Salvar</button>
            </div>
          </div>
        )}

        {/* GESTORES */}
        {view === 'managers' && (
          <div className="max-w-md mx-auto bg-white p-6 rounded-xl shadow-lg">
            <h2 className="font-bold text-xl mb-4">Gerir Equipa</h2>
            <div className="flex gap-2 mb-6">
              <input value={newName} onChange={e=>setNewName(e.target.value)} placeholder="Nome do Gestor" className="flex-1 border p-2 rounded-lg"/>
              <button onClick={saveManager} className="bg-green-600 text-white px-4 rounded-lg"><Save/></button>
            </div>
            <div className="space-y-2">
              {managers.map(m => (
                <div key={m.id} className="flex justify-between items-center p-3 border rounded-lg">
                  <span className="font-bold">{m.name}</span>
                  <button onClick={()=>deleteManager(m.id)} className="text-red-400 hover:text-red-600"><Trash2 size={18}/></button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CONFIGURAÇÕES */}
        {view === 'settings' && (
          <div className="max-w-md mx-auto bg-white p-6 rounded-xl shadow-lg">
            <h2 className="font-bold text-xl mb-4 flex gap-2 items-center"><Sparkles className="text-purple-600"/> Configurar IA</h2>
            <label className="block text-xs font-bold text-slate-500 mb-1">CHAVE API GEMINI</label>
            <input type="text" value={apiKey} onChange={e=>setApiKey(e.target.value)} className="w-full border p-3 rounded-lg mb-4" placeholder="AIza..."/>
            <button onClick={()=>{localStorage.setItem('gemini_key', apiKey); alert('Salvo!'); setView('dashboard');}} className="w-full bg-purple-600 text-white p-3 rounded-lg font-bold">Salvar Chave</button>
            <p className="text-xs text-slate-400 mt-4 text-center">Necessário para o Chatbot funcionar.</p>
          </div>
        )}

        {/* CHAT IA */}
        {view === 'chat' && (
          <div className="max-w-2xl mx-auto bg-white h-[600px] flex flex-col rounded-xl shadow-lg overflow-hidden border">
            <div className="bg-purple-600 text-white p-4 flex items-center gap-2"><Bot/> Assistente Financeiro</div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
              {chatMsg.map(msg => (
                <div key={msg.id} className={`flex ${msg.role==='user'?'justify-end':'justify-start'}`}>
                  <div className={`max-w-[80%] p-3 rounded-xl text-sm ${msg.role==='user'?'bg-purple-600 text-white':'bg-white border text-slate-800'}`}>
                    {msg.text}
                  </div>
                </div>
              ))}
              {aiLoading && <div className="text-xs text-slate-400 p-2">Escrevendo...</div>}
              <div ref={chatEndRef}/>
            </div>
            <form onSubmit={sendChat} className="p-3 border-t bg-white flex gap-2">
              <input value={chatInput} onChange={e=>setChatInput(e.target.value)} placeholder="Pergunte sobre os lucros..." className="flex-1 border p-2 rounded-lg"/>
              <button disabled={aiLoading} className="bg-purple-600 text-white p-2 rounded-lg"><Send size={20}/></button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}