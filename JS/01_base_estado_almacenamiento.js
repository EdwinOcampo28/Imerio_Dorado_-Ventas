const $ = s => document.querySelector(s),
$$ = s => [...document.querySelectorAll(s)];
const money = n => new Intl.NumberFormat('es-CO',
{
    style:'currency',
    currency:'COP',
    maximumFractionDigits:0
}
).format(Number(n)||0);
const fmtDate = s => {
    if(!s)return '—';
    const [y,
    m,
    d]=s.split('-').map(Number);
    return new Date(y,
    m-1,
    d).toLocaleDateString('es-CO',
    {
        day:'2-digit',
        month:'short',
        year:'numeric'
    }
    );
}
;
const todayISO = () => {
    const d=new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}
;
const catIcons={
    'Comida':'◒',
    'Transporte':'↗',
    'Hogar':'⌂',
    'Servicios':'ϟ',
    'Entretenimiento':'♫',
    'Salud':'＋',
    'Otros':'◇',
    'Educación':'▤',
    'Ropa':'◇',
    'Mascotas':'♧',
    'Mama':'♡',
    'Deudas':'↔'
}
;
const state={
    gastos:[],
    categories:[],
    config:{
    }
    ,
    alerts:[],
    notifications:[],
    dashboard:{
    }
    ,
    presupuestos:{
        mensual:0,
        categorias:{
        }
    }
    ,
    metas:[],
    deudas:[],
    cierres:[],
    view:'dashboard',
    report:'daily',
    editing:null,
    reportData:null
}
;
const STORE_KEY='imperio_dorado_finanzas_local_v1';
const TRACKING_START_DEFAULT='2026-10-15';
const FEATURE_EFFECTIVE_DATE='2026-11-30';
const INCOME_PEOPLE=['Don Néstor','Junior','Peinado','Venegiros','Luzmila','Cristian','Carlos Rojas','Pipe','Pilar','Oficina','Dolly','Daza','Jhefry','Fabio','Yanet','Jhon','Christian GG','Angie','Don Manuel','Deici','Pedro','Tato','Fabian','Sr Santiago','A’nderson Gallo','Opus','Dayana','Ñema','Anderson','Rowan','Yesid','Ivan'];
const INCOME_AMOUNT_PRESETS=[{value:'5000',label:'5.000'},{value:'10000',label:'10.000'},{value:'15000',label:'15.000'},{value:'20000',label:'20.000'},{value:'25000',label:'25.000'},{value:'30000',label:'30.000'}];
const DEFAULT_CONFIG={limite_diario:0,limite_semanal:0,limites_categoria_mensuales:{},fecha_inicio_control:TRACKING_START_DEFAULT};
const BROWSER_DB_NAME='ImperioDoradoLocal';
const BROWSER_DB_VERSION=1;
const BROWSER_DB_STORE='datos';
let browserDatabase=null;
let browserDatabasePromise=null;
let browserWriteQueue=Promise.resolve();
let browserPersistenceError=null;
let currentFinanceKey=null;
function safeGet(key){try{return localStorage.getItem(key)}catch(e){return null}}
function safeSet(key,value){
    try{localStorage.setItem(key,value);return true}
    catch(e){throw new Error('El navegador no pudo guardar la información. Descarga un respaldo y revisa el espacio disponible.')}
}
function safeSessionGet(key){try{return sessionStorage.getItem(key)}catch(e){return null}}
function safeSessionRemove(key){try{sessionStorage.removeItem(key)}catch(e){}}
const DATA_RESET_MARKER='imperio_dorado_data_reset_v2';
async function clearLegacyLocalDataOnce(){
    if(safeGet(DATA_RESET_MARKER)==='done')return;
    const ownedKeys=[STORE_KEY,'gestor_gastos_edwin_v1','imperio_dorado_acceso_local_v1','imperio_dorado_session_local_v1','gestor_gastos_edwin_theme_v1'];
    try{
        for(let i=localStorage.length-1;i>=0;i--){
            const key=localStorage.key(i);
            if(ownedKeys.includes(key)||key?.startsWith(STORE_KEY+':'))localStorage.removeItem(key)
        }
        sessionStorage.removeItem('imperio_dorado_session_local_v1')
    }catch(error){throw new Error('No se pudieron borrar los datos anteriores de Imperio Dorado.')}
    if(window.indexedDB){
        await new Promise((resolve,reject)=>{
            const request=indexedDB.deleteDatabase(BROWSER_DB_NAME);
            request.onsuccess=()=>resolve();
            request.onerror=()=>reject(request.error||new Error('No se pudo borrar la base de datos local.'));
            request.onblocked=()=>reject(new Error('Cierra otras ventanas de Imperio Dorado y vuelve a abrir esta página para borrar los datos anteriores.'))
        })
    }
    safeSet(DATA_RESET_MARKER,'done')
}
function defaultStore(){
    return {
        recurrentes:[],notifications:[],gastos:[],
        config:JSON.parse(JSON.stringify(DEFAULT_CONFIG)),alerts:[],
        presupuestos:{mensual:0,categorias:{}},metas:[],deudas:[],cierres:[]
    }
}
function normalizeStore(value){
    const fallback=defaultStore();
    if(!value||!Array.isArray(value.gastos))return fallback;
    const config={...JSON.parse(JSON.stringify(DEFAULT_CONFIG)),...(value.config&&typeof value.config==='object'?value.config:{})};
    config.limites_categoria_mensuales={...(DEFAULT_CONFIG.limites_categoria_mensuales||{}),...(config.limites_categoria_mensuales||{})};
    return {
        ...fallback,...value,
        gastos:value.gastos.map((g,i)=>{
            const movement={...g,id:Number(g?.id)||i+1,monto:Number(g?.monto)||0,categoria:String(g?.categoria||'Otros'),descripcion:String(g?.descripcion||''),fecha:String(g?.fecha||''),tipo:g?.tipo==='ingreso'?'ingreso':'gasto'};
            if(movement.tipo==='ingreso')movement.estadoPago=g?.estadoPago==='pendiente'?'pendiente':'pago';
            else delete movement.estadoPago;
            return movement
        }),
        config,
        alerts:Array.isArray(value.alerts)?value.alerts:[],
        recurrentes:Array.isArray(value.recurrentes)?value.recurrentes.filter(r=>r&&typeof r==='object'&&r.nombre&&Number(r.monto)>0&&/^\d{4}-\d{2}-\d{2}$/.test(r.proximaFecha||'')):[],
        notifications:Array.isArray(value.notifications)?value.notifications:[],
        presupuestos:{mensual:Math.max(0,Number(value.presupuestos?.mensual)||0),categorias:value.presupuestos?.categorias&&typeof value.presupuestos.categorias==='object'?value.presupuestos.categorias:{}},
        metas:Array.isArray(value.metas)?value.metas:[],
        pendientes:Array.isArray(value.pendientes)?value.pendientes:[],
        deudas:Array.isArray(value.deudas)?value.deudas:[],
        cierres:Array.isArray(value.cierres)?value.cierres:[]
    }
}
function localFinanceStorageKey(key=currentFinanceKey){return STORE_KEY+':'+key}
function openBrowserDatabase(){
    if(browserDatabase)return Promise.resolve(browserDatabase);
    if(browserDatabasePromise)return browserDatabasePromise;
    browserDatabasePromise=new Promise((resolve,reject)=>{
        if(!window.indexedDB){reject(new Error('IndexedDB no está disponible.'));return}
        const request=indexedDB.open(BROWSER_DB_NAME,BROWSER_DB_VERSION);
        request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(BROWSER_DB_STORE))db.createObjectStore(BROWSER_DB_STORE)};
        request.onsuccess=()=>{browserDatabase=request.result;browserDatabase.onversionchange=()=>browserDatabase.close();resolve(browserDatabase)};
        request.onerror=()=>reject(request.error||new Error('No se pudo abrir el almacenamiento local.'));
        request.onblocked=()=>reject(new Error('Cierra otras ventanas de Imperio Dorado y vuelve a abrir index.html.'))
    }).catch(error=>{browserDatabasePromise=null;throw error});
    return browserDatabasePromise
}
function readBrowserRecord(key){
    if(!browserDatabase)return Promise.resolve(null);
    return new Promise((resolve,reject)=>{
        const request=browserDatabase.transaction(BROWSER_DB_STORE,'readonly').objectStore(BROWSER_DB_STORE).get(key);
        request.onsuccess=()=>resolve(request.result||null);
        request.onerror=()=>reject(request.error||new Error('No se pudieron cargar tus datos.'))
    })
}
function writeBrowserRecord(key,value){
    if(!browserDatabase)return Promise.resolve(false);
    return new Promise((resolve,reject)=>{
        const transaction=browserDatabase.transaction(BROWSER_DB_STORE,'readwrite');
        transaction.objectStore(BROWSER_DB_STORE).put(value,key);
        transaction.oncomplete=()=>resolve(true);
        transaction.onerror=()=>reject(transaction.error||new Error('No se pudieron guardar tus datos.'));
        transaction.onabort=()=>reject(transaction.error||new Error('Se canceló el guardado de tus datos.'))
    })
}
async function initializeBrowserPersistence(){
    try{await openBrowserDatabase()}catch(error){browserPersistenceError=error}
    localDB=defaultStore();
    let localStorageReady=false;
    try{localStorage.setItem('__imperio_test__','1');localStorage.removeItem('__imperio_test__');localStorageReady=true}catch(e){}
    if(!browserDatabase&&!localStorageReady)throw new Error('Este navegador no permite guardar los datos al abrir index.html. Usa Microsoft Edge o Google Chrome y permite el almacenamiento local.');
    currentFinanceKey=null;
    return true
}
let localDB=defaultStore();
if(!Array.isArray(localDB.notifications))localDB.notifications=[];
function persist(){
    const serialized=JSON.stringify(localDB),snapshot=JSON.parse(serialized),key=currentFinanceKey;
    let localMirrorSaved=false;
    try{safeSet(localFinanceStorageKey(key),serialized);localMirrorSaved=true}catch(e){}
    if(browserDatabase){
        browserWriteQueue=browserWriteQueue.then(()=>writeBrowserRecord(key,snapshot)).catch(error=>{
            browserPersistenceError=error;
            console.error('No se pudieron guardar los datos en IndexedDB:',error);
            if(!localMirrorSaved)throw error
        });
        return
    }
    if(!localMirrorSaved)throw new Error('No se pudieron guardar tus datos. Descarga un respaldo antes de cerrar la página.')
}
async function flushBrowserWrites(){
    await browserWriteQueue;
    if(browserPersistenceError&&!safeGet(localFinanceStorageKey(currentFinanceKey)))throw browserPersistenceError
}
function trackingStart(){
    return /^\d{4}-\d{2}-\d{2}$/.test(String(localDB.config?.fecha_inicio_control||''))?localDB.config.fecha_inicio_control:todayISO()
}
function isCountedMovement(g,
end=todayISO()){
    return !!g&&(g.tipo!=='ingreso'||g.estadoPago!=='pendiente')&&/^\d{4}-\d{2}-\d{2}$/.test(String(g.fecha||''))&&g.fecha>=trackingStart()&&g.fecha<=end
}
function countedMovements(items,
end=todayISO()){
    return items.filter(g=>isCountedMovement(g,
    end))
}
function startOfWeek(d){
    const x=new Date(d.getFullYear(),
    d.getMonth(),
    d.getDate());
    x.setDate(x.getDate()-((x.getDay()+6)%7));
    return x
}
function iso(d){
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}
