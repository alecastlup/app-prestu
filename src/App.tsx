import React, { useState, useEffect, useMemo, ErrorInfo, ReactNode } from 'react';
import { 
  DollarSign, 
  Plus, 
  Minus, 
  Trash2, 
  Download, 
  RefreshCcw, 
  Settings, 
  History, 
  LogOut, 
  LogIn, 
  PlusCircle, 
  PieChart,
  Wallet,
  TrendingUp,
  TrendingDown,
  Brain,
  Calculator,
  Calendar,
  PiggyBank,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Tag
} from 'lucide-react';
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import { motion, AnimatePresence } from 'motion/react';
import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  doc, 
  getDoc, 
  setDoc, 
  collection, 
  addDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  handleFirestoreError,
  OperationType,
  FirebaseUser
} from './firebase';
import { serverTimestamp } from 'firebase/firestore';

ChartJS.register(ArcElement, Tooltip, Legend);

interface Transaction {
  id: string;
  fecha: string;
  flujo: string;
  categoria: string;
  descripcion: string;
  monto: number;
  tipo: 'ingreso' | 'gasto';
  createdAt?: any;
}

interface SavingsGoal {
  id: string;
  nombre: string;
  objetivo: number;
  actual: number;
  historial?: SavingsHistoryItem[];
  createdAt?: any;
}

interface SavingsHistoryItem {
  id: string;
  fecha: string;
  monto: number;
  createdAt?: any;
}

const FLUJO_OPTIONS = [
  "Ingreso Fijo",
  "Ingreso Variable",
  "Gasto Fijo",
  "Gasto Variable"
];

const SUB_CATEGORIES: Record<string, string[]> = {
  "Ingreso Fijo": ["Sueldo", "Pensión", "Alquiler", "Otros"],
  "Ingreso Variable": ["Ventas", "Bonos", "Premios", "Otros"],
  "Gasto Fijo": ["Alquiler", "Expensas", "Servicios", "Seguros", "Otros"],
  "Gasto Variable": ["Celular", "Transporte", "Librería", "Kiosco", "Salidas", "Juntadas", "Ropa", "Peluquería", "Otros"]
};

const DEFAULT_CATEGORIES = SUB_CATEGORIES["Gasto Variable"];

// Error Boundary Component
class ErrorBoundary extends React.Component<any, any> {
  public state = { hasError: false, error: null };

  constructor(props: any) {
    super(props);
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      let message = "Algo salió mal.";
      try {
        const parsed = JSON.parse(this.state.error.message);
        if (parsed.error) message = `Error de base de datos: ${parsed.error}`;
      } catch (e) {
        message = this.state.error.message || message;
      }

      return (
        <div className="min-h-screen bg-bapro-black bg-grid flex items-center justify-center p-6 font-sans">
          <div className="bg-white sticker-border sticker-shadow rounded-[40px] p-8 w-full max-w-md text-center">
            <div className="w-20 h-20 bg-bapro-pink sticker-border rounded-3xl flex items-center justify-center mx-auto mb-6 rotate-3">
              <Brain className="text-white w-12 h-12" />
            </div>
            <h1 className="text-3xl font-display uppercase mb-2 tracking-tight">¡Ups!</h1>
            <p className="text-sm text-gray-500 font-bold mb-8">{message}</p>
            <button 
              onClick={() => window.location.reload()}
              className="w-full bg-bapro-green text-white font-display text-xl py-4 rounded-2xl sticker-border sticker-shadow active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
            >
              REINTENTAR
            </button>
          </div>
        </div>
      );
    }

    return (this as any).props.children;
  }
}

