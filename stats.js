/*
 * stats.js : suivi des visites avec Supabase
 *
 * Utilisation :
 *   <script src="js/stats.js"></script>   (sur toutes les pages)
 *   <div id="stats"></div>                (page statistiques, facultatif)
 */

(function () {
  const SUPABASE_URL = 'https://gaazttgwdbpgxlznwikq.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_7JF2hJhSzFjcCvKrhjR9zw_ss9s-edH';

  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json'
  };

  // Enregistre une ligne dans pages_vues à chaque chargement de page
  async function enregistrerVisite() {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/pages_vues`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({ page: location.pathname })
      });
      if (!res.ok) {
        console.error('Visite non enregistrée :', res.status, await res.text());
      }
    } catch (err) {
      console.error('Erreur réseau (visite) :', err);
    }
  }

  // Lit les totaux via la fonction get_audience_stats()
  async function chargerStatistiques() {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_audience_stats`, {
      method: 'POST',
      headers,
      body: '{}'
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const data = await res.json();
    return Array.isArray(data) ? data[0] : data;
  }

  // Affiche les chiffres dans #stats, s'il existe sur la page
  async function afficherStatistiques() {
    const el = document.getElementById('stats');
    if (!el) return;
    try {
      const { total, aujourd_hui } = await chargerStatistiques();
      el.textContent = `${total} vues au total, ${aujourd_hui} aujourd'hui`;
    } catch (err) {
      console.error('Statistiques indisponibles :', err);
      el.textContent = "Statistiques d'audience indisponibles";
    }
  }

  window.Stats = { enregistrerVisite, chargerStatistiques, afficherStatistiques };

  enregistrerVisite();
  afficherStatistiques();
})();
