(function(){
  "use strict";

  const STORAGE_KEY = "taskmaster_pro_tasks_v1";
  const STREAK_KEY  = "taskmaster_pro_streak_v1";
  const CAT_COLORS  = { Work:"#E8A23D", Personal:"#4FA89B", Health:"#D9685E", Learning:"#7C9EE8" };
  const CAT_ICON    = { Work:"💼", Personal:"🏠", Health:"❤️", Learning:"📚" };
  const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

  let tasks = load(STORAGE_KEY, []);
  let state = {
    filter: "all",        // all | today | high | completed
    category: "all",
    view: "list",          // list | calendar
    sort: "added",
    calCursor: startOfMonth(new Date()),
    editingDateForModal: null
  };

  function load(key, fallback){
    try{ const v = JSON.parse(localStorage.getItem(key)); return v || fallback; }
    catch(e){ return fallback; }
  }
  function save(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); }
  function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
  function todayStr(){ return fmt(new Date()); }
  function fmt(d){ const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,"0"), day=String(d.getDate()).padStart(2,"0"); return `${y}-${m}-${day}`; }
  function startOfMonth(d){ return new Date(d.getFullYear(), d.getMonth(), 1); }
  function isPast(dateStr){ if(!dateStr) return false; return dateStr < todayStr(); }

  /* ============ GREETING ============ */
  function setGreeting(){
    const h = new Date().getHours();
    const text = h<12 ? "Good Morning" : h<18 ? "Good Afternoon" : "Good Evening";
    document.getElementById("greeting").innerHTML = `${text} <span class="wave">👋</span>`;
    document.getElementById("dateSub").textContent = new Date().toLocaleDateString(undefined,{ weekday:"long", month:"long", day:"numeric" });
  }

  /* ============ RENDER: COUNTS / STATS ============ */
  function render(){
    renderCounts();
    renderStats();
    renderProgressRing();
    renderInsights();
    renderStreak();
    if(state.view === "list") renderList(); else renderCalendar();
  }

  function renderCounts(){
    const all = tasks.length;
    const today = tasks.filter(t=>t.due===todayStr() && !t.done).length;
    const high = tasks.filter(t=>t.priority==="High" && !t.done).length;
    const completed = tasks.filter(t=>t.done).length;
    document.getElementById("count-all").textContent = all;
    document.getElementById("count-today").textContent = today;
    document.getElementById("count-high").textContent = high;
    document.getElementById("count-completed").textContent = completed;
    document.getElementById("cc-all").textContent = all;
    ["Work","Personal","Health","Learning"].forEach(c=>{
      document.getElementById("cc-"+c).textContent = tasks.filter(t=>t.category===c).length;
    });
  }

  function renderStats(){
    const total = tasks.length;
    const completed = tasks.filter(t=>t.done).length;
    const overdue = tasks.filter(t=>!t.done && isPast(t.due)).length;
    const pending = total - completed;
    document.getElementById("stat-total").textContent = total;
    document.getElementById("stat-completed").textContent = completed;
    document.getElementById("stat-pending").textContent = pending;
    document.getElementById("stat-overdue").textContent = overdue;
  }

  function renderProgressRing(){
    const dueToday = tasks.filter(t=>t.due===todayStr());
    const doneToday = dueToday.filter(t=>t.done);
    const pct = dueToday.length ? Math.round((doneToday.length/dueToday.length)*100) : 0;
    const circumference = 169.6;
    const offset = circumference - (circumference*pct/100);
    document.getElementById("ringFg").style.strokeDashoffset = offset;
    document.getElementById("ringText").textContent = pct + "%";
    document.getElementById("progressSub").textContent = dueToday.length
      ? `${doneToday.length} of ${dueToday.length} tasks due today completed`
      : "No tasks due today yet";
  }

  function renderInsights(){
    const counts = [0,0,0,0,0,0,0];
    tasks.filter(t=>t.done && t.completedAt).forEach(t=>{
      const d = new Date(t.completedAt);
      counts[d.getDay()]++;
    });
    const max = Math.max(...counts), min = Math.min(...counts);
    const hasData = counts.some(c=>c>0);
    document.getElementById("bestDay").textContent = hasData ? DOW[counts.indexOf(max)] + ` · ${max} done` : "No data";
    document.getElementById("worstDay").textContent = hasData ? DOW[counts.indexOf(min)] + ` · ${min} done` : "No data";
  }

  function computeStreak(){
    // Streak = consecutive days (including today/yesterday) with at least one task completed
    const doneDates = new Set(tasks.filter(t=>t.done && t.completedAt).map(t=>fmt(new Date(t.completedAt))));
    if(doneDates.size===0) return 0;
    let streak = 0;
    let cursor = new Date();
    // allow streak to count today even if not yet done, by starting check from today backwards but breaking only on a truly missed day
    if(!doneDates.has(fmt(cursor))){
      cursor.setDate(cursor.getDate()-1); // didn't do anything today yet, check from yesterday
    }
    while(doneDates.has(fmt(cursor))){
      streak++;
      cursor.setDate(cursor.getDate()-1);
    }
    return streak;
  }

  function renderStreak(){
    document.getElementById("streak-num").textContent = computeStreak();
  }

  /* ============ FILTERING / SORTING ============ */
  function getFiltered(){
    let list = tasks.slice();
    if(state.category !== "all") list = list.filter(t=>t.category===state.category);
    switch(state.filter){
      case "today": list = list.filter(t=>t.due===todayStr() && !t.done); break;
      case "high": list = list.filter(t=>t.priority==="High" && !t.done); break;
      case "completed": list = list.filter(t=>t.done); break;
      default: break;
    }
    const prioRank = {High:0, Medium:1, Low:2};
    if(state.sort==="due") list.sort((a,b)=> (a.due||"9999").localeCompare(b.due||"9999"));
    else if(state.sort==="priority") list.sort((a,b)=> prioRank[a.priority]-prioRank[b.priority]);
    else list.sort((a,b)=> b.createdAt - a.createdAt);
    return list;
  }

  function renderList(){
    const list = getFiltered();
    const titleMap = { all:"Tasks", today:"Due Today", high:"High Priority", completed:"Completed" };
    document.getElementById("listTitle").textContent = titleMap[state.filter] || "Tasks";
    const container = document.getElementById("taskList");
    container.innerHTML = "";
    if(list.length===0){
      container.innerHTML = `<div class="empty-state">
        <div class="e-icon">🗒️</div>
        <div class="e-title">Nothing here yet</div>
        <div class="e-sub">Add a task to start building momentum.</div>
      </div>`;
      return;
    }
    list.forEach(t=>{
      const div = document.createElement("div");
      div.className = "task-card" + (t.done ? " done" : "");
      const overdue = !t.done && isPast(t.due);
      div.innerHTML = `
        <button class="check ${t.done?"checked":""}" data-id="${t.id}">${t.done?"✓":""}</button>
        <div class="task-body">
          <div class="task-title">${escapeHtml(t.title)}</div>
          <div class="task-meta">
            <span class="pill cat">${CAT_ICON[t.category]||""} ${t.category}</span>
            <span class="pill ${t.priority}">${t.priority}</span>
            ${t.due ? `<span class="task-date" style="${overdue?'color:#D9685E':''}">${overdue?"Overdue · ":""}${t.due}</span>` : ""}
          </div>
        </div>
        <button class="task-del" data-id="${t.id}" aria-label="Delete task">✕</button>
      `;
      container.appendChild(div);
    });
  }

  function escapeHtml(s){
    const d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }

  /* ============ CALENDAR ============ */
  function renderCalendar(){
    const cursor = state.calCursor;
    document.getElementById("calMonth").textContent = cursor.toLocaleDateString(undefined,{month:"long", year:"numeric"});
    const grid = document.getElementById("calGrid");
    grid.innerHTML = "";
    DOW.forEach(d=>{
      const el = document.createElement("div");
      el.className = "cal-dow";
      el.textContent = d;
      grid.appendChild(el);
    });
    const firstDay = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth()+1, 0).getDate();
    const todayS = todayStr();

    const tasksByDate = {};
    tasks.forEach(t=>{ if(t.due){ (tasksByDate[t.due] = tasksByDate[t.due]||[]).push(t); } });

    for(let i=0;i<startOffset;i++){
      const el = document.createElement("div");
      el.className = "cal-day other";
      grid.appendChild(el);
    }
    for(let day=1; day<=daysInMonth; day++){
      const dateObj = new Date(cursor.getFullYear(), cursor.getMonth(), day);
      const dateStr = fmt(dateObj);
      const el = document.createElement("div");
      el.className = "cal-day" + (dateStr===todayS ? " today" : "");
      el.innerHTML = `<div>${day}</div>`;
      const dayTasks = tasksByDate[dateStr] || [];
      if(dayTasks.length){
        const dots = document.createElement("div");
        dots.className = "cal-dots";
        dayTasks.slice(0,4).forEach(t=>{
          const dot = document.createElement("span");
          dot.style.background = CAT_COLORS[t.category] || "#999";
          dot.style.opacity = t.done ? "0.35" : "1";
          dots.appendChild(dot);
        });
        el.appendChild(dots);
      }
      el.addEventListener("click", ()=> openModal(dateStr));
      grid.appendChild(el);
    }
  }

  /* ============ MODAL ============ */
  const modalScrim = document.getElementById("modalScrim");
  function openModal(presetDate){
    state.editingDateForModal = presetDate || null;
    document.getElementById("taskTitleInput").value = "";
    document.getElementById("taskDueInput").value = presetDate || todayStr();
    document.querySelectorAll("#catChips .chip").forEach(c=>c.classList.toggle("sel", c.dataset.cat==="Work"));
    document.querySelectorAll("#prioChips .chip").forEach(c=>c.classList.toggle("sel", c.dataset.prio==="Medium"));
    modalScrim.classList.add("show");
    document.getElementById("taskTitleInput").focus();
  }
  function closeModal(){ modalScrim.classList.remove("show"); }

  document.getElementById("newTaskBtn").addEventListener("click", ()=>openModal(null));
  document.getElementById("cancelBtn").addEventListener("click", closeModal);
  modalScrim.addEventListener("click", (e)=>{ if(e.target===modalScrim) closeModal(); });

  document.querySelectorAll("#catChips .chip").forEach(chip=>{
    chip.addEventListener("click", ()=>{
      document.querySelectorAll("#catChips .chip").forEach(c=>c.classList.remove("sel"));
      chip.classList.add("sel");
    });
  });
  document.querySelectorAll("#prioChips .chip").forEach(chip=>{
    chip.addEventListener("click", ()=>{
      document.querySelectorAll("#prioChips .chip").forEach(c=>c.classList.remove("sel"));
      chip.classList.add("sel");
    });
  });

  document.getElementById("saveBtn").addEventListener("click", ()=>{
    const title = document.getElementById("taskTitleInput").value.trim();
    if(!title){ document.getElementById("taskTitleInput").focus(); return; }
    const due = document.getElementById("taskDueInput").value;
    const category = document.querySelector("#catChips .chip.sel").dataset.cat;
    const priority = document.querySelector("#prioChips .chip.sel").dataset.prio;
    tasks.push({
      id: uid(), title, due, category, priority,
      done:false, createdAt: Date.now(), completedAt:null
    });
    save();
    closeModal();
    render();
  });

  /* ============ TASK LIST EVENTS ============ */
  document.getElementById("taskList").addEventListener("click", (e)=>{
    const checkBtn = e.target.closest(".check");
    const delBtn = e.target.closest(".task-del");
    if(checkBtn){
      const id = checkBtn.dataset.id;
      const t = tasks.find(x=>x.id===id);
      if(t){
        t.done = !t.done;
        t.completedAt = t.done ? Date.now() : null;
        save(); render();
      }
    } else if(delBtn){
      const id = delBtn.dataset.id;
      tasks = tasks.filter(x=>x.id!==id);
      save(); render();
    }
  });

  /* ============ NAV / FILTER EVENTS ============ */
  document.querySelectorAll(".nav-item[data-filter]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      document.querySelectorAll(".nav-item[data-filter]").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      state.filter = btn.dataset.filter;
      render();
    });
  });

  document.querySelectorAll(".cat-item").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      document.querySelectorAll(".cat-item").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      state.category = btn.dataset.cat;
      render();
    });
  });

  document.querySelectorAll(".view-toggle button").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      document.querySelectorAll(".view-toggle button").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      state.view = btn.dataset.view;
      document.getElementById("listView").style.display = state.view==="list" ? "" : "none";
      document.getElementById("calendarView").style.display = state.view==="calendar" ? "" : "none";
      render();
    });
  });

  document.getElementById("sortSelect").addEventListener("change", (e)=>{
    state.sort = e.target.value;
    render();
  });

  document.getElementById("calPrev").addEventListener("click", ()=>{
    state.calCursor = new Date(state.calCursor.getFullYear(), state.calCursor.getMonth()-1, 1);
    renderCalendar();
  });
  document.getElementById("calNext").addEventListener("click", ()=>{
    state.calCursor = new Date(state.calCursor.getFullYear(), state.calCursor.getMonth()+1, 1);
    renderCalendar();
  });
  document.getElementById("calToday").addEventListener("click", ()=>{
    state.calCursor = startOfMonth(new Date());
    renderCalendar();
  });

  /* ============ MOBILE SIDEBAR ============ */
  const sidebar = document.getElementById("sidebar");
  const scrim = document.getElementById("scrim");
  document.getElementById("menuBtn").addEventListener("click", ()=>{
    sidebar.classList.add("open"); scrim.classList.add("show");
  });
  scrim.addEventListener("click", ()=>{
    sidebar.classList.remove("open"); scrim.classList.remove("show");
  });

  /* ============ INIT ============ */
  setGreeting();
  render();
})();