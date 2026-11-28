/* ===================== Configuration Supabase =====================
   Remplace les deux valeurs ci-dessous par celles de ton projet Supabase
   (Project Settings > API). Tant qu'elles ne sont pas remplacées,
   le site fonctionne en mode démo local (pas de comptes, pas de partage
   entre appareils). */
const SUPABASE_URL = "https://gaazttgwdbpgxlznwikq.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_7JF2hJhSzFjcCvKrhjR9zw_ss9s-edH";

let sb = null;
if(typeof window.supabase !== 'undefined' && SUPABASE_URL.startsWith('http') && SUPABASE_ANON_KEY.length > 20){
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

let currentUser = null; // {id, pseudo}

async function refreshMemberCount(){
  if(!sb) return;
  try{
    const { count } = await sb.from('profiles').select('*', { count:'exact', head:true });
    const el = document.getElementById('accountMemberCount');
    if(el) el.textContent = count ?? 0;
  }catch(e){}
}

function pseudoToEmail(pseudo){
  const slug = pseudo.trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
  return `${slug || 'voyageur'}@escalesencouleurs.app`;
}

function updateContentGate(){
  const showContent = !sb || !!currentUser; // mode démo (sans Supabase) : toujours visible
  document.getElementById('gatePrompt').style.display = showContent ? 'none' : 'block';
  document.getElementById('gatedContent').style.display = showContent ? 'block' : 'none';
  document.getElementById('timelineSection').style.display = showContent ? 'block' : 'none';
  try{ updateLanding(); }catch(e){ document.body.classList.remove('auth-pending'); }
}
document.getElementById('gateLoginBtn').onclick = ()=>{
  authMode = 'login';
  openAuthModal();
};

function updateAuthUI(){
  const authBtn = document.getElementById('authBtn');
  const inboxBtn = document.getElementById('inboxBtn');
  if(currentUser){
    authBtn.textContent = `${currentUser.pseudo} · Mon compte`;
    inboxBtn.style.display = sb ? 'inline-block' : 'none';
  } else {
    authBtn.textContent = 'Connexion';
    inboxBtn.style.display = 'none';
  }
  updateContentGate();
  applyEditableGate();
}

const OWNER_EMAIL = "dekguilval28@gmail.com";
function applyEditableGate(){
  const isOwner = !sb || (currentUser && currentUser.email === OWNER_EMAIL);
  ['siteTitle','siteHeadline','siteLede'].forEach(id=>{
    const el = document.getElementById(id);
    if(el) el.setAttribute('contenteditable', isOwner ? 'true' : 'false');
  });
  const membersLink = document.getElementById('viewMembersLink');
  if(membersLink) membersLink.style.display = isOwner && sb ? 'block' : 'none';

  // Bouton « Statistiques » : créé uniquement pour l'administrateur connecté,
  // il n'existe pas dans la page pour les visiteurs ni pour les autres membres.
  const adminOnly = !!(sb && currentUser && (currentUser.email || '').toLowerCase() === OWNER_EMAIL);
  const statsBtn = document.getElementById('adminStatsBtn');
  if(adminOnly && !statsBtn){
    const a = document.createElement('a');
    a.id = 'adminStatsBtn';
    a.className = 'btn btn-ghost btn-small';
    a.href = '/admin-stats';
    a.title = 'Espace administrateur : statistiques du site';
    a.textContent = '📊 Espace Admin';
    const anchor = document.getElementById('openGuideUltime');
    anchor.parentNode.insertBefore(a, anchor);
  } else if(!adminOnly && statsBtn){
    statsBtn.remove();
  }
}

let membersToRemove = new Set();

function updateRemoveMembersBtn(){
  const btn = document.getElementById('removeMembersBtn');
  btn.textContent = `Retirer la sélection (${membersToRemove.size})`;
  btn.disabled = membersToRemove.size === 0;
}

document.getElementById('viewMembersLink').onclick = async ()=>{
  document.getElementById('accountOverlay').classList.remove('open');
  membersToRemove = new Set();
  updateRemoveMembersBtn();
  const list = document.getElementById('membersList');
  list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Chargement…</p>';
  document.getElementById('membersOverlay').classList.add('open');
  try{
    const { data, error } = await sb.functions.invoke('list-members');
    if(error) throw error;
    const members = data.members || [];
    if(!members.length){
      list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Aucun membre pour l\'instant.</p>';
      return;
    }
    list.innerHTML = '';
    members.forEach(m=>{
      const d = new Date(m.created_at).toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'numeric'});
      const isMe = currentUser && m.id === currentUser.id;
      const div = document.createElement('div');
      div.className = 'inbox-item';
      div.style.display = 'flex';
      div.style.alignItems = 'flex-start';
      div.style.gap = '10px';
      div.innerHTML = `
        ${isMe ? '<span style="width:18px;"></span>' : `<input type="checkbox" style="width:18px;height:18px;margin-top:2px;cursor:pointer;">`}
        <div><div class="who">${escapeHtml(m.pseudo || 'Sans pseudo')}${isMe ? ' (toi)' : ''}</div><div class="when">${escapeHtml(m.email)} · inscrit le ${d}</div></div>
      `;
      if(!isMe){
        const cb = div.querySelector('input[type="checkbox"]');
        cb.onchange = ()=>{
          if(cb.checked) membersToRemove.add(m.id); else membersToRemove.delete(m.id);
          updateRemoveMembersBtn();
        };
      }
      list.appendChild(div);
    });
  }catch(e){
    list.innerHTML = '<p style="color:var(--stamp);font-size:14px;">Impossible de charger la liste des membres.</p>';
  }
};

document.getElementById('removeMembersBtn').onclick = async ()=>{
  const n = membersToRemove.size;
  if(!n) return;
  if(!confirm(`Retirer définitivement ${n} membre(s) ? Leurs voyages seront aussi supprimés. Cette action est irréversible.`)) return;
  const btn = document.getElementById('removeMembersBtn');
  btn.disabled = true;
  btn.textContent = 'Suppression…';
  let failed = 0;
  for(const id of membersToRemove){
    try{
      const { error } = await sb.functions.invoke('remove-member', { body: { user_id: id } });
      if(error) failed++;
    }catch(e){ failed++; }
  }
  toast(failed ? `${n - failed} membre(s) retiré(s), ${failed} échec(s).` : `${n} membre(s) retiré(s).`);
  await loadSupabaseTrips();
  document.getElementById('viewMembersLink').click();
};

document.getElementById('membersClose').onclick = ()=>document.getElementById('membersOverlay').classList.remove('open');
document.getElementById('membersOverlay').addEventListener('click', e=>{
  if(e.target.id === 'membersOverlay') document.getElementById('membersOverlay').classList.remove('open');
});

async function restoreSession(){
  if(!sb) { updateAuthUI(); return; }
  refreshMemberCount();
  const { data:{ session } } = await sb.auth.getSession();
  if(session?.user){
    currentUser = { id: session.user.id, email: session.user.email, pseudo: session.user.user_metadata?.pseudo || session.user.user_metadata?.user_name || session.user.user_metadata?.full_name || 'Voyageur' };
  }
  updateAuthUI();
  if(currentUser) { refreshInboxCount(); refreshShareReqCount(); }
  sb.auth.onAuthStateChange((event, session)=>{
    if(event === 'PASSWORD_RECOVERY'){
      document.getElementById('newPasswordOverlay').classList.add('open');
    }
    if(session?.user){
      currentUser = { id: session.user.id, email: session.user.email, pseudo: session.user.user_metadata?.pseudo || session.user.user_metadata?.user_name || session.user.user_metadata?.full_name || 'Voyageur' };
    } else {
      currentUser = null;
    }
    updateAuthUI();
    if(currentUser) { refreshInboxCount(); refreshShareReqCount(); }
    if(storageMode === 'supabase'){
      if((currentUser ? currentUser.id : null) !== lastTripsUser) loadSupabaseTrips(); else render();
    }
  });
}

document.getElementById('newPasswordForm').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const newPassword = document.getElementById('newPasswordInput').value;
  const errEl = document.getElementById('newPasswordError');
  errEl.style.display = 'none';
  try{
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if(error) throw error;
    document.getElementById('newPasswordOverlay').classList.remove('open');
    toast("Mot de passe mis à jour !");
  }catch(err){
    errEl.textContent = err.message || "Impossible de mettre à jour le mot de passe.";
    errEl.style.display = 'block';
  }
});

document.getElementById('authBtn').onclick = async ()=>{
  if(currentUser){
    document.getElementById('accountPseudo').textContent = currentUser.pseudo;
    document.getElementById('accountOverlay').classList.add('open');
    refreshMemberCount();
    return;
  }
  if(!sb){
    toast("Configure Supabase d'abord pour activer les comptes.");
    return;
  }
  authMode = 'login';
  openAuthModal();
};

document.getElementById('accountClose').onclick = ()=>document.getElementById('accountOverlay').classList.remove('open');

document.getElementById('accountSavePseudo').onclick = async ()=>{
  const input = document.getElementById('accountNewPseudo');
  const newPseudo = input.value.trim().replace(/\s+/g, ' ');
  if(newPseudo.length < 2){ toast("Le pseudo doit faire au moins 2 caractères."); return; }
  if(newPseudo === currentUser.pseudo){ toast("C'est déjà ton pseudo."); return; }
  const btn = document.getElementById('accountSavePseudo');
  btn.disabled = true;
  const taken = "Ce pseudo est déjà pris. Choisis-en un autre.";
  try{
    // 1) le pseudo doit être unique
    const chk = await sb.rpc('pseudo_available', { p_pseudo: newPseudo });
    if(!chk.error && chk.data === false){ toast(taken); return; }
    // 2) on l'enregistre d'abord dans les profils (la base refuse un doublon), puis dans le compte
    let prof = await sb.from('profiles').update({ pseudo: newPseudo }).eq('id', currentUser.id).select('id');
    if(!prof.error && (!prof.data || !prof.data.length)){
      prof = await sb.from('profiles').insert({ id: currentUser.id, pseudo: newPseudo });
    }
    if(prof.error){
      toast(/duplicate|unique|23505/i.test((prof.error.code || '') + ' ' + (prof.error.message || '')) ? taken : "Impossible de changer le pseudo pour le moment.");
      return;
    }
    const { error } = await sb.auth.updateUser({ data: { pseudo: newPseudo } });
    if(error) throw error;
    await sb.from('trips').update({ pseudo: newPseudo }).eq('user_id', currentUser.id);
    currentUser.pseudo = newPseudo;
    document.getElementById('accountPseudo').textContent = newPseudo;
    input.value = '';
    updateAuthUI();
    await loadSupabaseTrips();
    toast("Pseudo mis à jour !");
  }catch(e){
    toast("Impossible de changer le pseudo pour le moment.");
  }finally{
    btn.disabled = false;
  }
};
document.getElementById('accountOverlay').addEventListener('click', e=>{
  if(e.target.id === 'accountOverlay') document.getElementById('accountOverlay').classList.remove('open');
});
document.getElementById('accountSignOut').onclick = async ()=>{
  await sb.auth.signOut();
  document.getElementById('accountOverlay').classList.remove('open');
  toast("Déconnecté");
};
document.getElementById('accountDelete').onclick = async ()=>{
  if(!confirm("Supprimer définitivement ton compte ? Tes voyages seront supprimés et ton compte ne pourra plus jamais être utilisé pour te reconnecter. Cette action est irréversible.")) return;
  const btn = document.getElementById('accountDelete');
  btn.disabled = true;
  try{
    const { error } = await sb.functions.invoke('delete-account');
    if(error) throw error;
    currentUser = null;
    try{ await sb.auth.signOut(); }catch(e){}
    updateAuthUI();
    await loadSupabaseTrips();
    document.getElementById('accountOverlay').classList.remove('open');
    toast("Ton compte a été définitivement supprimé.");
  }catch(e){
    toast("Une erreur est survenue lors de la suppression du compte.");
  }finally{
    btn.disabled = false;
  }
};

let authMode = 'login';
function openAuthModal(){
  document.getElementById('authTitle').textContent = authMode === 'login' ? "Connexion" : "Créer un compte";
  document.getElementById('authSubmit').textContent = authMode === 'login' ? "Se connecter" : "Créer le compte";
  document.getElementById('authToggleMode').textContent = authMode === 'login' ? "Créer un compte" : "J'ai déjà un compte";
  document.getElementById('authPseudoField').style.display = authMode === 'signup' ? 'block' : 'none';
  document.getElementById('authTermsField').style.display = authMode === 'signup' ? 'block' : 'none';
  document.getElementById('authPseudo').required = authMode === 'signup';
  document.getElementById('authForgotPassword').style.display = authMode === 'login' ? 'block' : 'none';
  document.getElementById('authError').style.display = 'none';
  document.getElementById('authForm').reset();
  document.getElementById('authOverlay').classList.add('open');
}
function closeAuthModal(){
  document.getElementById('authOverlay').classList.remove('open');
}
document.getElementById('authToggleMode').onclick = ()=>{
  authMode = authMode === 'login' ? 'signup' : 'login';
  openAuthModal();
};
document.getElementById('authCancel').onclick = closeAuthModal;
document.getElementById('authOverlay').addEventListener('click', e=>{
  if(e.target.id === 'authOverlay') closeAuthModal();
});

