import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import * as P from "@radix-ui/react-popover";
import { ArrowRight, Bot as BotIcon, Check, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleHelp, Copy, FileText, Moon, Package, Play, Plus, RefreshCw, RotateCcw, Search, Settings2, SlidersHorizontal, Square, Sun, Trash2, Truck, X } from "lucide-react";
import * as api from "./api";
import { OrderScreen } from "./order";
import { SettingsScreen } from "./settings";
import { Modal, Spin, StatusBadge } from "./shared";
import "./styles.css";

type Screen = "parcels" | "order" | "settings";
type Filter = "all" | "ongoing" | "delivered" | "failed";
const PER_PAGE = 25;
const BOT: Record<api.State, [string, string]> = { online: ["En marche", "success"], connecting: ["Connexion", "warning"], offline: ["Hors ligne", "warning"], blocked: ["Bloqué", "danger"], stopped: ["Arrêté", "neutral"] };
const STATS = [["all", "Colis", "Toutes vos commandes", Package, "primary"], ["ongoing", "En cours", "En route vers vos clients", Truck, "info"], ["delivered", "Livrés", "Arrivés à destination", CircleCheck, "success"], ["failed", "Retours et échecs", "À suivre de près", RotateCcw, "warning"]] as const;
const stored = () => { try { return localStorage.getItem("theme"); } catch { return null; } };

