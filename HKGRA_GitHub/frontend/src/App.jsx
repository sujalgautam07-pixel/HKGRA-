import React, { useState, useEffect, useRef } from 'react';
import { 
  Activity, 
  Stethoscope, 
  GitCompare, 
  Network, 
  Search, 
  CheckCircle2, 
  AlertCircle, 
  ChevronRight, 
  Layers, 
  Info, 
  ShieldAlert, 
  Pill, 
  FlaskConical, 
  Sparkles,
  RefreshCw,
  ExternalLink,
  SlidersHorizontal,
  Plus,
  X,
  Database,
  ArrowLeft,
  BarChart3,
  TrendingUp,
  Dna
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell
} from 'recharts';
import { SigmaContainer, useSigma, useRegisterEvents } from '@react-sigma/core';
import '@react-sigma/core/lib/style.css';

const API_BASE = (import.meta.env.VITE_API_BASE || 'http://localhost:8000/api').replace(/\/+$/, '');

const COLORS = {
  Disease: '#60A5FA',    // Neon Blue
  Symptom: '#FBBF24',    // Neon Yellow
  Medication: '#2DD4BF', // Neon Teal
  Treatment: '#34D399',  // Neon Green
  Test: '#A78BFA'        // Neon Purple
};

// Component to handle graph events and focus mode logic inside the Knowledge Graph tab
function GraphEvents({ 
  graphData, nodeMotion, savedPositions, isFocusActiveRef, focusMode, setFocusMode, 
  setSelectedNode, fetchDetails, searchSelectedNodeId, setSearchSelectedNodeId
}) {
  const sigma = useSigma();
  const registerEvents = useRegisterEvents();
  
  const focusSetRef = useRef(null);
  const transitionFrame = useRef(null);

  // Helper to trigger focus mode on a node
  const triggerFocus = (nodeId) => {
    isFocusActiveRef.current = true;
    if (transitionFrame.current) {
      cancelAnimationFrame(transitionFrame.current);
    }

    const graph = sigma.getGraph();
    const nodeData = graphData.nodes.find(n => n.id === nodeId);
    if (!nodeData) return;

    // Determine focus set: selected node + direct neighbors
    const neighbors = graph.neighbors(nodeId);
    const focusSet = new Set([nodeId, ...neighbors]);
    focusSetRef.current = focusSet;

    // Record starting positions & save original positions
    const startPositions = {};
    focusSet.forEach(n => {
      const cx = graph.getNodeAttribute(n, 'x');
      const cy = graph.getNodeAttribute(n, 'y');
      startPositions[n] = { x: cx, y: cy };
      if (!savedPositions.current[n]) {
        savedPositions.current[n] = { x: cx, y: cy };
      }
    });

    // Calculate circular target positions centered at (0, 0)
    const targetPositions = {};
    targetPositions[nodeId] = { x: 0, y: 0 };

    const neighborCount = neighbors.length;
    const isDoubleRing = neighborCount > 16;
    let maxRadius;

    if (!isDoubleRing) {
      const radius = Math.max(260, Math.min(380, neighborCount * 24));
      maxRadius = radius;
      neighbors.forEach((n, idx) => {
        const angle = (2 * Math.PI * idx) / neighborCount - Math.PI / 2;
        targetPositions[n] = {
          x: radius * Math.cos(angle),
          y: radius * Math.sin(angle)
        };
      });
    } else {
      const innerCount = Math.min(10, Math.ceil(neighborCount / 2));
      const outerCount = neighborCount - innerCount;
      const rInner = 240;
      const rOuter = 440;
      maxRadius = rOuter;

      neighbors.forEach((n, idx) => {
        let r, angle;
        if (idx < innerCount) {
          r = rInner;
          angle = (2 * Math.PI * idx) / innerCount - Math.PI / 2;
        } else {
          r = rOuter;
          angle = (2 * Math.PI * (idx - innerCount)) / outerCount - Math.PI / 2;
        }
        targetPositions[n] = {
          x: r * Math.cos(angle),
          y: r * Math.sin(angle)
        };
      });
    }

    // Hide non-focus nodes
    graph.forEachNode(n => {
      graph.setNodeAttribute(n, 'hidden', !focusSet.has(n));
    });

    // Show and color connected edges only
    graph.forEachEdge((e, atts, source, target) => {
      if (focusSet.has(source) && focusSet.has(target)) {
        const neighbor = source === nodeId ? target : source;
        const group = graph.getNodeAttribute(neighbor, 'group');
        graph.setEdgeAttribute(e, 'hidden', false);
        graph.setEdgeAttribute(e, 'color', COLORS[group] || 'rgba(148, 163, 184, 0.45)');
        graph.setEdgeAttribute(e, 'size', 2);
      } else {
        graph.setEdgeAttribute(e, 'hidden', true);
      }
    });

    graph.setNodeAttribute(nodeId, 'size', 14);
    neighbors.forEach(n => {
      graph.setNodeAttribute(n, 'size', 8);
    });

    const centerCam = sigma.normalizationFunction 
      ? sigma.normalizationFunction({ x: 0, y: 0 }) 
      : { x: 0.5, y: 0.5 };

    const circleSpan = (maxRadius + 150) * 2;
    const targetRatio = Math.max(0.28, Math.min(0.48, (circleSpan * 1.25) / 3600));

    sigma.getCamera().animate(
      { x: centerCam.x, y: centerCam.y, ratio: targetRatio },
      { duration: 500 }
    );

    const startT = performance.now();
    const duration = 500;

    const animateStep = (now) => {
      const elapsed = now - startT;
      const progress = Math.min(1, elapsed / duration);
      const ease = 1 - Math.pow(1 - progress, 3);

      focusSet.forEach(n => {
        const s = startPositions[n];
        const t = targetPositions[n];
        if (s && t) {
          graph.setNodeAttribute(n, 'x', s.x + (t.x - s.x) * ease);
          graph.setNodeAttribute(n, 'y', s.y + (t.y - s.y) * ease);
        }
      });

      if (progress < 1) {
        transitionFrame.current = requestAnimationFrame(animateStep);
      } else {
        focusSet.forEach(n => {
          const t = targetPositions[n];
          if (t) {
            graph.setNodeAttribute(n, 'x', t.x);
            graph.setNodeAttribute(n, 'y', t.y);
          }
        });
        sigma.refresh();
      }
    };

    transitionFrame.current = requestAnimationFrame(animateStep);

    setFocusMode(true);
    fetchDetails(nodeData);
  };

  const handleBackToFullGraph = () => {
    if (transitionFrame.current) {
      cancelAnimationFrame(transitionFrame.current);
    }
    const graph = sigma.getGraph();

    graph.forEachNode(node => {
      graph.setNodeAttribute(node, 'hidden', false);
      graph.setNodeAttribute(node, 'size', 5);
      const orig = savedPositions.current[node] || nodeMotion.current[node];
      if (orig) {
        graph.setNodeAttribute(node, 'x', orig.x);
        graph.setNodeAttribute(node, 'y', orig.y);
        if (nodeMotion.current[node]) {
          nodeMotion.current[node].x = orig.x;
          nodeMotion.current[node].y = orig.y;
        }
      }
    });

    // Invisible edges in full overview
    graph.forEachEdge(edge => {
      graph.setEdgeAttribute(edge, 'hidden', true);
    });

    sigma.getCamera().animatedReset({ duration: 500 });
    sigma.refresh();

    focusSetRef.current = null;
    isFocusActiveRef.current = false;
  };

  useEffect(() => {
    if (searchSelectedNodeId) {
      triggerFocus(searchSelectedNodeId);
      setSearchSelectedNodeId(null);
    }
  }, [searchSelectedNodeId, setSearchSelectedNodeId, graphData, sigma]);

  useEffect(() => {
    if (!focusMode && focusSetRef.current) {
      handleBackToFullGraph();
    }
  }, [focusMode]);

  useEffect(() => {
    registerEvents({
      clickNode: (event) => {
        const nodeId = event.node;
        if (focusSetRef.current && !focusSetRef.current.has(nodeId)) {
          return;
        }
        triggerFocus(nodeId);
      },
      enterNode: (event) => {
        if (focusSetRef.current && !focusSetRef.current.has(event.node)) {
          document.body.style.cursor = 'default';
        } else {
          document.body.style.cursor = 'pointer';
        }
      },
      leaveNode: () => {
        document.body.style.cursor = 'default';
      }
    });
  }, [registerEvents, triggerFocus]);

  return null;
}