document.getElementById('authForm').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const pseudo = document.getElementById('authPseudo').value.trim();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const errEl = document.getElementById('authError');
  errEl.style.display = 'none';
  const submitBtn = document.getElementById('authSubmit');
  submitBtn.disabled = true;
  try{
    if(authMode === 'signup'){
      if(!document.getElementById('authTerms').checked) throw new Error("Merci d'accepter les conditions d'utilisation pour créer un compte.");
      if(pseudo.length < 2) throw new Error("Choisis un pseudo d'au moins 2 caractères.");
      const chk = await sb.rpc('pseudo_available', { p_pseudo: pseudo });
      if(!chk.error && chk.data === false) throw new Error("Ce pseudo est déjà pris. Choisis-en un autre.");
      const { data, error } = await sb.auth.signUp({ email, password, options:{ data:{ pseudo, terms_accepted_at: new Date().toISOString(), terms_version: '2026-11-07' }, emailRedirectTo: SITE_URL + '/' } });
      if(error) throw error;
      if(!data.session){
        errEl.textContent = "Compte créé. Essaie de te connecter.";
        errEl.style.display = 'block';
        authMode = 'login';
        openAuthModal();
        submitBtn.disabled = false;
        return;
      }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if(error) throw error;
    }
    closeAuthModal();
    toast(authMode === 'signup' ? "Bienvenue !" : "Connecté");
    refreshMemberCount();
  }catch(err){
    errEl.textContent = err.message?.includes('Invalid login') ? "Email ou mot de passe incorrect."
      : (/Database error saving new user/i.test(err.message || '') ? "Ce pseudo est peut-être déjà pris. Essaie avec un autre pseudo."
      : (err.message || "Une erreur est survenue."));
    errEl.style.display = 'block';
  }finally{
    submitBtn.disabled = false;
  }
});

document.getElementById('authForgotPassword').onclick = async ()=>{
  const email = document.getElementById('authEmail').value.trim();
  const errEl = document.getElementById('authError');
  if(!email){
    errEl.textContent = "Tape d'abord ton email ci-dessus.";
    errEl.style.display = 'block';
    return;
  }
  try{
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: SITE_URL + '/'
    });
    if(error) throw error;
    errEl.style.color = 'var(--sage)';
    errEl.textContent = "Email envoyé (si ce compte existe). Vérifie ta boîte mail.";
    errEl.style.display = 'block';
  }catch(err){
    errEl.style.color = 'var(--stamp)';
    errEl.textContent = "Impossible d'envoyer l'email pour le moment.";
    errEl.style.display = 'block';
  }
};

function requireAuth(){
  if(!sb) return true; // mode démo : pas de restriction
  if(currentUser) return true;
  authMode = 'login';
  openAuthModal();
  toast("Connecte-toi pour continuer");
  return false;
}

async function refreshShareReqCount(){
  if(!sb || !currentUser) return;
  try{
    const { count } = await sb.from('share_requests').select('*', { count:'exact', head:true })
      .eq('owner_id', currentUser.id).eq('status', 'pending');
    document.getElementById('shareReqBtn').style.display = 'inline-block';
    document.getElementById('shareReqCount').textContent = count ? `(${count})` : '';
  }catch(e){}
}

document.getElementById('shareReqBtn').onclick = async ()=>{
  const list = document.getElementById('shareReqList');
  list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Chargement…</p>';
  document.getElementById('shareReqOverlay').classList.add('open');
  try{
    const { data, error } = await sb.from('share_requests').select('*')
      .eq('owner_id', currentUser.id).eq('status', 'pending')
      .order('created_at', { ascending:false });
    if(error) throw error;
    if(!data.length){
      list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Aucune demande en attente.</p>';
      return;
    }
    list.innerHTML = '';
    data.forEach(r=>{
      const trip = trips.find(t=>t.id === r.trip_id);
      const label = trip ? `${flagEmoji(trip.countryCode)} ${trip.country}${trip.city ? ' — ' + trip.city : ''}` : "une étape";
      const div = document.createElement('div');
      div.className = 'inbox-item';
      div.innerHTML = `<div class="who">${escapeHtml(r.requester_pseudo || "Quelqu'un")}</div><div class="msg">souhaite partager : ${escapeHtml(label)}</div>`;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;margin-top:10px;';
      const approve = document.createElement('button');
      approve.className = 'btn btn-solid btn-small';
      approve.textContent = 'Accepter';
      approve.onclick = async ()=>{
        await sb.from('share_requests').update({ status:'approved', responded_at: new Date().toISOString() }).eq('id', r.id);
        toast("Demande acceptée");
        document.getElementById('shareReqBtn').click();
        refreshShareReqCount();
      };
      const deny = document.createElement('button');
      deny.className = 'btn btn-ghost btn-small';
      deny.textContent = 'Refuser';
      deny.onclick = async ()=>{
        await sb.from('share_requests').update({ status:'denied', responded_at: new Date().toISOString() }).eq('id', r.id);
        toast("Demande refusée");
        document.getElementById('shareReqBtn').click();
        refreshShareReqCount();
      };
      row.appendChild(approve);
      row.appendChild(deny);
      div.appendChild(row);
      list.appendChild(div);
    });
  }catch(e){
    list.innerHTML = '<p style="color:var(--stamp);font-size:14px;">Impossible de charger les demandes.</p>';
  }
};
document.getElementById('shareReqClose').onclick = ()=>document.getElementById('shareReqOverlay').classList.remove('open');

document.getElementById('mySentReqLink').onclick = async ()=>{
  document.getElementById('accountOverlay').classList.remove('open');
  const list = document.getElementById('sentReqList');
  list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Chargement…</p>';
  document.getElementById('sentReqOverlay').classList.add('open');
  try{
    const { data, error } = await sb.from('share_requests').select('*')
      .eq('requester_id', currentUser.id)
      .order('created_at', { ascending:false });
    if(error) throw error;
    if(!data.length){
      list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Aucune demande envoyée pour l\'instant.</p>';
      return;
    }
    list.innerHTML = '';
    const statusLabel = { pending:'En attente', approved:'Acceptée ✓', denied:'Refusée ✕' };
    const statusColor = { pending:'var(--ink-soft)', approved:'var(--sage)', denied:'var(--stamp)' };
    data.forEach(r=>{
      const trip = trips.find(t=>t.id === r.trip_id);
      const label = trip ? `${flagEmoji(trip.countryCode)} ${trip.country}${trip.city ? ' — ' + trip.city : ''}` : "une étape";
      const div = document.createElement('div');
      div.className = 'inbox-item';
      div.innerHTML = `<div class="msg">${escapeHtml(label)}</div><div class="when" style="color:${statusColor[r.status]||'var(--ink-soft)'};font-weight:600;">${statusLabel[r.status] || r.status}</div>`;
      list.appendChild(div);
    });
  }catch(e){
    list.innerHTML = '<p style="color:var(--stamp);font-size:14px;">Impossible de charger tes demandes.</p>';
  }
};
document.getElementById('sentReqClose').onclick = ()=>document.getElementById('sentReqOverlay').classList.remove('open');
document.getElementById('sentReqOverlay').addEventListener('click', e=>{
  if(e.target.id === 'sentReqOverlay') document.getElementById('sentReqOverlay').classList.remove('open');
});
document.getElementById('shareReqOverlay').addEventListener('click', e=>{
  if(e.target.id === 'shareReqOverlay') document.getElementById('shareReqOverlay').classList.remove('open');
});

/* ===================== Messages de contact ===================== */
/* ----- Messagerie : le destinataire est toujours l'administrateur du site (case bloquée) ----- */
const ADMIN_USER_ID = '82c5e139-3834-4906-915b-8c4ce2582a76';
const ADMIN_PSEUDO_DEFAULT = 'Dek';   // affiché tout de suite ; remplacé par le pseudo actuel du compte si la lecture réussit
let adminPseudo = null;
async function loadAdminPseudo(){
  const field = document.getElementById('recipientFixed');
  if(adminPseudo){ field.value = adminPseudo; return; }
  field.value = ADMIN_PSEUDO_DEFAULT;
  if(!sb) return;
  try{
    const { data } = await sb.from('profiles').select('pseudo').eq('id', ADMIN_USER_ID);
    const pseudo = data && data[0] && data[0].pseudo;
    if(pseudo){ adminPseudo = pseudo; field.value = pseudo; }
  }catch(e){}
}
document.getElementById('contactBubbleBtn').onclick = ()=>{
  document.getElementById('contactPanel').classList.toggle('open');
  loadAdminPseudo();
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
document.getElementById('contactContact').addEventListener('input', e => e.target.classList.remove('invalid'));
document.getElementById('contactSend').onclick = async ()=>{
  const name = document.getElementById('contactName').value.trim();
  const contactEl = document.getElementById('contactContact');
  const contact = contactEl.value.trim();
  const message = document.getElementById('contactMessage').value.trim();
  const recipient_id = ADMIN_USER_ID;
  if(!EMAIL_RE.test(contact)){
    contactEl.classList.add('invalid');
    contactEl.focus();
    toast(contact ? "Cette adresse e-mail ne semble pas valide." : "Ton e-mail est obligatoire.");
    return;
  }
  if(!message){ toast("Écris un message d'abord"); return; }
  if(!sb){
    toast("La messagerie sera active une fois Supabase connecté.");
    return;
  }
  try{
    const owner_token = crypto.randomUUID();
    const { error } = await sb.from('messages')
      .insert({ name: name || null, contact, message, owner_token, recipient_id });
    if(error) throw error;
    saveSentMessageLocally({ owner_token, message, created_at: new Date().toISOString() });
    sb.functions.invoke('notify-contact', { body: { name, contact, message, recipient_id } })
      .then(r => { if(r && r.error) console.warn('notify-contact :', r.error); })
      .catch(e => console.warn('notify-contact :', e));
    toast(`Message envoyé à ${adminPseudo || ADMIN_PSEUDO_DEFAULT} !`);
    document.getElementById('contactName').value = '';
    contactEl.value = '';
    document.getElementById('contactMessage').value = '';
    document.getElementById('contactPanel').classList.remove('open');
  }catch(err){
    toast("Impossible d'envoyer le message.");
  }
};

const SENT_KEY = 'sent-messages';
function saveSentMessageLocally(row){
  let list = [];
  try{ list = JSON.parse(localStorage.getItem(SENT_KEY) || '[]'); }catch(e){}
  list.unshift({ owner_token: row.owner_token, message: row.message, created_at: row.created_at });
  try{ localStorage.setItem(SENT_KEY, JSON.stringify(list)); }catch(e){}
}

document.getElementById('myMessagesLink').onclick = ()=>{
  document.getElementById('contactPanel').classList.remove('open');
  renderMyMessages();
  document.getElementById('myMessagesOverlay').classList.add('open');
};
document.getElementById('myMessagesClose').onclick = ()=>document.getElementById('myMessagesOverlay').classList.remove('open');
document.getElementById('myMessagesOverlay').addEventListener('click', e=>{
  if(e.target.id === 'myMessagesOverlay') document.getElementById('myMessagesOverlay').classList.remove('open');
});

async function renderMyMessages(){
  const list = document.getElementById('myMessagesList');
  let sent = [];
  try{ sent = JSON.parse(localStorage.getItem(SENT_KEY) || '[]'); }catch(e){}
  if(!sent.length){
    list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Aucun message envoyé depuis cet appareil.</p>';
    return;
  }
  list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Chargement…</p>';

  // Vérifie auprès de Supabase lesquels existent encore vraiment
  let stillExisting = sent;
  if(sb){
    try{
      const tokens = sent.map(m=>m.owner_token).filter(Boolean);
      const { data } = await sb.from('messages').select('owner_token').in('owner_token', tokens);
      const validTokens = new Set((data||[]).map(r=>r.owner_token));
      stillExisting = sent.filter(m=>validTokens.has(m.owner_token));
      localStorage.setItem(SENT_KEY, JSON.stringify(stillExisting));
    }catch(e){ /* si la vérification échoue, on affiche la liste locale telle quelle */ }
  }

  if(!stillExisting.length){
    list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Aucun message envoyé depuis cet appareil.</p>';
    return;
  }
  list.innerHTML = '';
  stillExisting.forEach(m=>{
    const d = new Date(m.created_at).toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'numeric'});
    const div = document.createElement('div');
    div.className = 'inbox-item';
    div.innerHTML = `<div class="when">${d}</div><div class="msg">${escapeHtml(m.message)}</div>`;
    list.appendChild(div);
  });
}

async function refreshInboxCount(){
  if(!sb || !currentUser) return;
  try{
    const { count } = await sb.from('messages').select('*', { count:'exact', head:true });
    const el = document.getElementById('inboxCount');
    el.textContent = count ? `(${count})` : '';
  }catch(e){}
}

document.getElementById('inboxBtn').onclick = async ()=>{
  if(!sb || !currentUser) return;
  const list = document.getElementById('inboxList');
  list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Chargement…</p>';
  document.getElementById('inboxOverlay').classList.add('open');
  try{
    const { data, error } = await sb.from('messages').select('*').order('created_at', { ascending:false });
    if(error) throw error;
    if(!data.length){
      list.innerHTML = '<p style="color:var(--ink-soft);font-size:14px;">Aucun message pour l\'instant.</p>';
      return;
    }
    list.innerHTML = '';
    data.forEach(m=>{
      const div = document.createElement('div');
      div.className = 'inbox-item';
      const d = new Date(m.created_at).toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});
      div.innerHTML = `<div class="who">${escapeHtml(m.name || 'Anonyme')}</div><div class="when">${d}</div>${m.recipient_id ? `<div class="when" style="color:var(--gold);">🔒 Message privé${m.recipient_id === currentUser.id ? ' (pour toi)' : ''}</div>` : ''}${m.contact ? `<div class="when">📧 ${escapeHtml(m.contact)}</div>` : ''}<div class="msg">${escapeHtml(m.message)}</div>`;
      const rm = document.createElement('button');
      rm.className = 'btn btn-ghost btn-small';
      rm.style.marginTop = '8px';
      rm.textContent = 'Supprimer';
      rm.onclick = async ()=>{
        if(!confirm("Supprimer ce message ?")) return;
        try{
          const { error } = await sb.from('messages').delete().eq('id', m.id);
          if(error) throw error;
          toast("Message supprimé");
          document.getElementById('inboxBtn').click();
        }catch(e){ toast("Impossible de supprimer ce message."); }
      };
      div.appendChild(rm);
      list.appendChild(div);
    });
    refreshInboxCount();
  }catch(err){
    list.innerHTML = '<p style="color:var(--stamp);font-size:14px;">Impossible de charger les messages.</p>';
  }
};
document.getElementById('inboxClose').onclick = ()=>document.getElementById('inboxOverlay').classList.remove('open');
document.getElementById('inboxOverlay').addEventListener('click', e=>{
  if(e.target.id === 'inboxOverlay') document.getElementById('inboxOverlay').classList.remove('open');
});

