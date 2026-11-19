function setGoalEditor(goal=null){
    const form=$('#goalForm');form.reset();
    const editing=!!goal;
    $('#goalId').value=editing?String(goal.id):'';
    $('#goalName').value=editing?goal.nombre||'':'';
    $('#goalTarget').value=editing?Number(goal.objetivo)||'':'';
    $('#goalDate').value=editing?goal.fecha||'':'';
    $('#goalSaved').value='0';
    $('#goalInitialField').hidden=editing;
    form.classList.toggle('is-editing',editing);
    $('#goalSubmitButton').textContent=editing?'✓ Guardar cambios':'＋ Crear meta';
    $('#goalCancelEdit').hidden=!editing;
    if(editing)form.scrollIntoView({behavior:'smooth',block:'nearest'})
}
function setPendingEditor(item=null){
    const form=$('#pendingForm');form.reset();
    const editing=!!item;
    $('#pendingId').value=editing?String(item.id):'';
    $('#pendingPerson').value=editing?item.persona||'':'';
    $('#pendingAmount').value=editing?Number(item.monto)||'':'';
    $('#pendingConcept').value=editing?item.concepto||'':'';
    $('#pendingDueDate').value=editing?item.fechaVencimiento||'':'';
    $('#pendingNotes').value=editing?item.notas||'':'';
    $('#pendingSubmitButton').textContent=editing?'✓ Guardar cambios':'＋ Registrar saldo pendiente';
    $('#pendingCancelEdit').hidden=!editing;
    if(editing)form.scrollIntoView({behavior:'smooth',block:'nearest'})
}
function setDebtEditor(item=null){
    const form=$('#debtForm');form.reset();
    const editing=!!item;
    $('#debtId').value=editing?String(item.id):'';
    $('#debtPerson').value=editing?item.persona||'':'';
    $('#debtAmount').value=editing?Number(item.monto)||'':'';
    $('#debtConcept').value=editing?item.concepto||'':'';
    $('#debtDueDate').value=editing?item.fechaVencimiento||'':'';
    $('#debtNotes').value=editing?item.notas||'':'';
    $('#debtSubmitButton').textContent=editing?'✓ Guardar cambios':'＋ Registrar deuda';
    $('#debtCancelEdit').hidden=!editing;
    if(editing)form.scrollIntoView({behavior:'smooth',block:'nearest'})
}
async function init(){
    setDuckMotivation();
    try{
        if(!await setupAuth())return;
        await refresh();
        if($('#recurringNextDate'))$('#recurringNextDate').value=todayISO();
        if($('#recurringList'))renderRecurrentes();
        const d=new Date();
        $('#todayLabel').textContent=d.toLocaleDateString('es-CO',
        {
            weekday:'short',
            day:'numeric',
            month:'short',
            year:'numeric'
        }
        );
        $$('[data-view]').forEach(b=>b.addEventListener('click',
        ()=>switchView(b.dataset.view)));
        $$('[data-goto]').forEach(b=>b.addEventListener('click',
        ()=>switchView(b.dataset.goto)));
        $('#addFromDash').onclick=$('#addFromList').onclick=()=>openModal();
        $('#closeModal').onclick=$('#cancelModal').onclick=closeModal;
        $('#expenseModal').addEventListener('click',
        e=>{
            if(e.target===$('#expenseModal'))closeModal()
        }
        );
        document.addEventListener('keydown',
        e=>{
            if(e.key==='Escape')closeModal()
        }
        );
        $('#mobileMenu').onclick=()=>$('#sidebar').classList.toggle('open');
        $('#movementTypeInput').addEventListener('change',
        syncCategoryForMovement);
        $('#recurringForm').addEventListener('submit',
        e=>{
            e.preventDefault();
            const editId=$('#recurringId').value;
            const item={
                nombre:$('#recurringName').value.trim(),
                monto:Number($('#recurringAmount').value),
                categoria:$('#recurringCategory').value,
                frecuencia:$('#recurringFrequency').value,
                proximaFecha:$('#recurringNextDate').value
            }
            ;
            if(!item.nombre||!(item.monto>0)||!/^\d{4}-\d{2}-\d{2}$/.test(item.proximaFecha)){
                toast('Revisa el concepto, monto y próxima fecha.',
                'error');
                return
            }
            localDB.recurrentes=Array.isArray(localDB.recurrentes)?localDB.recurrentes:[];
            if(editId){
                const index=localDB.recurrentes.findIndex(r=>String(r.id)===editId);
                if(index<0){
                    toast('No encontré ese pago recurrente. Actualiza la lista e inténtalo de nuevo.','error');
                    resetRecurringForm();
                    return
                }
                item.id=localDB.recurrentes[index].id;
                localDB.recurrentes[index]={...localDB.recurrentes[index],...item};
            }else{
                item.id=Date.now();
                localDB.recurrentes.push(item);
            }
            persist();
            resetRecurringForm();
            renderRecurrentes();
            if(editId){
                logNotificationAction('Pago recurrente actualizado',`${item.nombre} · ${money(item.monto)}.`);
                toast('Cambios del pago recurrente guardados.');
            }else{
                logNotificationAction('Gasto recurrente programado',`${item.nombre} · ${money(item.monto)}.`);
                toast('Gasto recurrente programado.');
            }
        }
        );
        $('#cancelRecurringEdit').addEventListener('click',resetRecurringForm);
        $('#recurringList').addEventListener('click',
        async e=>{
            const register=e.target.closest('[data-recurring-register]'),
            edit=e.target.closest('[data-recurring-edit]'),
            del=e.target.closest('[data-recurring-delete]');
            if(edit){
                editRecurringItem(edit.dataset.recurringEdit);
                return
            }
            if(del){
                if($('#recurringId').value===del.dataset.recurringDelete)resetRecurringForm();
                localDB.recurrentes=(localDB.recurrentes||[]).filter(r=>String(r.id)!==del.dataset.recurringDelete);
                persist();
                renderRecurrentes();
                toast('Gasto recurrente eliminado.');
                return
            }
            if(register){
                const r=(localDB.recurrentes||[]).find(x=>String(x.id)===register.dataset.recurringRegister);
                if(!r)return;
                try{
                    await api('/api/gastos',
                    {
                        method:'POST',
                        body:JSON.stringify({
                            monto:r.monto,
                            tipo:'gasto',
                            categoria:r.categoria,
                            fecha:todayISO(),
                            descripcion:r.nombre
                        }
                        )
                    }
                    );
                    r.proximaFecha=nextRecurringDate(r.proximaFecha,
                    r.frecuencia);
                    persist();
                    await refresh();
                    renderRecurrentes();
                    logNotificationAction('Gasto recurrente registrado',
                    `${r.nombre} · ${money(r.monto)}.`);
                    toast('Gasto registrado y próxima fecha actualizada.')
                }
                catch(err){
                    toast(err.message,
                    'error')
                }
            }
        }
        );
        $('#searchInput').addEventListener('input',
        renderTransactions);
        $('#categoryFilter').addEventListener('change',
        renderTransactions);
        $('#monthFilter').addEventListener('change',
        renderTransactions);
        if($('#typeFilter'))$('#typeFilter').addEventListener('change',
        renderTransactions);
        $('#clearFilters').onclick=()=>{
            $('#searchInput').value='';
            $('#categoryFilter').value='';
            $('#monthFilter').value='';
            if($('#typeFilter'))$('#typeFilter').value='';
            renderTransactions()
        }
        ;
        $('#allRows').addEventListener('click',
        async e=>{
            const edit=e.target.closest('[data-edit]'),
            del=e.target.closest('[data-delete]');
            if(edit){
                const g=state.gastos.find(x=>x.id===Number(edit.dataset.edit));
                if(g)openModal(g)
            }
            if(del){
                const g=state.gastos.find(x=>x.id===Number(del.dataset.delete));
                if(g&&confirm(`¿Eliminar el gasto “${g.descripcion}” por ${money(g.monto)}? Esta acción no se puede deshacer.`)){
                    try{
                        setData(await api('/api/gastos/'+g.id,
                        {
                            method:'DELETE'
                        }
                        ));
                        await refresh();
                        logNotificationAction('Movimiento eliminado',
                        `${g.descripcion} · ${money(g.monto)}.`,
                        'warning');
                        toast('Gasto eliminado correctamente.')
                    }
                    catch(err){
                        toast(err.message,
                        'error')
                    }
                }
            }
        }
        );
        $('#expenseForm').addEventListener('submit',
        async e=>{
            e.preventDefault();
            const payload={
                monto:$('#amountInput').value,
                tipo:$('#movementTypeInput').value,
                categoria:$('#movementTypeInput').value==='ingreso'?'Ingreso':$('#categoryInput').value,
                fecha:$('#dateInput').value,
                descripcion:$('#descriptionInput').value.trim()
            }
            ;
            try{
                const endpoint=state.editing?`/api/gastos/${state.editing}/edit`:'/api/gastos';
                const result=await api(endpoint,
                {
                    method:'POST',
                    body:JSON.stringify(payload)
                }
                );
                closeModal();
                await refresh();
                if(state.view==='reports')await renderReport();
                toast(state.editing?'Movimiento actualizado.':'Movimiento registrado correctamente.');
                logNotificationAction(state.editing?'Movimiento actualizado':'Movimiento registrado',
                `${payload.tipo==='ingreso'?'Ingreso':'Gasto'}: ${payload.descripcion} · ${money(payload.monto)}.`);
                if(result.alerts_created?.length)toast(`Se generaron ${result.alerts_created.length} alerta(s) de gasto.`,
                'error')
            }
            catch(err){
                toast(err.message,
                'error')
            }
        }
        );
        $$('[data-report]').forEach(b=>b.addEventListener('click',
        ()=>{
            state.report=b.dataset.report;
            $$('[data-report]').forEach(x=>x.classList.toggle('active',
            x===b));
            renderReport()
        }
        ));
        $('#budgetForm').addEventListener('submit',
        async e=>{
            e.preventDefault();
            const categorias={
            }
            ;
            $$('[data-budget-cat]').forEach(i=>categorias[i.dataset.budgetCat]=Number(i.value)||0);
            try{
                state.presupuestos=await api('/api/budgets',
                {
                    method:'POST',
                    body:JSON.stringify({
                        mensual:Number($('#monthlyBudget').value)||0,
                        categorias
                    }
                    )
                }
                );
                renderBudgets();
                renderDashboard();
                logNotificationAction('Presupuestos actualizados',
                'Se guardaron los límites mensuales y por categoría.');
                toast('Presupuestos guardados.')
            }
            catch(err){
                toast(err.message,
                'error')
            }
        }
        );
        $('#goalForm').addEventListener('submit',async e=>{
            e.preventDefault();
            const goalId=Number($('#goalId').value)||0,
            goalName=$('#goalName').value.trim(),
            goalTarget=Number($('#goalTarget').value)||0,
            openingSavings=Number($('#goalSaved').value)||0;
            try{
                const r=await api(goalId?'/api/goals/'+goalId:'/api/goals',{
                    method:goalId?'PUT':'POST',
                    body:JSON.stringify({nombre:goalName,objetivo:goalTarget,ahorrado:openingSavings,fecha:$('#goalDate').value})
                });
                state.metas=r.metas;
                setGoalEditor();
                renderGoals();
                if(goalId){
                    logNotificationAction('Meta de ahorro actualizada',goalName+' · Objetivo: '+money(goalTarget)+'.');
                    toast('Meta de ahorro actualizada.')
                }else{
                    const startingSavings=Math.min(openingSavings,goalTarget);
                    logNotificationAction('Meta de ahorro creada',goalName+' · Objetivo: '+money(goalTarget)+' · Ahorro inicial: '+money(startingSavings)+'.');
                    if(goalTarget>0&&startingSavings>=goalTarget)logNotificationAction('Meta de ahorro completada',goalName+' · Ahorrado: '+money(startingSavings)+' de '+money(goalTarget)+'.');
                    toast('Meta de ahorro creada.')
                }
            }catch(err){toast(err.message,'error')}
        });
        $('#goalCancelEdit').addEventListener('click',()=>setGoalEditor());
        $('#goalsList').addEventListener('submit',
        async e=>{
            const form=e.target.closest('[data-goal-form]');
            if(!form)return;
            e.preventDefault();
            const goalId=Number(form.dataset.goalForm),
            requestedContribution=Number(form.elements.aporte.value),
            previousGoal=state.metas.find(g=>Number(g.id)===goalId),
            wasComplete=!!previousGoal&&Number(previousGoal.ahorrado)>=Number(previousGoal.objetivo);
            try{
                const r=await api('/api/goals/'+goalId,
                {
                    method:'POST',
                    body:JSON.stringify({
                        aporte:requestedContribution
                    }
                    )
                }
                );
                state.metas=r.metas;
                renderGoals();
                const updatedGoal=state.metas.find(g=>Number(g.id)===goalId),
                latestContribution=updatedGoal?.aportes?.slice(-1)[0],
                appliedContribution=Number(latestContribution?.monto)||requestedContribution;
                logNotificationAction('Aporte de ahorro registrado',
                `${updatedGoal?.nombre||'Meta de ahorro'} · Aporte: ${money(appliedContribution)} · Acumulado: ${money(updatedGoal?.ahorrado||0)} de ${money(updatedGoal?.objetivo||0)}.`);
                if(!wasComplete&&updatedGoal&&Number(updatedGoal.ahorrado)>=Number(updatedGoal.objetivo))logNotificationAction('Meta de ahorro completada',
                `${updatedGoal.nombre} · Ahorrado: ${money(updatedGoal.ahorrado)} de ${money(updatedGoal.objetivo)} · Último aporte: ${money(appliedContribution)}.`);
                toast('Aporte registrado.')
            }
            catch(err){
                toast(err.message,
                'error')
            }
        }
        );
        $('#goalsList').addEventListener('click',async e=>{
            const contributions=e.target.closest('[data-goal-contributions]');
            if(contributions){
                const card=contributions.closest('.goal-card'),showAll=contributions.getAttribute('aria-expanded')!=='true';
                card.querySelector('.contribution-top-three').hidden=showAll;
                card.querySelector('.contribution-history').hidden=!showAll;
                contributions.setAttribute('aria-expanded',String(showAll));
                contributions.textContent=showAll?'Mostrar los 3 mayores':'Ver todos los aportes';
                return
            }
            const edit=e.target.closest('[data-goal-edit]');
            if(edit){
                const goal=state.metas.find(g=>Number(g.id)===Number(edit.dataset.goalEdit));
                if(goal)setGoalEditor(goal);
                return
            }
            const b=e.target.closest('[data-goal-delete]');
            if(!b)return;
            const goal=state.metas.find(g=>Number(g.id)===Number(b.dataset.goalDelete));
            if(!goal||!confirm('¿Eliminar la meta '+goal.nombre+'?'))return;
            try{
                const r=await api('/api/goals/'+goal.id,{method:'DELETE'});
                state.metas=r.metas;renderGoals();
                logNotificationAction('Meta eliminada','Se eliminó '+goal.nombre+' · Ahorro: '+money(goal.ahorrado)+' de '+money(goal.objetivo)+'.','warning');
                toast('Meta eliminada.')
            }catch(err){toast(err.message,'error')}
        });
        $('#pendingForm').addEventListener('submit',async e=>{
            e.preventDefault();
            const pendingId=Number($('#pendingId').value)||0,
            persona=$('#pendingPerson').value.trim(),
            monto=Number($('#pendingAmount').value),
            concepto=$('#pendingConcept').value.trim(),
            fechaVencimiento=$('#pendingDueDate').value,
            nota=$('#pendingNotes').value.trim();
            try{
                const r=await api(pendingId?'/api/pending/'+pendingId:'/api/pending',{
                    method:pendingId?'PUT':'POST',
                    body:JSON.stringify({persona,monto,concepto,fecha:todayISO(),fechaVencimiento,notas:nota})
                });
                state.pendientes=r.pendientes;setPendingEditor();renderPendingBalances();
                if(pendingId){
                    logNotificationAction('Saldo pendiente actualizado',persona+' · Total acordado: '+money(monto)+(concepto?' · '+concepto:'')+'.');
                    toast('Saldo pendiente actualizado.')
                }else{
                    const notificationDetails=[persona+' te debe '+money(monto),concepto?'Concepto: '+concepto:'',fechaVencimiento?'Fecha acordada: '+fmtDate(fechaVencimiento):'',nota?'Nota: '+nota:''].filter(Boolean).join(' · ');
                    logNotificationAction('Nuevo saldo pendiente',notificationDetails);
                    toast('Saldo pendiente de '+persona+' registrado por separado.')
                }
            }catch(err){toast(err.message,'error')}
        });
        $('#pendingCancelEdit').addEventListener('click',()=>setPendingEditor());
        $('#pendingList').addEventListener('submit',async e=>{
            const form=e.target.closest('[data-pending-payment]');if(!form)return;e.preventDefault();
            const pendingId=Number(form.dataset.pendingPayment),
            requestedPayment=Number(form.elements.abono.value),
            previousPending=state.pendientes.find(item=>Number(item.id)===pendingId);
            try{
                if(!previousPending)throw new Error('No encontré ese saldo pendiente. Actualiza la lista e inténtalo de nuevo.');
                const r=await api('/api/pending/'+pendingId,{method:'POST',body:JSON.stringify({abono:requestedPayment})});
                state.pendientes=r.pendientes;renderPendingBalances();
                const updatedPending=state.pendientes.find(item=>Number(item.id)===pendingId),
                remaining=Math.max(0,Number(updatedPending?.monto||0)-Number(updatedPending?.abonado||0)),
                person=updatedPending?.persona||previousPending.persona,
                concept=updatedPending?.concepto||previousPending.concepto||'';
                logNotificationAction('Abono registrado a saldo pendiente',`${person} · Abono: ${money(requestedPayment)} · Saldo restante: ${money(remaining)}${concept?` · ${concept}`:''}.`);
                if(remaining===0)logNotificationAction('Saldo pendiente saldado',`${person} · Total acordado: ${money(updatedPending?.monto||previousPending.monto)} · Total abonado: ${money(updatedPending?.abonado||0)}${concept?` · ${concept}`:''}.`);
                toast(remaining===0?'Saldo pendiente pagado completamente.':'Abono registrado. El saldo pendiente se actualizó.')
            }
            catch(err){toast(err.message,'error')}
        });
        $('#pendingList').addEventListener('click',async e=>{
            const edit=e.target.closest('[data-pending-edit]');
            if(edit){
                const item=state.pendientes.find(x=>Number(x.id)===Number(edit.dataset.pendingEdit));
                if(item)setPendingEditor(item);
                return
            }
            const button=e.target.closest('[data-pending-delete]');if(!button)return;
            const item=state.pendientes.find(x=>Number(x.id)===Number(button.dataset.pendingDelete));
            if(!item||!confirm('¿Eliminar el saldo pendiente de '+item.persona+'?'))return;
            try{const r=await api('/api/pending/'+item.id,{method:'DELETE'});state.pendientes=r.pendientes;renderPendingBalances();toast('Saldo pendiente eliminado.')}
            catch(err){toast(err.message,'error')}
        });
        $('#debtForm').addEventListener('submit',async e=>{
            e.preventDefault();
            const debtId=Number($('#debtId').value)||0,
            persona=$('#debtPerson').value.trim(),
            monto=Number($('#debtAmount').value),
            concepto=$('#debtConcept').value.trim(),
            fechaVencimiento=$('#debtDueDate').value,
            nota=$('#debtNotes').value.trim();
            try{
                const r=await api(debtId?'/api/debts/'+debtId:'/api/debts',{
                    method:debtId?'PUT':'POST',
                    body:JSON.stringify({persona,monto,concepto,fecha:todayISO(),fechaVencimiento,notas:nota})
                });
                state.deudas=r.deudas;setDebtEditor();renderDebtBalances();
                if(debtId){
                    logNotificationAction('Deuda actualizada',persona+' · Total acordado: '+money(monto)+(concepto?' · '+concepto:'')+'.');
                    toast('Deuda actualizada.')
                }else{
                    logNotificationAction('Nueva deuda registrada','Debes a '+persona+' '+money(monto)+(concepto?' · Concepto: '+concepto:'')+(fechaVencimiento?' · Fecha acordada: '+fmtDate(fechaVencimiento):'')+(nota?' · Nota: '+nota:'')+'.');
                    toast('Deuda registrada en la sección independiente.')
                }
            }catch(err){toast(err.message,'error')}
        });
        $('#debtCancelEdit').addEventListener('click',()=>setDebtEditor());
        $('#debtList').addEventListener('submit',async e=>{
            const form=e.target.closest('[data-debt-payment]');if(!form)return;e.preventDefault();
            const debtId=Number(form.dataset.debtPayment),requestedPayment=Number(form.elements.abono.value),
            previousDebt=state.deudas.find(item=>Number(item.id)===debtId);
            try{
                if(!previousDebt)throw new Error('No encontré esa deuda. Actualiza la lista e inténtalo de nuevo.');
                const r=await api('/api/debts/'+debtId,{method:'POST',body:JSON.stringify({abono:requestedPayment})});
                state.deudas=r.deudas;renderDebtBalances();
                const updatedDebt=state.deudas.find(item=>Number(item.id)===debtId),
                remaining=Math.max(0,Number(updatedDebt?.monto||0)-Number(updatedDebt?.abonado||0)),
                person=updatedDebt?.persona||previousDebt.persona,
                concept=updatedDebt?.concepto||previousDebt.concepto||'';
                logNotificationAction('Abono registrado a deuda',person+' · Abono: '+money(requestedPayment)+' · Saldo por pagar: '+money(remaining)+(concept?' · '+concept:'')+'.');
                if(remaining===0)logNotificationAction('Deuda saldada',person+' · Total acordado: '+money(updatedDebt?.monto||previousDebt.monto)+' · Total abonado: '+money(updatedDebt?.abonado||0)+(concept?' · '+concept:'')+'.');
                toast(remaining===0?'Deuda pagada completamente.':'Abono registrado. La deuda se actualizó.')
            }catch(err){toast(err.message,'error')}
        });
        $('#debtList').addEventListener('click',async e=>{
            const edit=e.target.closest('[data-debt-edit]');
            if(edit){
                const item=state.deudas.find(x=>Number(x.id)===Number(edit.dataset.debtEdit));
                if(item)setDebtEditor(item);
                return
            }
            const button=e.target.closest('[data-debt-delete]');if(!button)return;
            const item=state.deudas.find(x=>Number(x.id)===Number(button.dataset.debtDelete));
            if(!item||!confirm('¿Eliminar la deuda con '+item.persona+'?'))return;
            try{const r=await api('/api/debts/'+item.id,{method:'DELETE'});state.deudas=r.deudas;renderDebtBalances();toast('Deuda eliminada.')}
            catch(err){toast(err.message,'error')}
        });
        $('#alertsList').addEventListener('click',
        async e=>{
            const b=e.target.closest('[data-alert-delete]');
            if(!b)return;
            try{
                setData(await api('/api/alerts/'+b.dataset.alertDelete,
                {
                    method:'DELETE'
                }
                ));
                renderAlerts();
                $('#alertBadge').textContent=activeAlerts().length;
                updateNotificationBadge();
                $('#alertsCountHead').textContent=`${activeAlerts().length} ${activeAlerts().length===1?'alerta':'alertas'}`;
                toast('Alerta eliminada.')
            }
            catch(err){
                toast(err.message,
                'error')
            }
        }
        );
        $('#settingsForm').addEventListener('submit',
        async e=>{
            e.preventDefault();
            const limits={
            }
            ;
            $$('[data-cat-limit]').forEach(i=>limits[i.dataset.catLimit]=Number(i.value)||0);
            try{
                const d=await api('/api/config',
                {
                    method:'POST',
                    body:JSON.stringify({
                        limite_diario:Number($('#dailyLimit').value)||0,
                        limite_semanal:Number($('#weeklyLimit').value)||0,
                        limites_categoria_mensuales:limits
                    }
                    )
                }
                );
                state.config=d.config;
                await refresh();
                logNotificationAction('Límites actualizados',
                'Se guardaron los topes en pesos y se revisó el gasto acumulado.');
                toast(d.alerts_created?.length?`Límites guardados. Ya superaste ${d.alerts_created.length} tope(s); revisa las alertas.`:'Límites guardados y comprobados con tus gastos actuales.')
            }
            catch(err){
                toast(err.message,
                'error')
            }
        }
        );
        $('#closeMonth').addEventListener('change',
        renderMonthlyClose);
        if($('#habitsMonth'))$('#habitsMonth').addEventListener('change',
        renderSpendingHabits);
        $('#saveMonthlyClose').addEventListener('click',
        saveMonthlyClose);
        $('#monthlyCloseHistory').addEventListener('click',
        e=>{
            const b=e.target.closest('[data-view-close]');
            if(!b)return;
            $('#closeMonth').value=b.dataset.viewClose;
            renderMonthlyClose();
            window.scrollTo({
                top:0,
                behavior:'smooth'
            }
            )
        }
        );
        $('#resetSettings').onclick=async()=>{
            if(!confirm('¿Apagar todos los topes configurados?'))return;
            const defaults={limite_diario:0,limite_semanal:0,limites_categoria_mensuales:{}}
            ;
            try{
                await api('/api/config',
                {
                    method:'POST',
                    body:JSON.stringify(defaults)
                }
                );
                await refresh();
                toast('Se apagaron todos los topes.')
            }
            catch(e){
                toast(e.message,
                'error')
            }
        }
        ;
        $('#notificationsList').addEventListener('click',
        e=>{
            const read=e.target.closest('[data-notification-read]'),
            del=e.target.closest('[data-notification-delete]');
            if(read){
                const n=localDB.notifications.find(x=>String(x.id)===read.dataset.notificationRead);
                if(n){
                    n.leida=true;
                    persist();
                    renderNotifications()
                }
            }
            if(del){
                localDB.notifications=localDB.notifications.filter(x=>String(x.id)!==del.dataset.notificationDelete);
                state.notifications=localDB.notifications;
                persist();
                renderNotifications()
            }
        }
        );
        $('#markAllNotificationsRead').onclick=()=>{
            localDB.notifications.forEach(n=>n.leida=true);
            state.notifications=localDB.notifications;
            persist();
            renderNotifications()
        }
        ;
        $('#clearReadNotifications').onclick=()=>{
            localDB.notifications=localDB.notifications.filter(n=>!n.leida);
            state.notifications=localDB.notifications;
            persist();
            renderNotifications()
        }
        ;
        $('#backupBtn').onclick=backup;
        $('#deleteAllDataBtn').onclick=deleteAllFinancialData;
        $('#restoreBtn').onclick=()=>$('#restoreFile').click();
        $('#restoreFile').addEventListener('change',
        async e=>{
            const file=e.target.files[0];
            if(!file)return;
            try{
                const obj=JSON.parse(await file.text());
                if(!obj||typeof obj!=='object'||!Array.isArray(obj.gastos))throw new Error('Respaldo inválido: falta la lista de movimientos.');
                if(obj.gastos.some(g=>!g||typeof g!=='object'||!(Number(g.monto)>0)||!String(g.descripcion||'').trim()||!/^\d{4}-\d{2}-\d{2}$/.test(String(g.fecha||''))))throw new Error('El respaldo contiene movimientos con monto, descripción o fecha inválidos. No se modificó ningún dato.');
                for(const key of ['alerts',
                'notifications',
                'metas',
                'pendientes',
                'deudas',
                'cierres'])if(obj[key]!==undefined&&!Array.isArray(obj[key]))throw new Error(`El respaldo contiene una sección inválida: ${key}.`);
                if(obj.recurrentes!==undefined&&(!Array.isArray(obj.recurrentes)||obj.recurrentes.some(r=>!r||!String(r.nombre||'').trim()||!(Number(r.monto)>0)||!/^\d{4}-\d{2}-\d{2}$/.test(String(r.proximaFecha||'')))))throw new Error('La lista de gastos recurrentes del respaldo no es válida.');
                if(obj.pendientes!==undefined&&obj.pendientes.some(p=>!p||typeof p!=='object'||!String(p.persona||'').trim()||!(Number(p.monto)>0)||Number(p.abonado||0)<0||Number(p.abonado||0)>Number(p.monto)||p.pagos!==undefined&&!Array.isArray(p.pagos)))throw new Error('La lista de saldos pendientes del respaldo no es válida.');
                if(obj.deudas!==undefined&&obj.deudas.some(d=>!d||typeof d!=='object'||!String(d.persona||'').trim()||!(Number(d.monto)>0)||Number(d.abonado||0)<0||Number(d.abonado||0)>Number(d.monto)||d.pagos!==undefined&&!Array.isArray(d.pagos)))throw new Error('La lista de deudas por pagar del respaldo no es válida.');
                if(!await showConfirm({
                    title:'Crear respaldo preventivo',
                    message:'Antes de reemplazar los datos, descarga una copia de seguridad de la información actual. Después podrás confirmar la restauración.',
                    confirmText:'Descargar respaldo',
                    tone:'normal'
                }
                ))return;
                backup();
                if(!await showConfirm({
                    title:'Restaurar copia de seguridad',
                    message:`Se importarán ${obj.gastos.length} movimientos. Se reemplazarán los datos incluidos en el archivo; esta acción no se puede deshacer.`,
                    confirmText:'Restaurar datos',
                    tone:'normal'
                }
                ))return;
                setData(await api('/api/import',
                {
                    method:'POST',
                    body:JSON.stringify({
                        gastos:obj.gastos,
                        recurrentes:obj.recurrentes||[],
                        config:obj.config,
                        alerts:obj.alerts,
                        notifications:obj.notifications,
                        presupuestos:obj.presupuestos,
                        metas:obj.metas,
                        pendientes:obj.pendientes,
                        deudas:obj.deudas,
                        cierres:obj.cierres
                    }
                    )
                }
                ));
                localDB.recurrentes=obj.recurrentes||[];
                persist();
                await refresh();
                logNotificationAction('Respaldo restaurado',
                'Se importaron los datos de una copia JSON.',
                'warning');
                toast('Respaldo restaurado correctamente.')
            }
            catch(err){
                toast(err.message||'No se pudo leer el respaldo.',
                'error')
            }
            finally{
                e.target.value=''
            }
        }
        );
    }
    catch(e){
        document.body.innerHTML=`<div style="max-width:600px;margin:12vh auto;padding:28px;background:#fffdf9;border:1px solid #e9ded0;border-radius:16px;color:#302219;font:15px/1.6 system-ui"><h1>No se pudo iniciar el gestor</h1><p>${esc(e.message)}</p><p>Recarga la página e inténtalo de nuevo.</p></div>`
    }
}
document.addEventListener('DOMContentLoaded',
init);