function BudgetApp() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [userName, setUserName] = useState('');
  const [tempName, setTempName] = useState('');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [activeTab, setActiveTab] = useState<'cuentas' | 'ahorro' | 'presupuesto'>('cuentas');
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [fecha, setFecha] = useState(() => new Date().toISOString().split('T')[0]);
  const [flujo, setFlujo] = useState(FLUJO_OPTIONS[0]);
  const [categoria, setCategoria] = useState(SUB_CATEGORIES[FLUJO_OPTIONS[0]][0]);
  const [descripcion, setDescripcion] = useState('');
  const [monto, setMonto] = useState('');
  const [nuevaCat, setNuevaCat] = useState('');
  const [mostrarAddCat, setMostrarAddCat] = useState(false);
  const [mostrarConfig, setMostrarConfig] = useState(false);
  const [customAlert, setCustomAlert] = useState<{ show: boolean, message: string }>({ show: false, message: '' });
  const [filtroCategoria, setFiltroCategoria] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{ show: boolean, title: string, message: string, confirmText?: string, onConfirm: () => void }>({ 
    show: false, 
    title: '', 
    message: '', 
    confirmText: 'CONFIRMAR',
    onConfirm: () => {} 
  });
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallBtn, setShowInstallBtn] = useState(false);

  // Savings Goal Form State
  const [goalNombre, setGoalNombre] = useState('');
  const [goalObjetivo, setGoalObjetivo] = useState('');
  const [goalActual, setGoalActual] = useState('');
  const [mostrarAddGoal, setMostrarAddGoal] = useState(false);
  const [goalAporteMonto, setGoalAporteMonto] = useState('');
  const [goalAporteFecha, setGoalAporteFecha] = useState(() => new Date().toISOString().split('T')[0]);
  const [goalAporteId, setGoalAporteId] = useState<string | null>(null);

  // PWA Install Prompt
  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallBtn(true);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
      setShowInstallBtn(false);
    }
  };

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            setUserName(userDoc.data().name);
          } else {
            const name = firebaseUser.displayName || 'Usuario';
            await setDoc(doc(db, 'users', firebaseUser.uid), {
              name,
              email: firebaseUser.email,
              role: 'user'
            });
            setUserName(name);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
        }
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Real-time Transactions & Categories
  useEffect(() => {
    if (!user || !isAuthReady) return;

    const transactionsPath = `users/${user.uid}/transactions`;
    const qTransactions = query(collection(db, transactionsPath), orderBy('fecha', 'desc'));
    const unsubTransactions = onSnapshot(qTransactions, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction));
      setTransactions(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, transactionsPath);
    });

    const categoriesPath = `users/${user.uid}/categories`;
    const unsubCategories = onSnapshot(collection(db, categoriesPath), (snapshot) => {
      const customCats = snapshot.docs.map(doc => doc.data().name);
      const currentSubCats = SUB_CATEGORIES[flujo] || [];
      setCategories([...currentSubCats, ...customCats]);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, categoriesPath);
    });

    const savingsPath = `users/${user.uid}/savingsGoals`;
    const unsubSavings = onSnapshot(collection(db, savingsPath), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SavingsGoal));
      setSavingsGoals(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, savingsPath);
    });

    return () => {
      unsubTransactions();
      unsubCategories();
      unsubSavings();
    };
  }, [user, isAuthReady, flujo, selectedMonth]);

  const handleFlujoChange = (newFlujo: string) => {
    setFlujo(newFlujo);
    const subCats = SUB_CATEGORIES[newFlujo] || [];
    setCategoria(subCats[0] || '');
  };

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login Error", error);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setTransactions([]);
      setUserName('');
    } catch (error) {
      console.error("Logout Error", error);
    }
  };

  const changeMonth = (delta: number) => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month - 1 + delta, 1);
    setSelectedMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  };

  const filteredByMonth = useMemo(() => {
    return transactions.filter(t => t.fecha.startsWith(selectedMonth));
  }, [transactions, selectedMonth]);

  const monthIncome = useMemo(() => 
    filteredByMonth.filter(t => t.tipo === 'ingreso').reduce((acc, t) => acc + t.monto, 0)
  , [filteredByMonth]);

  const monthExpenses = useMemo(() => 
    filteredByMonth.filter(t => t.tipo === 'gasto').reduce((acc, t) => acc + t.monto, 0)
  , [filteredByMonth]);

  const guardarNombre = async () => {
    if (tempName.trim() && user) {
      try {
        await setDoc(doc(db, 'users', user.uid), { name: tempName.trim() }, { merge: true });
        setUserName(tempName.trim());
        setMostrarConfig(false);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
  };

  const agregarCategoria = async () => {
    const nombre = nuevaCat.trim();
    if (!nombre || !user) return;
    if (categories.includes(nombre)) {
      setCustomAlert({ show: true, message: "Esta categoría ya existe." });
      return;
    }
    
    const path = `users/${user.uid}/categories`;
    try {
      await addDoc(collection(db, path), { name: nombre });
      setCategoria(nombre);
      setNuevaCat('');
      setMostrarAddCat(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const sortedTransactions = useMemo(() => {
    let filtered = [...transactions];
    if (filtroCategoria) {
      filtered = filtered.filter(t => t.categoria === filtroCategoria);
    }
    return filtered.sort((a, b) => {
      const dateA = new Date(a.fecha || "2000-01-01").getTime();
      const dateB = new Date(b.fecha || "2000-01-01").getTime();
      return dateB - dateA;
    });
  }, [transactions, filtroCategoria]);

  const balance = useMemo(() => {
    return transactions.reduce((acc, curr) => {
      return curr.tipo === 'ingreso' ? acc + curr.monto : acc - curr.monto;
    }, 0);
  }, [transactions]);

  const chartData = useMemo(() => {
    const expenses = transactions.filter(t => t.tipo === 'gasto');
    const totalsByCategory: Record<string, number> = {};
    
    expenses.forEach(t => {
      totalsByCategory[t.categoria] = (totalsByCategory[t.categoria] || 0) + t.monto;
    });

    const labels = Object.keys(totalsByCategory);
    const data = Object.values(totalsByCategory);

    return {
      labels,
      datasets: [
        {
          data,
          backgroundColor: [
            '#7db61c', '#004b8d', '#00a19b', '#f59e0b', '#8b5cf6', '#6b7280',
          ],
          borderWidth: 0,
        },
      ],
    };
  }, [transactions]);

  const agregarTransaccion = async () => {
    if (!descripcion) {
      setCustomAlert({ show: true, message: "rellena este campo" });
      return;
    }
    if (!fecha || !monto || !user) {
      setCustomAlert({ show: true, message: "Por favor, completa todos los campos." });
      return;
    }

    const tipo = flujo.toLowerCase().includes('ingreso') ? 'ingreso' : 'gasto';
    const path = `users/${user.uid}/transactions`;
    try {
      await addDoc(collection(db, path), {
        fecha,
        flujo,
        categoria,
        descripcion,
        monto: parseFloat(monto),
        tipo,
        createdAt: serverTimestamp()
      });
      setDescripcion('');
      setMonto('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const agregarSavingsGoal = async () => {
    if (!goalNombre || !goalObjetivo || !user) {
      setCustomAlert({ show: true, message: "Por favor, completa los campos del ahorro." });
      return;
    }

    const path = `users/${user.uid}/savingsGoals`;
    try {
      await addDoc(collection(db, path), {
        nombre: goalNombre,
        objetivo: parseFloat(goalObjetivo),
        actual: parseFloat(goalActual || '0'),
        createdAt: serverTimestamp()
      });
      setGoalNombre('');
      setGoalObjetivo('');
      setGoalActual('');
      setMostrarAddGoal(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const actualizarAhorro = async (id: string, montoAporte: number, fechaAporte: string) => {
    if (!user || isNaN(montoAporte) || montoAporte <= 0) {
      setCustomAlert({ show: true, message: "Por favor, ingresa un monto válido." });
      return;
    }
    const goal = savingsGoals.find(g => g.id === id);
    if (!goal) return;

    const path = `users/${user.uid}/savingsGoals/${id}`;
    const historyPath = `${path}/history`;
    
    try {
      // Add to history subcollection
      await addDoc(collection(db, historyPath), {
        monto: montoAporte,
        fecha: fechaAporte,
        createdAt: serverTimestamp()
      });

      // Update actual amount
      await setDoc(doc(db, path), { 
        actual: goal.actual + montoAporte 
      }, { merge: true });
      
      setGoalAporteId(null);
      setGoalAporteMonto('');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const [savingsHistory, setSavingsHistory] = useState<Record<string, SavingsHistoryItem[]>>({});

  useEffect(() => {
    if (!user || !isAuthReady || savingsGoals.length === 0) return;

    const unsubscribes = savingsGoals.map(goal => {
      const historyPath = `users/${user.uid}/savingsGoals/${goal.id}/history`;
      const q = query(collection(db, historyPath), orderBy('fecha', 'desc'));
      
      return onSnapshot(q, (snapshot) => {
        const history = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SavingsHistoryItem));
        setSavingsHistory(prev => ({ ...prev, [goal.id]: history }));
      });
    });

    return () => unsubscribes.forEach(unsub => unsub());
  }, [user, isAuthReady, savingsGoals]);

  const borrarAhorro = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/savingsGoals/${id}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const borrarItem = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/transactions/${id}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const reiniciarMes = async () => {
    if (!user) return;
    setConfirmModal({
      show: true,
      title: '¿REINICIAR TODO?',
      message: '¿Estás seguro de que quieres empezar de cero? Esto borrará todas tus transacciones permanentES.',
      confirmText: 'SÍ, REINICIAR',
      onConfirm: async () => {
        try {
          for (const t of transactions) {
            await deleteDoc(doc(db, `users/${user.uid}/transactions/${t.id}`));
          }
          setConfirmModal(prev => ({ ...prev, show: false }));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/transactions`);
        }
      }
    });
  };

  const exportarCSV = () => {
    if (transactions.length === 0) {
      setCustomAlert({ show: true, message: "No hay datos para exportar." });
      return;
    }

    let csv = "sep=;\n"; 
    csv += "Fecha;Tipo;Categoria;Descripcion;Monto\n";

    transactions.forEach(item => {
      const descLimpia = `"${item.descripcion.replace(/"/g, '""')}"`;
      const [y, m, d] = item.fecha.split('-');
      const fechaFormateada = `${d}/${m}/${y}`;
      
      const fila = `${fechaFormateada};${item.tipo};${item.categoria};${descLimpia};${item.monto}\n`;
      csv += fila;
    });

    const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `presupuesto_${userName || 'usuario'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return "Sin fecha";
    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-bapro-black bg-grid flex flex-col items-center justify-center gap-6">
        <div className="relative">
          <Brain className="text-bapro-pink w-16 h-16 animate-bounce" />
          <div className="absolute -top-2 -right-2 bg-bapro-yellow sticker-border rounded-full p-1 animate-pulse">
            <DollarSign size={16} className="text-black" />
          </div>
        </div>
        <p className="text-white font-display text-2xl tracking-widest animate-pulse">CARGANDO DATA...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-bapro-black bg-grid flex items-center justify-center p-6 font-sans">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white sticker-border sticker-shadow rounded-[40px] p-10 w-full max-w-md text-center relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 w-full h-4 bg-bapro-yellow bg-checkered sticker-border border-t-0 border-x-0" />
          
          <div className="w-24 h-24 bg-bapro-blue sticker-border rounded-[32px] flex items-center justify-center mx-auto mb-8 -rotate-6">
            <Brain className="text-white w-14 h-14" />
          </div>
          
          <h1 className="text-4xl font-display uppercase mb-2 tracking-tighter leading-none">
            mi APP de <span className="text-bapro-pink">presupuesto</span>
          </h1>
          <p className="text-xs text-gray-400 font-black uppercase tracking-[0.2em] mb-10">Tu aplicación de presupuesto para organizar tus finanzas</p>
          
          <button 
            onClick={handleLogin}
            className="w-full bg-bapro-yellow text-black font-display text-xl py-5 rounded-3xl sticker-border sticker-shadow flex items-center justify-center gap-4 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
          >
            <LogIn size={24} />
            INGRESAR CON GOOGLE
          </button>
          
          <div className="mt-12 flex items-center justify-center gap-2 opacity-30">
            <div className="w-8 h-8 bg-bapro-green rounded-lg sticker-border" />
            <div className="w-8 h-8 bg-bapro-pink rounded-lg sticker-border rotate-12" />
            <div className="w-8 h-8 bg-bapro-blue rounded-lg sticker-border -rotate-12" />
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bapro-light bg-grid pb-32 font-sans selection:bg-bapro-yellow selection:text-black">
      {/* Header Estilo Manual */}
      <header className="bg-white sticker-border border-t-0 border-x-0 px-6 py-6 sticky top-0 z-40">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-bapro-pink sticker-border rounded-2xl flex items-center justify-center -rotate-3">
              <Brain className="text-white w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-display uppercase leading-none tracking-tight">
                HOLA, <span className="text-bapro-blue">{userName.split(' ')[0]}</span>
              </h1>
            </div>
          </div>
          <button 
            onClick={() => setMostrarConfig(true)}
            className="w-10 h-10 bg-gray-50 sticker-border rounded-xl flex items-center justify-center hover:bg-bapro-yellow transition-colors"
          >
            <Settings size={20} />
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-6 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          {/* Columna Izquierda: Balance y Formulario */}
          <div className="md:col-span-5 space-y-8">
            {/* Balance Card Estilo Sticker */}
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-bapro-blue sticker-border sticker-shadow rounded-[32px] p-8 text-white relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16 blur-3xl" />
              <div className="relative z-10">
                <p className="text-[10px] font-black uppercase tracking-[0.3em] opacity-80 mb-2">Saldo Disponible</p>
                <h2 className="text-4xl lg:text-5xl font-display tracking-tighter">
                  ${balance.toLocaleString('es-AR', { minimumFractionDigits: 2 })}
                </h2>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button 
                    onClick={exportarCSV}
                    className="bg-white text-bapro-blue px-4 py-2 rounded-xl sticker-border text-[10px] font-black uppercase flex items-center gap-2 hover:bg-bapro-yellow hover:text-black transition-colors"
                  >
                    <Download size={14} /> EXPORTAR
                  </button>
                  <button 
                    onClick={reiniciarMes}
                    className="bg-bapro-pink text-white px-4 py-2 rounded-xl sticker-border text-[10px] font-black uppercase flex items-center gap-2 hover:bg-white hover:text-bapro-pink transition-colors"
                  >
                    <RefreshCcw size={14} /> REINICIAR
                  </button>
                </div>
              </div>
            </motion.div>

            {activeTab === 'cuentas' && (
              <div className="bg-white sticker-border sticker-shadow rounded-[32px] p-6 space-y-6 relative">
                <div className="absolute -top-3 -right-3 w-12 h-12 bg-bapro-yellow sticker-border rounded-2xl flex items-center justify-center rotate-12 z-10">
                  <Calculator className="text-black w-6 h-6" />
                </div>
                
                <div className="flex bg-gray-100 p-1.5 rounded-2xl sticker-border">
                  {FLUJO_OPTIONS.map(opt => (
                    <button
                      key={opt}
                      onClick={() => handleFlujoChange(opt)}
                      className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase transition-all ${
                        flujo === opt ? 'bg-white sticker-border sticker-shadow -translate-y-1' : 'text-gray-400'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest ml-1">Fecha</label>
                      <div className="relative">
                        <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                        <input 
                          type="date" 
                          value={fecha}
                          onChange={(e) => setFecha(e.target.value)}
                          className="w-full pl-12 pr-4 py-3.5 bg-gray-50 sticker-border rounded-2xl text-sm font-bold outline-none focus:bg-white"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest ml-1">Monto</label>
                      <div className="relative">
                        <DollarSign className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                        <input 
                          type="number" 
                          placeholder="0.00"
                          value={monto}
                          onChange={(e) => setMonto(e.target.value)}
                          className="w-full pl-12 pr-4 py-3.5 bg-gray-50 sticker-border rounded-2xl text-sm font-bold outline-none focus:bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest ml-1">Categoría</label>
                    <div className="flex gap-2">
                      <select 
                        value={categoria}
                        onChange={(e) => setCategoria(e.target.value)}
                        className="flex-1 px-4 py-3.5 bg-gray-50 sticker-border rounded-2xl text-sm font-bold outline-none appearance-none focus:bg-white"
                      >
                        {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                      </select>
                      <button 
                        onClick={() => setMostrarAddCat(!mostrarAddCat)}
                        className="w-14 h-14 bg-bapro-blue text-white sticker-border rounded-2xl flex items-center justify-center active:translate-y-1 transition-all"
                      >
                        <Plus size={24} />
                      </button>
                    </div>
                  </div>

                  <AnimatePresence>
                    {mostrarAddCat && (
                      <motion.div 
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="p-4 bg-bapro-blue/5 sticker-border rounded-2xl flex gap-2">
                          <input 
                            type="text" 
                            placeholder="Nueva categoría..."
                            value={nuevaCat}
                            onChange={(e) => setNuevaCat(e.target.value)}
                            className="flex-1 px-4 py-2 bg-white sticker-border rounded-xl text-xs font-bold outline-none"
                          />
                          <button 
                            onClick={agregarCategoria}
                            className="bg-bapro-blue text-white px-4 py-2 rounded-xl sticker-border text-[10px] font-black uppercase"
                          >
                            AÑADIR
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="space-y-1.5">
                    <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest ml-1">Descripción</label>
                    <input 
                      type="text" 
                      placeholder="Descripción del movimiento"
                      value={descripcion}
                      onChange={(e) => setDescripcion(e.target.value)}
                      className="w-full px-4 py-3.5 bg-gray-50 sticker-border rounded-2xl text-sm font-bold outline-none focus:bg-white"
                    />
                  </div>

                  <button 
                    onClick={agregarTransaccion}
                    className="w-full bg-bapro-green text-white font-display text-xl py-5 rounded-[24px] sticker-border sticker-shadow flex items-center justify-center gap-3 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all mt-4"
                  >
                    <PlusCircle size={24} />
                    GUARDAR MOVIMIENTO
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Columna Derecha: Gráficos e Historial */}
          <div className="md:col-span-7 space-y-8">
            {activeTab === 'cuentas' && (
              <>
                {/* Resumen del Mes */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-white sticker-border sticker-shadow rounded-3xl p-5">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-6 h-6 bg-bapro-green/20 rounded-lg flex items-center justify-center">
                        <TrendingUp size={14} className="text-bapro-green" />
                      </div>
                      <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Ingresos</span>
                    </div>
                    <p className="text-xl font-display text-bapro-green">${monthIncome.toLocaleString('es-AR')}</p>
                  </div>
                  <div className="bg-white sticker-border sticker-shadow rounded-3xl p-5">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-6 h-6 bg-bapro-pink/20 rounded-lg flex items-center justify-center">
                        <TrendingDown size={14} className="text-bapro-pink" />
                      </div>
                      <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Gastos</span>
                    </div>
                    <p className="text-xl font-display text-bapro-pink">${monthExpenses.toLocaleString('es-AR')}</p>
                  </div>
                </div>

                {/* Gráfico de Gastos */}
                {transactions.some(t => t.tipo === 'gasto') && (
                  <div className="bg-white sticker-border sticker-shadow rounded-[32px] p-8">
                    <div className="flex justify-between items-center mb-6">
                      <h3 className="text-sm font-display uppercase flex items-center gap-2">
                        <PieChart size={18} className="text-bapro-pink" /> Distribución de Gastos
                      </h3>
                      {filtroCategoria && (
                        <button 
                          onClick={() => setFiltroCategoria(null)}
                          className="text-[10px] font-black text-bapro-pink uppercase tracking-widest hover:underline"
                        >
                          Limpiar Filtro
                        </button>
                      )}
                    </div>
                    <div className="h-64 relative">
                      <Doughnut 
                        data={chartData} 
                        options={{ 
                          cutout: '75%',
                          plugins: { legend: { display: false } },
                          maintainAspectRatio: false,
                          onHover: (event, elements) => {
                            const target = (event as any).native?.target as HTMLElement;
                            if (target) {
                              target.style.cursor = elements.length > 0 ? 'pointer' : 'default';
                            }
                          },
                          onClick: (_, elements) => {
                            if (elements.length > 0) {
                              const index = elements[0].index;
                              const label = chartData.labels[index];
                              setFiltroCategoria(label === filtroCategoria ? null : label);
                            }
                          }
                        }} 
                      />
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest">
                          {filtroCategoria ? 'Filtrado por' : 'Total Gastos'}
                        </p>
                        <p className="text-2xl font-display text-bapro-pink truncate max-w-[120px] text-center">
                          {filtroCategoria 
                            ? filtroCategoria 
                            : `$${transactions.filter(t => t.tipo === 'gasto').reduce((a, b) => a + b.monto, 0).toLocaleString()}`
                          }
                        </p>
                      </div>
                    </div>
                    <div className="mt-8 grid grid-cols-2 gap-4">
                      {chartData.labels.map((label, i) => (
                        <button 
                          key={label} 
                          onClick={() => setFiltroCategoria(label === filtroCategoria ? null : label)}
                          className={`flex items-center gap-2 transition-all p-1 rounded-lg ${filtroCategoria === label ? 'bg-gray-100 ring-1 ring-gray-200' : 'hover:bg-gray-50'}`}
                        >
                          <div className="w-3 h-3 rounded-full sticker-border shrink-0" style={{ backgroundColor: chartData.datasets[0].backgroundColor[i] }} />
                          <span className={`text-[10px] font-bold truncate ${filtroCategoria === label ? 'text-bapro-pink' : 'text-gray-500'}`}>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Historial de Movimientos */}
                <div className="space-y-4">
                  <div className="flex justify-between items-center px-2">
                    <h3 className="text-sm font-display uppercase flex items-center gap-2">
                      <History size={18} className="text-bapro-blue" /> 
                      {filtroCategoria ? `Movimientos: ${filtroCategoria}` : 'Últimos Movimientos'}
                    </h3>
                    {filtroCategoria && (
                      <button 
                        onClick={() => setFiltroCategoria(null)}
                        className="text-[10px] font-black text-bapro-blue uppercase tracking-widest hover:underline"
                      >
                        Ver Todo
                      </button>
                    )}
                  </div>
                  <div className="space-y-3">
                    <AnimatePresence mode="popLayout">
                      {sortedTransactions.map((item) => (
                        <motion.div 
                          layout
                          key={item.id}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, scale: 0.95 }}
                          className="bg-white sticker-border rounded-3xl p-4 flex items-center justify-between group hover:sticker-shadow transition-all"
                        >
                          <div className="flex items-center gap-4 min-w-0">
                            <div className={`w-12 h-12 rounded-2xl sticker-border flex items-center justify-center shrink-0 ${
                              item.tipo === 'ingreso' ? 'bg-bapro-blue text-white rotate-3' : 'bg-bapro-green text-white -rotate-3'
                            }`}>
                              {item.tipo === 'ingreso' ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
                            </div>
                            <div className="min-w-0">
                              <p className="font-black text-sm text-bapro-black truncate">{item.descripcion}</p>
                              <p className="text-[9px] text-gray-400 font-bold uppercase tracking-wider">
                                {item.categoria} • {formatDate(item.fecha)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className={`font-display text-lg whitespace-nowrap ${item.tipo === 'ingreso' ? 'text-bapro-blue' : 'text-bapro-green'}`}>
                              {item.tipo === 'ingreso' ? '+' : '-'}${item.monto.toLocaleString('es-AR')}
                            </span>
                            <button 
                              onClick={() => borrarItem(item.id)}
                              className="opacity-0 group-hover:opacity-100 text-gray-200 hover:text-bapro-pink transition-all p-2"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                    {transactions.length === 0 && (
                      <div className="bg-white/50 border-2 border-dashed border-gray-200 rounded-[32px] py-16 text-center">
                        <div className="bg-gray-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 sticker-border">
                          <History className="text-gray-300 w-8 h-8" />
                        </div>
                        <p className="text-[10px] text-gray-400 font-black uppercase tracking-[0.2em]">Sin movimientos registrados</p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

        {activeTab === 'presupuesto' && (
          <div className="md:col-span-12 space-y-8">
            {/* Selector de Mes */}
            <div className="bg-white sticker-border sticker-shadow rounded-[32px] p-6 flex items-center justify-between">
              <button onClick={() => changeMonth(-1)} className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
                <ChevronLeft size={24} />
              </button>
              <div className="text-center">
                <p className="text-[8px] font-black text-gray-400 uppercase tracking-[0.3em] mb-1">Mes Seleccionado</p>
                <h3 className="text-2xl font-display uppercase tracking-tight">
                  {new Date(selectedMonth + '-02').toLocaleString('es-ES', { month: 'long', year: 'numeric' })}
                </h3>
              </div>
              <button onClick={() => changeMonth(1)} className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
                <ChevronRight size={24} />
              </button>
            </div>

            {/* Resumen del Mes */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white sticker-border sticker-shadow rounded-[32px] p-6">
                <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1">Ingresos Mes</p>
                <p className="text-2xl font-display text-bapro-green">+${monthIncome.toLocaleString()}</p>
              </div>
              <div className="bg-white sticker-border sticker-shadow rounded-[32px] p-6">
                <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest mb-1">Gastos Mes</p>
                <p className="text-2xl font-display text-bapro-pink">-${monthExpenses.toLocaleString()}</p>
              </div>
            </div>


            {/* Desglose por Categoría del Mes */}
            <div className="bg-white sticker-border sticker-shadow rounded-[32px] p-8">
              <h3 className="text-sm font-display uppercase mb-6 flex items-center gap-2">
                <Tag size={18} className="text-bapro-blue" /> Gastos por Categoría
              </h3>
              <div className="space-y-4">
                {(Object.entries(
                  filteredByMonth
                    .filter(t => t.tipo === 'gasto')
                    .reduce((acc, t) => {
                      acc[t.categoria] = (acc[t.categoria] || 0) + t.monto;
                      return acc;
                    }, {} as Record<string, number>)
                ) as [string, number][])
                .sort((a, b) => b[1] - a[1])
                .map(([cat, amount]) => (
                  <div key={cat} className="space-y-2">
                    <div className="flex justify-between text-[10px] font-black uppercase tracking-widest">
                      <span>{cat}</span>
                      <span>${amount.toLocaleString()}</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-bapro-blue"
                        style={{ width: `${Math.min((amount / (monthExpenses || 1)) * 100, 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ahorro' && (
          <div className="md:col-span-12 space-y-8">
            {/* Vista de Ahorros */}
            <div className="bg-white sticker-border sticker-shadow rounded-[32px] p-8 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-2 bg-bapro-pink bg-checkered opacity-20" />
              
              <div className="flex items-center justify-between mb-8">
                <h3 className="font-display text-xl uppercase flex items-center gap-3">
                  <PiggyBank size={24} className="text-bapro-pink" /> Mis Ahorros
                </h3>
                <button 
                  onClick={() => setMostrarAddGoal(!mostrarAddGoal)}
                  className={`text-[10px] font-black px-4 py-2 rounded-full sticker-border transition-all ${
                    mostrarAddGoal ? 'bg-bapro-pink text-white' : 'bg-white hover:bg-bapro-yellow'
                  }`}
                >
                  {mostrarAddGoal ? 'CERRAR' : '+ NUEVA META'}
                </button>
              </div>

              <AnimatePresence>
                {mostrarAddGoal && (
                  <motion.div 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden space-y-4 mb-8"
                  >
                    <div className="space-y-1.5">
                      <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest ml-1">Nombre de la meta</label>
                      <input 
                        type="text" 
                        placeholder="Ej: Viaje a la playa"
                        value={goalNombre}
                        onChange={(e) => setGoalNombre(e.target.value)}
                        className="w-full px-4 py-3.5 bg-gray-50 sticker-border rounded-2xl text-sm font-bold outline-none focus:bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest ml-1">Objetivo $</label>
                        <input 
                          type="number" 
                          placeholder="0.00"
                          value={goalObjetivo}
                          onChange={(e) => setGoalObjetivo(e.target.value)}
                          className="w-full px-4 py-3.5 bg-gray-50 sticker-border rounded-2xl text-sm font-bold outline-none focus:bg-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[9px] font-black text-gray-400 uppercase tracking-widest ml-1">Ya ahorrado $</label>
                        <input 
                          type="number" 
                          placeholder="0.00"
                          value={goalActual}
                          onChange={(e) => setGoalActual(e.target.value)}
                          className="w-full px-4 py-3.5 bg-gray-50 sticker-border rounded-2xl text-sm font-bold outline-none focus:bg-white"
                        />
                      </div>
                    </div>
                    <button 
                      onClick={agregarSavingsGoal}
                      className="w-full bg-bapro-pink text-white font-display text-xl py-4 rounded-2xl sticker-border sticker-shadow active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                    >
                      CREAR META DE AHORRO
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="space-y-10">
                {savingsGoals.map(goal => {
                  const porcentaje = Math.min((goal.actual / goal.objetivo) * 100, 100);
                  return (
                    <div key={goal.id} className="space-y-4">
                      <div className="flex justify-between items-start">
                        <div className="min-w-0">
                          <p className="font-display text-lg uppercase tracking-tight truncate">{goal.nombre}</p>
                          <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest">
                            ${goal.actual.toLocaleString()} de ${goal.objetivo.toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button 
                            onClick={() => setGoalAporteId(goalAporteId === goal.id ? null : goal.id)}
                            className={`w-10 h-10 sticker-border rounded-xl flex items-center justify-center transition-all ${
                              goalAporteId === goal.id ? 'bg-bapro-pink text-white' : 'bg-bapro-green/10 text-bapro-green hover:bg-bapro-green hover:text-white'
                            }`}
                          >
                            {goalAporteId === goal.id ? <Minus size={18} /> : <Plus size={18} />}
                          </button>
                          <button 
                            onClick={() => borrarAhorro(goal.id)}
                            className="w-10 h-10 bg-rose-50 text-rose-500 sticker-border rounded-xl flex items-center justify-center hover:bg-rose-500 hover:text-white transition-all"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </div>

                      <AnimatePresence>
                        {goalAporteId === goal.id && (
                          <motion.div 
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden bg-gray-50 sticker-border rounded-2xl p-5 space-y-4"
                          >
                            <p className="text-[10px] font-black text-bapro-black uppercase tracking-widest flex items-center gap-2">
                              <TrendingUp size={12} className="text-bapro-green" /> Sumar Ahorro
                            </p>
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <label className="text-[8px] font-black text-gray-400 uppercase tracking-widest ml-1">Fecha</label>
                                <input 
                                  type="date" 
                                  value={goalAporteFecha}
                                  onChange={(e) => setGoalAporteFecha(e.target.value)}
                                  className="w-full px-3 py-2.5 bg-white sticker-border rounded-xl text-xs font-bold outline-none"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[8px] font-black text-gray-400 uppercase tracking-widest ml-1">Monto $</label>
                                <input 
                                  type="number" 
                                  placeholder="0.00"
                                  value={goalAporteMonto}
                                  onChange={(e) => setGoalAporteMonto(e.target.value)}
                                  className="w-full px-3 py-2.5 bg-white sticker-border rounded-xl text-xs font-bold outline-none"
                                />
                              </div>
                            </div>
                            <button 
                              onClick={() => actualizarAhorro(goal.id, parseFloat(goalAporteMonto), goalAporteFecha)}
                              className="w-full bg-bapro-green text-white font-display text-sm py-3 rounded-xl sticker-border sticker-shadow active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
                            >
                              CONFIRMAR APORTE
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <div className="space-y-2">
                        <div className="h-5 bg-gray-100 sticker-border rounded-full overflow-hidden p-1">
                          <motion.div 
                            initial={{ width: 0 }}
                            animate={{ width: `${porcentaje}%` }}
                            className="h-full bg-bapro-pink rounded-full"
                          />
                        </div>
                        <div className="flex justify-between items-center px-1">
                          <p className="text-[10px] font-black text-bapro-pink uppercase tracking-tighter">{porcentaje.toFixed(0)}% COMPLETADO</p>
                          <p className="text-[10px] font-bold text-gray-400">Faltan ${(goal.objetivo - goal.actual).toLocaleString()}</p>
                        </div>
                      </div>

                      {/* Historial de Ahorro */}
                      {savingsHistory[goal.id]?.length > 0 && (
                        <div className="mt-6 pt-6 border-t-2 border-dashed border-gray-100">
                          <p className="text-[9px] font-black text-gray-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                            <History size={12} className="text-bapro-blue" /> Historial de aportes
                          </p>
                          <div className="space-y-2 max-h-40 overflow-y-auto pr-2 custom-scrollbar">
                            {savingsHistory[goal.id].map(h => (
                              <div key={h.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-xl sticker-border border-gray-100">
                                <span className="text-[10px] text-gray-500 font-bold">{formatDate(h.fecha)}</span>
                                <span className="text-[10px] text-bapro-green font-black">+${h.monto.toLocaleString()}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {savingsGoals.length === 0 && (
                  <div className="text-center py-16 opacity-20">
                    <PiggyBank size={64} className="mx-auto mb-4" />
                    <p className="text-[10px] font-black uppercase tracking-[0.3em]">No tienes metas de ahorro activas</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        </div>
      </main>

      {/* Bottom Navigation Estilo Mobile App */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white sticker-border border-b-0 border-x-0 px-8 py-4 flex justify-around items-center z-50 shadow-[0_-10px_30px_rgba(0,0,0,0.05)]">
        <button 
          onClick={() => setActiveTab('cuentas')}
          className={`flex flex-col items-center gap-1.5 transition-all ${activeTab === 'cuentas' ? 'text-bapro-blue scale-110' : 'text-gray-300 hover:text-gray-400'}`}
        >
          <div className={`${activeTab === 'cuentas' ? 'bg-bapro-blue/10 sticker-border' : ''} p-2.5 rounded-2xl transition-all`}>
            <Wallet size={24} />
          </div>
          <span className="text-[9px] font-black uppercase tracking-widest">Cuentas</span>
        </button>
        <button 
          onClick={() => setActiveTab('presupuesto')}
          className={`flex flex-col items-center gap-1.5 transition-all ${activeTab === 'presupuesto' ? 'text-bapro-yellow scale-110' : 'text-gray-300 hover:text-gray-400'}`}
        >
          <div className={`${activeTab === 'presupuesto' ? 'bg-bapro-yellow/10 sticker-border' : ''} p-2.5 rounded-2xl transition-all`}>
            <BarChart3 size={24} />
          </div>
          <span className="text-[9px] font-black uppercase tracking-widest">Presupuesto</span>
        </button>
        <button 
          onClick={() => setActiveTab('ahorro')}
          className={`flex flex-col items-center gap-1.5 transition-all ${activeTab === 'ahorro' ? 'text-bapro-pink scale-110' : 'text-gray-300 hover:text-gray-400'}`}
        >
          <div className={`${activeTab === 'ahorro' ? 'bg-bapro-pink/10 sticker-border' : ''} p-2.5 rounded-2xl transition-all`}>
            <PiggyBank size={24} />
          </div>
          <span className="text-[9px] font-black uppercase tracking-widest">Ahorro</span>
        </button>
      </nav>

      {/* Modales */}
      <AnimatePresence>
        {mostrarConfig && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-bapro-black/80 backdrop-blur-sm z-[60] flex items-center justify-center p-6"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white sticker-border sticker-shadow rounded-[40px] p-8 w-full max-w-md relative"
            >
              <button 
                onClick={() => setMostrarConfig(false)}
                className="absolute top-6 right-6 text-gray-300 hover:text-black transition-colors"
              >
                <Plus size={24} className="rotate-45" />
              </button>
              
              <h3 className="text-2xl font-display uppercase mb-8 tracking-tight">Configuración</h3>
              
              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Tu Nombre</label>
                  <input 
                    type="text" 
                    placeholder={userName}
                    value={tempName}
                    onChange={(e) => setTempName(e.target.value)}
                    className="w-full px-4 py-4 bg-gray-50 sticker-border rounded-2xl text-sm font-bold outline-none focus:bg-white"
                  />
                </div>
                
                <button 
                  onClick={guardarNombre}
                  className="w-full bg-bapro-blue text-white font-display text-lg py-4 rounded-2xl sticker-border sticker-shadow active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all"
                >
                  GUARDAR CAMBIOS
                </button>
                
                <div className="pt-6 border-t-2 border-dashed border-gray-100">
                  <button 
                    onClick={handleLogout}
                    className="w-full bg-gray-50 text-gray-400 font-display text-lg py-4 rounded-2xl sticker-border hover:bg-rose-50 hover:text-rose-500 hover:border-rose-500 transition-all flex items-center justify-center gap-3"
                  >
                    <LogOut size={20} />
                    CERRAR SESIÓN
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Custom Alert Modal */}
      <AnimatePresence>
        {confirmModal.show && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-bapro-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-6"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white sticker-border sticker-shadow rounded-[40px] p-8 w-full max-w-md text-center"
            >
              <div className="w-20 h-20 bg-bapro-pink sticker-border rounded-3xl flex items-center justify-center mx-auto mb-6 rotate-3">
                <RefreshCcw className="text-white w-12 h-12" />
              </div>
              <h3 className="text-2xl font-display uppercase mb-2 tracking-tight">{confirmModal.title}</h3>
              <p className="text-sm text-gray-500 font-bold mb-8">{confirmModal.message}</p>
              <div className="flex gap-3">
                <button 
                  onClick={() => setConfirmModal(prev => ({ ...prev, show: false }))}
                  className="flex-1 bg-gray-100 text-gray-500 font-display text-lg py-4 rounded-2xl sticker-border active:translate-y-1 transition-all"
                >
                  CANCELAR
                </button>
                <button 
                  onClick={confirmModal.onConfirm}
                  className="flex-1 bg-bapro-pink text-white font-display text-lg py-4 rounded-2xl sticker-border sticker-shadow active:translate-y-1 transition-all"
                >
                  {confirmModal.confirmText || 'CONFIRMAR'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}

        {customAlert.show && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/60 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white sticker-border sticker-shadow rounded-[32px] p-8 max-w-xs w-full text-center"
            >
              <div className="w-16 h-16 bg-bapro-pink/10 rounded-full flex items-center justify-center mx-auto mb-4">
                <PlusCircle className="text-bapro-pink w-8 h-8 rotate-45" />
              </div>
              <h3 className="text-lg font-display uppercase mb-2">¡Atención!</h3>
              <p className="text-sm text-gray-600 mb-6 leading-relaxed">
                {customAlert.message}
              </p>
              <button 
                onClick={() => setCustomAlert({ show: false, message: '' })}
                className="w-full bg-bapro-black text-white font-display py-4 rounded-2xl sticker-border hover:bg-gray-800 transition-colors"
              >
                ENTENDIDO
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="max-w-md mx-auto p-12 text-center opacity-30">
        <p className="text-[8px] font-black uppercase tracking-[0.5em] text-white">
          Mi Presupuesto Móvil • 2026
        </p>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BudgetApp />
    </ErrorBoundary>
  );
}





