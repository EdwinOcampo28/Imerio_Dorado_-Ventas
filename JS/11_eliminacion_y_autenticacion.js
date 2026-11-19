async function deleteAllFinancialData(){
    const first=await showConfirm({
        title:'Crear copia de seguridad',
        message:'Antes de borrar los datos, descargaremos un respaldo JSON con tus movimientos, límites, presupuestos, metas, deudas y cierres mensuales.',
        confirmText:'Crear respaldo',
        tone:'normal'
    }
    );
    if(!first)return;
    backup();
    const proceed=await showConfirm({
        title:'¿Eliminar todos los datos?',
        message:'Guarda el archivo descargado en una carpeta segura. Esta acción elimina solo los datos financieros de esta cuenta. Tu cuenta se conservará.',
        confirmText:'Sí, eliminar datos',
        tone:'danger'
    }
    );
    if(!proceed){
        toast('Eliminación cancelada. No se borró ningún dato.');
        return
    }
    localDB.gastos=[];
    localDB.recurrentes=[];
    localDB.config=JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    localDB.alerts=[];
    localDB.presupuestos={
        mensual:0,
        categorias:{
        }
    }
    ;
    localDB.metas=[];
    localDB.pendientes=[];
    localDB.deudas=[];
    localDB.cierres=[];
    persist();
    refresh().then(()=>{
        renderProfile();
        localDB.notifications=[];
        logNotificationAction('Datos financieros eliminados',
        'Se reinició la información financiera tras generar el respaldo.',
        'warning');
        toast('Se eliminaron los datos financieros. La cuenta se conservó.')
    }
    ).catch(err=>toast(err.message||'No se pudieron actualizar los datos.',
    'error'))
}
function monthLabel(month){
    if(!/^\d{4}-\d{2}$/.test(month))return month;
    const [y,
    m]=month.split('-').map(Number);
    return new Date(y,
    m-1,
    1).toLocaleDateString('es-CO',
    {
        month:'long',
        year:'numeric'
    }
    )
}