// Data Loader Component: Scatters all nodes, keeps edges hidden, animates floating drift
function GraphDataLoader({ 
  graphData, setGraphLoading, nodeMotion, savedPositions, isFocusActiveRef, focusMode, setFocusMode, 
  setSelectedNode, fetchDetails, searchSelectedNodeId, setSearchSelectedNodeId 
}) {
  const sigma = useSigma();
  const animFrame = useRef(null);

  useEffect(() => {
    if (graphData.nodes.length === 0) return;
    const graph = sigma.getGraph();
    graph.clear();
    
    const BOUNDS_X = 1800;
    const BOUNDS_Y = 1000;

    graphData.nodes.forEach(n => {
      const x = (Math.random() - 0.5) * (BOUNDS_X * 2);
      const y = (Math.random() - 0.5) * (BOUNDS_Y * 2);

      nodeMotion.current[n.id] = {
        x,
        y,
        theta: Math.random() * Math.PI * 2,
        speed: 0.6 + Math.random() * 0.9
      };

      savedPositions.current[n.id] = { x, y };

      graph.addNode(n.id, {
        label: n.label,
        _originalLabel: n.label,
        group: n.group,
        color: COLORS[n.group] || '#CBD5E1',
        size: 5,
        x,
        y
      });
    });

    // Make edges invisible by default in overview
    graphData.edges.forEach(e => {
      try {
        graph.addEdge(e.from, e.to, {
          color: 'rgba(148, 163, 184, 0.2)',
          size: 1,
          hidden: true // Invisible edges in overview
        });
      } catch (_) {}
    });

    sigma.refresh();
    setGraphLoading(false);
  }, [graphData, sigma, nodeMotion, savedPositions, setGraphLoading]);

  // Ambient motion loop — wanders ALL nodes smoothly across the dark space
  useEffect(() => {
    if (focusMode || graphData.nodes.length === 0) {
      if (animFrame.current) cancelAnimationFrame(animFrame.current);
      return;
    }

    const graph = sigma.getGraph();
    const BOUNDS_X = 1800;
    const BOUNDS_Y = 1000;

    const animate = () => {
      if (isFocusActiveRef.current) return;

      const motions = nodeMotion.current;

      graph.forEachNode(node => {
        const m = motions[node];
        if (!m) return;
        
        m.theta += (Math.random() - 0.5) * 0.05;
        m.x += Math.cos(m.theta) * m.speed;
        m.y += Math.sin(m.theta) * m.speed;

        if (m.x < -BOUNDS_X) {
          m.x = -BOUNDS_X;
          m.theta = Math.PI - m.theta;
        } else if (m.x > BOUNDS_X) {
          m.x = BOUNDS_X;
          m.theta = Math.PI - m.theta;
        }

        if (m.y < -BOUNDS_Y) {
          m.y = -BOUNDS_Y;
          m.theta = -m.theta;
        } else if (m.y > BOUNDS_Y) {
          m.y = BOUNDS_Y;
          m.theta = -m.theta;
        }

        graph.setNodeAttribute(node, 'x', m.x);
        graph.setNodeAttribute(node, 'y', m.y);
      });

      animFrame.current = requestAnimationFrame(animate);
    };

    animFrame.current = requestAnimationFrame(animate);

    return () => {
      if (animFrame.current) cancelAnimationFrame(animFrame.current);
    };
  }, [focusMode, graphData, sigma, nodeMotion, isFocusActiveRef]);

  return <GraphEvents 
    graphData={graphData} 
    nodeMotion={nodeMotion}
    savedPositions={savedPositions}
    isFocusActiveRef={isFocusActiveRef}
    focusMode={focusMode} 
    setFocusMode={setFocusMode}
    setSelectedNode={setSelectedNode}
    fetchDetails={fetchDetails}
    searchSelectedNodeId={searchSelectedNodeId}
    setSearchSelectedNodeId={setSearchSelectedNodeId}
  />;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'differential' | 'compare' | 'explorer'
  const [graphData, setGraphData] = useState({ nodes: [], edges: [] });
  const [loadingGraph, setLoadingGraph] = useState(true);

  // Global search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedEntity, setSelectedEntity] = useState(null);
  const [entityDetails, setEntityDetails] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Focus mode inside Graph Explorer
  const [focusMode, setFocusMode] = useState(false);
  const [searchSelectedNodeId, setSearchSelectedNodeId] = useState(null);
  const nodeMotion = useRef({});
  const savedPositions = useRef({});
  const isFocusActiveRef = useRef(false);

  // Feature 1: Clinical Symptom Evaluator
  const [availableSymptoms, setAvailableSymptoms] = useState([]);
  const [selectedSymptoms, setSelectedSymptoms] = useState(['fatigue', 'high fever', 'headache']);
  const [symptomInput, setSymptomInput] = useState('');
  const [diagnosticResults, setDiagnosticResults] = useState([]);
  const [evaluating, setEvaluating] = useState(false);

  // Feature 2: Disease Comparative Matrix
  const [availableDiseases, setAvailableDiseases] = useState([]);
  const [compareD1, setCompareD1] = useState('Malaria');
  const [compareD2, setCompareD2] = useState('Dengue');
  const [comparisonData, setComparisonData] = useState(null);
  const [loadingComparison, setLoadingComparison] = useState(false);
  const [compareError, setCompareError] = useState(null);

  // Feature 3: Analytics Dashboard
  const [analyticsData, setAnalyticsData] = useState(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);

  // Load Initial Knowledge Graph and Symptoms & Diseases
  useEffect(() => {
    fetch(`${API_BASE}/graph`)
      .then(res => res.json())
      .then(data => {
        setGraphData(data);
        setLoadingGraph(false);
        const disList = data.nodes
          .filter(n => n.group === 'Disease')
          .map(n => n.label)
          .sort();
        setAvailableDiseases(disList);
      })
      .catch(err => {
        console.error("Graph load error:", err);
        setLoadingGraph(false);
      });

    fetch(`${API_BASE}/symptoms`)
      .then(res => res.json())
      .then(data => setAvailableSymptoms(data))
      .catch(err => console.error("Symptoms load error:", err));

    fetch(`${API_BASE}/analytics`)
      .then(res => res.json())
      .then(data => { setAnalyticsData(data); setLoadingAnalytics(false); })
      .catch(err => { console.error("Analytics load error:", err); setLoadingAnalytics(false); });
  }, []);

  // Run Symptom Diagnosis whenever selected symptoms change
  useEffect(() => {
    if (selectedSymptoms.length === 0) {
      setDiagnosticResults([]);
      return;
    }
    setEvaluating(true);
    fetch(`${API_BASE}/diagnose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symptoms: selectedSymptoms })
    })
      .then(res => res.json())
      .then(data => {
        setDiagnosticResults(data.matches || []);
        setEvaluating(false);
      })
      .catch(err => {
        console.error(err);
        setEvaluating(false);
      });
  }, [selectedSymptoms]);

  // Robust Disease Comparison Function
  const runComparison = (d1 = compareD1, d2 = compareD2) => {
    if (!d1 || !d2) return;
    setLoadingComparison(true);
    setCompareError(null);
    fetch(`${API_BASE}/compare?d1=${encodeURIComponent(d1.trim())}&d2=${encodeURIComponent(d2.trim())}`)
      .then(async res => {
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || `Server returned ${res.status}`);
        }
        return res.json();
      })
      .then(data => {
        setComparisonData(data);
        setLoadingComparison(false);
      })
      .catch(err => {
        console.error("Comparison error:", err);
        setCompareError(err.message || 'Could not compare the selected diseases.');
        setLoadingComparison(false);
      });
  };

  useEffect(() => {
    runComparison('Malaria', 'Dengue');
  }, []);

  // Global search handler
  const handleSearch = (e) => {
    const q = e.target.value;
    setSearchQuery(q);
    if (q.length > 1) {
      fetch(`${API_BASE}/search?q=${encodeURIComponent(q)}`)
        .then(res => res.json())
        .then(data => setSearchResults(data.results || []))
        .catch(err => console.error(err));
    } else {
      setSearchResults([]);
    }
  };

  const inspectEntity = (name, type = 'Disease') => {
    setSelectedEntity({ name, type });
    setLoadingDetails(true);
    const endpoint = type.toLowerCase() === 'disease' ? `disease/${encodeURIComponent(name)}` : `symptom/${encodeURIComponent(name)}`;
    fetch(`${API_BASE}/${endpoint}`)
      .then(res => res.json())
      .then(data => {
        setEntityDetails(data);
        setLoadingDetails(false);
      })
      .catch(err => {
        console.error(err);
        setLoadingDetails(false);
      });
  };

  const addSymptom = (symName) => {
    const clean = symName.trim().toLowerCase();
    if (clean && !selectedSymptoms.includes(clean)) {
      setSelectedSymptoms([...selectedSymptoms, clean]);
    }
    setSymptomInput('');
  };

  const removeSymptom = (symName) => {
    setSelectedSymptoms(selectedSymptoms.filter(s => s !== symName));
  };

  return (
    <div className="flex h-screen w-full bg-[#060913] text-slate-100 font-sans overflow-hidden">
      
      {/* LEFT NAVIGATION DOCK */}
      <aside className="w-64 bg-[#0B101E]/95 border-r border-slate-800 flex flex-col justify-between z-30 shadow-2xl">
        <div>
          {/* Brand Header */}
          <div className="p-5 border-b border-slate-800 flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <Activity className="w-5 h-5 text-white animate-pulse" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-white flex items-center gap-1.5">
                HKGRA <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">System</span>
              </div>
              <div className="text-[11px] text-slate-400 tracking-wider">Healthcare Knowledge Graph</div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1.5">
            <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Clinical Modules
            </div>

            <button
              onClick={() => setActiveTab('dashboard')}
              className={`w-full flex items-center space-x-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'dashboard'
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shadow-sm shadow-cyan-950'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Analytics Dashboard</span>
            </button>

            <button
              onClick={() => setActiveTab('differential')}
              className={`w-full flex items-center space-x-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'differential'
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shadow-sm shadow-cyan-950'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <Stethoscope className="w-4 h-4" />
              <span>Differential Diagnosis</span>
            </button>

            <button
              onClick={() => setActiveTab('compare')}
              className={`w-full flex items-center space-x-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'compare'
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shadow-sm shadow-cyan-950'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <GitCompare className="w-4 h-4" />
              <span>Comparative Pathology</span>
            </button>

            <button
              onClick={() => setActiveTab('explorer')}
              className={`w-full flex items-center space-x-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                activeTab === 'explorer'
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shadow-sm shadow-cyan-950'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <Network className="w-4 h-4" />
              <span>Knowledge Graph Matrix</span>
            </button>
          </nav>
        </div>

        {/* Telemetry / KG Stats */}
        <div className="p-4 m-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span className="flex items-center gap-1.5"><Database className="w-3.5 h-3.5 text-cyan-400" /> Graph Engine</span>
            <span className="text-[10px] text-emerald-400 font-mono">ONLINE</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-center text-xs">
            <div className="bg-slate-950/80 p-2 rounded-lg border border-slate-800/60">
              <div className="text-sm font-bold text-white">{graphData.nodes.length}</div>
              <div className="text-[10px] text-slate-400 uppercase">Entities</div>
            </div>
            <div className="bg-slate-950/80 p-2 rounded-lg border border-slate-800/60">
              <div className="text-sm font-bold text-white">{graphData.edges.length}</div>
              <div className="text-[10px] text-slate-400 uppercase">Relations</div>
            </div>
          </div>
          <div className="pt-2 border-t border-slate-800/70 text-[10px] text-amber-300/80 leading-snug">
            ⚠️ Educational use only, not medical advice.
          </div>
        </div>
      </aside>

      {/* MAIN WORKSPACE */}
      <main className="flex-1 flex flex-col h-full overflow-hidden bg-[#060913] relative">
        
        {/* TOP COMMAND BAR */}
        <header className="h-16 px-6 bg-[#0B101E]/80 backdrop-blur-md border-b border-slate-800 flex items-center justify-between z-20">
          <div className="relative w-96">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              placeholder="Search diseases, symptoms, clinical agents..."
              value={searchQuery}
              onChange={handleSearch}
              className="w-full bg-[#060913] border border-slate-700/60 rounded-lg pl-9 pr-4 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all"
            />
            {searchResults.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-[#0B101E] border border-slate-700/80 rounded-lg shadow-2xl max-h-64 overflow-y-auto z-50 divide-y divide-slate-800">
                {searchResults.map(item => (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (activeTab === 'explorer') {
                        setSearchSelectedNodeId(item.id);
                      } else {
                        inspectEntity(item.name, item.type);
                      }
                      setSearchResults([]);
                      setSearchQuery('');
                    }}
                    className="p-2.5 hover:bg-slate-800/80 cursor-pointer flex items-center justify-between text-xs"
                  >
                    <span className="font-medium text-white">{item.name}</span>
                    <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded bg-slate-800 text-cyan-400 border border-slate-700">
                      {item.type}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center space-x-4 text-xs">
            <span className="text-slate-400 hidden sm:inline">Data Source: <span className="text-white font-medium">Kaggle Disease-Symptom + SIDER</span></span>
            <div className="h-4 w-px bg-slate-800 hidden sm:block"></div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              <span className="text-xs text-slate-300 font-mono">Symptom-match ranking</span>
            </div>
            <div className="h-4 w-px bg-slate-800 hidden md:block"></div>
            <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20">
              Educational use only, not medical advice
            </span>
          </div>
        </header>

        {/* WORKSPACE CONTENT AREA */}
        <div className="flex-1 overflow-y-auto p-6 relative">
          
          {/* VIEW 0: ANALYTICS DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="max-w-7xl mx-auto space-y-6">

              {/* Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-xl font-bold text-white flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-cyan-400" /> Knowledge Graph Analytics
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5">Live statistics from the Neo4j healthcare knowledge graph</p>
                </div>
                <button
                  onClick={() => setActiveTab('explorer')}
                  className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-xl font-bold text-xs transition-all"
                >
                  <Network className="w-4 h-4" /> Enter Graph Explorer
                </button>
              </div>

              {loadingAnalytics ? (
                <div className="flex items-center justify-center h-64">
                  <div className="flex flex-col items-center gap-3">
                    <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin" />
                    <span className="text-slate-400 text-sm">Loading analytics...</span>
                  </div>
                </div>
              ) : analyticsData ? (
                <>
                  {/* Stat Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                    {[
                      { label: 'Diseases', value: analyticsData.node_counts?.Disease ?? 0, color: '#60A5FA', icon: <Dna className="w-4 h-4" /> },
                      { label: 'Symptoms', value: analyticsData.node_counts?.Symptom ?? 0, color: '#FBBF24', icon: <Activity className="w-4 h-4" /> },
                      { label: 'Medications', value: analyticsData.node_counts?.Medication ?? 0, color: '#2DD4BF', icon: <Pill className="w-4 h-4" /> },
                      { label: 'Treatments', value: analyticsData.node_counts?.Treatment ?? 0, color: '#34D399', icon: <Stethoscope className="w-4 h-4" /> },
                      { label: 'Relationships', value: analyticsData.total_relationships ?? 0, color: '#A78BFA', icon: <TrendingUp className="w-4 h-4" /> },
                    ].map(({ label, value, color, icon }) => (
                      <div key={label} className="bg-[#0B101E] border border-slate-800 rounded-2xl p-4 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-slate-400 uppercase tracking-wider">{label}</span>
                          <span style={{ color }}>{icon}</span>
                        </div>
                        <div className="text-2xl font-bold text-white">{value.toLocaleString()}</div>
                        <div className="h-1 rounded-full" style={{ backgroundColor: color + '33' }}>
                          <div className="h-1 rounded-full" style={{ backgroundColor: color, width: '60%' }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Charts Row */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                    {/* Top Diseases by Symptom Count */}
                    <div className="bg-[#0B101E] border border-slate-800 rounded-2xl p-5">
                      <h2 className="text-sm font-bold text-white mb-1 flex items-center gap-2">
                        <Dna className="w-4 h-4 text-blue-400" /> Top 10 Diseases by Symptom Count
                      </h2>
                      <p className="text-[11px] text-slate-500 mb-4">Diseases with the most documented symptoms in the graph</p>
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={analyticsData.top_diseases_by_symptoms} layout="vertical" margin={{ left: 10, right: 20 }}>
                          <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                          <YAxis type="category" dataKey="name" tick={{ fill: '#cbd5e1', fontSize: 10 }} axisLine={false} tickLine={false} width={110} />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#0B101E', border: '1px solid #1e293b', borderRadius: '8px', fontSize: '11px' }}
                            labelStyle={{ color: '#fff' }}
                            itemStyle={{ color: '#60A5FA' }}
                            formatter={(v) => [`${v} symptoms`, '']}
                          />
                          <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                            {analyticsData.top_diseases_by_symptoms.map((_, i) => (
                              <Cell key={i} fill={`hsl(${210 + i * 8}, 80%, ${60 - i * 2}%)`} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Top Symptoms by Disease Count */}
                    <div className="bg-[#0B101E] border border-slate-800 rounded-2xl p-5">
                      <h2 className="text-sm font-bold text-white mb-1 flex items-center gap-2">
                        <Activity className="w-4 h-4 text-yellow-400" /> Top 10 Most Common Symptoms
                      </h2>
                      <p className="text-[11px] text-slate-500 mb-4">Symptoms that appear across the most diseases</p>
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={analyticsData.top_symptoms_by_disease} layout="vertical" margin={{ left: 10, right: 20 }}>
                          <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                          <YAxis type="category" dataKey="name" tick={{ fill: '#cbd5e1', fontSize: 10 }} axisLine={false} tickLine={false} width={110} />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#0B101E', border: '1px solid #1e293b', borderRadius: '8px', fontSize: '11px' }}
                            labelStyle={{ color: '#fff' }}
                            itemStyle={{ color: '#FBBF24' }}
                            formatter={(v) => [`${v} diseases`, '']}
                          />
                          <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                            {analyticsData.top_symptoms_by_disease.map((_, i) => (
                              <Cell key={i} fill={`hsl(${45 - i * 3}, 90%, ${60 - i * 2}%)`} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Top Drugs by Side Effects */}
                  <div className="bg-[#0B101E] border border-slate-800 rounded-2xl p-5">
                    <h2 className="text-sm font-bold text-white mb-1 flex items-center gap-2">
                      <Pill className="w-4 h-4 text-teal-400" /> Top 10 Drugs by Documented Side Effects (SIDER)
                    </h2>
                    <p className="text-[11px] text-slate-500 mb-4">Medications with the highest number of side effects recorded in the SIDER pharmacological database</p>
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={analyticsData.top_drugs_by_side_effects} margin={{ left: 10, right: 20, bottom: 40 }}>
                        <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 9, angle: -30, textAnchor: 'end' }} axisLine={false} tickLine={false} interval={0} />
                        <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#0B101E', border: '1px solid #1e293b', borderRadius: '8px', fontSize: '11px' }}
                          labelStyle={{ color: '#fff' }}
                          itemStyle={{ color: '#2DD4BF' }}
                          formatter={(v) => [`${v} side effects`, '']}
                        />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                          {analyticsData.top_drugs_by_side_effects.map((_, i) => (
                            <Cell key={i} fill={`hsl(${174 + i * 5}, 70%, ${50 - i * 2}%)`} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Quick Actions */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[
                      { tab: 'differential', icon: <Stethoscope className="w-5 h-5 text-cyan-400" />, title: 'Differential Diagnosis', desc: 'Enter patient symptoms and get ranked disease candidates from the knowledge graph.' },
                      { tab: 'compare', icon: <GitCompare className="w-5 h-5 text-purple-400" />, title: 'Comparative Pathology', desc: 'Compare two diseases side by side — shared symptoms, treatments, and Jaccard similarity.' },
                      { tab: 'explorer', icon: <Network className="w-5 h-5 text-emerald-400" />, title: 'Knowledge Graph Matrix', desc: 'Explore all 2,502 entities and 20,785 relationships in the interactive WebGL graph.' },
                    ].map(({ tab, icon, title, desc }) => (
                      <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className="bg-[#0B101E] border border-slate-800 hover:border-cyan-500/30 rounded-2xl p-5 text-left transition-all group"
                      >
                        <div className="flex items-center gap-3 mb-2">
                          {icon}
                          <span className="text-sm font-bold text-white group-hover:text-cyan-400 transition-colors">{title}</span>
                        </div>
                        <p className="text-xs text-slate-400">{desc}</p>
                        <div className="mt-3 flex items-center gap-1 text-[11px] text-cyan-500 font-medium">
                          Open <ChevronRight className="w-3 h-3" />
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-center h-64 text-slate-500 text-sm">
                  Failed to load analytics. Make sure the backend is running.
                </div>
              )}
            </div>
          )}

          {/* VIEW 1: DIFFERENTIAL DIAGNOSIS / SYMPTOM EVALUATOR */}
          {activeTab === 'differential' && (
            <div className="grid grid-cols-12 gap-6 max-w-7xl mx-auto h-full">
              
              {/* Left Column: Symptom Input Console */}
              <div className="col-span-12 lg:col-span-5 flex flex-col space-y-4">
                <div className="bg-[#0B101E] border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div>
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <Stethoscope className="w-4 h-4 text-cyan-400" /> Patient Symptom Input
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5">Select clinical presentations to infer matching pathology</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {selectedSymptoms.length > 0 && (
                        <button
                          onClick={() => setSelectedSymptoms([])}
                          className="text-[11px] font-semibold px-2.5 py-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                          title="Clear all symptoms"
                        >
                          <X className="w-3 h-3" /> Clear All
                        </button>
                      )}
                      <span className="text-xs font-semibold px-2 py-1 bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 rounded-lg">
                        {selectedSymptoms.length} Selected
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex gap-2">
                    <input
                      type="text"
                      placeholder="Type symptom (e.g. vomiting, chills)..."
                      value={symptomInput}
                      onChange={e => setSymptomInput(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') addSymptom(symptomInput); }}
                      className="flex-1 bg-[#060913] border border-slate-700/60 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                    <button
                      onClick={() => addSymptom(symptomInput)}
                      className="px-3 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-xl font-bold text-xs flex items-center gap-1 transition-all"
                    >
                      <Plus className="w-4 h-4" /> Add
                    </button>
                  </div>

                  <div className="mt-4">
                    <div className="text-[11px] font-semibold text-slate-400 mb-2 uppercase tracking-wider">Active Patient Symptoms:</div>
                    <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-1">
                      {selectedSymptoms.map(sym => (
                        <span 
                          key={sym} 
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-cyan-950/60 text-cyan-300 border border-cyan-500/30 rounded-lg text-xs font-medium"
                        >
                          {sym}
                          <button onClick={() => removeSymptom(sym)} className="hover:text-white transition-colors">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                      {selectedSymptoms.length === 0 && (
                        <div className="text-xs text-slate-500 italic py-2">No symptoms added. Choose from frequent symptoms below.</div>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-800/80">
                    <div className="text-[11px] font-semibold text-slate-400 mb-2 uppercase tracking-wider">Common Clinical Symptoms:</div>
                    <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1">
                      {availableSymptoms.slice(0, 24).map(s => {
                        const isAdded = selectedSymptoms.includes(s.name.toLowerCase());
                        return (
                          <button
                            key={s.id}
                            onClick={() => isAdded ? removeSymptom(s.name) : addSymptom(s.name)}
                            className={`text-[11px] px-2.5 py-1 rounded-md font-medium transition-all ${
                              isAdded 
                                ? 'bg-cyan-500 text-slate-950 font-semibold' 
                                : 'bg-[#060913] hover:bg-slate-800 text-slate-300 border border-slate-800'
                            }`}
                          >
                            {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                </div>
              </div>

              {/* Right Column: Ranked Differential Diagnostic Matches */}
              <div className="col-span-12 lg:col-span-7 flex flex-col space-y-4">
                <div className="bg-[#0B101E] border border-slate-800 rounded-2xl p-5 shadow-xl flex-1 flex flex-col">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div>
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-emerald-400" /> Differential Diagnosis (Symptom-match ranking)
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5">Knowledge graph-ranked disease overlap based on matching symptoms</p>
                    </div>
                    {evaluating && (
                      <span className="flex items-center gap-1.5 text-xs text-cyan-400">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Ranking...
                      </span>
                    )}
                  </div>

                  <div className="mt-4 space-y-3 flex-1 overflow-y-auto pr-1">
                    {diagnosticResults.map((disease, idx) => {
                      const matchPct = Math.round((disease.match_count / Math.max(1, selectedSymptoms.length)) * 100);
                      return (
                        <div
                          key={disease.id}
                          className="p-4 bg-[#060913]/90 hover:bg-slate-800/60 border border-slate-800 rounded-xl transition-all cursor-pointer group"
                          onClick={() => inspectEntity(disease.name, 'Disease')}
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="w-5 h-5 rounded-full bg-cyan-500/10 text-cyan-400 text-[10px] font-bold flex items-center justify-center border border-cyan-500/20">
                                  {idx + 1}
                                </span>
                                <h3 className="text-sm font-bold text-white group-hover:text-cyan-400 transition-colors">
                                  {disease.name}
                                </h3>
                              </div>
                              <p className="text-xs text-slate-400 mt-1 line-clamp-2 max-w-xl">
                                {disease.description || 'Verified disease entry in ontology.'}
                              </p>
                            </div>

                            <div className="text-right">
                              <div className="text-base font-black text-emerald-400 font-mono">
                                {matchPct}%
                              </div>
                              <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Match score</div>
                            </div>
                          </div>

                          <div className="mt-3 pt-3 border-t border-slate-800/60 flex items-center justify-between text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-semibold text-slate-400 mr-1">Matched:</span>
                              {disease.matched_symptoms.map(s => (
                                <span key={s} className="px-2 py-0.5 bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 rounded text-[10px]">
                                  ✓ {s}
                                </span>
                              ))}
                            </div>
                            <span className="text-slate-500 text-[11px] group-hover:text-cyan-400 flex items-center gap-1 transition-colors">
                              Full Profile <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    {diagnosticResults.length === 0 && !evaluating && (
                      <div className="h-64 flex flex-col items-center justify-center text-slate-500 space-y-2">
                        <AlertCircle className="w-8 h-8 opacity-40 text-slate-400" />
                        <p className="text-xs">Add one or more patient symptoms on the left to compute differential diagnoses.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

            </div>
          )}

          {/* VIEW 2: COMPARATIVE PATHOLOGY MATRIX */}
          {activeTab === 'compare' && (
            <div className="max-w-6xl mx-auto space-y-6">
              
              {/* Selector Card with dropdowns */}
              <div className="bg-[#0B101E] border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <GitCompare className="w-4 h-4 text-cyan-400" /> Dual Pathology Differential Comparator
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">Analyze overlapping symptomatology, differential tests, and pharmacological protocols</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 bg-[#060913] border border-slate-700/80 px-3 py-1.5 rounded-xl">
                    <span className="text-xs text-slate-400 font-semibold">Disease A:</span>
                    <select
                      value={compareD1}
                      onChange={e => setCompareD1(e.target.value)}
                      className="bg-transparent text-xs text-cyan-400 font-bold focus:outline-none cursor-pointer"
                    >
                      {availableDiseases.map(d => (
                        <option key={d} value={d} className="bg-[#0B101E] text-white">
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <span className="text-slate-500 text-xs font-bold uppercase">vs</span>

                  <div className="flex items-center gap-2 bg-[#060913] border border-slate-700/80 px-3 py-1.5 rounded-xl">
                    <span className="text-xs text-slate-400 font-semibold">Disease B:</span>
                    <select
                      value={compareD2}
                      onChange={e => setCompareD2(e.target.value)}
                      className="bg-transparent text-xs text-pink-400 font-bold focus:outline-none cursor-pointer"
                    >
                      {availableDiseases.map(d => (
                        <option key={d} value={d} className="bg-[#0B101E] text-white">
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={() => runComparison(compareD1, compareD2)}
                    className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-xl transition-all shadow-md shadow-cyan-950 flex items-center gap-1.5"
                  >
                    {loadingComparison ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : null}
                    Compare
                  </button>
                </div>
              </div>

              {/* Error Banner */}
              {compareError && (
                <div className="p-4 bg-red-950/40 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
                  <span>{compareError}</span>
                </div>
              )}

              {/* Comparison Results */}
              {comparisonData && !loadingComparison && (
                <div className="grid grid-cols-12 gap-6">
                  
                  {/* Shared Overlap Center Metric */}
                  <div className="col-span-12 bg-gradient-to-r from-cyan-950/40 via-purple-950/40 to-pink-950/40 border border-slate-800 rounded-2xl p-6 shadow-xl text-center">
                    <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Pathological Correlation Index</div>
                    <div className="text-3xl font-black text-white font-mono mt-1">
                      {Math.round((comparisonData.overlap?.jaccard_similarity || 0) * 100)}%
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Shared clinical presentations: <span className="text-cyan-400 font-semibold">{comparisonData.overlap?.common_symptoms?.length || 0} symptoms in common</span>
                    </p>

                    <div className="flex flex-wrap justify-center gap-2 mt-4">
                      {comparisonData.overlap?.common_symptoms?.map(s => (
                        <span key={s} className="px-3 py-1 rounded-lg bg-[#060913]/90 border border-purple-500/30 text-purple-300 text-xs font-medium">
                          ⚡ {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Disease 1 Column */}
                  <div className="col-span-12 md:col-span-6 bg-[#0B101E] border border-cyan-500/20 rounded-2xl p-5 shadow-xl space-y-4">
                    <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
                      <h3 className="text-base font-bold text-cyan-400">{comparisonData.disease1?.name}</h3>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                        Primary Entity
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {comparisonData.disease1?.description || 'Description recorded in ontology.'}
                    </p>

                    <div>
                      <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-cyan-400" /> Exclusive Symptoms:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {comparisonData.overlap?.d1_exclusive_symptoms?.map(s => (
                          <span key={s} className="px-2.5 py-1 bg-cyan-950/40 text-cyan-300 border border-cyan-800/40 rounded-md text-xs">
                            {s}
                          </span>
                        ))}
                        {(!comparisonData.overlap?.d1_exclusive_symptoms || comparisonData.overlap.d1_exclusive_symptoms.length === 0) && (
                          <span className="text-xs text-slate-500 italic">None (all symptoms shared with opposing disease)</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
                        <Pill className="w-3.5 h-3.5 text-emerald-400" /> Prescribed Therapeutics:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(comparisonData.disease1?.treatments || []).concat(comparisonData.disease1?.medications || []).map((t, i) => (
                          <span key={i} className="px-2.5 py-1 bg-emerald-950/40 text-emerald-300 border border-emerald-800/40 rounded-md text-xs">
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Disease 2 Column */}
                  <div className="col-span-12 md:col-span-6 bg-[#0B101E] border border-pink-500/20 rounded-2xl p-5 shadow-xl space-y-4">
                    <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
                      <h3 className="text-base font-bold text-pink-400">{comparisonData.disease2?.name}</h3>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-pink-500/10 text-pink-400 border border-pink-500/20">
                        Comparative Entity
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 leading-relaxed">
                      {comparisonData.disease2?.description || 'Description recorded in ontology.'}
                    </p>

                    <div>
                      <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-pink-400" /> Exclusive Symptoms:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {comparisonData.overlap?.d2_exclusive_symptoms?.map(s => (
                          <span key={s} className="px-2.5 py-1 bg-pink-950/40 text-pink-300 border border-pink-800/40 rounded-md text-xs">
                            {s}
                          </span>
                        ))}
                        {(!comparisonData.overlap?.d2_exclusive_symptoms || comparisonData.overlap.d2_exclusive_symptoms.length === 0) && (
                          <span className="text-xs text-slate-500 italic">None (all symptoms shared with opposing disease)</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
                        <Pill className="w-3.5 h-3.5 text-emerald-400" /> Prescribed Therapeutics:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(comparisonData.disease2?.treatments || []).concat(comparisonData.disease2?.medications || []).map((t, i) => (
                          <span key={i} className="px-2.5 py-1 bg-emerald-950/40 text-emerald-300 border border-emerald-800/40 rounded-md text-xs">
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                </div>
              )}
            </div>
          )}

          {/* VIEW 3: KNOWLEDGE GRAPH MATRIX EXPLORER */}
          {activeTab === 'explorer' && (
            <div className="h-full w-full rounded-2xl overflow-hidden border border-slate-800 relative bg-[#060913] shadow-2xl">
              
              {/* Focus Mode Back Button */}
              {focusMode && (
                <button
                  onClick={() => {
                    setFocusMode(false);
                    setSelectedEntity(null);
                  }}
                  className="absolute top-4 left-4 z-20 bg-[#0B101E]/90 backdrop-blur-md border border-slate-800 px-3.5 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-2 hover:bg-slate-800 transition-colors shadow-lg cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 text-cyan-400" />
                  Back to Full Graph
                </button>
              )}

              {!focusMode && (
                <div className="absolute top-4 left-4 z-10 bg-[#0B101E]/90 backdrop-blur-md border border-slate-800 p-3 rounded-xl shadow-lg">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <Network className="w-4 h-4 text-cyan-400" /> Dynamic Knowledge Graph Matrix
                  </div>
                  <div className="text-[11px] text-slate-400">Click any disease or symptom to enter isolated Focus Mode</div>
                </div>
              )}

              {/* Legend */}
              <div className="absolute bottom-4 right-4 z-10 bg-[#0B101E]/90 backdrop-blur-md border border-slate-800 p-3 rounded-xl flex items-center gap-3 text-xs shadow-lg">
                {Object.entries(COLORS).map(([grp, clr]) => (
                  <div key={grp} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: clr, boxShadow: `0 0 6px ${clr}` }}></span>
                    <span className="text-slate-300 font-medium">{grp}</span>
                  </div>
                ))}
              </div>

              {/* Canvas with true Dark Theme, Hidden Edges, Full Ambient Drift */}
              <SigmaContainer
                style={{ width: '100%', height: '100%', backgroundColor: '#060913', outline: 'none' }}
                settings={{
                  allowInvalidContainer: true,
                  defaultNodeColor: '#CBD5E1',
                  defaultEdgeColor: 'rgba(148, 163, 184, 0.2)',
                  labelFont: 'Inter',
                  labelColor: { color: '#ffffff' },
                  labelSize: 13,
                  hideEdgesOnMove: true
                }}
              >
                <GraphDataLoader 
                  graphData={graphData} 
                  setGraphLoading={setLoadingGraph}
                  nodeMotion={nodeMotion}
                  savedPositions={savedPositions}
                  isFocusActiveRef={isFocusActiveRef}
                  focusMode={focusMode} 
                  setFocusMode={setFocusMode}
                  setSelectedNode={setSelectedEntity}
                  fetchDetails={(node) => inspectEntity(node.label || node.name, node.group)}
                  searchSelectedNodeId={searchSelectedNodeId}
                  setSearchSelectedNodeId={setSearchSelectedNodeId}
                />
              </SigmaContainer>
            </div>
          )}

        </div>
      </main>

      {/* RIGHT INSPECTION DRAWER */}
      {selectedEntity && (
        <aside className="w-96 bg-[#0B101E] border-l border-slate-800 flex flex-col z-30 shadow-2xl animate-in slide-in-from-right duration-300">
          <div className="p-5 border-b border-slate-800 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                {selectedEntity.type}
              </span>
              <h2 className="text-lg font-bold text-white mt-1.5">{selectedEntity.name}</h2>
            </div>
            <button 
              onClick={() => setSelectedEntity(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {loadingDetails && (
              <div className="py-12 flex flex-col items-center justify-center text-slate-400 space-y-2">
                <RefreshCw className="w-6 h-6 animate-spin text-cyan-400" />
                <span className="text-xs">Fetching clinical profile...</span>
              </div>
            )}

            {!loadingDetails && entityDetails && (
              <>
                {/* Description */}
                {entityDetails.disease?.description && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Clinical Overview</div>
                    <p className="text-xs text-slate-300 leading-relaxed bg-[#060913] p-3 rounded-xl border border-slate-800">
                      {entityDetails.disease.description}
                    </p>
                  </div>
                )}

                {/* Symptoms */}
                {entityDetails.symptoms && entityDetails.symptoms.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-400" /> Symptoms ({entityDetails.symptoms.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {entityDetails.symptoms.map(s => (
                        <span key={s.name} className="px-2.5 py-1 bg-amber-950/30 text-amber-300 border border-amber-800/30 rounded-lg text-xs font-medium">
                          {s.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Treatments */}
                {entityDetails.treatments && entityDetails.treatments.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-purple-400" /> Interventions & Protocols
                    </div>
                    <div className="space-y-1.5">
                      {entityDetails.treatments.map(t => (
                        <div key={t.name} className="p-2.5 bg-[#060913] rounded-lg border border-slate-800 text-xs text-slate-200">
                          {t.name}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Medications */}
                {entityDetails.medications && entityDetails.medications.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                      <Pill className="w-3.5 h-3.5 text-emerald-400" /> Prescribed Medications
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {entityDetails.medications.map(m => (
                        <span key={m.name} className="px-2.5 py-1 bg-emerald-950/30 text-emerald-300 border border-emerald-800/30 rounded-lg text-xs font-medium">
                          {m.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tests */}
                {entityDetails.tests && entityDetails.tests.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                      <FlaskConical className="w-3.5 h-3.5 text-pink-400" /> Diagnostic Tests
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {entityDetails.tests.map(t => (
                        <span key={t.name} className="px-2.5 py-1 bg-pink-950/30 text-pink-300 border border-pink-800/30 rounded-lg text-xs font-medium">
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Symptom to Diseases reverse mapping */}
                {entityDetails.diseases && entityDetails.diseases.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-cyan-400" /> Associated Pathologies ({entityDetails.diseases.length})
                    </div>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {entityDetails.diseases.map(d => (
                        <div 
                          key={d.name}
                          onClick={() => inspectEntity(d.name, 'Disease')} 
                          className="p-2 bg-[#060913] hover:bg-slate-800 cursor-pointer rounded-lg border border-slate-800 text-xs text-cyan-400 flex justify-between items-center transition-colors"
                        >
                          <span>{d.name}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Symptom from SIDER: Caused as drug side effect */}
                {entityDetails.medications_causing_side_effect && entityDetails.medications_causing_side_effect.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                      <Pill className="w-3.5 h-3.5 text-emerald-400" /> Causative Medications / Drug Side Effect ({entityDetails.medications_causing_side_effect.length})
                    </div>
                    <div className="text-[11px] text-slate-400 mb-2 italic">
                      This symptom is recorded in the pharmacology database as an adverse drug reaction induced by:
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-60 overflow-y-auto p-1 bg-[#060913] rounded-xl border border-slate-800">
                      {entityDetails.medications_causing_side_effect.map(m => (
                        <span 
                          key={m.name} 
                          className="px-2.5 py-1 bg-emerald-950/40 text-emerald-300 border border-emerald-800/40 rounded-lg text-xs font-medium"
                        >
                          {m.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      )}

    </div>
  );
}
