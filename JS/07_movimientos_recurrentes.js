function renderRecurrentes(){
    const items=Array.isArray(localDB.recurrentes)?localDB.recurrentes:[];
    const today=todayISO();
    const due=items.filter(r=>r.proximaFecha<=today);
    $('#recurringDueCount').textContent=`${due.length} ${due.length===1?'PENDIENTE':'PENDIENTES'}`;
    const cats=[...new Set([...state.categories,...items.map(r=>r.categoria),
    'Comida',
    'Transporte',
    'Hogar',
    'Servicios',
    'Educación',
    'Entretenimiento',
    'Salud',
    'Otros'])].filter(c=>!isIncomeCategory(c));
    $('#recurringCategory').innerHTML=cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');
    $('#recurringNextDate').value=$('#recurringNextDate').value||today;
    $('#recurringList').innerHTML=items.length?items.slice().sort((a,
    b)=>a.proximaFecha.localeCompare(b.proximaFecha)).map(r=>`<article class="recurring-item ${r.proximaFecha<=today?'is-due':''}"><div><b>${esc(r.nombre)}</b><small>${esc(r.categoria)} · ${r.frecuencia==='biweekly'?'Quincenal':r.frecuencia==='weekly'||r.frecuencia==='yearly'?'Frecuencia anterior':'Mensual'} · Próximo: ${fmtDate(r.proximaFecha)}</small></div><strong>${money(r.monto)}</strong><div class="recurring-item-actions"><button class="btn btn-outline" type="button" data-recurring-edit="${r.id}" aria-label="Editar ${esc(r.nombre)}">✎ Editar</button><button class="btn btn-primary" type="button" data-recurring-register="${r.id}">${r.proximaFecha<=today?'Registrar ahora':'Registrar gasto'}</button><button class="btn btn-soft" type="button" data-recurring-delete="${r.id}" aria-label="Eliminar gasto recurrente">Eliminar</button></div></article>`).join(''):'<p class="muted-small">Todavía no tienes gastos recurrentes programados.</p>';
}
function resetRecurringForm(){
    const form=$('#recurringForm');
    if(!form)return;
    form.reset();
    $('#recurringId').value='';
    $('#recurringNextDate').value=todayISO();
    $('#recurringSubmit').textContent='＋ Programar gasto';
    $('#cancelRecurringEdit').hidden=true;
    $('#recurringFormMode').textContent='NUEVO PAGO';
    form.classList.remove('is-editing');
}
function editRecurringItem(id){
    const item=(localDB.recurrentes||[]).find(r=>String(r.id)===String(id));
    if(!item)return;
    $('#recurringId').value=item.id;
    $('#recurringName').value=item.nombre;
    $('#recurringAmount').value=item.monto;
    $('#recurringCategory').value=item.categoria;
    $('#recurringFrequency').value=item.frecuencia||'monthly';
    $('#recurringNextDate').value=item.proximaFecha;
    $('#recurringSubmit').textContent='Guardar cambios';
    $('#cancelRecurringEdit').hidden=false;
    $('#recurringFormMode').textContent='EDITANDO PAGO';
    $('#recurringForm').classList.add('is-editing');
    $('#recurringForm').scrollIntoView({behavior:'smooth',block:'center'});
    $('#recurringName').focus({preventScroll:true});
}
function nextRecurringDate(date,
frequency){
    const d=new Date(date+'T12:00:00');
    if(frequency==='biweekly')d.setDate(d.getDate()+15);
    else if(frequency==='weekly')d.setDate(d.getDate()+7);
    else if(frequency==='yearly')d.setFullYear(d.getFullYear()+1);
    else{
        const day=d.getDate();
        d.setDate(1);
        d.setMonth(d.getMonth()+1);
        const last=new Date(d.getFullYear(),
        d.getMonth()+1,
        0).getDate();
        d.setDate(Math.min(day,
        last));
    }
    return iso(d)
}
function renderTransactions(){
    const q=($('#searchInput')?.value||'').toLowerCase().trim(),
    selectedCategory=$('#categoryFilter')?.value||'',
    month=$('#monthFilter')?.value||'',
    kind=$('#typeFilter')?.value||'',
    incomeNames=INCOME_PEOPLE,
    incomeSourceName=g=>{
        const category=normalizeMovementText(g.categoria||''),description=normalizeMovementText(g.descripcion||'');
        return incomeNames.find(name=>normalizeMovementText(name)===category)||incomeNames.find(name=>description===normalizeMovementText(name)||description.startsWith(`${normalizeMovementText(name)} `)||description.startsWith(`pago recibido de ${normalizeMovementText(name)}`))||''
    },
    statusFilter=$('#paymentStatusFilter');
    if(statusFilter){statusFilter.hidden=kind==='gasto';if(kind==='gasto')statusFilter.value=''}
    const status=statusFilter?.value||'',
    selectedIncomeName=selectedCategory.startsWith('income:')?selectedCategory.slice(7):'',
    cat=(kind==='ingreso'&&!selectedIncomeName||kind==='gasto'&&selectedIncomeName)?'':selectedCategory,
    incomeName=cat.startsWith('income:')?cat.slice(7):'';
    const categoryMatches=g=>!cat?true:incomeName?g.tipo==='ingreso'&&incomeSourceName(g)===incomeName:g.tipo!=='ingreso'&&g.categoria===cat,
    showIncomeStatus=kind!=='gasto';
    $('#incomeStatusHeader').hidden=!showIncomeStatus;
    $('#allRows').classList.toggle('expenses-only',!showIncomeStatus);
    let items=[...state.gastos].filter(g=>(!q||`${g.descripcion} ${g.categoria} ${g.fecha}`.toLowerCase().includes(q))&&categoryMatches(g)&&(!month||g.fecha.startsWith(month))&&(!kind||(g.tipo||'gasto')===kind)&&(!status||(g.tipo==='ingreso'&&(g.estadoPago||'pago')===status))).sort((a,
    b)=>b.fecha.localeCompare(a.fecha)||b.id-a.id);
    $('#resultCount').textContent=`${items.length} ${items.length===1?'registro':'registros'}`;
    $('#tableFootCount').textContent=`${items.length} registros`;
    $('#visibleTotalLabel').textContent=incomeName?`Total recibido de ${incomeName}`:kind==='ingreso'?'Total de ingresos':'Total visible';
    $('#visibleTotal').textContent=money(items.filter(g=>isCountedMovement(g)).reduce((s,
    g)=>s+(g.tipo==='ingreso'?Number(g.monto):-Number(g.monto)),
    0));
    $('#allRows').innerHTML=items.length?items.map(g=>`<tr><td>${g.id}</td><td><div class="expense-description"><span class="expense-icon">${catIcons[g.categoria]||'◇'}</span><div>${esc(g.descripcion)}</div></div></td><td>${g.tipo==='ingreso'?`<span class="category-chip">${esc(incomeSourceName(g)||'Ingreso')}</span> <small class="movement-kind income-value">Ingreso</small>`:`<span class="category-chip">${esc(g.categoria)}</span><small class="movement-kind">Gasto</small>`}</td><td class="movement-status-cell">${g.tipo==='ingreso'?`<select class="movement-status-select" data-movement-status="${g.id}" data-state="${g.estadoPago||'pago'}" aria-label="Estado del ingreso ${esc(g.descripcion)}"><option value="pago"${(g.estadoPago||'pago')==='pago'?' selected':''}>Pago</option><option value="pendiente"${g.estadoPago==='pendiente'?' selected':''}>Pendiente</option></select>`:'<span class="movement-no-status" aria-label="Sin estado para gastos">—</span>'}</td><td>${movementDateLabel(g)}${g.fecha<trackingStart()?'<small class="movement-kind historical-movement">Histórico · no cuenta</small>':''}</td><td class="align-right amount-cell ${g.tipo==='ingreso'?'income-value':'expense-value'} ${g.fecha<trackingStart()?'historical-amount':''}">${g.tipo==='ingreso'?'+':'−'} ${money(g.monto)}</td><td><div class="action-buttons"><button class="icon-btn" title="Editar gasto" data-edit="${g.id}">✎</button><button class="icon-btn delete" title="Eliminar gasto" data-delete="${g.id}">×</button></div></td></tr>`).join(''):emptyRow(showIncomeStatus?7:6,
    'No hay movimientos que coincidan con los filtros.');
    const expenseCategories=[...new Set([...state.categories,...state.gastos.filter(g=>g.tipo!=='ingreso').map(g=>g.categoria)])].filter(c=>!isIncomeCategory(c));
    let categoryOptions=`<option value="">${kind==='ingreso'?'Todos los ingresos':'Todas las categorías'}</option>`;
    if(kind!=='ingreso')categoryOptions+='<optgroup label="Categorías de gastos">'+expenseCategories.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')+'</optgroup>';
    if(kind!=='gasto')categoryOptions+='<optgroup label="Ingresos por persona">'+incomeNames.map(name=>`<option value="income:${esc(name)}">${esc(name)}</option>`).join('')+'</optgroup>';
    $('#categoryFilter').innerHTML=categoryOptions;
    $('#categoryFilter').value=cat;
    if($('#typeFilter'))$('#typeFilter').value=kind;
    const months=[...new Set(state.gastos.map(g=>g.fecha.slice(0,
    7)))].sort().reverse();
    const monthKeep=month;
    const days=[...new Set(state.gastos.map(g=>g.fecha))].sort().reverse();
    const monthOptions=months.map(m=>{
        const [y,
        mo]=m.split('-').map(Number);
        return `<option value="${m}">${new Date(y,mo-1,1).toLocaleDateString('es-CO',{month:'long',year:'numeric'})}</option>`
    }).join('');
    const dayOptions=days.map(date=>{
        const [y,
        mo,
        d]=date.split('-').map(Number);
        const label=new Date(y,mo-1,d,12).toLocaleDateString('es-CO',{weekday:'short',day:'2-digit',month:'long',year:'numeric'});
        return `<option value="${date}">${label}</option>`
    }).join('');
    $('#monthFilter').innerHTML='<option value="">Todas las fechas</option><optgroup label="Por mes">'+monthOptions+'</optgroup><optgroup label="Día específico">'+dayOptions+'</optgroup>';
    $('#monthFilter').value=monthKeep
}