/* ===================== Données pays ===================== */
const COUNTRIES = [
["FR","France","Europe"],["DE","Allemagne","Europe"],["IT","Italie","Europe"],["ES","Espagne","Europe"],
["PT","Portugal","Europe"],["GB","Royaume-Uni","Europe"],["IE","Irlande","Europe"],["NL","Pays-Bas","Europe"],
["BE","Belgique","Europe"],["LU","Luxembourg","Europe"],["CH","Suisse","Europe"],["AT","Autriche","Europe"],
["DK","Danemark","Europe"],["SE","Suède","Europe"],["NO","Norvège","Europe"],["FI","Finlande","Europe"],
["IS","Islande","Europe"],["PL","Pologne","Europe"],["CZ","République tchèque","Europe"],["SK","Slovaquie","Europe"],
["HU","Hongrie","Europe"],["RO","Roumanie","Europe"],["BG","Bulgarie","Europe"],["GR","Grèce","Europe"],
["HR","Croatie","Europe"],["SI","Slovénie","Europe"],["RS","Serbie","Europe"],["BA","Bosnie-Herzégovine","Europe"],
["ME","Monténégro","Europe"],["MK","Macédoine du Nord","Europe"],["AL","Albanie","Europe"],["EE","Estonie","Europe"],
["LV","Lettonie","Europe"],["LT","Lituanie","Europe"],["UA","Ukraine","Europe"],["BY","Biélorussie","Europe"],
["MD","Moldavie","Europe"],["RU","Russie","Europe"],["MT","Malte","Europe"],["CY","Chypre","Europe"],
["LI","Liechtenstein","Europe"],["MC","Monaco","Europe"],["AD","Andorre","Europe"],["SM","Saint-Marin","Europe"],
["VA","Vatican","Europe"],["XK","Kosovo","Europe"],
["MA","Maroc","Afrique"],["DZ","Algérie","Afrique"],["TN","Tunisie","Afrique"],["LY","Libye","Afrique"],
["EG","Égypte","Afrique"],["SN","Sénégal","Afrique"],["ML","Mali","Afrique"],["CI","Côte d'Ivoire","Afrique"],
["GH","Ghana","Afrique"],["NG","Nigeria","Afrique"],["CM","Cameroun","Afrique"],["GA","Gabon","Afrique"],
["CD","RD Congo","Afrique"],["CG","Congo","Afrique"],["KE","Kenya","Afrique"],["TZ","Tanzanie","Afrique"],
["UG","Ouganda","Afrique"],["RW","Rwanda","Afrique"],["ET","Éthiopie","Afrique"],["SO","Somalie","Afrique"],
["ZA","Afrique du Sud","Afrique"],["NA","Namibie","Afrique"],["BW","Botswana","Afrique"],["ZM","Zambie","Afrique"],
["ZW","Zimbabwe","Afrique"],["MZ","Mozambique","Afrique"],["MG","Madagascar","Afrique"],["MU","Maurice","Afrique"],
["SC","Seychelles","Afrique"],["CV","Cap-Vert","Afrique"],["BF","Burkina Faso","Afrique"],["NE","Niger","Afrique"],
["TD","Tchad","Afrique"],["TG","Togo","Afrique"],["BJ","Bénin","Afrique"],["GN","Guinée","Afrique"],
["SL","Sierra Leone","Afrique"],["LR","Liberia","Afrique"],["MR","Mauritanie","Afrique"],["SD","Soudan","Afrique"],
["SS","Soudan du Sud","Afrique"],["ER","Érythrée","Afrique"],["DJ","Djibouti","Afrique"],["AO","Angola","Afrique"],
["MW","Malawi","Afrique"],["LS","Lesotho","Afrique"],["SZ","Eswatini","Afrique"],["GM","Gambie","Afrique"],
["GW","Guinée-Bissau","Afrique"],["GQ","Guinée équatoriale","Afrique"],["KM","Comores","Afrique"],["ST","Sao Tomé-et-Principe","Afrique"],
["US","États-Unis","Amérique du Nord"],["CA","Canada","Amérique du Nord"],["MX","Mexique","Amérique du Nord"],
["CU","Cuba","Amérique du Nord"],["JM","Jamaïque","Amérique du Nord"],["HT","Haïti","Amérique du Nord"],
["DO","République dominicaine","Amérique du Nord"],["BS","Bahamas","Amérique du Nord"],["BZ","Belize","Amérique du Nord"],
["GT","Guatemala","Amérique du Nord"],["HN","Honduras","Amérique du Nord"],["SV","Salvador","Amérique du Nord"],
["NI","Nicaragua","Amérique du Nord"],["CR","Costa Rica","Amérique du Nord"],["PA","Panama","Amérique du Nord"],
["TT","Trinité-et-Tobago","Amérique du Nord"],["BB","Barbade","Amérique du Nord"],["PR","Porto Rico","Amérique du Nord"],
["BR","Brésil","Amérique du Sud"],["AR","Argentine","Amérique du Sud"],["CL","Chili","Amérique du Sud"],
["PE","Pérou","Amérique du Sud"],["CO","Colombie","Amérique du Sud"],["VE","Venezuela","Amérique du Sud"],
["EC","Équateur","Amérique du Sud"],["BO","Bolivie","Amérique du Sud"],["PY","Paraguay","Amérique du Sud"],
["UY","Uruguay","Amérique du Sud"],["GY","Guyana","Amérique du Sud"],["SR","Suriname","Amérique du Sud"],
["GF","Guyane française","Amérique du Sud"],
["CN","Chine","Asie"],["JP","Japon","Asie"],["KR","Corée du Sud","Asie"],["KP","Corée du Nord","Asie"],
["IN","Inde","Asie"],["PK","Pakistan","Asie"],["BD","Bangladesh","Asie"],["LK","Sri Lanka","Asie"],
["NP","Népal","Asie"],["BT","Bhoutan","Asie"],["MM","Birmanie","Asie"],["TH","Thaïlande","Asie"],
["VN","Vietnam","Asie"],["LA","Laos","Asie"],["KH","Cambodge","Asie"],["MY","Malaisie","Asie"],
["SG","Singapour","Asie"],["ID","Indonésie","Asie"],["PH","Philippines","Asie"],["BN","Brunei","Asie"],
["TL","Timor oriental","Asie"],["MN","Mongolie","Asie"],["KZ","Kazakhstan","Asie"],["UZ","Ouzbékistan","Asie"],
["TM","Turkménistan","Asie"],["TJ","Tadjikistan","Asie"],["KG","Kirghizistan","Asie"],["AF","Afghanistan","Asie"],
["IR","Iran","Asie"],["IQ","Irak","Asie"],["SA","Arabie saoudite","Asie"],["AE","Émirats arabes unis","Asie"],
["QA","Qatar","Asie"],["KW","Koweït","Asie"],["BH","Bahreïn","Asie"],["OM","Oman","Asie"],["YE","Yémen","Asie"],
["JO","Jordanie","Asie"],["LB","Liban","Asie"],["SY","Syrie","Asie"],["IL","Israël","Asie"],["PS","Palestine","Asie"],
["TR","Turquie","Asie"],["GE","Géorgie","Asie"],["AM","Arménie","Asie"],["AZ","Azerbaïdjan","Asie"],
["TW","Taïwan","Asie"],["HK","Hong Kong","Asie"],["MO","Macao","Asie"],
["AU","Australie","Océanie"],["NZ","Nouvelle-Zélande","Océanie"],["FJ","Fidji","Océanie"],
["PG","Papouasie-Nouvelle-Guinée","Océanie"],["WS","Samoa","Océanie"],["TO","Tonga","Océanie"],
["VU","Vanuatu","Océanie"],["NC","Nouvelle-Calédonie","Océanie"],["PF","Polynésie française","Océanie"],
["SB","Îles Salomon","Océanie"],["KI","Kiribati","Océanie"],["FM","Micronésie","Océanie"],
["PW","Palaos","Océanie"],["MH","Îles Marshall","Océanie"],["NR","Nauru","Océanie"],["TV","Tuvalu","Océanie"]
];
const COUNTRY_MAP = Object.fromEntries(COUNTRIES.map(c=>[c[0],c]));

function flagEmoji(code){
  if(!code) return "🌍";
  return code.toUpperCase().replace(/./g, ch => String.fromCodePoint(127397 + ch.charCodeAt(0)));
}

/* ===================== Stockage : Supabase > db (aperçu Claude) > localStorage ===================== */
let dbApi = null, assetsApi = null;
let storageMode = "local"; // "supabase" | "db" | "local"
let trips = [];
const LOCAL_KEY = "carnet-voyage-trips";

function toast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(()=>t.classList.remove('show'), 2200);
}

function loadLocal(){
  try{
    const raw = localStorage.getItem(LOCAL_KEY);
    trips = raw ? JSON.parse(raw) : [];
  }catch(e){ trips = []; }
  render();
}
function saveLocal(){
  try{ localStorage.setItem(LOCAL_KEY, JSON.stringify(trips)); }
  catch(e){ toast("Stockage plein : essaie avec moins de photos."); }
}

function rowToTrip(row){
  return {
    id: row.id,
    userId: row.user_id,
    countryCode: row.country_code,
    country: row.country,
    city: row.city,
    dateStart: row.date_start,
    dateEnd: row.date_end,
    story: row.story,
    photos: row.photos || [],
    likes: row.likes || 0,
    pseudo: row.pseudo,
    findable: !!row.findable
  };
}

let lastTripsUser;
async function loadSupabaseTrips(){
  lastTripsUser = currentUser ? currentUser.id : null;
  if(!currentUser){ trips = []; render(); return; }
  const { data, error } = await sb.from('trips').select('*').order('date_start', { ascending:false });
  if(error){ toast("Impossible de charger les voyages."); return; }
  trips = (data || []).map(rowToTrip);
  render();
}

async function initStorage(){
  const statusEl = document.getElementById('syncStatus');

  if(sb){
    storageMode = "supabase";
    statusEl.textContent = "partagé en ligne";
    await loadSupabaseTrips();
    sb.channel('trips-changes')
      .on('postgres_changes', { event:'*', schema:'public', table:'trips' }, loadSupabaseTrips)
      .subscribe();
    return;
  }

  try{
    dbApi = await window.claude?.use?.("db");
  }catch(e){ dbApi = null; }

  if(dbApi){
    storageMode = "db";
    statusEl.textContent = "synchronisé";
    try{
      assetsApi = await window.claude?.use?.("assets");
    }catch(e){ assetsApi = null; }

    try{
      dbApi.collection("trips").onSnapshot((docs)=>{
        trips = (docs||[]).map(d => d.data ? {id:d.id, ...d.data} : d).sort(sortTrips);
        render();
      });
    }catch(e){
      try{
        const res = await dbApi.collection("trips").get();
        trips = (res||[]).map(d => d.data ? {id:d.id, ...d.data} : d).sort(sortTrips);
      }catch(e2){ trips = []; }
      render();
    }
  } else {
    storageMode = "local";
    statusEl.textContent = sb === null && SUPABASE_URL.startsWith('http') ? "" : "mode démo";
    loadLocal();
  }
}

function sortTrips(a,b){
  return (b.dateStart||"").localeCompare(a.dateStart||"");
}

async function persistTrip(trip){
  if(storageMode === "supabase"){
    const row = {
      user_id: currentUser?.id || null,
      pseudo: currentUser?.pseudo || 'Anonyme',
      country_code: trip.countryCode,
      country: trip.country,
      city: trip.city,
      date_start: trip.dateStart || null,
      date_end: trip.dateEnd || null,
      story: trip.story,
      photos: trip.photos,
      likes: trip.likes || 0,
      findable: !!trip.findable
    };
    if(trip.isExisting){
      const { error } = await sb.from('trips').update(row).eq('id', trip.id);
      if(error) toast("Impossible d'enregistrer.");
    } else {
      const { error } = await sb.from('trips').insert(row);
      if(error) toast("Impossible d'enregistrer.");
    }
    await loadSupabaseTrips();
  } else if(storageMode === "db" && dbApi){
    await dbApi.doc("trips/" + trip.id).set(trip);
  } else {
    const idx = trips.findIndex(t=>t.id===trip.id);
    if(idx>=0) trips[idx] = trip; else trips.push(trip);
    trips.sort(sortTrips);
    saveLocal();
    render();
  }
}

async function deleteTripById(id){
  const oldPhotos = ((trips.find(t => t.id === id) || {}).photos) || [];
  if(storageMode === "supabase"){
    const { error } = await sb.from('trips').delete().eq('id', id);
    if(error) toast("Impossible de supprimer.");
    await purgeRemovedPhotos(oldPhotos);
    await loadSupabaseTrips();
  } else if(storageMode === "db" && dbApi){
    await dbApi.doc("trips/" + id).delete();
  } else {
    trips = trips.filter(t=>t.id!==id);
    saveLocal();
    render();
  }
}

