function buildMonthlyClose(month){
    const movements=countedMovements(state.gastos,
    `${month}-31`).filter(g=>String(g.fecha||'').startsWith(month)),
    expenses=movements.filter(g=>(g.tipo||'gasto')==='gasto'),
    incomes=movements.filter(g=>g.tipo==='ingreso'),
    sum=a=>a.reduce((t,
    g)=>t+Number(g.monto||0),
    0),
    spent=sum(expenses),
    income=sum(incomes),
    budget=Number(state.presupuestos?.mensual||0),
    categories=[...new Set([...state.categories,
    ...Object.keys(state.presupuestos?.categorias||{
    }
    ),
    ...expenses.map(g=>g.categoria)])].map(c=>{
        const limit=Number(state.presupuestos?.categorias?.[c]||0),
        actual=sum(expenses.filter(g=>g.categoria===c));
        return {
            categoria:c,
            presupuesto:limit,
            gastado:actual,
            diferencia:limit-actual
        }
    }
    ).filter(c=>c.presupuesto>0||c.gastado>0);
    return {
        mes:month,
        etiqueta:monthLabel(month),
        cerradoEn:new Date().toISOString(),
        ingresos:income,
        gastos:spent,
        saldo:income-spent,
        presupuesto:budget,
        diferenciaPresupuesto:budget-spent,
        porcentajePresupuesto:budget>0?Math.round(spent/budget*100):null,
        cantidadMovimientos:movements.length,
        categorias:categories
    }
}
function renderMonthlyClose(){
    const input=$('#closeMonth');
    if(!input)return;
    if(!input.value)input.value=todayISO().slice(0,
    7);
    const month=input.value,
    existing=(state.cierres||[]).find(c=>c.mes===month),
    close=existing||buildMonthlyClose(month),
    stats=[['Presupuesto mensual',
    close.presupuesto?money(close.presupuesto):'Sin definir'],
    ['Gasto real',
    money(close.gastos)],
    ['Diferencia',
    close.presupuesto?money(close.diferenciaPresupuesto):'Sin presupuesto'],
    ['Saldo del mes',
    money(close.saldo)]];
    $('#monthlyClosePreview').innerHTML=stats.map(([label,
    value],
    i)=>`<article class="panel close-stat"><span>${label}</span><strong class="${i===1?'expense-value':i===2?(close.diferenciaPresupuesto<0?'negative-value':'income-value'):i===3?(close.saldo<0?'negative-value':'income-value'):''}">${value}</strong><small>${i===0?'Límite configurado':i===1?`${
        close.cantidadMovimientos
    }
    movimiento(s)`:i===2?(close.diferenciaPresupuesto<0?'Presupuesto excedido':'Disponible frente al presupuesto'):'Ingresos menos gastos'}</small></article>`).join('');
    $('#closeCategoryRows').innerHTML=close.categorias.length?close.categorias.map(c=>`<tr><td>${esc(c.categoria)}</td><td class="align-right">${c.presupuesto?money(c.presupuesto):'—'}</td><td class="align-right">${money(c.gastado)}</td><td class="align-right ${c.diferencia<0?'negative-value':'income-value'}">${c.presupuesto?money(c.diferencia):'—'}</td><td><span class="category-chip">${c.presupuesto?(c.gastado>c.presupuesto?'Excedido':'Dentro del límite'):'Sin presupuesto'}</span></td></tr>`).join(''):emptyRow(5,
    'No hay movimientos ni presupuestos para este mes.');
    const btn=$('#saveMonthlyClose');
    btn.textContent=existing?'Actualizar cierre guardado':'Guardar cierre del mes';
    $('#monthlyCloseHistory').innerHTML=(state.cierres||[]).length?[...state.cierres].sort((a,
    b)=>b.mes.localeCompare(a.mes)).map(c=>`<article class="close-history-row"><div><b>${esc(c.etiqueta||monthLabel(c.mes))}</b><small>Guardado ${fmtDate((c.cerradoEn||'').slice(0,10))} · ${Number(c.cantidadMovimientos)||0} movimiento(s)</small></div><div class="close-history-values"><span>Gastos <b>${money(c.gastos)}</b></span><span>Presupuesto <b>${Number(c.presupuesto)>0?money(c.presupuesto):'Sin definir'}</b></span><span>Saldo <b class="${c.saldo<0?'negative-value':'income-value'}">${money(c.saldo)}</b></span><button class="btn btn-outline" data-view-close="${esc(c.mes)}">Ver</button></div></article>`).join(''):'<p class="muted-small">Todavía no has guardado cierres mensuales.</p>';
}
function saveMonthlyClose(){
    const input=$('#closeMonth'),
    month=input.value;
    if(!/^\d{4}-\d{2}$/.test(month)){
        toast('Selecciona un mes válido.',
        'error');
        return
    }
    const existing=(state.cierres||[]).find(c=>c.mes===month);
    if(existing&&!confirm(`Ya existe un cierre de ${monthLabel(month)}. ¿Quieres actualizarlo con los movimientos y presupuestos actuales?`))return;
    const snapshot=buildMonthlyClose(month);
    const idx=(state.cierres||[]).findIndex(c=>c.mes===month);
    if(idx>=0)state.cierres[idx]=snapshot;
    else state.cierres.push(snapshot);
    localDB.cierres=state.cierres;
    persist();
    state.dashboard=calcDashboard();
    renderDashboard();
    renderMonthlyClose();
    logNotificationAction('Cierre mensual guardado',
    `Se guardó el resumen de ${snapshot.etiqueta}.`);
    toast(`Cierre de ${snapshot.etiqueta} guardado. El saldo disponible ahora se calcula desde el mes siguiente.`)
}
const AUTH_STORE_KEY='imperio_dorado_acceso_local_v1';
const LOCAL_SESSION_KEY='imperio_dorado_session_local_v1';
let authUser=null,authMode='register',authInitialized=false;
let localAuthData={users:[],nextUserId:1};
function renderProfile(){
    const name=authUser?.nombre||authUser?.username||'Usuario',nameEl=$('#profileUsername'),avatar=$('#profileAvatarLarge'),smallAvatar=$('#profileBtn'),role=$('#profileRole');
    if(nameEl)nameEl.textContent=name;
    if(avatar)avatar.textContent=name.slice(0,2).toUpperCase();
    if(smallAvatar)smallAvatar.textContent=name.slice(0,2).toUpperCase();
    if(role)role.textContent='Cuenta personal'
}
function applyTheme(){document.body.dataset.theme='moka'}
function loadAuthRecord(){
    try{
        const value=JSON.parse(safeGet(AUTH_STORE_KEY)||'null');
        return value&&typeof value==='object'?value:null
    }catch(e){return null}
}
function saveAuthRecord(){safeSet(AUTH_STORE_KEY,JSON.stringify(localAuthData))}
function usernameKey(value){return String(value||'').trim().toLocaleLowerCase('es-CO')}
function passwordSalt(){
    if(!window.crypto?.getRandomValues)throw new Error('Este navegador no permite proteger contraseñas. Usa Edge o Chrome actualizado.');
    return [...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('')
}
function hexBytes(value){return new Uint8Array(String(value).match(/.{2}/g)?.map(pair=>parseInt(pair,16))||[])}
async function passwordHash(password,salt){
    if(!window.crypto?.subtle)throw new Error('Este navegador no permite proteger contraseñas. Usa Edge o Chrome actualizado.');
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(String(password)),'PBKDF2',false,['deriveBits']);
    const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:hexBytes(salt),iterations:120000,hash:'SHA-256'},material,256);
    return [...new Uint8Array(bits)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
async function makePasswordRecord(password){const salt=passwordSalt();return {salt,hash:await passwordHash(password,salt)}}
function setLocalSession(user){safeSet(LOCAL_SESSION_KEY,JSON.stringify({id:user.id}));safeSessionRemove(LOCAL_SESSION_KEY)}
function clearLocalSession(){try{localStorage.removeItem(LOCAL_SESSION_KEY)}catch(e){}safeSessionRemove(LOCAL_SESSION_KEY)}
function currentLocalUser(){
    let session=null;
    try{session=JSON.parse(safeGet(LOCAL_SESSION_KEY)||safeSessionGet(LOCAL_SESSION_KEY)||'null')}catch(e){}
    if(!session?.id)return null;
    const user=localAuthData.users.find(item=>String(item.id)===String(session.id))||null;
    if(user){safeSet(LOCAL_SESSION_KEY,JSON.stringify({id:user.id}));safeSessionRemove(LOCAL_SESSION_KEY)}
    return user
}
function publicLocalUser(user){return {id:user.id,username:user.username,nombre:user.nombre}}
async function loadFinanceForUser(user,{newUser=false}={}){
    const key='finance:user:'+String(user.id),stored=await readBrowserRecord(key).catch(()=>null),raw=safeGet(localFinanceStorageKey(key));
    if(stored)localDB=normalizeStore(stored);
    else if(raw){try{localDB=normalizeStore(JSON.parse(raw))}catch(e){localDB=defaultStore()}}
    else if(newUser)localDB=defaultStore();
    currentFinanceKey=key;persist();await flushBrowserWrites()
}
function configureAuthView(mode){
    authMode=mode;
    const registration=mode==='register',toggle=$('#authModeToggle');
    $('#authScreen').hidden=false;document.body.classList.add('auth-locked');
    $('#authTitle').textContent=registration?'Crear cuenta personal':'Iniciar sesión';
    $('#authDescription').textContent=registration?'Registra una cuenta personal para empezar.':'Ingresa con tu usuario y contraseña.';
    $('#authSubmit').textContent=registration?'Crear cuenta':'Iniciar sesión';
    $('#authFullNameWrap').hidden=!registration;$('#authFullName').required=registration;
    $('#authConfirmWrap').hidden=!registration;$('#authConfirm').required=registration;
    const password=$('#authPassword'),confirmation=$('#authConfirm');password.minLength=registration?3:0;password.maxLength=registration?10:72;
    confirmation.minLength=registration?3:0;confirmation.maxLength=registration?10:72;
    password.autocomplete=registration?'new-password':'current-password';
    $('#authPasswordHint').textContent=registration?'Entre 3 y 10 caracteres.':'Ingresa tu contraseña.';
    $('#authError').hidden=true;$('#authForm').reset();
    toggle.hidden=false;toggle.textContent=registration?'Volver a iniciar sesión':'Crear cuenta personal';
    setTimeout(()=>$('#authUsername').focus(),50)
}
function unlockApp(){document.body.classList.remove('auth-locked');$('#authScreen').hidden=true;renderProfile()}
async function registerLocalAccount(payload){
    const username=String(payload.username||'').trim(),password=String(payload.password||''),nombre=String(payload.nombre||'').trim();
    if(!/^[A-Za-z0-9._-]{3,40}$/.test(username))throw new Error('El usuario debe tener entre 3 y 40 caracteres: letras, números, punto, guion o guion bajo.');
    if(password.length<3||password.length>10)throw new Error('La contraseña debe tener entre 3 y 10 caracteres.');
    if(!nombre||nombre.length>100)throw new Error('Escribe tu nombre (máximo 100 caracteres).');
    if(localAuthData.users.some(user=>usernameKey(user.username)===usernameKey(username)))throw new Error('Ese usuario ya existe. Prueba con otro.');
    const credential=await makePasswordRecord(password),id=Number(localAuthData.nextUserId)||1;
    localAuthData.nextUserId=id+1;
    const user={id,username,nombre,creado:new Date().toISOString(),...credential};
    localAuthData.users.push(user);saveAuthRecord();setLocalSession(user);return publicLocalUser(user)
}
async function loginLocalAccount(username,password){
    const user=localAuthData.users.find(item=>usernameKey(item.username)===usernameKey(username));
    if(!user||await passwordHash(password,user.salt)!==user.hash)throw new Error('Usuario o contraseña incorrectos.');
    setLocalSession(user);return publicLocalUser(user)
}
async function setupAuth(){
    applyTheme();
    try{
        await clearLegacyLocalDataOnce();
        await initializeBrowserPersistence();
        localAuthData=loadAuthRecord()||{users:[],nextUserId:1};
        if(!Array.isArray(localAuthData.users))localAuthData.users=[];
        authInitialized=localAuthData.users.length>0;
        const savedUser=currentLocalUser();
        if(savedUser){authUser=publicLocalUser(savedUser);await loadFinanceForUser(authUser);unlockApp();wireAuthenticatedControls();return true}
        configureAuthView(authInitialized?'login':'register');
        $('#authModeToggle').onclick=()=>configureAuthView(authMode==='register'?'login':'register');
        $('#authForm').onsubmit=async event=>{
            event.preventDefault();const error=$('#authError');error.hidden=true;
            const username=$('#authUsername').value.trim(),password=$('#authPassword').value;
            try{
                let result;
                if(authMode==='register'){
                    if(password!==$('#authConfirm').value)throw new Error('Las contraseñas no coinciden.');
                    result=await registerLocalAccount({username,password,nombre:$('#authFullName').value.trim()});
                }else result=await loginLocalAccount(username,password);
                authUser=result;await loadFinanceForUser(authUser,{newUser:authMode==='register'});location.reload()
            }catch(err){error.textContent=err.message||'No se pudo guardar la cuenta.';error.hidden=false;$('#authPassword').select()}
        };
        return false
    }catch(error){
        document.body.innerHTML=`<main style="max-width:620px;margin:12vh auto;padding:28px;background:#fffdf9;border:1px solid #e9ded0;border-radius:16px;color:#302219;font:15px/1.6 system-ui"><h1>No se pudo iniciar la aplicación</h1><p>${esc(error.message||'Revisa el almacenamiento del navegador e inténtalo de nuevo.')}</p></main>`;
        return false
    }
}
function wireAuthenticatedControls(){
    const logout=()=>{clearLocalSession();location.reload()};
    if($('#logoutBtn'))$('#logoutBtn').onclick=logout;
    if($('#profileLogout'))$('#profileLogout').onclick=logout;
    if($('#profileBtn'))$('#profileBtn').onclick=()=>switchView('profile');
    if($('#currentPassword'))$('#currentPassword').minLength=0;
    if($('#currentPassword'))$('#currentPassword').maxLength=72;
    if($('#newPassword'))$('#newPassword').minLength=3;
    if($('#newPassword'))$('#newPassword').maxLength=10;
    if($('#confirmPassword'))$('#confirmPassword').minLength=3;
    if($('#confirmPassword'))$('#confirmPassword').maxLength=10;
    if($('#passwordPolicyHint'))$('#passwordPolicyHint').textContent='Nueva contraseña: entre 3 y 10 caracteres.';
    const form=$('#passwordForm');
    if(form){
        const updatePassword=async()=>{
            const current=$('#currentPassword').value,next=$('#newPassword').value,confirmPass=$('#confirmPassword').value;
            if(next.length<3||next.length>10){toast('La nueva contraseña debe tener entre 3 y 10 caracteres.','error');return}
            if(next!==confirmPass){toast('Las nuevas contraseñas no coinciden.','error');return}
            try{
                const user=localAuthData.users.find(item=>String(item.id)===String(authUser.id));
                if(!user||await passwordHash(current,user.salt)!==user.hash)throw new Error('La contraseña actual no es correcta.');
                Object.assign(user,await makePasswordRecord(next));saveAuthRecord();form.querySelectorAll('input').forEach(input=>input.value='');toast('Contraseña actualizada.')
            }catch(error){toast(error.message,'error')}
        };
        if($('#passwordSubmit'))$('#passwordSubmit').addEventListener('click',updatePassword);
        form.querySelectorAll('input').forEach(input=>input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();updatePassword()}}))
    }
    window.setInterval(()=>{if(!currentLocalUser()){clearLocalSession();location.reload()}},60_000);
    renderProfile()
}
