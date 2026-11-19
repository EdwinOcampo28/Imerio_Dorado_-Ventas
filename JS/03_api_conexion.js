function isIncomeCategory(value){
    return /^ingresos?$/i.test(String(value||'').trim())
}
function normalizeMovementCategory(type,value){
    if(type==='ingreso')return 'Ingreso';
    const category=String(value||'Otros').trim()||'Otros';
    return isIncomeCategory(category)?'Otros':category
}
function addISOCalendarDays(value,days){
    const parts=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(!parts)throw Error('Escribe una fecha de activación válida.');
    const year=Number(parts[1]),month=Number(parts[2]),day=Number(parts[3]),start=new Date(Date.UTC(year,month-1,day));
    if(start.getUTCFullYear()!==year||start.getUTCMonth()!==month-1||start.getUTCDate()!==day)throw Error('Escribe una fecha de activación válida.');
    start.setUTCDate(start.getUTCDate()+Number(days||0));
    return start.toISOString().slice(0,10)
}
function normalizeMovementText(value){
    return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase()
}
function movementRegistrationSignature(type,description,amount){
    const rounded=Math.round(Number(amount)||0);
    return JSON.stringify([type,normalizeMovementText(description),String(rounded)])
}
function movementNotificationRecord(notification){
    const message=String(notification.message||''),separator=message.lastIndexOf(' · ');
    if(separator<0)return null;
    const header=message.slice(0,separator),amountDigits=message.slice(separator+3).replace(/\D/g,'');
    let type,description;
    if(notification.title==='Movimiento registrado'){
        const colon=header.indexOf(': '),label=colon<0?'':header.slice(0,colon);
        type=label==='Ingreso'?'ingreso':label==='Gasto'?'gasto':'';
        description=colon<0?'':header.slice(colon+2)
    }else if(notification.title==='Gasto recurrente registrado'){
        type='gasto';
        description=header
    }else return null;
    if(!type||!description||!amountDigits||!Number.isFinite(new Date(notification.fecha).getTime()))return null;
    return {
        signature:movementRegistrationSignature(type,description,amountDigits),
        notification
    }
}
function notificationLocalDate(timestamp){
    const date=new Date(timestamp);
    if(!Number.isFinite(date.getTime()))return '';
    const parts=new Intl.DateTimeFormat('en-CA',{
        timeZone:'America/Bogota',
        year:'numeric',
        month:'2-digit',
        day:'2-digit'
    }).formatToParts(date);
    return `${parts.find(p=>p.type==='year')?.value}-${parts.find(p=>p.type==='month')?.value}-${parts.find(p=>p.type==='day')?.value}`
}
function movementLocalMinute(timestamp){
    const date=new Date(timestamp);
    if(!Number.isFinite(date.getTime()))return -1;
    const parts=new Intl.DateTimeFormat('en-GB',{
        timeZone:'America/Bogota',
        hour:'2-digit',
        minute:'2-digit',
        hourCycle:'h23'
    }).formatToParts(date);
    return Number(parts.find(p=>p.type==='hour')?.value)*60+Number(parts.find(p=>p.type==='minute')?.value)
}
function approximateMovementRegistrationISO(movement,minuteOfDay){
    const parts=String(movement.fecha||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(!parts)return '';
    const hour=Math.floor(minuteOfDay/60),minute=minuteOfDay%60;
    return new Date(Date.UTC(Number(parts[1]),Number(parts[2])-1,Number(parts[3]),hour+5,minute)).toISOString()
}
function backfillMovementRegistrationTimes(){
    const movementGroups=new Map(),notificationGroups=new Map();
    for(const movement of localDB.gastos||[]){
        if(movement.registradoEn)continue;
        const signature=movementRegistrationSignature(movement.tipo==='ingreso'?'ingreso':'gasto',movement.descripcion,movement.monto);
        if(!movementGroups.has(signature))movementGroups.set(signature,[]);
        movementGroups.get(signature).push(movement)
    }
    for(const item of localDB.notifications||[]){
        const parsed=movementNotificationRecord(item);
        if(!parsed)continue;
        if(!notificationGroups.has(parsed.signature))notificationGroups.set(parsed.signature,[]);
        notificationGroups.get(parsed.signature).push(item)
    }
    let updated=0;
    for(const [signature,movements] of movementGroups){
        const events=notificationGroups.get(signature)||[];
        movements.sort((a,b)=>Number(a.id)-Number(b.id));
        events.sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)));
        const assignedMovements=new Set(),assignedEvents=new Set();
        if(movements.length===events.length){
            movements.forEach((movement,index)=>{
                movement.registradoEn=events[index].fecha;
                assignedMovements.add(movement);
                assignedEvents.add(events[index]);
                updated++
            })
        }else{
            for(const event of events){
                const date=notificationLocalDate(event.fecha);
                const movementMatches=movements.filter(m=>!assignedMovements.has(m)&&m.fecha===date);
                const eventMatches=events.filter(e=>!assignedEvents.has(e)&&notificationLocalDate(e.fecha)===date);
                if(movementMatches.length!==1||eventMatches.length!==1)continue;
                movementMatches[0].registradoEn=event.fecha;
                assignedMovements.add(movementMatches[0]);
                assignedEvents.add(event);
                updated++
            }
        }
    }
    const unresolved=(localDB.gastos||[]).filter(m=>!m.registradoEn).sort((a,b)=>Number(a.id)-Number(b.id));
    const knownTimes=(localDB.gastos||[]).map(m=>movementLocalMinute(m.registradoEn)).filter(minute=>minute>=0).sort((a,b)=>a-b);
    if(unresolved.length){
        if(!knownTimes.length)knownTimes.push(12*60);
        unresolved.forEach((movement,index)=>{
            const sample=Math.min(knownTimes.length-1,Math.floor((index+.5)*knownTimes.length/unresolved.length)),
            timestamp=approximateMovementRegistrationISO(movement,knownTimes[sample]);
            if(!timestamp)return;
            movement.registradoEn=timestamp;
            movement.horaAproximada=true;
            updated++
        })
    }
    if(updated)persist();
    return updated>0
}
function makeLimitAlerts(){
    const today=todayISO(),weekStart=iso(startOfWeek(new Date())),month=today.slice(0,7),expenses=countedMovements(localDB.gastos,today).filter(g=>(g.tipo||'gasto')==='gasto'),sum=items=>items.reduce((n,g)=>n+Number(g.monto||0),0),config=localDB.config||{},checks=[];
    const dailyLimit=Number(config.limite_diario)||0,weeklyLimit=Number(config.limite_semanal)||0;
    if(dailyLimit>0)checks.push({key:`daily:${today}:${dailyLimit}`,tipo:'Diario',categoria:'General',spent:sum(expenses.filter(g=>g.fecha===today)),limit:dailyLimit,period:today,label:'tope diario'});
    if(weeklyLimit>0)checks.push({key:`weekly:${weekStart}:${weeklyLimit}`,tipo:'Semanal',categoria:'General',spent:sum(expenses.filter(g=>g.fecha>=weekStart&&g.fecha<=today)),limit:weeklyLimit,period:weekStart,label:'tope semanal'});
    for(const [category,value] of Object.entries(config.limites_categoria_mensuales||{})){
        const limit=Number(value)||0;
        if(limit>0)checks.push({key:`category:${month}:${category}:${limit}`,tipo:'Mensual por categoría',categoria:category,spent:sum(expenses.filter(g=>g.categoria===category&&g.fecha.startsWith(month))),limit,period:month,label:`tope mensual de ${category}`});
    }
    const created=[];
    for(const check of checks){
        if(check.spent<=check.limit||localDB.alerts.some(a=>a.clave===check.key))continue;
        const alert={id:Date.now()+created.length,clave:check.key,tipo:check.tipo,categoria:check.categoria,fecha:today,periodo:check.period,monto:check.spent,limite:check.limit,promedio:0,mensaje:`Superaste el ${check.label}: llevas ${money(check.spent)} de ${money(check.limit)}.`};
        localDB.alerts.push(alert);created.push(alert);
        localDB.notifications=Array.isArray(localDB.notifications)?localDB.notifications:[];
        localDB.notifications.unshift({id:`alert-${alert.id}`,fecha:new Date().toISOString(),type:'warning',title:`Límite ${check.tipo.toLowerCase()} superado`,message:alert.mensaje,leida:false});
    }
    if(created.length){localDB.notifications=localDB.notifications.slice(0,300);persist()}
    return created
}
async function apiLocal(url,
opts={
}
){
    const method=(opts.method||'GET').toUpperCase(),
    body=opts.body?JSON.parse(opts.body):{
    }
    ,
    path=url.split('?')[0],
    query=new URLSearchParams(url.split('?')[1]||'');
    if(path==='/api/init')return {
        gastos:localDB.gastos,
        categories:['Comida',
        'Transporte',
        'Servicios',
        'Educación',
        'Entretenimiento',
        'Salud',
        'Ropa',
        'Mascotas',
        'Hogar',
        'Deudas',
        'Otros'],
        config:localDB.config,
        alerts:localDB.alerts,
        notifications:localDB.notifications||[],
        dashboard:calcDashboard(),
        presupuestos:localDB.presupuestos,
        metas:localDB.metas,
        cierres:localDB.cierres,
        pendientes:localDB.pendientes||[],
        deudas:localDB.deudas||[],
        alerts_created:makeLimitAlerts()
    }
    ;
    if(path==='/api/report')return reportData(query.get('type')||'daily');
    if(path==='/api/gastos'&&method==='POST'){
        const movementType=body.tipo==='ingreso'?'ingreso':'gasto';
        const g={
            id:Math.max(0,
            ...localDB.gastos.map(x=>Number(x.id)||0))+1,
            monto:Number(body.monto),
            tipo:movementType,
            categoria:normalizeMovementCategory(movementType,body.categoria),
            descripcion:String(body.descripcion||'').trim(),
            fecha:String(body.fecha||todayISO()),
            registradoEn:new Date().toISOString()
        }
        ;
        if(!(g.monto>0)||!g.descripcion||!/^\d{4}-\d{2}-\d{2}$/.test(g.fecha))throw Error('Completa todos los campos con datos válidos.');
        localDB.gastos.push(g);
        const alerts_created=g.tipo==='gasto'?makeLimitAlerts():[];
        persist();
        return {
            gasto:g,
            alerts_created
        }
    }
    let m=path.match(/^\/api\/gastos\/(\d+)(?:\/edit)?$/);
    if(m){
        const id=Number(m[1]),
        i=localDB.gastos.findIndex(g=>Number(g.id)===id);
        if(method==='DELETE'){
            if(i>=0)localDB.gastos.splice(i,
            1);
            persist();
            return {
                gastos:localDB.gastos
            }
        }
        if(method==='POST'){
            if(i<0)throw Error('No se encontró el movimiento.');
            const movementType=body.tipo==='ingreso'?'ingreso':'gasto';
            localDB.gastos[i]={
                ...localDB.gastos[i],
                monto:Number(body.monto),
                tipo:movementType,
                categoria:normalizeMovementCategory(movementType,body.categoria),
                descripcion:String(body.descripcion||'').trim(),
                fecha:String(body.fecha)
            }
            ;
            if(!(localDB.gastos[i].monto>0)||!localDB.gastos[i].descripcion)throw Error('Revisa el monto y la descripción.');
            const alerts_created=localDB.gastos[i].tipo==='gasto'?makeLimitAlerts():[];
            persist();
            return {
                gasto:localDB.gastos[i],
                alerts_created
            }
        }
    }
    if(path==='/api/config'&&method==='POST'){
        localDB.config={
            ...localDB.config,
            ...body,
            limites_categoria_mensuales:body.limites_categoria_mensuales||localDB.config.limites_categoria_mensuales||{}
        }
        ;
        persist();
        const alerts_created=makeLimitAlerts();
        return {
            config:localDB.config,
            alerts:localDB.alerts,
            notifications:localDB.notifications,
            alerts_created
        }
    }
    if(path==='/api/budgets'&&method==='POST'){
        const mensual=Math.max(0,
        Number(body.mensual)||0),
        categorias={
        }
        ;
        for(const [k,
        v] of Object.entries(body.categorias||{
        }
        ))categorias[k]=Math.max(0,
        Number(v)||0);
        localDB.presupuestos={
            mensual,
            categorias
        }
        ;
        persist();
        return localDB.presupuestos
    }
    if(path==='/api/goals'&&method==='POST'){
        const name=String(body.nombre||'').trim(),
        objetivo=Number(body.objetivo),
        ahorrado=Number(body.ahorrado)||0;
        if(name.length<2||!(objetivo>0)||ahorrado<0)throw Error('Revisa el nombre y los montos de la meta.');
        const initial=Math.min(ahorrado,
        objetivo);
        const goal={
            id:Date.now(),
            nombre:name,
            objetivo,
            ahorrado:initial,
            fecha:String(body.fecha||''),
            aportes:initial>0?[{
                monto:initial,
                fecha:todayISO(),
                tipo:'inicial'
            }
            ]:[]
        }
        ;
        localDB.metas.push(goal);
        persist();
        return {
            metas:localDB.metas
        }
    }
    let gm=path.match(/^\/api\/goals\/(\d+)$/);
    if(gm){
        const idx=localDB.metas.findIndex(g=>g.id===Number(gm[1]));
        if(idx<0)throw Error('No se encontró la meta.');
        if(method==='PUT'){
            const goal=localDB.metas[idx],name=String(body.nombre||'').trim(),objetivo=Number(body.objetivo);
            if(name.length<2||!(objetivo>0))throw Error('Revisa el nombre y el monto objetivo de la meta.');
            if(objetivo<Number(goal.ahorrado||0))throw Error('El objetivo no puede ser menor que el ahorro acumulado.');
            goal.nombre=name;goal.objetivo=objetivo;goal.fecha=String(body.fecha||'');persist();return {metas:localDB.metas}
        }
        if(method==='DELETE'){
            localDB.metas.splice(idx,
            1);
            persist();
            return {
                metas:localDB.metas
            }
        }
        if(method==='POST'){
            const aporte=Number(body.aporte);
            if(!(aporte>0))throw Error('El aporte debe ser mayor que cero.');
            const goal=localDB.metas[idx];
            goal.aportes=Array.isArray(goal.aportes)?goal.aportes:[];
            const aplicado=Math.min(aporte,
            Math.max(0,
            Number(goal.objetivo)-Number(goal.ahorrado)));
            if(aplicado<=0)throw Error('La meta ya alcanzó su objetivo.');
            goal.ahorrado=Number(goal.ahorrado)+aplicado;
            goal.aportes.push({
                monto:aplicado,
                fecha:todayISO(),
                tipo:'aporte'
            }
            );
            persist();
            return {
                metas:localDB.metas
            }
        }
    }
    if(path.startsWith('/api/alerts/')&&method==='DELETE'){
        const id=Number(path.split('/').pop());
        if(localDB.alerts[id])localDB.alerts[id].eliminada=true;
        persist();
        return {
            gastos:localDB.gastos,
            categories:[],
            config:localDB.config,
            alerts:localDB.alerts,
            dashboard:calcDashboard()
        }
    }
    if(path==='/api/pending'&&method==='POST'){
        const persona=String(body.persona||'').trim(),monto=Number(body.monto),concepto=String(body.concepto||'').trim();
        if(persona.length<2||!(monto>0))throw Error('Escribe el nombre de la persona y un monto mayor que cero.');
        const pending={id:Date.now(),persona,concepto,monto,abonado:0,fecha:String(body.fecha||todayISO()),fechaVencimiento:String(body.fechaVencimiento||''),notas:String(body.notas||'').trim(),pagos:[]};
        localDB.pendientes=Array.isArray(localDB.pendientes)?localDB.pendientes:[];localDB.pendientes.push(pending);persist();return {pendientes:localDB.pendientes}
    }
    let pm=path.match(/^\/api\/pending\/(\d+)$/);
    if(pm){
        const idx=(localDB.pendientes||[]).findIndex(x=>Number(x.id)===Number(pm[1]));
        if(idx<0)throw Error('No se encontró el saldo pendiente.');
        if(method==='PUT'){
            const item=localDB.pendientes[idx],persona=String(body.persona||'').trim(),monto=Number(body.monto),abonado=Number(item.abonado||0);
            if(persona.length<2||!(monto>0))throw Error('Escribe el nombre de la persona y un monto mayor que cero.');
            if(monto<abonado)throw Error(`El monto no puede ser menor a lo ya abonado (${money(abonado)}).`);
            item.persona=persona;item.monto=monto;item.concepto=String(body.concepto||'').trim();item.fechaVencimiento=String(body.fechaVencimiento||'');item.notas=String(body.notas||'').trim();persist();return {pendientes:localDB.pendientes}
        }
        if(method==='DELETE'){localDB.pendientes.splice(idx,1);persist();return {pendientes:localDB.pendientes}}
        if(method==='POST'){
            const item=localDB.pendientes[idx],due=Math.max(0,Number(item.monto)-Number(item.abonado||0)),abono=Number(body.abono);
            if(!(abono>0)||abono>due)throw Error(`El abono debe ser mayor que cero y no superar ${money(due)}.`);
            item.abonado=Number(item.abonado||0)+abono;item.pagos=Array.isArray(item.pagos)?item.pagos:[];item.pagos.push({monto:abono,fecha:todayISO()});persist();return {pendientes:localDB.pendientes}
        }
    }
    if(path==='/api/debts'&&method==='POST'){
        const persona=String(body.persona||'').trim(),monto=Number(body.monto),concepto=String(body.concepto||'').trim();
        if(persona.length<2||!(monto>0))throw Error('Escribe a quién debes y un monto mayor que cero.');
        const debt={id:Date.now(),persona,concepto,monto,abonado:0,fecha:String(body.fecha||todayISO()),fechaVencimiento:String(body.fechaVencimiento||''),notas:String(body.notas||'').trim(),pagos:[]};
        localDB.deudas=Array.isArray(localDB.deudas)?localDB.deudas:[];localDB.deudas.push(debt);persist();return {deudas:localDB.deudas}
    }
    let dm=path.match(/^\/api\/debts\/(\d+)$/);
    if(dm){
        localDB.deudas=Array.isArray(localDB.deudas)?localDB.deudas:[];
        const idx=localDB.deudas.findIndex(x=>Number(x.id)===Number(dm[1]));
        if(idx<0)throw Error('No se encontró la deuda.');
        if(method==='PUT'){
            const item=localDB.deudas[idx],persona=String(body.persona||'').trim(),monto=Number(body.monto),abonado=Number(item.abonado||0);
            if(persona.length<2||!(monto>0))throw Error('Escribe a quién debes y un monto mayor que cero.');
            if(monto<abonado)throw Error(`El monto no puede ser menor a lo ya abonado (${money(abonado)}).`);
            item.persona=persona;item.monto=monto;item.concepto=String(body.concepto||'').trim();item.fechaVencimiento=String(body.fechaVencimiento||'');item.notas=String(body.notas||'').trim();persist();return {deudas:localDB.deudas}
        }
        if(method==='DELETE'){localDB.deudas.splice(idx,1);persist();return {deudas:localDB.deudas}}
        if(method==='POST'){
            const item=localDB.deudas[idx],due=Math.max(0,Number(item.monto)-Number(item.abonado||0)),abono=Number(body.abono);
            if(!(abono>0)||abono>due)throw Error(`El abono debe ser mayor que cero y no superar ${money(due)}.`);
            item.abonado=Number(item.abonado||0)+abono;item.pagos=Array.isArray(item.pagos)?item.pagos:[];item.pagos.push({monto:abono,fecha:todayISO()});persist();return {deudas:localDB.deudas}
        }
    }
    if(path==='/api/export-report')return {
        filename:`reporte_${body.type||'diario'}_${todayISO()}.json`,
        report:reportData(body.type||'daily')
    }
    ;
    if(path==='/api/import'&&method==='POST'){
        if(!Array.isArray(body.gastos))throw Error('El respaldo no contiene movimientos válidos.');
        localDB.gastos=body.gastos.map((g,
        i)=>({
            ...g,
            id:Number(g.id)||i+1,
            monto:Number(g.monto),
            tipo:g.tipo==='ingreso'?'ingreso':'gasto'
        }
        )).filter(g=>g.monto>0&&g.descripcion&&g.fecha);
        if(body.config)localDB.config={
            ...DEFAULT_CONFIG,
            ...body.config,
            fecha_inicio_control:body.config.fecha_inicio_control||TRACKING_START_DEFAULT
        }
        ;
        if(Array.isArray(body.alerts))localDB.alerts=body.alerts;
        if(Array.isArray(body.notifications))localDB.notifications=body.notifications;
        if(body.presupuestos)localDB.presupuestos=body.presupuestos;
        if(Array.isArray(body.metas))localDB.metas=body.metas;
        if(Array.isArray(body.pendientes))localDB.pendientes=body.pendientes;
        if(Array.isArray(body.deudas))localDB.deudas=body.deudas;else localDB.deudas=[];
        if(Array.isArray(body.cierres))localDB.cierres=body.cierres;
        persist();
        return {
            gastos:localDB.gastos,
            categories:[],
            config:localDB.config,
            alerts:localDB.alerts,
            notifications:localDB.notifications||[],
            dashboard:calcDashboard(),
            presupuestos:localDB.presupuestos,
            metas:localDB.metas,
            cierres:localDB.cierres,
            pendientes:localDB.pendientes||[],
            deudas:localDB.deudas||[],
        }
    }
    throw Error('Acción no disponible en esta versión local.')
}

async function api(url,opts={}){
    const movementTimesUpdated=backfillMovementRegistrationTimes();
    const method=(opts.method||'GET').toUpperCase();
    const result=await apiLocal(url,opts);
    if(method!=='GET'||result.alerts_created?.length||movementTimesUpdated)await flushBrowserWrites();
    return result
}