function App() {
  const [screen, setScreen] = useState<Screen>("parcels");
  const [dark, setDark] = useState(() => (stored() ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark");
  const [bot, setBot] = useState<api.Bot | null>(null);
  const [lost, setLost] = useState(false);
  const [botBusy, setBotBusy] = useState(false);
  const [parcels, setParcels] = useState<api.Parcel[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [labelBusy, setLabelBusy] = useState("");
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [help, setHelp] = useState(false);
  const [removing, setRemoving] = useState<api.Parcel | null>(null);
  const first = useRef(true);
  const notify = (text: string, bad = false) => setToast({ text, bad });

  useEffect(() => api.live((b) => { setLost(!b); if (b) setBot(b); }), []);
  useEffect(() => { document.documentElement.classList.toggle("dark", dark); try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch { /* sans mémoire */ } }, [dark]);
  useEffect(() => { if (bot) api.listParcels().then(setParcels).catch((e) => notify(api.text(e), true)); }, [bot?.rev]);
  useEffect(() => { if (bot && first.current) { first.current = false; if (!bot.configured) setScreen("settings"); } }, [bot]);
  useEffect(() => { setPage(0); }, [filter, status, search]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), toast.bad ? 9000 : 4000); return () => clearTimeout(t); } }, [toast]);

  useEffect(() => { setToast(null); }, [screen]);

  const all = parcels ?? [];
  const count = (f: Filter) => (f === "all" ? all.length : all.filter((p) => api.groupOf(p.status) === f).length);
  const q = api.norm(search);
  const hits = all.filter((p) => (filter === "all" || api.groupOf(p.status) === filter) && (!status || p.status === status) && (!q || api.norm(p.name + p.product + p.tracking).includes(q)));
  const pages = Math.max(1, Math.ceil(hits.length / PER_PAGE));
  const at = Math.min(page, pages - 1);
  const rows = hits.slice(at * PER_PAGE, (at + 1) * PER_PAGE);
  const filtered = !!(search || filter !== "all" || status);
  const running = !!bot && bot.state !== "stopped";
  const [botLabel, botTone] = lost || !bot ? ["Connexion", "warning"] : BOT[bot.state];

  const flip = async () => {
    setBotBusy(true);
    try { setBot(await (running ? api.stopBot() : api.startBot())); } catch (e) { notify(api.text(e), true); if (!bot?.configured) setScreen("settings"); }
    setBotBusy(false);
  };
  const refresh = async () => {
    setRefreshing(true);
    try { setParcels(await api.refreshStatuses()); notify("Statuts à jour."); } catch (e) { notify(api.text(e), true); }
    setRefreshing(false);
  };
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); notify(`${t} copié.`); } catch { notify("Copie impossible. Sélectionnez le numéro dans le tableau.", true); } };
  const label = async (t: string) => { setLabelBusy(t); try { await api.openLabel(t); } catch (e) { notify(api.text(e), true); } setLabelBusy(""); };
  const remove = async () => {
    const t = removing!.tracking;
    setRemoving(null);
    try { setParcels(await api.removeParcel(t)); notify(`${t} retiré de la liste.`); } catch (e) { notify(api.text(e), true); }
  };
  const nav = (id: Screen, text: string, Icon: typeof Package) => (
    <button className={screen === id ? "active" : ""} aria-current={screen === id ? "page" : undefined} onClick={() => setScreen(id)} title={text}>
      <Icon size={19} /><span className="nav-text">{text}</span>{id === "parcels" && <span className="nav-count">{all.length}</span>}
    </button>
  );
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Package size={24} strokeWidth={1.7} /></div><div className="nav-text"><div className="brand-name">Nabster<span>.</span></div><div className="brand-sub">DELIVERY</div></div></div>
        <nav aria-label="Navigation principale">{nav("parcels", "Mes colis", Package)}{nav("order", "Nouvelle commande", Plus)}{nav("settings", "Réglages", Settings2)}</nav>
        <div className="bot">
          <div className="bot-title"><BotIcon size={18} /><span className="nav-text">Bot Telegram</span></div>
          <p className={`bot-state ${botTone}`} title={botLabel}><span className="dot" /><span className="nav-text">{botLabel}</span></p>
          <p className="bot-note nav-text">{lost ? "Le programme ne répond pas." : bot?.message}</p>
          <button className="btn wide" disabled={botBusy || !bot || lost} onClick={() => void flip()} title={running ? "Arrêter le bot" : "Démarrer le bot"}>{botBusy ? <Spin /> : running ? <Square size={12} /> : <Play size={13} />}<span className="nav-text">{running ? "Arrêter le bot" : "Démarrer le bot"}</span></button>
        </div>
        <div className="side-foot">
          <button className="icon" aria-label={dark ? "Activer le mode clair" : "Activer le mode sombre"} title={dark ? "Mode clair" : "Mode sombre"} onClick={() => setDark(!dark)}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
          <button className="icon" aria-label="Aide" title="Aide" onClick={() => setHelp(true)}><CircleHelp size={17} /></button>
        </div>
      </aside>
      <main>
        <div className="content" hidden={screen !== "parcels"}>
          <div className="page-heading"><div><h1>Mes colis</h1><p className="muted">Colis créés avec le bot ou cette application.</p></div><button className="btn primary" onClick={() => setScreen("order")}><Plus size={17} />Nouvelle commande</button></div>
          <section className="stats" aria-label="Résumé des colis">
            {STATS.map(([id, name, caption, Icon, tone]) => (
              <button key={id} className={`stat ${filter === id && !status ? "selected" : ""}`} aria-pressed={filter === id} onClick={() => { setFilter(id); setStatus(""); }}>
                <span className="stat-top"><span>{name}</span><span className={`stat-icon ${tone}`}><Icon size={17} /></span></span>
                <span className="stat-value">{parcels ? String(count(id)).padStart(2, "0") : "—"}</span><span className="muted small">{caption}</span>
              </button>
            ))}
          </section>
          <section className="card">
            <div className="tools">
              <div className="search"><Search size={16} /><input aria-label="Rechercher un colis" placeholder="Rechercher un client, un produit, un suivi" value={search} onChange={(e) => setSearch(e.target.value)} />{search && <button className="icon" aria-label="Effacer la recherche" onClick={() => setSearch("")}><X size={14} /></button>}</div>
              <div className="row">
                <P.Root>
                  <P.Trigger asChild><button className="btn"><SlidersHorizontal size={15} />{status || "Filtres"}</button></P.Trigger>
                  <P.Portal><P.Content align="end" sideOffset={6} className="menu">
                    {["", ...new Set(all.map((p) => p.status).filter(Boolean))].map((s) => <P.Close asChild key={s}><button onClick={() => { setFilter("all"); setStatus(s); }}>{s || "Tous les statuts"}{status === s && <Check size={14} />}</button></P.Close>)}
                  </P.Content></P.Portal>
                </P.Root>
                <button className="btn" disabled={refreshing || !all.length} onClick={() => void refresh()}><RefreshCw size={15} className={refreshing ? "spin" : ""} />{refreshing ? "Actualisation..." : "Actualiser les statuts"}</button>
              </div>
            </div>
            {!parcels ? <div className="empty"><Spin size={24} /></div> : rows.length ? (
              <div className="table-wrap"><table>
                <thead><tr><th>Numéro de suivi</th><th>Client</th><th>Produit</th><th className="right">Prix</th><th>Statut</th><th>Date</th><th className="center">Actions</th></tr></thead>
                <tbody>{rows.map((p) => (
                  <tr key={p.tracking}>
                    <td><span className="tracking">{p.tracking}</span></td><td className="strong clip" title={p.name}><bdi>{p.name}</bdi></td><td className="muted clip" title={p.product}><bdi>{p.product}</bdi></td>
                    <td className="right strong nowrap">{api.money(p.price)}</td><td><StatusBadge status={p.status} /></td><td className="muted nowrap">{api.dateLabel(p.created)}</td>
                    <td><div className="actions"><button className="icon" title="Copier le suivi" aria-label={`Copier ${p.tracking}`} onClick={() => void copy(p.tracking)}><Copy size={15} /></button><button className="icon" title="Ouvrir l'étiquette" aria-label={`Ouvrir l'étiquette ${p.tracking}`} disabled={labelBusy === p.tracking} onClick={() => void label(p.tracking)}>{labelBusy === p.tracking ? <Spin /> : <FileText size={15} />}</button><button className="icon" title="Retirer de la liste" aria-label={`Retirer ${p.tracking} de la liste`} onClick={() => setRemoving(p)}><Trash2 size={15} /></button></div></td>
                  </tr>))}</tbody>
              </table></div>
            ) : (
              <div className="empty"><Package size={34} strokeWidth={1.4} /><h2>{filtered ? "Aucun colis trouvé" : "Aucun colis pour le moment"}</h2><p className="muted">{filtered ? "Essayez une autre recherche ou retirez les filtres." : "Créez une commande ici, ou envoyez-la au bot sur Telegram."}</p>
                {filtered ? <button className="btn" onClick={() => { setSearch(""); setFilter("all"); setStatus(""); }}>Retirer les filtres</button> : <button className="btn primary" onClick={() => setScreen("order")}><Plus size={16} />Nouvelle commande</button>}</div>
            )}
            {rows.length > 0 && <div className="table-foot"><span>{at * PER_PAGE + 1} à {at * PER_PAGE + rows.length} sur {hits.length} colis</span>{pages > 1 && <div className="row"><button className="icon" aria-label="Page précédente" disabled={!at} onClick={() => setPage(at - 1)}><ChevronLeft size={16} /></button><span className="page">{at + 1} / {pages}</span><button className="icon" aria-label="Page suivante" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}><ChevronRight size={16} /></button></div>}</div>}
          </section>
          {all.length > 0 && <button className="tip" onClick={() => setScreen("order")}><span className="stat-icon primary"><BotIcon size={18} /></span><span><b>Moins de saisie</b><span className="muted small">Préparez une commande à partir du message d'un client.</span></span><span className="tip-go">Essayer<ArrowRight size={15} /></span></button>}
        </div>
        <div className="content" hidden={screen !== "order"}><OrderScreen gemini={!!bot?.gemini} configured={!!bot?.configured} onSettings={() => setScreen("settings")} onList={() => setScreen("parcels")} onCreated={() => { setFilter("all"); setStatus(""); setSearch(""); }} notify={notify} /></div>
        {screen === "settings" && <div className="content"><SettingsScreen notify={notify} /></div>}
      </main>
      {toast && <div className={`toast ${toast.bad ? "bad" : ""}`} role={toast.bad ? "alert" : "status"}>{toast.bad ? <CircleAlert size={17} /> : <Check size={17} />}<span>{toast.text}</span><button className="icon" aria-label="Fermer" onClick={() => setToast(null)}><X size={15} /></button></div>}
      <Modal open={!!removing} onClose={() => setRemoving(null)} title="Retirer ce colis de la liste ?" note={removing ? `${removing.tracking}, ${removing.name}` : ""}>
        <p>Il disparaît de l'application et de la commande /list, et vous ne recevrez plus ses alertes. <b>Il n'est pas supprimé chez Yalidine</b> : pour annuler l'envoi, supprimez-le aussi dans votre compte Yalidine.</p>
        <div className="row end"><button className="btn" onClick={() => setRemoving(null)}>Garder</button><button className="btn primary" onClick={() => void remove()}>Retirer de la liste</button></div>
      </Modal>
      <Modal open={help} onClose={() => setHelp(false)} title="Aide">
        <ul className="help"><li>Le bot répond sur Telegram tant que cette fenêtre est ouverte. Vous pouvez la réduire, mais pas la fermer.</li><li>Un colis n'est créé qu'après votre confirmation, ici ou sur Telegram.</li><li>Pour modifier ou supprimer un colis, passez par votre compte Yalidine.</li></ul>
        <div className="row end"><button className="btn primary" onClick={() => setHelp(false)}>Fermer</button></div>
      </Modal>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
