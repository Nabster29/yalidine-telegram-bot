import { useEffect, useRef, useState } from "react";
import { Building2, Check, CircleAlert, House, Sparkles, TriangleAlert } from "lucide-react";
import * as api from "./api";
import { Field, Modal, Picker, Spin, type Notify } from "./shared";

const EMPTY = { name: "", phone: "", address: "", product: "", price: "", desk: false, free: false };
type Result = api.Created & { name: string };

export function OrderScreen({ gemini, configured, onSettings, onCreated, onList, notify }: { gemini: boolean; configured: boolean; onSettings: () => void; onCreated: () => void; onList: () => void; notify: Notify }) {
  const [f, setF] = useState(EMPTY);
  const [wilayas, setWilayas] = useState<api.Place[]>([]);
  const [communes, setCommunes] = useState<api.Place[]>([]);
  const [centers, setCenters] = useState<api.Center[]>([]);
  const [wilaya, setWilaya] = useState<number | null>(null);
  const [commune, setCommune] = useState<number | null>(null);
  const [center, setCenter] = useState<number | null>(null);
  const [seed, setSeed] = useState("");
  const [loading, setLoading] = useState(false);
  const [fee, setFee] = useState<number | null | "wait" | "none">("none");
  const [message, setMessage] = useState("");
  const [reading, setReading] = useState(false);
  const [warn, setWarn] = useState("");
  const [tried, setTried] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [version, setVersion] = useState(0);
  const pending = useRef<number | null>(null);
  const set = (p: Partial<typeof EMPTY>) => setF((o) => ({ ...o, ...p }));

  useEffect(() => { if (configured) api.getWilayas().then(setWilayas).catch((e) => notify(api.text(e), true)); }, [configured]);
  useEffect(() => {
    setCommunes([]); setCenters([]);
    if (wilaya === null) return;
    let on = true;
    setLoading(true);
    Promise.all([api.getCommunes(wilaya), api.getCenters(wilaya)])
      .then(([c, d]) => { if (on) { setCommunes(c); setCenters(d); if (pending.current) setCommune(pending.current); pending.current = null; } })
      .catch((e) => on && notify(api.text(e), true))
      .finally(() => on && setLoading(false));
    return () => { on = false; };
  }, [wilaya, version]);

  const desk = centers.find((c) => c.id === center);
  const place = f.desk ? desk && { id: desk.commune_id, name: desk.commune_name } : communes.find((c) => c.id === commune);
  const placeId = place?.id ?? null;
  useEffect(() => {
    if (wilaya === null || placeId === null) return setFee("none");
    let on = true;
    setFee("wait");
    api.getFee(wilaya, placeId, f.desk).then((v) => on && setFee(v)).catch((e) => { if (on) { setFee(null); notify(api.text(e), true); } });
    return () => { on = false; };
  }, [wilaya, placeId, f.desk]);

  const pickWilaya = (id: number | null) => { setWilaya(id); setCommune(null); setCenter(null); setSeed(""); };
  const clear = () => { setF(EMPTY); pickWilaya(null); setWarn(""); setTried(false); setMessage(""); setVersion((v) => v + 1); };

  const read = async () => {
    setReading(true);
    try {
      const p = await api.parseMessage(message);
      setF({ name: p.name, phone: p.phone, address: p.address, product: p.product, price: p.price === null ? "" : String(p.price), desk: p.desk, free: false });
      pending.current = p.commune;
      setCenter(null); setCommune(null); setWilaya(p.wilaya); setVersion((v) => v + 1);
      setSeed(p.commune ? "" : p.commune_text);
      const names: Record<string, string> = { name: "le nom", product: "le produit", price: "le prix" };
      const todo = p.missing.map((m) => names[m]);
      if (!p.wilaya) todo.push("la wilaya");
      if (p.desk) todo.push("le bureau"); else if (!p.commune) todo.push("la commune");
      setWarn(todo.length ? `À compléter : ${todo.join(", ")}.` : p.price_check ? "Vérifiez le prix : il n'est pas écrit ainsi dans le message." : "Formulaire rempli par Gemini. Relisez tout avant de créer le colis.");
    } catch (e) { notify(api.text(e), true); }
    setReading(false);
  };

  const phone = f.phone.replace(/[\s.\-()]/g, "").replace(/^(\+|00)?213(?=[567]\d{8}$)/, "0");
  const price = f.price.replace(/\s/g, "");
  const errors = {
    name: f.name.trim() ? "" : "Écrivez le nom du client.",
    phone: /^0[567]\d{8}$/.test(phone) ? "" : "10 chiffres, commençant par 05, 06 ou 07.",
    wilaya: wilaya !== null ? "" : "Choisissez la wilaya.",
    place: place ? "" : f.desk ? "Choisissez le bureau." : "Choisissez la commune.",
    product: f.product.trim() ? "" : "Écrivez le produit.",
    price: /^\d{1,6}$/.test(price) && Number(price) <= 150000 ? "" : "Un nombre entre 0 et 150000.",
  };
  const show = tried ? errors : ({} as Partial<typeof errors>);
  const wName = wilayas.find((w) => w.id === wilaya)?.name ?? "";
  const feeText = fee === "none" ? "—" : fee === "wait" ? "Calcul..." : fee === null ? "Non disponible" : api.money(fee);

  const send = async () => {
    setSending(true);
    try {
      const r = await api.createParcel({ name: f.name, phone, wilaya: wilaya!, commune, center, address: f.address, product: f.product, price: Number(price), desk: f.desk, free: f.free });
      setResult({ ...r, name: f.name });
      if (r.state === "done") { clear(); onCreated(); }
    } catch (e) { setResult({ state: "error", message: api.text(e), name: f.name }); }
    setSending(false); setConfirm(false);
  };

  return (
    <>
      <div className="page-heading"><div><h1>Nouvelle commande</h1><p className="muted">Rien n'est envoyé à Yalidine avant votre confirmation.</p></div></div>
      <div className="order">
        <div className="stack">
          <section className="card pad">
            <h2><Sparkles size={16} />Coller le message du client</h2>
            {gemini ? (
              <>
                <textarea dir="auto" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message du client" placeholder="salam ana karim nheb sabat 42 l wahran es senia, 0550..., 4500" />
                <div className="row between">
                  <span className="field-hint">Le téléphone est masqué avant l'envoi à Gemini. Le nom et l'adresse sont envoyés.</span>
                  <button className="btn" disabled={reading || !message.trim()} onClick={() => void read()}>{reading ? <Spin /> : <Sparkles size={15} />}Remplir</button>
                </div>
              </>
            ) : (
              <div className="row between"><span className="muted">Ajoutez une clé Gemini pour remplir le formulaire automatiquement.</span><button className="btn" onClick={onSettings}>Ouvrir les réglages</button></div>
            )}
          </section>
          {warn && <div className="notice" role="status"><CircleAlert size={16} />{warn}</div>}
          <section className="card pad grid2">
            <Field label="Nom complet" error={show.name}><input dir="auto" value={f.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="Téléphone" error={show.phone}><input inputMode="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="0550 12 34 56" /></Field>
            <div className="field span2">
              <span className="field-label" id="mode">Livraison</span>
              <div className="segments" role="radiogroup" aria-labelledby="mode">
                <button role="radio" aria-checked={!f.desk} onClick={() => set({ desk: false })}><House size={15} />À domicile</button>
                <button role="radio" aria-checked={f.desk} onClick={() => set({ desk: true })}><Building2 size={15} />Au bureau</button>
              </div>
            </div>
            <Field label="Wilaya" error={show.wilaya}><Picker key={`w${version}`} items={wilayas} value={wilaya} onChange={pickWilaya} placeholder="Nom ou numéro" loading={configured && !wilayas.length} disabled={!configured} /></Field>
            {f.desk
              ? <Field label="Bureau Yalidine" error={show.place}><Picker key={`d${wilaya}`} items={centers} value={center} onChange={setCenter} placeholder={wilaya === null ? "Choisissez d'abord la wilaya" : "Rechercher"} disabled={wilaya === null} loading={loading} /></Field>
              : <Field label="Commune" error={show.place} hint={seed && commune === null ? "Commune non reconnue : choisissez-la dans la liste." : undefined}><Picker key={`c${wilaya}-${version}`} items={communes} value={commune} onChange={setCommune} placeholder={wilaya === null ? "Choisissez d'abord la wilaya" : "Rechercher"} disabled={wilaya === null} loading={loading} seed={seed} /></Field>}
            {!f.desk && <Field label="Adresse (facultatif)" className="span2"><input dir="auto" value={f.address} onChange={(e) => set({ address: e.target.value })} placeholder="Cité, rue, bâtiment" /></Field>}
            <Field label="Produit" error={show.product}><input dir="auto" value={f.product} onChange={(e) => set({ product: e.target.value })} /></Field>
            <Field label="Prix du produit (DA)" error={show.price}><input inputMode="numeric" value={f.price} onChange={(e) => set({ price: e.target.value })} /></Field>
            <label className="check span2"><input type="checkbox" checked={f.free} onChange={(e) => set({ free: e.target.checked })} />Livraison gratuite pour le client (je la paie)</label>
          </section>
        </div>
        <aside className="card pad summary">
          <h2>Récapitulatif</h2>
          <dl>
            <div><dt>Client</dt><dd dir="auto">{f.name || "—"}</dd></div>
            <div><dt>Destination</dt><dd>{place ? `${place.name}, ${wName}` : wName || "—"}</dd></div>
            <div><dt>Mode</dt><dd>{f.desk ? "Au bureau" : "À domicile"}</dd></div>
            <div><dt>Prix du produit</dt><dd>{errors.price ? "—" : api.money(Number(price))}</dd></div>
            <div><dt>Livraison</dt><dd>{feeText}</dd></div>
            <div><dt>Payée par</dt><dd>{f.free ? "Vous" : "Le client"}</dd></div>
          </dl>
          <button className="btn primary wide" onClick={() => { setTried(true); if (Object.values(errors).some(Boolean)) notify("Corrigez les champs en rouge.", true); else setConfirm(true); }}>Créer le colis</button>
          <button className="btn ghost wide" onClick={clear}>Vider le formulaire</button>
        </aside>
      </div>

      <Modal open={confirm} onClose={() => !sending && setConfirm(false)} title="Créer ce colis dans Yalidine ?" note="Relisez bien : un vrai colis sera créé.">
        <dl className="box">
          <div><dt>Client</dt><dd dir="auto">{f.name}</dd></div>
          <div><dt>Téléphone</dt><dd>{phone}</dd></div>
          <div><dt>Destination</dt><dd>{place?.name}, {wName}</dd></div>
          <div><dt>{f.desk ? "Bureau" : "Adresse"}</dt><dd dir="auto">{f.desk ? desk?.name : f.address || place?.name}</dd></div>
          <div><dt>Produit</dt><dd dir="auto">{f.product}</dd></div>
          <div><dt>Prix</dt><dd>{api.money(Number(price) || 0)}</dd></div>
          <div><dt>Livraison</dt><dd>{feeText}, payée par {f.free ? "vous" : "le client"}</dd></div>
        </dl>
        <div className="row end"><button className="btn" disabled={sending} onClick={() => setConfirm(false)}>Modifier</button><button className="btn primary" disabled={sending} onClick={() => void send()}>{sending ? <><Spin />Création...</> : "Confirmer et créer"}</button></div>
      </Modal>

      <Modal open={!!result} onClose={() => setResult(null)} title={result?.state === "done" ? "Colis créé" : result?.state === "unknown" ? "Résultat inconnu" : "Le colis n'a pas été créé"}>
        {result?.state === "done" ? (
          <div className="outcome success"><Check size={20} /><div><b className="tracking">{result.tracking}</b><p dir="auto">{result.name}</p></div></div>
        ) : result?.state === "unknown" ? (
          <div className="outcome warning"><TriangleAlert size={20} /><p>La connexion à Yalidine a été coupée. Cherchez <b>{result.message}</b> dans votre compte Yalidine avant de recommencer.</p></div>
        ) : (
          <div className="outcome danger"><CircleAlert size={20} /><p>{result?.message}</p></div>
        )}
        <div className="row end">
          {result?.state === "done" && <button className="btn" onClick={() => { setResult(null); onList(); }}>Voir mes colis</button>}
          <button className="btn primary" onClick={() => setResult(null)}>{result?.state === "done" ? "Nouvelle commande" : "Fermer"}</button>
        </div>
      </Modal>
    </>
  );
}
