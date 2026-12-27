export type State = "online" | "connecting" | "offline" | "blocked" | "stopped";
export type Bot = { state: State; message: string; rev: number; configured: boolean; gemini: boolean };
export type Parcel = { tracking: string; name: string; product: string; price: number; status: string; created: number };
export type Place = { id: number; name: string };
export type Center = Place & { commune_id: number; commune_name: string };
export type Order = { name: string; phone: string; wilaya: number; commune: number | null; center: number | null; address: string; product: string; price: number; desk: boolean; free: boolean };
export type Parsed = { name: string; phone: string; wilaya: number | null; commune: number | null; commune_text: string; address: string; product: string; price: number | null; desk: boolean; missing: string[]; price_check: boolean };
export type Created = { state: "done" | "error" | "unknown"; tracking?: string; message?: string };
export type Settings = { keys: Record<string, boolean>; values: Record<string, string> };

const token = location.hash.slice(1);

async function call<T>(name: string, ...args: unknown[]): Promise<T> {
  let r: Response;
  try {
    r = await fetch("/api/" + name, { method: "POST", headers: { "X-Token": token }, body: JSON.stringify(args) });
  } catch {
    throw new Error("L'application ne répond plus. Fermez cette fenêtre et relancez-la.");
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Fenêtre expirée. Fermez-la et relancez l'application.");
  return d.result as T;
}

export const startBot = () => call<Bot>("startBot");
export const stopBot = () => call<Bot>("stopBot");
export const listParcels = () => call<Parcel[]>("listParcels");
export const refreshStatuses = () => call<Parcel[]>("refreshStatuses");
export const openLabel = (t: string) => call<null>("openLabel", t);
export const removeParcel = (t: string) => call<Parcel[]>("removeParcel", t);
export const getWilayas = () => call<Place[]>("getWilayas");
export const getCommunes = (w: number) => call<Place[]>("getCommunes", w);
export const getCenters = (w: number) => call<Center[]>("getCenters", w);
export const getFee = (w: number, c: number, desk: boolean) => call<number | null>("getFee", w, c, desk);
export const parseMessage = (t: string) => call<Parsed>("parseMessage", t);
export const createParcel = (o: Order) => call<Created>("createParcel", o);
export const getSettings = () => call<Settings>("getSettings");
export const detectOwner = (t: string) => call<{ id: string; name: string }>("detectOwner", t);
export const saveSettings = (keys: Record<string, string>, values: Record<string, string>, removeGemini: boolean) =>
  call<Bot>("saveSettings", keys, values, removeGemini);

/** État du bot en direct. La connexion ouverte indique aussi au programme que la fenêtre existe. */
export function live(onBot: (b: Bot | null) => void) {
  const run = async () => {
    for (;;) {
      try {
        const r = await fetch("/live", { headers: { "X-Token": token } });
        if (!r.ok || !r.body) throw new Error();
        const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          const lines = buf.split("\n");
          buf = lines.pop()!;
          for (const l of lines) if (l) onBot(JSON.parse(l));
        }
      } catch { /* nouvel essai */ }
      onBot(null);
      await new Promise((ok) => setTimeout(ok, 1500));
    }
  };
  void run();
  addEventListener("pagehide", () => navigator.sendBeacon("/bye", token));
}

const FAILED = new Set(["Tentative échouée", "Echèc livraison", "Retour vers centre", "Retourné au centre", "Retour transfert", "Retour groupé", "Retour à retirer", "Retour vers vendeur", "Retourné au vendeur", "Echange échoué"]);
export const groupOf = (s: string) => (s === "Livré" ? "delivered" : FAILED.has(s) ? "failed" : "ongoing");
export const toneOf = (s: string) =>
  s === "Livré" ? "success" : s === "Sorti en livraison" ? "primary"
  : ["Tentative échouée", "En alerte", "A vérifier", "Bloqué", "En attente du client"].includes(s) ? "warning"
  : FAILED.has(s) ? "danger"
  : ["", "En préparation", "Pas encore expédié", "Pas encore ramassé", "Prêt à expédier"].includes(s) ? "neutral" : "info";
export const money = (n: number) => n.toLocaleString("fr-FR") + " DA";
export const dateLabel = (t: number) => {
  const d = new Date(t * 1000);
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};
export const norm = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const text = (e: unknown) => (e instanceof Error ? e.message : "Erreur inattendue.");
