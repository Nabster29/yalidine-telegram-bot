import { useEffect, useState } from "react";
import { Check, KeyRound, Package, ShieldCheck, UserRound } from "lucide-react";
import * as api from "./api";
import { Field, Modal, Picker, Spin, type Notify } from "./shared";

const KEYS = [["TELEGRAM_BOT_TOKEN", "Token Telegram"], ["YALIDINE_API_ID", "API ID Yalidine"], ["YALIDINE_API_TOKEN", "API Token Yalidine"], ["GEMINI_API_KEY", "Clé Gemini (facultatif)"]];
const NUMS = [["PARCEL_WEIGHT_KG", "Poids (kg)"], ["PARCEL_LENGTH_CM", "Longueur (cm)"], ["PARCEL_WIDTH_CM", "Largeur (cm)"], ["PARCEL_HEIGHT_CM", "Hauteur (cm)"]];

export function SettingsScreen({ notify }: { notify: Notify }) {
  const [s, setS] = useState<api.Settings | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState(false);
  const [wilayas, setWilayas] = useState<api.Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [finding, setFinding] = useState(false);
  const [who, setWho] = useState<{ id: string; name: string } | null>(null);
  const load = async () => {
    const x = await api.getSettings();
    setS(x);
    if (x.keys.YALIDINE_API_ID && x.keys.YALIDINE_API_TOKEN) api.getWilayas().then(setWilayas).catch(() => {});
  };
  useEffect(() => { load().catch((e) => notify(api.text(e), true)); }, []);
  if (!s) return <div className="empty"><Spin size={24} /></div>;
  const val = (k: string) => s.values[k] ?? "";
  const put = (k: string, v: string) => setS({ ...s, values: { ...s.values, [k]: v } });
  const num = (k: string, label: string, hint?: string) => (
    <Field key={k} label={label} hint={hint}><input inputMode="numeric" value={val(k)} onChange={(e) => put(k, e.target.value.replace(/\D/g, ""))} /></Field>
  );
  const save = async () => {
    setBusy(true);
    try {
      await api.saveSettings(edit, s.values, removed);
      setEdit({}); setRemoved(false);
      await load();
      notify("Réglages vérifiés et enregistrés.");
    } catch (e) { notify(api.text(e), true); }
    setBusy(false);
  };
  const detect = async () => {
    setFinding(true);
    try { setWho(await api.detectOwner(edit.TELEGRAM_BOT_TOKEN ?? "")); } catch (e) { notify(api.text(e), true); }
    setFinding(false);
  };
  return (
    <>
      <div className="page-heading">
        <div><h1>Réglages</h1><p className="muted">Les clés sont testées avant d'être enregistrées.</p></div>
        <button className="btn primary" disabled={busy || finding} onClick={() => void save()}>{busy ? <><Spin />Vérification...</> : <><Check size={16} />Vérifier et enregistrer</>}</button>
      </div>
      <div className="stack">
        <section className="card pad">
          <h2><KeyRound size={16} />Clés d'accès</h2>
          {KEYS.map(([k, label]) => {
            const saved = s.keys[k] && !(k === "GEMINI_API_KEY" && removed);
            const open = k in edit;
            return (
              <div className="key" key={k}>
                <span className="key-name">{label}</span>
                {open || !saved
                  ? <input type="password" autoComplete="off" aria-label={label} placeholder="Collez la clé ici" value={edit[k] ?? ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} autoFocus={open && saved} />
                  : <span className="badge success"><Check size={13} />Enregistrée</span>}
                {saved && <button className="btn" onClick={() => { const { [k]: _, ...rest } = edit; setEdit(open ? rest : { ...edit, [k]: "" }); }}>{open ? "Annuler" : "Remplacer"}</button>}
                {saved && !open && k === "GEMINI_API_KEY" && <button className="btn ghost" onClick={() => setRemoved(true)}>Retirer</button>}
              </div>
            );
          })}
          <p className="field-hint row"><ShieldCheck size={14} />Les clés restent sur ce PC, dans le fichier .env. Ne partagez ni ce fichier ni bot.db.</p>
        </section>
        <section className="card pad">
          <h2><UserRound size={16} />Votre compte Telegram</h2>
          <div className="row top"><Field label="Numéro Telegram" hint="Le bot n'obéit qu'à ce compte."><input inputMode="numeric" value={val("OWNER_ID")} onChange={(e) => put("OWNER_ID", e.target.value.replace(/\D/g, ""))} /></Field>
            <button className="btn after-label" disabled={finding || busy} onClick={() => void detect()}>{finding ? <><Spin />En attente...</> : "Détecter"}</button></div>
          {finding && <div className="notice" role="status">Envoyez maintenant « bonjour » à votre bot sur Telegram. Attente : 1 minute au maximum.</div>}
        </section>
        <section className="card pad">
          <h2><Package size={16} />Colis</h2>
          <div className="grid2">
            {wilayas.length
              ? <Field label="Wilaya d'expédition"><Picker items={wilayas} value={Number(val("FROM_WILAYA_ID")) || null} onChange={(id) => put("FROM_WILAYA_ID", id ? String(id) : "")} placeholder="Nom ou numéro" /></Field>
              : num("FROM_WILAYA_ID", "Numéro de la wilaya d'expédition", "Par exemple 16 pour Alger.")}
            {num("CHECK_MINUTES", "Vérifier les statuts toutes les (minutes)", "5 minutes au minimum.")}
          </div>
          <div className="grid4">{NUMS.map(([k, l]) => num(k, l))}</div>
          <p className="field-hint">Le poids et les dimensions s'appliquent à tous les nouveaux colis.</p>
        </section>
      </div>
      <Modal open={!!who} onClose={() => setWho(null)} title="C'est bien vous ?" note={`Message reçu de ${who?.name}.`}>
        <div className="row end"><button className="btn" onClick={() => setWho(null)}>Non</button><button className="btn primary" onClick={() => { put("OWNER_ID", who!.id); setWho(null); notify("Compte trouvé. Cliquez sur Vérifier et enregistrer."); }}>Oui, c'est moi</button></div>
      </Modal>
    </>
  );
}
