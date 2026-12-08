function switchView(view){
    state.view=view;
    $$('.view').forEach(v=>v.classList.toggle('active',
    v.id===`view-${view}`));
    $$('.nav-link').forEach(b=>b.classList.toggle('active',
    b.dataset.view===view));
    const names={
        dashboard:'Resumen general',
        transactions:'Movimientos',
        reports:'Reportes',
        'spending-habits':'Hábitos de gasto',
        'monthly-close':'Cierre mensual',
        budgets:'Presupuestos',
        goals:'Metas de ahorro',
        alerts:'Límites y alertas',
        notifications:'Notificaciones',
        profile:'Mi perfil'
    }
    ;
    $('#crumb').textContent=names[view]||'Resumen general';
    $('#sidebar').classList.remove('open');
    if(view==='reports')renderReport();
    if(view==='spending-habits')renderSpendingHabits();
    if(view==='transactions'){
        renderTransactions();
        renderRecurrentes();
    }
    if(view==='budgets')renderBudgets();
    if(view==='goals')renderGoals();
    if(view==='alerts'){renderSettings();renderAlerts()}
    if(view==='profile')renderProfile();
    if(view==='notifications')renderNotifications();
    if(view==='monthly-close')renderMonthlyClose();
    window.scrollTo({
        top:0,
        behavior:'smooth'
    }
    )
}
function openModal(g=null){
    state.editing=g?g.id:null;
    $('#modalTitle').textContent=g?`Editar ${g.tipo==='ingreso'?'ingreso':'gasto'}`:'Registrar movimiento';
    $('#saveExpense').textContent=g?'Guardar cambios':'Guardar movimiento';
    $('#movementTypeInput').value=g?.tipo||'gasto';
    $('#movementTypeInput').disabled=!!g;
    $('#amountInput').value=g?g.monto:'';
    $('#paymentStatusInput').value=g?.estadoPago||'pago';
    $('#dateInput').value=g?.fecha||todayISO();
    populateExpenseCategories(g?.categoria||'');
    syncCategoryForMovement();
    $('#descriptionInput').value=g?.descripcion||'';
    $('#expenseModal').hidden=false;
    setTimeout(()=>$('#amountInput').focus(),
    60)
}
function hideFieldSuggestionMenu(inputId){
    const input=$(`#${inputId}`),menu=$(`#${inputId==='amountInput'?'amountSuggestionMenu':'descriptionSuggestionMenu'}`);
    if(menu)menu.hidden=true;
    if(input)input.setAttribute('aria-expanded','false')
}
function hideAllFieldSuggestionMenus(){
    hideFieldSuggestionMenu('amountInput');
    hideFieldSuggestionMenu('descriptionInput')
}
function fieldSuggestionOptions(inputId){
    const income=$('#movementTypeInput').value==='ingreso';
    if(inputId==='amountInput'&&income&&todayISO()>=FEATURE_EFFECTIVE_DATE)return INCOME_AMOUNT_PRESETS;
    if(inputId==='descriptionInput'&&!income&&$('#categoryInput').value==='Comida'){
        return [{value:'empanada & Jugos',label:'Desayuno',detail:'empanada & Jugos'}]
    }
    return []
}
function renderFieldSuggestionMenu(inputId){
    const input=$(`#${inputId}`),menu=$(`#${inputId==='amountInput'?'amountSuggestionMenu':'descriptionSuggestionMenu'}`),options=fieldSuggestionOptions(inputId);
    if(!input||!menu)return;
    input.setAttribute('aria-autocomplete',options.length?'list':'none');
    const query=input.value.trim().toLocaleLowerCase('es-CO'),matches=options.filter(option=>!query||`${option.label} ${option.value} ${option.detail||''}`.toLocaleLowerCase('es-CO').includes(query));
    if(!matches.length){hideFieldSuggestionMenu(inputId);return}
    const amount=inputId==='amountInput',heading=amount?'Montos frecuentes':$('#movementTypeInput').value==='ingreso'?'Personas sugeridas':'Desayuno',hint=amount?'Elige un valor':'Toca una opción para completar';
    menu.innerHTML=`<div class="field-suggestion-heading"><span>${heading}</span><small>${hint}</small></div><div class="field-suggestion-options${amount?' amount-suggestion-options':''}">${matches.map(option=>`<button type="button" class="field-suggestion-option${amount?' amount-suggestion-option':''}" role="option" data-suggestion-value="${esc(option.value)}" aria-label="Usar ${esc(option.detail?`${option.label}: ${option.detail}`:option.label)}">${amount?`<span class="suggestion-currency">$</span><strong>${esc(option.label)}</strong><span class="suggestion-chevron">＋</span>`:`<span class="suggestion-option-copy"><strong>${esc(option.label)}</strong>${option.detail?`<small>${esc(option.detail)}</small>`:''}</span><span class="suggestion-chevron">↗</span>`}</button>`).join('')}</div>`;
    menu.hidden=false;
    input.setAttribute('aria-expanded','true')
}
function initFieldSuggestionMenus(){
    const pairs=[['amountInput','amountSuggestionMenu'],['descriptionInput','descriptionSuggestionMenu']];
    pairs.forEach(([inputId,menuId])=>{
        const input=$(`#${inputId}`),menu=$(`#${menuId}`);
        input.addEventListener('focus',()=>renderFieldSuggestionMenu(inputId));
        input.addEventListener('click',()=>renderFieldSuggestionMenu(inputId));
        input.addEventListener('input',()=>renderFieldSuggestionMenu(inputId));
        input.addEventListener('keydown',event=>{
            if(event.key==='ArrowDown'&&!menu.hidden){event.preventDefault();menu.querySelector('button')?.focus()}
            if(event.key==='Escape'&&!menu.hidden){event.preventDefault();event.stopPropagation();hideFieldSuggestionMenu(inputId)}
        });
        menu.addEventListener('click',event=>{
            const option=event.target.closest('[data-suggestion-value]');
            if(!option)return;
            input.value=option.dataset.suggestionValue;
            hideFieldSuggestionMenu(inputId);
            input.focus()
        });
        menu.addEventListener('keydown',event=>{
            if(event.key==='Escape'){event.preventDefault();event.stopPropagation();hideFieldSuggestionMenu(inputId);input.focus();return}
            if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
            const options=[...menu.querySelectorAll('button')],current=options.indexOf(document.activeElement),step=event.key==='ArrowDown'?1:-1;
            event.preventDefault();options[(current+step+options.length)%options.length]?.focus()
        })
    });
    $('#categoryInput').addEventListener('change',()=>{
        if(document.activeElement===$('#descriptionInput'))renderFieldSuggestionMenu('descriptionInput')
    });
    document.addEventListener('click',event=>{
        if(!event.target.closest('.field-suggestion-anchor'))hideAllFieldSuggestionMenus()
    })
}
function populateExpenseCategories(selected=''){
    if($('#movementTypeInput').value==='ingreso'){
        const categories=selected&&!INCOME_PEOPLE.includes(selected)?[selected,...INCOME_PEOPLE]:INCOME_PEOPLE;
        $('#categoryInput').innerHTML='<option value="">Selecciona una persona</option>'+categories.map(category=>`<option value="${esc(category)}">${esc(category==='Ingreso'?'Ingreso general':category)}</option>`).join('');
        $('#categoryInput').value=categories.includes(selected)?selected:'';
        return
    }
    const effective=todayISO()>=FEATURE_EFFECTIVE_DATE,
    categories=[...new Set([...state.categories,...state.gastos.filter(g=>g.tipo!=='ingreso').map(g=>g.categoria)])]
    .filter(category=>!isIncomeCategory(category)&&!INCOME_PEOPLE.includes(category)&&(category!=='Mama'||effective));
    if(!categories.length)categories.push('Otros');
    $('#categoryInput').innerHTML=categories.map(category=>`<option value="${esc(category)}">${esc(category)}</option>`).join('');
    $('#categoryInput').value=categories.includes(selected)?selected:categories[0]
}
function syncCategoryForMovement(){
    const isIncome=$('#movementTypeInput').value==='ingreso';
    const selected=$('#categoryInput').value,
    category=isIncome?(INCOME_PEOPLE.includes(selected)||isIncomeCategory(selected)?selected:''):(isIncomeCategory(selected)?'':selected);
    $('#categoryFieldWrap').hidden=false;
    $('#categoryFieldLabel').innerHTML=isIncome?'Persona <span>*</span>':'Categoría <span>*</span>';
    $('#descriptionInput').placeholder='Solo Descripción';
    $('#categoryInput').required=true;
    $('#paymentStatusField').hidden=!isIncome;
    $('#paymentStatusInput').required=isIncome;
    populateExpenseCategories(category);
    if(document.activeElement===$('#amountInput'))renderFieldSuggestionMenu('amountInput');
    if(document.activeElement===$('#descriptionInput'))renderFieldSuggestionMenu('descriptionInput')
}
function closeModal(){
    $('#expenseModal').hidden=true;
    state.editing=null;
    $('#movementTypeInput').disabled=false;
    $('#expenseForm').reset();
    hideAllFieldSuggestionMenus();
    syncCategoryForMovement()
}
function download(name,
content,
type='application/json;charset=utf-8'){
    const blob=new Blob([content],
    {
        type
    }
    );
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download=name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),
    1000)
}
function setDuckMotivation(){
    const messages=['Cada peso que cuidas hoy te acerca a una meta mañana.',
    '¡Buen trabajo! Llevar tus cuentas claras también es progreso.',
    'No se trata de gastar menos en todo, sino de elegir mejor.',
    'Pequeños hábitos, grandes metas: sigue llevando el control.',
    'Tu dinero tiene un plan cuando tú decides cómo usarlo.',
    'Celebra cada avance, incluso los ahorros pequeños.'];
    const el=document.getElementById('duckMotivation');
    if(el)el.textContent=messages[Math.floor(Math.random()*messages.length)]
}
function backup(){
    download(`respaldo_gastos_${todayISO()}.json`,
    JSON.stringify({
        app:'Gestor de Gastos - Edwin Ocampo',
        version:6,
        exportado:new Date().toISOString(),
        gastos:state.gastos,
        recurrentes:localDB.recurrentes||[],
        config:state.config,
        alerts:state.alerts,
        notifications:localDB.notifications||[],
        presupuestos:state.presupuestos,
        metas:state.metas,
        pendientes:localDB.pendientes||[],
        deudas:state.deudas||[],
        cierres:state.cierres
    }
    ,
    null,
    2));
    logNotificationAction('Respaldo descargado',
    'Se generó una copia de seguridad JSON.');
    return true
}
function showConfirm({
    title='Confirmar acción',
    message='',
    confirmText='Continuar',
    tone='normal'
}
={
}
){
    return new Promise(resolve=>{
        const modal=$('#actionConfirmModal');
        $('#actionConfirmTitle').textContent=title;
        $('#actionConfirmMessage').textContent=message;
        const yes=$('#actionConfirmYes'),
        no=$('#actionConfirmNo'),
        close=$('#actionConfirmClose');
        yes.textContent=confirmText;
        yes.classList.toggle('btn-danger',
        tone==='danger');
        yes.classList.toggle('btn-primary',
        tone!=='danger');
        modal.hidden=false;
        const finish=value=>{
            modal.hidden=true;
            yes.removeEventListener('click',
            onYes);
            no.removeEventListener('click',
            onNo);
            close.removeEventListener('click',
            onNo);
            modal.removeEventListener('click',
            onBackdrop);
            document.removeEventListener('keydown',
            onKey);
            resolve(value)
        }
        ;
        const onYes=()=>finish(true),
        onNo=()=>finish(false),
        onBackdrop=e=>{
            if(e.target===modal)finish(false)
        }
        ,
        onKey=e=>{
            if(e.key==='Escape')finish(false)
        }
        ;
        yes.addEventListener('click',
        onYes);
        no.addEventListener('click',
        onNo);
        close.addEventListener('click',
        onNo);
        modal.addEventListener('click',
        onBackdrop);
        document.addEventListener('keydown',
        onKey);
        no.focus()
    }
    )
}