/* ===================== Photos ===================== */
function resizeImage(file, maxDim=1600, quality=0.85){
  return new Promise((resolve,reject)=>{
    const img = new Image();
    const reader = new FileReader();
    reader.onload = e => { img.src = e.target.result; };
    reader.onerror = reject;
    img.onload = () => {
      let {width,height} = img;
      if(width>height && width>maxDim){ height = height*maxDim/width; width = maxDim; }
      else if(height>=width && height>maxDim){ width = width*maxDim/height; height = maxDim; }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d').drawImage(img,0,0,width,height);
      canvas.toBlob(blob => resolve(blob), 'image/jpeg', quality);
    };
    img.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function blobToDataURL(blob){
  return new Promise((resolve,reject)=>{
    const r = new FileReader();
    r.onload = ()=>resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

let pendingPhotos = []; // {blob, previewUrl} before save

const UPLOAD_LABEL_DEFAULT = "Cliquer pour ajouter des photos (tu peux en choisir plusieurs d'un coup)";
function setUploadLabel(text){
  const box = document.getElementById('uploadBox');
  const node = Array.from(box.childNodes).find(n => n.nodeType === 3 && n.nodeValue.trim());
  if(node) node.nodeValue = ' ' + (text || UPLOAD_LABEL_DEFAULT) + ' ';
}
async function handleFiles(fileList){
  const files = Array.from(fileList || []).filter(f => f.type.startsWith('image/'));
  let skipped = 0;
  for(let i = 0; i < files.length; i++){
    setUploadLabel('Préparation des photos… ' + (i + 1) + '/' + files.length);
    try{
      const blob = await resizeImage(files[i]);
      pendingPhotos.push({blob, previewUrl: URL.createObjectURL(blob)});
      renderPreview();   // les miniatures apparaissent au fur et à mesure
    }catch(e){ skipped++; }
  }
  setUploadLabel(null);
  if(skipped) toast(skipped === 1 ? "Une photo n'a pas pu être lue." : skipped + " photos n'ont pas pu être lues.");
}

function renderPreview(){
  updatePhotoConsent();
  const box = document.getElementById('uploadPreview');
  box.innerHTML = '';
  pendingPhotos.forEach((p, i) => {
    const div = document.createElement('div');
    div.className = 'thumb';
    div.innerHTML = `<img src="${p.previewUrl}"><button type="button" class="rm" data-i="${i}">×</button>`;
    box.appendChild(div);
  });
  box.querySelectorAll('.rm').forEach(btn=>{
    btn.onclick = ()=>{
      const i = +btn.dataset.i;
      pendingPhotos.splice(i,1);
      renderPreview();
    };
  });
}

async function uploadToSupabase(blob){
  const path = `${Date.now()}-${Math.random().toString(36).slice(2,8)}.jpg`;
  const { error } = await sb.storage.from('trip-photos').upload(path, blob, { contentType:'image/jpeg' });
  if(error) throw error;
  const { data } = sb.storage.from('trip-photos').getPublicUrl(path);
  return data.publicUrl;
}

async function photosToStorable(){
  // Returns array to store on the trip: either {id} (assets) or {url} (Supabase/dataURL/lien)
  const out = [];
  const total = pendingPhotos.filter(p => !p.isUrl).length;
  let done = 0;
  const saveBtn = document.getElementById('saveTrip');
  for(const p of pendingPhotos){
    if(p.isUrl){
      out.push({url: p.previewUrl});
      continue;
    }
    if(storageMode === "supabase"){
      if(saveBtn) saveBtn.textContent = 'Envoi des photos ' + (++done) + '/' + total + '…';
      try{
        const url = await uploadToSupabase(p.blob);
        out.push({url});
        continue;
      }catch(e){ toast("Une photo n'a pas pu être envoyée."); continue; }
    }
    if(assetsApi){
      try{
        const res = await assetsApi.upload(p.blob);
        out.push({id: res.id});
        continue;
      }catch(e){ /* fall through to dataURL */ }
    }
    const dataUrl = await blobToDataURL(p.blob);
    out.push({url: dataUrl});
  }
  return out;
}
function photoUrl(p){
  if(p.url) return p.url;
  if(p.id) return "/_blob/" + p.id;
  return "";
}

/* ===================== Rendu ===================== */
function formatDateRange(start, end){
  if(!start) return "";
  const opts = {day:'numeric', month:'long', year:'numeric'};
  const s = new Date(start+"T00:00:00");
  const sStr = s.toLocaleDateString('fr-FR', opts);
  if(!end || end===start) return sStr;
  const e = new Date(end+"T00:00:00");
  if(s.getFullYear()===e.getFullYear() && s.getMonth()===e.getMonth()){
    return `${s.getDate()} – ${e.toLocaleDateString('fr-FR', opts)}`;
  }
  return `${sStr} – ${e.toLocaleDateString('fr-FR', opts)}`;
}
function yearOf(trip){
  return trip.dateStart ? trip.dateStart.slice(0,4) : "Sans date";
}

let allPhotosFlat = []; // for lightbox nav across whole page

function render(){
  const tl = document.getElementById('timeline');
  tl.innerHTML = '';
  allPhotosFlat = [];

  const countries = new Set(trips.map(t=>t.countryCode));
  document.getElementById('statCountries').textContent = countries.size;
  document.getElementById('statTrips').textContent = trips.length;
  document.getElementById('statPhotos').textContent = trips.reduce((n,t)=>n+(t.photos?t.photos.length:0),0);

  if(trips.length===0){
    tl.innerHTML = `<div class="empty-state">
      <p>Aucune étape pour l'instant. Le premier tampon sur le carnet, c'est pour bientôt.</p>
      <button class="btn btn-solid" id="emptyAdd">+ Ajouter un voyage</button>
    </div>`;
    document.getElementById('emptyAdd').onclick = openAddModal;
    return;
  }

  let lastYear = null;
  trips.forEach(trip=>{
    const y = yearOf(trip);
    if(y!==lastYear){
      const yEl = document.createElement('div');
      yEl.className = 'year-marker';
      yEl.textContent = y;
      tl.appendChild(yEl);
      lastYear = y;
    }
    tl.appendChild(renderTripCard(trip));
  });
}

function renderTripCard(trip){
  const country = COUNTRY_MAP[trip.countryCode];
  const countryName = country ? country[1] : (trip.country || "Quelque part");
  const el = document.createElement('article');
  el.className = 'trip';
  el.dataset.tripId = trip.id;
  const isOwned = storageMode === 'supabase' && currentUser && trip.userId === currentUser.id;
  el.innerHTML = `
    <div class="trip-top">
      <div class="trip-place">
        <span class="trip-select-box${isOwned ? ' owned' : ''}"><input type="checkbox" data-select-trip></span>
        <span class="flag">${flagEmoji(trip.countryCode)}</span>
        <h3>${countryName}</h3>
        ${trip.city ? `<span class="trip-city">— ${escapeHtml(trip.city)}</span>` : ''}
      </div>
      <div style="display:flex;align-items:center;gap:10px;">
        <span class="trip-dates">${formatDateRange(trip.dateStart, trip.dateEnd)}</span>
        <div class="trip-actions">
          <button class="btn-icon" title="J'aime" data-act="like">♡ <span class="like-count">${trip.likes||0}</span></button>
          <button class="btn-icon" title="Partager cette étape" data-act="share">↗</button>
          ${canEditTrip(trip) ? `<button class="btn-icon" title="Modifier" data-act="edit">✎</button><button class="btn-icon" title="Supprimer" data-act="del">🗑</button>` : ''}
        </div>
      </div>
    </div>
    <p class="trip-story">${escapeHtml(trip.story||'')}</p>
    ${trip.pseudo ? `<p style="font-size:12px;color:var(--ink-soft);margin:8px 0 0;">ajouté par ${escapeHtml(trip.pseudo)}</p>` : ''}
    <div class="photo-grid"></div>
  `;
  const grid = el.querySelector('.photo-grid');
  const mine = canEditTrip(trip) && ownsTrip(trip);   // boutons réservés à l'auteur connecté
  (trip.photos||[]).forEach((p, photoIndex)=>{
    const url = photoUrl(p);
    if(!url) return;
    const globalIndex = allPhotosFlat.length;
    allPhotosFlat.push(url);
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<img src="${url}" loading="lazy" alt="" draggable="false">`;
    b.onclick = ()=>openLightbox(globalIndex);
    if(!mine){ grid.appendChild(b); return; }
    const item = document.createElement('div');
    item.className = 'photo-item';
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'photo-del'; del.textContent = '×';
    del.title = 'Supprimer cette photo'; del.setAttribute('aria-label', 'Supprimer cette photo');
    del.onclick = ()=>deleteTripPhoto(trip, photoIndex);
    const repl = document.createElement('button');
    repl.type = 'button'; repl.className = 'photo-repl'; repl.textContent = '↻ Remplacer';
    repl.title = 'Remplacer cette photo'; repl.setAttribute('aria-label', 'Remplacer cette photo');
    repl.onclick = ()=>replaceTripPhoto(trip, photoIndex);
    item.append(b, del, repl);
    grid.appendChild(item);
  });

  const likeBtn = el.querySelector('[data-act="like"]');
  const likedKey = 'liked-' + trip.id;
  if(localStorage.getItem(likedKey)){
    likeBtn.classList.add('liked');
    likeBtn.innerHTML = `♥ <span class="like-count">${trip.likes||0}</span>`;
  }
  likeBtn.onclick = ()=>{
    const alreadyLiked = !!localStorage.getItem(likedKey);
    const updated = {...trip, likes: Math.max(0,(trip.likes||0) + (alreadyLiked ? -1 : 1)), isExisting: storageMode==='supabase'};
    if(alreadyLiked) localStorage.removeItem(likedKey); else localStorage.setItem(likedKey, '1');
    persistTrip(updated);
  };
  el.querySelector('[data-act="share"]').onclick = async ()=>{
    if(!requireAuth()) return;
    const shareText = `Notre étape ${countryName}${trip.city ? ' — ' + trip.city : ''} sur Escales en couleurs`;
    if(storageMode !== 'supabase' || !trip.userId || trip.userId === currentUser.id){
      shareContent(shareText);
      return;
    }
    try{
      const { data: existing } = await sb.from('share_requests')
        .select('*').eq('trip_id', trip.id).eq('requester_id', currentUser.id)
        .order('created_at', { ascending:false }).limit(1);
      const req = existing && existing[0];
      if(req && req.status === 'approved'){ shareContent(shareText); return; }
      if(req && req.status === 'pending'){ toast("Ta demande est en attente de réponse du propriétaire."); return; }
      if(req && req.status === 'denied'){ toast("Le propriétaire a refusé le partage de cette étape."); return; }
      await sb.from('share_requests').insert({
        trip_id: trip.id, requester_id: currentUser.id, requester_pseudo: currentUser.pseudo, owner_id: trip.userId
      });
      toast("Demande envoyée — en attente d'accord du propriétaire.");
    }catch(e){
      toast("Impossible d'envoyer la demande.");
    }
  };
  el.querySelector('[data-act="edit"]')?.addEventListener('click', ()=>{ if(requireAuth()) openEditModal(trip); });
  el.querySelector('[data-act="del"]')?.addEventListener('click', ()=>{
    if(!requireAuth()) return;
    if(confirm(`Supprimer l'étape « ${countryName} » ?`)){
      deleteTripById(trip.id);
      toast("Étape supprimée");
    }
  });
  const selectBox = el.querySelector('[data-select-trip]');
  if(selectBox){
    selectBox.checked = selectedTripIds.has(trip.id);
    el.classList.toggle('selected', selectBox.checked);
    selectBox.onclick = (e)=>{
      e.stopPropagation();
      if(selectBox.checked) selectedTripIds.add(trip.id); else selectedTripIds.delete(trip.id);
      el.classList.toggle('selected', selectBox.checked);
      updateSelectBar();
    };
  }

  return el;
}

function canEditTrip(trip){
  if(storageMode !== 'supabase') return true; // mode démo/aperçu : pas de restriction
  return !!(currentUser && trip.userId && currentUser.id === trip.userId);
}

function escapeHtml(str){
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

/* ===================== Modal formulaire ===================== */
const overlay = document.getElementById('overlay');
const form = document.getElementById('tripForm');
let editingId = null;

function populateCountrySelect(){
  // Le <select> caché sert de mémoire : une option par pays, sans regroupement
  const sel = document.getElementById('countrySelect');
  sel.innerHTML = '';
  COUNTRIES.forEach(c=>{
    const opt = document.createElement('option');
    opt.value = c[0];
    opt.textContent = c[1];
    sel.appendChild(opt);
  });
  document.getElementById('countrySearch').addEventListener('input', renderCountryPicker);
  document.getElementById('countrySearch').addEventListener('focus', ()=>{
    document.getElementById('countryPicker').classList.add('open');
  });
  document.addEventListener('click', (e)=>{
    const picker = document.getElementById('countryPicker');
    if(picker && !e.composedPath().includes(picker)){
      picker.classList.remove('open');
    }
  });
  document.getElementById('countrySearch').addEventListener('keydown', (e)=>{
    if(e.key === 'Enter'){
      e.preventDefault(); // évite d'envoyer le formulaire par erreur
      const q = normalizeText(e.target.value.trim());
      const first = COUNTRIES.find(c => !q || normalizeText(c[1]).includes(q));
      if(first && q) toggleCountry(first[0]);
    }
  });
  renderCountryPicker();
}

function normalizeText(s){
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}

function toggleCountry(code){
  const sel = document.getElementById('countrySelect');
  const opt = Array.from(sel.options).find(o=>o.value === code);
  if(!opt) return;
  if(editingId){
    // En modification, une étape = un seul pays
    Array.from(sel.options).forEach(o=>{ o.selected = (o.value === code); });
  } else {
    opt.selected = !opt.selected;
  }
  renderCountryPicker();
}

function renderCountryPicker(){
  const sel = document.getElementById('countrySelect');
  const selected = new Set(Array.from(sel.selectedOptions).map(o=>o.value));
  const q = normalizeText(document.getElementById('countrySearch').value.trim());

  // Pastilles des pays choisis
  const chips = document.getElementById('countryChips');
  chips.innerHTML = '';
  selected.forEach(code=>{
    const c = COUNTRY_MAP[code];
    if(!c) return;
    const chip = document.createElement('span');
    chip.className = 'country-chip';
    chip.appendChild(document.createTextNode(`${flagEmoji(code)} ${c[1]}`));
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '×';
    x.setAttribute('aria-label', 'Retirer ' + c[1]);
    x.onclick = ()=>toggleCountry(code);
    chip.appendChild(x);
    chips.appendChild(chip);
  });

  // Liste défilante (filtrée si une recherche est en cours)
  const list = document.getElementById('countryList');
  const previousScroll = list.scrollTop;
  list.innerHTML = '';
  let lastContinent = null;
  let shown = 0;
  COUNTRIES.forEach(c=>{
    if(q && !normalizeText(c[1]).includes(q)) return;
    if(!q && c[2] !== lastContinent){
      const h = document.createElement('div');
      h.className = 'country-cont';
      h.textContent = c[2];
      list.appendChild(h);
      lastContinent = c[2];
    }
    const isSelected = selected.has(c[0]);
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'country-item' + (isSelected ? ' selected' : '');
    item.innerHTML = `<span>${flagEmoji(c[0])}</span><span>${escapeHtml(c[1])}</span>${isSelected ? '<span class="check">✓</span>' : ''}`;
    item.onclick = ()=>toggleCountry(c[0]);
    list.appendChild(item);
    shown++;
  });
  if(!shown){
    list.innerHTML = '<div class="country-empty">Aucun pays trouvé</div>';
  }
  list.scrollTop = previousScroll;
}

function openAddModal(){
  editingId = null;
  document.getElementById('modalTitle').textContent = "Ajouter une étape";
  document.getElementById('saveTrip').textContent = "Enregistrer l'étape";
  form.reset();
  document.getElementById('countrySearch').value = '';
  document.getElementById('countryPicker').classList.remove('open');
  renderCountryPicker();
  document.getElementById('countryList').scrollTop = 0;
  pendingPhotos = [];
  renderPreview();
  overlay.classList.add('open');
}
function openEditModal(trip){
  editingId = trip.id;
  document.getElementById('modalTitle').textContent = "Modifier l'étape";
  document.getElementById('saveTrip').textContent = "Mettre à jour";
  Array.from(document.getElementById('countrySelect').options).forEach(o=>{
    o.selected = (o.value === trip.countryCode);
  });
  document.getElementById('countrySearch').value = '';
  document.getElementById('countryPicker').classList.remove('open');
  renderCountryPicker();
  document.getElementById('countryList').scrollTop = 0;
  document.getElementById('cityInput').value = trip.city || '';
  document.getElementById('dateStart').value = trip.dateStart || '';
  document.getElementById('dateEnd').value = trip.dateEnd || '';
  document.getElementById('storyInput').value = trip.story || '';
  document.getElementById('tripFindable').checked = !!trip.findable;
  pendingPhotos = [];
  renderPreview();
  overlay._existingPhotos = trip.photos || [];
  overlay.classList.add('open');
}
function closeModal(){
  overlay.classList.remove('open');
  overlay._existingPhotos = null;
  pendingPhotos.forEach(p=>URL.revokeObjectURL(p.previewUrl));
  pendingPhotos = [];
}

document.getElementById('openAdd').onclick = ()=>{ if(requireAuth()) openAddModal(); };

/* ===================== Sélection multiple pour partage groupé ===================== */
let selectedTripIds = new Set();
let selectModeOn = false;

document.getElementById('selectModeBtn').onclick = ()=>{
  selectModeOn = !selectModeOn;
  document.getElementById('timeline').classList.toggle('select-mode', selectModeOn);
  document.getElementById('selectModeBtn').textContent = selectModeOn ? "✕ Annuler la sélection" : "☑ Sélectionner";
  if(!selectModeOn){
    selectedTripIds.clear();
    document.querySelectorAll('.trip.selected').forEach(t=>t.classList.remove('selected'));
    document.querySelectorAll('[data-select-trip]').forEach(cb=>cb.checked=false);
    updateSelectBar();
  }
};

function updateSelectBar(){
  const bar = document.getElementById('selectBar');
  const n = selectedTripIds.size;
  document.getElementById('selectCount').textContent = `${n} sélectionné(s)`;
  bar.classList.toggle('open', n > 0);
}

document.getElementById('shareSelectionBtn').onclick = ()=>{
  if(!requireAuth()) return;
  const chosen = trips.filter(t => selectedTripIds.has(t.id));
  if(!chosen.length) return;
  const list = chosen.map(t => `${flagEmoji(t.countryCode)} ${t.country}${t.city ? ' — ' + t.city : ''}`).join(', ');
  shareContent(`Nos étapes : ${list} — sur Escales en couleurs`);
};

/* ===================== Partage ===================== */
function shareContent(text){
  const url = window.location.href;
  if(navigator.share){
    navigator.share({title: text, url}).catch(()=>{});
    return;
  }
  pendingShareText = text;
  document.getElementById('shareMenu').classList.add('open');
}
let pendingShareText = "Escales en couleurs — notre carnet de voyage";

document.getElementById('shareSiteBtn').onclick = (e)=>{
  e.stopPropagation();
  if(!requireAuth()) return;
  shareContent("Escales en couleurs — notre carnet de voyage");
};
document.getElementById('shareMenu').addEventListener('click', (e)=>{
  const btn = e.target.closest('button[data-net]');
  if(!btn) return;
  const url = window.location.href;
  const text = pendingShareText;
  const net = btn.dataset.net;
  if(net==='whatsapp') window.open(`https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`, '_blank');
  if(net==='facebook') window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank');
  if(net==='x') window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, '_blank');
  if(net==='instagram' || net==='tiktok'){
    navigator.clipboard?.writeText(`${text} ${url}`).then(()=>{
      toast("Lien copié — colle-le dans " + (net==='instagram' ? "ta story ou bio Instagram" : "ta bio ou légende TikTok"));
    }).catch(()=>toast("Impossible de copier le lien"));
  }
  if(net==='copy'){
    navigator.clipboard?.writeText(url).then(()=>toast("Lien copié")).catch(()=>toast("Impossible de copier le lien"));
  }
  document.getElementById('shareMenu').classList.remove('open');
});
document.addEventListener('click', (e)=>{
  const menu = document.getElementById('shareMenu');
  if(menu.classList.contains('open') && !menu.contains(e.target) && e.target.id!=='shareSiteBtn'){
    menu.classList.remove('open');
  }
});
document.getElementById('cancelModal').onclick = closeModal;
overlay.addEventListener('click', e=>{ if(e.target===overlay) closeModal(); });

document.getElementById('fileInput').onchange = (e)=>{
  const files = Array.from(e.target.files || []);   // copie : vider le champ ci-dessous viderait aussi la liste d'origine
  e.target.value = '';
  handleFiles(files);
};
document.getElementById('addPhotoUrl').onclick = ()=>{
  const input = document.getElementById('photoUrlInput');
  const url = input.value.trim();
  if(!url) return;
  try{ new URL(url); }catch(e){ toast("Ce lien ne semble pas valide"); return; }
  pendingPhotos.push({isUrl:true, previewUrl:url});
  input.value = '';
  renderPreview();
};

form.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const saveBtn = document.getElementById('saveTrip');
  const countryCodes = Array.from(document.getElementById('countrySelect').selectedOptions).map(o=>o.value);
  if(!countryCodes.length){ toast("Choisis au moins un pays"); return; }
  if(pendingPhotos.length && !document.getElementById('photoConsentCheck').checked){
    const pc = document.getElementById('photoConsent');
    pc.classList.add('attention');
    pc.scrollIntoView({ behavior:'smooth', block:'center' });
    toast("Coche la case de confirmation pour publier tes photos.");
    return;
  }
  saveBtn.disabled = true;
  saveBtn.textContent = "Enregistrement…";
  try{
    const newPhotos = await photosToStorable();
    const existing = overlay._existingPhotos || [];
    const city = document.getElementById('cityInput').value.trim();
    const dateStart = document.getElementById('dateStart').value;
    const dateEnd = document.getElementById('dateEnd').value;
    const story = document.getElementById('storyInput').value.trim();
    const photos = existing.concat(newPhotos);
    const findable = document.getElementById('tripFindable').checked;

    if(editingId){
      // En modification, on ne touche qu'à cette étape (un seul pays)
      const countryCode = countryCodes[0];
      const old = trips.find(t => t.id === editingId);
      const trip = {
        id: editingId, isExisting: true, countryCode,
        country: (COUNTRY_MAP[countryCode]||[])[1] || '',
        city, dateStart, dateEnd, story, photos, findable,
        likes: old ? old.likes : 0, createdAt: Date.now()
      };
      await persistTrip(trip);
      { const keep = new Set(photos.map(p => photoUrl(p))); await purgeRemovedPhotos(((old && old.photos) || []).filter(p => !keep.has(photoUrl(p)))); }
      toast("Étape mise à jour");
    } else {
      // Nouvelle étape : une carte par pays sélectionné, mêmes dates/récit/photos
      for(const countryCode of countryCodes){
        const trip = {
          id: Date.now().toString(36) + Math.random().toString(36).slice(2,7),
          isExisting: false, countryCode,
          country: (COUNTRY_MAP[countryCode]||[])[1] || '',
          city, dateStart, dateEnd, story, photos, findable, createdAt: Date.now()
        };
        await persistTrip(trip);
      }
      toast(countryCodes.length > 1 ? `${countryCodes.length} étapes ajoutées` : "Étape ajoutée");
    }
    closeModal();
  }catch(err){
    toast("Un souci est survenu, réessaie.");
  }finally{
    saveBtn.disabled = false;
    saveBtn.textContent = editingId ? "Mettre à jour" : "Enregistrer l'étape";
  }
});

document.addEventListener('contextmenu', (e)=>{
  if(e.target.tagName === 'IMG' && (e.target.closest('.photo-grid') || e.target.closest('.lightbox'))){
    e.preventDefault();
  }
});

/* ===================== Lightbox ===================== */
const lightbox = document.getElementById('lightbox');
let lbIndex = 0;
function openLightbox(i){
  lbIndex = i;
  const img = document.getElementById('lbImg');
  img.src = allPhotosFlat[i];
  img.setAttribute('draggable', 'false');
  lightbox.classList.add('open');
}
function closeLightbox(){ lightbox.classList.remove('open'); }
document.getElementById('lbClose').onclick = closeLightbox;
lightbox.addEventListener('click', e=>{ if(e.target===lightbox) closeLightbox(); });
document.getElementById('lbPrev').onclick = ()=>{
  lbIndex = (lbIndex - 1 + allPhotosFlat.length) % allPhotosFlat.length;
  document.getElementById('lbImg').src = allPhotosFlat[lbIndex];
};
document.getElementById('lbNext').onclick = ()=>{
  lbIndex = (lbIndex + 1) % allPhotosFlat.length;
  document.getElementById('lbImg').src = allPhotosFlat[lbIndex];
};
document.addEventListener('keydown', e=>{
  if(lightbox.classList.contains('open')){
    if(e.key==='Escape') closeLightbox();
    if(e.key==='ArrowLeft') document.getElementById('lbPrev').click();
    if(e.key==='ArrowRight') document.getElementById('lbNext').click();
  }
  if(overlay.classList.contains('open') && e.key==='Escape') closeModal();
});

/* ===================== Titre éditable (persisté localement) ===================== */
['siteTitle','siteHeadline','siteLede'].forEach(id=>{
  const el = document.getElementById(id);
  const key = 'carnet-voyage-' + id;
  const saved = localStorage.getItem(key);
  if(saved) el.textContent = saved;
  el.addEventListener('blur', ()=>localStorage.setItem(key, el.textContent));
});

/* ===================== Init ===================== */

/* ===================== Outils communs ===================== */
const byId = (id) => document.getElementById(id);
function escapeAttr(s){
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function openOv(id){ byId(id).classList.add('open'); }
function closeOv(id){ byId(id).classList.remove('open'); }
function friendlyDbError(err){
  const m = (err && err.message) || '';
  if(/schema cache|does not exist|relation|function/i.test(m)) return "Cette fonction n'est pas encore activée : lance d'abord le script SQL dans Supabase.";
  if(/row-level security|permission|policy/i.test(m)) return "Action refusée (droits insuffisants).";
  return m || "Une erreur est survenue.";
}
async function dbRun(builder, okMsg){
  const { error } = await builder;
  if(error){ toast(friendlyDbError(error)); return false; }
  if(okMsg) toast(okMsg);
  return true;
}

/* ===================== Accueil, partage du carnet, adresse de production ===================== */
// Adresse officielle du site : utilisée dans les e-mails d'authentification et dans les liens de partage.
// Adresse du site : celle où l'application est réellement hébergée (escalesencouleurs.com ou l'un de ses sous-domaines).
// Partout ailleurs (aperçu, test local), on retombe sur l'adresse de production.
const SITE_URL = /(^|\.)escalesencouleurs\.com$/.test(location.hostname) ? location.origin : "https://voyages.escalesencouleurs.com";

// Adresse /voyage/<identifiant> : carnet partagé, ouvert à tous en lecture seule
const SHARE_MATCH = location.pathname.match(/^\/voyage\/([A-Za-z0-9_-]{8,64})\/?$/);
const SHARE_TOKEN = SHARE_MATCH ? SHARE_MATCH[1] : null;
const FOLLOW_MATCH = location.pathname.match(/^\/voyageur\/([^\/]+)\/?$/);
let FOLLOW_PSEUDO = null;
try{ FOLLOW_PSEUDO = FOLLOW_MATCH ? decodeURIComponent(FOLLOW_MATCH[1]).trim() : null; }catch(e){ FOLLOW_PSEUDO = null; }
const PUBLIC_VIEW = !!(SHARE_TOKEN || FOLLOW_MATCH);
if(PUBLIC_VIEW) document.documentElement.classList.add('shared-mode');
// sécurité : si l'état de connexion tarde, on n'efface pas l'écran indéfiniment
setTimeout(() => document.body.classList.remove('auth-pending'), 3500);

/* ----- Page d'accueil : visible uniquement pour un visiteur non connecté ----- */
let wasLanding = null;
function updateLanding(){
  const showLanding = !!sb && !currentUser && !PUBLIC_VIEW;
  // la connexion fait passer de l'accueil à l'espace membre : on revient en haut de page
  if(wasLanding === true && !showLanding) window.scrollTo({ top: 0, behavior: 'smooth' });
  wasLanding = showLanding;
  document.getElementById('landing').style.display = showLanding ? 'flex' : 'none';
  document.getElementById('features').style.display = showLanding ? 'block' : 'none';
  document.getElementById('follow').style.display = showLanding ? 'block' : 'none';
  const hero = document.querySelector('.hero');
  if(hero) hero.style.display = showLanding ? 'none' : '';
  document.body.classList.remove('auth-pending');
}
document.getElementById('ctaCreate').addEventListener('click', () => {
  if(!sb){ toast("Les comptes seront disponibles une fois le site connecté à Supabase."); return; }
  authMode = 'signup';
  openAuthModal();
});
document.getElementById('ctaLogin').addEventListener('click', () => {
  authMode = 'login';
  openAuthModal();
});

/* ----- Suivre un voyageur par son pseudo (sans compte) ----- */
document.getElementById('followForm').addEventListener('submit', async e => {
  e.preventDefault();
  const input = byId('followInput'), msg = byId('followMsg'), btn = byId('followBtn');
  const pseudo = input.value.trim().replace(/\s+/g, ' ');
  const say = (t, err) => { msg.textContent = t; msg.classList.toggle('err', !!err); };
  say('');
  if(pseudo.length < 2){ say('Entrez le pseudo de la personne que vous suivez.', true); input.focus(); return; }
  if(!sb){ say('La recherche sera disponible une fois le site connecté.', true); return; }
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Recherche…';
  try{
    const { data, error } = await sb.rpc('find_traveler', { p_pseudo: pseudo });
    if(error) throw error;
    if(!data){ say("Ce pseudo n'existe pas ou le carnet est privé.", true); return; }
    window.location.href = '/voyageur/' + encodeURIComponent(data.pseudo || pseudo);
  }catch(err){
    say('Recherche impossible pour le moment. Réessayez dans un instant.', true);
  }finally{
    btn.disabled = false;
    btn.textContent = label;
  }
});

/* ----- Espace connecté : « Partager mon carnet de voyage » ----- */
let myShare = null;
function newShareToken(){
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function shareNotebookUrl(token){ return SITE_URL + '/voyage/' + token; }

async function renderShareNotebook(){
  const body = byId('shareNbBody');
  body.innerHTML = '<p class="adm-note">Chargement…</p>';
  try{
    const { data, error } = await sb.from('shares').select('*').eq('user_id', currentUser.id);
    if(error) throw error;
    myShare = (data && data[0]) || null;
  }catch(err){
    body.innerHTML = '<p class="form-error">' + escapeHtml(friendlyDbError(err)) + '</p>';
    return;
  }
  const n = trips.filter(t => t.userId === currentUser.id).length;
  const countTxt = n
    ? n + ' étape' + (n > 1 ? 's' : '') + ' dans ton carnet.'
    : "Ton carnet est vide pour l'instant : ajoute des étapes pour qu'il y ait quelque chose à montrer.";
  if(!myShare || !myShare.enabled){
    body.innerHTML =
      '<p class="det-text">Génère un lien public unique : toute personne qui le reçoit (proches, amis, compagnons de route) pourra consulter ton itinéraire en lecture seule, sans compte et sans rien pouvoir modifier.</p>' +
      '<p class="adm-note">' + escapeHtml(countTxt) + '</p>' +
      '<div class="modal-actions" style="justify-content:flex-start;"><button type="button" class="btn btn-solid" data-sn="create">🔗 Générer mon lien de partage</button></div>';
    return;
  }
  const url = shareNotebookUrl(myShare.token);
  const msg = 'Voici mon carnet de voyage : ' + url;
  body.innerHTML =
    '<p class="det-text">Toute personne qui a ce lien peut consulter ton carnet en <b>lecture seule</b>, sans compte. Elle ne peut rien modifier.</p>' +
    '<p class="adm-note">' + escapeHtml(countTxt) + '</p>' +
    '<div class="sn-row"><input type="text" id="shareNbUrl" class="adm-input" readonly value="' + escapeAttr(url) + '" aria-label="Lien de partage">' +
      '<button type="button" class="btn btn-solid" id="shareNbCopy" data-sn="copy">Copier le lien</button></div>' +
    '<div id="shareNbBar" class="share-bar"></div>' +
    '<div class="sn-actions">' +
      '<button type="button" class="btn btn-ghost btn-small" data-sn="regen">Nouveau lien</button>' +
      '<button type="button" class="btn btn-ghost btn-small" data-sn="disable">Désactiver le partage</button>' +
    '</div>' +
    '<p class="adm-note"><b>Nouveau lien</b> : crée une nouvelle adresse, et l\u2019ancienne ne fonctionne plus (utile si le lien a trop circulé).</p>' +
    '<p class="adm-note"><b>Désactiver le partage</b> : plus personne ne peut voir ton carnet avec ce lien, jusqu\u2019à ce que tu en génères un autre.</p>';
  renderShareBar(byId('shareNbBar'), url, 'Mon carnet de voyage');
}

document.getElementById('openShareNotebook').addEventListener('click', () => {
  if(!sb){ toast("Le partage sera disponible une fois le site connecté à Supabase."); return; }
  if(!requireAuth()) return;
  openOv('shareNotebookOverlay');
  renderShareNotebook();
});
document.getElementById('shareNbClose').addEventListener('click', () => closeOv('shareNotebookOverlay'));
document.getElementById('shareNotebookOverlay').addEventListener('click', e => {
  if(e.target.id === 'shareNotebookOverlay') closeOv('shareNotebookOverlay');
});
document.getElementById('shareNbBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-sn]');
  if(!b || !currentUser) return;
  const act = b.dataset.sn;
  if(act === 'copy'){
    const input = byId('shareNbUrl');
    let ok = false;
    try{ await navigator.clipboard.writeText(input.value); ok = true; }
    catch(err){ input.focus(); input.select(); try{ ok = document.execCommand('copy'); }catch(e2){} }
    toast(ok ? 'Lien copié !' : 'Copie impossible : sélectionne le lien et copie-le à la main.');
    if(ok){ b.textContent = 'Copié ✔'; setTimeout(() => { b.textContent = 'Copier le lien'; }, 2000); }
    return;
  }
  if(act === 'create' || act === 'regen'){
    if(act === 'regen' && !confirm("Créer un nouveau lien ? L'ancien lien ne fonctionnera plus.")) return;
    const token = (act === 'create' && myShare && myShare.token) ? myShare.token : newShareToken();
    const ok = await dbRun(sb.from('shares').upsert({ user_id: currentUser.id, token, enabled: true }, { onConflict: 'user_id' }),
      act === 'regen' ? 'Nouveau lien créé' : 'Lien de partage créé');
    if(ok) await renderShareNotebook();
    return;
  }
  if(act === 'disable'){
    if(!confirm('Désactiver le partage ? Le lien ne fonctionnera plus pour personne.')) return;
    const ok = await dbRun(sb.from('shares').update({ enabled: false }).eq('user_id', currentUser.id), 'Partage désactivé');
    if(ok) await renderShareNotebook();
  }
});

/* ----- Page publique /voyage/<identifiant> : lecture seule, sans compte ----- */
function sharedCardHTML(t){
  const c = COUNTRY_MAP[t.countryCode];
  const name = c ? c[1] : (t.country || 'Quelque part');
  const urls = (t.photos || []).map(p => photoUrl(p)).filter(Boolean);
  const start = allPhotosFlat.length;
  urls.forEach(u => allPhotosFlat.push(u));
  const grid = urls.length
    ? '<div class="photo-grid">' + urls.map((u, i) => '<button type="button" data-ph="' + (start + i) + '"><img src="' + escapeAttr(u) + '" loading="lazy" alt="" draggable="false"></button>').join('') + '</div>'
    : '';
  return '<article class="trip"><div class="trip-top"><div class="trip-place"><span class="flag">' + flagEmoji(t.countryCode) + '</span><h3>' +
    escapeHtml(name) + '</h3>' + (t.city ? '<span class="trip-city">— ' + escapeHtml(t.city) + '</span>' : '') +
    '</div><span class="trip-dates">' + escapeHtml(formatDateRange(t.dateStart, t.dateEnd)) + '</span></div>' +
    (t.story ? '<p class="trip-story">' + escapeHtml(t.story) + '</p>' : '') + grid + '</article>';
}
let sharedLastJson = null;
function sharedSay(title, sub){ byId('svTitle').textContent = title; byId('svSub').textContent = sub || ''; }
async function reloadSharedView(first){
  if(!sb) return;
  try{
    const res = SHARE_TOKEN
      ? await sb.rpc('get_shared_notebook', { p_token: SHARE_TOKEN })
      : await sb.rpc('find_traveler', { p_pseudo: FOLLOW_PSEUDO || '' });
    if(res.error) throw res.error;
    const data = res.data;
    const json = JSON.stringify(data);
    if(!first && json === sharedLastJson) return;                           // rien de nouveau
    if(!first && byId('lightbox').classList.contains('open')) return;       // ne pas fermer une photo en cours de lecture
    sharedLastJson = json;
    if(!data){
      byId('svList').innerHTML = '';
      byId('svNote').textContent = '';
      byId('svShare').innerHTML = '';
      if(SHARE_TOKEN) sharedSay('Ce lien n\u2019est plus valide', 'Le carnet n\u2019est plus partagé, ou le lien est incorrect. Demande un nouveau lien à son auteur.');
      else sharedSay("Ce pseudo n'existe pas ou le carnet est privé.", "Vérifie l'orthographe du pseudo, ou demande à ton proche d'autoriser la recherche par pseudo.");
      return;
    }
    const list = (data.trips || []).map(rowToTrip);
    const pseudo = data.pseudo || 'un voyageur';
    document.title = 'Carnet de voyage de ' + pseudo + ' — Escales en couleurs';
    const countries = new Set(list.map(t => t.countryCode));
    sharedSay('Carnet de voyage de ' + pseudo,
      list.length ? list.length + ' étape' + (list.length > 1 ? 's' : '') + ' · ' + countries.size + ' pays' : "Ce carnet ne contient pas encore d'étape.");
    byId('svNote').textContent = SHARE_TOKEN ? '' :
      'Seules les étapes que ' + pseudo + ' a choisi de rendre publiques sont affichées. La page se met à jour automatiquement.';
    sharedCurrentTrips = list;
    renderSharedFilter();
    renderSharedList();
    if(first || !byId('svShare').firstChild) renderShareBar(byId('svShare'), SITE_URL + location.pathname, 'Carnet de voyage de ' + pseudo);
  }catch(err){
    if(first) sharedSay('Impossible de charger ce carnet', 'Réessaie dans un instant.');
  }
}
/* ----- Carnet partagé : le visiteur choisit un ou plusieurs pays ----- */
let sharedCurrentTrips = [];
let svSelected = new Set();
let svCodes = [];
function renderSharedFilter(){
  svCodes = Array.from(new Set(sharedCurrentTrips.map(t => t.countryCode))).filter(c => COUNTRY_MAP[c]);
  svCodes.sort((a, b) => COUNTRY_MAP[a][1].localeCompare(COUNTRY_MAP[b][1], 'fr'));
  document.getElementById('svFilter').style.display = svCodes.length ? 'block' : 'none';
  Array.from(svSelected).forEach(c => { if(!svCodes.includes(c)) svSelected.delete(c); });
  renderSvCountryOptions();
  renderSvChips();
}
function renderSvCountryOptions(){
  const q = normalizeText(document.getElementById('svCountrySearch').value.trim());
  const box = document.getElementById('svCountryList');
  box.innerHTML = '';
  const shown = svCodes.filter(c => !q || normalizeText(COUNTRY_MAP[c][1]).includes(q));
  if(!shown.length){ box.innerHTML = '<div class="country-empty">Aucun pays trouvé</div>'; return; }
  shown.forEach(code => {
    const on = svSelected.has(code);
    const item = document.createElement('div');
    item.className = 'country-item' + (on ? ' selected' : '');
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', on ? 'true' : 'false');
    item.innerHTML = flagEmoji(code) + ' ' + escapeHtml(COUNTRY_MAP[code][1]) + (on ? '<span class="check">✓</span>' : '');
    item.addEventListener('mousedown', e => e.preventDefault());
    item.addEventListener('click', () => {
      if(svSelected.has(code)) svSelected.delete(code); else svSelected.add(code);
      renderSharedFilter();
      renderSharedList();
    });
    box.appendChild(item);
  });
}
function renderSvChips(){
  const chips = document.getElementById('svChips');
  chips.innerHTML = '';
  svSelected.forEach(code => {
    const chip = document.createElement('span');
    chip.className = 'country-chip';
    chip.appendChild(document.createTextNode(flagEmoji(code) + ' ' + COUNTRY_MAP[code][1]));
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '×';
    x.setAttribute('aria-label', 'Retirer ' + COUNTRY_MAP[code][1]);
    x.onclick = () => { svSelected.delete(code); renderSharedFilter(); renderSharedList(); };
    chip.appendChild(x);
    chips.appendChild(chip);
  });
}
function renderSharedList(){
  allPhotosFlat = [];
  const svList = document.getElementById('svList');
  if(!svSelected.size){
    svList.innerHTML = '<p class="country-empty">Choisis un ou plusieurs pays dans la liste ci-dessus pour découvrir leurs étapes, leurs descriptions et leurs photos.</p>';
    return;
  }
  let html = '', lastYear = null;
  sharedCurrentTrips.filter(t => svSelected.has(t.countryCode)).forEach(t => {
    const y = yearOf(t);
    if(y !== lastYear){ html += '<div class="year-marker">' + escapeHtml(y) + '</div>'; lastYear = y; }
    html += sharedCardHTML(t);
  });
  svList.innerHTML = html || '<p class="country-empty">Aucune étape pour les pays choisis.</p>';
}
document.getElementById('svCountrySearch').addEventListener('focus', () => document.getElementById('svPicker').classList.add('open'));
document.getElementById('svCountrySearch').addEventListener('click', () => document.getElementById('svPicker').classList.add('open'));
document.getElementById('svCountrySearch').addEventListener('input', () => renderSvCountryOptions());
document.addEventListener('click', e => { if(!e.target.isConnected) return; if(!document.getElementById('svPicker').contains(e.target)) document.getElementById('svPicker').classList.remove('open'); });

async function initSharedView(){
  document.title = 'Carnet de voyage partagé — Escales en couleurs';
  const robots = document.createElement('meta');
  robots.name = 'robots'; robots.content = 'noindex, nofollow';
  document.head.appendChild(robots);
  document.getElementById('siteTitle').setAttribute('contenteditable', 'false');
  byId('svCta').addEventListener('click', () => { window.location.href = '/'; });
  byId('svHome').addEventListener('click', () => { window.location.href = '/'; });
  byId('svList').addEventListener('click', e => {
    const b = e.target.closest('[data-ph]');
    if(b) openLightbox(Number(b.dataset.ph));
  });
  if(!sb){ sharedSay('Carnet indisponible', "Le site n'est pas connecté à sa base de données."); return; }
  await reloadSharedView(true);
  setInterval(() => { if(!document.hidden) reloadSharedView(false); }, 60000);   // « en direct »
}

/* ----- Guide & Aide (Guide Ultime, À propos, FAQ) ----- */
function showGuideTab(tab){
  document.querySelectorAll('.gu-tab').forEach(t => t.classList.toggle('active', t.dataset.gt === tab));
  ['guide', 'about', 'faq'].forEach(k => { document.getElementById('gtPane_' + k).style.display = (k === tab ? 'block' : 'none'); });
  document.querySelectorAll('#guideUltimeOverlay .legal-text').forEach(x => { x.scrollTop = 0; });
}
function openGuideUltime(tab){
  showGuideTab(tab || 'guide');
  document.getElementById('guideUltimeOverlay').classList.add('open');
}
document.getElementById('openGuideUltime').addEventListener('click', () => openGuideUltime('guide'));
document.addEventListener('click', e => { if(e.target.closest('[data-open-guide]')) openGuideUltime('guide'); });
document.getElementById('guideUltimeClose').addEventListener('click', () => document.getElementById('guideUltimeOverlay').classList.remove('open'));
document.getElementById('guideUltimeOverlay').addEventListener('click', e => {
  if(e.target.id === 'guideUltimeOverlay') e.target.classList.remove('open');
  const tab = e.target.closest('[data-gt]');
  if(tab) showGuideTab(tab.dataset.gt);
});

/* ----- Statistiques : comptage des visites et page secrète /admin-stats ----- */
const ADMIN_VIEW = /^\/admin-stats\/?$/.test(location.pathname);
if(ADMIN_VIEW) document.documentElement.classList.add('admin-mode');

const fmtInt = n => Number(n).toLocaleString('fr-FR');

async function loadAdminStats(){
  const status = byId('statsStatus'), err = byId('statsError');
  err.style.display = 'none';
  status.textContent = 'Chargement…';
  const { data, error } = await sb.rpc('get_admin_stats');
  if(error){
    err.textContent = 'Impossible de charger les statistiques : ' + friendlyDbError(error);
    err.style.display = 'block';
    status.textContent = '';
    byId('statsActions').hidden = false;
    return;
  }
  if(!data){ window.location.replace('/'); return; }   // la base refuse : ce n'est pas l'administrateur
  const members = Number(data.members) || 0;
  const el = byId('statMembers');
  el.textContent = fmtInt(members);
  el.dataset.len = String(el.textContent.length);
  byId('statsGrid').hidden = false;
  byId('statsActions').hidden = false;
  status.textContent = 'Dernière mise à jour : ' + new Date().toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit', second:'2-digit' });
  loadAudience();
}
/* ----- Mesure d'audience : tableau de bord (réservé à l'administrateur) ----- */
const AU_TZ = 'Europe/Paris';
const AU_PAGES = { '/':'Accueil et carnet', '/voyageur/(pseudo)':'Carnet d\u2019un voyageur (recherche par pseudo)', '/voyage/(lien)':'Carnet partagé par lien', '/mentions-legales':'Mentions légales', '/confidentialite':'Politique de confidentialité', '/conditions':'Conditions d\u2019utilisation', '/cookies':'Cookies' };
const AU_DEVICES = { mobile:'Smartphone', tablet:'Tablette', desktop:'Ordinateur' };
let auRange = { days: 30 }, auHistory = [], auShown = 50;
const auEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
const auDay = t => new Date(t).toLocaleDateString('en-CA', { timeZone: AU_TZ });
function auCountry(code){
  if(!code) return 'Inconnu';
  try{ return new Intl.DisplayNames(['fr'], { type:'region' }).of(code) || code; }catch(e){ return code; }
}
function auFlag(code){
  return code && /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map(ch => 127397 + ch.charCodeAt(0))) : '🌍';
}
function auDuration(s){
  s = Math.round(s || 0);
  if(!s) return '–';
  if(s < 60) return s + ' s';
  const m = Math.floor(s / 60), r = s % 60;
  return m + ' min' + (r ? ' ' + r + ' s' : '');
}
const auAddDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const auFmtDay = d => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
// instant (UTC) où l'horloge de Paris indique 00:00 ce jour-là
function auParisStart(day){
  const guess = Date.parse(day + 'T00:00:00Z');
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: AU_TZ, hour12: false, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit' }).formatToParts(new Date(guess));
  const g = Object.fromEntries(parts.map(x => [x.type, x.value]));
  const asUTC = Date.UTC(+g.year, +g.month - 1, +g.day, +g.hour % 24, +g.minute, +g.second);
  return new Date(guess - (asUTC - guess));
}
// La période est toujours décrite en jours « heure de Paris » : mêmes jours pour la requête et pour le graphique
function auPeriod(){
  let fromDay, toDay;
  if(auRange.from){ fromDay = auRange.from; toDay = auRange.to; }
  else{ toDay = auDay(new Date()); fromDay = auAddDays(toDay, -(auRange.days - 1)); }
  return { fromDay, toDay, from: auParisStart(fromDay), to: auParisStart(auAddDays(toDay, 1)) };
}
// Calcule toutes les statistiques à partir des lignes anonymes reçues
function auCompute(rows, fromDay, toDay){
  const sorted = rows.slice().sort((a, b) => new Date(a.t) - new Date(b.t));
  const perDay = {}, pages = {}, countries = {}, devices = {}, browsers = {}, refs = {}, meta = {}, last = {};
  const visitors = new Set(), members = new Set();
  let durSum = 0, durN = 0, visits = 0;
  const dayOf = d => perDay[d] || (perDay[d] = { views:0, visitors:new Set(), visits:0 });
  sorted.forEach(r => {
    const tm = new Date(r.t).getTime(), d = auDay(r.t);
    visitors.add(r.v);
    dayOf(d).views++; dayOf(d).visitors.add(r.v);
    const pg = pages[r.p] || (pages[r.p] = { views:0, vis:new Set() }); pg.views++; pg.vis.add(r.v);
    const co = countries[r.c || ''] || (countries[r.c || ''] = { views:0, vis:new Set() }); co.views++; co.vis.add(r.v);
    if(r.s > 0){ durSum += r.s; durN++; }
    const isNew = !(r.v in last) || tm - last[r.v] > 30 * 60 * 1000;
    last[r.v] = tm;
    if(isNew){ visits++; dayOf(d).visits++; const k = r.r || ''; refs[k] = (refs[k] || 0) + 1; }
    if(!meta[r.v]){
      meta[r.v] = true;
      devices[r.d || '?'] = (devices[r.d || '?'] || 0) + 1;
      browsers[r.b || 'Autre'] = (browsers[r.b || 'Autre'] || 0) + 1;
    }
    if(r.m) members.add(r.v);
  });
  const days = [];
  for(let d = new Date(fromDay + 'T12:00:00Z'); ; d.setUTCDate(d.getUTCDate() + 1)){
    const key = d.toISOString().slice(0, 10);
    if(key > toDay) break;
    const x = perDay[key];
    days.push({ day:key, views:x ? x.views : 0, visitors:x ? x.visitors.size : 0, visits:x ? x.visits : 0 });
  }
  return { views:rows.length, visitors:visitors.size, visits, avgDur:durN ? durSum / durN : 0, days, pages, countries, devices, browsers, refs, memberVisitors:members.size };
}
function auBars(id, items, showPct){
  const el = document.getElementById(id);
  if(!items.length){ el.innerHTML = '<p class="as-hint">Aucune donnée sur cette période.</p>'; return; }
  const total = items.reduce((s, i) => s + i.value, 0) || 1, max = Math.max(1, ...items.map(i => i.value));
  el.innerHTML = items.map(i =>
    '<div class="au-row"><div class="au-rowtop"><span>' + i.label + '</span><b>' + fmtInt(i.value) + (showPct === false ? '' : ' · ' + Math.round(i.value * 100 / total) + ' %') + '</b></div>' +
    '<div class="au-track"><div class="au-fill" style="width:' + Math.max(3, i.value * 100 / max).toFixed(1) + '%"></div></div></div>').join('');
}
const auTop = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n);
function auChart(days){
  const W = 720, H = 250, L = 44, R = 14, T = 14, B = 32;
  const max = Math.max(1, ...days.map(d => d.views));
  const nice = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const x = i => L + (days.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (days.length - 1));
  const y = v => T + (H - T - B) * (1 - v / nice);
  const pts = key => days.map((d, i) => x(i).toFixed(1) + ',' + y(d[key]).toFixed(1)).join(' ');
  const fmt = k => k.slice(8, 10) + '/' + k.slice(5, 7);
  let g = '';
  for(let i = 0; i <= 4; i++){
    const v = nice * i / 4, yy = y(v).toFixed(1);
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" class="au-grid"/><text x="' + (L - 8) + '" y="' + (Number(yy) + 4) + '" text-anchor="end" class="au-axis">' + Math.round(v) + '</text>';
  }
  const idx = days.length > 2 ? [0, Math.floor((days.length - 1) / 2), days.length - 1] : days.map((d, i) => i);
  idx.forEach(i => { g += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" class="au-axis">' + fmt(days[i].day) + '</text>'; });
  const area = 'M' + x(0).toFixed(1) + ',' + y(0).toFixed(1) + ' L' + pts('views').split(' ').join(' L') + ' L' + x(days.length - 1).toFixed(1) + ',' + y(0).toFixed(1) + ' Z';
  const dots = days.map((d, i) => '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(d.visitors).toFixed(1) + '" r="4" class="au-dot"><title>' + fmt(d.day) + ' : ' + d.views + ' pages vues, ' + d.visitors + ' visiteurs, ' + d.visits + ' visites</title></circle>').join('');
  document.getElementById('auChart').innerHTML =
    '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Évolution de l\u2019audience par jour">' + g +
    '<path d="' + area + '" class="au-area"/><polyline points="' + pts('views') + '" class="au-line-views"/><polyline points="' + pts('visitors') + '" class="au-line-vis"/>' + dots + '</svg>';
}
function auRenderHistory(){
  const rows = auHistory.slice(0, auShown).map(r =>
    '<tr><td>' + new Date(r.t).toLocaleString('fr-FR', { timeZone:AU_TZ, day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) + '</td>' +
    '<td>' + auEsc(AU_PAGES[r.p] || r.p) + '</td><td>' + auFlag(r.c) + ' ' + auEsc(auCountry(r.c)) + '</td>' +
    '<td>' + auEsc(AU_DEVICES[r.d] || r.d || '–') + '</td><td>' + auEsc((r.b || '–') + (r.o ? ' · ' + r.o : '')) + '</td>' +
    '<td>' + auEsc(r.r || 'Accès direct') + '</td><td>' + auDuration(r.s) + '</td></tr>').join('');
  document.getElementById('auHistoryBody').innerHTML = rows || '<tr><td colspan="7">Aucune visite sur cette période.</td></tr>';
  document.getElementById('auMore').hidden = auShown >= auHistory.length;
}
async function loadAudience(){
  const box = document.getElementById('audience'), st = document.getElementById('auStatus');
  box.hidden = false;
  st.textContent = 'Chargement des statistiques d\u2019audience…';
  const { fromDay, toDay, from, to } = auPeriod();
  const { data, error } = await sb.rpc('get_audience_events', { p_from: from.toISOString(), p_to: to.toISOString() });
  if(error){ st.textContent = 'Statistiques d\u2019audience indisponibles : ' + friendlyDbError(error); return; }
  if(!data){ st.textContent = 'Accès refusé.'; return; }
  const rows = data.rows || [];
  const s = auCompute(rows, fromDay, toDay);
  const set = (id, v) => { document.getElementById(id).textContent = v; };
  set('auVisitors', fmtInt(s.visitors)); set('auVisits', fmtInt(s.visits)); set('auViews', fmtInt(s.views)); set('auDuration', auDuration(s.avgDur));
  auChart(s.days);
  auBars('auPages', auTop(Object.fromEntries(Object.entries(s.pages).map(([k, v]) => [k, v.views])), 8).map(([k, v]) => ({ label: auEsc(AU_PAGES[k] || k), value: v })), false);
  auBars('auCountries', Object.entries(s.countries).map(([k, v]) => [k, v.vis.size]).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => ({ label: auFlag(k) + ' ' + auEsc(auCountry(k)), value: v })));
  auBars('auDevices', auTop(s.devices, 4).map(([k, v]) => ({ label: auEsc(AU_DEVICES[k] || k), value: v })));
  auBars('auBrowsers', auTop(s.browsers, 6).map(([k, v]) => ({ label: auEsc(k), value: v })));
  auBars('auRefs', auTop(s.refs, 6).map(([k, v]) => ({ label: auEsc(k || 'Accès direct'), value: v })));
  auBars('auMembers', [{ label:'Connectés (inscrits)', value:s.memberVisitors }, { label:'Visiteurs sans compte', value:s.visitors - s.memberVisitors }].filter(i => i.value > 0));
  auHistory = rows.slice().sort((a, b) => new Date(b.t) - new Date(a.t));
  auShown = 50;
  auRenderHistory();
  const cut = data.total > rows.length ? ' · Période très chargée : seules les ' + fmtInt(rows.length) + ' visites les plus récentes sont affichées.' : '';
  st.textContent = 'Période du ' + auFmtDay(fromDay) + ' au ' + auFmtDay(toDay) + cut;
}
document.getElementById('auRange').addEventListener('click', e => {
  const b = e.target.closest('button[data-days]');
  if(!b) return;
  document.querySelectorAll('#auRange button').forEach(x => x.classList.toggle('on', x === b));
  auRange = { days: Number(b.dataset.days) };
  document.getElementById('auFrom').value = ''; document.getElementById('auTo').value = '';
  loadAudience();
});
document.getElementById('auApply').addEventListener('click', () => {
  const f = document.getElementById('auFrom').value, t = document.getElementById('auTo').value;
  if(!f || !t || f > t){ document.getElementById('auStatus').textContent = 'Choisis une date de début et une date de fin valides.'; return; }
  document.querySelectorAll('#auRange button').forEach(x => x.classList.remove('on'));
  auRange = { from: f, to: t };
  loadAudience();
});
document.getElementById('auMore').addEventListener('click', () => { auShown += 50; auRenderHistory(); });

async function initAdminStats(){
  document.title = 'Statistiques — Escales en couleurs';
  const robots = document.createElement('meta');
  robots.name = 'robots'; robots.content = 'noindex, nofollow';
  document.head.appendChild(robots);
  const leave = () => window.location.replace('/');
  if(!sb){ leave(); return; }
  let session = null;
  try{ const r = await sb.auth.getSession(); session = r.data && r.data.session; }catch(e){}
  // confort : on renvoie tout de suite vers l'accueil quiconque n'est pas l'administrateur.
  // La vraie protection est dans la base : la fonction get_admin_stats ne répond qu'à ton adresse.
  if(!session || !session.user || (session.user.email || '').toLowerCase() !== OWNER_EMAIL){ leave(); return; }
  byId('statsRefresh').addEventListener('click', loadAdminStats);
  await loadAdminStats();
}

/* ----- Barre de partage : WhatsApp, Facebook, e-mail, Instagram, TikTok, YouTube, copie du lien ----- */
async function copyToClipboard(text){
  try{ await navigator.clipboard.writeText(text); return true; }catch(e){}
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false;
  try{ ok = document.execCommand('copy'); }catch(e){}
  ta.remove();
  return ok;
}
// Facebook, WhatsApp et e-mail ont une vraie adresse de partage. Instagram, TikTok et YouTube n'en ont pas :
// pour eux, le bouton copie le lien et ouvre le réseau, où il suffit de le coller.
function renderShareBar(container, url, title){
  if(!container) return;
  const text = title + ' — Escales en couleurs';
  const enc = encodeURIComponent;
  const items = [
    { label:'WhatsApp', color:'#25D366', href:'https://wa.me/?text=' + enc(text + ' ' + url) },
    { label:'Facebook', color:'#1877F2', href:'https://www.facebook.com/sharer/sharer.php?u=' + enc(url) },
    { label:'E-mail', color:'#6b7280', href:'mailto:?subject=' + enc(title) + '&body=' + enc(text + '\n\n' + url) },
    { label:'Instagram', color:'#E1306C', open:'https://www.instagram.com/' },
    { label:'TikTok', color:'#111111', open:'https://www.tiktok.com/' },
    { label:'YouTube', color:'#FF0000', open:'https://www.youtube.com/' }
  ];
  container.innerHTML = '<p class="share-title">Partager ce carnet</p><div class="share-buttons"></div>';
  const row = container.querySelector('.share-buttons');
  items.forEach(it => {
    const el = document.createElement(it.href ? 'a' : 'button');
    el.className = 'share-btn';
    el.innerHTML = '<span class="dot" style="background:' + it.color + '"></span>' + it.label;
    if(it.href){ el.href = it.href; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
    else {
      el.type = 'button';
      el.title = 'Copie le lien et ouvre ' + it.label + ' : il ne reste qu\u2019à le coller';
      el.onclick = () => {
        copyToClipboard(url).then(ok => toast(ok ? 'Lien copié : colle-le dans ' + it.label + '.' : 'Copie impossible : copie le lien à la main.'));
        window.open(it.open, '_blank', 'noopener');
      };
    }
    row.appendChild(el);
  });
  if(navigator.share){
    const n = document.createElement('button');
    n.type = 'button'; n.className = 'share-btn'; n.textContent = 'Partager…';
    n.title = 'Ouvre le menu de partage de ton appareil';
    n.onclick = () => { navigator.share({ title: title, text: text, url: url }).catch(() => {}); };
    row.appendChild(n);
  }
}

/* ----- Confirmation affichée sous les photos choisies (ajout et modification d'étape) ----- */
var lastPhotoCount = 0;
function updatePhotoConsent(){
  const box = document.getElementById('photoConsent'), chk = document.getElementById('photoConsentCheck');
  const n = pendingPhotos.length;
  if(!n){ box.hidden = true; chk.checked = false; box.classList.remove('attention'); lastPhotoCount = 0; return; }
  if(n > (lastPhotoCount || 0)) chk.checked = false;   // de nouvelles photos : la confirmation est redemandée
  box.hidden = false; lastPhotoCount = n;
}
document.getElementById('photoConsentCheck').addEventListener('change', e => {
  if(e.target.checked) document.getElementById('photoConsent').classList.remove('attention');
});

/* ----- Avertissement de responsabilité avant toute publication ou modification de photos ----- */
function confirmPhotoResponsibility(){
  return new Promise(resolve => {
    const ov = document.getElementById('photoWarnOverlay');
    const chk = document.getElementById('photoWarnCheck');
    const ok = document.getElementById('photoWarnOk');
    const cancel = document.getElementById('photoWarnCancel');
    let done = false;
    chk.checked = false; ok.disabled = true;
    const finish = val => {
      if(done) return;
      done = true;
      obs.disconnect();
      window.removeEventListener('keydown', onKey, true);
      chk.removeEventListener('change', onChk); ok.removeEventListener('click', onOk);
      cancel.removeEventListener('click', onCancel); ov.removeEventListener('click', onBg);
      ov.classList.remove('open'); ov.setAttribute('aria-hidden', 'true');
      resolve(val);
    };
    const onChk = () => { ok.disabled = !chk.checked; };
    const onOk = () => { if(!chk.checked){ toast("Coche la case pour continuer."); return; } finish(true); };
    const onCancel = () => finish(false);
    const onBg = e => { if(e.target === ov) finish(false); };
    const onKey = e => { if(e.key === 'Escape'){ e.stopImmediatePropagation(); e.preventDefault(); finish(false); } };
    const obs = new MutationObserver(() => { if(!ov.classList.contains('open')) finish(false); });
    chk.addEventListener('change', onChk); ok.addEventListener('click', onOk);
    cancel.addEventListener('click', onCancel); ov.addEventListener('click', onBg);
    window.addEventListener('keydown', onKey, true);
    ov.classList.add('open'); ov.setAttribute('aria-hidden', 'false');
    obs.observe(ov, { attributes: true, attributeFilter: ['class'] });
    setTimeout(() => chk.focus(), 50);
  });
}

/* ----- Photos : supprimer ou remplacer une photo de ses PROPRES étapes, à tout moment ----- */
let photoBusy = false, replaceTarget = null;
function ownsTrip(trip){
  if(storageMode === 'supabase') return !!(currentUser && trip.userId && trip.userId === currentUser.id);
  return true;   // mode local / démo : ce sont tes propres données
}
function storagePathFromUrl(url){
  const m = String(url || '').match(/\/storage\/v1\/object\/public\/trip-photos\/([^?]+)/);
  return m ? decodeURIComponent(m[1]) : null;   // les liens externes et les images intégrées n'ont pas de fichier à supprimer
}
async function removeStoredFile(photo){
  if(storageMode !== 'supabase') return;
  const url = photoUrl(photo);
  const path = storagePathFromUrl(url);
  if(!path) return;
  try{
    // la même photo peut servir à plusieurs cartes (voyage multi-pays) : on n'efface le fichier que s'il n'est plus utilisé nulle part
    const { data, error } = await sb.from('trips').select('id').contains('photos', [{ url }]).limit(1);
    if(error || (data && data.length)) return;
    await sb.storage.from('trip-photos').remove([path]);
  }catch(e){}
}
async function purgeRemovedPhotos(list){
  for(const ph of (list || [])) await removeStoredFile(ph);
}
// Enregistre UNIQUEMENT la liste de photos, et seulement sur une étape qui appartient à l'utilisateur connecté.
async function savePhotosOnly(trip, newPhotos){
  if(!ownsTrip(trip)){ toast("Tu ne peux modifier que les photos de tes propres étapes."); return false; }
  if(storageMode === 'supabase'){
    const { data, error } = await sb.from('trips').update({ photos: newPhotos }).eq('id', trip.id).eq('user_id', currentUser.id).select('id');
    if(error || !data || !data.length){ toast("Impossible de modifier cette photo."); return false; }
    return true;
  }
  await persistTrip({ ...trip, photos: newPhotos, isExisting: true });
  return true;
}
async function deleteTripPhoto(trip, index){
  if(photoBusy) return;
  const photo = (trip.photos || [])[index];
  if(!photo) return;
  if(!ownsTrip(trip)){ toast("Tu ne peux modifier que les photos de tes propres étapes."); return; }
  if(!confirm('Supprimer cette photo ? Cette action est définitive.')) return;
  photoBusy = true;
  try{
    if(await savePhotosOnly(trip, trip.photos.filter((_, i) => i !== index))){
      await removeStoredFile(photo);
      toast('Photo supprimée');
      if(storageMode === 'supabase') await loadSupabaseTrips();
    }
  }catch(err){ toast("Impossible de supprimer la photo."); }
  finally{ photoBusy = false; }
}
function replaceTripPhoto(trip, index){
  if(photoBusy) return;
  if(!ownsTrip(trip)){ toast("Tu ne peux modifier que les photos de tes propres étapes."); return; }
  replaceTarget = { trip, index };
  const input = document.getElementById('replacePhotoInput');
  input.value = '';
  input.click();
}
document.getElementById('replacePhotoInput').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  const target = replaceTarget;
  replaceTarget = null;
  e.target.value = '';
  if(!file || !target || photoBusy) return;
  if(!/^image\//.test(file.type)){ toast("Ce fichier n'est pas une image."); return; }
  const { trip, index } = target;
  const old = (trip.photos || [])[index];
  if(!old || !ownsTrip(trip)){ toast("Tu ne peux modifier que les photos de tes propres étapes."); return; }
  photoBusy = true;
  let uploadedUrl = null;
  try{
    if(!(await confirmPhotoResponsibility())) return;   // avertissement avant tout envoi (photoBusy est remis à false plus bas)
    toast('Envoi de la photo…');
    const blob = await resizeImage(file);
    let newPhoto;
    if(storageMode === 'supabase'){ uploadedUrl = await uploadToSupabase(blob); newPhoto = { url: uploadedUrl }; }
    else newPhoto = { url: await blobToDataURL(blob) };
    if(await savePhotosOnly(trip, trip.photos.map((p, i) => i === index ? newPhoto : p))){
      await removeStoredFile(old);
      toast('Photo remplacée');
      if(storageMode === 'supabase') await loadSupabaseTrips();
    } else if(uploadedUrl){
      await removeStoredFile({ url: uploadedUrl });   // pas de fichier orphelin si l'enregistrement a échoué
    }
  }catch(err){ toast("Impossible de remplacer la photo."); }
  finally{ photoBusy = false; }
});

document.getElementById('footerYear').textContent = new Date().getFullYear();

if(ADMIN_VIEW){
  initAdminStats();
} else if(PUBLIC_VIEW){
  initSharedView();
} else {
  populateCountrySelect();
  restoreSession();
  initStorage();
}
